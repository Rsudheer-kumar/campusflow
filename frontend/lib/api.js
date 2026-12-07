/**
 * CampusFlow Web - API Client
 * Centralized, typed API abstraction connecting the Next.js frontend to the Express backend.
 * Provides resilient credential handling, authorization header injection,
 * and transparent 401 refresh token retry.
 */
export class ApiError extends Error {
    code;
    status;
    details;
    constructor(message, code = "UNKNOWN_ERROR", status = 500, details) {
        super(message);
        this.name = "ApiError";
        this.code = code;
        this.status = status;
        this.details = details;
    }
}
// ─── Token & User Management ───────────────────────────────────────────────────
let memoryAccessToken = null;
let memoryUser = null;

export function getStoredAccessToken() {
    if (memoryAccessToken)
        return memoryAccessToken;
    if (typeof window !== "undefined") {
        return localStorage.getItem("cf_access_token");
    }
    return null;
}

export function setStoredAccessToken(token) {
    memoryAccessToken = token;
    if (typeof window !== "undefined") {
        if (token) {
            localStorage.setItem("cf_access_token", token);
        }
        else {
            localStorage.removeItem("cf_access_token");
        }
    }
}

export function getStoredUser() {
    if (memoryUser)
        return memoryUser;
    if (typeof window !== "undefined") {
        try {
            const raw = localStorage.getItem("cf_user");
            return raw ? JSON.parse(raw) : null;
        } catch {
            return null;
        }
    }
    return null;
}

export function setStoredUser(user) {
    memoryUser = user;
    if (typeof window !== "undefined") {
        if (user) {
            localStorage.setItem("cf_user", JSON.stringify(user));
        } else {
            localStorage.removeItem("cf_user");
        }
    }
}
// ─── HTTP Core Transport ───────────────────────────────────────────────────────
const BASE_URL = process.env.NEXT_PUBLIC_API_URL || "/api";

let prewarmPromise = null;

/**
 * Sends a lightweight, non-blocking health check ping to wake up the backend.
 * Crucial for cloud platforms like Render where free instances spin down after inactivity.
 */
export function prewarmBackend() {
    if (typeof window === "undefined") return Promise.resolve(false);
    if (prewarmPromise) return prewarmPromise;
    prewarmPromise = fetch(`${BASE_URL}/health`, { method: "GET", cache: "no-store" })
        .then((res) => res.ok)
        .catch(() => false);
    return prewarmPromise;
}

let lastRefreshStatus = null;
let activeRefreshPromise = null;

async function executeTokenRefresh() {
    if (activeRefreshPromise) {
        return activeRefreshPromise;
    }
    activeRefreshPromise = (async () => {
        try {
            const refreshRes = await fetch(`${BASE_URL}/auth/refresh`, {
                method: "POST",
                credentials: "include",
            });
            lastRefreshStatus = refreshRes.status;
            if (refreshRes.ok) {
                const refreshData = await refreshRes.json();
                if (refreshData?.data?.accessToken) {
                    setStoredAccessToken(refreshData.data.accessToken);
                    if (refreshData?.data?.user) {
                        setStoredUser(refreshData.data.user);
                    }
                    return refreshData.data;
                }
            }
            // Only clear stored tokens if the server explicitly confirms 401 Unauthorized (session expired/revoked)
            // Do NOT clear on 429 rate limit, 500 server error, or transient connection blips
            if (refreshRes.status === 401) {
                setStoredAccessToken(null);
                setStoredUser(null);
            }
            return null;
        } catch {
            lastRefreshStatus = 0;
            // Network failure or temporary error: preserve cached tokens
            return null;
        } finally {
            activeRefreshPromise = null;
        }
    })();
    return activeRefreshPromise;
}

async function request(endpoint, options = {}, retryCount = 0) {
    const url = endpoint.startsWith("http") ? endpoint : `${BASE_URL}${endpoint}`;
    const { skipAuth = false, ...requestOptions } = options;
    const headers = new Headers(requestOptions.headers || {});
    if (!headers.has("Content-Type") && !(requestOptions.body instanceof FormData)) {
        headers.set("Content-Type", "application/json");
    }

    let token = skipAuth ? null : getStoredAccessToken();
    // If attempting an authenticated endpoint before token initialization in browser, try silent refresh first
    if (!skipAuth && !token && !endpoint.includes("/auth/") && typeof window !== "undefined" && retryCount === 0) {
        const refreshData = await executeTokenRefresh();
        if (refreshData?.accessToken) {
            token = refreshData.accessToken;
        } else if (lastRefreshStatus === 401) {
            throw new ApiError("Session expired. Please log in again.", "UNAUTHORIZED", 401);
        }
    }

    if (token && !headers.has("Authorization")) {
        headers.set("Authorization", `Bearer ${token}`);
    }
    const fetchOptions = {
        ...requestOptions,
        headers,
        credentials: "include", // Transmit cf_refresh cookie
    };
    let res;
    try {
        res = await fetch(url, fetchOptions);
    }
    catch (netErr) {
        if (retryCount < 2) {
            await new Promise((resolve) => setTimeout(resolve, 1500 * (retryCount + 1)));
            return request(endpoint, options, retryCount + 1);
        }
        throw new ApiError("Unable to connect to CampusFlow server. Please check your network or server status.", "NETWORK_ERROR", 0);
    }
    // Handle cloud server cold starts (Render spin-up 500, 502 Bad Gateway, 503, 504 Gateway Timeout)
    if ((res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504) && retryCount < 2) {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (retryCount + 1)));
        return request(endpoint, options, retryCount + 1);
    }
    // Handle 401 Unauthorized transparent token refresh
    if (res.status === 401 && retryCount === 0 && !endpoint.includes("/auth/")) {
        const refreshData = await executeTokenRefresh();
        if (refreshData?.accessToken) {
            return request(endpoint, options, 1);
        }
    }
    let body;
    try {
        body = await res.json();
    }
    catch {
        body = null;
    }
    if (!res.ok) {
        const errorBody = body;
        const errorCode = errorBody?.error?.code || `HTTP_${res.status}`;
        let errorMessage = errorBody?.error?.message || res.statusText;
        if (!errorMessage && (res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504)) {
            errorMessage = "CampusFlow server is warming up from sleep mode. Please try again in a few seconds.";
        }
        errorMessage = errorMessage || "An unexpected error occurred";
        const details = errorBody?.error?.details;
        throw new ApiError(errorMessage, errorCode, res.status, details);
    }
    const successBody = body;
    return successBody.data;
}
// ─── API Client Methods ─────────────────────────────────────────────────────────
export const api = {
    // Authentication
    auth: {
        login: async (email, password) => {
            const data = await request("/auth/login", {
                method: "POST",
                body: JSON.stringify({ email, password }),
            });
            setStoredAccessToken(data.accessToken);
            if (data.user) {
                setStoredUser(data.user);
            }
            return data;
        },
        register: async (payload) => {
            const data = await request("/auth/register", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            setStoredAccessToken(null);
            setStoredUser(null);
            return data;
        },
        refresh: async () => {
            const data = await executeTokenRefresh();
            if (!data) {
                if (lastRefreshStatus === 401) {
                    throw new ApiError("Session expired. Please sign in again.", "UNAUTHORIZED", 401);
                }
                throw new ApiError("Backend is warming up or temporarily unreachable", "SERVICE_UNAVAILABLE", 503);
            }
            return data;
        },
        logout: async () => {
            try {
                await request("/auth/logout", { method: "POST" });
            }
            catch (err) {
                if (err?.status !== 401) {
                    console.warn("Logout request failed:", err);
                }
            }
            finally {
                setStoredAccessToken(null);
                setStoredUser(null);
            }
        },
        getProfile: async () => {
            return request("/auth/profile");
        },
        updateProfile: async (payload) => {
            return request("/auth/profile", {
                method: "PATCH",
                body: JSON.stringify(payload),
            });
        },
    },
    // Resources
    resources: {
        /**
         * @typedef {Object} ResourceListParams
         * @property {string} [search] - Substring query across name, code, or building.
         * @property {string} [building] - Filter facilities by building name.
         * @property {string} [status] - Filter by operational status (e.g. 'ACTIVE').
         * @property {string} [resourceType] - Filter by category or resource type ID.
         * @property {number} [page=1] - 1-based page index.
         * @property {number} [limit=50] - Number of items per page.
         */

        /**
         * Fetches a paginated list of campus facilities.
         *
         * @param {ResourceListParams} [params] - Query filters and pagination.
         * @returns {Promise<{ resources: Array<Object>, total: number, page: number, totalPages: number }>}
         */
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.search)
                searchParams.set("search", params.search);
            if (params.building)
                searchParams.set("building", params.building);
            if (params.status)
                searchParams.set("status", params.status);
            if (params.resourceType)
                searchParams.set("resourceType", params.resourceType);
            if (params.page)
                searchParams.set("page", String(params.page));
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            const query = searchParams.toString();
            // Catalogue discovery is an optional-auth endpoint. Avoid attaching
            // stale access tokens so students can still see public facilities.
            const payload = await request(`/resources${query ? `?${query}` : ""}`, { skipAuth: true });
            const resources = Array.isArray(payload)
                ? payload
                : payload?.resources || payload?.data?.resources || [];
            return {
                ...(payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {}),
                resources,
            };
        },
        getById: async (id) => {
            return request(`/resources/${id}`);
        },
        create: async (payload) => {
            return request("/resources", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        update: async (id, payload) => {
            return request(`/resources/${id}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },
        archive: async (id) => {
            return request(`/resources/${id}`, {
                method: "DELETE",
            });
        },
        updateStatus: async (id, payload) => {
            return request(`/resources/${id}/status`, {
                method: "PATCH",
                body: JSON.stringify(payload),
            });
        },
        getTypes: async () => {
            return request("/resources/types");
        },
        bulkImport: async (csv) => {
            return request("/resources/bulk-import", {
                method: "POST",
                body: JSON.stringify({ csv }),
            });
        },
        addPhoto: async (id, photo) => {
            return request(`/resources/${id}/photos`, {
                method: "POST",
                body: JSON.stringify(photo),
            });
        },
        deletePhoto: async (id, photoId) => {
            return request(`/resources/${id}/photos/${photoId}`, {
                method: "DELETE",
            });
        },
        setPrimaryPhoto: async (id, photoId) => {
            return request(`/resources/${id}/photos/${photoId}/primary`, {
                method: "PUT",
            });
        },
    },
    // Timetable Sessions (Phase 3.1)
    timetables: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.resourceId)
                searchParams.set("resourceId", params.resourceId);
            if (params.academicTerm)
                searchParams.set("academicTerm", params.academicTerm);
            // Prefer explicit startAt/endAt; fall back to legacy startDate/endDate aliases
            const sa = params.startAt ?? params.startDate;
            const ea = params.endAt ?? params.endDate;
            if (sa)
                searchParams.set("startAt", sa);
            if (ea)
                searchParams.set("endAt", ea);
            if (params.page)
                searchParams.set("page", String(params.page));
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            const query = searchParams.toString();
            return request(`/timetables${query ? `?${query}` : ""}`);
        },
    },
    // Bookings & Availability
    bookings: {
        /**
         * @typedef {Object} BookingListParams
         * @property {string} [status] - Filter by booking status ('CONFIRMED', 'PENDING', 'CHECKED_IN', etc.).
         * @property {string} [resourceId] - Filter by specific facility/room ID.
         * @property {string} [startAt] - Start ISO date string for range filtering.
         * @property {string} [endAt] - End ISO date string for range filtering.
         * @property {number} [page=1] - 1-based page number.
         * @property {number} [limit=50] - Number of records per page.
         */

        /**
         * Retrieves a list of user or facility reservations.
         *
         * @param {BookingListParams} [params] - Query options.
         * @returns {Promise<{ bookings: Array<Object>, items: Array<Object>, total: number, page: number, limit: number, totalPages: number }>}
         */
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.status)
                searchParams.set("status", params.status);
            if (params.resourceId)
                searchParams.set("resourceId", params.resourceId);
            if (params.startAt)
                searchParams.set("startAt", params.startAt);
            if (params.endAt)
                searchParams.set("endAt", params.endAt);
            if (params.page)
                searchParams.set("page", String(params.page));
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            const query = searchParams.toString();
            const raw = await request(`/bookings${query ? `?${query}` : ""}`);
            const list = raw?.bookings || raw?.items || [];
            return {
                bookings: list,
                items: list,
                total: raw?.total ?? list.length,
                page: raw?.page ?? 1,
                limit: raw?.limit ?? 50,
                totalPages: raw?.totalPages ?? 1,
            };
        },
        getById: async (id) => {
            return request(`/bookings/${id}`);
        },
        /**
         * Creates a new resource reservation.
         *
         * @param {Object} payload - Reservation parameters.
         * @param {string} payload.resourceId - Target facility ID.
         * @param {string} payload.startAt - ISO start timestamp.
         * @param {string} payload.endAt - ISO end timestamp.
         * @param {string} payload.title - Booking purpose/title.
         * @param {string} [payload.description] - Optional details.
         * @returns {Promise<{ booking: Object }>} Result payload containing the created reservation.
         */
        create: async (payload) => {
            const res = await request("/bookings", {
                method: "POST",
                body: JSON.stringify(payload),
            });
            const booking = (res && "booking" in res && res.booking) ? res.booking : res;
            return { booking };
        },
        cancel: async (id, reason) => {
            const res = await request(`/bookings/${id}/cancel`, {
                method: "POST",
                body: JSON.stringify(reason ? { reason } : {}),
            });
            const booking = (res && "booking" in res && res.booking) ? res.booking : res;
            return { booking };
        },
        approve: async (id, comment) => {
            const res = await request(`/bookings/${id}/approve`, {
                method: "POST",
                body: JSON.stringify(comment ? { comment } : {}),
            });
            const booking = (res && "booking" in res && res.booking) ? res.booking : res;
            return { booking };
        },
        reject: async (id, reason) => {
            const res = await request(`/bookings/${id}/reject`, {
                method: "POST",
                body: JSON.stringify({ reason }),
            });
            const booking = (res && "booking" in res && res.booking) ? res.booking : res;
            return { booking };
        },
        getCheckInToken: async (id, options = {}) => {
            const query = options.allowEarly ? "?allowEarly=true" : "";
            return request(`/bookings/${id}/check-in-token${query}`, {
                method: "POST",
            });
        },
        checkIn: async (id, payload) => {
            return request(`/bookings/${id}/check-in`, {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        manualCheckIn: async (id, payload) => {
            return request(`/bookings/${id}/manual-check-in`, {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        checkout: async (id) => {
            return request(`/bookings/${id}/checkout`, {
                method: "POST",
            });
        },
        pardonNoShow: async (id, payload) => {
            return request(`/bookings/${id}/pardon-no-show`, {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        checkAvailability: async (params) => {
            const searchParams = new URLSearchParams({
                resourceId: params.resourceId,
                startAt: params.startAt,
                endAt: params.endAt,
            });
            return request(`/bookings/availability?${searchParams.toString()}`);
        },
        getBuildingAvailability: async (params) => {
            const searchParams = new URLSearchParams({
                building: params.building,
                startAt: params.startAt,
                endAt: params.endAt,
            });
            if (params.timezone)
                searchParams.set("timezone", params.timezone);
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            if (params.userId)
                searchParams.set("userId", params.userId);
            return request(`/bookings/availability/building?${searchParams.toString()}`);
        },

        getSlots: async (params) => {
            const searchParams = new URLSearchParams({
                resourceId: params.resourceId,
                date: params.date,
            });
            if (params.timezone)
                searchParams.set("timezone", params.timezone);
            if (params.durationMinutes)
                searchParams.set("durationMinutes", String(params.durationMinutes));
            return request(`/bookings/slots?${searchParams.toString()}`);
        },
    },
    // Approvals Queue (Phase 3.2)
    approvals: {
        getPending: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.page)
                searchParams.set("page", String(params.page));
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            if (params.sortBy)
                searchParams.set("sortBy", params.sortBy);
            const query = searchParams.toString();
            return request(`/approvals/pending${query ? `?${query}` : ""}`);
        },
    },
    // Approval Policy Administration (Phase 3.2)
    approvalPolicies: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.scopeType)
                searchParams.set("scopeType", params.scopeType);
            if (params.resourceId)
                searchParams.set("resourceId", params.resourceId);
            if (params.resourceTypeId)
                searchParams.set("resourceTypeId", params.resourceTypeId);
            if (params.requesterRole)
                searchParams.set("requesterRole", params.requesterRole);
            if (params.isActive !== undefined)
                searchParams.set("isActive", String(params.isActive));
            if (params.page)
                searchParams.set("page", String(params.page));
            if (params.limit)
                searchParams.set("limit", String(params.limit));
            const query = searchParams.toString();
            return request(`/approval-policies${query ? `?${query}` : ""}`);
        },
        getById: async (id) => {
            return request(`/approval-policies/${id}`);
        },
        create: async (payload) => {
            return request("/approval-policies", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        update: async (id, payload) => {
            return request(`/approval-policies/${id}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },
        toggleStatus: async (id, isActive) => {
            return request(`/approval-policies/${id}/status`, {
                method: "PATCH",
                body: JSON.stringify({ isActive }),
            });
        },
        archive: async (id) => {
            return request(`/approval-policies/${id}`, {
                method: "DELETE",
            });
        },
    },
    // Institutional Analytics (Phase 3.5)
    analytics: {
        getOverview: async () => {
            return request("/analytics/overview");
        },
    },
    // Operating Hours & Availability Rules (Phase 2 - M2)
    availabilityRules: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.resource) searchParams.set("resource", params.resource);
            if (params.isActive !== undefined) searchParams.set("isActive", String(params.isActive));
            const query = searchParams.toString();
            return request(`/availability-rules${query ? `?${query}` : ""}`);
        },
        getById: async (id) => {
            return request(`/availability-rules/${id}`);
        },
        create: async (payload) => {
            return request("/availability-rules", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        update: async (id, payload) => {
            return request(`/availability-rules/${id}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },
        delete: async (id, reason) => {
            return request(`/availability-rules/${id}`, {
                method: "DELETE",
                body: reason ? JSON.stringify({ reason }) : undefined,
            });
        },
        deactivate: async (id, reason) => {
            return request(`/availability-rules/${id}/deactivate`, {
                method: "POST",
                body: JSON.stringify({ reason }),
            });
        },
        activate: async (id) => {
            return request(`/availability-rules/${id}/activate`, {
                method: "POST",
            });
        },
    },
    // Blackouts & Holidays (Phase 2 - M2)
    blackouts: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.resource) searchParams.set("resource", params.resource);
            if (params.category) searchParams.set("category", params.category);
            if (params.isActive !== undefined) searchParams.set("isActive", String(params.isActive));
            const query = searchParams.toString();
            return request(`/blackouts${query ? `?${query}` : ""}`);
        },
        getById: async (id) => {
            return request(`/blackouts/${id}`);
        },
        create: async (payload) => {
            return request("/blackouts", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        update: async (id, payload) => {
            return request(`/blackouts/${id}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },
        delete: async (id) => {
            return request(`/blackouts/${id}`, {
                method: "DELETE",
            });
        },
    },
    // Departmental & Role Quotas (Phase 2 - M2)
    quotas: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.subjectType) searchParams.set("subjectType", params.subjectType);
            if (params.scopeType) searchParams.set("scopeType", params.scopeType);
            if (params.department) searchParams.set("department", params.department);
            if (params.role) searchParams.set("role", params.role);
            if (params.isActive !== undefined) searchParams.set("isActive", String(params.isActive));
            const query = searchParams.toString();
            return request(`/quotas${query ? `?${query}` : ""}`);
        },
        getById: async (id) => {
            return request(`/quotas/${id}`);
        },
        create: async (payload) => {
            return request("/quotas", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        update: async (id, payload) => {
            return request(`/quotas/${id}`, {
                method: "PUT",
                body: JSON.stringify(payload),
            });
        },
        delete: async (id) => {
            return request(`/quotas/${id}`, {
                method: "DELETE",
            });
        },
    },
    // Holiday Management (Feature 1)
    holidays: {
        list: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.year) searchParams.set("year", String(params.year));
            if (params.startDate) searchParams.set("startDate", params.startDate);
            if (params.endDate) searchParams.set("endDate", params.endDate);
            if (params.date) searchParams.set("date", params.date);
            if (params.category) searchParams.set("category", params.category);
            const query = searchParams.toString();
            return request(`/holidays${query ? `?${query}` : ""}`, { cache: "no-store", skipAuth: true });
        },
        declare: async (payload) => {
            return request("/holidays/declare", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        revoke: async (id, reason) => {
            return request(`/holidays/${id}/revoke`, {
                method: "PATCH",
                body: JSON.stringify({ reason }),
            });
        },
        syncPublic: async (year) => {
            return request("/holidays/sync-public", {
                method: "POST",
                body: JSON.stringify({ year }),
            });
        },
    },
    // Emergency HOD Booking (Feature 2)
    emergencyBookings: {
        search: async (params = {}) => {
            const searchParams = new URLSearchParams();
            if (params.startAt) searchParams.set("startAt", params.startAt);
            if (params.endAt) searchParams.set("endAt", params.endAt);
            if (params.requiredCapacity) searchParams.set("requiredCapacity", String(params.requiredCapacity));
            if (params.requiredEquipment) searchParams.set("requiredEquipment", params.requiredEquipment);
            if (params.isMeeting !== undefined) searchParams.set("isMeeting", String(params.isMeeting));
            if (params.timezone) searchParams.set("timezone", params.timezone);
            const query = searchParams.toString();
            return request(`/emergency-bookings/search${query ? `?${query}` : ""}`);
        },
        request: async (payload) => {
            return request("/emergency-bookings/request", {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
        action: async (id, payload) => {
            return request(`/emergency-bookings/${id}/action`, {
                method: "POST",
                body: JSON.stringify(payload),
            });
        },
    },
    // Health & System Readiness
    health: {
        check: async () => {
            return request("/health", { skipAuth: true });
        },
        ping: prewarmBackend,
    },
};
