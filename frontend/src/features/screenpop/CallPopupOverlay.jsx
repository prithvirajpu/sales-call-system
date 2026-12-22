import { useEffect, useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check,
  MapPin,
  PhoneIncoming,
  PhoneOff,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import {
  formatDuration,
  formatTimestamp,
  getCallStatusMeta,
  getPipelineMeta,
} from "../../services/format.js";

function CallPopupCard({
  item,
  busyCallId,
  onDismiss,
  onCreateLead,
  onLogOutbound,
  onAccept,
  onReject,
  onEnd,
}) {
  const { id, phone, lead, metrics, call } = item;
  const callId = call?.id;
  const callStatus = item.status || call?.status || "RINGING";
  const statusMeta = getCallStatusMeta(callStatus);
  const isRinging = callStatus === "RINGING";
  const isAnswered = callStatus === "ANSWERED";
  const isUnknown = !lead;
  const isBusy = busyCallId !== null && busyCallId === callId;

  const pipelineMeta = lead ? getPipelineMeta(lead.pipeline) : null;
  const inboundCount = metrics?.inbound_count ?? 0;
  const outboundCount = metrics?.outbound_count ?? 0;
  const lastRep = metrics?.last_handled_by || call?.handled_by || "Unassigned";
  const timestamp = call?.created_at || metrics?.last_call_at;

  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!isAnswered) return undefined;
    setElapsedSec(0);
    const interval = window.setInterval(() => {
      setElapsedSec((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isAnswered, callId]);

  return (
    <div
      role="status"
      aria-live="polite"
      className="animate-screenpop-in pointer-events-auto w-full rounded-xl border border-zinc-200 bg-white p-4 shadow-lg shadow-zinc-900/5 dark:border-zinc-800 dark:bg-zinc-900 dark:shadow-black/40"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
              isAnswered
                ? "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400"
                : isUnknown
                  ? "border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400"
                  : "border-sky-200 bg-sky-50 text-sky-600 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-400"
            }`}
          >
            <PhoneIncoming className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              {isUnknown ? (
                <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold tracking-wider text-amber-700 uppercase dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-300">
                  NEW
                </span>
              ) : (
                <span
                  className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold tracking-wide uppercase ${pipelineMeta.className}`}
                >
                  {pipelineMeta.label}
                </span>
              )}
              <span
                className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${statusMeta.className}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusMeta.dot}`} />
                {callStatus}
              </span>
            </div>
            <p className="mt-1 truncate text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {isUnknown ? "Unknown Caller" : lead.full_name}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onDismiss(id)}
          aria-label="Dismiss call pop-up"
          className="rounded-md p-1 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-zinc-200/80 bg-zinc-50 px-2.5 py-1.5 dark:border-zinc-800 dark:bg-zinc-950/60">
        <span className="font-mono text-xs font-medium text-zinc-800 tabular-nums dark:text-zinc-200">
          {phone}
        </span>
        {isAnswered ? (
          <span className="font-mono text-xs font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
            {formatDuration(elapsedSec)}
          </span>
        ) : (
          <span className="font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
            {formatTimestamp(timestamp)}
          </span>
        )}
      </div>

      {!isUnknown && (
        <div className="mt-3 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
          {lead.location && (
            <div className="flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="truncate">{lead.location}</span>
            </div>
          )}
          {(lead.father_name || lead.mother_name) && (
            <div className="flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
              <span className="truncate">
                {[
                  lead.father_name ? `Father: ${lead.father_name}` : "",
                  lead.mother_name ? `Mother: ${lead.mother_name}` : "",
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
            </div>
          )}
          {lead.notes && (
            <p className="line-clamp-2 rounded-md border border-zinc-200/70 bg-zinc-50/70 px-2 py-1.5 text-[11px] leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
              {lead.notes}
            </p>
          )}
        </div>
      )}

      {/* Active Call Controls (Accept / Reject / End) */}
      {(isRinging || isAnswered) && callId && (
        <div className="mt-3 flex items-center gap-2">
          {isRinging && (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onAccept?.(callId, lead?.assigned_rep || lastRep)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <Check className="h-3.5 w-3.5" />
                Accept
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => onReject?.(callId)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <PhoneOff className="h-3.5 w-3.5" />
                Reject
              </button>
            </>
          )}
          {isAnswered && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => onEnd?.(callId, elapsedSec)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-rose-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <PhoneOff className="h-3.5 w-3.5" />
              End Call ({formatDuration(elapsedSec)})
            </button>
          )}
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-zinc-100 pt-3 dark:border-zinc-800/80">
        <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="inline-flex items-center gap-1 rounded border border-zinc-200 px-1.5 py-0.5 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
            <ArrowDownLeft className="h-3 w-3 text-emerald-500" />
            {inboundCount}
          </span>
          <span className="inline-flex items-center gap-1 rounded border border-zinc-200 px-1.5 py-0.5 text-zinc-700 dark:border-zinc-700 dark:text-zinc-300">
            <ArrowUpRight className="h-3 w-3 text-sky-500" />
            {outboundCount}
          </span>
          <span className="ml-1 truncate font-sans text-[11px] text-zinc-500 dark:text-zinc-400">
            {lastRep}
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {isUnknown ? (
            <button
              type="button"
              onClick={() => onCreateLead(phone, id)}
              className="inline-flex items-center gap-1 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create Lead
            </button>
          ) : (
            !isRinging &&
            !isAnswered && (
              <button
                type="button"
                onClick={() => onLogOutbound(phone, lead.assigned_rep || lastRep)}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Log Outbound
              </button>
            )
          )}
        </div>
      </div>
    </div>
  );
}

export default function CallPopupOverlay({
  popups,
  busyCallId = null,
  onDismiss,
  onDismissAll,
  onCreateLead,
  onLogOutbound,
  onAccept,
  onReject,
  onEnd,
}) {
  if (!popups.length) return null;

  return (
    <aside
      aria-label="Incoming call notifications"
      className="pointer-events-none fixed right-5 bottom-5 z-40 flex w-[calc(100vw-2.5rem)] max-w-[390px] flex-col gap-3"
    >
      {popups.length > 1 && (
        <div className="pointer-events-auto flex justify-end">
          <button
            type="button"
            onClick={onDismissAll}
            className="rounded-md border border-zinc-200 bg-white px-2.5 py-1 text-[11px] font-medium text-zinc-600 shadow-sm transition-colors hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            Dismiss all ({popups.length})
          </button>
        </div>
      )}

      {popups.map((item) => (
        <CallPopupCard
          key={item.id}
          item={item}
          busyCallId={busyCallId}
          onDismiss={onDismiss}
          onCreateLead={onCreateLead}
          onLogOutbound={onLogOutbound}
          onAccept={onAccept}
          onReject={onReject}
          onEnd={onEnd}
        />
      ))}
    </aside>
  );
}
