import React from "react";
import { AlertTriangle, CheckCircle2, Filter, Flag, Loader2, Lock, RotateCcw, Send, X } from "lucide-react";

export const PRICE_CORRECTION_PRESETS = [
  { code: "incorrect_value", label: "Incorrect price value / typo" },
  { code: "unusual_spike", label: "Unusual price spike — verify" },
  { code: "wrong_market_or_type", label: "Wrong market or price type" },
  { code: "unit_mismatch", label: "Unit of measure mismatch" },
  { code: "missing_volatility_reason", label: "Missing or unclear volatility reason" },
  { code: "other", label: "+ Other Reasons" },
];

export const ARRIVAL_CORRECTION_PRESETS = [
  { code: "incorrect_quantity", label: "Incorrect quantity / typo" },
  { code: "missing_or_wrong_location", label: "Missing or wrong Other Sources location" },
  { code: "wrong_variety_or_regular", label: "Wrong variety or Regular row" },
  { code: "unit_mismatch", label: "Unit mismatch" },
  { code: "other", label: "+ Other Reasons" },
];

export function CorrectionFlagButton({
  marked = false,
  onToggle,
  title = "Mark field for correction",
  className = "",
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
      aria-pressed={marked}
      aria-label={title}
      title={title}
      className={`inline-flex items-center justify-center p-1 rounded-md shrink-0 transition-colors cursor-pointer ${
        marked
          ? "text-orange-600 bg-orange-50 ring-1 ring-orange-300 hover:bg-orange-100"
          : "text-[var(--hw-neutral-400)] hover:text-orange-600 hover:bg-orange-50/70"
      } ${className}`}
    >
      <Flag className="w-3.5 h-3.5" fill={marked ? "currentColor" : "none"} />
    </button>
  );
}

export function formatWorkflowStatus(status) {
  const s = String(status || "draft").toLowerCase();
  if (s === "for_review") return "For Review";
  if (s === "for_correction") return "For Correction";
  return "Draft";
}

export function ReadyForReviewConfirmModal({
  open,
  onClose,
  onConfirm,
  submitting,
  dataLabel,
  reportingDate,
  itemCount,
  isResubmission = false,
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ready-for-review-modal-title"
    >
      <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-2xl w-full max-w-md overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-[var(--hw-neutral-200)]">
          <h3 id="ready-for-review-modal-title" className="text-[16px] font-bold text-[var(--hw-neutral-900)]">
            {isResubmission ? "Resubmit for Review" : "Mark Entry Ready for Review"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="p-1.5 rounded-lg text-[var(--hw-neutral-500)] hover:bg-[var(--hw-neutral-100)] cursor-pointer disabled:opacity-50"
            aria-label="Close confirmation"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3 text-[13.5px] text-[var(--hw-neutral-700)]">
          <p>
            You are about to submit <strong>{dataLabel}</strong> for <strong>{reportingDate}</strong> ({itemCount}{" "}
            encoded {itemCount === 1 ? "entry" : "entries"}) for review by an Acting Section Head or Division Chief.
          </p>
          <div className="flex items-start gap-2.5 p-3 rounded-xl bg-white border border-[var(--hw-neutral-200)] text-[var(--hw-neutral-700)] text-[12.5px]">
            <Lock className="w-4 h-4 mt-0.5 shrink-0 text-[var(--hw-neutral-500)]" />
            <span>
              Once submitted, editing will be locked for encoders until a reviewer either finalizes the entry or returns
              specific fields for correction.
            </span>
          </div>
        </div>
        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 px-5 py-3.5 bg-[var(--hw-neutral-50)] border-t border-[var(--hw-neutral-200)]">
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="px-4 py-2 rounded-xl border border-[var(--hw-neutral-300)] bg-white text-[13px] font-semibold text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-100)] cursor-pointer disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={submitting}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            {submitting ? "Submitting..." : isResubmission ? "Resubmit for Review" : "Ready for Review"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function WorkflowStatusBanner({
  status,
  isReviewer,
  submittedBy,
  returnedBy,
  correctionReason,
  correctionCount = 0,
  needsCorrectionOnly = false,
  onToggleNeedsCorrection,
}) {
  if (!status || status === "draft") return null;

  if (status === "for_review") {
    return (
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 px-4 py-3 rounded-xl border border-[var(--hw-neutral-200)] bg-white shadow-[var(--shadow-xs)] text-[var(--hw-neutral-800)] text-[13px]"
        role="status"
      >
        <div className="flex items-start gap-2.5">
          {isReviewer ? (
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-[var(--hw-green-700)]" />
          ) : (
            <Lock className="w-4 h-4 mt-0.5 shrink-0 text-[var(--hw-neutral-600)]" />
          )}
          <div>
            <span className="font-semibold text-[var(--hw-neutral-900)]">Status: For Review.</span>{" "}
            {isReviewer ? (
              <span>
                {submittedBy ? `Submitted by ${submittedBy}. ` : ""}
                You can review, edit directly if needed, return marked fields for correction, or finalize and save.
              </span>
            ) : (
              <span>
                This entry has been submitted for review and is currently read-only until reviewed by an Acting Section
                Head or Division Chief.
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }

  if (status === "for_correction") {
    return (
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--hw-neutral-200)] bg-white shadow-[var(--shadow-xs)] text-[var(--hw-neutral-800)] text-[13px]"
        role="status"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0 text-orange-600" />
          <div className="min-w-0">
            <span className="font-semibold text-[var(--hw-neutral-900)]">Status: For Correction</span>{" "}
            <span>
              ({correctionCount} marked {correctionCount === 1 ? "field" : "fields"}
              {returnedBy ? ` by ${returnedBy}` : ""}).
            </span>
            {correctionReason && (
              <p className="text-[12.5px] text-[var(--hw-neutral-700)] mt-0.5 break-words">
                <strong>Reviewer note:</strong> {correctionReason}
              </p>
            )}
            {!isReviewer && (
              <p className="text-[12px] text-[var(--hw-neutral-600)] mt-0.5">
                Only the highlighted fields marked for correction are editable. Update them and click{" "}
                <strong>Ready for Review</strong> to resubmit.
              </p>
            )}
          </div>
        </div>
        {typeof onToggleNeedsCorrection === "function" && correctionCount > 0 && (
          <button
            type="button"
            onClick={onToggleNeedsCorrection}
            aria-pressed={needsCorrectionOnly}
            className={`inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-xl text-[12.5px] font-semibold border shrink-0 cursor-pointer transition-colors ${
              needsCorrectionOnly
                ? "bg-[var(--hw-neutral-900)] text-white border-[var(--hw-neutral-900)]"
                : "bg-white text-[var(--hw-neutral-800)] border-[var(--hw-neutral-300)] hover:bg-[var(--hw-neutral-50)]"
            }`}
          >
            <Filter className="w-3.5 h-3.5" />
            Needs Correction ({correctionCount})
          </button>
        )}
      </div>
    );
  }

  return null;
}

export function ReturnForCorrectionBar({
  presets,
  selectedCount,
  reasonCode,
  onReasonCodeChange,
  customReason,
  onCustomReasonChange,
  onReturn,
  returning,
  onClearSelection,
}) {
  return (
    <div className="bg-white border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] rounded-2xl p-4 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h4 className="text-[14px] font-bold text-[var(--hw-neutral-900)]">Return Specific Fields for Correction</h4>
          <p className="text-[12.5px] text-[var(--hw-neutral-600)] mt-0.5">
            Flag the exact field(s) above that the encoder needs to fix. Only marked fields will be editable when
            returned.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-[12.5px] font-semibold text-[var(--hw-neutral-900)]">
            {selectedCount} {selectedCount === 1 ? "field" : "fields"} marked
          </span>
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={onClearSelection}
              className="text-[12px] font-medium text-[var(--hw-neutral-600)] hover:text-[var(--hw-neutral-900)] hover:underline cursor-pointer"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
        <div className={reasonCode === "other" ? "sm:col-span-4" : "sm:col-span-8"}>
          <label className="block text-[11.5px] font-semibold text-[var(--hw-neutral-700)] mb-1">
            Correction Reason (Optional)
          </label>
          <select
            value={reasonCode}
            onChange={(e) => onReasonCodeChange(e.target.value)}
            className="w-full h-9 px-3 text-[13px] rounded-xl border border-[var(--hw-neutral-300)] bg-white text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)]"
          >
            <option value="">Select a preset reason (optional)</option>
            {presets.map((p) => (
              <option key={p.code} value={p.code}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        {reasonCode === "other" && (
          <div className="sm:col-span-4">
            <label className="block text-[11.5px] font-semibold text-[var(--hw-neutral-700)] mb-1">
              Custom Reason
            </label>
            <input
              type="text"
              value={customReason}
              onChange={(e) => onCustomReasonChange(e.target.value)}
              maxLength={250}
              placeholder="Briefly explain what needs correction"
              className="w-full h-9 px-3 text-[13px] rounded-xl border border-[var(--hw-neutral-300)] bg-white text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)]"
            />
          </div>
        )}

        <div className="sm:col-span-4 sm:pt-5">
          <button
            type="button"
            onClick={onReturn}
            disabled={selectedCount === 0 || returning}
            className="w-full h-9 inline-flex items-center justify-center gap-2 px-4 rounded-xl bg-orange-600 text-white text-[13px] font-semibold hover:bg-orange-700 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {returning ? <Loader2 className="w-4 h-4 animate-spin" /> : <RotateCcw className="w-4 h-4" />}
            {returning ? "Returning..." : "Return for Correction"}
          </button>
        </div>
      </div>
    </div>
  );
}
