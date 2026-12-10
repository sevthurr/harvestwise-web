import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, FileSpreadsheet, X, AlertCircle, ChevronDown } from "lucide-react";
import * as analyticsApi from "../../../services/api/analyticsApi";
import { manilaTodayIso } from "../../global/utils/apiTransforms";
import {
  buildArrivalVarietyOptions,
  subtractCalendarMonthsIso,
} from "../pages/dftcTrendsArrivalData";
import {
  getAvailableVarietiesForCommodity,
  toPriceTypeKey,
} from "../pages/dftcTrendsPriceData";
import { normalizeCommodityLabel } from "../../global/utils/priceChartTransforms";

const PERIOD_PRESETS = [
  { value: "3m", label: "Last 3 Months" },
  { value: "6m", label: "Last 6 Months" },
  { value: "12m", label: "Last 12 Months" },
  { value: "all", label: "All Available History" },
  { value: "custom", label: "Custom Date Range" },
];

function shiftDaysIso(iso, deltaDays) {
  const [y, m, d] = String(iso).split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function resolveCoveredDateRange(preset, customFrom, customTo, todayIso = manilaTodayIso()) {
  if (preset === "all") return { dateFrom: null, dateTo: null };
  if (preset === "custom") return { dateFrom: customFrom || null, dateTo: customTo || null };
  if (preset === "3m") return { dateFrom: shiftDaysIso(todayIso, -89), dateTo: todayIso };
  if (preset === "6m") return { dateFrom: subtractCalendarMonthsIso(todayIso, 6), dateTo: todayIso };
  if (preset === "12m") return { dateFrom: subtractCalendarMonthsIso(todayIso, 12), dateTo: todayIso };
  return { dateFrom: shiftDaysIso(todayIso, -89), dateTo: todayIso };
}

const selectCls =
  "w-full h-9 px-3 pr-8 text-[13px] border border-[var(--hw-neutral-200)] rounded-xl bg-white text-[var(--hw-neutral-900)] focus:outline-none focus:border-[var(--hw-green-600)] appearance-none cursor-pointer";
const labelCls = "block text-[11.5px] font-semibold text-[var(--hw-neutral-700)] mb-1";
const sectionHeadingCls =
  "text-[11px] font-bold uppercase tracking-wider text-[var(--hw-neutral-600)]";

export function DFTCTrendReportModal({
  open,
  onClose,
  onPreview,
  activeTab = "price",
  initialCommodity = "Ampalaya",
  initialPriceVariety = null,
  initialMarket = "Bankerohan Public Market",
  initialPriceType = "Retail",
  initialArrivalVariety = "__ALL__",
  priceCatalogPairs = [],
  commodityCatalogItems = [],
}) {
  const todayIso = useMemo(() => manilaTodayIso(), []);

  const [sections, setSections] = useState(() => ({
    price: activeTab === "price",
    arrival: activeTab === "arrival",
    production: activeTab === "production",
  }));
  const [commodityName, setCommodityName] = useState(initialCommodity);
  const [periodPreset, setPeriodPreset] = useState("3m");
  const [customFrom, setCustomFrom] = useState(() => shiftDaysIso(manilaTodayIso(), -89));
  const [customTo, setCustomTo] = useState(() => manilaTodayIso());

  // Price settings
  const [priceVariety, setPriceVariety] = useState(initialPriceVariety || "");
  const [market, setMarket] = useState(initialMarket);
  const [priceType, setPriceType] = useState(initialPriceType);

  // Arrival settings
  const [arrivalVariety, setArrivalVariety] = useState(initialArrivalVariety || "__ALL__");

  // File format
  const [exportFormat, setExportFormat] = useState("PDF");

  // Reset defaults when modal opens
  useEffect(() => {
    if (!open) return;
    setSections({
      price: activeTab === "price",
      arrival: activeTab === "arrival",
      production: activeTab === "production",
    });
    setCommodityName(initialCommodity || "Ampalaya");
    setMarket(initialMarket || "Bankerohan Public Market");
    setPriceType(initialPriceType || "Retail");
    setPriceVariety(initialPriceVariety || "");
    setArrivalVariety(initialArrivalVariety || "__ALL__");
  }, [
    open,
    activeTab,
    initialCommodity,
    initialPriceVariety,
    initialMarket,
    initialPriceType,
    initialArrivalVariety,
  ]);

  // Distinct sorted commodity names from catalog + price pairs
  const commodityOptions = useMemo(() => {
    const names = new Map();
    for (const item of commodityCatalogItems || []) {
      if (item?.name) {
        const key = normalizeCommodityLabel(item.name);
        if (!names.has(key)) names.set(key, item.name);
      }
    }
    for (const pair of priceCatalogPairs || []) {
      if (pair?.commodity) {
        const key = normalizeCommodityLabel(pair.commodity);
        if (!names.has(key)) names.set(key, pair.commodity);
      }
    }
    if (!names.size && initialCommodity) {
      names.set(normalizeCommodityLabel(initialCommodity), initialCommodity);
    }
    return [...names.values()].sort((a, b) => a.localeCompare(b));
  }, [commodityCatalogItems, priceCatalogPairs, initialCommodity]);

  // Price variety options
  const priceVarietyOptions = useMemo(
    () => getAvailableVarietiesForCommodity(priceCatalogPairs, commodityName),
    [priceCatalogPairs, commodityName]
  );

  useEffect(() => {
    if (!priceVarietyOptions.length) {
      setPriceVariety("");
      return;
    }
    const found = priceVarietyOptions.some((o) =>
      o.isNoVariety ? priceVariety === "" : o.value === priceVariety
    );
    if (!found) {
      setPriceVariety(priceVarietyOptions[0].isNoVariety ? "" : priceVarietyOptions[0].value);
    }
  }, [priceVarietyOptions, priceVariety]);

  const selectedPriceOption = useMemo(() => {
    return (
      priceVarietyOptions.find((o) =>
        o.isNoVariety ? priceVariety === "" : o.value === priceVariety
      ) || priceVarietyOptions[0] || null
    );
  }, [priceVarietyOptions, priceVariety]);

  // Arrival variety options
  const arrivalVarietyMeta = useMemo(
    () => buildArrivalVarietyOptions(commodityCatalogItems, commodityName),
    [commodityCatalogItems, commodityName]
  );

  useEffect(() => {
    const valid = arrivalVarietyMeta.options.some((o) => o.value === arrivalVariety);
    if (!valid) {
      setArrivalVariety(arrivalVarietyMeta.defaultValue);
    }
  }, [arrivalVarietyMeta, arrivalVariety]);

  const selectedArrivalOption = useMemo(
    () =>
      arrivalVarietyMeta.options.find((o) => o.value === arrivalVariety) ||
      arrivalVarietyMeta.options[0],
    [arrivalVarietyMeta, arrivalVariety]
  );

  // Base commodity ID for backend resolution
  const baseCommodityId = useMemo(() => {
    const target = normalizeCommodityLabel(commodityName);
    const catalogMatch = (commodityCatalogItems || []).find(
      (i) => normalizeCommodityLabel(i?.name) === target
    );
    if (catalogMatch?.id) return catalogMatch.id;
    if (selectedPriceOption?.commodity_id) return selectedPriceOption.commodity_id;
    return commodityName;
  }, [commodityCatalogItems, commodityName, selectedPriceOption]);

  // Lightweight PSA coverage check for warning banner when Production is selected
  const { data: psaMetaData, isLoading: isPsaMetaLoading } = useQuery({
    queryKey: ["dftc-trend-report-psa-meta", baseCommodityId],
    queryFn: () => analyticsApi.getHistoricalSeasonalProduction(baseCommodityId, null),
    enabled: Boolean(open && sections.production && baseCommodityId),
    staleTime: 5 * 60 * 1000,
  });

  // Validation
  const selectedSectionsList = useMemo(() => {
    const list = [];
    if (sections.price) list.push("price");
    if (sections.arrival) list.push("arrival");
    if (sections.production) list.push("production");
    return list;
  }, [sections]);

  const { dateFrom, dateTo } = useMemo(
    () => resolveCoveredDateRange(periodPreset, customFrom, customTo, todayIso),
    [periodPreset, customFrom, customTo, todayIso]
  );

  const validationError = useMemo(() => {
    if (selectedSectionsList.length === 0) {
      return "Select at least one report category.";
    }
    if (periodPreset === "custom") {
      if (!customFrom || !customTo) return "Enter both start and end dates for a custom range.";
      if (customFrom > customTo) return "Start date must be on or before end date.";
      if (customFrom > todayIso || customTo > todayIso) {
        return `Dates cannot be later than today (${todayIso}, Philippine time).`;
      }
    }
    return null;
  }, [selectedSectionsList, periodPreset, customFrom, customTo, todayIso]);

  const coverageWarnings = useMemo(() => {
    const warns = [];
    if (sections.price && priceVarietyOptions.length === 0) {
      warns.push(`No price catalog entries found for ${commodityName}; the Price Trends section may be unavailable.`);
    }
    if (sections.arrival && !selectedArrivalOption?.commodityId) {
      warns.push(`No commodity-level Regular arrival record identity exists for ${commodityName}; the Arrival section will show an unavailable notice.`);
    }
    if (sections.production && !isPsaMetaLoading && psaMetaData && psaMetaData.status !== "processed") {
      warns.push(`No PSA OpenSTAT production records are available for ${commodityName}.`);
    }
    return warns;
  }, [sections, priceVarietyOptions.length, commodityName, selectedArrivalOption, isPsaMetaLoading, psaMetaData]);

  if (!open) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validationError) return;
    onPreview({
      queryParams: {
        commodity_id: baseCommodityId,
        sections: selectedSectionsList.join(","),
        date_from: dateFrom,
        date_to: dateTo,
        price_commodity_id: sections.price ? selectedPriceOption?.commodity_id || null : null,
        price_type: sections.price ? toPriceTypeKey(market, priceType) : undefined,
        price_frequency: sections.price ? "auto" : undefined,
        arrival_commodity_id:
          sections.arrival && !selectedArrivalOption?.aggregateVarieties
            ? selectedArrivalOption?.commodityId || null
            : null,
        arrival_aggregate_varieties: sections.arrival
          ? Boolean(selectedArrivalOption?.aggregateVarieties)
          : undefined,
      },
      exportFormat,
      pdfOrientation: "landscape",
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="trend-report-modal-title"
    >
      <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-2xl w-full max-w-xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Compact Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3 border-b border-[var(--hw-neutral-200)] shrink-0">
          <h2 id="trend-report-modal-title" className="text-[15px] sm:text-[16px] font-bold text-[var(--hw-neutral-900)]">
            Generate Trend Report
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report configuration"
            className="p-1.5 rounded-lg text-[var(--hw-neutral-500)] hover:bg-[var(--hw-neutral-100)] hover:text-[var(--hw-neutral-900)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Compact Form Body */}
        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto px-4 sm:px-5 py-3.5 space-y-3.5">
          {/* 1. Report Contents */}
          <fieldset className="space-y-1.5">
            <legend className={sectionHeadingCls}>Report Contents</legend>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {[
                { key: "price", label: "Price Trends" },
                { key: "arrival", label: "Arrival Volume Trends" },
                { key: "production", label: "Seasonal Production" },
              ].map((cat) => (
                <label
                  key={cat.key}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[13px] font-medium cursor-pointer transition-colors ${
                    sections[cat.key]
                      ? "border-[var(--hw-green-600)] bg-[var(--hw-green-50)]/60 text-[var(--hw-green-900)]"
                      : "border-[var(--hw-neutral-200)] bg-white text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={sections[cat.key]}
                    onChange={(e) =>
                      setSections((prev) => ({ ...prev, [cat.key]: e.target.checked }))
                    }
                    className="w-4 h-4 rounded accent-[var(--hw-green-700)]"
                  />
                  <span>{cat.label}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {/* 2. Commodity & Covered Period */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="report-commodity" className={labelCls}>
                Commodity
              </label>
              <div className="relative">
                <select
                  id="report-commodity"
                  value={commodityName}
                  onChange={(e) => setCommodityName(e.target.value)}
                  className={selectCls}
                >
                  {commodityOptions.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
              </div>
            </div>

            <div>
              <label htmlFor="report-period" className={labelCls}>
                Covered Period
              </label>
              <div className="relative">
                <select
                  id="report-period"
                  value={periodPreset}
                  onChange={(e) => setPeriodPreset(e.target.value)}
                  className={selectCls}
                >
                  {PERIOD_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                </select>
                <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
              </div>
            </div>
          </div>

          {periodPreset === "custom" && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-0.5">
              <div>
                <label htmlFor="report-date-from" className={labelCls}>
                  Start Date (PHT)
                </label>
                <input
                  id="report-date-from"
                  type="date"
                  max={todayIso}
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  className="w-full h-9 px-3 text-[13px] border border-[var(--hw-neutral-200)] rounded-xl bg-white"
                />
              </div>
              <div>
                <label htmlFor="report-date-to" className={labelCls}>
                  End Date (PHT)
                </label>
                <input
                  id="report-date-to"
                  type="date"
                  max={todayIso}
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  className="w-full h-9 px-3 text-[13px] border border-[var(--hw-neutral-200)] rounded-xl bg-white"
                />
              </div>
            </div>
          )}

          {/* 3. Price Trends Settings (conditional) */}
          {sections.price && (
            <div className="border-t border-[var(--hw-neutral-100)] pt-3 space-y-2">
              <p className={sectionHeadingCls}>Price Trends</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label htmlFor="report-price-variety" className={labelCls}>
                    Variety
                  </label>
                  <div className="relative">
                    <select
                      id="report-price-variety"
                      value={priceVariety}
                      onChange={(e) => setPriceVariety(e.target.value)}
                      className={selectCls}
                    >
                      {priceVarietyOptions.length === 0 ? (
                        <option value="">No catalog variety</option>
                      ) : (
                        priceVarietyOptions.map((opt) => (
                          <option key={opt.commodity_id} value={opt.isNoVariety ? "" : opt.value}>
                            {opt.isNoVariety ? "No variety" : opt.label}
                          </option>
                        ))
                      )}
                    </select>
                    <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label htmlFor="report-price-market" className={labelCls}>
                    Market
                  </label>
                  <div className="relative">
                    <select
                      id="report-price-market"
                      value={market}
                      onChange={(e) => setMarket(e.target.value)}
                      className={selectCls}
                    >
                      <option value="Bankerohan Public Market">Bankerohan Public Market</option>
                      <option value="DFTC Taboan">DFTC Taboan</option>
                    </select>
                    <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
                  </div>
                </div>
                <div>
                  <label htmlFor="report-price-type" className={labelCls}>
                    Price Type
                  </label>
                  <div className="relative">
                    <select
                      id="report-price-type"
                      value={priceType}
                      onChange={(e) => setPriceType(e.target.value)}
                      className={selectCls}
                    >
                      <option value="Retail">Retail</option>
                      <option value="Wholesale">Wholesale</option>
                    </select>
                    <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 4. Arrival Volume Settings (conditional) */}
          {sections.arrival && (
            <div className="border-t border-[var(--hw-neutral-100)] pt-3 space-y-2">
              <p className={sectionHeadingCls}>Arrival Volume</p>
              <div>
                <label htmlFor="report-arrival-variety" className={labelCls}>
                  Variety
                </label>
                <div className="relative">
                  <select
                    id="report-arrival-variety"
                    value={selectedArrivalOption?.value || arrivalVarietyMeta.defaultValue}
                    onChange={(e) => setArrivalVariety(e.target.value)}
                    className={selectCls}
                  >
                    {arrivalVarietyMeta.options.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown size={14} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[var(--hw-neutral-500)] pointer-events-none" />
                </div>
              </div>
            </div>
          )}

          {/* 5. File Format */}
          <div className="border-t border-[var(--hw-neutral-100)] pt-3 space-y-2">
            <p className={sectionHeadingCls}>File Format</p>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setExportFormat("PDF")}
                aria-pressed={exportFormat === "PDF"}
                className={`flex items-center justify-center gap-2 h-9 rounded-xl border text-[13px] font-semibold cursor-pointer transition-colors ${
                  exportFormat === "PDF"
                    ? "border-[var(--hw-green-700)] bg-[var(--hw-green-50)] text-[var(--hw-green-900)]"
                    : "border-[var(--hw-neutral-200)] bg-white text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                <FileText className="w-4 h-4" />
                <span>PDF Document</span>
              </button>
              <button
                type="button"
                onClick={() => setExportFormat("Excel")}
                aria-pressed={exportFormat === "Excel"}
                className={`flex items-center justify-center gap-2 h-9 rounded-xl border text-[13px] font-semibold cursor-pointer transition-colors ${
                  exportFormat === "Excel"
                    ? "border-[var(--hw-green-700)] bg-[var(--hw-green-50)] text-[var(--hw-green-900)]"
                    : "border-[var(--hw-neutral-200)] bg-white text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                <FileSpreadsheet className="w-4 h-4" />
                <span>Excel (.xlsx)</span>
              </button>
            </div>
          </div>

          {coverageWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-[12px] text-amber-900 space-y-1">
              {coverageWarnings.map((w, idx) => (
                <div key={idx} className="flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {validationError && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-2.5 text-[12px] text-red-700 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
        </form>

        {/* Compact Footer */}
        <div className="flex items-center justify-end gap-2.5 px-4 sm:px-5 py-3 border-t border-[var(--hw-neutral-200)] bg-[var(--hw-neutral-50)] shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-xl border border-[var(--hw-neutral-300)] bg-white text-[13px] font-medium text-[var(--hw-neutral-700)] hover:bg-[var(--hw-neutral-100)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={Boolean(validationError)}
            className="h-9 px-4 rounded-xl bg-[var(--hw-green-700)] hover:bg-[var(--hw-green-800)] disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer disabled:cursor-not-allowed transition-colors"
          >
            Preview Report
          </button>
        </div>
      </div>
    </div>
  );
}
