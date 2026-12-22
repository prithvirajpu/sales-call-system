import {
  ArrowDownLeft,
  ArrowUpRight,
  MapPin,
  PhoneIncoming,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { formatTimestamp, getPipelineMeta } from "../../services/format.js";

function CallPopupCard({ item, onDismiss, onCreateLead, onLogOutbound }) {
  const { id, phone, lead, metrics, call } = item;
  const isUnknown = !lead;
  const pipelineMeta = lead ? getPipelineMeta(lead.pipeline) : null;
  const inboundCount = metrics?.inbound_count ?? 0;
  const outboundCount = metrics?.outbound_count ?? 0;
  const lastRep = metrics?.last_handled_by || call?.handled_by || "Unassigned";
  const timestamp = call?.created_at || metrics?.last_call_at;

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
              isUnknown
                ? "border-amber-200 bg-amber-50 text-amber-600 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400"
                : "border-emerald-200 bg-emerald-50 text-emerald-600 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-400"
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
              <span className="font-mono text-[11px] text-zinc-500 tabular-nums dark:text-zinc-400">
                {formatTimestamp(timestamp)}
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
        <span className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Last rep:{" "}
          <span className="font-medium text-zinc-700 dark:text-zinc-200">{lastRep}</span>
        </span>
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
          {lead.assigned_rep && (
            <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
              Assigned to{" "}
              <span className="font-medium text-zinc-700 dark:text-zinc-200">
                {lead.assigned_rep}
              </span>
            </p>
          )}
          {lead.notes && (
            <p className="line-clamp-2 rounded-md border border-zinc-200/70 bg-zinc-50/70 px-2 py-1.5 text-[11px] leading-relaxed text-zinc-600 dark:border-zinc-800 dark:bg-zinc-950/40 dark:text-zinc-400">
              {lead.notes}
            </p>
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
        </div>

        <div className="flex items-center gap-1.5">
          {isUnknown ? (
            <button
              type="button"
              onClick={() => onCreateLead(phone, id)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-zinc-700 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Create Lead
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onLogOutbound(phone, lead.assigned_rep || lastRep)}
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
              Log Outbound
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default function CallPopupOverlay({
  popups,
  onDismiss,
  onDismissAll,
  onCreateLead,
  onLogOutbound,
}) {
  if (!popups.length) return null;

  return (
    <aside
      aria-label="Incoming call notifications"
      className="pointer-events-none fixed right-5 bottom-5 z-40 flex w-[calc(100vw-2.5rem)] max-w-[380px] flex-col gap-3"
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
          onDismiss={onDismiss}
          onCreateLead={onCreateLead}
          onLogOutbound={onLogOutbound}
        />
      ))}
    </aside>
  );
}
