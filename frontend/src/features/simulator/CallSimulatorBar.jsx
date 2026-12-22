import { useState } from "react";
import { ArrowUpRight, PhoneIncoming, Radio } from "lucide-react";
import {
  logOutboundCall,
  triggerIncomingCallWebhook,
} from "../../api/client.js";

const PRESETS = [
  {
    id: "webinar",
    label: "Webinar Lead",
    phone: "+91 98765 43210",
    rep: "Priya Nair",
    durationSec: 45,
    dotClass: "bg-sky-500",
  },
  {
    id: "meta_ads",
    label: "Meta Ads Repeat Caller",
    phone: "9900112233",
    rep: "Amit Deshmukh",
    durationSec: 60,
    dotClass: "bg-amber-500",
  },
  {
    id: "seminar",
    label: "Seminar Lead",
    phone: "098111-22334",
    rep: "Amit Deshmukh",
    durationSec: 35,
    dotClass: "bg-violet-500",
  },
  {
    id: "unknown",
    label: "Unknown Number (NEW)",
    phone: "+91 90000 12345",
    rep: "Rohan Kulkarni",
    durationSec: 25,
    dotClass: "bg-rose-500",
  },
];

export default function CallSimulatorBar({ onCallSimulated, onOutboundLogged }) {
  const [phone, setPhone] = useState(PRESETS[0].phone);
  const [rep, setRep] = useState(PRESETS[0].rep);
  const [busyAction, setBusyAction] = useState(null);
  const [feedback, setFeedback] = useState(null);

  const runIncoming = async (targetPhone, targetRep, durationSec = 45) => {
    setBusyAction("incoming");
    setFeedback(null);
    try {
      const result = await triggerIncomingCallWebhook({
        phone: targetPhone,
        handled_by: targetRep,
        duration_sec: durationSec,
      });
      const counts = `in:${result.metrics?.inbound_count ?? 0} out:${result.metrics?.outbound_count ?? 0}`;
      setFeedback({
        tone: result.is_new ? "ok" : "warn",
        text: result.is_new
          ? `Incoming sent · ${result.phone} (${counts})`
          : `Deduplicated (Redis TTL) · ${result.phone} (${counts})`,
      });
      onCallSimulated?.(result);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err?.details?.phone?.[0] || err.message || "Failed to simulate incoming call.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const runOutbound = async () => {
    if (!phone.trim()) return;
    setBusyAction("outbound");
    setFeedback(null);
    try {
      const result = await logOutboundCall({
        phone,
        handled_by: rep || "Console Rep",
        duration_sec: 30,
      });
      const counts = `in:${result.metrics?.inbound_count ?? 0} out:${result.metrics?.outbound_count ?? 0}`;
      setFeedback({
        tone: result.is_new ? "ok" : "warn",
        text: result.is_new
          ? `Outbound logged · ${result.phone} (${counts})`
          : `Outbound deduplicated (Redis TTL) · ${result.phone} (${counts})`,
      });
      onOutboundLogged?.(result);
    } catch (err) {
      setFeedback({
        tone: "error",
        text: err?.details?.phone?.[0] || err.message || "Failed to log outbound call.",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handlePresetClick = (preset) => {
    setPhone(preset.phone);
    setRep(preset.rep);
    runIncoming(preset.phone, preset.rep, preset.durationSec);
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    runIncoming(phone, rep);
  };

  const feedbackClass =
    feedback?.tone === "error"
      ? "text-rose-600 dark:text-rose-400"
      : feedback?.tone === "warn"
        ? "text-amber-600 dark:text-amber-400"
        : "text-emerald-600 dark:text-emerald-400";

  return (
    <section
      aria-label="Mock Telephony / Webhook Simulator"
      className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-zinc-100 dark:border-zinc-800/80">
        <div className="flex items-center gap-2">
          <Radio className="h-3.5 w-3.5 text-zinc-500 dark:text-zinc-400" />
          <h2 className="text-xs font-semibold tracking-wider text-zinc-700 uppercase dark:text-zinc-200">
            Mock Telephony / Webhook Simulator
          </h2>
          <span className="rounded border border-zinc-200 bg-zinc-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-zinc-500 uppercase dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-400">
            Local Test
          </span>
        </div>

        {feedback && (
          <p className={`font-mono text-[11px] tabular-nums ${feedbackClass}`}>
            {feedback.text}
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
          Presets:
        </span>
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={busyAction !== null}
            onClick={() => handlePresetClick(preset)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-zinc-50/70 px-2.5 py-1 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-950/60 dark:text-zinc-200 dark:hover:border-zinc-600 dark:hover:bg-zinc-800"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${preset.dotClass}`} />
            {preset.label}
          </button>
        ))}
      </div>

      <form
        onSubmit={handleSubmit}
        className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <input
          type="text"
          required
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          placeholder="+91 98765 43210"
          aria-label="Custom phone number"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 font-mono text-xs text-zinc-900 tabular-nums placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none sm:w-52 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <input
          type="text"
          value={rep}
          onChange={(e) => setRep(e.target.value)}
          placeholder="Assigned / handling rep"
          aria-label="Handling rep"
          className="w-full rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none sm:w-48 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500"
        />
        <div className="flex items-center gap-2 sm:ml-auto">
          <button
            type="submit"
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
          >
            <PhoneIncoming className="h-3.5 w-3.5" />
            {busyAction === "incoming" ? "Sending..." : "Simulate Incoming"}
          </button>
          <button
            type="button"
            disabled={busyAction !== null || !phone.trim()}
            onClick={runOutbound}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 disabled:cursor-not-allowed disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            {busyAction === "outbound" ? "Logging..." : "Log Outbound"}
          </button>
        </div>
      </form>
    </section>
  );
}
