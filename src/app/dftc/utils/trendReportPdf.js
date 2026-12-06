import { jsPDF } from "jspdf";

const BRAND_GREEN = [27, 71, 2]; // #1b4702
const ZEBRA_BG = [249, 250, 251];
const BORDER_COLOR = [209, 213, 219];
const TEXT_DARK = [17, 24, 39];
const TEXT_MUTED = [75, 85, 99];

function safeSlug(val) {
  return String(val || "")
    .trim()
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "Report";
}

export function buildTrendReportFilename(report, ext = "pdf") {
  const comm = safeSlug(report?.commodity_name || "Commodity");
  const sections = (report?.sections || []).map((s) =>
    s === "price" ? "Price" : s === "arrival" ? "Arrival" : "Production"
  );
  const secSlug = sections.join("-") || "Trends";

  let periodSlug = "All";
  const isProdOnly =
    report?.sections?.length === 1 && report.sections[0] === "production";
  if (isProdOnly && report?.production?.covered_year_from && report?.production?.covered_year_to) {
    periodSlug = `${report.production.covered_year_from}-to-${report.production.covered_year_to}`;
  } else if (report?.requested_date_from && report?.requested_date_to) {
    periodSlug = `${report.requested_date_from}_to_${report.requested_date_to}`;
  } else if (report?.price?.covered_from && report?.price?.covered_to) {
    periodSlug = `${report.price.covered_from}_to_${report.price.covered_to}`;
  } else if (report?.arrival?.covered_from && report?.arrival?.covered_to) {
    periodSlug = `${report.arrival.covered_from}_to_${report.arrival.covered_to}`;
  }

  return `DFTC_Market_Trends_${comm}_${secSlug}_${periodSlug}.${ext}`;
}

function fmtNum(v, decimals = 2) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtPhp(v) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return `PHP ${fmtNum(v, 2)}`;
}

function fmtPct(v, signed = true) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  const n = Number(v);
  if (signed && n > 0) return `+${n.toFixed(2)}%`;
  return `${n.toFixed(2)}%`;
}

function fmtGeneratedAt(iso) {
  if (!iso) return "";
  try {
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return String(iso);
    return (
      dt.toLocaleString("en-PH", {
        timeZone: "Asia/Manila",
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
      }) + " PHT"
    );
  } catch {
    return String(iso);
  }
}

export function buildChartInterpretations(report) {
  const out = {};
  if (report?.price?.status === "available") {
    const p = report.price;
    const netTxt =
      p.period_net_change != null
        ? `Net change over the covered period was ${p.period_net_change > 0 ? "+" : ""}${fmtPhp(p.period_net_change)} (${fmtPct(p.period_net_change_pct)}).`
        : "Only one observation was recorded in the covered period.";
    out.priceTrend = `Prevailing prices averaged ${fmtPhp(p.average_prevailing_price)}/${p.uom} across ${p.observation_count} observations, ranging from ${fmtPhp(p.min_prevailing_price)} (${p.min_prevailing_date || "—"}) to ${fmtPhp(p.max_prevailing_price)} (${p.max_prevailing_date || "—"}). ${netTxt}`;

    const validSummaries = (p.period_summaries || []).filter((s) => s.average_price != null);
    if (validSummaries.length) {
      const peakP = validSummaries.reduce((a, b) => (b.average_price > a.average_price ? b : a));
      const lowP = validSummaries.reduce((a, b) => (b.average_price < a.average_price ? b : a));
      const freqLabel =
        p.frequency === "annual"
          ? "annual"
          : p.frequency === "quarterly"
            ? "quarterly"
            : p.frequency === "monthly"
              ? "monthly"
              : "weekly";
      out.priceAvg = `Aggregated at ${freqLabel} frequency across ${validSummaries.length} active period(s). Highest average was ${fmtPhp(peakP.average_price)} (${peakP.label}) and lowest was ${fmtPhp(lowP.average_price)} (${lowP.label}).`;
    } else {
      out.priceAvg = "Period averages reflect direct observation-weighted prevailing prices without interpolation across missing dates.";
    }

    if (p.forecast?.status === "available" && p.forecast.points?.length) {
      const fc = p.forecast;
      const firstPt = fc.points[0];
      const lastPt = fc.points[fc.points.length - 1];
      const pctTxt = fc.percent_change != null ? ` (${fmtPct(fc.percent_change)})` : "";
      const trendTxt = fc.trend ? ` Projected direction: ${fc.trend}${pctTxt}.` : "";
      out.priceForecast = `XGBoost ${fc.horizon_days || fc.points.length}-day forecast from cutoff ${fc.cutoff_date || "—"} projects prices from ${fmtPhp(firstPt.forecast_midpoint)} (${firstPt.forecast_date}) to ${fmtPhp(lastPt.forecast_midpoint)}/${p.uom} (${lastPt.forecast_date}).${trendTxt}`;
    }
  }

  if (report?.arrival?.status === "available") {
    const a = report.arrival;
    const peakRec = (a.records || []).reduce(
      (best, cur) => (!best || cur.combined_total_kg > best.combined_total_kg ? cur : best),
      null
    );
    const peakTxt = peakRec
      ? ` Peak recorded entry was ${fmtNum(peakRec.combined_total_kg, 2)} kg on ${peakRec.arrival_date}.`
      : "";
    const overlapTxt = a.overlap_warning ? ` Note: ${a.overlap_warning}` : "";
    out.arrivalTrend = `Combined arrival volume totaled ${fmtNum(a.combined_total_kg, 2)} kg across ${a.record_count} record(s).${peakTxt}${overlapTxt}`;

    const locsTxt = a.recorded_other_source_locations?.length
      ? ` Recorded other-source origins: ${a.recorded_other_source_locations.join(", ")}.`
      : "";
    out.arrivalSources = `Farm Source contributed ${fmtNum(a.farm_source_total_kg, 2)} kg (${a.farm_source_pct?.toFixed(2) ?? "—"}%) while Other Sources contributed ${fmtNum(a.other_source_total_kg, 2)} kg (${a.other_source_pct?.toFixed(2) ?? "—"}%).${locsTxt}`;
  }

  if (report?.production?.status === "available") {
    const sp = report.production;
    const incTxt = sp.incomplete_years?.length
      ? ` Incomplete reporting periods: ${sp.incomplete_years.join("; ")}.`
      : "";
    out.prodQuarterly = `Quarterly production across ${sp.valid_record_count} observation(s) (${sp.covered_year_from}–${sp.covered_year_to}) averaged ${fmtNum(sp.average_quarterly_production_mt, 2)} MT per quarter.${incTxt}`;
    out.prodSeasonalPattern = `Historical PSA baseline averages ${fmtNum(sp.grand_average_quarterly_mt, 2)} MT/quarter, peaking in ${sp.peak_quarter || "—"} and reaching its leanest output in ${sp.lean_quarter || "—"}.`;
    const topSrc = (sp.source_areas || [])[0];
    const topTxt = topSrc
      ? ` Leading contributor is ${topSrc.name} with ${fmtNum(topSrc.total_production_mt, 2)} MT (${topSrc.value.toFixed(2)}%).`
      : "";
    out.prodSources = `Regional distribution reflects PSA OpenSTAT provincial production records across ${sp.source_areas?.length || 0} recorded area(s).${topTxt}`;
  }

  return out;
}

/**
 * Build a visualization-focused A4 jsPDF document:
 * - One major visualization per page (65–75% of usable page area in A4 Landscape)
 * - Compact institutional header, title, metadata, essential KPIs, chart, and interpretation per page
 */
export function buildMarketTrendPdf(
  report,
  charts = {},
  { orientation = "landscape" } = {}
) {
  const isPortrait = orientation === "portrait";
  const doc = new jsPDF({
    orientation: isPortrait ? "portrait" : "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const marginX = 11;
  const marginTop = 10;
  const contentW = pageW - marginX * 2;
  const interpretations = buildChartInterpretations(report);

  let pageStarted = false;
  const startPage = () => {
    if (pageStarted) doc.addPage();
    pageStarted = true;
    return marginTop;
  };

  const drawPageChrome = (y, categoryBadge, vizTitle, metaLine, kpis = []) => {
    // Clean title row with subtle category label (no green banner)
    doc.setTextColor(...TEXT_DARK);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.text(vizTitle, marginX, y + 3.5);

    doc.setTextColor(...BRAND_GREEN);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(categoryBadge, marginX + contentW, y + 3.5, { align: "right" });
    y += 7;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(...TEXT_MUTED);
    const metaLines = doc.splitTextToSize(metaLine, contentW).slice(0, 2);
    doc.text(metaLines, marginX, y);
    y += metaLines.length * 3.5 + 1;

    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.25);
    doc.line(marginX, y, marginX + contentW, y);
    y += 3;

    // Compact single-row KPI strip (10.5 mm)
    if (kpis.length > 0) {
      const cols = Math.min(4, kpis.length);
      const gap = 2.5;
      const boxW = (contentW - gap * (cols - 1)) / cols;
      const boxH = 10.5;
      kpis.slice(0, 4).forEach((item, idx) => {
        const bx = marginX + idx * (boxW + gap);
        doc.setFillColor(...ZEBRA_BG);
        doc.setDrawColor(...BORDER_COLOR);
        doc.setLineWidth(0.2);
        doc.rect(bx, y, boxW, boxH, "FD");
        doc.setTextColor(...TEXT_MUTED);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(6.5);
        doc.text(String(item.label).toUpperCase(), bx + 2, y + 3.5);
        doc.setTextColor(...TEXT_DARK);
        doc.setFont("helvetica", "bold");
        doc.setFontSize(8.8);
        doc.text(String(item.value ?? "—"), bx + 2, y + 8.2);
        if (item.sub) {
          doc.setFont("helvetica", "normal");
          doc.setFontSize(6.5);
          doc.setTextColor(...TEXT_MUTED);
          doc.text(String(item.sub), bx + boxW - 2, y + 8.2, { align: "right" });
        }
      });
      y += boxH + 2.5;
    }

    return y;
  };

  const drawVisualizationPage = ({ categoryBadge, vizTitle, metaLine, kpis, chartObj, interpretation }) => {
    if (!chartObj?.dataUrl) return;
    let y = startPage();
    y = drawPageChrome(y, categoryBadge, vizTitle, metaLine, kpis);

    const footerReserve = 10;
    const interpReserve = interpretation ? 15 : 2;
    const availH = pageH - footerReserve - interpReserve - y;
    const aspect = chartObj.height / chartObj.width;

    // Target 265-275 mm width and 115-135 mm height in Landscape (approx 65-75% of usable area)
    const maxChartW = isPortrait ? contentW : Math.min(contentW, 273);
    const maxChartH = isPortrait ? Math.min(availH, 138) : Math.min(availH, 131);
    let imgW = maxChartW;
    let imgH = imgW * aspect;
    if (imgH > maxChartH) {
      imgH = maxChartH;
      imgW = imgH / aspect;
    }

    const imgX = marginX + (contentW - imgW) / 2;
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.25);
    doc.rect(marginX, y, contentW, imgH + 1.5, "S");
    doc.addImage(chartObj.dataUrl, "PNG", imgX, y + 0.75, imgW, imgH);
    y += imgH + 3.5;

    if (interpretation) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(...TEXT_DARK);
      const lines = doc.splitTextToSize(interpretation, contentW - 8).slice(0, 3);
      const boxH = Math.max(8.5, lines.length * 3.8 + 3.5);
      doc.setFillColor(...ZEBRA_BG);
      doc.setDrawColor(...BORDER_COLOR);
      doc.setLineWidth(0.2);
      doc.rect(marginX, y, contentW, boxH, "FD");
      doc.text(lines, marginX + 4, y + 4.5);
    }
  };

  const drawUnavailablePage = (categoryBadge, title, metaLine, message) => {
    let y = startPage();
    y = drawPageChrome(y, categoryBadge, title, metaLine, []);
    doc.setFillColor(254, 249, 195);
    doc.setDrawColor(234, 179, 8);
    doc.setLineWidth(0.3);
    const lines = doc.splitTextToSize(message || "No records available for the selected covered period.", contentW - 8);
    const boxH = Math.max(14, lines.length * 4.5 + 8);
    doc.rect(marginX, y + 4, contentW, boxH, "FD");
    doc.setTextColor(113, 63, 18);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9.5);
    doc.text(lines, marginX + 4, y + 10);
  };

  // ── 1. Price Trends Pages ─────────────────────────────────────────────────
  if (report.price) {
    const p = report.price;
    const varLabel = p.variety ? ` (${p.variety})` : "";
    const meta = `Commodity: ${p.commodity_name}${varLabel}  ·  Market: ${p.market}  ·  Price Type: ${p.price_type}  ·  Covered: ${p.covered_from || "—"} to ${p.covered_to || "—"}`;
    if (p.status !== "available") {
      drawUnavailablePage("PRICE TRENDS", `Price Trends — ${p.commodity_name}${varLabel}`, meta, p.message);
    } else {
      const kpis = [
        { label: "Avg Prevailing", value: `${fmtPhp(p.average_prevailing_price)}/${p.uom}`, sub: `${p.observation_count} obs` },
        { label: "Min Observed", value: fmtPhp(p.min_prevailing_price), sub: p.min_prevailing_date || "" },
        { label: "Max Observed", value: fmtPhp(p.max_prevailing_price), sub: p.max_prevailing_date || "" },
        {
          label: "Latest / Net Change",
          value: fmtPhp(p.latest_prevailing_price),
          sub: p.period_net_change_pct != null ? fmtPct(p.period_net_change_pct) : p.latest_prevailing_date || "",
        },
      ];
      drawVisualizationPage({
        categoryBadge: "PRICE TRENDS",
        vizTitle: `Historical Price Trend — ${p.commodity_name}${varLabel}`,
        metaLine: meta,
        kpis,
        chartObj: charts.priceTrend,
        interpretation: interpretations.priceTrend,
      });

      if (p.forecast) {
        const fc = p.forecast;
        const fcTitle = `Forecasted Price — ${p.commodity_name}${varLabel}`;
        if (fc.status === "available" && charts.priceForecast?.dataUrl) {
          const fcMeta = `Commodity: ${p.commodity_name}${varLabel}  ·  Market: ${p.market}  ·  Price Type: ${p.price_type}  ·  Forecast Coverage: ${fc.forecast_from || "—"} to ${fc.forecast_to || "—"}  ·  Generated: ${fmtGeneratedAt(fc.generated_at) || "—"}`;
          const lastFcPt = fc.points[fc.points.length - 1];
          const fcKpis = [
            { label: "Forecast Cutoff", value: fc.cutoff_date || "—", sub: "Last observed" },
            { label: "Forecast Horizon", value: `${fc.horizon_days || fc.points.length} days`, sub: "XGBoost" },
            { label: "Projected End Price", value: lastFcPt ? `${fmtPhp(lastFcPt.forecast_midpoint)}/${p.uom}` : "—", sub: lastFcPt?.forecast_date || "" },
            { label: "Projected Change", value: fc.percent_change != null ? fmtPct(fc.percent_change) : "—", sub: fc.trend || "" },
          ];
          drawVisualizationPage({
            categoryBadge: "FORECASTED PRICE",
            vizTitle: fcTitle,
            metaLine: fcMeta,
            kpis: fcKpis,
            chartObj: charts.priceForecast,
            interpretation: interpretations.priceForecast,
          });
        } else {
          drawUnavailablePage(
            "FORECASTED PRICE",
            fcTitle,
            meta,
            fc.message || `No compatible XGBoost price forecast is available for ${p.commodity_name}${varLabel} at ${p.market} (${p.price_type}).`
          );
        }
      }

      drawVisualizationPage({
        categoryBadge: "PRICE TRENDS",
        vizTitle: `Historical Average Price (${p.frequency.toUpperCase()}) — ${p.commodity_name}${varLabel}`,
        metaLine: `${meta}  ·  Aggregation: ${p.frequency.toUpperCase()}`,
        kpis,
        chartObj: charts.priceAvg,
        interpretation: interpretations.priceAvg,
      });
    }
  }

  // ── 2. Arrival Volume Trends Pages ────────────────────────────────────────
  if (report.arrival) {
    const a = report.arrival;
    const titleSuffix = a.aggregate_varieties ? "" : ` (${a.variety_scope})`;
    const meta = `Commodity: ${a.commodity_name}  ·  Varieties: ${a.variety_scope}  ·  Covered: ${a.covered_from || "—"} to ${a.covered_to || "—"}  ·  Unit: ${a.unit}`;
    if (a.status !== "available") {
      drawUnavailablePage("ARRIVAL VOLUME", `Arrival Volume Trends — ${a.commodity_name}${titleSuffix}`, meta, a.message);
    } else {
      const kpis = [
        { label: "Combined Total", value: `${fmtNum(a.combined_total_kg, 2)} kg`, sub: `${a.record_count} records` },
        { label: "Farm Source", value: `${fmtNum(a.farm_source_total_kg, 2)} kg`, sub: a.farm_source_pct != null ? `${a.farm_source_pct.toFixed(2)}%` : "" },
        { label: "Other Sources", value: `${fmtNum(a.other_source_total_kg, 2)} kg`, sub: a.other_source_pct != null ? `${a.other_source_pct.toFixed(2)}%` : "" },
        { label: "Other Locations", value: `${a.recorded_other_source_locations?.length || 0} area(s)`, sub: "" },
      ];
      drawVisualizationPage({
        categoryBadge: "ARRIVAL VOLUME",
        vizTitle: `Historical Arrival Volume Trend — ${a.commodity_name}${titleSuffix}`,
        metaLine: meta,
        kpis,
        chartObj: charts.arrivalTrend,
        interpretation: interpretations.arrivalTrend,
      });
      drawVisualizationPage({
        categoryBadge: "ARRIVAL VOLUME",
        vizTitle: `Arrival Volume Sources Distribution — ${a.commodity_name}${titleSuffix}`,
        metaLine: meta,
        kpis,
        chartObj: charts.arrivalSources,
        interpretation: interpretations.arrivalSources,
      });
    }
  }

  // ── 3. Seasonal Production Pages ──────────────────────────────────────────
  if (report.production) {
    const sp = report.production;
    const meta = `Commodity: ${sp.commodity_name}  ·  Source: ${sp.source}  ·  Covered Years: ${sp.covered_year_from || "—"}–${sp.covered_year_to || "—"}  ·  Coverage: ${sp.geographic_scope}`;
    const baselineSpan =
      sp.baseline_year_from && sp.baseline_year_to
        ? `${sp.baseline_year_from}–${sp.baseline_year_to}`
        : `${sp.covered_year_from || "—"}–${sp.covered_year_to || "—"}`;
    const baselineMeta = `Commodity: ${sp.commodity_name}  ·  Source: ${sp.source}  ·  Established PSA Baseline: ${baselineSpan}  ·  Coverage: ${sp.geographic_scope}`;
    if (sp.status !== "available") {
      drawUnavailablePage("SEASONAL PRODUCTION", `Seasonal Production — ${sp.commodity_name}`, meta, sp.message);
    } else {
      const kpis = [
        { label: "Grand Avg Quarterly", value: `${fmtNum(sp.grand_average_quarterly_mt, 2)} MT`, sub: `Baseline (${baselineSpan})` },
        { label: "Period Avg Quarterly", value: `${fmtNum(sp.average_quarterly_production_mt, 2)} MT`, sub: `${sp.valid_record_count} quarters` },
        { label: "Peak Quarter", value: sp.peak_quarter || "—", sub: "Baseline" },
        { label: "Lean Quarter", value: sp.lean_quarter || "—", sub: "Baseline" },
      ];
      drawVisualizationPage({
        categoryBadge: "SEASONAL PRODUCTION",
        vizTitle: `Historical Quarterly Production — ${sp.commodity_name}`,
        metaLine: meta,
        kpis,
        chartObj: charts.prodQuarterly,
        interpretation: interpretations.prodQuarterly,
      });
      drawVisualizationPage({
        categoryBadge: "SEASONAL BASELINE",
        vizTitle: `Historical Seasonal Production Pattern (PSA Baseline) — ${sp.commodity_name}`,
        metaLine: baselineMeta,
        kpis,
        chartObj: charts.prodSeasonalPattern,
        interpretation: interpretations.prodSeasonalPattern,
      });
      drawVisualizationPage({
        categoryBadge: "SEASONAL PRODUCTION",
        vizTitle: `Major Production Sources — ${sp.commodity_name}`,
        metaLine: meta,
        kpis,
        chartObj: charts.prodSources,
        interpretation: interpretations.prodSources,
      });
    }
  }

  // ── Two-Pass Page Footers ─────────────────────────────────────────────────
  const totalPages = doc.getNumberOfPages();
  const genText = `Generated on ${fmtGeneratedAt(report.generated_at)} · Generated by ${report.generated_by || "DFTC Staff"}`;
  for (let pNum = 1; pNum <= totalPages; pNum++) {
    doc.setPage(pNum);
    doc.setDrawColor(...BORDER_COLOR);
    doc.setLineWidth(0.2);
    doc.line(marginX, pageH - 8.5, marginX + contentW, pageH - 8.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(genText, marginX, pageH - 4.8);
    doc.text(`Page ${pNum} of ${totalPages}`, marginX + contentW, pageH - 4.8, { align: "right" });
  }

  return doc;
}
