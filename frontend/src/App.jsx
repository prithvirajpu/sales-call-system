import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Moon,
  Phone,
  PhoneIncoming,
  RefreshCw,
  Search,
  Sun,
  UserPlus,
  Wifi,
  WifiOff,
} from "lucide-react";
import {
  fetchRecentCalls,
  logOutboundCall,
  triggerIncomingCallWebhook,
} from "./api/client.js";
import QuickCreateLeadModal from "./features/leads/QuickCreateLeadModal.jsx";
import CallPopupOverlay from "./features/screenpop/CallPopupOverlay.jsx";
import { useCallSocket } from "./hooks/useCallSocket.js";
import { formatDuration, formatTimestamp } from "./services/format.js";

const MAX_POPUPS = 5;
const THEME_STORAGE_KEY = "sales-call-console-theme";

function getInitialTheme() {
  if (typeof window === "undefined") return "light";
  const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
  if (saved === "dark" || saved === "light") return saved;
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function getSocketStatusBadge(status) {
  switch (status) {
    case "open":
      return {
        label: "Live",
        dot: "bg-emerald-500",
        text: "text-emerald-700 dark:text-emerald-300",
        border: "border-emerald-200 bg-emerald-50 dark:border-emerald-500/30 dark:bg-emerald-500/10",
        Icon: Wifi,
      };
    case "connecting":
    case "reconnecting":
      return {
        label: status === "connecting" ? "Connecting" : "Reconnecting",
        dot: "bg-amber-500 animate-pulse",
        text: "text-amber-700 dark:text-amber-300",
        border: "border-amber-200 bg-amber-50 dark:border-amber-500/30 dark:bg-amber-500/10",
        Icon: Wifi,
      };
    default:
      return {
        label: "Offline",
        dot: "bg-rose-500",
        text: "text-rose-700 dark:text-rose-300",
        border: "border-rose-200 bg-rose-50 dark:border-rose-500/30 dark:bg-rose-500/10",
        Icon: WifiOff,
      };
  }
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [calls, setCalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState("");
  const [directionFilter, setDirectionFilter] = useState("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [popups, setPopups] = useState([]);

  const [createModalPhone, setCreateModalPhone] = useState("");
  const [createModalOpen, setCreateModalOpen] = useState(false);

  const [showSimulator, setShowSimulator] = useState(false);
  const [simPhone, setSimPhone] = useState("+91 98765 43210");
  const [simRep, setSimRep] = useState("Priya Nair");
  const [simDuration, setSimDuration] = useState("45");
  const [simBusy, setSimBusy] = useState(false);
  const [simFeedback, setSimFeedback] = useState("");

  useEffect(() => {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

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

  useEffect(() => {
    loadRecentCalls();
  }, [loadRecentCalls]);

  const handleIncomingCall = useCallback(
    (payload) => {
      const popupId = payload.call?.id
        ? `call-${payload.call.id}`
        : `phone-${payload.phone}-${Date.now()}`;

      setPopups((prev) => {
        const filtered = prev.filter((item) => item.id !== popupId);
        return [{ ...payload, id: popupId }, ...filtered].slice(0, MAX_POPUPS);
      });

      loadRecentCalls({ silent: true });
    },
    [loadRecentCalls]
  );

  const { status: socketStatus } = useCallSocket({
    onIncomingCall: handleIncomingCall,
    enabled: true,
  });

  const handleDismissPopup = useCallback((id) => {
    setPopups((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const handleDismissAll = useCallback(() => {
    setPopups([]);
  }, []);

  const handleOpenCreateModal = useCallback((phone) => {
    setCreateModalPhone(phone);
    setCreateModalOpen(true);
  }, []);

  const handleLeadCreated = useCallback(
    (lead) => {
      setPopups((prev) =>
        prev.map((item) => (item.phone === lead.phone ? { ...item, lead } : item))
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
          handled_by: handledBy || "Console Rep",
          duration_sec: 0,
        });
        setPopups((prev) =>
          prev.map((item) =>
            item.phone === result.phone
              ? { ...item, metrics: result.metrics, lead: result.lead ?? item.lead }
              : item
          )
        );
        await loadRecentCalls({ silent: true });
      } catch (err) {
        setApiError(err.message || "Failed to log outbound call.");
      }
    },
    [loadRecentCalls]
  );

  const handleSimulateWebhook = async (event) => {
    event.preventDefault();
    setSimBusy(true);
    setSimFeedback("");
    try {
      const result = await triggerIncomingCallWebhook({
        phone: simPhone,
        handled_by: simRep,
        duration_sec: Number.parseInt(simDuration, 10) || 0,
      });
      setSimFeedback(
        result.is_new
          ? `Sent incoming call for ${result.phone}.`
          : `Deduplicated repeat hit for ${result.phone}.`
      );
      await loadRecentCalls({ silent: true });
    } catch (err) {
      setSimFeedback(err?.details?.phone?.[0] || err.message || "Webhook failed.");
    } finally {
      setSimBusy(false);
    }
  };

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
        (call.handled_by || "").toLowerCase().includes(query)
      );
    });
  }, [calls, directionFilter, searchQuery]);

  const stats = useMemo(() => {
    let inbound = 0;
    let outbound = 0;
    let matched = 0;
    for (const c of calls) {
      if (c.direction === "INBOUND") inbound += 1;
      else if (c.direction === "OUTBOUND") outbound += 1;
      if (c.lead) matched += 1;
    }
    return { total: calls.length, inbound, outbound, matched };
  }, [calls]);

  const socketBadge = getSocketStatusBadge(socketStatus);
  const SocketIcon = socketBadge.Icon;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          <div className="flex min-w-0 items-center gap-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-900 text-white dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
              <Phone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight">
                Sales Call Console
              </h1>
              <p className="hidden text-xs text-zinc-500 sm:block dark:text-zinc-400">
                Real-time call screen-pop &amp; activity log
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${socketBadge.border} ${socketBadge.text}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${socketBadge.dot}`} />
              <SocketIcon className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{socketBadge.label}</span>
            </span>

            <button
              type="button"
              onClick={() => {
                setShowSimulator((v) => !v);
                setSimFeedback("");
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <PhoneIncoming className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Simulate Call</span>
            </button>

            <button
              type="button"
              onClick={() => loadRecentCalls()}
              title="Refresh recent calls"
              aria-label="Refresh recent calls"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            </button>

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === "dark" ? "light" : "dark"))}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-6 py-8">
        {showSimulator && (
          <section className="rounded-xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-900">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div>
                <h2 className="text-xs font-semibold tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
                  Incoming Webhook Simulator
                </h2>
                <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                  Triggers <code className="font-mono">POST /api/webhooks/incoming-call/</code> and broadcasts over WebSocket.
                </p>
              </div>
              {simFeedback && (
                <span className="font-mono text-xs text-zinc-600 dark:text-zinc-300">
                  {simFeedback}
                </span>
              )}
            </div>
            <form
              onSubmit={handleSimulateWebhook}
              className="grid grid-cols-1 gap-3 sm:grid-cols-4"
            >
              <input
                type="text"
                required
                value={simPhone}
                onChange={(e) => setSimPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900 tabular-nums focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <input
                type="text"
                value={simRep}
                onChange={(e) => setSimRep(e.target.value)}
                placeholder="Handled by rep"
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 text-xs text-zinc-900 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <input
                type="number"
                min="0"
                value={simDuration}
                onChange={(e) => setSimDuration(e.target.value)}
                placeholder="Duration (sec)"
                className="rounded-lg border border-zinc-200 bg-white px-3 py-2 font-mono text-xs text-zinc-900 tabular-nums focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100"
              />
              <button
                type="submit"
                disabled={simBusy}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
              >
                <PhoneIncoming className="h-3.5 w-3.5" />
                {simBusy ? "Triggering..." : "Trigger Call"}
              </button>
            </form>
          </section>
        )}

        <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[
            { label: "Recent Calls", value: stats.total },
            { label: "Inbound", value: stats.inbound },
            { label: "Outbound", value: stats.outbound },
            { label: "Matched Leads", value: stats.matched },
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
                Latest inbound and outbound call activity.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter phone, lead, rep..."
                  className="w-52 rounded-lg border border-zinc-200 bg-white py-1.5 pr-3 pl-8 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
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
                      colSpan={7}
                      className="px-5 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      Loading recent calls...
                    </td>
                  </tr>
                ) : filteredCalls.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-12 text-center text-xs text-zinc-500 dark:text-zinc-400"
                    >
                      No calls match your current filter. Trigger an incoming call webhook to see live screen-pops.
                    </td>
                  </tr>
                ) : (
                  filteredCalls.map((call) => {
                    const isInbound = call.direction === "INBOUND";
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
        onDismiss={handleDismissPopup}
        onDismissAll={handleDismissAll}
        onCreateLead={(phone) => handleOpenCreateModal(phone)}
        onLogOutbound={handleLogOutbound}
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
