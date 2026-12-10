import React, { useEffect, useRef, useState } from "react";
import { Download, ArrowLeft, AlertCircle } from "lucide-react";

export const DFTC_PERSONNEL_LIST = [
  { name: "IVY JOYCE P. BOLODO", role: "Agri-Service & Related Worker I" },
  { name: "CHRISTIAN JOEY PAUL M. HERMOSO", role: "Agricultural Technologist" },
  { name: "MARIA S. SANTOS", role: "Data Analyst" }
];

export const DEFAULT_PERSONNEL = {
  encodedBy: DFTC_PERSONNEL_LIST[0].name,
  encodedByRole: DFTC_PERSONNEL_LIST[0].role,
  preparedBy: DFTC_PERSONNEL_LIST[1].name,
  preparedByRole: DFTC_PERSONNEL_LIST[1].role,
  reviewedBy: DFTC_PERSONNEL_LIST[1].name,
  reviewedByRole: DFTC_PERSONNEL_LIST[1].role
};

/**
 * Shared chrome for every DFTC report preview.
 *
 * Price monitoring and arrival volume are presented in official landscape format:
 * header, metadata grid, format tabs, personnel selectors, error strip, and action bar.
 */
function DFTCReportShell({
  title,
  subtitle,
  onClose,
  metaFields = [],
  formats = ["PDF", "Excel", "IMG"],
  format,
  onFormatChange,
  orientation = "landscape",
  onOrientationChange,
  showOrientation = true,
  children,
  personnelList = DFTC_PERSONNEL_LIST,
  personnel = DEFAULT_PERSONNEL,
  onPersonnelChange,
  downloadLabel,
  onDownload,
  isGenerating = false,
  isError = false,
  errorLabel = "File",
  onRetryDownload,
  renderHiddenPages
}) {
  const [personnelUpdated, setPersonnelUpdated] = useState(false);
  const updatedTimer = useRef(null);
  const activeFormat = formats.includes(format) ? format : formats[0];

  useEffect(() => () => {
    if (updatedTimer.current) clearTimeout(updatedTimer.current);
  }, []);

  function updatePersonnel(field, name) {
    const user = personnelList.find((p) => p.name === name);
    if (!user) return;
    const roleField = field === "encodedBy" ? "encodedByRole" : "preparedByRole";
    onPersonnelChange({ ...personnel, [field]: user.name, [roleField]: user.role });
    setPersonnelUpdated(true);
    if (updatedTimer.current) clearTimeout(updatedTimer.current);
    updatedTimer.current = setTimeout(() => setPersonnelUpdated(false), 3000);
  }

  return (
    <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] flex flex-col w-full overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-3 px-3 sm:px-4 md:px-6 py-3 sm:py-4 border-b border-[var(--hw-neutral-100)] bg-white">
        <button
          onClick={onClose}
          className="p-1.5 -ml-1 rounded-xl hover:bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-700)] hover:text-[var(--hw-neutral-900)] transition-colors"
          title="Back"
        >
          <ArrowLeft className="w-5 h-5" />
        </button>
        <h2 className="text-[15px] sm:text-[16px] font-bold text-[var(--hw-neutral-900)] min-w-0 leading-snug">{title}</h2>
      </div>

      {/* Report metadata */}
      <div className="px-3 sm:px-4 md:px-6 py-2.5 sm:py-3.5 border-b border-[var(--hw-neutral-100)] bg-[var(--hw-neutral-50)]/50">
        <p className="font-semibold text-[13.5px] sm:text-[15px] text-[var(--hw-neutral-900)] mb-1.5 sm:mb-2 break-words">{subtitle}</p>
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-x-2.5 sm:gap-x-4 gap-y-1.5 sm:gap-y-2">
          {metaFields.map(([label, val]) => (
            <div key={label} className="min-w-0">
              <span className="text-[10.5px] sm:text-[11px] font-medium text-[var(--hw-neutral-600)] block">{label}:</span>
              <span className="text-[11.5px] sm:text-[12px] font-medium text-[var(--hw-neutral-900)] truncate block" title={val}>{val}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Format tabs and Orientation selector */}
      <div className="px-3 sm:px-4 md:px-6 py-2 sm:py-2.5 border-b border-[var(--hw-neutral-100)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {formats.map((f) => (
            <button
              key={f}
              onClick={() => onFormatChange(f)}
              className={`flex-1 sm:flex-none px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl border text-[12.5px] sm:text-[13px] font-medium whitespace-nowrap transition-colors ${activeFormat === f ? "border-[var(--hw-green-700)] bg-[var(--hw-green-50)] text-[var(--hw-green-800)] shadow-xs" : "border-[var(--hw-neutral-200)] text-[var(--hw-neutral-800)] hover:bg-[var(--hw-neutral-50)]"}`}
            >
              {f}
            </button>
          ))}
        </div>

        {showOrientation && activeFormat === "PDF" && onOrientationChange && (
          <div className="flex items-center gap-1 bg-[var(--hw-neutral-100)] p-0.5 rounded-xl text-[12px]">
            <button
              type="button"
              onClick={() => onOrientationChange("landscape")}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                orientation === "landscape"
                  ? "bg-white text-[var(--hw-green-800)] shadow-xs font-semibold"
                  : "text-[var(--hw-neutral-600)] hover:text-[var(--hw-neutral-900)]"
              }`}
              title="Long Landscape (13 x 8.5 in)"
            >
              Landscape
            </button>
            <button
              type="button"
              onClick={() => onOrientationChange("portrait")}
              className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                orientation === "portrait"
                  ? "bg-white text-[var(--hw-green-800)] shadow-xs font-semibold"
                  : "text-[var(--hw-neutral-600)] hover:text-[var(--hw-neutral-900)]"
              }`}
              title="Long Portrait (8.5 x 13 in)"
            >
              Portrait
            </button>
          </div>
        )}
      </div>

      {/* Preview body */}
      <div className="p-1.5 sm:p-3 md:p-6 bg-[var(--hw-neutral-50)] overflow-x-auto">{children}</div>

      {/* Error state */}
      {isError && (
        <div className="px-4 md:px-6 py-2.5 bg-red-50 border-t border-red-100 shrink-0 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 text-red-500 shrink-0" />
          <span className="text-[12px] text-red-700">
            {errorLabel} generation failed.{" "}
            <button className="underline font-medium" onClick={onRetryDownload}>Try again</button>
          </span>
        </div>
      )}

      {/* Action bar */}
      <div className="px-3 sm:px-4 md:px-6 py-3 sm:py-4 border-t border-[var(--hw-neutral-100)] flex items-center justify-between gap-2 sm:gap-3 bg-white">
        <button
          onClick={onClose}
          className="py-2.5 px-4 sm:px-5 rounded-xl border border-[var(--hw-neutral-200)] text-[13px] font-medium text-[var(--hw-neutral-800)] hover:bg-[var(--hw-neutral-50)] transition-colors"
        >
          Back
        </button>
        <button
          onClick={onDownload}
          disabled={isGenerating}
          className="flex-1 sm:flex-none sm:min-w-[200px] flex items-center justify-center gap-2 py-2.5 px-5 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-medium hover:bg-[var(--hw-green-800)] transition-colors disabled:opacity-60 cursor-pointer"
        >
          {isGenerating ? (
            <>
              <span className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
              <span>{downloadLabel}</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4 shrink-0" />
              <span>{downloadLabel}</span>
            </>
          )}
        </button>
      </div>

      {/* Hidden off-screen pages for html2canvas rendering */}
      {renderHiddenPages && (
        <div style={{ position: "fixed", left: -9999, top: 0, width: 1020, pointerEvents: "none" }}>
          {renderHiddenPages()}
        </div>
      )}
    </div>
  );
}

export { DFTCReportShell };
