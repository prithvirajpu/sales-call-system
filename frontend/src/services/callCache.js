const KEY_PREFIX = "sales_call_payload:";

function storageKey(callId) {
  return `${KEY_PREFIX}${callId}`;
}

export function saveCallPayload(payload) {
  const callId = payload?.call?.id;
  if (!callId || typeof window === "undefined" || !window.sessionStorage) {
    return;
  }
  try {
    const existing = getCallPayload(callId);
    const merged = existing
      ? {
          ...existing,
          ...payload,
          lead: payload.lead !== undefined ? payload.lead : existing.lead,
          metrics: payload.metrics ?? existing.metrics,
          call: payload.call ?? existing.call,
        }
      : payload;
    window.sessionStorage.setItem(storageKey(callId), JSON.stringify(merged));
  } catch {
    // Ignore sessionStorage quota or privacy-mode errors.
  }
}

export function getCallPayload(callId) {
  if (!callId || typeof window === "undefined" || !window.sessionStorage) {
    return null;
  }
  try {
    const raw = window.sessionStorage.getItem(storageKey(callId));
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function removeCallPayload(callId) {
  if (!callId || typeof window === "undefined" || !window.sessionStorage) {
    return;
  }
  try {
    window.sessionStorage.removeItem(storageKey(callId));
  } catch {
    // Ignore storage errors.
  }
}
