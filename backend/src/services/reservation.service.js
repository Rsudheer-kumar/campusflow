/**
 * CampusFlow API - Reservation Domain Service
 * Authoritative business logic for reservation lifecycle, ACID transactional booking creation,
 * concurrency-safe write path, conflict resolution, cancellation, and status transitions.
 */

import mongoose, { Types } from 'mongoose';
import crypto from 'crypto';
import { env } from '../config/env.js';
import { tokenRateLimiter } from '../utils/rateLimiter.js';
import { isBlockD, canAccessBlockD } from '../utils/block-access.js';
import {
  Reservation,
  ReservationStatus,
  isValidReservationTransition,
  User,
  UserRole,
  Resource,
  ResourceStatus,
  isValidIanaTimezone,
  ApproverRole,
} from '../models/index.js';
import { AvailabilityService } from './availability.service.js';
import { QuotaService } from './quota.service.js';
import { ApprovalPolicyService } from './approvalPolicy.service.js';
import {
  AppError,
  BadRequestError,
  NotFoundError,
  ConflictError,
  ForbiddenError,
  ValidationError,
} from '../utils/errors.js';

const MAX_TRANSACTION_RETRIES = 5;
const resourceReservationQueues = new Map();

function isRetryableTransactionError(error) {
  return (
    error?.code === 112 ||
    error?.code === 251 ||
    error?.errorLabels?.includes('TransientTransactionError') ||
    error?.errorLabels?.includes('UnknownTransactionCommitResult')
  );
}

function waitForTransactionRetry(attempt) {
  const delayMs = Math.min(250, 20 * 2 ** attempt) + Math.floor(Math.random() * 20);
  return new Promise((resolve) => setTimeout(resolve, delayMs));
}

async function withResourceReservationQueue(resourceId, operation) {
  const key = resourceId.toString();
  const previous = resourceReservationQueues.get(key) || Promise.resolve();
  let release;
  const current = new Promise((resolve) => {
    release = resolve;
  });
  resourceReservationQueues.set(key, previous.then(() => current));

  try {
    await previous;
    return await operation();
  } finally {
    release();
    if (resourceReservationQueues.get(key) === current) {
      resourceReservationQueues.delete(key);
    }
  }
}

export class ReservationService {
  /**
   * @typedef {Object} CreateReservationParams
   * @property {string|import('mongoose').Types.ObjectId} resourceId - The target resource/facility ID.
   * @property {string|import('mongoose').Types.ObjectId} userId - The requesting user ID.
   * @property {string|Date} startAt - Reservation interval start timestamp (inclusive).
   * @property {string|Date} endAt - Reservation interval end timestamp (exclusive).
   * @property {string} timezone - Valid IANA timezone identifier (e.g. 'UTC', 'America/New_York').
   * @property {string} title - Short title describing the event or session.
   * @property {string} [description] - Optional extended description or booking notes.
   * @property {Object} [metadata] - Optional arbitrary metadata tags.
   */

  /**
   * Concurrency-safe, transactional reservation creation.
   * Serializes write access per Resource inside a MongoDB transaction to prevent write-skew / phantom reads,
   * enforces AvailabilityRules, Blackouts, Quotas, and physical unique slot indexes.
   *
   * @param {CreateReservationParams} params - The reservation creation parameters.
   * @returns {Promise<import('mongoose').Document>} The created Mongoose Reservation document.
   * @throws {BadRequestError} When parameters are invalid, dates out of bounds, or resource/user inactive.
   * @throws {NotFoundError} When resource or user does not exist.
   * @throws {ConflictError} When the requested slot is already booked or conflicts with availability rules.
   */
  static async createReservation(params) {
    const {
      resourceId,
      userId,
      timezone,
      title,
      description,
      metadata,
    } = params;

    // 1. Parameter normalization & basic validation
    const startAt = params.startAt instanceof Date ? params.startAt : new Date(params.startAt);
    const endAt = params.endAt instanceof Date ? params.endAt : new Date(params.endAt);

    if (isNaN(startAt.getTime()) || isNaN(endAt.getTime())) {
      throw new BadRequestError('startAt and endAt must be valid ISO Date representations');
    }

    if (startAt.getTime() >= endAt.getTime()) {
      throw new BadRequestError('startAt must be earlier than endAt for half-open interval [startAt, endAt)');
    }

    if (!isValidIanaTimezone(timezone)) {
      throw new BadRequestError(`Invalid IANA timezone identifier: "${timezone}"`);
    }

    if (!title || typeof title !== 'string' || title.trim().length < 2) {
      throw new BadRequestError('Title is required and must be at least 2 characters');
    }

    if (![3600000, 7200000].includes(endAt - startAt)) {
      throw new BadRequestError('Choose a booking duration of 1 or 2 hours');
    }

    // 2. Serialize same-resource requests within this process before entering the
    // transaction. MongoDB remains the authoritative concurrency boundary across
    // multiple API instances, while the queue prevents a local retry storm.
    return withResourceReservationQueue(resourceId, async () => {
      for (let attempt = 0; attempt < MAX_TRANSACTION_RETRIES; attempt += 1) {
      const session = await mongoose.startSession();
      try {
        let createdDoc = null;

        await session.withTransaction(async () => {
        // Step A: Acquire write lock on Resource by incrementing version
        // This serializes all concurrent bookings attempting to book this same resource
        const resource = await Resource.findByIdAndUpdate(
          resourceId,
          { $inc: { __v: 1 } },
          { session, returnDocument: 'after' }
        ).lean();

        if (!resource) {
          throw new NotFoundError('Resource not found');
        }

        if (!resource.isActive || resource.status !== ResourceStatus.ACTIVE) {
          throw new BadRequestError(`Resource is currently ${resource.status || 'INACTIVE'} and unavailable for bookings`);
        }

        // Step B: Validate User existence and active status
        const user = await User.findById(userId).session(session).lean();
        if (!user) {
          throw new NotFoundError('User not found');
        }

        if (!user.isActive) {
          throw new BadRequestError('User account is currently inactive and cannot make reservations');
        }

        // Step B.2: Dynamic No-Show Strike Restriction (Phase 3.3)
        const noShowWindowStart = new Date(Date.now() - env.NO_SHOW_WINDOW_DAYS * 24 * 60 * 60 * 1000);
        const qualifyingNoShows = await Reservation.countDocuments({
          user: user._id,
          status: ReservationStatus.NO_SHOW,
          startAt: { $gte: noShowWindowStart },
          noShowPardoned: { $ne: true },
        }).session(session);

        if (qualifyingNoShows >= env.NO_SHOW_STRIKE_THRESHOLD) {
          const latestNoShow = await Reservation.findOne({
            user: user._id,
            status: ReservationStatus.NO_SHOW,
            startAt: { $gte: noShowWindowStart },
            noShowPardoned: { $ne: true },
          })
            .sort({ startAt: -1 })
            .select('startAt autoReleasedAt')
            .session(session)
            .lean();

          const refDate = (latestNoShow?.autoReleasedAt || latestNoShow?.startAt || new Date()).getTime();
          const suspensionExpiresAt = refDate + env.NO_SHOW_SUSPENSION_DAYS * 24 * 60 * 60 * 1000;

          if (Date.now() < suspensionExpiresAt) {
            throw new AppError(
              409,
              'NO_SHOW_RESTRICTION_ACTIVE',
              `User has accumulated ${qualifyingNoShows} unexcused no-shows in the last ${env.NO_SHOW_WINDOW_DAYS} days. Booking privileges are suspended until ${new Date(suspensionExpiresAt).toISOString()}.`
            );
          }
        }

        // Block D is reserved for faculty and HODs, including older records with broader roles.
        if (isBlockD(resource) && !canAccessBlockD(user.roles)) {
          throw new ForbiddenError('Block D is reserved for faculty and HODs.');
        }

        // Step B.3: Role-based room access validation (Feature 2)
        if (Array.isArray(resource.allowedRoles) && resource.allowedRoles.length > 0) {
          const hasAllowedRole = user.roles.some((r) => resource.allowedRoles.includes(r));
          if (!hasAllowedRole) {
            throw new ForbiddenError(
              `Users with role(s) [${user.roles.join(', ')}] are not permitted to reserve this facility (${resource.roomCategory || resource.name}).`
            );
          }
        }

        // Step C: Authoritative Availability check within transaction
        const availability = await AvailabilityService.checkAvailability({
          resourceId: resource._id,
          startAt,
          endAt,
          session,
        });

        if (!availability.available) {
          if (
            availability.reason === 'RESERVATION_CONFLICT' ||
            availability.reason === 'BLACKOUT_CONFLICT' ||
            availability.reason === 'TIMETABLE_CONFLICT' ||
            availability.reason === 'HOLIDAY_CONFLICT'
          ) {
            throw new ConflictError(
              availability.message || 'The requested time slot conflicts with an existing reservation, blackout, or timetable',
              availability.details
            );
          }
          throw new BadRequestError(
            availability.message || 'The requested time slot is outside allowed operating parameters',
            availability.details
          );
        }

        // Step D: Authoritative Quota check within transaction
        const quotaEvaluation = await QuotaService.evaluateQuotas({
          userId: user._id,
          resourceId: resource._id,
          startAt,
          endAt,
          session,
        });

        if (!quotaEvaluation.allowed) {
          throw new ConflictError(
            `Quota limit exceeded: "${quotaEvaluation.violation?.quotaName || 'Booking Quota Exceeded'}"`,
            quotaEvaluation.violation
          );
        }

        // Step E: Authoritative Approval Policy Resolution within transaction
        const policyResult = await ApprovalPolicyService.evaluatePolicyForBooking({
          resourceId: resource._id,
          resourceTypeId: resource.resourceType,
          userRoles: user.roles,
          session,
        });

        let initialStatus = ReservationStatus.CONFIRMED;
        let policyId = null;
        let currentStepOrder = null;
        let currentApproverRole = null;
        let activeStepDeadline = null;
        let approvalChainSnapshot = [];

        // Check if requester is a student
        const isStudentBooking = Array.isArray(user.roles) && user.roles.includes(UserRole.STUDENT);

        let effectiveRequiresApproval = Boolean(policyResult.requiresApproval);
        let effectiveChain = Array.isArray(policyResult.approvalChain) && policyResult.approvalChain.length > 0
          ? [...policyResult.approvalChain]
          : [];

        // Student bookings require one approval from any eligible reviewer.
        if (isStudentBooking) {
          effectiveRequiresApproval = true;
          if (effectiveChain.length === 0) {
            effectiveChain = [
              {
                stepOrder: 1,
                approverRole: ApproverRole.DEPARTMENT_HEAD,
                timeoutHours: 48,
              },
            ];
          } else {
            effectiveChain = [{
              ...effectiveChain[0],
              stepOrder: 1,
            }];
          }
        }

        if (effectiveRequiresApproval && effectiveChain.length > 0) {
          initialStatus = ReservationStatus.PENDING;
          policyId = policyResult.policyId || null;
          currentStepOrder = 1;
          currentApproverRole = effectiveChain[0].approverRole;

          const now = new Date();
          const firstStepTimeout = effectiveChain[0].timeoutHours;
          activeStepDeadline = firstStepTimeout
            ? new Date(now.getTime() + firstStepTimeout * 3600000)
            : null;

          approvalChainSnapshot = effectiveChain.map((step, idx) => ({
            stepOrder: step.stepOrder,
            approverRole: step.approverRole,
            timeoutHours: step.timeoutHours,
            stepStartedAt: idx === 0 ? now : null,
            stepDeadline: idx === 0 ? activeStepDeadline : null,
            status: 'PENDING',
            actionedBy: null,
            actionedAt: null,
            comment: null,
            isOverride: false,
            actorRoleUsed: null,
          }));
        }

        // Step F: Insert Reservation
        const newReservation = new Reservation({
          resource: resource._id,
          user: user._id,
          startAt,
          endAt,
          timezone,
          status: initialStatus,
          title: title.trim(),
          description: description?.trim(),
          policyId,
          currentStepOrder,
          currentApproverRole,
          activeStepDeadline,
          approvalChain: approvalChainSnapshot,
          metadata,
        });

        await newReservation.save({ session });
        createdDoc = newReservation;
        });

        if (!createdDoc) {
          throw new BadRequestError('Failed to create reservation within transaction');
        }

        return createdDoc;
      } catch (error) {
        // Gracefully handle duplicate key error (code 11000) from partial unique index.
        if (typeof error === 'object' && error !== null && 'code' in error && error.code === 11000) {
          throw new ConflictError('The requested time slot has already been booked by another reservation');
        }
        if (!isRetryableTransactionError(error) || attempt === MAX_TRANSACTION_RETRIES - 1) {
          throw error;
        }
        await waitForTransactionRetry(attempt);
      } finally {
        await session.endSession();
      }
      }

      throw new ConflictError('The requested time slot is currently contested; please retry shortly');
    });
  }

  /**
   * Cancels an active reservation, enforcing state machine transition constraints.
   *
   * @param {string|import('mongoose').Types.ObjectId} reservationId - ID of the reservation to cancel.
   * @param {string|import('mongoose').Types.ObjectId} [userId] - Optional ID of the user performing cancellation.
   * @param {string} [reason] - Optional cancellation rationale.
   * @returns {Promise<import('mongoose').Document>} The updated reservation document in CANCELLED status.
   * @throws {NotFoundError} If the reservation is not found.
   * @throws {ConflictError} If the reservation is in a terminal or non-cancellable state.
   */
  static async cancelReservation(reservationId, userId, reason) {
    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    if (!isValidReservationTransition(reservation.status, ReservationStatus.CANCELLED)) {
      throw new ConflictError(
        `Cannot cancel reservation in terminal or invalid state: ${reservation.status}`
      );
    }

    reservation.status = ReservationStatus.CANCELLED;
    if (userId) {
      reservation.cancelledBy = new Types.ObjectId(userId);
    }
    reservation.cancelledAt = new Date();
    if (reason) {
      reservation.cancellationReason = reason.trim();
    }
    reservation.currentStepOrder = null;
    reservation.currentApproverRole = null;
    reservation.activeStepDeadline = null;

    await reservation.save();
    return reservation;
  }

  /**
   * Phase 3.2: Approves the active step of a pending reservation.
   * Executes atomic conditional update with predicate locking, Four-Eyes enforcement,
   * and optional/mandatory comment handling.
   */
  static async approveReservationStep(params) {
    const { reservationId, user, comment, expectedStepOrder } = params;
    const session = await mongoose.startSession();

    try {
      let committedDoc = null;

      await session.withTransaction(async () => {
        const reservation = await Reservation.findById(reservationId).session(session);
        if (!reservation) {
          throw new NotFoundError('Reservation not found');
        }

        if (reservation.status !== ReservationStatus.PENDING) {
          throw new ConflictError(
            `Cannot approve reservation with status "${reservation.status}". Reservation must be in PENDING state.`
          );
        }

        if (new Date(reservation.endAt).getTime() <= Date.now()) {
          throw new ConflictError(
            'Approval window closed: reservation date and time have already passed.'
          );
        }

        const activeOrder = reservation.currentStepOrder;
        if (!activeOrder) {
          throw new ConflictError('Reservation does not have an active approval step');
        }

        if (expectedStepOrder !== undefined && expectedStepOrder !== activeOrder) {
          throw new ConflictError(
            `Active approval step order (${activeOrder}) does not match expected step order (${expectedStepOrder})`
          );
        }

        const activeStepIndex = reservation.approvalChain.findIndex((s) => s.stepOrder === activeOrder);
        if (activeStepIndex === -1) {
          throw new ConflictError(`Active step order ${activeOrder} not found in approval chain`);
        }

        const activeStep = reservation.approvalChain[activeStepIndex];
        if (activeStep.status !== 'PENDING') {
          throw new ConflictError('Active approval step is not in PENDING state');
        }

        // 3. Absolute Separation of Duties (Four-Eyes Principle)
        if (reservation.user.toString() === user.id.toString()) {
          throw new ValidationError(
            'Separation of duties violation: The booking creator cannot approve their own booking.'
          );
        }

        const priorApproverIds = reservation.approvalChain
          .filter((s) => s.status === 'APPROVED' && s.actionedBy)
          .map((s) => s.actionedBy.toString());

        if (priorApproverIds.includes(user.id.toString())) {
          throw new ValidationError(
            'Separation of duties violation: An actor who approved a prior step cannot approve subsequent steps on the same reservation.'
          );
        }

        // 4. Role Authorization & Override Determination
        const isAdmin = user.roles.includes(UserRole.ADMIN);
        const isFaculty = user.roles.includes(UserRole.FACULTY);
        const isDeptHead = user.roles.includes(UserRole.DEPARTMENT_HEAD);

        const isFacultyStep =
          activeStep.approverRole === ApproverRole.DEPARTMENT_HEAD ||
          activeStep.approverRole === ApproverRole.FACULTY;
        const requester = await User.findById(reservation.user).select('roles').session(session).lean();
        const isStudentApproval = requester?.roles?.includes(UserRole.STUDENT);
        const isEligibleStudentReviewer =
          isStudentApproval &&
          user.roles.some((role) => [
            UserRole.FACULTY,
            UserRole.DEPARTMENT_HEAD,
            UserRole.FACILITY_MANAGER,
            UserRole.ADMIN,
          ].includes(role));

        const holdsStepRole =
          isEligibleStudentReviewer ||
          user.roles.includes(activeStep.approverRole) ||
          (isFacultyStep && (isFaculty || isDeptHead));

        let isCrossDept = false;
        if (isFacultyStep && !isStudentApproval) {
          const requester = await User.findById(reservation.user).select('department').session(session).lean();
          if (user.department && requester?.department && requester.department !== user.department) {
            isCrossDept = true;
          }
        }

        let isOverride = false;
        let actorRoleUsed = activeStep.approverRole;

        if (holdsStepRole && !isCrossDept) {
          // Normal Domain Approval
          isOverride = false;
          actorRoleUsed = activeStep.approverRole;
        } else if (isAdmin) {
          // ADMIN Universal Override
          isOverride = true;
          actorRoleUsed = UserRole.ADMIN;

          // Enforce mandatory comment for ADMIN override (min 5, max 500)
          if (!comment || comment.trim().length < 5) {
            throw new ValidationError(
              'Administrative override requires a mandatory justification comment (minimum 5 characters).'
            );
          }
        } else {
          if (isCrossDept) {
            throw new ForbiddenError(
              'Department Heads can only approve reservations within their department'
            );
          }
          throw new ForbiddenError(
            `User lacks the required role (${activeStep.approverRole}) to approve this step`
          );
        }

        // 5. Step Progression Math
        const totalSteps = reservation.approvalChain.length;
        const isFinalStep = isStudentApproval || activeOrder === totalSteps;
        const now = new Date();

        let nextStepOrder = null;
        let nextApproverRole = null;
        let nextStepDeadline = null;

        if (!isFinalStep) {
          nextStepOrder = activeOrder + 1;
          const nextStepConfig = reservation.approvalChain.find((s) => s.stepOrder === nextStepOrder);
          if (nextStepConfig) {
            nextApproverRole = nextStepConfig.approverRole;
            nextStepDeadline = nextStepConfig.timeoutHours
              ? new Date(now.getTime() + nextStepConfig.timeoutHours * 3600000)
              : null;
          }
        }

        // 6. Predicate-Locked Atomic Update
        const updateQuery = {
          _id: reservation._id,
          status: ReservationStatus.PENDING,
          currentStepOrder: activeOrder,
          ...(reservation.__v !== undefined ? { __v: reservation.__v } : {}),
        };

        const updateSet = {
          [`approvalChain.${activeStepIndex}.status`]: 'APPROVED',
          [`approvalChain.${activeStepIndex}.actionedBy`]: new Types.ObjectId(user.id),
          [`approvalChain.${activeStepIndex}.actionedAt`]: now,
          [`approvalChain.${activeStepIndex}.comment`]: comment?.trim() || null,
          [`approvalChain.${activeStepIndex}.isOverride`]: isOverride,
          [`approvalChain.${activeStepIndex}.actorRoleUsed`]: actorRoleUsed,
        };

        if (!isFinalStep && nextStepOrder) {
          const nextIndex = activeStepIndex + 1;
          updateSet[`approvalChain.${nextIndex}.stepStartedAt`] = now;
          updateSet[`approvalChain.${nextIndex}.stepDeadline`] = nextStepDeadline;
          updateSet.currentStepOrder = nextStepOrder;
          updateSet.currentApproverRole = nextApproverRole;
          updateSet.activeStepDeadline = nextStepDeadline;
        } else {
          // Final step -> CONFIRMED
          updateSet.status = ReservationStatus.CONFIRMED;
          updateSet.approvedBy = new Types.ObjectId(user.id);
          updateSet.approvedAt = now;
          updateSet.currentStepOrder = null;
          updateSet.currentApproverRole = null;
          updateSet.activeStepDeadline = null;
        }

        const updated = await Reservation.findOneAndUpdate(
          updateQuery,
          {
            $set: updateSet,
            $inc: { __v: 1 },
          },
          { session, returnDocument: 'after' }
        );

        if (!updated) {
          throw new ConflictError(
            'Reservation was concurrently modified or approved by another actor. Please refresh and try again.'
          );
        }

        committedDoc = updated;
      });

      return committedDoc;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Phase 3.2: Rejects a pending reservation, releasing slot capacity immediately.
   */
  static async rejectReservationStep(params) {
    const { reservationId, user, reason, expectedStepOrder } = params;

    if (!reason || typeof reason !== 'string' || reason.trim().length < 5 || reason.trim().length > 500) {
      throw new ValidationError('Rejection reason must be between 5 and 500 characters');
    }

    const session = await mongoose.startSession();

    try {
      let committedDoc = null;

      await session.withTransaction(async () => {
        const reservation = await Reservation.findById(reservationId).session(session);
        if (!reservation) {
          throw new NotFoundError('Reservation not found');
        }

        if (reservation.status !== ReservationStatus.PENDING) {
          throw new ConflictError(
            `Cannot reject reservation with status "${reservation.status}". Reservation must be in PENDING state.`
          );
        }

        if (new Date(reservation.endAt).getTime() <= Date.now()) {
          throw new ConflictError(
            'Approval window closed: reservation date and time have already passed.'
          );
        }

        const activeOrder = reservation.currentStepOrder;
        if (!activeOrder) {
          throw new ConflictError('Reservation does not have an active approval step');
        }

        if (expectedStepOrder !== undefined && expectedStepOrder !== activeOrder) {
          throw new ConflictError(
            `Active approval step order (${activeOrder}) does not match expected step order (${expectedStepOrder})`
          );
        }

        const activeStepIndex = reservation.approvalChain.findIndex((s) => s.stepOrder === activeOrder);
        if (activeStepIndex === -1) {
          throw new ConflictError(`Active step order ${activeOrder} not found in approval chain`);
        }

        const activeStep = reservation.approvalChain[activeStepIndex];
        if (activeStep.status !== 'PENDING') {
          throw new ConflictError('Active approval step is not in PENDING state');
        }

        // Four-Eyes check: An actor who approved a prior step cannot reject later step
        const priorApproverIds = reservation.approvalChain
          .filter((s) => s.status === 'APPROVED' && s.actionedBy)
          .map((s) => s.actionedBy.toString());

        if (priorApproverIds.includes(user.id.toString())) {
          throw new ValidationError(
            'Separation of duties violation: An actor who approved a prior step cannot action subsequent steps on the same reservation.'
          );
        }

        // Role & Department Scoping
        const isAdmin = user.roles.includes(UserRole.ADMIN);
        const isFaculty = user.roles.includes(UserRole.FACULTY);
        const isDeptHead = user.roles.includes(UserRole.DEPARTMENT_HEAD);

        const isFacultyStep =
          activeStep.approverRole === ApproverRole.DEPARTMENT_HEAD ||
          activeStep.approverRole === ApproverRole.FACULTY;

        const holdsStepRole =
          user.roles.includes(activeStep.approverRole) ||
          (isFacultyStep && (isFaculty || isDeptHead));

        let isCrossDept = false;
        if (isFacultyStep) {
          const requester = await User.findById(reservation.user).select('department').session(session).lean();
          if (user.department && requester?.department && requester.department !== user.department) {
            isCrossDept = true;
          }
        }

        let isOverride = false;
        let actorRoleUsed = activeStep.approverRole;

        if (holdsStepRole && !isCrossDept) {
          isOverride = false;
          actorRoleUsed = activeStep.approverRole;
        } else if (isAdmin) {
          isOverride = true;
          actorRoleUsed = UserRole.ADMIN;
        } else {
          if (isCrossDept) {
            throw new ForbiddenError(
              'Department Heads can only reject reservations within their department'
            );
          }
          throw new ForbiddenError(
            `User lacks the required role (${activeStep.approverRole}) to reject this step`
          );
        }

        const now = new Date();

        const updateQuery = {
          _id: reservation._id,
          status: ReservationStatus.PENDING,
          currentStepOrder: activeOrder,
          ...(reservation.__v !== undefined ? { __v: reservation.__v } : {}),
        };

        const updateSet = {
          [`approvalChain.${activeStepIndex}.status`]: 'REJECTED',
          [`approvalChain.${activeStepIndex}.actionedBy`]: new Types.ObjectId(user.id),
          [`approvalChain.${activeStepIndex}.actionedAt`]: now,
          [`approvalChain.${activeStepIndex}.comment`]: reason.trim(),
          [`approvalChain.${activeStepIndex}.isOverride`]: isOverride,
          [`approvalChain.${activeStepIndex}.actorRoleUsed`]: actorRoleUsed,
          status: ReservationStatus.REJECTED,
          rejectedBy: new Types.ObjectId(user.id),
          rejectedAt: now,
          rejectionReason: reason.trim(),
          currentStepOrder: null,
          currentApproverRole: null,
          activeStepDeadline: null,
        };

        const updated = await Reservation.findOneAndUpdate(
          updateQuery,
          {
            $set: updateSet,
            $inc: { __v: 1 },
          },
          { session, returnDocument: 'after' }
        );

        if (!updated) {
          throw new ConflictError(
            'Reservation was concurrently modified by another actor. Please refresh and try again.'
          );
        }

        committedDoc = updated;
      });

      return committedDoc;
    } finally {
      await session.endSession();
    }
  }

  /**
   * Applies an authoritative lifecycle state transition to a reservation.
   */
  static async transitionStatus(params) {
    const { reservationId, targetStatus, actorId, reason } = params;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    if (!isValidReservationTransition(reservation.status, targetStatus)) {
      throw new ConflictError(
        `Invalid reservation status transition from ${reservation.status} to ${targetStatus}`
      );
    }

    // Apply state-specific audit tracking
    if (targetStatus === ReservationStatus.CONFIRMED) {
      if (actorId) reservation.approvedBy = new Types.ObjectId(actorId);
      reservation.approvedAt = new Date();
    } else if (targetStatus === ReservationStatus.REJECTED) {
      if (actorId) reservation.rejectedBy = new Types.ObjectId(actorId);
      reservation.rejectedAt = new Date();
      if (reason) reservation.rejectionReason = reason.trim();
    } else if (targetStatus === ReservationStatus.CHECKED_IN) {
      reservation.checkInAt = new Date();
    } else if (targetStatus === ReservationStatus.COMPLETED) {
      reservation.checkOutAt = new Date();
    } else if (targetStatus === ReservationStatus.CANCELLED) {
      if (actorId) reservation.cancelledBy = new Types.ObjectId(actorId);
      reservation.cancelledAt = new Date();
      if (reason) reservation.cancellationReason = reason.trim();
    } else if (targetStatus === ReservationStatus.NO_SHOW) {
      reservation.autoReleasedAt = new Date();
      if (reason) reservation.autoReleaseReason = reason.trim();
    }

    reservation.status = targetStatus;
    await reservation.save();
    return reservation;
  }

  /**
   * Retrieves a single reservation by ID.
   */
  static async getReservationById(reservationId) {
    const reservation = await Reservation.findById(reservationId)
      .populate('resource', 'name code location status capacity')
      .populate('user', 'firstName lastName email department roles');

    if (!reservation) {
      throw new NotFoundError('Reservation not found');
    }

    return reservation;
  }

  /**
   * Lists reservations with flexible filtering, range overlap queries, and pagination.
   */
  static async listReservations(filter, requestingUser = null) {
    // Reconcile concluded reservations asynchronously in background without blocking this read request
    Reservation.updateMany(
      {
        status: ReservationStatus.CHECKED_IN,
        endAt: { $lte: new Date() },
      },
      {
        $set: { status: ReservationStatus.COMPLETED },
      }
    ).catch(() => {});

    const query = {};

    if (filter.resourceId) {
      query.resource = new Types.ObjectId(filter.resourceId);
    }

    if (filter.userId) {
      query.user = new Types.ObjectId(filter.userId);
    }

    if (filter.status) {
      query.status = Array.isArray(filter.status) ? { $in: filter.status } : filter.status;
    }

    if (filter.startAt || filter.endAt) {
      if (filter.startAt && filter.endAt) {
        // Overlap query: startAt < filter.endAt && endAt > filter.startAt
        const s = filter.startAt instanceof Date ? filter.startAt : new Date(filter.startAt);
        const e = filter.endAt instanceof Date ? filter.endAt : new Date(filter.endAt);
        query.startAt = { $lt: e };
        query.endAt = { $gt: s };
      } else if (filter.startAt) {
        const s = filter.startAt instanceof Date ? filter.startAt : new Date(filter.startAt);
        query.endAt = { $gt: s };
      } else if (filter.endAt) {
        const e = filter.endAt instanceof Date ? filter.endAt : new Date(filter.endAt);
        query.startAt = { $lt: e };
      }
    }

    const page = Math.max(1, filter.page || 1);
    const limit = Math.min(100, Math.max(1, filter.limit || 20));
    const skip = (page - 1) * limit;

    const [items, total] = await Promise.all([
      Reservation.find(query)
        .populate('resource', 'name code location status capacity block roomCategory')
        .populate('user', 'firstName lastName name email department roles')
        .sort({ startAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Reservation.countDocuments(query),
    ]);

    // Feature 3 Section C: Privacy enforcement for student view
    const isPrivileged =
      requestingUser?.roles?.includes(UserRole.ADMIN) ||
      requestingUser?.roles?.includes(UserRole.FACILITY_MANAGER) ||
      requestingUser?.roles?.includes(UserRole.DEPARTMENT_HEAD) ||
      requestingUser?.roles?.includes(UserRole.FACULTY);

    const sanitizedItems = items.map((item) => {
      // Older list reads could mark an unscanned booking completed merely because its slot ended.
      if (item.status === ReservationStatus.COMPLETED && !item.checkInAt && !item.checkOutAt) {
        item = { ...item, status: ReservationStatus.NO_SHOW };
      }
      const isOwner =
        requestingUser &&
        item.user &&
        (item.user._id?.toString() === requestingUser.id ||
          item.user.toString() === requestingUser.id);

      if (isPrivileged || isOwner) {
        return { ...item, checkInGraceMinutes: env.AUTO_RELEASE_GRACE_MINUTES };
      }

      // Redact another student's identity and private notes
      return {
        _id: item._id,
        resource: item.resource,
        startAt: item.startAt,
        endAt: item.endAt,
        timezone: item.timezone,
        status: item.status,
        title: 'Occupied / Reserved',
        description: null,
        user: null,
        isOccupied: true,
        checkInGraceMinutes: env.AUTO_RELEASE_GRACE_MINUTES,
      };
    });

    return {
      items: sanitizedItems,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  /**
   * Generates an ephemeral check-in token for a confirmed reservation.
   * Enforces ownership/ADMIN anti-enumeration 404 policy, status validation,
   * live operational time window, 5 req/min rate limiting, and atomic token invalidation.
   *
   * @param {string|import('mongoose').Types.ObjectId} reservationId - Reservation ID.
   * @param {string|import('mongoose').Types.ObjectId} userId - ID of requesting user.
   * @param {boolean} [isAdmin=false] - Whether the caller has ADMIN privileges.
   * @returns {Promise<{ token: string, expiresAt: string, resourceId: string, validFrom: string, validUntil: string }>} Check-in token payload.
   * @throws {AppError} 404 if not found or unauthorized, 409 if already checked in, 429 if rate limited.
   */
  static async generateCheckInToken(reservationId, userId, isAdmin, options = {}) {
    const { allowEarly = false } = options;
    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    // Anti-enumeration policy: Non-owners and non-admins receive identical 404
    const ownerId =
      reservation.user instanceof Types.ObjectId
        ? reservation.user.toString()
        : reservation.user?._id?.toString() || String(reservation.user);

    if (!isAdmin && ownerId !== userId.toString()) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    // Status validation
    if (reservation.status === ReservationStatus.CHECKED_IN) {
      throw new AppError(409, 'ALREADY_CHECKED_IN', 'Reservation has already been checked in');
    }

    if (reservation.status === ReservationStatus.PENDING) {
      throw new AppError(
        409,
        'RESERVATION_NOT_CONFIRMED',
        'Reservation is awaiting approval and cannot be checked in'
      );
    }

    if (reservation.status !== ReservationStatus.CONFIRMED) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        `Reservation is in ${reservation.status} status and cannot be checked in`
      );
    }

    // Server-time operational window validation: [start - early, start + grace]
    const now = new Date();
    const startAt = new Date(reservation.startAt);
    const endAt = new Date(reservation.endAt);
    const earlyWindowMs = env.CHECKIN_EARLY_MINUTES * 60000;
    const graceWindowMs = env.AUTO_RELEASE_GRACE_MINUTES * 60000;
    const validFrom = new Date(startAt.getTime() - earlyWindowMs);
    const validUntil = new Date(startAt.getTime() + graceWindowMs);

    if (now.getTime() < validFrom.getTime() && !allowEarly && !isAdmin) {
      const minutesRemaining = Math.max(1, Math.ceil((validFrom.getTime() - now.getTime()) / 60000));
      throw new AppError(
        400,
        'CHECKIN_WINDOW_NOT_OPEN',
        `Check-in window opens ${env.CHECKIN_EARLY_MINUTES} minutes before booking start (opens in ${minutesRemaining} min)`
      );
    }

    if (now >= endAt) {
      throw new AppError(400, 'RESERVATION_ENDED', 'Reservation time window has already ended');
    }
    if (now >= validUntil) {
      throw new AppError(
        400,
        'CHECKIN_WINDOW_EXPIRED',
        'Check-in window has expired; reservation has been auto-released'
      );
    }

    // Rate limiting: max 5 requests per reservation per 60 seconds
    const rateLimitKey = `token_gen:${reservation._id.toString()}`;
    if (tokenRateLimiter.isRateLimited(rateLimitKey, 5, 60000)) {
      throw new AppError(
        429,
        'RATE_LIMIT_EXCEEDED',
        'Too many check-in token requests. Please wait a minute before requesting a new token.'
      );
    }

    // Ephemeral token generation: 256 bits of entropy (32 bytes hex = 64 characters)
    const plaintextToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(plaintextToken).digest('hex');
    const expiresAt = new Date(Math.min(now.getTime() + 5 * 60 * 1000, endAt.getTime()));

    // Atomic update invalidating any previous token
    const updated = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: ReservationStatus.CONFIRMED,
        endAt: { $gt: new Date() },
      },
      {
        $set: {
          checkInTokenHash: tokenHash,
          checkInTokenExpiresAt: expiresAt,
        },
        $unset: {
          checkInTokenUsedAt: 1,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation status changed concurrently. Please refresh.'
      );
    }

    const resourceId =
      reservation.resource && typeof reservation.resource === 'object' && '_id' in reservation.resource
        ? reservation.resource._id.toString()
        : String(reservation.resource);

    return {
      token: plaintextToken,
      expiresAt: expiresAt.toISOString(),
      resourceId,
      validFrom: validFrom.toISOString(),
      validUntil: validUntil.toISOString(),
    };
  }

  /**
   * Phase 3.3: Executes QR-based check-in with 10 sequential verification checks,
   * anti-enumeration 404 policy, idempotent re-scan reconciliation, and atomic status transition.
   */
  static async checkIn(params) {
    const { reservationId, userId, userRoles, token, scannedResourceId, allowEarly = false } = params;

    const reservation = await Reservation.findById(reservationId)
      .populate('resource')
      .select('+checkInTokenHash');
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    const ownerId =
      reservation.user instanceof Types.ObjectId
        ? reservation.user.toString()
        : reservation.user?._id?.toString() || String(reservation.user);

    const isOwner = ownerId === userId.toString();
    const isAdmin = userRoles.includes(UserRole.ADMIN);

    // Check c & b: Anti-Enumeration Policy (non-owners and non-admins receive identical 404)
    if (!isOwner && !isAdmin) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    // Helper for timing-safe hash comparison
    const incomingHash = crypto.createHash('sha256').update(token).digest('hex');
    const isMatchingToken = Boolean(
      reservation.checkInTokenHash &&
        reservation.checkInTokenHash.length === incomingHash.length &&
        crypto.timingSafeEqual(Buffer.from(incomingHash, 'hex'), Buffer.from(reservation.checkInTokenHash, 'hex'))
    );

    // Check i: Status & Idempotency Branching
    if (reservation.status === ReservationStatus.CHECKED_IN) {
      if (isMatchingToken && (isOwner || isAdmin)) {
        // Idempotent Return: Zero database writes occur
        return {
          reservationId: reservation._id.toString(),
          status: ReservationStatus.CHECKED_IN,
          checkInAt: reservation.checkInAt ? reservation.checkInAt.toISOString() : new Date().toISOString(),
          checkInMethod: reservation.checkInMethod || 'QR_SCAN',
          isIdempotent: true,
          isAllocated: true,
          allocatedRoom: {
            id: reservation.resource?._id?.toString(),
            name: reservation.resource?.name,
            code: reservation.resource?.code,
            building: reservation.resource?.location?.building,
          },
          bookingTitle: reservation.title,
        };
      }
      throw new AppError(409, 'ALREADY_CHECKED_IN', 'Reservation has already been checked in');
    }

    if (reservation.status === ReservationStatus.PENDING) {
      throw new AppError(
        409,
        'RESERVATION_NOT_CONFIRMED',
        'Reservation is awaiting approval and cannot be checked in'
      );
    }

    if (reservation.status !== ReservationStatus.CONFIRMED) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation is in a terminal status and cannot be checked in'
      );
    }

    // Check j: Server Time Boundaries
    const now = new Date();
    const startAt = new Date(reservation.startAt);
    const endAt = new Date(reservation.endAt);
    const earlyWindowMs = env.CHECKIN_EARLY_MINUTES * 60000;
    const graceWindowMs = env.AUTO_RELEASE_GRACE_MINUTES * 60000;
    const validFrom = new Date(startAt.getTime() - earlyWindowMs);
    const validUntil = new Date(startAt.getTime() + graceWindowMs);

    if (now.getTime() < validFrom.getTime() && !allowEarly && !isAdmin) {
      throw new AppError(
        400,
        'CHECKIN_WINDOW_NOT_OPEN',
        `Check-in window opens ${env.CHECKIN_EARLY_MINUTES} minutes before booking start`
      );
    }

    if (now >= endAt) {
      throw new AppError(400, 'RESERVATION_ENDED', 'Reservation time window has already ended');
    }
    if (now >= validUntil) {
      throw new AppError(
        400,
        'CHECKIN_WINDOW_EXPIRED',
        'Check-in window has expired; reservation has been auto-released'
      );
    }

    // Check e & f: Physical Resource Binding
    const reservationResourceId =
      reservation.resource && typeof reservation.resource === 'object' && '_id' in reservation.resource
        ? reservation.resource._id.toString()
        : String(reservation.resource);

    const resourceCode = reservation.resource?.code ? String(reservation.resource.code).trim().toUpperCase() : null;
    const scannedClean = String(scannedResourceId || '').trim();
    const scannedUpper = scannedClean.toUpperCase();

    const isResourceMatch =
      scannedClean === reservationResourceId ||
      (resourceCode && scannedUpper === resourceCode) ||
      (resourceCode && scannedUpper === `CAMPUSFLOW-DOOR:${resourceCode}:${reservationResourceId.toUpperCase()}`);

    if (!isResourceMatch) {
      throw new AppError(
        400,
        'RESOURCE_MISMATCH',
        `Scanned facility QR code does not match this reservation (${resourceCode || reservationResourceId})`
      );
    }

    // Check d, g & h: Token Cryptographic & Expiry Verification
    if (!isMatchingToken) {
      throw new AppError(400, 'INVALID_CHECKIN_TOKEN', 'Invalid check-in token supplied');
    }

    if (!reservation.checkInTokenExpiresAt || now.getTime() > reservation.checkInTokenExpiresAt.getTime()) {
      throw new AppError(
        400,
        'TOKEN_EXPIRED',
        'Check-in token has expired; please regenerate from your booking view'
      );
    }

    if (reservation.checkInTokenUsedAt != null) {
      throw new AppError(409, 'TOKEN_ALREADY_USED', 'Check-in token has already been consumed');
    }

    // Atomic Commit
    const updated = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: ReservationStatus.CONFIRMED,
        checkInTokenHash: reservation.checkInTokenHash,
        checkInTokenUsedAt: null,
        startAt: { $gt: new Date(Date.now() - graceWindowMs) },
        endAt: { $gt: new Date() },
      },
      {
        $set: {
          status: ReservationStatus.CHECKED_IN,
          checkInAt: now,
          checkedInBy: new Types.ObjectId(userId),
          checkInMethod: 'QR_SCAN',
          checkInTokenUsedAt: now,
        },
      },
      { new: true }
    ).populate('resource');

    if (!updated) {
      // Re-read once and classify
      const refreshed = await Reservation.findById(reservation._id).populate('resource');
      if (refreshed?.status === ReservationStatus.CHECKED_IN && isMatchingToken) {
        return {
          reservationId: refreshed._id.toString(),
          status: ReservationStatus.CHECKED_IN,
          checkInAt: refreshed.checkInAt ? refreshed.checkInAt.toISOString() : now.toISOString(),
          checkInMethod: refreshed.checkInMethod || 'QR_SCAN',
          isIdempotent: true,
          isAllocated: true,
          allocatedRoom: {
            id: refreshed.resource?._id?.toString(),
            name: refreshed.resource?.name,
            code: refreshed.resource?.code,
            building: refreshed.resource?.location?.building,
          },
          bookingTitle: refreshed.title,
        };
      }
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation status was concurrently modified'
      );
    }

    return {
      reservationId: updated._id.toString(),
      status: ReservationStatus.CHECKED_IN,
      checkInAt: updated.checkInAt ? updated.checkInAt.toISOString() : now.toISOString(),
      checkInMethod: 'QR_SCAN',
      isAllocated: true,
      allocatedRoom: {
        id: updated.resource?._id?.toString(),
        name: updated.resource?.name,
        code: updated.resource?.code,
        building: updated.resource?.location?.building,
      },
      bookingTitle: updated.title,
    };
  }

  /**
   * Phase 3.3: Admin manual staff override check-in with mandatory justification (10-500 chars).
   * Permitted up to endAt even after the automated grace window.
   */
  static async manualCheckIn(params) {
    const { reservationId, adminUserId, justification } = params;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    if (reservation.status === ReservationStatus.CHECKED_IN) {
      throw new AppError(409, 'ALREADY_CHECKED_IN', 'Reservation has already been checked in');
    }

    if (reservation.status === ReservationStatus.PENDING) {
      throw new AppError(
        409,
        'RESERVATION_NOT_CONFIRMED',
        'Reservation is awaiting approval and cannot be checked in'
      );
    }

    if (reservation.status !== ReservationStatus.CONFIRMED) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        `Reservation is in ${reservation.status} status and cannot be checked in`
      );
    }

    const now = new Date();
    const startAt = new Date(reservation.startAt);
    const endAt = new Date(reservation.endAt);
    const earlyWindowMs = env.CHECKIN_EARLY_MINUTES * 60000;
    const validFrom = new Date(startAt.getTime() - earlyWindowMs);

    if (now.getTime() < validFrom.getTime()) {
      throw new AppError(
        400,
        'CHECKIN_WINDOW_NOT_OPEN',
        `Check-in window opens ${env.CHECKIN_EARLY_MINUTES} minutes before booking start`
      );
    }

    if (now.getTime() >= endAt.getTime()) {
      throw new AppError(
        400,
        'RESERVATION_ENDED',
        'Reservation time window has already ended'
      );
    }

    if (now >= new Date(startAt.getTime() + env.AUTO_RELEASE_GRACE_MINUTES * 60000)) {
      throw new AppError(400, 'CHECKIN_WINDOW_EXPIRED', 'The check-in grace period has ended');
    }
    const trimmedJustification = justification.trim();
    if (trimmedJustification.length < 10 || trimmedJustification.length > 500) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Justification must be between 10 and 500 characters'
      );
    }

    const updated = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: ReservationStatus.CONFIRMED,
      },
      {
        $set: {
          status: ReservationStatus.CHECKED_IN,
          checkInAt: now,
          checkedInBy: new Types.ObjectId(adminUserId),
          checkInMethod: 'ADMIN_MANUAL',
          checkInNotes: trimmedJustification,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation status was concurrently modified'
      );
    }

    return {
      reservationId: updated._id.toString(),
      status: ReservationStatus.CHECKED_IN,
      checkInAt: updated.checkInAt ? updated.checkInAt.toISOString() : now.toISOString(),
      checkInMethod: 'ADMIN_MANUAL',
    };
  }

  /**
   * Phase 3.3: Early checkout / completion. Transitions from CHECKED_IN to COMPLETED,
   * setting checkOutAt and instantly freeing slot capacity.
   */
  static async checkout(params) {
    const { reservationId, userId, userRoles } = params;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    const ownerId =
      reservation.user instanceof Types.ObjectId
        ? reservation.user.toString()
        : reservation.user?._id?.toString() || String(reservation.user);

    const isOwner = ownerId === userId.toString();
    const isAdmin = userRoles.includes(UserRole.ADMIN);

    if (!isOwner && !isAdmin) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    if (reservation.status !== ReservationStatus.CHECKED_IN) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Only checked-in reservations can be checked out'
      );
    }

    const now = new Date();
    const updated = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: ReservationStatus.CHECKED_IN,
      },
      {
        $set: {
          status: ReservationStatus.COMPLETED,
          checkOutAt: now,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation status was concurrently modified'
      );
    }

    return {
      reservationId: updated._id.toString(),
      status: ReservationStatus.COMPLETED,
      checkOutAt: updated.checkOutAt ? updated.checkOutAt.toISOString() : now.toISOString(),
    };
  }

  /**
   * Phase 3.3: Administrative pardon for a NO_SHOW reservation.
   * Clears the strike from dynamic quota/suspension evaluations.
   */
  static async pardonNoShow(params) {
    const { reservationId, adminUserId, reason } = params;

    const reservation = await Reservation.findById(reservationId);
    if (!reservation) {
      throw new AppError(404, 'RESERVATION_NOT_FOUND', 'Reservation not found');
    }

    if (reservation.status !== ReservationStatus.NO_SHOW) {
      throw new AppError(
        409,
        'PARDON_NOT_ALLOWED',
        'Only reservations in NO_SHOW status can be pardoned'
      );
    }

    if (reservation.noShowPardoned === true) {
      throw new AppError(
        409,
        'ALREADY_PARDONED',
        'Reservation has already been pardoned'
      );
    }

    const trimmedReason = reason.trim();
    if (trimmedReason.length < 10 || trimmedReason.length > 500) {
      throw new AppError(
        400,
        'VALIDATION_ERROR',
        'Pardon reason must be between 10 and 500 characters'
      );
    }

    const updated = await Reservation.findOneAndUpdate(
      {
        _id: reservation._id,
        status: ReservationStatus.NO_SHOW,
        noShowPardoned: { $ne: true },
      },
      {
        $set: {
          noShowPardoned: true,
          noShowPardonedBy: new Types.ObjectId(adminUserId),
          noShowPardonReason: trimmedReason,
        },
      },
      { new: true }
    );

    if (!updated) {
      throw new AppError(
        409,
        'INVALID_RESERVATION_STATUS',
        'Reservation was concurrently modified'
      );
    }

    return {
      reservationId: updated._id.toString(),
      status: ReservationStatus.NO_SHOW,
      noShowPardoned: true,
      noShowPardonedBy: adminUserId,
      noShowPardonReason: updated.noShowPardonReason || trimmedReason,
    };
  }
}
