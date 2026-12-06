import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCreateBookingBody } from '../src/validators/booking.validator.js';

const booking = {
  resourceId: '0123456789abcdef01234567',
  title: 'Study group',
  description: 'Group study',
  timezone: 'Asia/Kolkata',
  startAt: '2027-01-01T04:30:00.000Z',
  endAt: '2027-01-01T05:30:00.000Z',
};

test('accepts whole hours in the reservation timezone', () => {
  assert.equal(validateCreateBookingBody(booking).success, true);
});

test('rejects half-hour and fractional-second reservation times', () => {
  for (const changes of [
    { startAt: '2027-01-01T05:00:00.000Z' },
    { endAt: '2027-01-01T06:00:00.000Z' },
    { startAt: '2027-01-01T04:30:00.001Z' },
  ]) {
    assert.equal(validateCreateBookingBody({ ...booking, ...changes }).success, false);
  }
});
