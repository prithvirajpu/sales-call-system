const rawApiBase = import.meta.env.VITE_API_BASE_URL || "http://localhost:8000";
const rawWsBase = import.meta.env.VITE_WS_BASE_URL || "ws://localhost:8000";

export const API_BASE_URL = rawApiBase.replace(/\/+$/, "");
export const WS_BASE_URL = rawWsBase.replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(message, { status = 0, code = "api_error", details = null } = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request(path, options = {}) {
  const url = `${API_BASE_URL}${path}`;
  const headers = {
    Accept: "application/json",
    ...(options.body ? { "Content-Type": "application/json" } : {}),
    ...options.headers,
  };

  let response;
  try {
    response = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError("Unable to reach the backend API server.", {
      status: 0,
      code: "network_error",
    });
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    const err = data?.error;
    throw new ApiError(
      err?.message || `Request failed with status ${response.status}.`,
      {
        status: response.status,
        code: err?.code || "request_failed",
        details: err?.details ?? null,
      }
    );
  }

  return data;
}

function toQueryString(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      search.set(key, String(value).trim());
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : "";
}

export function lookupLeadByPhone(phone) {
  return request(`/api/leads/lookup/${toQueryString({ phone })}`);
}

export function listLeads(params = {}) {
  return request(`/api/leads/${toQueryString(params)}`);
}

export function quickCreateLead(payload) {
  return request("/api/leads/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function logOutboundCall(payload) {
  return request("/api/calls/outbound/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function fetchRecentCalls(params = {}) {
  return request(`/api/calls/recent/${toQueryString(params)}`);
}

export function triggerIncomingCallWebhook(payload) {
  return request("/api/webhooks/incoming-call/", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function updateCallStatus(callId, payload) {
  return request(`/api/calls/${callId}/status/`, {
    method: "PATCH",
    body: JSON.stringify(payload),
  });
}

export function fetchActiveCall() {
  return request("/api/calls/active/");
}
