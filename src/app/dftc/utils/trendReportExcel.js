import ExcelJS from "exceljs";
import { buildChartInterpretations } from "./trendReportPdf.js";

const FILL_DARK_GREEN = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1B4702" } };
const FILL_SUB = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3F4F6" } };
const FILL_WARN = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF9C3" } };
const FILL_INTERP = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF9FAFB" } };
const THIN_BORDER = {
  top: { style: "thin", color: { argb: "FFD1D5DB" } },
  bottom: { style: "thin", color: { argb: "FFD1D5DB" } },
  left: { style: "thin", color: { argb: "FFD1D5DB" } },
  right: { style: "thin", color: { argb: "FFD1D5DB" } },
};

const COL_COUNT = 10; // A..J (~1250 px wide at width 17)
const CHART_DISPLAY_W = 1200;
const CHART_DISPLAY_H = 680;
const EXCEL_ROW_HEIGHT_PT = 18; // ~24 px per row
const CHART_ROWS_SPAN = Math.ceil(CHART_DISPLAY_H / 24) + 1;

function applyInstitutionalBanner(ws, title, subtitle) {
  ws.columns = Array.from({ length: COL_COUNT }, () => ({ width: 17 }));

  ws.mergeCells(1, 1, 1, COL_COUNT);
  const c1 = ws.getCell(1, 1);
  c1.value = "CITY AGRICULTURIST'S OFFICE — DAVAO CITY | ADSD · DAVAO FOOD TERMINAL COMPLEX (DFTC)";
  c1.font = { name: "Tahoma", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
  c1.fill = FILL_DARK_GREEN;
  c1.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 24;

  ws.mergeCells(2, 1, 2, COL_COUNT);
  const c2 = ws.getCell(2, 1);
  c2.value = title;
  c2.font = { name: "Tahoma", size: 12, bold: true, color: { argb: "FF111827" } };
  c2.fill = FILL_SUB;
  c2.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 22;

  ws.mergeCells(3, 1, 3, COL_COUNT);
  const c3 = ws.getCell(3, 1);
  c3.value = subtitle;
  c3.font = { name: "Tahoma", size: 9.5, color: { argb: "FF4B5563" } };
  c3.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(3).height = 18;
}

function writeKpiRow(ws, rowIdx, items) {
  const row = ws.getRow(rowIdx);
  row.height = 22;
  // 4 pairs across 10 cols: (1-2), (3-5), (6-8), (9-10)
  const spans = [
    [1, 2],
    [3, 5],
    [6, 8],
    [9, 10],
  ];
  items.slice(0, 4).forEach((item, idx) => {
    const [cStart, cEnd] = spans[idx];
    if (cEnd > cStart) ws.mergeCells(rowIdx, cStart, rowIdx, cEnd);
    const cell = row.getCell(cStart);
    cell.value = `${item.label}: ${item.value}`;
    cell.font = { name: "Tahoma", size: 9.5, bold: true, color: { argb: "FF111827" } };
    cell.fill = FILL_INTERP;
    cell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
    for (let c = cStart; c <= cEnd; c++) row.getCell(c).border = THIN_BORDER;
  });
}

function addVerticalChartBlock(wb, ws, startRow, title, chartObj, interpretation, addPageBreakBefore = false) {
  if (!chartObj?.dataUrl || !String(chartObj.dataUrl).startsWith("data:image/png;base64,")) {
    return startRow;
  }

  let r = startRow;
  if (addPageBreakBefore && r > 6) {
    ws.getRow(r - 1).addPageBreak();
  }

  // Chart section title
  ws.mergeCells(r, 1, r, COL_COUNT);
  const hdrCell = ws.getCell(r, 1);
  hdrCell.value = title;
  hdrCell.font = { name: "Tahoma", size: 11, bold: true, color: { argb: "FF1B4702" } };
  hdrCell.fill = FILL_SUB;
  hdrCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  for (let c = 1; c <= COL_COUNT; c++) ws.getRow(r).getCell(c).border = THIN_BORDER;
  ws.getRow(r).height = 22;
  r += 1;

  // Short data-driven interpretation
  if (interpretation) {
    ws.mergeCells(r, 1, r, COL_COUNT);
    const intCell = ws.getCell(r, 1);
    intCell.value = interpretation;
    intCell.font = { name: "Tahoma", size: 9.5, color: { argb: "FF374151" } };
    intCell.fill = FILL_INTERP;
    intCell.alignment = { vertical: "middle", horizontal: "left", wrapText: true, indent: 1 };
    for (let c = 1; c <= COL_COUNT; c++) ws.getRow(r).getCell(c).border = THIN_BORDER;
    ws.getRow(r).height = Math.max(22, Math.ceil(interpretation.length / 130) * 16 + 6);
    r += 1;
  }

  // Reserve explicit row heights for the 1200x680 image
  const imgAnchorRow = r - 1; // 0-indexed row for ExcelJS tl
  for (let i = 0; i < CHART_ROWS_SPAN; i++) {
    ws.getRow(r + i).height = EXCEL_ROW_HEIGHT_PT;
  }

  const imgId = wb.addImage({
    base64: chartObj.dataUrl,
    extension: "png",
  });
  ws.addImage(imgId, {
    tl: { col: 0, row: imgAnchorRow },
    ext: { width: CHART_DISPLAY_W, height: CHART_DISPLAY_H },
  });

  return r + CHART_ROWS_SPAN + 1;
}

function configurePrintSetup(ws, lastRow) {
  ws.pageSetup = {
    paperSize: 9, // A4
    orientation: "landscape",
    fitToPage: true,
    fitToWidth: 1,
    fitToHeight: 0, // Never compress multiple large charts onto 1 page
    margins: { left: 0.35, right: 0.35, top: 0.4, bottom: 0.4, header: 0.25, footer: 0.25 },
    printTitlesRow: "1:3",
  };
  const lastColLetter = ws.getColumn(COL_COUNT).letter;
  ws.pageSetup.printArea = `A1:${lastColLetter}${Math.max(1, lastRow)}`;
}

export async function buildMarketTrendWorkbook(report, charts = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = report.generated_by || "DFTC Staff";
  wb.created = new Date();

  const interpretations = buildChartInterpretations(report);
  const genMeta = `Generated on ${report.generated_at || "—"} · Generated by ${report.generated_by || "DFTC Staff"}`;

  // ── 1. PRICE TRENDS Worksheet ─────────────────────────────────────────────
  if (report.price) {
    const p = report.price;
    const ws = wb.addWorksheet("PRICE TRENDS");
    const varLabel = p.variety ? ` (${p.variety})` : "";
    applyInstitutionalBanner(
      ws,
      `Price Trends — ${p.commodity_name}${varLabel}`,
      `${p.market} · ${p.price_type} · Auto Frequency: ${p.frequency.toUpperCase()} · Covered: ${p.covered_from || "—"} to ${p.covered_to || "—"} · ${genMeta}`
    );

    let r = 5;
    if (p.status !== "available") {
      ws.mergeCells(r, 1, r, COL_COUNT);
      ws.getCell(r, 1).value = p.message || "No price records available for the selected covered period.";
      ws.getCell(r, 1).fill = FILL_WARN;
      ws.getRow(r).height = 24;
      r += 2;
    } else {
      writeKpiRow(ws, r++, [
        { label: "Avg Prevailing", value: p.average_prevailing_price != null ? `PHP ${p.average_prevailing_price.toFixed(2)}/${p.uom}` : "—" },
        { label: "Min Observed", value: p.min_prevailing_price != null ? `PHP ${p.min_prevailing_price.toFixed(2)} (${p.min_prevailing_date || "—"})` : "—" },
        { label: "Max Observed", value: p.max_prevailing_price != null ? `PHP ${p.max_prevailing_price.toFixed(2)} (${p.max_prevailing_date || "—"})` : "—" },
        { label: "Observations", value: `${p.observation_count}` },
      ]);
      r += 1;
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `1. Historical Price Trend — ${p.commodity_name}${varLabel}`,
        charts.priceTrend,
        interpretations.priceTrend,
        false
      );
      if (p.forecast) {
        if (p.forecast.status === "available" && charts.priceForecast?.dataUrl) {
          r = addVerticalChartBlock(
            wb,
            ws,
            r,
            `2. Forecasted Price — ${p.commodity_name}${varLabel}`,
            charts.priceForecast,
            interpretations.priceForecast,
            true
          );
        } else {
          ws.mergeCells(r, 1, r, COL_COUNT);
          ws.getCell(r, 1).value = `Forecasted Price: ${p.forecast.message || "Unavailable for selected filters."}`;
          ws.getCell(r, 1).fill = FILL_WARN;
          ws.getRow(r).height = 24;
          r += 2;
        }
      }
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `${p.forecast ? "3" : "2"}. Historical Average Price (${p.frequency.toUpperCase()}) — ${p.commodity_name}${varLabel}`,
        charts.priceAvg,
        interpretations.priceAvg,
        true
      );
    }
    configurePrintSetup(ws, r);
  }

  // ── 2. ARRIVAL TRENDS Worksheet ───────────────────────────────────────────
  if (report.arrival) {
    const a = report.arrival;
    const ws = wb.addWorksheet("ARRIVAL TRENDS");
    const titleSuffix = a.aggregate_varieties ? "" : ` (${a.variety_scope})`;
    applyInstitutionalBanner(
      ws,
      `Arrival Volume Trends — ${a.commodity_name}${titleSuffix}`,
      `Varieties: ${a.variety_scope} · Covered: ${a.covered_from || "—"} to ${a.covered_to || "—"} · Unit: ${a.unit} · ${genMeta}`
    );

    let r = 5;
    if (a.status !== "available") {
      ws.mergeCells(r, 1, r, COL_COUNT);
      ws.getCell(r, 1).value = a.message || "No arrival volume records available for the selected covered period.";
      ws.getCell(r, 1).fill = FILL_WARN;
      ws.getRow(r).height = 24;
      r += 2;
    } else {
      writeKpiRow(ws, r++, [
        { label: "Combined Total", value: `${Number(a.combined_total_kg || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg` },
        { label: "Farm Source", value: `${Number(a.farm_source_total_kg || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg (${a.farm_source_pct?.toFixed(1) ?? "—"}%)` },
        { label: "Other Sources", value: `${Number(a.other_source_total_kg || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} kg (${a.other_source_pct?.toFixed(1) ?? "—"}%)` },
        { label: "Records", value: `${a.record_count}` },
      ]);
      r += 1;
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `1. Historical Arrival Volume Trend — ${a.commodity_name}${titleSuffix}`,
        charts.arrivalTrend,
        interpretations.arrivalTrend,
        false
      );
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `2. Arrival Volume Sources Distribution — ${a.commodity_name}${titleSuffix}`,
        charts.arrivalSources,
        interpretations.arrivalSources,
        true
      );
    }
    configurePrintSetup(ws, r);
  }

  // ── 3. SEASONAL PRODUCTION Worksheet ──────────────────────────────────────
  if (report.production) {
    const sp = report.production;
    const ws = wb.addWorksheet("SEASONAL PRODUCTION");
    applyInstitutionalBanner(
      ws,
      `Seasonal Production — ${sp.commodity_name}`,
      `${sp.source} · Years: ${sp.covered_year_from || "—"}–${sp.covered_year_to || "—"} · ${sp.geographic_scope} · ${genMeta}`
    );

    let r = 5;
    if (sp.status !== "available") {
      ws.mergeCells(r, 1, r, COL_COUNT);
      ws.getCell(r, 1).value = sp.message || "No seasonal production observations available for the selected covered period.";
      ws.getCell(r, 1).fill = FILL_WARN;
      ws.getRow(r).height = 24;
      r += 2;
    } else {
      writeKpiRow(ws, r++, [
        { label: "Grand Avg Quarterly", value: sp.grand_average_quarterly_mt != null ? `${sp.grand_average_quarterly_mt.toFixed(2)} MT` : "—" },
        { label: "Period Avg Quarterly", value: sp.average_quarterly_production_mt != null ? `${sp.average_quarterly_production_mt.toFixed(2)} MT` : "—" },
        { label: "Peak Quarter", value: sp.peak_quarter || "—" },
        { label: "Lean Quarter", value: sp.lean_quarter || "—" },
      ]);
      r += 1;
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `1. Historical Quarterly Production — ${sp.commodity_name}`,
        charts.prodQuarterly,
        interpretations.prodQuarterly,
        false
      );
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `2. Historical Seasonal Production Pattern — ${sp.commodity_name}`,
        charts.prodSeasonalPattern,
        interpretations.prodSeasonalPattern,
        true
      );
      r = addVerticalChartBlock(
        wb,
        ws,
        r,
        `3. Major Production Sources — ${sp.commodity_name}`,
        charts.prodSources,
        interpretations.prodSources,
        true
      );
    }
    configurePrintSetup(ws, r);
  }

  return wb;
}
