export const PIPELINE_OPTIONS = [
  { value: "WEBINAR", label: "Webinar" },
  { value: "SEMINAR", label: "Seminar" },
  { value: "META_ADS", label: "Meta Ads" },
  { value: "COLLEGE_ADMISSION", label: "College Admission" },
];

export const PIPELINE_META = {
  WEBINAR: {
    label: "Webinar",
    className:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  },
  SEMINAR: {
    label: "Seminar",
    className:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-500/30 dark:bg-violet-500/10 dark:text-violet-300",
  },
  META_ADS: {
    label: "Meta Ads",
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  },
  COLLEGE_ADMISSION: {
    label: "College Admission",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  },
};

export function getPipelineMeta(pipeline) {
  return (
    PIPELINE_META[pipeline] || {
      label: pipeline || "Unknown",
      className:
        "border-zinc-200 bg-zinc-100 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    }
  );
}

export const CALL_STATUS_META = {
  RINGING: {
    label: "Ringing",
    dot: "bg-amber-500 animate-pulse",
    className:
      "border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300",
  },
  ANSWERED: {
    label: "Answered",
    dot: "bg-emerald-500 animate-pulse",
    className:
      "border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300",
  },
  REJECTED: {
    label: "Rejected",
    dot: "bg-rose-500",
    className:
      "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300",
  },
  MISSED: {
    label: "Missed",
    dot: "bg-orange-500",
    className:
      "border-orange-200 bg-orange-50 text-orange-700 dark:border-orange-500/30 dark:bg-orange-500/10 dark:text-orange-300",
  },
  COMPLETED: {
    label: "Completed",
    dot: "bg-sky-500",
    className:
      "border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-500/30 dark:bg-sky-500/10 dark:text-sky-300",
  },
};

export function getCallStatusMeta(status) {
  return (
    CALL_STATUS_META[status] || {
      label: status || "Idle",
      dot: "bg-zinc-400",
      className:
        "border-zinc-200 bg-zinc-100 text-zinc-600 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300",
    }
  );
}

export function formatTimestamp(isoString) {
  if (!isoString) return "—";
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleString(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

export function formatDuration(seconds) {
  if (typeof seconds !== "number" || Number.isNaN(seconds) || seconds < 0) {
    return "0:00";
  }
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, "0")}`;
}
