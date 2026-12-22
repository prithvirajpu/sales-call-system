import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Headphones,
  Moon,
  RefreshCw,
  Search,
  Sun,
  UserPlus,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  fetchActiveCall,
  fetchRecentCalls,
  logOutboundCall,
  updateCallStatus,
} from "../../api/client.js";
import { useCallSocket } from "../../hooks/useCallSocket.js";
import { useTheme } from "../../hooks/useTheme.js";
import {
  getCallPayload,
  removeCallPayload,
  saveCallPayload,
} from "../../services/callCache.js";
import {
  formatDuration,
  formatTimestamp,
  getCallStatusMeta,
} from "../../services/format.js";
import QuickCreateLeadModal from "../leads/QuickCreateLeadModal.jsx";
import CallPopupOverlay from "../screenpop/CallPopupOverlay.jsx";

const MAX_POPUPS = 5;
const RING_TIMEOUT_MS = 45000;
const TERMINAL_STATUSES = new Set(["REJECTED", "MISSED", "COMPLETED"]);

function mergeWithCachedPayload(payload) {
  const callId = payload?.call?.id;
  const cached = callId ? getCallPayload(callId) : null;
  if (!cached) return payload;
  return {
    ...cached,
    ...payload,
    lead: payload.lead !== undefined ? payload.lead : cached.lead,
    metrics: payload.metrics ?? cached.metrics,
    call: payload.call ?? cached.call,
  };
}

export default function SalesView() {
  const { theme, toggleTheme } = useTheme();
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [popups, setPopups] = useState([]);
  const [busyCallId, setBusyCallId] = useState(null);

  const [createModalPhone, setCreateModalPhone] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const activeCallRef = useRef(null);
  const ringTimeoutRef = useRef(null);

  const clearRingTimeout = useCallback(() => {
    if (ringTimeoutRef.current !== null) {
      window.clearTimeout(ringTimeoutRef.current);
      ringTimeoutRef.current = null;
    }
  }, []);

  const resetActiveCall = useCallback(
    (targetCallId = null) => {
      if (targetCallId === null || activeCallRef.current?.id === targetCallId) {
        clearRingTimeout();
        activeCallRef.current = null;
      }
    },
    [clearRingTimeout]
  );

  useEffect(() => clearRingTimeout, [clearRingTimeout]);

  const loadRecentCalls = useCallback(async ({ silent = false } = {}) => {
    if (!silent) setLoading(true);
    setApiError("");
    try {
      const data = await fetchRecentCalls({ limit: 50 });
      setCalls(Array.isArray(data) ? data : []);
    } catch (err) {
      setApiError(err.message || "Failed to load recent calls.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  const handleCallStatusUpdated = useCallback(
    (payload) => {
      const updatedCall = payload?.call;
      if (!updatedCall) return;

      const merged = mergeWithCachedPayload(payload);
      saveCallPayload(merged);
      const nextStatus = merged.status || updatedCall.status;

      setPopups((prev) =>
        prev.map((item) =>
          item.call?.id === updatedCall.id
            ? {
                ...item,
                status: nextStatus,
                call: updatedCall,
                lead: merged.lead !== undefined ? merged.lead : item.lead,
                metrics: merged.metrics ?? item.metrics,
              }
            : item
        )
      );

      if (nextStatus === "ANSWERED" && activeCallRef.current?.id === updatedCall.id) {
        clearRingTimeout();
        activeCallRef.current = { id: updatedCall.id, status: "ANSWERED" };
      } else if (TERMINAL_STATUSES.has(nextStatus)) {
        resetActiveCall(updatedCall.id);
      }

      loadRecentCalls({ silent: true });
    },
    [clearRingTimeout, loadRecentCalls, resetActiveCall]
  );

  const scheduleRingTimeout = useCallback(
    (callId) => {
      clearRingTimeout();
      if (!callId) return;
      ringTimeoutRef.current = window.setTimeout(async () => {
        if (
          activeCallRef.current?.id !== callId ||
          activeCallRef.current?.status !== "RINGING"
        ) {
          return;
        }
        ringTimeoutRef.current = null;
        try {
          const result = await updateCallStatus(callId, {
            status: "MISSED",
            duration_sec: 0,
          });
          handleCallStatusUpdated(result);
        } catch {
          resetActiveCall(callId);
        }
      }, RING_TIMEOUT_MS);
    },
    [clearRingTimeout, handleCallStatusUpdated, resetActiveCall]
  );

  const upsertIncomingPopup = useCallback(
    (rawPayload) => {
      // Never filter incoming rings by pipeline; merge with sessionStorage fallback.
      const payload = mergeWithCachedPayload(rawPayload);
      saveCallPayload(payload);

      const callId = payload.call?.id ?? null;
      const incomingStatus = payload.status || payload.call?.status || "RINGING";
      const popupId = callId
        ? `call-${callId}`
        : `phone-${payload.phone}-${Date.now()}`;

      setPopups((prev) => {
        const filtered = prev.filter(
          (item) => item.id !== popupId && !(callId && item.call?.id === callId)
        );
        return [
          {
            ...payload,
            status: incomingStatus,
            id: popupId,
          },
          ...filtered,
        ].slice(0, MAX_POPUPS);
      });

      if ((incomingStatus === "RINGING" || incomingStatus === "ANSWERED") && callId) {
        activeCallRef.current = { id: callId, status: incomingStatus };
        if (incomingStatus === "RINGING") {
          scheduleRingTimeout(callId);
        } else {
          clearRingTimeout();
        }
      }
    },
    [clearRingTimeout, scheduleRingTimeout]
  );

  const handleIncomingCall = useCallback(
    (payload) => {
      upsertIncomingPopup(payload);
      loadRecentCalls({ silent: true });
    },
    [loadRecentCalls, upsertIncomingPopup]
  );

  // Hydrate latest active call (RINGING or ANSWERED) and recent calls on /sales mount.
  useEffect(() => {
    let cancelled = false;
    loadRecentCalls();

    fetchActiveCall()
      .then((activePayload) => {
        if (cancelled || !activePayload) return;
        upsertIncomingPopup(activePayload);
      })
      .catch(() => {
        // Non-fatal; live WebSocket events will still populate the screen-pop.
      });

    return () => {
      cancelled = true;
    };
  }, [loadRecentCalls, upsertIncomingPopup]);

  const { status: socketStatus } = useCallSocket({
    onIncomingCall: handleIncomingCall,
    onCallStatusUpdated: handleCallStatusUpdated,
    enabled: true,
  });

  const runTransition = useCallback(
    async (callId, nextStatus, extra = {}) => {
      setBusyCallId(callId);
      setApiError("");
      try {
        const result = await updateCallStatus(callId, {
          status: nextStatus,
          ...extra,
        });
        handleCallStatusUpdated(result);
      } catch (err) {
        if (TERMINAL_STATUSES.has(nextStatus)) {
          resetActiveCall(callId);
        }
        setApiError(err.message || `Failed to mark call as ${nextStatus}.`);
      } finally {
        setBusyCallId(null);
      }
    },
    [handleCallStatusUpdated, resetActiveCall]
  );

  const handleAcceptCall = useCallback(
    (callId, repName) =>
      runTransition(callId, "ANSWERED", {
        handled_by: repName && repName !== "Unassigned" ? repName : "Sales Rep",
      }),
    [runTransition]
  );

  const handleRejectCall = useCallback(
    (callId) => runTransition(callId, "REJECTED"),
    [runTransition]
  );

  const handleEndCall = useCallback(
    (callId, durationSec) =>
      runTransition(callId, "COMPLETED", { duration_sec: durationSec }),
    [runTransition]
  );

  const handleDismissPopup = useCallback(
    (id) => {
      setPopups((prev) => {
        const target = prev.find((item) => item.id === id);
        if (target?.call?.id) {
          removeCallPayload(target.call.id);
          if (activeCallRef.current?.id === target.call.id) {
            resetActiveCall(target.call.id);
          }
        }
        return prev.filter((item) => item.id !== id);
      });
    },
    [resetActiveCall]
  );

  const handleDismissAll = useCallback(() => {
    setPopups((prev) => {
      prev.forEach((item) => {
        if (item.call?.id) removeCallPayload(item.call.id);
      });
      return [];
    });
    resetActiveCall(null);
  }, [resetActiveCall]);

  const handleOpenCreateModal = useCallback((phone) => {
    setCreateModalPhone(phone);
    setCreateModalOpen(true);
  }, []);

  const handleLeadCreated = useCallback(
    (lead) => {
      setPopups((prev) =>
        prev.map((item) => {
          if (item.phone !== lead.phone) return item;
          const updated = { ...item, lead };
          saveCallPayload(updated);
          return updated;
        })
      );
      loadRecentCalls({ silent: true });
    },
    [loadRecentCalls]
  );

  const handleLogOutbound = useCallback(
    async (phone, handledBy = "") => {
      setApiError("");
      try {
        const result = await logOutboundCall({
          phone,
          handled_by: handledBy || "Sales Rep",
          duration_sec: 0,
        });
        setPopups((prev) =>
          prev.map((item) => {
            if (item.phone !== result.phone) return item;
            const updated = {
              ...item,
              metrics: result.metrics,
              lead: result.lead ?? item.lead,
            };
            saveCallPayload(updated);
            return updated;
          })
        );
        await loadRecentCalls({ silent: true });
      } catch (err) {
        setApiError(err.message || "Failed to log outbound call.");
      }
    },
    [loadRecentCalls]
  );

  const filteredCalls = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return calls.filter((call) => {
      if (directionFilter !== "ALL" && call.direction !== directionFilter) {
        return false;
      }
      if (!query) return true;
      return (
        (call.phone || "").toLowerCase().includes(query) ||
        (call.lead_name || "").toLowerCase().includes(query) ||
        (call.handled_by || "").toLowerCase().includes(query) ||
        (call.status || "").toLowerCase().includes(query)
      );
    });
  }, [calls, directionFilter, searchQuery]);

  const stats = useMemo(() => {
    let inbound = 0;
    let outbound = 0;
    let active = 0;
    for (const c of calls) {
      if (c.direction === "INBOUND") inbound += 1;
      else if (c.direction === "OUTBOUND") outbound += 1;
      if (c.status === "RINGING" || c.status === "ANSWERED") active += 1;
    }
    return { total: calls.length, inbound, outbound, active };
  }, [calls]);

  const isLive = socketStatus === "open";

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-400">
              <Headphones className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight">Salesperson Console</h1>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">/sales</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${
                isLive
                  ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                  : "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
              }`}
            >
              {isLive ? <Wifi className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
              {isLive ? "Live" : "Reconnecting"}
            </span>

            <button
              type="button"
              onClick={() => loadRecentCalls()}
              title="Refresh recent calls"
              aria-label="Refresh recent calls"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Recent Calls", value: stats.total },
            { label: "Inbound", value: stats.inbound },
            { label: "Outbound", value: stats.outbound },
            { label: "Active / Ringing", value: stats.active },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-xl border border-zinc-200 bg-white px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                {item.label}
              </p>
              <p className="mt-1.5 font-mono text-2xl font-semibold text-zinc-900 tabular-nums dark:text-zinc-100">
                {item.value}
              </p>
            </div>
          ))}
        </section>

        {apiError && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {apiError}
          </div>
        )}

        <section className="overflow-hidden rounded-xl border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex flex-col gap-3 border-b border-zinc-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
            <div>
              <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                Recent Calls
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Live call activity and incoming screen-pop console.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter phone, lead, status..."
                  className="w-56 rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
                />
              </div>

              <div className="inline-flex rounded-lg border border-zinc-200 p-0.5 dark:border-zinc-700">
                {[
                  { key: "ALL", label: "All" },
                  { key: "INBOUND", label: "Inbound" },
                  { key: "OUTBOUND", label: "Outbound" },
                ].map((tab) => {
                  const active = directionFilter === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setDirectionFilter(tab.key)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                          : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-semibold tracking-wider text-zinc-500 uppercase dark:border-zinc-800 dark:bg-zinc-950/50 dark:text-zinc-400">
                  <th className="px-5 py-3">Direction</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Phone</th>
                  <th className="px-5 py-3">Lead</th>
                  <th className="px-5 py-3">Rep</th>
                  <th className="px-5 py-3">Duration</th>
                  <th className="px-5 py-3">Timestamp</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-200/80 dark:divide-zinc-800/80">
                {loading && calls.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-5 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      Loading recent calls...
                    </td>
                  </tr>
                ) : filteredCalls.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      className="px-5 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      No calls yet. Waiting for incoming WebSocket events.
                    </td>
                  </tr>
                ) : (
                  filteredCalls.map((call) => {
                    const isInbound = call.direction === "INBOUND";
                    const statusMeta = getCallStatusMeta(call.status);
                    return (
                      <tr
                        key={call.id}
                        className="transition-colors hover:bg-zinc-50/80 dark:hover:bg-zinc-800/40"
                      >
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 text-[11px] font-medium ${
                              isInbound
                                ? "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                                : "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300"
                            }`}
                          >
                            {isInbound ? (
                              <ArrowDownLeft className="h-3 w-3" />
                            ) : (
                              <ArrowUpRight className="h-3 w-3" />
                            )}
                            {call.direction}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded border px-2 py-0.5 text-[10px] font-semibold uppercase ${statusMeta.className}`}
                          >
                            <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                            {call.status || "RINGING"}
                          </span>
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs font-medium whitespace-nowrap text-zinc-900 tabular-nums dark:text-zinc-100">
                          {call.phone}
                        </td>
                        <td className="px-5 py-3.5 whitespace-nowrap">
                          {call.lead_name ? (
                            <span className="text-xs font-medium text-zinc-800 dark:text-zinc-200">
                              {call.lead_name}
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-700 uppercase dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300">
                              NEW
                            </span>
                          )}
                        </td>
                        <td className="px-5 py-3.5 text-xs whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                          {call.handled_by || "—"}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs whitespace-nowrap text-zinc-600 tabular-nums dark:text-zinc-400">
                          {formatDuration(call.duration_sec)}
                        </td>
                        <td className="px-5 py-3.5 font-mono text-xs whitespace-nowrap text-zinc-500 tabular-nums dark:text-zinc-400">
                          {formatTimestamp(call.created_at)}
                        </td>
                        <td className="px-5 py-3.5 text-right whitespace-nowrap">
                          {call.lead ? (
                            <button
                              type="button"
                              onClick={() => handleLogOutbound(call.phone, call.handled_by)}
                              className="inline-flex items-center gap-1 rounded-md border border-zinc-200 px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
                            >
                              <ArrowUpRight className="h-3 w-3" />
                              Log Call
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenCreateModal(call.phone)}
                              className="inline-flex items-center gap-1 rounded-md bg-zinc-900 px-2 py-1 text-[11px] font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
                            >
                              <UserPlus className="h-3 w-3" />
                              Create Lead
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      </main>

      <CallPopupOverlay
        popups={popups}
        busyCallId={busyCallId}
        onDismiss={handleDismissPopup}
        onDismissAll={handleDismissAll}
        onCreateLead={(phone) => handleOpenCreateModal(phone)}
        onLogOutbound={handleLogOutbound}
        onAccept={handleAcceptCall}
        onReject={handleRejectCall}
        onEnd={handleEndCall}
      />

      <QuickCreateLeadModal
        isOpen={createModalOpen}
        initialPhone={createModalPhone}
        onClose={() => setCreateModalOpen(false)}
        onCreated={handleLeadCreated}
      />
    </div>
  );
}
