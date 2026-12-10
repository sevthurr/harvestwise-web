import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useNavigate, useLocation, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronDown,
  ChevronRight,
  Search,
  X,
  Plus,
  Check,
  AlertCircle,
  Cloud,
  CloudOff,
  Info,
  CheckCircle2,
  Leaf,
  ArrowLeft,
  Calendar,
  FileText,
  Loader2,
  Send,
  Truck
} from "lucide-react";
import {
  PRICE_CATEGORIES,
  UOM_OPTIONS
} from "./dftc-add-data-data";
import { CommodityIllustration, COMMODITY_REGISTRY } from "../../global/components/shared/CommodityIllustrations";
import { HW_NAME_TO_ID as _HW_NAME_TO_ID } from "../../global/data/commodities";
import { apiGet, apiPost, apiPut, apiDelete, parseResponse } from "../../global/api";
import { useAuth } from "../../global/contexts/AuthContext";
import { isPrivilegedDftcPosition, isReviewerStaff } from "../utils/positionAccess";
import DFTCNotificationBanner from "../components/DFTCNotificationBanner";
import { normalizeKey } from "../components/DFTCFilePreview.jsx";
import { capitalizeNameInput, manilaTodayIso } from "../../global/utils/apiTransforms";
import { useDftcCatalog } from "../../global/hooks/useDftcCatalog";
import { useDftcStaff } from "../../global/hooks/useDftcStaff";
import { useDftcArrivalLocations } from "../../global/hooks/useDftcArrivalLocations";
import { SearchableLocationSelect } from "../components/SearchableLocationSelect";
import { dftcApi } from "../../../services/api/dftcApi";
import {
  ARRIVAL_CORRECTION_PRESETS,
  CorrectionFlagButton,
  ReadyForReviewConfirmModal,
  ReturnForCorrectionBar,
  WorkflowStatusBanner,
} from "../components/DraftWorkflowControls";

function hwId(name) {
  return _HW_NAME_TO_ID[name] ?? null;
}
function hasHWIcon(name) {
  const id = hwId(name);
  return id !== null && id in COMMODITY_REGISTRY;
}

// Display name -> canonical DB commodity name for composite/market-listed items.
// Targets must match `commodity.name` exactly: a name that misses is
// auto-registered by the API as a NEW commodity, so a stale spelling here
// silently creates a duplicate instead of reusing the row.
const COMMODITY_NAME_OVERRIDES = {
  "Pak choi / Bok choy": "Pakchoy/Bokchoy",
  "Kangkong / Tinangkong": "Kangkong",
  "Kamote tops / Galay": "Kamote Tops"
};

/**
 * The key a commodity or variety name is looked up by.
 *
 * Diacritics are folded: the DB spells a Saging variety "Senorita" and the
 * static mirror spells it "Señorita". Without folding they are two identities
 * for one variety — the sheet would offer it twice, and the mirror's row would
 * not resolve to the DB row. `normalizeKey` is the same folding the price
 * preview uses to match an uploaded workbook.
 */
function nameSlug(name) {
  return normalizeKey(name).replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

// The categories a new commodity can be filed under. Derived from the same list
// the grid renders, so an id here is always an id the grid reads: a hand-written
// list drifted from it ("lowland" vs "lowland-vegetables") and the commodity was
// filed in a bucket nothing renders, so it never appeared for anyone.
const CATEGORY_OPTIONS = PRICE_CATEGORIES.map((c) => ({ id: c.id, name: c.name }));

// Drafts written before the ids were derived filed Lowland/Highland under
// legacy bucket keys the grid never reads; they are mapped by category name and
// merged into the derived category so a restored draft still shows them.
const LEGACY_CATEGORY_NAMES = { lowland: "Lowland Vegetables", highland: "Highland Vegetables" };

function migrateDraftCommodities(commodities) {
  const next = { ...commodities };
  Object.entries(LEGACY_CATEGORY_NAMES).forEach(([legacyId, name]) => {
    const legacy = next[legacyId];
    if (!legacy?.length) return;
    const targetId = PRICE_CATEGORIES.find((c) => c.name === name)?.id;
    if (!targetId) return;
    delete next[legacyId];
    next[targetId] = [...next[targetId] ?? [], ...legacy];
  });
  return next;
}

const MONTHS = [
  { val: "01", name: "January" },
  { val: "02", name: "February" },
  { val: "03", name: "March" },
  { val: "04", name: "April" },
  { val: "05", name: "May" },
  { val: "06", name: "June" },
  { val: "07", name: "July" },
  { val: "08", name: "August" },
  { val: "09", name: "September" },
  { val: "10", name: "October" },
  { val: "11", name: "November" },
  { val: "12", name: "December" }
];

// Market tabs for Arrival Volume manual encoding
export const ARRIVAL_MARKET_TABS = [
  { id: "dftc-arrival", label: "DFTC Arrival", sourceId: "dftc_volume", market: "DFTC" },
];

// Authentic Excel Fills & Borders from DFTC-VOLUME-2025-Final.xlsx (OVERALL TOTAL sheet)
const EXCEL_FARM_BG = "#ff99ff";   // Light pink / magenta (FFFF99FF)
const EXCEL_OTHER_BG = "#92d050";  // Fresh lime green (FF92D050)
const EXCEL_TOTAL_BG = "#ffff00";  // Bright yellow (FFFFFF00)
const EXCEL_HEADER_BG = "#f2f2f2"; // Standard header fill
const EXCEL_BORDER = "1px solid #777";

const DRAFT_LOAD_ERROR = "Could not load the shared arrival draft. Check your connection and try again.";

export function getWeeksForMonth(year, month) {
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const totalDays = new Date(y, m, 0).getDate();
  const monthName = MONTHS.find((item) => parseInt(item.val, 10) === m)?.name || "Month";
  const shortMonth = monthName.slice(0, 3);

  const weeks = [
    { weekNum: 1, startDay: 1, endDay: 7 },
    { weekNum: 2, startDay: 8, endDay: 14 },
    { weekNum: 3, startDay: 15, endDay: 21 },
    { weekNum: 4, startDay: 22, endDay: 28 }
  ];

  if (totalDays > 28) {
    weeks.push({ weekNum: 5, startDay: 29, endDay: totalDays });
  }

  return weeks.map((w) => {
    const rangeLabel = `${shortMonth} ${w.startDay} – ${shortMonth} ${w.endDay}, ${y}`;
    const endIso = `${y}-${String(m).padStart(2, "0")}-${String(w.endDay).padStart(2, "0")}`;
    const startIso = `${y}-${String(m).padStart(2, "0")}-${String(w.startDay).padStart(2, "0")}`;
    return {
      weekNum: w.weekNum,
      label: `Week ${w.weekNum} (${shortMonth} ${w.startDay} – ${w.endDay})`,
      fullLabel: `Week ${w.weekNum} of ${monthName} ${y}`,
      rangeLabel,
      startDay: w.startDay,
      endDay: w.endDay,
      endIso,
      startIso
    };
  });
}

function getCurrentWeekOfMonth(d = new Date()) {
  const day = d.getDate();
  if (day <= 7) return 1;
  if (day <= 14) return 2;
  if (day <= 21) return 3;
  if (day <= 28) return 4;
  return 5;
}

const REGULAR_CATALOG_SUFFIX = "__regular__";

function isRegularVariantName(name) {
  const norm = String(name || "").trim().toLowerCase();
  return !norm || norm === "regular" || norm === "base";
}

function emptyArrivalField(uom = "kg") {
  return { farmSource: "", otherSource: "", otherSourceLocation: "", uom };
}

function formatDateLabel(iso) {
  if (!iso) return "—";
  try {
    const d = new Date(iso + (iso.length === 10 ? "T00:00:00" : ""));
    return d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return iso;
  }
}

function localToday() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}
function isValidDateString(dateStr) {
  if (typeof dateStr !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [year, month, day] = dateStr.split("-").map(Number);
  if (year < 1 || month < 1 || month > 12 || day < 1) return false;
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const daysInMonth = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day <= daysInMonth[month - 1];
}
function isFutureDate(dateStr) {
  return isValidDateString(dateStr) && dateStr > manilaTodayIso();
}
function getReportingDateError(dateStr) {
  if (!isValidDateString(dateStr)) return "Enter a valid reporting date.";
  return isFutureDate(dateStr) ? "Reporting date cannot be after today." : "";
}
function combinedTotal(f) {
  const farm = parseFloat(f.farmSource);
  const other = parseFloat(f.otherSource);
  if (isNaN(farm) && isNaN(other)) return "";
  const total = (isNaN(farm) ? 0 : farm) + (isNaN(other) ? 0 : other);
  return total.toLocaleString();
}
function hasValue(f) {
  if (!f) return false;
  const farmVal = parseFloat(f.farmSource);
  const otherVal = parseFloat(f.otherSource);
  return (!isNaN(farmVal) && farmVal > 0) || (!isNaN(otherVal) && otherVal > 0);
}

function fmtKg(val) {
  if (val === null || val === undefined || isNaN(val) || val === "") return "";
  return Number(val).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// ─── AddCommodityModal ───────────────────────────────────────────────────────
function AddCommodityModal({ onClose, onAdd }) {
  const [name, setName] = useState("");
  const [categoryId, setCategoryId] = useState(CATEGORY_OPTIONS[0].id);
  const [variant, setVariant] = useState("");
  const [uom, setUom] = useState("kg");
  const [error, setError] = useState("");

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  function handleAdd() {
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Please enter a commodity name.");
      return;
    }
    const err = onAdd(trimmed, categoryId, variant.trim(), uom);
    if (err) {
      setError(err);
      return;
    }
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl shadow-[var(--shadow-lg)] w-full max-w-md">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--hw-neutral-100)]">
          <h2 className="text-[15px] font-semibold text-[var(--hw-neutral-900)]">Add New Commodity</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--hw-neutral-100)] cursor-pointer">
            <X className="w-4 h-4 text-[var(--hw-neutral-600)]" />
          </button>
        </div>

        <div className="p-5 space-y-3.5">
          <div>
            <label className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">
              Commodity Name <span className="text-red-500 font-bold">*</span>
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => { setName(capitalizeNameInput(e.target.value)); setError(""); }}
              placeholder="e.g. Squash, Ginger"
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)]"
              autoFocus
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">Category</label>
            <select
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)] cursor-pointer"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">
              Initial Variant / Descriptor
              <span className="text-[12px] text-[var(--hw-neutral-500)] ml-1.5 font-normal">(optional)</span>
            </label>
            <input
              type="text"
              value={variant}
              onChange={(e) => setVariant(capitalizeNameInput(e.target.value))}
              placeholder="e.g. Suprema, Red, Native"
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)]"
            />
          </div>

          <div>
            <label className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">Default Unit of Measurement</label>
            <select
              value={uom}
              onChange={(e) => setUom(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)] cursor-pointer"
            >
              {UOM_OPTIONS.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </div>

          {error && (
            <p className="text-[12px] text-red-600 flex items-center gap-1.5">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              {error}
            </p>
          )}

          <p className="text-[12px] text-[var(--hw-neutral-600)] leading-relaxed">
            Newly added commodities will be registered in the DFTC catalog and included across all reporting and Excel exports.
          </p>
        </div>

        <div className="px-5 pb-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] text-[13px] font-medium text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)] transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleAdd}
            className="flex-1 py-2.5 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-medium hover:bg-[var(--hw-green-800)] transition-colors cursor-pointer shadow-xs"
          >
            Add Commodity
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── ConfirmFinalizeArrivalModal ─────────────────────────────────────────────
function ConfirmFinalizeArrivalModal({
  periodLabel,
  totalRecords,
  totalVolume,
  farmVolume,
  otherVolume,
  encodedBy,
  encodedByRole,
  reviewedBy,
  reviewedByRole,
  onClose,
  onConfirm
}) {
  const [verified, setVerified] = useState(false);

  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40">
      <div className="bg-white rounded-2xl shadow-[var(--shadow-lg)] w-full max-w-lg">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--hw-neutral-100)]">
          <h2 className="text-[15px] font-semibold text-[var(--hw-neutral-900)]">Confirm Finalize & Save Arrival Volume</h2>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-[var(--hw-neutral-100)] cursor-pointer">
            <X className="w-4 h-4 text-[var(--hw-neutral-600)]" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <p className="text-[13px] text-[var(--hw-neutral-800)]">
            <strong>DFTC Arrival Volume</strong> · Volume of Commodities Dropped at DFTC for {periodLabel}
          </p>

          <div className="space-y-2">
            <div className="flex items-center justify-between px-3.5 py-2.5 rounded-xl border border-[var(--hw-green-200)] bg-[var(--hw-green-50)]">
              <span className="text-[13px] font-medium text-[var(--hw-green-800)]">Total Source Values Entered</span>
              <span className="text-[13px] font-bold text-[var(--hw-green-800)]">{totalRecords} inputs</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px] text-[var(--hw-neutral-700)] bg-[var(--hw-neutral-50)] p-3 rounded-xl border border-[var(--hw-neutral-200)]">
              <div>
                <p className="text-[11px] font-medium text-[var(--hw-neutral-500)] uppercase">Combined Total</p>
                <p className="text-[14px] font-bold text-[var(--hw-neutral-900)] mt-0.5">{fmtKg(totalVolume)}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--hw-neutral-500)] uppercase">Farm Source</p>
                <p className="text-[14px] font-bold text-emerald-800 mt-0.5">{fmtKg(farmVolume)}</p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[var(--hw-neutral-500)] uppercase">Other Sources</p>
                <p className="text-[14px] font-bold text-amber-800 mt-0.5">{fmtKg(otherVolume)}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[12px] text-[var(--hw-neutral-700)] bg-[var(--hw-neutral-50)] p-3 rounded-xl border border-[var(--hw-neutral-200)]">
              <div>
                <span className="text-[11px] font-semibold text-[var(--hw-neutral-500)] uppercase block">Encoded by</span>
                <strong className="text-[var(--hw-neutral-900)]">{encodedBy || "—"}</strong>
                <span className="text-[11px] text-[var(--hw-neutral-600)] block">{encodedByRole || ""}</span>
              </div>
              <div>
                <span className="text-[11px] font-semibold text-[var(--hw-neutral-500)] uppercase block">Reviewed by</span>
                <strong className="text-[var(--hw-neutral-900)]">{reviewedBy || "—"}</strong>
                <span className="text-[11px] text-[var(--hw-neutral-600)] block">{reviewedByRole || ""}</span>
              </div>
            </div>
          </div>

          <p className="text-[12px] text-[var(--hw-neutral-600)]">
            Once saved, these records will be consolidated under <strong>DFTC Arrival Volume — {periodLabel}</strong> and become viewable and exportable from Recent Saved Data.
          </p>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={verified}
              onChange={(e) => setVerified(e.target.checked)}
              className="w-4 h-4 rounded text-[var(--hw-green-700)] focus:ring-[var(--hw-green-700)]"
            />
            <span className="text-[13px] text-[var(--hw-neutral-900)]">
              I confirm these arrival volume records have been verified and are ready to finalize.
            </span>
          </label>
        </div>

        <div className="px-5 pb-5 flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] text-[13px] font-medium text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)] transition-colors cursor-pointer"
          >
            Back
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={!verified}
            className="flex-1 py-2.5 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-xs"
          >
            Finalize & Save
          </button>
        </div>
      </div>
    </div>
  );
}

// ─── SearchableStaffSelect ──────────────────────────────────────────────────
function SearchableStaffSelect({
  id,
  label,
  required,
  value,
  role,
  options = [],
  onChange,
  placeholder = "Select DFTC Personnel"
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(e) {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    }
    function handleKeyDown(e) {
      if (e.key === "Escape") {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener("mousedown", handleClickOutside);
      document.addEventListener("keydown", handleKeyDown);
    }
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => searchInputRef.current?.focus(), 50);
    } else {
      setSearch("");
    }
  }, [isOpen]);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const q = search.toLowerCase();
    return options.filter(
      (opt) =>
        opt.name.toLowerCase().includes(q) ||
        (opt.role && opt.role.toLowerCase().includes(q))
    );
  }, [options, search]);

  return (
    <div ref={containerRef} className="relative">
      <div className="mb-1">
        <label htmlFor={id} className="block text-[12px] font-medium text-[var(--hw-neutral-800)]">
          {label} {required && <span className="text-red-500 font-bold">*</span>}
        </label>
      </div>

      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-left text-[var(--hw-neutral-900)] hover:border-[var(--hw-neutral-300)] focus:outline-none focus:border-[var(--hw-green-700)] flex items-center justify-between gap-2 cursor-pointer shadow-xs transition-colors"
      >
        <span className="truncate">
          {value ? (
            <span className="font-semibold text-black">
              {value} {role ? <span className="font-normal text-[var(--hw-neutral-600)]">— {role}</span> : ""}
            </span>
          ) : (
            <span className="text-[var(--hw-neutral-400)]">{placeholder}</span>
          )}
        </span>
        <ChevronDown className={`w-4 h-4 text-[var(--hw-neutral-500)] shrink-0 transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`} />
      </button>

      {role && (
        <p className="text-[11px] text-[var(--hw-neutral-600)] mt-1 font-medium">{role}</p>
      )}

      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1.5 bg-white rounded-xl border border-[var(--hw-neutral-200)] shadow-xl overflow-hidden">
          <div className="p-2 border-b border-[var(--hw-neutral-100)] flex items-center gap-2 bg-[var(--hw-neutral-50)]">
            <Search className="w-3.5 h-3.5 text-[var(--hw-neutral-400)] shrink-0" />
            <input
              ref={searchInputRef}
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search DFTC personnel or role..."
              className="w-full bg-transparent text-[12px] text-[var(--hw-neutral-900)] placeholder-[var(--hw-neutral-400)] focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="p-0.5 text-[var(--hw-neutral-400)] hover:text-[var(--hw-neutral-600)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {filteredOptions.length === 0 ? (
              <div className="p-3 text-center text-[12px] text-[var(--hw-neutral-500)]">
                No DFTC personnel found
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.name === value;
                return (
                  <button
                    key={opt.name}
                    type="button"
                    onClick={() => {
                      onChange(opt.name);
                      setIsOpen(false);
                    }}
                    className={`w-full px-3 py-2 text-left text-[12px] flex items-center justify-between gap-2 hover:bg-[var(--hw-green-50)] transition-colors cursor-pointer ${
                      isSelected ? "bg-[var(--hw-green-50)] font-semibold text-[var(--hw-green-800)]" : "text-[var(--hw-neutral-800)]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="truncate uppercase font-bold text-[12px]">{opt.name}</p>
                      <p className="text-[11px] text-[var(--hw-neutral-600)] font-normal truncate">{opt.role}</p>
                    </div>
                    {isSelected && <Check className="w-4 h-4 text-[var(--hw-green-700)] shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Info Overlays ───────────────────────────────────────────────────────────
function HWInfoOverlay({ onClose }) {
  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        className="absolute bg-white rounded-xl shadow-[var(--shadow-lg)] p-4 border border-[var(--hw-neutral-200)] max-w-xs"
        style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5 text-[var(--hw-green-700)] shrink-0" />
            <p className="text-[12px] font-semibold text-[var(--hw-neutral-900)]">Supported by HarvestWise</p>
          </div>
          <button onClick={onClose} className="shrink-0 p-0.5 rounded hover:bg-[var(--hw-neutral-100)] cursor-pointer">
            <X className="w-3.5 h-3.5 text-[var(--hw-neutral-600)]" />
          </button>
        </div>
        <p className="text-[11px] text-[var(--hw-neutral-800)] leading-relaxed">
          This commodity receives volume analytics, trend forecasting, and supply pressure insights in HarvestWise.
        </p>
      </div>
    </div>
  );
}

function CoverageOverlay({ onClose }) {
  return (
    <div className="fixed inset-0 z-40" onClick={onClose}>
      <div
        className="absolute bg-white rounded-xl shadow-[var(--shadow-lg)] p-5 border border-[var(--hw-neutral-200)] max-w-sm"
        style={{ top: "50%", left: "50%", transform: "translate(-50%, -50%)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-1.5">
            <Info className="w-4 h-4 text-[var(--hw-green-700)] shrink-0" />
            <p className="text-[13px] font-semibold text-[var(--hw-neutral-900)]">About Arrival Volume</p>
          </div>
          <button onClick={onClose} className="shrink-0 p-0.5 rounded hover:bg-[var(--hw-neutral-100)] cursor-pointer">
            <X className="w-3.5 h-3.5 text-[var(--hw-neutral-600)]" />
          </button>
        </div>
        <p className="text-[12px] text-[var(--hw-neutral-700)] leading-relaxed">
          Arrival volume records reflect agricultural commodities dropped at the Davao Food Terminal Complex (DFTC) either directly from farmer hauling trucks (Farm Source) or outside suppliers/markets (Other Sources).
        </p>
      </div>
    </div>
  );
}

// ─── Add Location Modal ──────────────────────────────────────────────────────
function AddLocationModal({ initialName = "", existingLocations = [], onClose, onAdd }) {
  const [name, setName] = useState(initialName);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError("Location name is required.");
      return;
    }
    if (trimmed.length > 100) {
      setError("Location name must be 100 characters or fewer.");
      return;
    }
    if (existingLocations.some((loc) => loc.trim().toLowerCase() === trimmed.toLowerCase())) {
      setError(`"${trimmed}" already exists in the location list.`);
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await onAdd(trimmed);
      onClose();
    } catch (err) {
      setError(err?.message || "Could not add location. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-[2px]">
      <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-lg)] w-full max-w-md max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--hw-neutral-100)]">
          <div>
            <h2 className="text-[16px] font-bold text-[var(--hw-neutral-900)]">Add Location</h2>
            <p className="text-[12px] text-[var(--hw-neutral-500)] mt-0.5">
              Add a shared Other Sources location for DFTC arrival volume.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Add Location modal"
            className="p-1.5 rounded-xl hover:bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-500)] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-3.5">
          <div>
            <label htmlFor="add-location-name" className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">
              Location Name <span className="text-red-500">*</span>
            </label>
            <input
              id="add-location-name"
              type="text"
              maxLength={100}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setError("");
              }}
              placeholder="e.g. Tagum City"
              className="w-full px-3.5 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] text-[14px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)]"
              autoFocus
            />
          </div>

          {error && <p className="text-[12px] text-red-600">{error}</p>}

          <div className="flex gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] text-[13px] font-medium text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)] cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 py-2.5 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] cursor-pointer disabled:opacity-50"
            >
              {submitting ? "Adding..." : "Add Location"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ─── Mobile Arrival Variant Row ──────────────────────────────────────────────
function MobileArrivalVariantRow({
  v,
  f,
  onUpdateFarm,
  onUpdateOther,
  onUpdateOtherLocation,
  onUpdateUom,
  locations = [],
  isLocationOpen = false,
  onLocationOpenChange,
  onRequestAddLocation,
  locationError = "",
  canEditFarm = true,
  canEditOther = true,
  canEditUom = true,
  canEditLocation = true,
  markedFields = null,
  showEntryFlags = false,
  reviewerFarmMarked = false,
  reviewerOtherMarked = false,
  reviewerLocMarked = false,
  reviewerUomMarked = false,
  onToggleFlag,
}) {
  const farmVal = parseFloat(f.farmSource) || 0;
  const otherVal = parseFloat(f.otherSource) || 0;
  const combined = farmVal + otherVal;
  const uom = f.uom || "kg";
  const locationEnabled = otherVal > 0 && canEditLocation;
  const farmMarked = Boolean(markedFields?.has("farm_source_volume_kg") || reviewerFarmMarked);
  const otherMarked = Boolean(markedFields?.has("other_source_volume_kg") || reviewerOtherMarked);
  const locMarked = Boolean(markedFields?.has("origin_province") || reviewerLocMarked);
  const uomMarked = Boolean(markedFields?.has("uom") || reviewerUomMarked);

  return (
    <div className={`p-3 border-b border-[var(--hw-neutral-100)] ${markedFields?.size || farmMarked || otherMarked || locMarked || uomMarked ? "bg-orange-50/40 border-l-2 border-l-orange-500" : hasValue(f) ? "bg-[var(--hw-green-50)]/20" : ""}`}>
      <div className="flex items-center justify-between mb-2 gap-2">
        <span className="text-[13px] font-medium text-[var(--hw-neutral-800)]">{v.name}</span>
        <div className="flex items-center gap-1 shrink-0">
          <select
            value={uom}
            disabled={!canEditUom}
            onChange={(e) => onUpdateUom(e.target.value)}
            className={`h-7 px-2 rounded-lg border text-[11px] text-[var(--hw-neutral-900)] ${
              uomMarked ? "border-orange-500 ring-1 ring-orange-400 bg-white" : "border-[var(--hw-neutral-200)] bg-white"
            } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed`}
          >
            {UOM_OPTIONS.map((u) => (
              <option key={u} value={u}>{u}</option>
            ))}
          </select>
          {showEntryFlags && (
            <CorrectionFlagButton
              marked={reviewerUomMarked}
              onToggle={() => onToggleFlag?.("uom")}
              title={reviewerUomMarked ? "Unflag unit" : "Mark unit for correction"}
            />
          )}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 mb-2">
        <div className="min-w-0">
          <label className="block text-[10px] text-[var(--hw-neutral-500)] uppercase font-semibold mb-0.5">Farm Source</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min="0"
              step="any"
              value={f.farmSource}
              disabled={!canEditFarm}
              onKeyDown={(e) => {
                if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
              }}
              onChange={(e) => onUpdateFarm(e.target.value)}
              placeholder="0"
              className={`w-full px-2 py-1 text-right rounded-lg border text-[12px] ${
                farmMarked ? "border-orange-500 ring-1 ring-orange-400 bg-white" : "border-[var(--hw-neutral-200)] bg-white"
              } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed`}
            />
            {showEntryFlags && (
              <CorrectionFlagButton
                marked={reviewerFarmMarked}
                onToggle={() => onToggleFlag?.("farm_source_volume_kg")}
                title={reviewerFarmMarked ? "Unflag Farm Source volume" : "Mark Farm Source volume for correction"}
              />
            )}
          </div>
        </div>
        <div className="min-w-0 flex flex-col gap-1.5">
          <label className="block text-[10px] text-[var(--hw-neutral-500)] uppercase font-semibold mb-0.5">Other Sources</label>
          <div className="flex items-center gap-1">
            <input
              type="number"
              min="0"
              step="any"
              value={f.otherSource}
              disabled={!canEditOther}
              onKeyDown={(e) => {
                if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
              }}
              onChange={(e) => onUpdateOther(e.target.value)}
              placeholder="0"
              className={`w-full px-2 py-1 text-right rounded-lg border text-[12px] ${
                otherMarked ? "border-orange-500 ring-1 ring-orange-400 bg-white" : "border-[var(--hw-neutral-200)] bg-white"
              } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed`}
            />
            {showEntryFlags && (
              <CorrectionFlagButton
                marked={reviewerOtherMarked}
                onToggle={() => onToggleFlag?.("other_source_volume_kg")}
                title={reviewerOtherMarked ? "Unflag Other Sources volume" : "Mark Other Sources volume for correction"}
              />
            )}
          </div>
          <div className="flex items-center gap-1">
            <SearchableLocationSelect
              id={`mobile-loc-${v.id}`}
              value={f.otherSourceLocation || ""}
              options={locations}
              disabled={!locationEnabled}
              isOpen={isLocationOpen}
              onOpenChange={onLocationOpenChange}
              onChange={onUpdateOtherLocation}
              onRequestAddLocation={onRequestAddLocation}
              error={locationError}
              ariaLabel={`${v.name} Other Sources location`}
              className="flex-1 min-w-0"
              triggerClassName={`min-h-[38px] ${locMarked ? "border-orange-500 ring-1 ring-orange-400" : ""}`}
            />
            {showEntryFlags && otherVal > 0 && (
              <CorrectionFlagButton
                marked={reviewerLocMarked}
                onToggle={() => onToggleFlag?.("origin_province")}
                title={reviewerLocMarked ? "Unflag Other Sources location" : "Mark Other Sources location for correction"}
              />
            )}
          </div>
        </div>
      </div>
      {combined > 0 && (
        <div className="flex items-center justify-between pt-1 border-t border-[var(--hw-neutral-100)] text-[11px]">
          <span className="text-[var(--hw-neutral-600)] font-medium">Combined Total:</span>
          <span className="font-bold text-[var(--hw-neutral-900)]">{fmtKg(combined)} {uom}</span>
        </div>
      )}
    </div>
  );
}

// ─── DFTCArrivalInput Main Component ─────────────────────────────────────────
export default function DFTCArrivalInput() {
  let user = null;
  try {
    const auth = useAuth();
    user = auth?.user;
  } catch {
    // Graceful fallback for environments without AuthProvider
  }
  const canSave = user ? isPrivilegedDftcPosition(user) : true;
  const { data: catalogData } = useDftcCatalog();
  const { locations: arrivalLocations, createLocation: createArrivalLocation } = useDftcArrivalLocations();
  const [openLocationDropdownId, setOpenLocationDropdownId] = useState(null);
  const [addLocationModal, setAddLocationModal] = useState(null);
  const [locationErrors, setLocationErrors] = useState({});
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const navState = location.state;
  const initialDateParam = searchParams.get("date");

  // Selected daily date (no future dates allowed)
  const [selectedDate, setSelectedDate] = useState(
    () => initialDateParam || navState?.reportingDate || navState?.date || manilaTodayIso()
  );
  const [activeTabId, setActiveTabId] = useState(() => ARRIVAL_MARKET_TABS[0].id);

  // Draft review & field-level correction workflow state
  const [draftStatus, setDraftStatus] = useState("draft");
  const [workflowVersion, setWorkflowVersion] = useState(1);
  const [submittedForReviewBy, setSubmittedForReviewBy] = useState(null);
  const [returnedBy, setReturnedBy] = useState(null);
  const [correctionReason, setCorrectionReason] = useState(null);
  const [correctionItems, setCorrectionItems] = useState([]);
  const [needsCorrectionOnly, setNeedsCorrectionOnly] = useState(false);
  const [readyModalOpen, setReadyModalOpen] = useState(false);
  const [submittingReview, setSubmittingReview] = useState(false);
  const [markedCorrections, setMarkedCorrections] = useState(() => new Map());
  const [corrReasonCode, setCorrReasonCode] = useState("");
  const [corrCustomReason, setCorrCustomReason] = useState("");
  const [returningCorrection, setReturningCorrection] = useState(false);

  const isLockedForReview = !canSave && draftStatus === "for_review";
  const isInCorrectionMode = !canSave && draftStatus === "for_correction";

  const correctionFieldsByCommodityId = useMemo(() => {
    const map = new Map();
    for (const item of correctionItems) {
      if (!item?.commodity_id) continue;
      if (!map.has(item.commodity_id)) map.set(item.commodity_id, new Set());
      map.get(item.commodity_id).add(item.field_name);
    }
    return map;
  }, [correctionItems]);

  const applyWorkflowMetaFromDraft = useCallback((draft) => {
    setDraftStatus(draft?.status || "draft");
    setWorkflowVersion(draft?.workflow_version || 1);
    setSubmittedForReviewBy(draft?.submitted_for_review_by || null);
    setReturnedBy(draft?.returned_by || null);
    setCorrectionReason(draft?.correction_reason || null);
    setCorrectionItems(Array.isArray(draft?.correction_items) ? draft.correction_items : []);
  }, []);

  // Arrival data for the DFTC Arrival input
  const [tabFields, setTabFields] = useState(() => ({
    "dftc-arrival": {}
  }));

  const fields = useMemo(() => tabFields[activeTabId] || {}, [tabFields, activeTabId]);
  const setFields = useCallback((updater) => {
    setTabFields((prev) => {
      const cur = prev[activeTabId] || {};
      const next = typeof updater === "function" ? updater(cur) : updater;
      return {
        ...prev,
        [activeTabId]: next
      };
    });
  }, [activeTabId]);

  const getTabCount = useCallback((tabId) => {
    const tf = tabFields[tabId] || {};
    let count = 0;
    for (const k of Object.keys(tf)) {
      if (hasValue(tf[k])) count++;
    }
    return count;
  }, [tabFields]);

  const totalEnteredCount = useMemo(() => {
    return ARRIVAL_MARKET_TABS.reduce((sum, tab) => sum + getTabCount(tab.id), 0);
  }, [getTabCount]);

  const currentTabCount = useMemo(() => {
    return getTabCount(activeTabId);
  }, [activeTabId, getTabCount]);

  // Category collapsed state: starts collapsed initially
  const [collapsedComs, setCollapsedComs] = useState(() => new Set());
  const toggleCommodity = (id) =>
    setCollapsedComs((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const [collapsed, setCollapsed] = useState(() => new Set(PRICE_CATEGORIES.map((c) => c.id)));
  const [customVariants, setCustomVariants] = useState({});
  const [customCommodities, setCustomCommodities] = useState({});
  const arrivalDraftStateRef = useRef({});
  const [addingVariant, setAddingVariant] = useState(null);
  const [variantInput, setVariantInput] = useState("");
  const [addCommodityOpen, setAddCommodityOpen] = useState(false);
  const [hwInfoId, setHwInfoId] = useState(null);
  const [coverageOpen, setCoverageOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showMode, setShowMode] = useState("all");
  const [saveStatus, setSaveStatus] = useState("idle");
  const saveTimer = useRef(null);
  const oldTimer = useRef(null);
  const navTimer = useRef(null);

  const [hasDraft, setHasDraft] = useState(() => {
    try { return localStorage.getItem("dftc_arrival_draft") === "true"; } catch { return false; }
  });
  const [draftDismissed, setDraftDismissed] = useState(false);
  const arrivalDraftVersionRef = useRef(0);
  const arrivalDraftPollRef = useRef(null);

  // Review mode state
  const [reviewMode, setReviewMode] = useState(() => Boolean(canSave && searchParams.get("mode") === "review"));
  const [reviewFilter, setReviewFilter] = useState("all");
  const reviewScrollRef = useRef(null);

  // Slide the review table to the filtered source column so it is visible without manual scrolling
  useEffect(() => {
    if (!reviewMode) return;
    const el = reviewScrollRef.current;
    if (!el) return;
    if (reviewFilter === "all") {
      if (typeof el.scrollTo === "function") el.scrollTo({ left: 0, behavior: "smooth" });
      return;
    }
    const timer = setTimeout(() => {
      const targetTh = el.querySelector(`[data-col="${reviewFilter}"]`);
      if (!targetTh) return;
      const containerRect = el.getBoundingClientRect();
      const thRect = targetTh.getBoundingClientRect();
      const scrollOffset = thRect.left - containerRect.left + el.scrollLeft;
      if (typeof el.scrollTo === "function") el.scrollTo({ left: Math.max(0, scrollOffset - 120), behavior: "smooth" });
    }, 50);
    return () => clearTimeout(timer);
  }, [reviewFilter, reviewMode]);

  const [dataName, setDataName] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [saveProgress, setSaveProgress] = useState(0);
  const [saveProgressStage, setSaveProgressStage] = useState("Validating arrival records...");
  const [saveError, setSaveError] = useState("");
  const [saveNotice, setSaveNotice] = useState("");
  const catalogRef = useRef(null);
  const catalogItemsRef = useRef([]);
  const catalogRowsRef = useRef([]);
  const [catalogRowsVersion, setCatalogRowsVersion] = useState(0);

  // DFTC personnel is shared with Price Input through React Query.
  const { data: staffList = [] } = useDftcStaff();
  const reviewerStaffList = useMemo(() => {
    const privileged = staffList.filter(isReviewerStaff);
    return privileged.length > 0 ? privileged : staffList;
  }, [staffList]);
  const [serverDraftEncoder, setServerDraftEncoder] = useState(null);
  const [encodedBy, setEncodedBy] = useState("");
  const [encodedByRole, setEncodedByRole] = useState("");
  const [reviewedBy, setReviewedBy] = useState("");
  const [reviewedByRole, setReviewedByRole] = useState("");
  const [enteredTime, setEnteredTime] = useState(() => {
    return new Date().toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" });
  });
  const [confirmOpen, setConfirmOpen] = useState(false);

  arrivalDraftStateRef.current = {
    selectedDate, activeTabId, tabFields, customVariants, customCommodities,
  };

  // Calculate reporting label, subtitle, and effective date
  const effectivePeriodInfo = useMemo(() => {
    const label = formatDateLabel(selectedDate);
    return {
      label,
      subtitle: `Commodity Arrival Volumes as of ${label}`,
      iso: selectedDate,
      freq: "Daily"
    };
  }, [selectedDate]);

  // Update default data name whenever period changes
  useEffect(() => {
    setDataName(`DFTC Arrival Volume — ${effectivePeriodInfo.label}`);
  }, [effectivePeriodInfo.label]);

  function handleDateChange(newDate) {
    if (!newDate) return;
    const today = localToday();
    if (newDate > today) newDate = today;
    if (newDate === selectedDate) return;
    setSelectedDate(newDate);
    setServerDraftEncoder(null);
    setDataName(`DFTC Arrival Volume — ${formatDateLabel(newDate)}`);
  }

  const reportingDateError = getReportingDateError(selectedDate);
  const isCurrentUserReviewer = isPrivilegedDftcPosition(user);

  const currentStaff = useMemo(() => {
    if (!user || staffList.length === 0) return null;
    const match = staffList.find((staff) =>
      (staff.user_id && staff.user_id === user.id) ||
      (user.first_name && staff.name.toLowerCase().includes(user.first_name.toLowerCase()) &&
       user.last_name && staff.name.toLowerCase().includes(user.last_name.toLowerCase()))
    );
    if (match) return match;
    if (user.first_name || user.full_name || user.name) {
      return {
        user_id: user.id,
        name: [user.first_name, user.middle_name, user.last_name, user.suffix].filter(Boolean).join(" ").toUpperCase() || (user.full_name || user.name || "DFTC Staff").toUpperCase(),
        role: user.role?.role_name || user.position_title || "DFTC Personnel"
      };
    }
    return null;
  }, [staffList, user]);

  const detectedDraftEncoder = useMemo(() => {
    if (!serverDraftEncoder || staffList.length === 0) return null;
    return staffList.find((s) =>
      (serverDraftEncoder.userId && s.user_id === serverDraftEncoder.userId) ||
      (serverDraftEncoder.name && s.name.toUpperCase() === serverDraftEncoder.name.toUpperCase())
    ) || (serverDraftEncoder.name ? {
      user_id: serverDraftEncoder.userId,
      name: serverDraftEncoder.name,
      role: serverDraftEncoder.role || "Agri Service and Related Worker"
    } : null);
  }, [serverDraftEncoder, staffList]);

  // Restore or automatically populate the personnel for the active reporting period once the
  // shared staff query is available.
  useEffect(() => {
    if (staffList.length === 0) return;

    let stored = {};
    try {
      stored = JSON.parse(localStorage.getItem(`dftc_arrival_personnel_${effectivePeriodInfo.iso}`)) || {};
    } catch {}
    const restoredEncoded = staffList.find((staff) => staff.name === stored.encodedBy);
    const restoredReviewed = staffList.find((staff) => staff.name === stored.reviewedBy);

    let defaultEncoder = null;
    let defaultReviewer = null;

    if (isCurrentUserReviewer) {
      // Reviewer account (Acting Section Head / Division Chief):
      // Must reflect the draft's original encoder if draft exists.
      // If no draft exists, do not use reviewer and do NOT randomly select an encoder.
      defaultEncoder = detectedDraftEncoder || (restoredEncoded && !isReviewerStaff(restoredEncoded) ? restoredEncoded : null);
    } else {
      // Encoder account (Agri Service and Related Worker):
      // Reflects draft encoder if resuming, otherwise the current logged-in encoder.
      defaultEncoder = detectedDraftEncoder || currentStaff || staffList.find((s) => !isReviewerStaff(s)) || staffList[0];
    }

    if (isCurrentUserReviewer) {
      // Reviewed by MUST reflect current reviewer
      defaultReviewer = currentStaff || (restoredReviewed && isReviewerStaff(restoredReviewed) ? restoredReviewed : reviewerStaffList[0]);
    } else {
      defaultReviewer = (restoredReviewed && isReviewerStaff(restoredReviewed))
        ? restoredReviewed
        : (reviewerStaffList.find((s) => s.user_id !== defaultEncoder?.user_id) || reviewerStaffList[0] || staffList[0]);
    }

    if (defaultEncoder) {
      setEncodedBy(defaultEncoder.name);
      setEncodedByRole(defaultEncoder.role);
    } else if (isCurrentUserReviewer && !detectedDraftEncoder) {
      setEncodedBy("");
      setEncodedByRole("");
    }
    if (defaultReviewer) {
      setReviewedBy(defaultReviewer.name);
      setReviewedByRole(defaultReviewer.role);
    }
  }, [effectivePeriodInfo.iso, staffList, user, isCurrentUserReviewer, currentStaff, detectedDraftEncoder]);

  function handleEncodedByChange(name) {
    setEncodedBy(name);
    const found = staffList.find((s) => s.name === name);
    if (found) setEncodedByRole(found.role);
    try {
      const stored = JSON.parse(localStorage.getItem(`dftc_arrival_personnel_${effectivePeriodInfo.iso}`)) || {};
      localStorage.setItem(`dftc_arrival_personnel_${effectivePeriodInfo.iso}`, JSON.stringify({ ...stored, encodedBy: name }));
    } catch {}
  }

  function handleReviewedByChange(name) {
    setReviewedBy(name);
    const found = staffList.find((s) => s.name === name);
    if (found) setReviewedByRole(found.role);
    try {
      const stored = JSON.parse(localStorage.getItem(`dftc_arrival_personnel_${effectivePeriodInfo.iso}`)) || {};
      localStorage.setItem(`dftc_arrival_personnel_${effectivePeriodInfo.iso}`, JSON.stringify({ ...stored, reviewedBy: name }));
    } catch {}
  }

  // Apply the shared catalog query so Price Input and Arrival Input never
  // issue separate catalog requests while both pages are mounted.
  useEffect(() => {
    if (!catalogData) return;
    const items = Array.isArray(catalogData) ? catalogData : catalogData?.items ?? [];
    const map = new Map();
    for (const row of items) {
      const baseName = COMMODITY_NAME_OVERRIDES[row.name] ?? row.name;
      const baseKey = nameSlug(baseName);
      if (row.variety) {
        map.set(`${baseKey}-${nameSlug(row.variety)}`, row.id);
      } else {
        map.set(`${baseKey}::${REGULAR_CATALOG_SUFFIX}`, row.id);
        map.set(baseKey, row.id);
      }
    }
    catalogRef.current = map;
    catalogItemsRef.current = items;
    addCatalogRows(items);
  }, [catalogData]);

  // The shared catalog hook owns refresh and visibility handling.

  // Commodity catalogue live-sync: another inputter may register a commodity or
  // variety while this page stays open. Re-run the page's own catalogue helper
  // on a timer so those rows appear without a full reload.
  // ── Rows the grid gained from the DB catalogue ────────────────────────────
  /** Identity of a rendered row: its commodity and its variety, by name. */
  function variantIdentity(commodityName, variantName) {
    return `${nameSlug(commodityName)}|${nameSlug(variantName)}`;
  }

  /**
   * Turn a DB catalogue item into a row the grid can render.
   *
   * An item whose name is a commodity of the static mirror is a new VARIANT of
   * it. An item with a name the mirror does not have is a new COMMODITY and
   * needs a category of ours to sit in. Returns null when neither applies.
   */
  function buildCatalogRow(item) {
    const baseName = COMMODITY_NAME_OVERRIDES[item.name] ?? item.name;
    const baseSlug = nameSlug(baseName);

    for (const cat of PRICE_CATEGORIES) {
      for (const com of cat.commodities) {
        if (nameSlug(COMMODITY_NAME_OVERRIDES[com.name] ?? com.name) !== baseSlug) continue;
        return {
          commodityId: com.id,
          commodityName: com.name,
          categoryId: cat.id,
          variantId: item.variety ? `${com.id}-${nameSlug(item.variety)}` : `${com.id}-regular`,
          variantName: item.variety || "Regular",
          dbId: item.id
        };
      }
    }

    const cat = PRICE_CATEGORIES.find(
      (c) => c.name.toLowerCase() === (item.category ?? "").toLowerCase()
    );
    if (!cat) return null;
    return {
      commodityId: baseSlug,
      commodityName: baseName,
      categoryId: cat.id,
      variantId: item.variety ? `${baseSlug}-${nameSlug(item.variety)}` : `${baseSlug}-regular`,
      variantName: item.variety || "Regular",
      dbId: item.id
    };
  }

  /** The identities of every variant the grid renders right now. */
  function renderedIdentities() {
    const ids = new Set();
    for (const cat of PRICE_CATEGORIES) {
      for (const com of getAllCommodities(cat)) {
        for (const v of getVariants(com)) {
          ids.add(variantIdentity(com.name, v.name));
        }
      }
    }
    return ids;
  }

  /**
   * Add the grid rows for the catalogue items.
   *
   * A row is added only when the grid renders no variant with the same
   * identity (commodity name + variety name). Dedupe by identity, not by id:
   * the mirror's row and the catalogue's row for the same thing must not both
   * render, and the row this user added at runtime carries a different id but
   * the same variety.
   */
  function addCatalogRows(items) {
    const identities = renderedIdentities();
    const added = [];
    for (const item of items) {
      const row = buildCatalogRow(item);
      // The catalogue holds the commodity but the grid has no category of ours
      // for it: there is nowhere to put the row.
      if (!row) continue;
      const identity = variantIdentity(row.commodityName, row.variantName);
      if (identities.has(identity)) continue;
      identities.add(identity);
      added.push(row);
    }
    if (added.length === 0) return 0;
    catalogRowsRef.current = [...catalogRowsRef.current, ...added];
    setCatalogRowsVersion((v) => v + 1);
    return added.length;
  }

  const triggerAutosave = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    if (oldTimer.current) clearTimeout(oldTimer.current);
    // Any edit means the user is acting on the failure notice.
    setSaveError("");
    setSaveNotice("");
    setSaveStatus("saving");
    saveTimer.current = setTimeout(async () => {
      const payload = arrivalDraftStateRef.current;
      try {
        localStorage.setItem("dftc_arrival_draft", "true");
        localStorage.setItem("dftc_arrival_draft_data", JSON.stringify(payload));
        if (totalEnteredCount > 0) {
          apiPost("/dftc/draft/notify", {
            data_type: "arrival_volume",
            reporting_date: selectedDate,
            record_count: totalEnteredCount,
          }).catch((err) => {
            console.warn("Draft notification failed:", err);
          });
        }
      } catch { }
      let savedToServer = false;
      try {
        const saved = await parseResponse(await apiPut("/dftc/arrival-draft", {
          reporting_date: selectedDate,
          payload: {
            ...payload,
            encoded_by: encodedBy,
            encoded_by_role: encodedByRole,
            encoded_by_user_id: detectedDraftEncoder?.user_id || currentStaff?.user_id || user?.id,
          },
          expected_version: arrivalDraftVersionRef.current || null,
        }));
        arrivalDraftVersionRef.current = saved?.version || arrivalDraftVersionRef.current;
        applyWorkflowMetaFromDraft(saved);
        setHasDraft(true);
        savedToServer = true;
      } catch (err) {
        // The device-local copy is the offline fallback, but a failed server
        // write must not be reported as a successful save.
        arrivalDraftVersionRef.current = 0;
        setSaveStatus("idle");
        const detail = err?.detail || err?.data?.detail;
        if (detail?.code === "draft_locked_for_review") {
          setDraftStatus("for_review");
          setSaveError(detail.message || "This entry is submitted for review and locked against edits.");
        } else if (detail?.code === "field_locked_for_correction" || detail?.code === "draft_locked_for_correction") {
          setSaveError(detail.message || "Only fields marked for correction can be edited.");
        } else {
          setSaveError(err?.status === 409
            ? "Draft conflict: another inputter updated this draft. Your entries are kept locally and will resync."
            : "Draft autosave failed. A local copy was kept; check your connection and try again.");
        }
      }
      if (savedToServer) {
        setSaveStatus("savedNew");
        oldTimer.current = setTimeout(() => setSaveStatus("savedOld"), 30000);
      }
    }, 1500);
  }, [selectedDate, activeTabId, tabFields, customVariants, customCommodities, totalEnteredCount]);

  function restoreDraft() {
    try {
      const raw = localStorage.getItem("dftc_arrival_draft_data");
      if (raw) {
        const d = JSON.parse(raw);
        if (d.selectedDate) setSelectedDate(d.selectedDate);
        if (d.tabFields) setTabFields({ "dftc-arrival": d.tabFields["dftc-arrival"] || {} });
        else if (d.fields) setTabFields({ "dftc-arrival": d.fields });
        if (d.customVariants) setCustomVariants(d.customVariants);
        if (d.customCommodities) setCustomCommodities(migrateDraftCommodities(d.customCommodities));
      }
    } catch { }
    setDraftDismissed(true);
  }

  useEffect(() => {
    if (location.state?.restoreDraft) {
      restoreDraft();
    }
  }, [location.state]);

  // The server draft is shared by both inputters. Local storage is only the
  // offline fallback for dates with no server draft yet.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const draft = await parseResponse(
          await apiGet(`/dftc/arrival-draft?reporting_date=${selectedDate}`, { timeoutMs: 30000 })
        );
        if (cancelled) return;
        setSaveError("");
        const version = draft?.version || 0;
        // A finalized/recreated draft starts a new version line; a stale high
        // ref would block every later poll from applying the new inputter's work.
        arrivalDraftVersionRef.current = draft?.id && version >= arrivalDraftVersionRef.current
          ? version
          : 0;
        applyWorkflowMetaFromDraft(draft);
        if (draft?.id) {
          const encoderUid = draft.encoded_by_user_id || draft.updated_by_user_id || draft.payload?.encoded_by_user_id;
          const encoderName = draft.encoded_by || draft.payload?.encoded_by;
          const encoderRole = draft.encoded_by_role || draft.payload?.encoded_by_role;
          if (encoderUid || encoderName) {
            setServerDraftEncoder({ userId: encoderUid, name: encoderName, role: encoderRole });
            if (encoderName) {
              setEncodedBy(encoderName);
              if (encoderRole) setEncodedByRole(encoderRole);
            }
          }
          const payload = draft.payload || {};
          if (payload.tabFields) setTabFields({ "dftc-arrival": payload.tabFields["dftc-arrival"] || {} });
          else if (payload.fields) setTabFields({ "dftc-arrival": payload.fields });
          setCustomVariants(payload.customVariants || {});
          setCustomCommodities(migrateDraftCommodities(payload.customCommodities || {}));
          setHasDraft(true);
        }
        // Device-local data remains available through the explicit Resume
        // Draft action; it must not override shared server state on open.
      } catch {
        if (cancelled) return;
        setSaveError(DRAFT_LOAD_ERROR);
      }
    })();
    return () => { cancelled = true; };
  }, [selectedDate]);

  // Match Price Input's amend behavior: load records already saved for the
  // selected day so the arrival form can be edited instead of starting blank.
  // Shared drafts remain authoritative and are loaded by the effect above.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const params = new URLSearchParams({
          date: selectedDate,
          period: "daily",
          source_id: "dftc_volume",
          start_date: selectedDate,
          end_date: selectedDate,
        });
        const data = await parseResponse(
          await apiGet(`/dftc/reports/arrival-preview?${params.toString()}`, { timeoutMs: 30000 })
        );
        if (cancelled || !Array.isArray(data?.rows)) return;

        const byVariant = new Map();
        for (const cat of PRICE_CATEGORIES) {
          for (const com of getAllCommodities(cat)) {
            for (const v of getVariants(com)) {
              const commodityId = resolveCommodityId(com, v);
              if (commodityId) byVariant.set(commodityId, v.id);
            }
          }
        }

        const savedFields = {};
        for (const row of data.rows) {
          const variantId = byVariant.get(row.commodity_id);
          const farm = row.farm_source_volume_kg;
          const other = row.other_source_volume_kg;
          if (!variantId || (farm == null && other == null)) continue;
          savedFields[variantId] = {
            ...emptyArrivalField(row.unit || "kg"),
            farmSource: farm == null ? "" : String(farm),
            otherSource: other == null ? "" : String(other),
            otherSourceLocation: row.origin_province || "",
            commodityId: row.commodity_id,
          };
        }

        setTabFields((prev) => {
          const current = prev["dftc-arrival"] || {};
          const next = { ...current };
          for (const [variantId, field] of Object.entries(savedFields)) {
            // Do not overwrite typing already in progress or a shared draft
            // that arrived before this report request completed.
            if (!hasValue(current[variantId])) next[variantId] = field;
          }
          return { ...prev, "dftc-arrival": next };
        });
      } catch {
        // Existing-record prefill is an enhancement; blank entry still works.
      }
    })();
    return () => { cancelled = true; };
  }, [selectedDate, catalogData, catalogRowsVersion, customCommodities, customVariants]);

  // Reviewers need the latest draft on entry, not after one full poll delay.
  // The ref records the previous mode so mounting in entry mode stays quiet.
  const wasReviewMode = useRef(reviewMode);
  useEffect(() => {
    const enteringReview = reviewMode && !wasReviewMode.current;
    wasReviewMode.current = reviewMode;
    let cancelled = false;
    const refreshDraft = async () => {
      if (document.visibilityState !== "visible" || navigator.onLine === false) return;
      try {
        const draft = await parseResponse(
          await apiGet(`/dftc/arrival-draft?reporting_date=${selectedDate}`, { timeoutMs: 30000 })
        );
        // A response for a day the user has already left must not land.
        if (cancelled || arrivalDraftStateRef.current.selectedDate !== selectedDate) return;
        setSaveError("");
        const version = draft?.version || 0;
        applyWorkflowMetaFromDraft(draft);
        if (!draft?.id || version < arrivalDraftVersionRef.current) {
          arrivalDraftVersionRef.current = 0;
          return;
        }
        if (version === arrivalDraftVersionRef.current) return;
        arrivalDraftVersionRef.current = version;
        const encoderUid = draft.encoded_by_user_id || draft.updated_by_user_id || draft.payload?.encoded_by_user_id;
        const encoderName = draft.encoded_by || draft.payload?.encoded_by;
        const encoderRole = draft.encoded_by_role || draft.payload?.encoded_by_role;
        if (encoderUid || encoderName) {
          setServerDraftEncoder({ userId: encoderUid, name: encoderName, role: encoderRole });
          if (encoderName) {
            setEncodedBy(encoderName);
            if (encoderRole) setEncodedByRole(encoderRole);
          }
        }
        const payload = draft.payload || {};
        if (payload.tabFields) setTabFields({ "dftc-arrival": payload.tabFields["dftc-arrival"] || {} });
        else if (payload.fields) setTabFields({ "dftc-arrival": payload.fields });
        setCustomVariants(payload.customVariants || {});
        setCustomCommodities(migrateDraftCommodities(payload.customCommodities || {}));
        setHasDraft(true);
      } catch {
        if (cancelled) return;
        // Keep the cells on screen: a failed poll is not a discard.
        setSaveError(DRAFT_LOAD_ERROR);
      }
    };
    if (enteringReview) refreshDraft();
    const id = setInterval(() => { refreshDraft(); }, 3000);
    const refreshOnReturn = () => { refreshDraft(); };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("focus", refreshOnReturn);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("focus", refreshOnReturn);
    };
  }, [selectedDate, reviewMode]);

  async function discardDraft() {
    try {
      await apiDelete(`/dftc/arrival-draft?reporting_date=${selectedDate}`);
    } catch { /* local state is still cleared */ }
    setDraftDismissed(true);
    setHasDraft(false);
    try {
      localStorage.removeItem("dftc_arrival_draft");
      localStorage.removeItem("dftc_arrival_draft_data");
    } catch { }
    setTabFields({ "dftc-arrival": {} });
  }

  function getField(variantId) {
    return fields[variantId] || emptyArrivalField();
  }

  const resolveVariantCommodityId = useCallback((com, v) => {
    const f = fields[v.id];
    if (f?.commodityId) return f.commodityId;
    return resolveCommodityId(com.name, v.name) || null;
  }, [fields]);

  const getMarkedFieldsForVariant = useCallback((com, v) => {
    const cid = resolveVariantCommodityId(com, v);
    if (!cid) return null;
    return correctionFieldsByCommodityId.get(cid) || null;
  }, [resolveVariantCommodityId, correctionFieldsByCommodityId]);

  const flushArrivalDraftForWorkflow = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    const enrichedTabFields = { ...(arrivalDraftStateRef.current.tabFields?.["dftc-arrival"] || tabFields["dftc-arrival"] || {}) };
    for (const cat of PRICE_CATEGORIES) {
      for (const com of getAllCommodities(cat)) {
        for (const v of getVariants(com)) {
          const cur = enrichedTabFields[v.id];
          if (!cur || !hasValue(cur)) continue;
          let cid = cur.commodityId || resolveCommodityId(com.name, v.name);
          const isBaseOrRegular = !v.name || isRegularVariantName(v.name);
          if (!cid) {
            try {
              const reg = await parseResponse(await apiPost("/dftc/commodities", {
                name: com.name,
                category: cat.name,
                variety: isBaseOrRegular ? null : v.name,
                unit_of_measure: cur.uom || "kg",
                arrival_only: isBaseOrRegular,
              }));
              cid = reg?.id || null;
            } catch {
              // Fall back to catalog lookup
            }
          }
          if (cid) {
            enrichedTabFields[v.id] = { ...cur, commodityId: cid };
          }
        }
      }
    }
    const nextPayload = {
      ...arrivalDraftStateRef.current,
      tabFields: { "dftc-arrival": enrichedTabFields },
      encoded_by: encodedBy,
      encoded_by_role: encodedByRole,
      encoded_by_user_id: detectedDraftEncoder?.user_id || currentStaff?.user_id || user?.id,
    };
    const saved = await parseResponse(await apiPut("/dftc/arrival-draft", {
      reporting_date: selectedDate,
      payload: nextPayload,
      expected_version: arrivalDraftVersionRef.current || null,
    }));
    arrivalDraftVersionRef.current = saved?.version || arrivalDraftVersionRef.current;
    applyWorkflowMetaFromDraft(saved);
    setTabFields({ "dftc-arrival": enrichedTabFields });
    return saved;
  }, [selectedDate, tabFields, encodedBy, encodedByRole, detectedDraftEncoder, currentStaff, user, applyWorkflowMetaFromDraft]);

  const handleConfirmReadyForReview = async () => {
    const missingLocations = validateMissingOtherLocations();
    if (missingLocations.length > 0) {
      setReadyModalOpen(false);
      setSaveError(
        `Select an Other Sources location for: ${missingLocations.slice(0, 3).map((m) => m.label).join(", ")}${missingLocations.length > 3 ? ` (+${missingLocations.length - 3} more)` : ""}.`
      );
      return;
    }
    setSubmittingReview(true);
    setSaveError("");
    try {
      const savedDraft = await flushArrivalDraftForWorkflow();
      const updated = await dftcApi.submitArrivalDraftForReview({
        reporting_date: selectedDate,
        expected_workflow_version: savedDraft?.workflow_version || workflowVersion,
      });
      applyWorkflowMetaFromDraft(updated);
      setReadyModalOpen(false);
      queryClient.invalidateQueries({ queryKey: ["dftc", "shared-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["dftc", "active-drafts"] });
      navigate("/dftc/input", {
        state: {
          successMsg: `Arrival Volume for ${selectedDate} marked Ready for Review.`,
        },
      });
    } catch (err) {
      setReadyModalOpen(false);
      const detail = err?.detail || err?.data?.detail;
      setSaveError(typeof detail === "string" ? detail : detail?.message || err?.message || "Failed to mark entry Ready for Review.");
    } finally {
      setSubmittingReview(false);
    }
  };

  const toggleArrivalCorrectionMark = (commodityId, fieldName) => {
    if (!commodityId) return;
    const key = `${commodityId}::${fieldName}`;
    setMarkedCorrections((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, { commodity_id: commodityId, field_name: fieldName });
      return next;
    });
  };

  const handleReturnForCorrection = async () => {
    if (markedCorrections.size === 0 || returningCorrection) return;
    setReturningCorrection(true);
    setSaveError("");
    try {
      const presetObj = ARRIVAL_CORRECTION_PRESETS.find((p) => p.code === corrReasonCode);
      const finalReason =
        corrReasonCode === "other"
          ? corrCustomReason.trim() || null
          : presetObj?.label || null;
      const savedDraft = await flushArrivalDraftForWorkflow();
      const items = Array.from(markedCorrections.values()).map((it) => ({
        commodity_id: it.commodity_id,
        field_name: it.field_name,
        reason_code: corrReasonCode || null,
        reason_text: finalReason,
      }));
      const updated = await dftcApi.returnArrivalDraftForCorrection({
        reporting_date: selectedDate,
        expected_workflow_version: savedDraft?.workflow_version || workflowVersion,
        correction_reason: finalReason,
        items,
      });
      applyWorkflowMetaFromDraft(updated);
      setMarkedCorrections(new Map());
      setCorrReasonCode("");
      setCorrCustomReason("");
      queryClient.invalidateQueries({ queryKey: ["dftc", "shared-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["dftc", "active-drafts"] });
      navigate("/dftc/input", {
        state: {
          successMsg: `Arrival Volume for ${selectedDate} returned for correction (${items.length} ${items.length === 1 ? "field" : "fields"} marked).`,
        },
      });
    } catch (err) {
      const detail = err?.detail || err?.data?.detail;
      setSaveError(typeof detail === "string" ? detail : detail?.message || err?.message || "Failed to return entry for correction.");
    } finally {
      setReturningCorrection(false);
    }
  };

  function updateVolume(variantId, sourceKey, value) {
    let cleanVal = String(value).replace(/[^0-9.]/g, "");
    const parts = cleanVal.split(".");
    if (parts.length > 2) {
      cleanVal = parts[0] + "." + parts.slice(1).join("");
    }
    const parsedNum = parseFloat(cleanVal);
    const shouldClearOtherLocation =
      sourceKey === "otherSource" && (!cleanVal || isNaN(parsedNum) || parsedNum <= 0);

    setFields((prev) => {
      const cur = prev[variantId] || emptyArrivalField();
      return {
        ...prev,
        [variantId]: {
          ...cur,
          [sourceKey]: cleanVal,
          ...(shouldClearOtherLocation ? { otherSourceLocation: "" } : {}),
        }
      };
    });
    if (sourceKey === "otherSource") {
      setLocationErrors((prev) => {
        if (!prev[variantId]) return prev;
        const next = { ...prev };
        delete next[variantId];
        return next;
      });
    }
    triggerAutosave();
  }

  function updateOtherSourceLocation(variantId, otherSourceLocation) {
    setFields((prev) => {
      const cur = prev[variantId] || emptyArrivalField();
      return {
        ...prev,
        [variantId]: {
          ...cur,
          otherSourceLocation,
        }
      };
    });
    setLocationErrors((prev) => {
      if (!prev[variantId]) return prev;
      const next = { ...prev };
      delete next[variantId];
      return next;
    });
    triggerAutosave();
  }

  function validateMissingOtherLocations() {
    const missing = [];
    const nextErrors = {};
    for (const cat of PRICE_CATEGORIES) {
      for (const com of getAllCommodities(cat)) {
        for (const v of getVariants(com)) {
          const f = fields[v.id];
          if (!f) continue;
          const otherVal = parseFloat(f.otherSource) || 0;
          const loc = (f.otherSourceLocation || "").trim();
          if (otherVal > 0 && !loc) {
            missing.push({ variantId: v.id, label: `${com.name}${v.name ? ` (${v.name})` : ""}` });
            nextErrors[v.id] = "Select a source location.";
          }
        }
      }
    }
    setLocationErrors(nextErrors);
    return missing;
  }

  function updateUom(variantId, uom) {
    setFields((prev) => {
      const cur = prev[variantId] || emptyArrivalField();
      return {
        ...prev,
        [variantId]: {
          ...cur,
          uom
        }
      };
    });
    triggerAutosave();
  }

  function toggleCategory(catId) {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(catId)) {
        next.delete(catId);
      } else {
        next.add(catId);
        const cat = PRICE_CATEGORIES.find((c) => c.id === catId);
        if (cat) {
          setCollapsedComs((cPrev) => {
            const cNext = new Set(cPrev);
            getAllCommodities(cat).forEach((com) => cNext.add(com.id));
            return cNext;
          });
        }
      }
      return next;
    });
  }

  const allCollapsed = PRICE_CATEGORIES.every((c) => collapsed.has(c.id));

  function toggleCollapseAll() {
    if (allCollapsed) {
      setCollapsed(new Set());
      setCollapsedComs(new Set());
    } else {
      setCollapsed(new Set(PRICE_CATEGORIES.map((c) => c.id)));
      const comIds = new Set();
      PRICE_CATEGORIES.forEach((cat) => {
        getAllCommodities(cat).forEach((com) => comIds.add(com.id));
      });
      setCollapsedComs(comIds);
    }
  }

  /**
   * The commodities of one category: the static mirror, the rows this user
   * added at runtime, and a block for every catalogue commodity the grid does
   * not have yet.
   */
  function getAllCommodities(cat) {
    const rendered = [...cat.commodities, ...customCommodities[cat.id] ?? []];
    const present = new Set(rendered.map((c) => c.id));
    const presentNames = new Set(rendered.map((c) => nameSlug(COMMODITY_NAME_OVERRIDES[c.name] ?? c.name)));
    const fromCatalog = [];
    for (const row of catalogRowsRef.current) {
      if (row.categoryId !== cat.id) continue;
      // One block per commodity, even when the catalogue holds several
      // varieties of it.
      if (present.has(row.commodityId)) continue;
      // A commodity this user added at runtime carries a different id but the
      // same name: it must not gain a second header.
      if (presentNames.has(nameSlug(row.commodityName))) continue;
      present.add(row.commodityId);
      presentNames.add(nameSlug(row.commodityName));
      fromCatalog.push({ id: row.commodityId, name: row.commodityName, isHW: false, variants: [] });
    }
    return [...rendered, ...fromCatalog];
  }

  /**
   * The variants of one commodity: the static mirror, the rows this user added
   * at runtime, and the catalogue rows that belong to this commodity.
   */
  function getVariants(com) {
    const raw = [...(com.variants || []), ...(customVariants[com.id] ?? [])];
    const seen = new Set();
    const named = [];
    let regularRow = null;

    for (const v of raw) {
      const idKey = variantIdentity(com.name, isRegularVariantName(v.name) ? "Regular" : v.name);
      if (seen.has(idKey)) continue;
      seen.add(idKey);
      if (isRegularVariantName(v.name)) {
        if (!regularRow) regularRow = { ...v, name: "Regular" };
      } else {
        named.push(v);
      }
    }

    for (const row of catalogRowsRef.current) {
      if (row.commodityId !== com.id) continue;
      const vName = isRegularVariantName(row.variantName) ? "Regular" : row.variantName;
      const idKey = variantIdentity(row.commodityName, vName);
      if (seen.has(idKey)) continue;
      seen.add(idKey);
      if (isRegularVariantName(vName)) {
        if (!regularRow) regularRow = { id: row.variantId, name: "Regular" };
      } else {
        named.push({ id: row.variantId, name: vName });
      }
    }

    if (!regularRow) {
      regularRow = { id: `${com.id}-regular`, name: "Regular" };
    }
    return [regularRow, ...named];
  }

  function commitVariant(commodityId) {
    const trimmed = variantInput.trim();
    if (!trimmed || isRegularVariantName(trimmed)) {
      setAddingVariant(null);
      setVariantInput("");
      return;
    }
    const newId = `custom-var-${commodityId}-${Date.now()}`;
    setFields((prev) => ({
      ...prev,
      [newId]: emptyArrivalField()
    }));
    setCustomVariants((prev) => ({
      ...prev,
      [commodityId]: [...prev[commodityId] ?? [], { id: newId, name: trimmed }]
    }));
    const parentCategory = PRICE_CATEGORIES.find((category) =>
      category.commodities.some((commodity) => commodity.id === commodityId) ||
      (customCommodities[category.id] ?? []).some((commodity) => commodity.id === commodityId)
    );
    const parentCommodity = parentCategory && getAllCommodities(parentCategory).find((commodity) => commodity.id === commodityId);
    if (parentCommodity) {
      registerCommodity({
        name: COMMODITY_NAME_OVERRIDES[parentCommodity.name] ?? parentCommodity.name,
        category: parentCategory.name,
        variety: trimmed,
        unit_of_measure: "kg",
      }).catch(() => { });
    }
    setAddingVariant(null);
    setVariantInput("");
    triggerAutosave();
  }

  function handleAddCommodity(name, categoryId, variant, uom) {
    const cat = PRICE_CATEGORIES.find((c) => c.id === categoryId);
    const existingNames = [
      ...cat?.commodities ?? [],
      ...customCommodities[categoryId] ?? []
    ].map((c) => c.name.toLowerCase().trim());
    if (existingNames.includes(name.toLowerCase())) {
      return `"${name}" already exists in that category.`;
    }
    const newId = `custom-com-${categoryId}-${Date.now()}`;
    const variantId = `custom-v-${newId}`;
    const variantName = variant || "Regular";
    const newCom = {
      id: newId,
      name,
      isHW: false,
      variants: [{ id: variantId, name: variantName }]
    };
    setFields((prev) => ({
      ...prev,
      [variantId]: emptyArrivalField(uom)
    }));
    setCustomCommodities((prev) => ({
      ...prev,
      [categoryId]: [...prev[categoryId] ?? [], newCom]
    }));
    registerCommodity({
      name,
      category: cat?.name,
      variety: isRegularVariantName(variantName) ? null : variantName,
      unit_of_measure: uom,
      arrival_only: isRegularVariantName(variantName),
    }).catch(() => { });
    return null;
  }

  function matchesCommodity(com, variants) {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return com.name.toLowerCase().includes(q) || variants.some((v) => v.name.toLowerCase().includes(q));
  }

  function matchesVariant(com, v) {
    if (!searchQuery) return true;
    const q = searchQuery.toLowerCase();
    return com.name.toLowerCase().includes(q) || (v?.name || "").toLowerCase().includes(q);
  }

  function resolveCommodityId(com, v) {
    const map = catalogRef.current;
    const baseName = COMMODITY_NAME_OVERRIDES[com?.name] ?? com?.name ?? "";
    const baseKey = nameSlug(baseName);
    const variantName = v?.name;
    const isBaseOrRegular = isRegularVariantName(variantName);
    const variantKey = !isBaseOrRegular
      ? `${baseKey}-${nameSlug(variantName)}`
      : `${baseKey}::${REGULAR_CATALOG_SUFFIX}`;
    if (map) {
      const found = map.get(variantKey);
      if (found) return found;
    }
    return null;
  }

  async function registerCommodity(body) {
    try {
      const registered = await parseResponse(await apiPost("/dftc/commodities", body));
      if (registered?.id) {
        const baseName = COMMODITY_NAME_OVERRIDES[registered.name] ?? registered.name;
        const baseKey = nameSlug(baseName);
        const map = catalogRef.current || new Map();
        if (registered.variety) {
          map.set(`${baseKey}-${nameSlug(registered.variety)}`, registered.id);
        } else {
          map.set(`${baseKey}::${REGULAR_CATALOG_SUFFIX}`, registered.id);
          map.set(baseKey, registered.id);
        }
        catalogRef.current = map;
        catalogItemsRef.current = [
          ...catalogItemsRef.current.filter((item) => item.id !== registered.id),
          registered,
        ];
      }
      return registered;
    } catch (error) {
      console.error("Failed to register DFTC commodity:", error);
      setSaveError("Could not sync this commodity/variety. Please retry after the connection recovers.");
      return null;
    }
  }

  // ── Metrics & Totals Calculation ──
  const enteredRows = useMemo(() => {
    const list = [];
    ARRIVAL_MARKET_TABS.forEach((tab) => {
      const tFields = tabFields[tab.id] || {};
      PRICE_CATEGORIES.forEach((cat) => {
        getAllCommodities(cat).forEach((com) => {
          getVariants(com).forEach((v, vi) => {
            const f = tFields[v.id];
            if (hasValue(f)) {
              const farmVal = parseFloat(f.farmSource) || 0;
              const otherVal = parseFloat(f.otherSource) || 0;
              const combined = farmVal + otherVal;
              list.push({
                tabId: tab.id,
                tabLabel: tab.label,
                sourceId: tab.sourceId,
                cat,
                com,
                v,
                vi,
                uom: f.uom || "kg",
                farmVal,
                otherVal,
                combined
              });
            }
          });
        });
      });
    });
    return list;
  }, [tabFields, customCommodities, customVariants, catalogRowsVersion]);

  const totalFarmVolume = useMemo(() => {
    return enteredRows.reduce((acc, r) => acc + r.farmVal, 0);
  }, [enteredRows]);

  const totalOtherVolume = useMemo(() => {
    return enteredRows.reduce((acc, r) => acc + r.otherVal, 0);
  }, [enteredRows]);

  const totalCombinedVolume = totalFarmVolume + totalOtherVolume;

  const farmPercentage = totalCombinedVolume > 0 ? ((totalFarmVolume / totalCombinedVolume) * 100).toFixed(1) : "0.0";
  const otherPercentage = totalCombinedVolume > 0 ? ((totalOtherVolume / totalCombinedVolume) * 100).toFixed(1) : "0.0";

  const farmEnteredCount = useMemo(() => {
    return enteredRows.filter((r) => r.farmVal > 0).length;
  }, [enteredRows]);

  const otherEnteredCount = useMemo(() => {
    return enteredRows.filter((r) => r.otherVal > 0).length;
  }, [enteredRows]);

  const totalSourceValueCount = farmEnteredCount + otherEnteredCount;


  // Complete monitoring sheet for Review mode
  const catalogueReviewRows = useMemo(() => {
    const list = [];
    PRICE_CATEGORIES.forEach((cat) => {
      getAllCommodities(cat).forEach((com) => {
        getVariants(com).forEach((v, vi) => {
          const f = getField(v.id);
          const farmVal = parseFloat(f.farmSource) || 0;
          const otherVal = parseFloat(f.otherSource) || 0;
          list.push({
            cat,
            com,
            v,
            vi,
            uom: f.uom || "kg",
            farmVal,
            otherVal,
            otherSourceLocation: (f.otherSourceLocation || "").trim(),
            combined: farmVal + otherVal
          });
        });
      });
    });
    return list;
  }, [fields, customCommodities, customVariants, catalogRowsVersion]);

  // Consolidated review rows grouped by category
  const consolidatedReviewGroups = useMemo(() => {
    const groups = [];
    PRICE_CATEGORIES.forEach((cat) => {
      const rows = catalogueReviewRows.filter((r) => r.cat.id === cat.id);
      if (rows.length > 0) {
        groups.push({ cat, rows });
      }
    });
    return groups;
  }, [catalogueReviewRows]);

  // Filtered review groups based on summary card clicks
  const filteredReviewGroups = useMemo(() => {
    if (reviewFilter === "all") return consolidatedReviewGroups;
    return consolidatedReviewGroups
      .map(({ cat, rows }) => {
        const matching = rows.filter((r) => {
          if (reviewFilter === "farm") return r.farmVal > 0;
          if (reviewFilter === "other") return r.otherVal > 0;
          return true;
        });
        return { cat, rows: matching };
      })
      .filter((g) => g.rows.length > 0);
  }, [consolidatedReviewGroups, reviewFilter]);

  // ── Finalize & Save ──
  async function handleSave() {
    if (reportingDateError) return;
    setIsSaving(true);
    setSaveError("");
    setSaveNotice("");
    setSaveProgress(20);
    setSaveProgressStage("Validating arrival records...");
    let totalSaved = 0;
    let approvalRequested = false;

    const tabsWithRecords = ARRIVAL_MARKET_TABS.filter((tab) => getTabCount(tab.id) > 0);
    if (tabsWithRecords.length === 0) {
      setSaveError("No arrival volume records entered to save.");
      setIsSaving(false);
      return;
    }

    const missingLocations = validateMissingOtherLocations();
    if (missingLocations.length > 0) {
      setSaveError(
        `Select an Other Sources location for: ${missingLocations.slice(0, 3).map((m) => m.label).join(", ")}${missingLocations.length > 3 ? ` (+${missingLocations.length - 3} more)` : ""}.`
      );
      setIsSaving(false);
      return;
    }

    try {
      for (let tIdx = 0; tIdx < tabsWithRecords.length; tIdx++) {
        const tab = tabsWithRecords[tIdx];
        const tFields = tabFields[tab.id] || {};
        const records = [];

        for (const cat of PRICE_CATEGORIES) {
          for (const com of getAllCommodities(cat)) {
            for (const v of getVariants(com)) {
              const f = tFields[v.id];
              if (!hasValue(f)) continue;

              const baseName = COMMODITY_NAME_OVERRIDES?.[com.name] ?? com.name;
              const baseKey = nameSlug(baseName);
              const variantName = v.name;
              const isBaseOrRegular = isRegularVariantName(variantName);
              const variantKey = !isBaseOrRegular
                ? `${baseKey}-${nameSlug(variantName)}`
                : `${baseKey}::${REGULAR_CATALOG_SUFFIX}`;
              const variantKnown = !!(catalogRef.current && catalogRef.current.has(variantKey));

              let commodity_id = resolveCommodityId(com, v);

              if (!variantKnown) {
                const registered = await registerCommodity({
                  name: baseName,
                  category: cat.name,
                  variety: !isBaseOrRegular ? v.name : null,
                  unit_of_measure: f.uom || "kg",
                  arrival_only: isBaseOrRegular,
                });
                if (registered?.id) {
                  commodity_id = registered.id;
                  try {
                    if (catalogRef.current) {
                      catalogRef.current.set(variantKey, registered.id);
                      if (isBaseOrRegular) {
                        catalogRef.current.set(baseKey, registered.id);
                      }
                    }
                  } catch { /* ignore */ }
                }
              }

              if (!commodity_id) {
                commodity_id = isBaseOrRegular
                  ? catalogRef.current?.get(`${baseKey}::${REGULAR_CATALOG_SUFFIX}`) ?? com.id
                  : com.id;
              }

              const farmVal = parseFloat(f.farmSource);
              const otherVal = parseFloat(f.otherSource);
              const combinedVal = (isNaN(farmVal) ? 0 : farmVal) + (isNaN(otherVal) ? 0 : otherVal);

              if (commodity_id) {
                records.push({
                  commodity_id,
                  variety: !isBaseOrRegular ? v.name : null,
                  uom: f.uom || "kg",
                  farm_source_volume_kg: !isNaN(farmVal) && farmVal > 0 ? farmVal : null,
                  other_source_volume_kg: !isNaN(otherVal) && otherVal > 0 ? otherVal : null,
                  origin_province: !isNaN(otherVal) && otherVal > 0 ? (f.otherSourceLocation || "").trim() || null : null,
                  reported_combined_volume_kg: combinedVal > 0 ? Number(combinedVal.toFixed(2)) : null,
                  observation_status: "Reported value"
                });
              }
            }
          }
        }

        if (records.length === 0) continue;

        setSaveProgress(40 + Math.floor((tIdx / tabsWithRecords.length) * 40));
        setSaveProgressStage(`Saving ${tab.label} records...`);

        const payload = {
          data_type: "arrival_volume",
          source_id: tab.sourceId,
          reporting_date: selectedDate,
          period_type: "daily",
          period_start: selectedDate,
          encoded_by: encodedBy,
          reviewed_by: reviewedBy,
          expected_workflow_version: workflowVersion,
          records
        };

        const result = await parseResponse(await apiPost("/dftc/submissions/manual", payload));
        if (result?.approval_request) {
          approvalRequested = true;
          break;
        }
        totalSaved += records.length;
      }

      if (approvalRequested) {
        setIsSaving(false);
        setSaveProgress(100);
        setSaveProgressStage("Edit request submitted for approval.");
        setSaveNotice(
          "This date already has saved arrival data. Your changes were sent for approval and will be applied after a DFTC reviewer approves them. Your draft remains available until then."
        );
        return;
      }

      setSaveProgress(95);
      setSaveProgressStage("Finalizing submission...");

      try {
        localStorage.removeItem("dftc_arrival_draft");
        localStorage.removeItem("dftc_arrival_draft_data");
      } catch { }

      setHasDraft(false);
      setSaveProgress(100);
      setSaveProgressStage("Arrival volume data saved successfully!");

      queryClient.invalidateQueries({ queryKey: ["dftc", "submissions"] });
      queryClient.invalidateQueries({ queryKey: ["dftc", "shared-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["dftc", "active-drafts"] });
      queryClient.invalidateQueries({ queryKey: ["dftc-arrival-report-preview"] });
      queryClient.invalidateQueries({ queryKey: ["dftc", "home"] });
      queryClient.invalidateQueries({ queryKey: ["dftc-trends-arrivals"] });
      queryClient.invalidateQueries({ queryKey: ["dftc-trends"] });

      navTimer.current = setTimeout(() => {
        setIsSaving(false);
        navigate("/dftc/input", {
          state: {
            successMsg: `Arrival volume saved successfully (${totalSaved} commodity records across ${tabsWithRecords.map((t) => t.label).join(" and ")}).`,
            justSavedType: "arrival",
            justSavedDate: selectedDate,
          }
        });
      }, 900);
    } catch (err) {
      console.error("Failed to save arrival volume submission:", err);
      setSaveError(
        err?.message
          ? `Could not save this arrival volume submission: ${err.message}`
          : "Could not save this arrival volume submission. Your entries are safe — check connection and try again."
      );
      setIsSaving(false);
    }
  }

  // Timers scheduled above outlive unmount and fire setState/navigate on a dead
  // tree, which leaks navigation into whatever screen the user moved to.
  useEffect(() => () => {
    clearTimeout(navTimer.current);
    clearTimeout(saveTimer.current);
    clearTimeout(oldTimer.current);
  }, []);

  // ── Autosave Status Indicator ──
  function SaveStatusIndicator() {
    if (saveStatus === "saving") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--hw-neutral-500)]">
          <Cloud className="w-3.5 h-3.5 animate-pulse text-[var(--hw-green-700)]" />
          <span>Saving...</span>
        </span>
      );
    }
    if (saveStatus === "savedNew") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--hw-green-800)] font-medium">
          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--hw-green-700)]" />
          <span>Draft autosaved</span>
        </span>
      );
    }
    if (saveStatus === "savedOld") {
      return (
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--hw-neutral-400)]">
          <CloudOff className="w-3.5 h-3.5" />
          <span>Saved</span>
        </span>
      );
    }
    return null;
  }

  const saveErrorAlert = saveError ? (
    <div
      role="alert"
      className="mb-2 flex items-start gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[12px] text-red-700"
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
      {saveError}
    </div>
  ) : null;
  const saveNoticeAlert = saveNotice ? (
    <div
      role="status"
      className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[12px] text-amber-800"
    >
      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-px" />
      {saveNotice}
    </div>
  ) : null;

  // ── RENDER REVIEW MODE ─────────────────────────────────────────────────────
  if (reviewMode) {
    return (
      <div className="px-3 xs:px-4 sm:px-6 md:px-8 lg:px-10 py-4 sm:py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto" style={{ overflowX: "hidden" }}>
        {/* Top bar with back button */}
        <div className="flex items-center gap-3 mb-1">
          <button
            type="button"
            onClick={() => setReviewMode(false)}
            className="p-1.5 -ml-1.5 rounded-xl hover:bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-700)] hover:text-[var(--hw-neutral-900)] transition-colors cursor-pointer"
            title="Back to entry"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div>
            <h1 className="text-xl font-bold text-[var(--hw-neutral-900)]">Add Arrival Volume — Review</h1>
          </div>
        </div>

        <p className="text-[13px] text-[var(--hw-neutral-700)] mb-4 pl-8">
          Davao Food Terminal Complex · Volume of Commodities Dropped · {effectivePeriodInfo.subtitle}
        </p>

        {/* Info Banner */}
        <DFTCNotificationBanner variant="info" className="mb-4">
          Review entered arrival volume records for <strong className="text-[var(--hw-neutral-900)]">{effectivePeriodInfo.label}</strong> before saving.
        </DFTCNotificationBanner>

        {reportingDateError && (
          <DFTCNotificationBanner variant="danger" className="mb-4" role="alert">
            {reportingDateError}
          </DFTCNotificationBanner>
        )}

        {/* Market Source Tab Switcher in Review Mode */}
        <div className="flex items-center gap-2 mb-4">
          {ARRIVAL_MARKET_TABS.map((tab) => {
            const count = getTabCount(tab.id);
            const isActive = activeTabId === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTabId(tab.id)}
                className={`px-4 py-2 rounded-xl text-[13px] font-semibold transition-colors cursor-pointer flex items-center gap-2 border ${
                  isActive
                    ? "bg-[var(--hw-green-700)] text-white border-[var(--hw-green-700)] shadow-xs"
                    : "bg-white text-[var(--hw-neutral-700)] border-[var(--hw-neutral-200)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                <span>{tab.label}</span>
                <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                  isActive ? "bg-white/20 text-white" : "bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-600)]"
                }`}>
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        {/* Summary Badges Card — Clickable to filter details (Matching Add Price Data Review) */}
        <div className="bg-white rounded-xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-3 sm:p-4 mb-4 sm:mb-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--hw-neutral-100)] pb-3 mb-3">
            <button
              type="button"
              onClick={() => setReviewFilter("all")}
              className={`text-[14px] font-semibold transition-colors cursor-pointer text-left ${
                reviewFilter === "all" ? "text-[var(--hw-green-800)]" : "text-[var(--hw-neutral-900)] hover:text-[var(--hw-green-700)]"
              }`}
            >
              Total Source Values Entered: <strong className="text-[var(--hw-green-700)]">{totalSourceValueCount}</strong>
              {reviewFilter !== "all" && (
                <span className="ml-2 text-[12px] font-normal text-[var(--hw-green-700)] underline">
                  (Show All)
                </span>
              )}
            </button>
            <span className="text-[12px] text-[var(--hw-neutral-600)] flex items-center gap-1.5">
              <span>Date entered:</span>
              <strong className="text-[var(--hw-neutral-900)]">{effectivePeriodInfo.label}, {enteredTime}</strong>
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 sm:gap-2.5 text-[12px]">
            {[
              { id: "all", label: "Combined Overall Volume", count: totalSourceValueCount },
              { id: "farm", label: "Farm Source", count: farmEnteredCount },
              { id: "other", label: "Other Sources", count: otherEnteredCount }
            ].map((card) => {
              const isSelected = reviewFilter === card.id;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => setReviewFilter((prev) => (prev === card.id ? "all" : card.id))}
                  className={`text-left rounded-lg sm:rounded-xl px-2.5 py-1.5 sm:p-3 border transition-all cursor-pointer flex flex-col items-start sm:flex-row sm:items-center sm:justify-between gap-0.5 sm:gap-2 ${
                    card.id === "all" ? "col-span-2 sm:col-span-1" : ""
                  } ${
                    isSelected
                      ? "bg-white border-[var(--hw-neutral-400)] shadow-md ring-1 ring-black/5"
                      : "bg-[var(--hw-neutral-50)] border-[var(--hw-neutral-200)] hover:bg-white hover:shadow-xs"
                  }`}
                  title={isSelected ? "Active filter (click to reset)" : `Filter by ${card.label}`}
                >
                  <span className={`block text-[11px] sm:text-[12px] leading-snug ${isSelected ? "text-[var(--hw-neutral-900)] font-bold" : "text-[var(--hw-neutral-700)] font-medium"}`}>
                    {card.label}
                  </span>
                  <span className="text-[13px] font-bold text-[var(--hw-neutral-900)] whitespace-nowrap text-right shrink-0">
                    {card.count} entered
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Official DFTC Table Container */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-2.5 sm:p-6 mb-6">
          <div className="text-center mb-4">
            <h2 className="text-[14px] sm:text-[15px] font-bold text-black uppercase tracking-wide">
              Davao Food Terminal Complex
            </h2>
            <p className="text-[12px] sm:text-[13px] font-bold text-black mt-0.5 uppercase tracking-wide">
              VOLUME (KG) OF COMMODITIES DROPPED AT DFTC
            </p>
            <p className="text-[12px] font-medium text-[var(--hw-neutral-700)]">
              {effectivePeriodInfo.subtitle}
            </p>
          </div>

          <div className="overflow-x-auto" ref={reviewScrollRef}>
            <table className="w-full text-[12px] border-collapse bg-white" style={{ minWidth: 720 }}>
              <thead>
                <tr>
                  <th rowSpan={2} style={{ background: EXCEL_HEADER_BG, border: EXCEL_BORDER, padding: "6px 8px", width: 44, textAlign: "center", fontWeight: "bold" }}>No.</th>
                  <th rowSpan={2} style={{ background: EXCEL_HEADER_BG, border: EXCEL_BORDER, padding: "6px 8px", minWidth: 160, textAlign: "left", fontWeight: "bold" }}>Commodity</th>
                  <th rowSpan={2} style={{ background: EXCEL_HEADER_BG, border: EXCEL_BORDER, padding: "6px 8px", width: 64, textAlign: "center", fontWeight: "bold" }}>Unit</th>
                  <th
                    colSpan={2}
                    data-col="farm"
                    style={{
                      background: EXCEL_FARM_BG,
                      border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER,
                      padding: "6px 8px",
                      textAlign: "center",
                      fontWeight: "bold",
                      color: "#000",
                      opacity: reviewFilter === "other" ? 0.45 : 1
                    }}
                  >
                    FARM SOURCE {reviewFilter === "farm" && "✓"}
                  </th>
                  <th
                    colSpan={2}
                    data-col="other"
                    style={{
                      background: EXCEL_OTHER_BG,
                      border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER,
                      padding: "6px 8px",
                      textAlign: "center",
                      fontWeight: "bold",
                      color: "#000",
                      opacity: reviewFilter === "farm" ? 0.45 : 1
                    }}
                  >
                    OTHER SOURCES {reviewFilter === "other" && "✓"}
                  </th>
                  <th rowSpan={2} style={{ background: EXCEL_TOTAL_BG, border: EXCEL_BORDER, padding: "6px 8px", textAlign: "right", fontWeight: "bold", width: 130, color: "#000" }}>OVERALL TOTAL</th>
                </tr>
                <tr>
                  <th style={{ background: EXCEL_FARM_BG, border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "5px 8px", textAlign: "right", fontSize: 11, fontWeight: "600", width: 110, color: "#000", opacity: reviewFilter === "other" ? 0.45 : 1 }}>Volume</th>
                  <th style={{ background: EXCEL_FARM_BG, border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "5px 8px", textAlign: "right", fontSize: 11, fontWeight: "600", width: 75, color: "#000", opacity: reviewFilter === "other" ? 0.45 : 1 }}>Percentage (%)</th>
                  <th style={{ background: EXCEL_OTHER_BG, border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "5px 8px", textAlign: "right", fontSize: 11, fontWeight: "600", width: 110, color: "#000", opacity: reviewFilter === "farm" ? 0.45 : 1 }}>Volume</th>
                  <th style={{ background: EXCEL_OTHER_BG, border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "5px 8px", textAlign: "right", fontSize: 11, fontWeight: "600", width: 75, color: "#000", opacity: reviewFilter === "farm" ? 0.45 : 1 }}>Percentage (%)</th>
                </tr>
              </thead>
              <tbody>
                {filteredReviewGroups.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[var(--hw-neutral-500)]" style={{ border: EXCEL_BORDER }}>
                      {consolidatedReviewGroups.length === 0
                        ? "No arrival volume records entered yet. Go back and enter volumes."
                        : "No volume records entered for this specific source channel filter. Click \"Show All\" to view all entered volumes."}
                    </td>
                  </tr>
                ) : (
                  filteredReviewGroups.map(({ cat, rows }) => {
                    let itemNum = 1;
                    return (
                      <React.Fragment key={cat.id}>
                        <tr>
                          <td
                            colSpan={3}
                            style={{ background: "#f9fafb", border: EXCEL_BORDER, padding: "5px 8px", fontWeight: "bold", fontStyle: "italic", textDecoration: "underline" }}
                          >
                            {cat.name.toUpperCase()}
                          </td>
                          <td style={{ background: "#ffffff", border: EXCEL_BORDER }} />
                          <td style={{ background: "#ffffff", border: EXCEL_BORDER }} />
                          <td style={{ background: "#ffffff", border: EXCEL_BORDER }} />
                          <td style={{ background: "#ffffff", border: EXCEL_BORDER }} />
                          <td style={{ background: "#ffffff", border: EXCEL_BORDER }} />
                        </tr>
                        {rows.map((r, ri) => {
                          const farmPct = r.combined > 0 ? ((r.farmVal / r.combined) * 100).toFixed(1) : "0.0";
                          const otherPct = r.combined > 0 ? ((r.otherVal / r.combined) * 100).toFixed(1) : "0.0";
                          const isFarmActive = reviewFilter === "all" || reviewFilter === "farm";
                          const isOtherActive = reviewFilter === "all" || reviewFilter === "other";

                          const displayFarmVal = isFarmActive && r.farmVal > 0 ? fmtKg(r.farmVal) : "";
                          const displayFarmPct = isFarmActive && r.farmVal > 0 ? (reviewFilter === "farm" ? "100.0%" : `${farmPct}%`) : "";
                          const displayOtherVal = isOtherActive && r.otherVal > 0 ? fmtKg(r.otherVal) : "";
                          const displayOtherPct = isOtherActive && r.otherVal > 0 ? (reviewFilter === "other" ? "100.0%" : `${otherPct}%`) : "";

                          let displayTotal = "";
                          if (reviewFilter === "farm") {
                            displayTotal = r.farmVal > 0 ? fmtKg(r.farmVal) : "";
                          } else if (reviewFilter === "other") {
                            displayTotal = r.otherVal > 0 ? fmtKg(r.otherVal) : "";
                          } else {
                            displayTotal = r.combined > 0 ? fmtKg(r.combined) : "";
                          }

                          const rowCid = resolveVariantCommodityId(r.com, r.v);
                          const isFarmMarked = Boolean(rowCid && markedCorrections.has(`${rowCid}::farm_source_volume_kg`));
                          const isOtherMarked = Boolean(rowCid && markedCorrections.has(`${rowCid}::other_source_volume_kg`));
                          const isLocMarked = Boolean(rowCid && markedCorrections.has(`${rowCid}::origin_province`));
                          const isUomMarked = Boolean(rowCid && markedCorrections.has(`${rowCid}::uom`));

                          return (
                            <tr key={`${cat.id}-${r.com.id}-${r.v.id}-${ri}`}>
                              <td style={{ background: "#ffffff", border: EXCEL_BORDER, padding: "4px 8px", textAlign: "center" }}>
                                {r.vi === 0 ? itemNum++ : ""}
                              </td>
                              <td style={{ background: "#ffffff", border: EXCEL_BORDER, padding: "4px 8px" }}>
                                {r.vi === 0 ? (
                                  <span><strong>{r.com.name}</strong> {r.v.name && r.v.name !== "Base" && r.v.name !== "Regular" ? `(${r.v.name})` : ""}</span>
                                ) : (
                                  <span style={{ paddingLeft: 16 }}>{r.v.name && r.v.name !== "Base" && r.v.name !== "Regular" ? `(${r.v.name})` : (r.v.name || "")}</span>
                                )}
                              </td>
                              <td style={{ background: isUomMarked ? "#fff7ed" : "#ffffff", border: isUomMarked ? "2px solid #ea580c" : EXCEL_BORDER, padding: "4px 8px", textAlign: "center" }}>
                                <div className="inline-flex items-center justify-center gap-1">
                                  <span>{r.uom}</span>
                                  {canSave && rowCid && (
                                    <CorrectionFlagButton
                                      marked={isUomMarked}
                                      onToggle={() => toggleArrivalCorrectionMark(rowCid, "uom")}
                                      title={isUomMarked ? "Unflag unit" : "Mark unit for correction"}
                                    />
                                  )}
                                </div>
                              </td>
                              <td style={{ background: isFarmMarked ? "#fff7ed" : "#ffffff", border: isFarmMarked ? "2px solid #ea580c" : reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "4px 8px", textAlign: "right", fontWeight: r.farmVal > 0 ? "bold" : "normal", opacity: isFarmActive ? 1 : 0.35 }}>
                                <div className="flex items-center justify-end gap-1">
                                  <span>{displayFarmVal}</span>
                                  {canSave && rowCid && isFarmActive && (
                                    <CorrectionFlagButton
                                      marked={isFarmMarked}
                                      onToggle={() => toggleArrivalCorrectionMark(rowCid, "farm_source_volume_kg")}
                                      title={isFarmMarked ? "Unflag Farm Source volume" : "Mark Farm Source volume for correction"}
                                    />
                                  )}
                                </div>
                              </td>
                              <td style={{ background: "#ffffff", border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "4px 8px", textAlign: "right", fontSize: 11, color: "#333", opacity: isFarmActive ? 1 : 0.35 }}>
                                {displayFarmPct}
                              </td>
                              <td style={{ background: isOtherMarked || isLocMarked ? "#fff7ed" : "#ffffff", border: isOtherMarked || isLocMarked ? "2px solid #ea580c" : reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "4px 8px", textAlign: "right", fontWeight: r.otherVal > 0 ? "bold" : "normal", opacity: isOtherActive ? 1 : 0.35 }}>
                                <div className="flex items-center justify-end gap-1">
                                  <span>{displayOtherVal}</span>
                                  {canSave && rowCid && isOtherActive && (
                                    <CorrectionFlagButton
                                      marked={isOtherMarked}
                                      onToggle={() => toggleArrivalCorrectionMark(rowCid, "other_source_volume_kg")}
                                      title={isOtherMarked ? "Unflag Other Sources volume" : "Mark Other Sources volume for correction"}
                                    />
                                  )}
                                </div>
                                {isOtherActive && r.otherVal > 0 && r.otherSourceLocation && (
                                  <div className="flex items-center justify-end gap-1 mt-0.5" style={{ fontSize: 10.5, fontWeight: "normal", color: "#4b5563", lineHeight: 1.2 }}>
                                    <span>{r.otherSourceLocation}</span>
                                    {canSave && rowCid && (
                                      <CorrectionFlagButton
                                        marked={isLocMarked}
                                        onToggle={() => toggleArrivalCorrectionMark(rowCid, "origin_province")}
                                        title={isLocMarked ? "Unflag Other Sources location" : "Mark Other Sources location for correction"}
                                      />
                                    )}
                                  </div>
                                )}
                                {isOtherActive && r.otherVal > 0 && !r.otherSourceLocation && (
                                  <div style={{ fontSize: 10.5, fontWeight: 500, color: "#dc2626", lineHeight: 1.2 }}>
                                    Location required
                                  </div>
                                )}
                              </td>
                              <td style={{ background: "#ffffff", border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "4px 8px", textAlign: "right", fontSize: 11, color: "#333", opacity: isOtherActive ? 1 : 0.35 }}>
                                {displayOtherPct}
                              </td>
                              <td style={{ background: "#ffffff", border: EXCEL_BORDER, padding: "4px 8px", textAlign: "right", fontWeight: "bold" }}>
                                {displayTotal}
                              </td>
                            </tr>
                          );
                        })}
                      </React.Fragment>
                    );
                  })
                )}

                {/* Grand Total Row */}
                {filteredReviewGroups.length > 0 && (
                  <tr style={{ fontWeight: "bold" }}>
                    <td
                      colSpan={3}
                      style={{ background: EXCEL_HEADER_BG, border: EXCEL_BORDER, padding: "6px 8px", textAlign: "center" }}
                    >
                      TOTAL
                    </td>
                    <td style={{ background: EXCEL_FARM_BG, border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "6px 8px", textAlign: "right", color: "#000", opacity: reviewFilter === "other" ? 0.35 : 1 }}>
                      {reviewFilter !== "other" ? fmtKg(totalFarmVolume) : ""}
                    </td>
                    <td style={{ background: EXCEL_FARM_BG, border: reviewFilter === "farm" ? "2px solid #166534" : EXCEL_BORDER, padding: "6px 8px", textAlign: "right", color: "#000", opacity: reviewFilter === "other" ? 0.35 : 1 }}>
                      {reviewFilter === "farm" ? "100.0%" : (reviewFilter !== "other" ? `${farmPercentage}%` : "")}
                    </td>
                    <td style={{ background: EXCEL_OTHER_BG, border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "6px 8px", textAlign: "right", color: "#000", opacity: reviewFilter === "farm" ? 0.35 : 1 }}>
                      {reviewFilter !== "farm" ? fmtKg(totalOtherVolume) : ""}
                    </td>
                    <td style={{ background: EXCEL_OTHER_BG, border: reviewFilter === "other" ? "2px solid #166534" : EXCEL_BORDER, padding: "6px 8px", textAlign: "right", color: "#000", opacity: reviewFilter === "farm" ? 0.35 : 1 }}>
                      {reviewFilter === "other" ? "100.0%" : (reviewFilter !== "farm" ? `${otherPercentage}%` : "")}
                    </td>
                    <td style={{ background: EXCEL_TOTAL_BG, border: EXCEL_BORDER, padding: "6px 8px", textAlign: "right", color: "#000" }}>
                      {reviewFilter === "farm" ? fmtKg(totalFarmVolume) : (reviewFilter === "other" ? fmtKg(totalOtherVolume) : fmtKg(totalCombinedVolume))}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          {/* Personnel Signatures Block */}
          <div className="mt-6 sm:mt-8 pt-4 sm:pt-6 border-t border-[var(--hw-neutral-200)] grid grid-cols-2 gap-3 sm:gap-6 px-1 sm:px-4 text-[12px]">
            <div>
              <span className="text-[11px] text-[var(--hw-neutral-500)] uppercase font-semibold block mb-1">Encoded by:</span>
              <p className="text-[12px] sm:text-[13px] font-bold text-[var(--hw-neutral-900)] underline tracking-wide truncate">
                {encodedBy || "—"}
              </p>
              <p className="text-[11px] text-[var(--hw-neutral-600)] mt-0.5 truncate">{encodedByRole || ""}</p>
            </div>
            <div className="text-right">
              <span className="text-[11px] text-[var(--hw-neutral-500)] uppercase font-semibold block mb-1">Reviewed by:</span>
              <p className="text-[12px] sm:text-[13px] font-bold text-[var(--hw-neutral-900)] underline tracking-wide truncate">
                {reviewedBy || "—"}
              </p>
              <p className="text-[11px] text-[var(--hw-neutral-600)] mt-0.5 truncate">{reviewedByRole || ""}</p>
            </div>
          </div>
        </div>

        {/* Return for Correction Bar (Reviewer only, shown when fields are marked) */}
        {canSave && markedCorrections.size > 0 && (
          <ReturnForCorrectionBar
            presets={ARRIVAL_CORRECTION_PRESETS}
            selectedCount={markedCorrections.size}
            reasonCode={corrReasonCode}
            onReasonCodeChange={setCorrReasonCode}
            customReason={corrCustomReason}
            onCustomReasonChange={setCorrCustomReason}
            onReturn={handleReturnForCorrection}
            returning={returningCorrection}
            onClearSelection={() => setMarkedCorrections(new Map())}
          />
        )}

        {/* Report Metadata and Final Save */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 sm:p-6 space-y-4">
          <div>
            <label className="block text-[12px] font-medium text-[var(--hw-neutral-800)] mb-1">
              Report Data Name
            </label>
            <input
              type="text"
              value={dataName}
              onChange={(e) => setDataName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[13px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)] shadow-xs"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <SearchableStaffSelect
              id="encoded-by-select"
              label="Encoded by (DFTC Personnel)"
              required={true}
              value={encodedBy}
              role={encodedByRole}
              options={staffList}
              onChange={handleEncodedByChange}
              placeholder="Search / select DFTC personnel"
            />

            <SearchableStaffSelect
              id="reviewed-by-select"
              label="Reviewed by (DFTC Personnel)"
              required={true}
              value={reviewedBy}
              role={reviewedByRole}
              options={reviewerStaffList}
              onChange={handleReviewedByChange}
              placeholder="Search / select DFTC personnel"
            />
          </div>

          <div className="pt-2">
            {saveNoticeAlert}
            {saveErrorAlert}
            {reportingDateError && (
              <p
                role="alert"
                className="mb-2 flex items-center gap-1.5 text-[12px] text-red-600"
              >
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                {reportingDateError}
              </p>
            )}
            <button
              type="button"
              onClick={() => {
                if (!canSave) {
                  setSaveError("Only an Acting Section Head or Division Chief can review and save manual encoded data.");
                  return;
                }
                const missingLocations = validateMissingOtherLocations();
                if (missingLocations.length > 0) {
                  setSaveError(
                    `Select an Other Sources location for: ${missingLocations.slice(0, 3).map((m) => m.label).join(", ")}${missingLocations.length > 3 ? ` (+${missingLocations.length - 3} more)` : ""}.`
                  );
                  return;
                }
                setSaveError("");
                setConfirmOpen(true);
              }}
              disabled={totalEnteredCount === 0 || isSaving || Boolean(reportingDateError) || !canSave}
              title={!canSave ? "Only an Acting Section Head or Division Chief can review and save manual encoded data" : undefined}
              className="w-full py-3 px-4 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] transition-colors disabled:opacity-50 cursor-pointer shadow-[var(--shadow-xs)]"
            >
              {canSave ? `Save ${dataName} (${totalEnteredCount} commodities)` : "Only Acting Section Head or Division Chief can review and save"}
            </button>
          </div>

          {/* Centered Loading Modal Overlay while saving (Progress Bar) */}
          {isSaving && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-xs p-4 animate-in fade-in duration-150">
              <div className="bg-white rounded-2xl p-6 sm:p-7 max-w-sm w-full text-center shadow-xl border border-[var(--hw-neutral-200)] flex flex-col items-center">
                <div className="w-12 h-12 rounded-full bg-[var(--hw-green-50)] border border-[var(--hw-green-200)] flex items-center justify-center text-[var(--hw-green-700)] mb-3">
                  {saveProgress === 100 ? (
                    <Check className="w-6 h-6 text-[var(--hw-green-700)]" />
                  ) : (
                    <Truck className="w-6 h-6 text-[var(--hw-green-700)]" />
                  )}
                </div>
                <h3 className="text-[16px] font-bold text-[var(--hw-neutral-900)]">Saving Arrival Volume Data</h3>
                <p className="text-[12px] text-[var(--hw-neutral-600)] mt-1 leading-relaxed">
                  Please wait while your arrival records are being validated and recorded...
                </p>

                {/* Progress Bar */}
                <div className="w-full mt-5">
                  <div className="flex items-center justify-between text-[11px] font-medium text-[var(--hw-neutral-600)] mb-1.5">
                    <span className="truncate pr-2">{saveProgressStage}</span>
                    <span className="font-bold text-[var(--hw-green-700)] shrink-0">{saveProgress}%</span>
                  </div>
                  <div className="w-full bg-[var(--hw-neutral-100)] h-2.5 rounded-full overflow-hidden border border-[var(--hw-neutral-200)]">
                    <div
                      className="bg-[var(--hw-green-700)] h-full rounded-full transition-all duration-300 ease-out"
                      style={{ width: `${saveProgress}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {confirmOpen && (
            <ConfirmFinalizeArrivalModal
              periodLabel={effectivePeriodInfo.label}
              totalRecords={totalSourceValueCount}
              totalVolume={totalCombinedVolume}
              farmVolume={totalFarmVolume}
              otherVolume={totalOtherVolume}
              encodedBy={encodedBy}
              encodedByRole={encodedByRole}
              reviewedBy={reviewedBy}
              reviewedByRole={reviewedByRole}
              onClose={() => setConfirmOpen(false)}
              onConfirm={() => { setConfirmOpen(false); handleSave(); }}
            />
          )}
        </div>
      </div>
    );
  }

  // ── RENDER DATA INPUT MODE ─────────────────────────────────────────────────
  return (
    <div className="px-3 xs:px-4 sm:px-6 md:px-8 lg:px-10 py-4 sm:py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto" style={{ overflowX: "hidden" }}>
      {saveNoticeAlert}
      {saveErrorAlert}
      {/* Draft restoration banner */}
      {hasDraft && !draftDismissed && (
        <DFTCNotificationBanner
          variant="warning"
          description="You have unsaved arrival volume draft data."
          className="mb-4"
          actions={
            <>
              <button
                type="button"
                onClick={restoreDraft}
                className="font-semibold text-amber-600 underline hover:text-amber-700 cursor-pointer text-[12px]"
              >
                Resume Draft
              </button>
              <button
                type="button"
                onClick={discardDraft}
                className="text-[var(--hw-neutral-500)] hover:text-[var(--hw-neutral-700)] cursor-pointer text-[12px]"
              >
                Discard
              </button>
            </>
          }
        />
      )}

      {/* Top Header */}
      <div className="space-y-1 mb-3.5 sm:mb-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => navigate("/dftc/input")}
              className="p-1.5 -ml-1.5 rounded-xl hover:bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-700)] hover:text-[var(--hw-neutral-900)] transition-colors cursor-pointer shrink-0"
              title="Back to Submit Data"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <h1 className="text-lg sm:text-xl font-bold text-[var(--hw-neutral-900)] truncate">Add Arrival Volume</h1>
          </div>
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <SaveStatusIndicator />
            {canSave ? (
              <button
                type="button"
                onClick={() => {
                  setDataName(`DFTC Arrival Volume — ${effectivePeriodInfo.label}`);
                  setReviewMode(true);
                }}
                disabled={totalEnteredCount === 0}
                className="text-[12.5px] sm:text-[13px] font-semibold text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] underline cursor-pointer inline-flex items-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
                title="Review Entered Data"
              >
                Review ({totalEnteredCount})
              </button>
            ) : isLockedForReview ? (
              <span className="text-[12px] font-semibold text-blue-700 whitespace-nowrap">
                For Review
              </span>
            ) : (
              <button
                type="button"
                onClick={() => {
                  const missingLocations = validateMissingOtherLocations();
                  if (missingLocations.length > 0) {
                    setSaveError(
                      `Select an Other Sources location for: ${missingLocations.slice(0, 3).map((m) => m.label).join(", ")}${missingLocations.length > 3 ? ` (+${missingLocations.length - 3} more)` : ""}.`
                    );
                    return;
                  }
                  setSaveError("");
                  setReadyModalOpen(true);
                }}
                disabled={totalEnteredCount === 0 || submittingReview}
                className="text-[12.5px] sm:text-[13px] font-semibold text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] underline cursor-pointer inline-flex items-center gap-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap"
              >
                Ready for Review ({totalEnteredCount})
              </button>
            )}
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pl-7 sm:pl-8">
          <p className="text-[12px] text-[var(--hw-neutral-600)] leading-snug">
            Record commodity arrival volumes dropped at Davao Food Terminal Complex (DFTC)
          </p>

          {/* Editable Date Picker (Acting Section Head: any past/today date; others: today only) */}
          <div className="flex items-center gap-1.5 bg-white px-2.5 py-1.5 rounded-lg border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] self-start sm:self-auto shrink-0">
            <Calendar className="w-4 h-4 text-[var(--hw-neutral-500)] shrink-0" />
            <label htmlFor="arrival-date-picker" className="text-[12px] font-medium text-[var(--hw-neutral-700)] shrink-0">
              Date:
            </label>
            <input
              id="arrival-date-picker"
              type="date"
              min={canSave ? undefined : localToday()}
              max={localToday()}
              value={selectedDate}
              disabled={!canSave}
              onChange={(e) => handleDateChange(e.target.value)}
              onBlur={(e) => {
                if (e.target.value > localToday()) {
                  handleDateChange(localToday());
                }
              }}
              className={`w-[118px] sm:w-auto text-[12px] sm:text-[13px] font-medium text-[var(--hw-neutral-900)] bg-transparent border-0 focus:outline-none ${canSave ? "cursor-pointer" : "cursor-default"}`}
            />
            {canSave && selectedDate !== localToday() && (
              <button
                type="button"
                onClick={() => handleDateChange(localToday())}
                className="text-[11px] font-semibold text-[var(--hw-green-700)] hover:underline ml-1 cursor-pointer whitespace-nowrap"
              >
                Today
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Workflow Status Banner */}
      <div className="mb-4">
        <WorkflowStatusBanner
          status={draftStatus}
          isReviewer={canSave}
          submittedBy={submittedForReviewBy}
          returnedBy={returnedBy}
          correctionReason={correctionReason}
          correctionCount={correctionItems.length}
          needsCorrectionOnly={needsCorrectionOnly}
          onToggleNeedsCorrection={() => setNeedsCorrectionOnly((prev) => !prev)}
        />
      </div>

      {/* Main Table Card (matching Add Price Data) */}
      <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] overflow-hidden mb-6">
        {/* Toolbar */}
        <div className="px-2.5 sm:px-4 py-2 sm:py-3 flex items-center gap-1.5 sm:gap-2 border-b border-[var(--hw-neutral-200)] overflow-x-auto">
          {/* Search */}
          <div className="relative flex-1 min-w-[70px] sm:min-w-[160px]">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--hw-neutral-400)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search"
              className="w-full pl-8 pr-2 sm:pr-3 py-1.5 sm:py-2 rounded-lg border border-[var(--hw-neutral-200)] bg-white text-[12px] text-[var(--hw-neutral-900)] placeholder:text-[var(--hw-neutral-400)] focus:outline-none focus:border-[var(--hw-green-700)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-400)] hover:text-[var(--hw-neutral-600)] cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Add Commodity */}
          <button
            type="button"
            onClick={() => setAddCommodityOpen(true)}
            aria-label="Add Commodity"
            title="Add Commodity"
            className="shrink-0 flex items-center gap-1 xs:gap-1.5 px-2 xs:px-2.5 sm:px-3 py-1.5 sm:py-2 rounded-lg bg-[var(--hw-green-700)] text-white text-[11px] sm:text-[12px] font-medium hover:bg-[var(--hw-green-800)] transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden xs:inline sm:hidden">Add</span>
            <span className="hidden sm:inline">Add Commodity</span>
          </button>

          {/* Show All / Entered Only */}
          <div className="flex rounded-lg border border-[var(--hw-neutral-200)] overflow-hidden shrink-0">
            {["all", "entered"].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setShowMode(m)}
                className={`px-1.5 xs:px-2.5 sm:px-3 py-1.5 sm:py-2 text-[10.5px] xs:text-[11px] sm:text-[12px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                  showMode === m
                    ? "bg-[var(--hw-neutral-900)] text-white font-semibold"
                    : "text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                {m === "all" ? "All" : "Entered"}
              </button>
            ))}
          </div>

          {/* Collapse All / Expand All */}
          <button
            type="button"
            onClick={toggleCollapseAll}
            title={allCollapsed ? "Expand All" : "Collapse All"}
            aria-label={allCollapsed ? "Expand All" : "Collapse All"}
            className="shrink-0 px-2 sm:px-3 py-1.5 sm:py-2 rounded-lg border border-[var(--hw-neutral-200)] text-[11px] sm:text-[12px] font-medium text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)] transition-colors cursor-pointer flex items-center gap-1"
          >
            <span className="sm:hidden">{allCollapsed ? "Expand" : "Collapse"}</span>
            <span className="hidden sm:inline">{allCollapsed ? "Expand All" : "Collapse All"}</span>
          </button>
        </div>

        {/* Category Rows with Commodity Icons & Variants (No Numbers) */}
        {PRICE_CATEGORIES.map((cat) => {
          const catCommodities = getAllCommodities(cat).filter((com) => {
            const variants = getVariants(com);
            if (!matchesCommodity(com, variants)) return false;
            if (needsCorrectionOnly) {
              return variants.some((v) => {
                const mf = getMarkedFieldsForVariant(com, v);
                return Boolean(mf && mf.size > 0);
              });
            }
            if (showMode === "entered") {
              return variants.some((v) => hasValue(getField(v.id)));
            }
            return true;
          });

          if (catCommodities.length === 0) return null;

          const isCol = searchQuery.trim() || needsCorrectionOnly ? false : collapsed.has(cat.id);
          const catEntered = getAllCommodities(cat).reduce(
            (acc, com) => acc + getVariants(com).filter((v) => hasValue(getField(v.id))).length,
            0
          );

          return (
            <div key={cat.id} className="border-b border-[var(--hw-neutral-200)] last:border-0">
              {/* Category Header */}
              <button
                type="button"
                onClick={() => toggleCategory(cat.id)}
                className="w-full px-4 py-2.5 bg-[var(--hw-neutral-50)] flex items-center justify-between text-left hover:bg-[var(--hw-neutral-100)] transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-[var(--hw-neutral-800)] uppercase tracking-wide">
                    {cat.name}
                  </span>
                  {catEntered > 0 && (
                    <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-[var(--hw-green-100)] text-[var(--hw-green-800)] border border-[var(--hw-green-200)]">
                      {catEntered} entered
                    </span>
                  )}
                </div>
                {isCol ? (
                  <ChevronRight className="w-4 h-4 text-[var(--hw-neutral-500)]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[var(--hw-neutral-500)]" />
                )}
              </button>

              {!isCol && (
                <div>
                  {/* Desktop Grid Header (No 'kg', No 'No.') */}
                  <div
                    className="hidden md:grid gap-3 items-center px-4 py-2 bg-[var(--hw-neutral-50)]/70 border-b border-[var(--hw-neutral-200)] text-[11px] font-bold text-[var(--hw-neutral-600)] uppercase tracking-wider"
                    style={{ gridTemplateColumns: "1fr 90px 130px 130px 120px" }}
                  >
                    <span className="pl-6">Commodity / Variant</span>
                    <span>Unit</span>
                    <span className="text-right">Farm Source</span>
                    <span className="text-right">Other Sources</span>
                    <span className="text-right">Combined Total</span>
                  </div>

                  {catCommodities.map((com) => {
                    const variants = getVariants(com).filter((v) => matchesVariant(com, v));
                    const colCom = searchQuery.trim() ? false : collapsedComs.has(com.id);
                    return (
                      <div key={com.id} className="border-b border-[var(--hw-neutral-100)] last:border-0">
                        {/* Commodity Header with Icon (matching Image 1) */}
                        <div
                          onClick={() => toggleCommodity(com.id)}
                          className="px-3 sm:px-4 py-2 bg-white flex items-center justify-between border-b border-[var(--hw-neutral-50)] cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            {com.isHW && hasHWIcon(com.name) ? (
                              <CommodityIllustration commodityId={hwId(com.name)} className="w-5 h-5 shrink-0" />
                            ) : (
                              <Leaf className={`w-4 h-4 shrink-0 ${com.isHW ? "text-[var(--hw-green-700)]" : "text-[var(--hw-neutral-400)]"}`} />
                            )}
                            <span className="text-[13px] font-semibold text-[var(--hw-neutral-900)] truncate">
                              {com.name}
                            </span>
                            {com.isHW && (
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); setHwInfoId(com.id); }}
                                className="text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] cursor-pointer"
                                title="HarvestWise Supported Commodity"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={(e) => { e.stopPropagation(); setCoverageOpen(true); }}
                              className="text-[var(--hw-neutral-400)] hover:text-[var(--hw-neutral-600)] cursor-pointer"
                              title="About Analytics Coverage"
                            >
                              <Info className="w-3.5 h-3.5" />
                            </button>
                          </div>
                          {colCom
                            ? <ChevronRight className="w-4 h-4 text-[var(--hw-neutral-400)] shrink-0" />
                            : <ChevronDown className="w-4 h-4 text-[var(--hw-neutral-400)] shrink-0" />}
                        </div>

                        {/* Variant Rows */}
                        {!colCom && variants.map((v) => {
                          const f = getField(v.id);
                          const markedFields = getMarkedFieldsForVariant(com, v);
                          if (needsCorrectionOnly && (!markedFields || markedFields.size === 0)) {
                            return null;
                          }
                          const farmVal = parseFloat(f.farmSource) || 0;
                          const otherVal = parseFloat(f.otherSource) || 0;
                          const combined = farmVal + otherVal;
                          const uom = f.uom || "kg";
                          const canEditFarm = canSave || (!isLockedForReview && (!isInCorrectionMode || Boolean(markedFields?.has("farm_source_volume_kg"))));
                          const canEditOther = canSave || (!isLockedForReview && (!isInCorrectionMode || Boolean(markedFields?.has("other_source_volume_kg"))));
                          const canEditUom = canSave || (!isLockedForReview && (!isInCorrectionMode || Boolean(markedFields?.has("uom"))));
                          const canEditLoc = canSave || (!isLockedForReview && (!isInCorrectionMode || Boolean(markedFields?.has("origin_province") || markedFields?.has("other_source_volume_kg"))));
                          const isRowMarked = Boolean(markedFields && markedFields.size > 0);
                          const entryCid = resolveVariantCommodityId(com, v);
                          const showEntryFlags = canSave && draftStatus === "for_review" && Boolean(entryCid);
                          const revFarmMarked = Boolean(showEntryFlags && markedCorrections.has(`${entryCid}::farm_source_volume_kg`));
                          const revOtherMarked = Boolean(showEntryFlags && markedCorrections.has(`${entryCid}::other_source_volume_kg`));
                          const revLocMarked = Boolean(showEntryFlags && markedCorrections.has(`${entryCid}::origin_province`));
                          const revUomMarked = Boolean(showEntryFlags && markedCorrections.has(`${entryCid}::uom`));
                          const hlFarm = Boolean(markedFields?.has("farm_source_volume_kg") || revFarmMarked);
                          const hlOther = Boolean(markedFields?.has("other_source_volume_kg") || revOtherMarked);
                          const hlLoc = Boolean(markedFields?.has("origin_province") || revLocMarked);
                          const hlUom = Boolean(markedFields?.has("uom") || revUomMarked);

                          return (
                            <div key={v.id}>
                              {/* Desktop Grid */}
                              <div
                                className={`hidden md:grid gap-3 items-start px-4 py-2.5 border-b border-[var(--hw-neutral-50)] hover:bg-[var(--hw-neutral-50)] transition-colors ${
                                  isRowMarked || revFarmMarked || revOtherMarked || revLocMarked || revUomMarked ? "bg-orange-50/40 border-l-2 border-l-orange-500" : hasValue(f) ? "bg-[var(--hw-green-50)]/20" : ""
                                }`}
                                style={{ gridTemplateColumns: "1fr 104px 150px 150px 110px" }}
                              >
                                <div className="pl-6 flex items-center gap-2 min-w-0 pt-1.5">
                                  <span className="text-[12px] text-[var(--hw-neutral-800)] truncate">
                                    {v.name}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 min-w-0">
                                  <select
                                    value={uom}
                                    disabled={!canEditUom}
                                    onChange={(e) => updateUom(v.id, e.target.value)}
                                    className={`h-8 flex-1 min-w-0 px-2 rounded-lg border text-[11px] text-[var(--hw-neutral-900)] bg-white focus:outline-none focus:border-[var(--hw-green-700)] ${
                                      hlUom ? "border-orange-500 ring-1 ring-orange-400" : "border-[var(--hw-neutral-200)]"
                                    } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed cursor-pointer`}
                                  >
                                    {UOM_OPTIONS.map((u) => (
                                      <option key={u} value={u}>{u}</option>
                                    ))}
                                  </select>
                                  {showEntryFlags && (
                                    <CorrectionFlagButton
                                      marked={revUomMarked}
                                      onToggle={() => toggleArrivalCorrectionMark(entryCid, "uom")}
                                      title={revUomMarked ? "Unflag unit" : "Mark unit for correction"}
                                    />
                                  )}
                                </div>

                                {/* Farm Source Input */}
                                <div className="flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={f.farmSource}
                                    disabled={!canEditFarm}
                                    onKeyDown={(e) => {
                                      if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
                                    }}
                                    onChange={(e) => updateVolume(v.id, "farmSource", e.target.value)}
                                    placeholder="0"
                                    className={`w-full max-w-[116px] px-2.5 py-1 text-right rounded-lg border bg-white text-[12px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)] ${
                                      hlFarm ? "border-orange-500 ring-1 ring-orange-400" : "border-[var(--hw-neutral-200)]"
                                    } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed`}
                                  />
                                  {showEntryFlags && (
                                    <CorrectionFlagButton
                                      marked={revFarmMarked}
                                      onToggle={() => toggleArrivalCorrectionMark(entryCid, "farm_source_volume_kg")}
                                      title={revFarmMarked ? "Unflag Farm Source volume" : "Mark Farm Source volume for correction"}
                                    />
                                  )}
                                </div>

                                {/* Other Sources Input + Source Location */}
                                <div className="flex flex-col items-end gap-1.5 min-w-0">
                                  <div className="flex items-center justify-end gap-1 w-full">
                                    <input
                                      type="number"
                                      min="0"
                                      step="any"
                                      value={f.otherSource}
                                      disabled={!canEditOther}
                                      onKeyDown={(e) => {
                                        if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault();
                                      }}
                                      onChange={(e) => updateVolume(v.id, "otherSource", e.target.value)}
                                      placeholder="0"
                                      className={`w-full max-w-[116px] px-2.5 py-1 text-right rounded-lg border bg-white text-[12px] text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-700)] ${
                                        hlOther ? "border-orange-500 ring-1 ring-orange-400" : "border-[var(--hw-neutral-200)]"
                                      } disabled:bg-[var(--hw-neutral-50)] disabled:text-[var(--hw-neutral-500)] disabled:cursor-not-allowed`}
                                    />
                                    {showEntryFlags && (
                                      <CorrectionFlagButton
                                        marked={revOtherMarked}
                                        onToggle={() => toggleArrivalCorrectionMark(entryCid, "other_source_volume_kg")}
                                        title={revOtherMarked ? "Unflag Other Sources volume" : "Mark Other Sources volume for correction"}
                                      />
                                    )}
                                  </div>
                                  <div className="flex items-center justify-end gap-1 w-full">
                                    <SearchableLocationSelect
                                      id={`desktop-loc-${v.id}`}
                                      value={f.otherSourceLocation || ""}
                                      options={arrivalLocations}
                                      disabled={!((parseFloat(f.otherSource) || 0) > 0 && canEditLoc)}
                                      isOpen={openLocationDropdownId === `desktop-${v.id}`}
                                      onOpenChange={(nextOpen) =>
                                        setOpenLocationDropdownId(nextOpen ? `desktop-${v.id}` : null)
                                      }
                                      onChange={(loc) => updateOtherSourceLocation(v.id, loc)}
                                      onRequestAddLocation={(prefill) =>
                                        setAddLocationModal({ variantId: v.id, initialName: prefill || "" })
                                      }
                                      error={locationErrors[v.id] || ""}
                                      ariaLabel={`${v.name} Other Sources location`}
                                      className="w-full max-w-[116px]"
                                      triggerClassName={hlLoc ? "border-orange-500 ring-1 ring-orange-400" : ""}
                                    />
                                    {showEntryFlags && otherVal > 0 && (
                                      <CorrectionFlagButton
                                        marked={revLocMarked}
                                        onToggle={() => toggleArrivalCorrectionMark(entryCid, "origin_province")}
                                        title={revLocMarked ? "Unflag Other Sources location" : "Mark Other Sources location for correction"}
                                      />
                                    )}
                                  </div>
                                </div>

                                {/* Combined Total Display */}
                                <div className="text-right pt-1.5">
                                  <span className="text-[12px] font-bold text-[var(--hw-neutral-900)]">
                                    {combined > 0 ? `${fmtKg(combined)} ${uom}` : ""}
                                  </span>
                                </div>
                              </div>

                              {/* Mobile Grid */}
                              <div className="md:hidden">
                                <MobileArrivalVariantRow
                                  v={v}
                                  f={f}
                                  onUpdateFarm={(val) => updateVolume(v.id, "farmSource", val)}
                                  onUpdateOther={(val) => updateVolume(v.id, "otherSource", val)}
                                  onUpdateOtherLocation={(loc) => updateOtherSourceLocation(v.id, loc)}
                                  onUpdateUom={(u) => updateUom(v.id, u)}
                                  locations={arrivalLocations}
                                  isLocationOpen={openLocationDropdownId === `mobile-${v.id}`}
                                  onLocationOpenChange={(nextOpen) =>
                                    setOpenLocationDropdownId(nextOpen ? `mobile-${v.id}` : null)
                                  }
                                  onRequestAddLocation={(prefill) =>
                                    setAddLocationModal({ variantId: v.id, initialName: prefill || "" })
                                  }
                                  locationError={locationErrors[v.id] || ""}
                                  canEditFarm={canEditFarm}
                                  canEditOther={canEditOther}
                                  canEditUom={canEditUom}
                                  canEditLocation={canEditLoc}
                                  markedFields={markedFields}
                                  showEntryFlags={showEntryFlags}
                                  reviewerFarmMarked={revFarmMarked}
                                  reviewerOtherMarked={revOtherMarked}
                                  reviewerLocMarked={revLocMarked}
                                  reviewerUomMarked={revUomMarked}
                                  onToggleFlag={(field) => toggleArrivalCorrectionMark(entryCid, field)}
                                />
                              </div>
                            </div>
                          );
                        })}

                        {/* Add Variant Button */}
                        {!colCom && showMode === "all" && (
                          <div className="px-4 py-2 border-b border-[var(--hw-neutral-50)]">
                            {addingVariant === com.id ? (
                              <div className="flex items-center gap-2">
                                <span className="text-[12px] text-[var(--hw-neutral-800)] pl-6">+</span>
                                <input
                                  autoFocus
                                  type="text"
                                  value={variantInput}
                                  onChange={(e) => setVariantInput(capitalizeNameInput(e.target.value))}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") commitVariant(com.id);
                                    if (e.key === "Escape") { setAddingVariant(null); setVariantInput(""); }
                                  }}
                                  placeholder="Enter variety, grade, or descriptor"
                                  className="flex-1 max-w-xs px-2.5 py-1 text-[12px] text-[var(--hw-neutral-900)] border border-[var(--hw-green-700)] rounded-lg focus:outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitVariant(com.id)}
                                  className="px-2.5 py-1 rounded-lg bg-[var(--hw-green-700)] text-white text-[11px] font-medium cursor-pointer"
                                >
                                  Add
                                </button>
                                <button
                                  type="button"
                                  onClick={() => { setAddingVariant(null); setVariantInput(""); }}
                                  className="px-2.5 py-1 rounded-lg border border-[var(--hw-neutral-200)] text-[12px] text-[var(--hw-neutral-800)] hover:bg-[var(--hw-neutral-50)] cursor-pointer"
                                >
                                  Cancel
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                onClick={() => { setAddingVariant(com.id); setVariantInput(""); }}
                                className="text-[12px] font-medium text-[var(--hw-green-700)] hover:underline pl-6 cursor-pointer"
                              >
                                + Add Variant
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Return for Correction Bar in Entry View (Reviewer only, shown when fields are marked) */}
      {canSave && draftStatus === "for_review" && markedCorrections.size > 0 && (
        <div className="mt-5">
          <ReturnForCorrectionBar
            presets={ARRIVAL_CORRECTION_PRESETS}
            selectedCount={markedCorrections.size}
            reasonCode={corrReasonCode}
            onReasonCodeChange={setCorrReasonCode}
            customReason={corrCustomReason}
            onCustomReasonChange={setCorrCustomReason}
            onReturn={handleReturnForCorrection}
            returning={returningCorrection}
            onClearSelection={() => setMarkedCorrections(new Map())}
          />
        </div>
      )}

      {/* Bottom Review / Ready for Review Bar */}
      <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 sm:p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
        <div>
          <h3 className="text-[14px] font-bold text-[var(--hw-neutral-900)]">
            {canSave
              ? "Ready to review entered arrival volume?"
              : isLockedForReview
                ? "Submitted for review"
                : draftStatus === "for_correction"
                  ? "Finished fixing marked fields?"
                  : "Finished encoding arrival volume?"}
          </h3>
          <p className="text-[12px] text-[var(--hw-neutral-600)] mt-0.5">
            {totalSourceValueCount} source value{totalSourceValueCount === 1 ? "" : "s"} entered across Farm Source and Other Sources.
          </p>
        </div>
        {canSave ? (
          <button
            type="button"
            onClick={() => {
              setDataName(`DFTC Arrival Volume — ${effectivePeriodInfo.label}`);
              setReviewMode(true);
            }}
            disabled={totalEnteredCount === 0}
            className="w-full sm:w-auto py-2.5 px-6 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-[var(--shadow-xs)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Review Entered Data</span>
            {totalEnteredCount > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-full text-xs font-bold">
                {totalSourceValueCount}
              </span>
            )}
          </button>
        ) : isLockedForReview ? (
          <span className="text-[13px] font-semibold text-blue-700">
            Awaiting review by Acting Section Head or Division Chief
          </span>
        ) : (
          <button
            type="button"
            onClick={() => {
              const missingLocations = validateMissingOtherLocations();
              if (missingLocations.length > 0) {
                setSaveError(
                  `Select an Other Sources location for: ${missingLocations.slice(0, 3).map((m) => m.label).join(", ")}${missingLocations.length > 3 ? ` (+${missingLocations.length - 3} more)` : ""}.`
                );
                return;
              }
              setSaveError("");
              setReadyModalOpen(true);
            }}
            disabled={totalEnteredCount === 0 || submittingReview}
            className="w-full sm:w-auto py-2.5 px-6 rounded-xl bg-[var(--hw-green-700)] text-white text-[13px] font-semibold hover:bg-[var(--hw-green-800)] transition-colors disabled:opacity-40 disabled:cursor-not-allowed shadow-[var(--shadow-xs)] flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            <span>{draftStatus === "for_correction" ? "Resubmit for Review" : "Ready for Review"}</span>
            {totalEnteredCount > 0 && (
              <span className="bg-white/20 px-2 py-0.5 rounded-full text-xs font-bold">
                {totalSourceValueCount}
              </span>
            )}
          </button>
        )}
      </div>

      <ReadyForReviewConfirmModal
        open={readyModalOpen}
        onClose={() => setReadyModalOpen(false)}
        onConfirm={handleConfirmReadyForReview}
        submitting={submittingReview}
        dataLabel="Arrival Volume"
        reportingDate={selectedDate}
        itemCount={totalEnteredCount}
        isResubmission={draftStatus === "for_correction"}
      />

      {/* Modals */}
      {addCommodityOpen && (
        <AddCommodityModal
          onClose={() => setAddCommodityOpen(false)}
          onAdd={handleAddCommodity}
        />
      )}

      {addLocationModal && (
        <AddLocationModal
          initialName={addLocationModal.initialName}
          existingLocations={arrivalLocations}
          onClose={() => setAddLocationModal(null)}
          onAdd={async (newLocName) => {
            const created = await createArrivalLocation(newLocName);
            const resolvedName = created?.name || newLocName;
            if (addLocationModal.variantId) {
              updateOtherSourceLocation(addLocationModal.variantId, resolvedName);
            }
          }}
        />
      )}

      {hwInfoId && (
        <HWInfoOverlay onClose={() => setHwInfoId(null)} />
      )}

      {coverageOpen && (
        <CoverageOverlay onClose={() => setCoverageOpen(false)} />
      )}
    </div>
  );
}
