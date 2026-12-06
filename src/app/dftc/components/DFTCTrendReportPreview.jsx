import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertCircle, Loader2, Maximize2, ZoomIn, ZoomOut } from "lucide-react";
import * as dftcApi from "../../../services/api/dftcApi";
import { DFTCReportShell } from "./DFTCReportShell";
import { generateTrendReportChartsAsync } from "../utils/trendReportCharts";
import {
  buildChartInterpretations,
  buildMarketTrendPdf,
  buildTrendReportFilename,
} from "../utils/trendReportPdf";

const ZOOM_OPTIONS = [
  { value: "fit", label: "Fit" },
  { value: "0.75", label: "75%" },
  { value: "1", label: "100%" },
  { value: "1.25", label: "125%" },
  { value: "1.5", label: "150%" },
];

function ZoomToolbar({ zoomMode, onZoomChange }) {
  const stepZoom = (delta) => {
    const num = zoomMode === "fit" ? 1 : Number(zoomMode);
    const next = Math.min(1.5, Math.max(0.75, Math.round((num + delta) * 4) / 4));
    onZoomChange(String(next));
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-[var(--hw-neutral-200)] rounded-xl px-3 py-2">
      <span className="text-[12px] font-semibold text-[var(--hw-neutral-700)]">
        Preview Scale:
      </span>
      <div className="flex items-center gap-1 flex-wrap">
        <button
          type="button"
          onClick={() => stepZoom(-0.25)}
          aria-label="Zoom out"
          className="p-1.5 rounded-md text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        {ZOOM_OPTIONS.map((opt) => (
          <button
            key={opt.value}
            type="button"
            onClick={() => onZoomChange(opt.value)}
            aria-pressed={zoomMode === opt.value}
            className={`px-2.5 py-1 rounded-md text-[12px] cursor-pointer transition-colors inline-flex items-center gap-1 ${
              zoomMode === opt.value
                ? "bg-neutral-100 text-neutral-900 font-semibold"
                : "text-neutral-500 hover:text-neutral-900 hover:bg-neutral-50"
            }`}
          >
            {opt.value === "fit" && <Maximize2 className="w-3 h-3" />}
            <span>{opt.label}</span>
          </button>
        ))}
        <button
          type="button"
          onClick={() => stepZoom(0.25)}
          aria-label="Zoom in"
          className="p-1.5 rounded-md text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 cursor-pointer"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

function ChartPreviewCard({ title, chartObj, interpretation, zoomMode }) {
  if (!chartObj?.dataUrl) return null;
  const isFit = zoomMode === "fit";
  const pxWidth = isFit ? undefined : Math.round(1200 * Number(zoomMode));

  return (
    <div className="border border-[var(--hw-neutral-200)] rounded-xl overflow-hidden bg-white">
      <div className="px-3.5 py-2 bg-[var(--hw-neutral-50)] border-b border-[var(--hw-neutral-200)]">
        <p className="text-[12.5px] font-bold text-[var(--hw-green-900)]">{title}</p>
        {interpretation && (
          <p className="text-[11.5px] text-[var(--hw-neutral-700)] mt-0.5">{interpretation}</p>
        )}
      </div>
      <div className="p-3 overflow-x-auto bg-white">
        <img
          src={chartObj.dataUrl}
          alt={chartObj.title || title}
          style={
            isFit
              ? { width: "100%", height: "auto", aspectRatio: `${chartObj.width} / ${chartObj.height}` }
              : { width: `${pxWidth}px`, maxWidth: "none", height: "auto", aspectRatio: `${chartObj.width} / ${chartObj.height}` }
          }
          className="block mx-auto border border-[var(--hw-neutral-100)] rounded-lg bg-white"
        />
      </div>
    </div>
  );
}

function ExcelSheetTabsPreview({ report, charts, zoomMode }) {
  const sheetNames = useMemo(() => {
    const list = [];
    if (report?.price) list.push("PRICE TRENDS");
    if (report?.arrival) list.push("ARRIVAL TRENDS");
    if (report?.production) list.push("SEASONAL PRODUCTION");
    return list;
  }, [report]);

  const [activeSheet, setActiveSheet] = useState(sheetNames[0] || "PRICE TRENDS");
  const interpretations = useMemo(() => buildChartInterpretations(report), [report]);

  useEffect(() => {
    if (sheetNames.length && !sheetNames.includes(activeSheet)) {
      setActiveSheet(sheetNames[0]);
    }
  }, [sheetNames, activeSheet]);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-1 overflow-x-auto pb-1 border-b border-[var(--hw-neutral-200)]">
        {sheetNames.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => setActiveSheet(name)}
            className={`px-3 py-1.5 rounded-t-lg text-[11.5px] font-semibold whitespace-nowrap cursor-pointer border border-b-0 transition-colors ${
              activeSheet === name
                ? "bg-[var(--hw-green-700)] text-white border-[var(--hw-green-700)]"
                : "bg-[var(--hw-neutral-100)] text-[var(--hw-neutral-700)] border-[var(--hw-neutral-200)] hover:bg-white"
            }`}
          >
            {name}
          </button>
        ))}
      </div>

      <div className="bg-white border border-[var(--hw-neutral-200)] rounded-xl p-3 sm:p-4 text-[12px] space-y-4">
        {activeSheet === "PRICE TRENDS" && report.price && (
          <div className="space-y-4">
            {report.price.status !== "available" ? (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {report.price.message}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Avg Prevailing</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      ₱{report.price.average_prevailing_price?.toFixed(2)}/{report.price.uom}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Min Observed</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      ₱{report.price.min_prevailing_price?.toFixed(2)} ({report.price.min_prevailing_date || "—"})
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Max Observed</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      ₱{report.price.max_prevailing_price?.toFixed(2)} ({report.price.max_prevailing_date || "—"})
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Observations</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.price.observation_count}
                    </span>
                  </div>
                </div>
                <ChartPreviewCard
                  title={`1. Historical Price Trend — ${report.price.commodity_name}${report.price.variety ? ` (${report.price.variety})` : ""}`}
                  chartObj={charts.priceTrend}
                  interpretation={interpretations.priceTrend}
                  zoomMode={zoomMode}
                />
                {report.price.forecast && (
                  report.price.forecast.status === "available" && charts.priceForecast?.dataUrl ? (
                    <ChartPreviewCard
                      title={`2. Forecasted Price — ${report.price.commodity_name}${report.price.variety ? ` (${report.price.variety})` : ""}`}
                      chartObj={charts.priceForecast}
                      interpretation={interpretations.priceForecast}
                      zoomMode={zoomMode}
                    />
                  ) : (
                    <div className="text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3 text-[12px]">
                      <span className="font-semibold">Forecasted Price:</span>{" "}
                      {report.price.forecast.message || "No compatible forecast available."}
                    </div>
                  )
                )}
                <ChartPreviewCard
                  title={`${report.price.forecast ? "3" : "2"}. Historical Average Price (${report.price.frequency.toUpperCase()}) — ${report.price.commodity_name}`}
                  chartObj={charts.priceAvg}
                  interpretation={interpretations.priceAvg}
                  zoomMode={zoomMode}
                />
              </>
            )}
          </div>
        )}

        {activeSheet === "ARRIVAL TRENDS" && report.arrival && (
          <div className="space-y-4">
            {report.arrival.status !== "available" ? (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {report.arrival.message}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Combined Total</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {Number(report.arrival.combined_total_kg || 0).toLocaleString("en-US")} kg
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Farm Source</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {Number(report.arrival.farm_source_total_kg || 0).toLocaleString("en-US")} kg ({report.arrival.farm_source_pct?.toFixed(1) ?? "—"}%)
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Other Sources</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {Number(report.arrival.other_source_total_kg || 0).toLocaleString("en-US")} kg ({report.arrival.other_source_pct?.toFixed(1) ?? "—"}%)
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Records</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.arrival.record_count}
                    </span>
                  </div>
                </div>
                <ChartPreviewCard
                  title={`1. Historical Arrival Volume Trend — ${report.arrival.commodity_name}${report.arrival.aggregate_varieties ? "" : ` (${report.arrival.variety_scope})`}`}
                  chartObj={charts.arrivalTrend}
                  interpretation={interpretations.arrivalTrend}
                  zoomMode={zoomMode}
                />
                <ChartPreviewCard
                  title={`2. Arrival Volume Sources Distribution — ${report.arrival.commodity_name}${report.arrival.aggregate_varieties ? "" : ` (${report.arrival.variety_scope})`}`}
                  chartObj={charts.arrivalSources}
                  interpretation={interpretations.arrivalSources}
                  zoomMode={zoomMode}
                />
              </>
            )}
          </div>
        )}

        {activeSheet === "SEASONAL PRODUCTION" && report.production && (
          <div className="space-y-4">
            {report.production.status !== "available" ? (
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-3">
                {report.production.message}
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11.5px]">
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Grand Avg Quarterly</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.production.grand_average_quarterly_mt?.toFixed(2) ?? "—"} MT
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Period Avg Quarterly</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.production.average_quarterly_production_mt?.toFixed(2) ?? "—"} MT
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Peak Quarter</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.production.peak_quarter || "—"}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)]">
                    <span className="text-[var(--hw-neutral-500)] block">Lean Quarter</span>
                    <span className="font-bold text-[var(--hw-neutral-900)]">
                      {report.production.lean_quarter || "—"}
                    </span>
                  </div>
                </div>
                <ChartPreviewCard
                  title={`1. Historical Quarterly Production — ${report.production.commodity_name}`}
                  chartObj={charts.prodQuarterly}
                  interpretation={interpretations.prodQuarterly}
                  zoomMode={zoomMode}
                />
                <ChartPreviewCard
                  title={`2. Historical Seasonal Production Pattern — ${report.production.commodity_name}`}
                  chartObj={charts.prodSeasonalPattern}
                  interpretation={interpretations.prodSeasonalPattern}
                  zoomMode={zoomMode}
                />
                <ChartPreviewCard
                  title={`3. Major Production Sources — ${report.production.commodity_name}`}
                  chartObj={charts.prodSources}
                  interpretation={interpretations.prodSources}
                  zoomMode={zoomMode}
                />
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DFTCTrendReportPreview({ config, onBack }) {
  const [activeFormat, setActiveFormat] = useState(config?.exportFormat || "PDF");
  const [orientation, setOrientation] = useState(config?.pdfOrientation || "landscape");
  const [zoomMode, setZoomMode] = useState("fit");
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState(null);
  const [renderState, setRenderState] = useState({
    reportRef: null,
    placement: null,
    charts: {},
    pdfBlobUrl: null,
  });

  const chartCacheRef = useRef({});
  const pdfUrlCacheRef = useRef({});

  const { data: report, isLoading, isError, error } = useQuery({
    queryKey: ["dftc-market-trend-report-snapshot", config?.queryParams],
    queryFn: () => dftcApi.getMarketTrendReport(config.queryParams),
    enabled: Boolean(config?.queryParams),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });

  const activePlacement = activeFormat === "PDF" ? orientation : "excel";
  const isRenderingPreview = Boolean(
    report && (renderState.reportRef !== report || renderState.placement !== activePlacement)
  );
  const activeCharts = renderState.reportRef === report ? renderState.charts : {};
  const pdfBlobUrl =
    renderState.reportRef === report && renderState.placement === activePlacement
      ? renderState.pdfBlobUrl
      : null;

  // Clear caches if snapshot changes and revoke old PDF URLs on unmount
  useEffect(() => {
    chartCacheRef.current = {};
    Object.values(pdfUrlCacheRef.current).forEach((u) => {
      if (u) URL.revokeObjectURL(u);
    });
    pdfUrlCacheRef.current = {};
  }, [report]);

  useEffect(() => {
    return () => {
      Object.values(pdfUrlCacheRef.current).forEach((u) => {
        if (u) URL.revokeObjectURL(u);
      });
      pdfUrlCacheRef.current = {};
    };
  }, []);

  // Non-blocking, cached chart + PDF rendering for only the active format/orientation
  useEffect(() => {
    if (!report) return;
    let cancelled = false;
    const placement = activePlacement;
    const cachedCharts = chartCacheRef.current[placement];
    const cachedPdfUrl = activeFormat === "PDF" ? pdfUrlCacheRef.current[orientation] : null;

    if (cachedCharts && (activeFormat !== "PDF" || cachedPdfUrl !== undefined)) {
      setRenderState({
        reportRef: report,
        placement,
        charts: cachedCharts,
        pdfBlobUrl: cachedPdfUrl || null,
      });
      return;
    }

    (async () => {
      try {
        const charts =
          cachedCharts ||
          (await generateTrendReportChartsAsync(report, placement, () => cancelled));
        if (cancelled || !charts) return;
        chartCacheRef.current[placement] = charts;

        let nextPdfUrl = null;
        if (activeFormat === "PDF") {
          await new Promise((r) => setTimeout(r, 0));
          if (cancelled) return;
          try {
            const doc = buildMarketTrendPdf(report, charts, { orientation });
            const blob = doc.output("blob");
            nextPdfUrl = URL.createObjectURL(blob);
          } catch {
            nextPdfUrl = null;
          }
          pdfUrlCacheRef.current[orientation] = nextPdfUrl;
        }

        if (!cancelled) {
          setRenderState({
            reportRef: report,
            placement,
            charts,
            pdfBlobUrl: nextPdfUrl,
          });
        }
      } catch {
        if (!cancelled) {
          setRenderState({
            reportRef: report,
            placement,
            charts: {},
            pdfBlobUrl: null,
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [report, activeFormat, orientation, activePlacement]);

  const handleDownload = async () => {
    if (!report) return;
    setIsDownloading(true);
    setDownloadError(null);
    try {
      const placement = activeFormat === "PDF" ? orientation : "excel";
      let charts = chartCacheRef.current[placement];
      if (!charts) {
        charts = await generateTrendReportChartsAsync(report, placement);
        chartCacheRef.current[placement] = charts;
      }
      if (activeFormat === "PDF") {
        const doc = buildMarketTrendPdf(report, charts, { orientation });
        doc.save(buildTrendReportFilename(report, "pdf"));
      } else {
        const { buildMarketTrendWorkbook } = await import("../utils/trendReportExcel");
        const wb = await buildMarketTrendWorkbook(report, charts);
        const buffer = await wb.xlsx.writeBuffer();
        const blob = new Blob([buffer], {
          type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = buildTrendReportFilename(report, "xlsx");
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      }
    } catch (err) {
      setDownloadError(err?.message || "Failed to generate report file.");
    } finally {
      setIsDownloading(false);
    }
  };

  const metaFields = report
    ? [
        ["Commodity", report.commodity_name],
        [
          "Categories",
          (report.sections || [])
            .map((s) => (s === "price" ? "Price" : s === "arrival" ? "Arrival" : "Production"))
            .join(", "),
        ],
        ["Generated By", report.generated_by || "DFTC Staff"],
        ["Generated At", report.generated_at ? String(report.generated_at).slice(0, 19).replace("T", " ") : "—"],
      ]
    : [];

  const pdfViewerSrc = pdfBlobUrl
    ? `${pdfBlobUrl}#${zoomMode === "fit" ? "view=FitH" : `zoom=${Math.round(Number(zoomMode) * 100)}`}`
    : null;

  return (
    <div className="fixed inset-0 z-50 bg-[var(--hw-neutral-50)] overflow-y-auto">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-4">
        <DFTCReportShell
          title={`Market Trends Report Preview${report?.commodity_name ? ` — ${report.commodity_name}` : ""}`}
          subtitle="Davao Food Terminal Complex (DFTC) — Visualization-Focused Market Trends Report"
          onClose={onBack}
          metaFields={metaFields}
          formats={["PDF", "Excel"]}
          format={activeFormat}
          onFormatChange={setActiveFormat}
          showOrientation={activeFormat === "PDF"}
          orientation={orientation}
          onOrientationChange={setOrientation}
          isGenerating={isDownloading}
          isError={Boolean(downloadError || isError)}
          errorLabel={downloadError || error?.message || "Report File"}
          onRetryDownload={handleDownload}
          onDownload={handleDownload}
          downloadLabel={activeFormat === "PDF" ? "Download PDF" : "Download Excel (.xlsx)"}
        >
          {isLoading ? (
            <div className="flex flex-col items-center justify-center py-20 gap-3 text-[var(--hw-neutral-600)]">
              <Loader2 className="w-7 h-7 animate-spin text-[var(--hw-green-700)]" />
              <p className="text-[13px] font-medium">Compiling Market Trends report snapshot…</p>
            </div>
          ) : isError || !report ? (
            <div className="flex flex-col items-center justify-center py-16 gap-2 text-red-700">
              <AlertCircle className="w-7 h-7" />
              <p className="text-[13px] font-semibold">Unable to generate report snapshot.</p>
              <p className="text-[12px] text-[var(--hw-neutral-600)]">
                {error?.message || "Please adjust your filters and try again."}
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <ZoomToolbar zoomMode={zoomMode} onZoomChange={setZoomMode} />
              {isRenderingPreview ? (
                <div className="flex flex-col items-center justify-center py-24 gap-3 rounded-xl border border-[var(--hw-neutral-200)] bg-white text-[var(--hw-neutral-600)]">
                  <Loader2 className="w-7 h-7 animate-spin text-[var(--hw-green-700)]" />
                  <p className="text-[13px] font-medium">
                    {activeFormat === "PDF"
                      ? "Rendering PDF report preview…"
                      : "Rendering Excel visualization preview…"}
                  </p>
                </div>
              ) : activeFormat === "PDF" ? (
                pdfViewerSrc ? (
                  <iframe
                    key={pdfViewerSrc}
                    title="Market Trends PDF Preview"
                    src={pdfViewerSrc}
                    className="w-full h-[74vh] min-h-[540px] rounded-xl border border-[var(--hw-neutral-200)] bg-white"
                  />
                ) : (
                  <ExcelSheetTabsPreview report={report} charts={activeCharts} zoomMode={zoomMode} />
                )
              ) : (
                <ExcelSheetTabsPreview report={report} charts={activeCharts} zoomMode={zoomMode} />
              )}
            </div>
          )}
        </DFTCReportShell>
      </div>
    </div>
  );
}

export default DFTCTrendReportPreview;
