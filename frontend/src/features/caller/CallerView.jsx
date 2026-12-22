import { useCallback, useEffect, useRef, useState } from "react";
import {
  Moon,
  PhoneCall,
  PhoneOff,
  Radio,
  Sun,
  UserCheck,
  Wifi,
  WifiOff,
} from "lucide-react";
import { triggerIncomingCallWebhook, updateCallStatus } from "../../api/client.js";
import { useCallSocket } from "../../hooks/useCallSocket.js";
import { useTheme } from "../../hooks/useTheme.js";
import { saveCallPayload } from "../../services/callCache.js";
import { formatDuration, getCallStatusMeta } from "../../services/format.js";

const SAMPLE_NUMBERS = [
  { label: "Webinar Lead", phone: "+91 98765 43210", dotClass: "bg-sky-500" },
  { label: "Meta Ads Repeat", phone: "9900112233", dotClass: "bg-amber-500" },
  { label: "Seminar Lead", phone: "098111-22334", dotClass: "bg-violet-500" },
  { label: "Unknown (NEW)", phone: "+91 90000 12345", dotClass: "bg-rose-500" },
];

const ACTIVE_STATUSES = new Set(["RINGING", "ANSWERED"]);

export default function CallerView() {
  const { theme, toggleTheme } = useTheme();
  const [phone, setPhone] = useState(SAMPLE_NUMBERS[0].phone);
  const [activeCall, setActiveCall] = useState(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const activeCallIdRef = useRef(null);
  useEffect(() => {
    activeCallIdRef.current = activeCall?.id ?? null;
  }, [activeCall?.id]);

  const callStatus = activeCall?.status || "IDLE";
  const isActive = ACTIVE_STATUSES.has(callStatus);
  const statusMeta = getCallStatusMeta(callStatus);

  const handleStatusUpdated = useCallback((payload) => {
    const incomingCall = payload?.call;
    if (!incomingCall) return;
    if (activeCallIdRef.current !== incomingCall.id) return;

    saveCallPayload(payload);
    const nextStatus = payload.status || incomingCall.status;

    setActiveCall((prev) => {
      if (!prev || prev.id !== incomingCall.id) return prev;
      return {
        ...prev,
        status: nextStatus,
        handled_by: incomingCall.handled_by || prev.handled_by,
        duration_sec: incomingCall.duration_sec ?? prev.duration_sec,
      };
    });

    if (nextStatus === "ANSWERED") {
      setFeedback({ tone: "ok", text: `Connected with ${incomingCall.handled_by || "Sales Rep"}.` });
    } else if (nextStatus === "REJECTED") {
      setFeedback({ tone: "error", text: "Call was rejected by the salesperson." });
    } else if (nextStatus === "MISSED") {
      setFeedback({ tone: "warn", text: "Call ended before it was answered." });
    } else if (nextStatus === "COMPLETED") {
      setFeedback({
        tone: "ok",
        text: `Call completed (${formatDuration(incomingCall.duration_sec ?? 0)}).`,
      });
    }
  }, []);

  const { status: socketStatus } = useCallSocket({
    onCallStatusUpdated: handleStatusUpdated,
    enabled: true,
  });

  useEffect(() => {
    if (callStatus !== "ANSWERED") return undefined;
    setElapsedSec(0);
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [callStatus, activeCall?.id]);

  const handleCall = async (event) => {
    event?.preventDefault();
    if (!phone.trim() || busy || isActive) return;

    setBusy(true);
    setFeedback(null);
    setElapsedSec(0);

    try {
      const result = await triggerIncomingCallWebhook({
        phone,
        handled_by: "Sales Desk",
        duration_sec: 0,
      });

      if (!result.is_new) {
        setFeedback({
          tone: "warn",
          text: `Duplicate call guarded by Redis (3s TTL) for ${result.phone}. Try again shortly.`,
        });
        return;
      }

      saveCallPayload(result);

      setActiveCall({
        id: result.call.id,
        phone: result.phone,
        status: result.call.status || "RINGING",
        handled_by: result.call.handled_by || "Sales Desk",
        duration_sec: result.call.duration_sec ?? 0,
        leadName: result.lead?.full_name || null,
      });
      setFeedback({
        tone: "ok",
        text: `Ringing salesperson for ${result.phone}...`,
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err?.details?.phone?.[0] || err.message || "Unable to place call.",
      });
    } finally {
      setBusy(false);
    }
  };

  const handleHangUp = async () => {
    if (!activeCall || !isActive || busy) return;
    setBusy(true);
    const nextStatus = activeCall.status === "ANSWERED" ? "COMPLETED" : "MISSED";
    const finalDuration = activeCall.status === "ANSWERED" ? elapsedSec : 0;

    try {
      const result = await updateCallStatus(activeCall.id, {
        status: nextStatus,
        duration_sec: finalDuration,
      });
      saveCallPayload(result);
      setActiveCall((prev) =>
        prev
          ? {
              ...prev,
              status: result.status,
              duration_sec: result.call?.duration_sec ?? finalDuration,
            }
          : prev
      );
      setFeedback({
        tone: nextStatus === "COMPLETED" ? "ok" : "warn",
        text:
          nextStatus === "COMPLETED"
            ? `You ended the call (${formatDuration(finalDuration)}).`
            : "Call hung up before answer (marked MISSED).",
      });
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err.message || "Failed to end call.",
      });
    } finally {
      setBusy(false);
    }
  };

  const feedbackClass =
    feedback?.tone === "error"
      ? "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
      : feedback?.tone === "warn"
        ? "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300"
        : "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300";

  const statusHeadline = {
    IDLE: "Ready to place a call",
    RINGING: "Ringing salesperson...",
    ANSWERED: `Connected with ${activeCall?.handled_by || "Sales Rep"}`,
    REJECTED: "Call rejected",
    MISSED: "Call missed",
    COMPLETED: "Call completed",
  }[callStatus];

  const displayedDuration =
    callStatus === "ANSWERED"
      ? formatDuration(elapsedSec)
      : callStatus === "COMPLETED"
        ? formatDuration(activeCall?.duration_sec ?? 0)
        : null;

  const isLive = socketStatus === "open";

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      <header className="border-b border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between gap-4 px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400">
              <PhoneCall className="h-4 w-4" />
            </div>
            <div>
              <h1 className="text-sm font-semibold tracking-tight">Customer Call</h1>
              <p className="font-mono text-[11px] text-zinc-500 dark:text-zinc-400">/caller</p>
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
              onClick={toggleTheme}
              aria-label="Toggle color theme"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-white text-zinc-600 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-xl px-6 py-10">
        <section className="rounded-xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-4 dark:border-zinc-800/80">
            <div>
              <div className="flex items-center gap-2">
                <Radio className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
                <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Place a Call
                </h2>
              </div>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Choose a preset number or dial a custom phone number.
              </p>
            </div>
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase ${statusMeta.className}`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
              {callStatus}
            </span>
          </div>

          <div className="mt-5 rounded-xl border border-zinc-200/80 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-zinc-950/60">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
                  Call Status
                </p>
                <p className="mt-0.5 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {statusHeadline}
                </p>
                {activeCall?.phone && (
                  <p className="mt-1 flex items-center gap-2 font-mono text-xs text-zinc-600 tabular-nums dark:text-zinc-400">
                    <span>{activeCall.phone}</span>
                    {activeCall.leadName && (
                      <span className="inline-flex items-center gap-1 font-sans text-[11px] text-emerald-700 dark:text-emerald-300">
                        <UserCheck className="h-3 w-3" />
                        {activeCall.leadName}
                      </span>
                    )}
                  </p>
                )}
              </div>

              {displayedDuration && (
                <div className="rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-lg font-semibold text-zinc-900 tabular-nums dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100">
                  {displayedDuration}
                </div>
              )}
            </div>
          </div>

          <form onSubmit={handleCall} className="mt-5 space-y-4">
            <div>
              <label
                htmlFor="caller-phone-input"
                className="mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400"
              >
                Phone Number
              </label>
              <input
                id="caller-phone-input"
                type="text"
                required
                disabled={isActive}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="w-full rounded-lg border border-zinc-200 bg-white px-3.5 py-2.5 font-mono text-sm text-zinc-900 tabular-nums placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Presets:
              </span>
              {SAMPLE_NUMBERS.map((sample) => (
                <button
                  key={sample.label}
                  type="button"
                  disabled={isActive}
                  onClick={() => setPhone(sample.phone)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-zinc-200 bg-zinc-50/70 px-2 py-1 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${sample.dotClass}`} />
                  {sample.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="submit"
                disabled={busy || isActive || !phone.trim()}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <PhoneCall className="h-4 w-4" />
                {busy && !isActive ? "Calling..." : "Call"}
              </button>
              <button
                type="button"
                disabled={busy || !isActive}
                onClick={handleHangUp}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-rose-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <PhoneOff className="h-4 w-4" />
                Hang Up
              </button>
            </div>
          </form>

          {feedback && (
            <div className={`mt-4 rounded-lg border px-3 py-2 text-xs ${feedbackClass}`}>
              {feedback.text}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
