import { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  Headphones,
  Moon,
  Phone,
  PhoneCall,
  RefreshCw,
  Sun,
  Wifi,
  WifiOff,
} from "lucide-react";
import CallerView from "./features/caller/CallerView.jsx";
import SalesView from "./features/sales/SalesView.jsx";
import { useRoute } from "./hooks/useRoute.js";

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

function RoleLanding({ onNavigate }) {
  return (
    <div className="mx-auto max-w-3xl py-10">
      <div className="mb-8 text-center">
        <p className="font-mono text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
          Real-Time Dual-Role Demo
        </p>
        <h2 className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
          Choose a Role View
        </h2>
        <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">
          Open <code className="font-mono">/caller</code> and{" "}
          <code className="font-mono">/sales</code> in two tabs side-by-side to test live Redis Channels screen-pops and state sync.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
                <PhoneCall className="h-4 w-4" />
              </div>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                /caller
              </span>
            </div>
            <h3 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Customer UI
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Enter a phone number, place a call, hang up, and watch live call status transitions (<span className="font-mono">RINGING</span>, <span className="font-mono">ANSWERED</span>, <span className="font-mono">REJECTED</span>, <span className="font-mono">MISSED</span>, <span className="font-mono">COMPLETED</span>).
            </p>
          </div>

          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("/caller")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Open Customer
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <a
              href="/caller"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-zinc-200 px-2.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              New tab
            </a>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-sky-200 bg-sky-50 text-sky-600 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-400">
                <Headphones className="h-4 w-4" />
              </div>
              <span className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">
                /sales
              </span>
            </div>
            <h3 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">
              Salesperson Console
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Receive real-time WebSocket screen-pops with lead details or <span className="font-mono">NEW</span> badge, Accept / Reject / End active calls, create leads, and review recent call logs.
            </p>
          </div>

          <div className="mt-6 flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate("/sales")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-zinc-900 px-3.5 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              Open Salesperson
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
            <a
              href="/sales"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-zinc-200 px-2.5 py-2 text-xs font-medium text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              New tab
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const { path, navigate } = useRoute();
  const [theme, setTheme] = useState(getInitialTheme);
  const [socketStatus, setSocketStatus] = useState("closed");
  const [salesRefreshSignal, setSalesRefreshSignal] = useState(0);
  const [salesLoading, setSalesLoading] = useState(false);

  const isCaller = path === "/caller";
  const isSales = path === "/sales";

  useEffect(() => {
    const isDark = theme === "dark";
    document.documentElement.classList.toggle("dark", isDark);
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  }, [theme]);

  const handleSocketStatusChange = useCallback((nextStatus) => {
    setSocketStatus(nextStatus);
  }, []);

  const handleLoadingChange = useCallback((nextLoading) => {
    setSalesLoading(nextLoading);
  }, []);

  const socketBadge = getSocketStatusBadge(socketStatus);
  const SocketIcon = socketBadge.Icon;

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-30 border-b border-zinc-200 bg-white/95 backdrop-blur dark:border-zinc-800 dark:bg-zinc-900/95">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-6">
          <button
            type="button"
            onClick={() => navigate("/")}
            className="flex min-w-0 items-center gap-3 text-left"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-900 text-white dark:border-zinc-700 dark:bg-zinc-100 dark:text-zinc-900">
              <Phone className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h1 className="truncate text-sm font-semibold tracking-tight">
                Sales Call Console
              </h1>
              <p className="hidden text-xs text-zinc-500 sm:block dark:text-zinc-400">
                {isCaller
                  ? "Customer caller view"
                  : isSales
                    ? "Salesperson screen-pop console"
                    : "Real-time call screen-pop & sync"}
              </p>
            </div>
          </button>

          <nav
            aria-label="Role switcher"
            className="inline-flex rounded-lg border border-zinc-200 bg-zinc-50 p-0.5 dark:border-zinc-700 dark:bg-zinc-950"
          >
            <button
              type="button"
              onClick={() => navigate("/caller")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                isCaller
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <PhoneCall className="h-3.5 w-3.5" />
              Customer
            </button>
            <button
              type="button"
              onClick={() => navigate("/sales")}
              className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                isSales
                  ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                  : "text-zinc-600 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-zinc-100"
              }`}
            >
              <Headphones className="h-3.5 w-3.5" />
              Salesperson
            </button>
          </nav>

          <div className="flex items-center gap-2">
            {(isCaller || isSales) && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${socketBadge.border} ${socketBadge.text}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${socketBadge.dot}`} />
                <SocketIcon className="h-3.5 w-3.5" />
                <span className="hidden md:inline">{socketBadge.label}</span>
              </span>
            )}

            {isSales && (
              <button
                type="button"
                onClick={() => setSalesRefreshSignal((n) => n + 1)}
                title="Refresh recent calls"
                aria-label="Refresh recent calls"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${salesLoading ? "animate-spin" : ""}`} />
              </button>
            )}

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

      <main className="mx-auto max-w-7xl px-6 py-8">
        {isCaller ? (
          <CallerView onSocketStatusChange={handleSocketStatusChange} />
        ) : isSales ? (
          <SalesView
            refreshSignal={salesRefreshSignal}
            onSocketStatusChange={handleSocketStatusChange}
            onLoadingChange={handleLoadingChange}
          />
        ) : (
          <RoleLanding onNavigate={navigate} />
        )}
      </main>
    </div>
  );
}
