import { useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { quickCreateLead } from "../../api/client.js";
import { PIPELINE_OPTIONS } from "../../services/format.js";

const EMPTY_FORM = {
  phone: "",
  full_name: "",
  pipeline: "WEBINAR",
  location: "",
  assigned_rep: "",
  father_name: "",
  mother_name: "",
  notes: "",
};

const INPUT_CLASS =
  "w-full rounded-lg border border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-zinc-400 focus:outline-none dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-zinc-500";

const LABEL_CLASS =
  "mb-1.5 block text-xs font-medium text-zinc-600 dark:text-zinc-400";

export default function QuickCreateLeadModal({
  isOpen,
  initialPhone = "",
  onClose,
  onCreated,
}) {
  const [form, setForm] = useState({ ...EMPTY_FORM, phone: initialPhone });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (isOpen) {
      setForm({ ...EMPTY_FORM, phone: initialPhone || "" });
      setError("");
      setSubmitting(false);
    }
  }, [isOpen, initialPhone]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const updateField = (key) => (event) => {
    setForm((prev) => ({ ...prev, [key]: event.target.value }));
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");
    setSubmitting(true);
    try {
      const lead = await quickCreateLead(form);
      onCreated?.(lead);
      onClose();
    } catch (err) {
      const phoneError = err?.details?.phone?.[0];
      const nameError = err?.details?.full_name?.[0];
      setError(phoneError || nameError || err.message || "Failed to create lead.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-950/40 p-4 backdrop-blur-[2px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quick-create-lead-title"
        className="w-full max-w-lg rounded-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-6 py-4 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-200 bg-zinc-50 text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
              <UserPlus className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="quick-create-lead-title"
                className="text-sm font-semibold text-zinc-900 dark:text-zinc-100"
              >
                Create Lead
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Prefilled with the normalized caller phone number.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-md p-1.5 text-zinc-400 transition-colors hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 px-6 py-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
              {error}
            </div>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-phone" className={LABEL_CLASS}>
                Phone *
              </label>
              <input
                id="lead-phone"
                type="text"
                required
                value={form.phone}
                onChange={updateField("phone")}
                placeholder="+919876543210"
                className={`${INPUT_CLASS} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="lead-pipeline" className={LABEL_CLASS}>
                Pipeline
              </label>
              <select
                id="lead-pipeline"
                value={form.pipeline}
                onChange={updateField("pipeline")}
                className={INPUT_CLASS}
              >
                {PIPELINE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="lead-full-name" className={LABEL_CLASS}>
                Full Name *
              </label>
              <input
                id="lead-full-name"
                type="text"
                required
                autoFocus
                value={form.full_name}
                onChange={updateField("full_name")}
                placeholder="Aarav Sharma"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="lead-location" className={LABEL_CLASS}>
                Location
              </label>
              <input
                id="lead-location"
                type="text"
                value={form.location}
                onChange={updateField("location")}
                placeholder="Jaipur, Rajasthan"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="lead-rep" className={LABEL_CLASS}>
                Assigned Rep
              </label>
              <input
                id="lead-rep"
                type="text"
                value={form.assigned_rep}
                onChange={updateField("assigned_rep")}
                placeholder="Priya Nair"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="lead-father" className={LABEL_CLASS}>
                Father&apos;s Name
              </label>
              <input
                id="lead-father"
                type="text"
                value={form.father_name}
                onChange={updateField("father_name")}
                placeholder="Optional"
                className={INPUT_CLASS}
              />
            </div>

            <div>
              <label htmlFor="lead-mother" className={LABEL_CLASS}>
                Mother&apos;s Name
              </label>
              <input
                id="lead-mother"
                type="text"
                value={form.mother_name}
                onChange={updateField("mother_name")}
                placeholder="Optional"
                className={INPUT_CLASS}
              />
            </div>
          </div>

          <div>
            <label htmlFor="lead-notes" className={LABEL_CLASS}>
              Notes
            </label>
            <textarea
              id="lead-notes"
              rows={2}
              value={form.notes}
              onChange={updateField("notes")}
              placeholder="Call context, course interest, follow-up notes..."
              className={INPUT_CLASS}
            />
          </div>

          <div className="flex items-center justify-end gap-2.5 border-t border-zinc-200 pt-4 dark:border-zinc-800">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-zinc-200 px-3.5 py-2 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-zinc-900 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-zinc-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-zinc-300"
            >
              <UserPlus className="h-3.5 w-3.5" />
              {submitting ? "Saving..." : "Save Lead"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
