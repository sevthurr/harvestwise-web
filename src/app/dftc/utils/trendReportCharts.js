/**
 * High-resolution print-oriented static chart PNG renderer for DFTC Market Trends reports.
 * Shared by both PDF (jsPDF) and Excel (ExcelJS) exports.
 * Pure Canvas 2D — zero hover/tooltip/brush dependencies, white printable background.
 */

const CLASSIFICATION_HEX = {
  Low: "#16a34a",
  "Lower Middle": "#eab308",
  "Upper Middle": "#ea580c",
  High: "#dc2626",
};

const SOURCE_PIE_PALETTE = [
  "#15803d",
  "#0d9488",
  "#3b82f6",
  "#d97706",
  "#7c3aed",
  "#db2777",
  "#475569",
];

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Placement dimensions (~300 DPI for A4 Landscape 273x131 mm, tall plot for Portrait, 2x retina for Excel 1200x680).
 */
export const CHART_PLACEMENTS = {
  landscape: { width: 3180, height: 1530 },
  portrait: { width: 2220, height: 1540 },
  excel: { width: 2400, height: 1360 },
};

function getPlacementDims(placement = "landscape") {
  return CHART_PLACEMENTS[placement] || CHART_PLACEMENTS.landscape;
}

function createPrintCanvas(width, height) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext && canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  return { canvas, ctx, width, height };
}

function fmtNum(v, decimals = 2) {
  if (v == null || Number.isNaN(Number(v))) return "—";
  return Number(v).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function fmtCompactAxis(v, prefix = "") {
  const n = Number(v);
  if (!Number.isFinite(n)) return "";
  if (Math.abs(n) >= 1_000_000) return `${prefix}${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `${prefix}${(n / 1_000).toFixed(0)}k`;
  if (Math.abs(n) >= 1_000) {
    const k = n / 1_000;
    return `${prefix}${Number.isInteger(k) ? k : k.toFixed(1)}k`;
  }
  return `${prefix}${Number.isInteger(n) ? n : n.toFixed(1)}`;
}

/**
 * Compute clean human-readable axis bounds (1, 2, 2.5, 5 x 10^n steps).
 */
function niceAxisBounds(rawMin, rawMax, { zeroBased = false, tickCount = 5 } = {}) {
  const safeMax = Number.isFinite(rawMax) && rawMax > 0 ? rawMax : 10;
  const safeMin = zeroBased ? 0 : Math.max(0, Number.isFinite(rawMin) ? rawMin : 0);
  const rawRange = Math.max(safeMax - safeMin, 1);
  const roughStep = rawRange / tickCount;
  const mag = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const norm = roughStep / mag;
  let niceStep;
  if (norm <= 1) niceStep = 1 * mag;
  else if (norm <= 2) niceStep = 2 * mag;
  else if (norm <= 2.5) niceStep = 2.5 * mag;
  else if (norm <= 5) niceStep = 5 * mag;
  else niceStep = 10 * mag;

  const minVal = zeroBased ? 0 : Math.max(0, Math.floor(safeMin / niceStep) * niceStep);
  const maxVal = Math.ceil(safeMax / niceStep) * niceStep;
  const ticks = Math.max(2, Math.round((maxVal - minVal) / niceStep));
  return { minVal, maxVal, ticks };
}

function parseIsoMs(iso) {
  const parts = String(iso || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return NaN;
  return Date.UTC(parts[0], parts[1] - 1, parts[2]);
}

function fmtShortDate(iso) {
  const ms = parseIsoMs(iso);
  if (!Number.isFinite(ms)) return String(iso || "");
  const d = new Date(ms);
  return `${SHORT_MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function fmtShortTimeTick(ms, mode) {
  const d = new Date(ms);
  const mon = SHORT_MONTHS[d.getUTCMonth()];
  if (mode === "day") {
    return `${mon} ${d.getUTCDate()}`;
  }
  return `${mon} ${d.getUTCFullYear()}`;
}

function drawInlineLegend(ctx, items, startX, y, scale = 1) {
  let x = startX;
  const fontSize = Math.round(26 * scale);
  const box = Math.round(22 * scale);
  ctx.font = `600 ${fontSize}px Arial, sans-serif`;
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  for (const item of items) {
    if (item.dashed) {
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(3, 5 * scale);
      ctx.setLineDash([Math.round(8 * scale), Math.round(5 * scale)]);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + box + Math.round(8 * scale), y);
      ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "#1f2937";
      ctx.fillText(item.label, x + box + Math.round(18 * scale), y);
      x += ctx.measureText(item.label).width + box + Math.round(58 * scale);
    } else if (item.outlineOnly) {
      ctx.fillStyle = item.fill || "rgba(96, 165, 250, 0.35)";
      ctx.fillRect(x, y - box / 2, box, box);
      ctx.save();
      ctx.strokeStyle = item.color;
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.setLineDash([Math.round(5 * scale), Math.round(3 * scale)]);
      ctx.strokeRect(x, y - box / 2, box, box);
      ctx.restore();
      ctx.fillStyle = "#1f2937";
      ctx.fillText(item.label, x + box + Math.round(12 * scale), y);
      x += ctx.measureText(item.label).width + box + Math.round(54 * scale);
    } else {
      ctx.fillStyle = item.color;
      ctx.fillRect(x, y - box / 2, box, box);
      ctx.fillStyle = "#1f2937";
      ctx.fillText(item.label, x + box + Math.round(12 * scale), y);
      x += ctx.measureText(item.label).width + box + Math.round(54 * scale);
    }
  }
}

function drawYGrid(ctx, plot, minVal, maxVal, ticks = 5, prefix = "", unitLabel = "", scale = 1) {
  const span = maxVal - minVal || 1;
  ctx.strokeStyle = "#e5e7eb";
  ctx.lineWidth = Math.max(1.5, 2 * scale);
  ctx.fillStyle = "#374151";
  ctx.font = `${Math.round(26 * scale)}px Arial, sans-serif`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";

  for (let i = 0; i <= ticks; i++) {
    const ratio = i / ticks;
    const val = minVal + span * (1 - ratio);
    const y = plot.top + plot.height * ratio;
    ctx.beginPath();
    ctx.moveTo(plot.left, y);
    ctx.lineTo(plot.left + plot.width, y);
    ctx.stroke();
    ctx.fillText(fmtCompactAxis(val, prefix), plot.left - Math.round(18 * scale), y);
  }

  ctx.strokeStyle = "#9ca3af";
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.beginPath();
  ctx.moveTo(plot.left, plot.top);
  ctx.lineTo(plot.left, plot.top + plot.height);
  ctx.lineTo(plot.left + plot.width, plot.top + plot.height);
  ctx.stroke();

  if (unitLabel) {
    ctx.save();
    ctx.translate(Math.round(34 * scale), plot.top + plot.height / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.fillStyle = "#4b5563";
    ctx.font = `bold ${Math.round(26 * scale)}px Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.fillText(unitLabel, 0, 0);
    ctx.restore();
  }
}

/**
 * Generate clean calendar ticks across [minT, maxT] with adaptive density.
 * Uses monthly ticks for up to ~2.2 years (800 days) so multi-year charts show every calendar month.
 */
function buildTimeAxisTicks(minT, maxT, innerLeft, innerWidth) {
  if (!Number.isFinite(minT) || !Number.isFinite(maxT) || maxT <= minT) {
    return [];
  }
  const spanDays = (maxT - minT) / 86_400_000;
  const spanT = maxT - minT;
  const ticks = [];

  if (spanDays <= 95) {
    const stepDays = spanDays <= 10 ? 1 : spanDays <= 28 ? 3 : spanDays <= 60 ? 7 : 10;
    for (let t = minT; t <= maxT; t += stepDays * 86_400_000) {
      const d = new Date(t);
      ticks.push({
        x: innerLeft + ((t - minT) / spanT) * innerWidth,
        label: fmtShortTimeTick(t, "day"),
        isYearStart: d.getUTCMonth() === 0 && d.getUTCDate() === 1,
        year: d.getUTCFullYear(),
      });
    }
    const lastRatio = (maxT - (minT + Math.floor(spanDays / stepDays) * stepDays * 86_400_000)) / spanT;
    if (lastRatio > 0.04) {
      const d = new Date(maxT);
      ticks.push({
        x: innerLeft + innerWidth,
        label: fmtShortTimeTick(maxT, "day"),
        isYearStart: false,
        year: d.getUTCFullYear(),
      });
    }
  } else {
    const monthStep = spanDays <= 800 ? 1 : spanDays <= 1500 ? 2 : 3;
    const startD = new Date(minT);
    let y = startD.getUTCFullYear();
    let m = startD.getUTCMonth();
    if (startD.getUTCDate() > 5) {
      m += 1;
      if (m > 11) {
        m = 0;
        y += 1;
      }
    }
    while (true) {
      const ms = Date.UTC(y, m, 1);
      if (ms > maxT) break;
      if (ms >= minT) {
        ticks.push({
          x: innerLeft + ((ms - minT) / spanT) * innerWidth,
          label: fmtShortTimeTick(ms, "month"),
          isYearStart: m === 0,
          year: y,
        });
      }
      m += monthStep;
      while (m > 11) {
        m -= 12;
        y += 1;
      }
    }
    if (ticks.length < 2) {
      ticks.length = 0;
      ticks.push({ x: innerLeft, label: fmtShortTimeTick(minT, "month"), isYearStart: false, year: new Date(minT).getUTCFullYear() });
      ticks.push({ x: innerLeft + innerWidth, label: fmtShortTimeTick(maxT, "month"), isYearStart: false, year: new Date(maxT).getUTCFullYear() });
    }
  }
  return ticks;
}

function drawVerticalMonthGridlines(ctx, ticks, plot, scale = 1) {
  for (const tk of ticks) {
    if (tk.x <= plot.left + 2 || tk.x >= plot.left + plot.width - 2) continue;
    ctx.save();
    if (tk.isYearStart) {
      ctx.strokeStyle = "#94a3b8";
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.setLineDash([Math.round(10 * scale), Math.round(6 * scale)]);
    } else {
      ctx.strokeStyle = "#f1f5f9";
      ctx.lineWidth = Math.max(1.5, 2 * scale);
    }
    ctx.beginPath();
    ctx.moveTo(tk.x, plot.top);
    ctx.lineTo(tk.x, plot.top + plot.height);
    ctx.stroke();
    ctx.restore();

    if (tk.isYearStart && tk.year) {
      ctx.fillStyle = "#475569";
      ctx.font = `bold ${Math.round(22 * scale)}px Arial, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(String(tk.year), tk.x + Math.round(8 * scale), plot.top + Math.round(8 * scale));
    }
  }
}

/**
 * Draw X-axis labels rotated at 45° by default (up to 60° if crowded; never 90°).
 * Automatically thins ticks if needed so labels never overlap or clip.
 */
function drawRotatedTimeXLabels(ctx, ticks, plotTopPlusH, scale = 1) {
  if (!ticks.length) return;
  const fontSize = Math.round(24 * scale);
  ctx.font = `600 ${fontSize}px Arial, sans-serif`;
  ctx.fillStyle = "#374151";

  let minDx = Infinity;
  for (let i = 1; i < ticks.length; i++) {
    minDx = Math.min(minDx, ticks[i].x - ticks[i - 1].x);
  }

  const deg = minDx < Math.round(84 * scale) ? 60 : 45;
  const rad = (-deg * Math.PI) / 180;
  const minRequiredDx = deg === 60 ? Math.round(44 * scale) : Math.round(56 * scale);

  const filtered = [];
  let lastX = -Infinity;
  for (let i = 0; i < ticks.length; i++) {
    if (i === 0 || ticks[i].x - lastX >= minRequiredDx) {
      filtered.push(ticks[i]);
      lastX = ticks[i].x;
    }
  }

  const tickLen = Math.round(8 * scale);
  ctx.strokeStyle = "#9ca3af";
  ctx.lineWidth = Math.max(1.5, 2 * scale);

  for (const tk of filtered) {
    ctx.beginPath();
    ctx.moveTo(tk.x, plotTopPlusH);
    ctx.lineTo(tk.x, plotTopPlusH + tickLen);
    ctx.stroke();

    ctx.save();
    ctx.translate(tk.x, plotTopPlusH + tickLen + Math.round(6 * scale));
    ctx.rotate(rad);
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(tk.label, 0, 0);
    ctx.restore();
  }
}

function drawNonOverlappingXLabels(ctx, items, plotTopPlusH, scale = 1) {
  if (!items.length) return;
  ctx.fillStyle = "#374151";
  ctx.font = `${Math.round(25 * scale)}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";

  const y = plotTopPlusH + Math.round(18 * scale);
  const minGap = Math.round(28 * scale);
  let lastRight = -Infinity;
  const lastIdx = items.length - 1;
  const lastLbl = String(items[lastIdx].label || "");
  const lastW = ctx.measureText(lastLbl).width;
  const lastLeft = items[lastIdx].x - lastW / 2;

  for (let i = 0; i < items.length; i++) {
    const lbl = String(items[i].label || "");
    const w = ctx.measureText(lbl).width;
    const left = items[i].x - w / 2;
    const right = items[i].x + w / 2;
    if (i === 0 || i === lastIdx) {
      if (i === lastIdx && left < lastRight + minGap && items.length > 1) continue;
      ctx.fillText(lbl, items[i].x, y);
      lastRight = right;
      continue;
    }
    if (left >= lastRight + minGap && right + minGap <= lastLeft) {
      ctx.fillText(lbl, items[i].x, y);
      lastRight = right;
    }
  }
}

function drawValueLabel(ctx, text, x, y, scale = 1) {
  ctx.fillStyle = "#111827";
  ctx.font = `bold ${Math.round(23 * scale)}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "bottom";
  ctx.fillText(text, x, y);
}

function drawCalloutAnnotation(ctx, plot, x, y, text, color, preferAbove = true, scale = 1) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, Math.round(9 * scale), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(2, 3 * scale);
  ctx.stroke();

  ctx.font = `bold ${Math.round(22 * scale)}px Arial, sans-serif`;
  const padX = Math.round(12 * scale);
  const boxH = Math.round(34 * scale);
  const tw = ctx.measureText(text).width + padX * 2;
  let bx = x - tw / 2;
  bx = Math.max(plot.left + Math.round(6 * scale), Math.min(plot.left + plot.width - tw - Math.round(6 * scale), bx));
  let by = preferAbove ? y - boxH - Math.round(14 * scale) : y + Math.round(14 * scale);
  if (by < plot.top + Math.round(4 * scale)) by = y + Math.round(14 * scale);
  if (by + boxH > plot.top + plot.height - Math.round(4 * scale)) by = y - boxH - Math.round(14 * scale);

  ctx.fillStyle = "rgba(255, 255, 255, 0.94)";
  ctx.strokeStyle = color;
  ctx.lineWidth = Math.max(1.5, 2.5 * scale);
  ctx.fillRect(bx, by, tw, boxH);
  ctx.strokeRect(bx, by, tw, boxH);

  ctx.fillStyle = "#111827";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(text, bx + padX, by + boxH / 2);
}

export function renderPriceTrendChartPng(priceSection, placement = "landscape") {
  if (!priceSection || priceSection.status !== "available" || !priceSection.records?.length) {
    return null;
  }
  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const sorted = [...priceSection.records].sort((a, b) =>
    String(a.price_date).localeCompare(String(b.price_date))
  );
  const values = sorted.map((r) => Number(r.prevail_price)).filter(Number.isFinite);
  if (!values.length) return null;

  const uom = priceSection.uom || "kg";
  const varietyPart = priceSection.variety ? ` (${priceSection.variety})` : "";
  drawInlineLegend(
    ctx,
    [
      { label: `Daily Prevailing Price (PHP/${uom})`, color: "#15803d" },
      { label: "Highest Recorded", color: "#dc2626" },
      { label: "Lowest Recorded", color: "#2563eb" },
    ],
    Math.round(170 * scale),
    Math.round(36 * scale),
    scale
  );

  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const { minVal, maxVal, ticks } = niceAxisBounds(rawMin * 0.9, rawMax * 1.12, { zeroBased: false, tickCount: 5 });

  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(70 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round(245 * scale),
  };

  const n = sorted.length;
  const spanV = maxVal - minVal || 1;
  const isSparse = n <= 6;

  if (isSparse) {
    drawYGrid(ctx, plot, minVal, maxVal, ticks, "P", `Price (PHP/${uom})`, scale);
    const slotW = plot.width / Math.max(1, n);
    const barW = Math.min(Math.round(140 * scale), slotW * 0.5);
    const tickItems = [];
    sorted.forEach((r, i) => {
      const val = Number(r.prevail_price);
      const cx = plot.left + slotW * (i + 0.5);
      const barH = Math.max(6, ((val - minVal) / spanV) * plot.height);
      ctx.fillStyle = "#15803d";
      ctx.fillRect(cx - barW / 2, plot.top + plot.height - barH, barW, barH);
      drawValueLabel(ctx, `P${fmtNum(val, 2)}`, cx, plot.top + plot.height - barH - Math.round(10 * scale), scale);
      const ms = parseIsoMs(r.price_date);
      tickItems.push({ x: cx, label: Number.isFinite(ms) ? fmtShortTimeTick(ms, "day") : String(r.price_date) });
    });
    drawRotatedTimeXLabels(ctx, tickItems, plot.top + plot.height, scale);
  } else {
    const times = sorted.map((r) => parseIsoMs(r.price_date));
    const validTimes = times.every(Number.isFinite);
    const minT = validTimes ? Math.min(...times) : 0;
    const maxT = validTimes ? Math.max(...times) : n - 1;
    const spanT = maxT - minT || 1;

    const timeTicks = validTimes ? buildTimeAxisTicks(minT, maxT, plot.left, plot.width) : [];
    if (timeTicks.length) {
      drawVerticalMonthGridlines(ctx, timeTicks, plot, scale);
    }
    drawYGrid(ctx, plot, minVal, maxVal, ticks, "P", `Price (PHP/${uom})`, scale);

    const coords = sorted.map((r, i) => {
      const ratioX = validTimes ? (times[i] - minT) / spanT : i / (n - 1);
      const val = Number(r.prevail_price);
      return {
        x: plot.left + ratioX * plot.width,
        y: plot.top + plot.height - ((val - minVal) / spanV) * plot.height,
        val,
        date: String(r.price_date),
        label: String(r.price_date),
      };
    });

    // Subtle area fill under line
    ctx.fillStyle = "rgba(21, 128, 61, 0.08)";
    ctx.beginPath();
    ctx.moveTo(coords[0].x, plot.top + plot.height);
    coords.forEach((pt) => ctx.lineTo(pt.x, pt.y));
    ctx.lineTo(coords[coords.length - 1].x, plot.top + plot.height);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = "#15803d";
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.lineJoin = "round";
    ctx.beginPath();
    coords.forEach((pt, idx) => {
      if (idx === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();

    if (n <= 40) {
      ctx.fillStyle = "#15803d";
      for (const pt of coords) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, Math.round((n <= 15 ? 10 : 7) * scale), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Annotate highest and lowest recorded prices with actual dates
    const maxPt = coords.reduce((a, b) => (b.val > a.val ? b : a), coords[0]);
    const minPt = coords.reduce((a, b) => (b.val < a.val ? b : a), coords[0]);
    if (maxPt) {
      drawCalloutAnnotation(
        ctx,
        plot,
        maxPt.x,
        maxPt.y,
        `High: P${fmtNum(maxPt.val, 2)} (${fmtShortDate(maxPt.date)})`,
        "#dc2626",
        true,
        scale
      );
    }
    if (minPt && minPt !== maxPt) {
      drawCalloutAnnotation(
        ctx,
        plot,
        minPt.x,
        minPt.y,
        `Low: P${fmtNum(minPt.val, 2)} (${fmtShortDate(minPt.date)})`,
        "#2563eb",
        false,
        scale
      );
    }

    if (validTimes) {
      drawRotatedTimeXLabels(ctx, timeTicks, plot.top + plot.height, scale);
    } else {
      drawNonOverlappingXLabels(ctx, coords, plot.top + plot.height, scale);
    }
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Historical Price Trend — ${priceSection.commodity_name}${varietyPart}`,
  };
}

export function renderPriceForecastChartPng(priceSection, placement = "landscape") {
  const fc = priceSection?.forecast;
  if (!priceSection || priceSection.status !== "available" || !fc || fc.status !== "available" || !fc.points?.length) {
    return null;
  }
  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const uom = priceSection.uom || "kg";
  const varietyPart = priceSection.variety ? ` (${priceSection.variety})` : "";
  const ctxPts = (fc.context_records || [])
    .map((r) => ({ date: String(r.price_date), val: Number(r.prevail_price), ms: parseIsoMs(r.price_date) }))
    .filter((r) => Number.isFinite(r.val) && Number.isFinite(r.ms))
    .sort((a, b) => a.ms - b.ms);
  const fcPts = (fc.points || [])
    .map((p) => ({
      date: String(p.forecast_date),
      mid: Number(p.forecast_midpoint),
      low: p.lower_forecast != null ? Number(p.lower_forecast) : null,
      high: p.upper_forecast != null ? Number(p.upper_forecast) : null,
      ms: parseIsoMs(p.forecast_date),
    }))
    .filter((p) => Number.isFinite(p.mid) && Number.isFinite(p.ms))
    .sort((a, b) => a.ms - b.ms);

  if (!fcPts.length) return null;

  const hasRange = fcPts.some((p) => p.low != null && p.high != null);
  const legendItems = [
    { label: `Observed Price (PHP/${uom})`, color: "#15803d" },
    { label: "Forecasted Price (XGBoost)", color: "#16a34a", dashed: true },
  ];
  if (hasRange) {
    legendItems.push({ label: "Forecast Range", color: "#22c55e", outlineOnly: true, fill: "rgba(34, 197, 94, 0.16)" });
  }
  drawInlineLegend(ctx, legendItems, Math.round(170 * scale), Math.round(36 * scale), scale);

  const allVals = [
    ...ctxPts.map((p) => p.val),
    ...fcPts.map((p) => p.mid),
    ...fcPts.map((p) => p.low).filter((v) => v != null),
    ...fcPts.map((p) => p.high).filter((v) => v != null),
  ];
  const { minVal, maxVal, ticks } = niceAxisBounds(
    Math.min(...allVals) * 0.9,
    Math.max(...allVals) * 1.12,
    { zeroBased: false, tickCount: 5 }
  );

  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(70 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round(245 * scale),
  };

  const allTimes = [...ctxPts.map((p) => p.ms), ...fcPts.map((p) => p.ms)];
  const minT = Math.min(...allTimes);
  const maxT = Math.max(...allTimes);
  const spanT = maxT - minT || 1;
  const spanV = maxVal - minVal || 1;

  const toX = (ms) => plot.left + ((ms - minT) / spanT) * plot.width;
  const toY = (v) => plot.top + plot.height - ((v - minVal) / spanV) * plot.height;

  const timeTicks = buildTimeAxisTicks(minT, maxT, plot.left, plot.width);
  drawYGrid(ctx, plot, minVal, maxVal, ticks, "P", `Price (PHP/${uom})`, scale);

  // Shaded forecast range if available from actual model outputs
  if (hasRange) {
    const bandPts = [];
    if (ctxPts.length) {
      const lastCtx = ctxPts[ctxPts.length - 1];
      bandPts.push({ x: toX(lastCtx.ms), yHigh: toY(lastCtx.val), yLow: toY(lastCtx.val) });
    }
    for (const p of fcPts) {
      const hi = p.high != null ? p.high : p.mid;
      const lo = p.low != null ? p.low : p.mid;
      bandPts.push({ x: toX(p.ms), yHigh: toY(hi), yLow: toY(lo) });
    }
    if (bandPts.length >= 2) {
      ctx.fillStyle = "rgba(34, 197, 94, 0.14)";
      ctx.beginPath();
      bandPts.forEach((bp, i) => (i === 0 ? ctx.moveTo(bp.x, bp.yHigh) : ctx.lineTo(bp.x, bp.yHigh)));
      for (let i = bandPts.length - 1; i >= 0; i--) {
        ctx.lineTo(bandPts[i].x, bandPts[i].yLow);
      }
      ctx.closePath();
      ctx.fill();
    }
  }

  // Forecast cutoff vertical divider
  const cutoffMs = fc.cutoff_date ? parseIsoMs(fc.cutoff_date) : ctxPts.length ? ctxPts[ctxPts.length - 1].ms : fcPts[0].ms;
  if (Number.isFinite(cutoffMs) && cutoffMs >= minT && cutoffMs <= maxT) {
    const cx = toX(cutoffMs);
    ctx.save();
    ctx.strokeStyle = "#64748b";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.setLineDash([Math.round(12 * scale), Math.round(8 * scale)]);
    ctx.beginPath();
    ctx.moveTo(cx, plot.top);
    ctx.lineTo(cx, plot.top + plot.height);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#334155";
    ctx.font = `bold ${Math.round(22 * scale)}px Arial, sans-serif`;
    ctx.textAlign = cx > plot.left + plot.width * 0.7 ? "right" : "left";
    ctx.textBaseline = "top";
    const offset = cx > plot.left + plot.width * 0.7 ? -Math.round(10 * scale) : Math.round(10 * scale);
    ctx.fillText(`Forecast Cutoff: ${fmtShortDate(fc.cutoff_date || (ctxPts[ctxPts.length - 1]?.date || fcPts[0].date))}`, cx + offset, plot.top + Math.round(10 * scale));
  }

  // Observed context line (solid)
  if (ctxPts.length) {
    ctx.strokeStyle = "#15803d";
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctxPts.forEach((p, idx) => {
      const x = toX(p.ms);
      const y = toY(p.val);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    for (const p of ctxPts) {
      ctx.fillStyle = "#ffffff";
      ctx.strokeStyle = "#15803d";
      ctx.lineWidth = Math.max(2, 3 * scale);
      ctx.beginPath();
      ctx.arc(toX(p.ms), toY(p.val), Math.round(7 * scale), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Forecasted price line (dashed, connected seamlessly from last observed point)
  ctx.save();
  ctx.strokeStyle = "#16a34a";
  ctx.lineWidth = Math.max(3, 5.5 * scale);
  ctx.setLineDash([Math.round(16 * scale), Math.round(10 * scale)]);
  ctx.lineJoin = "round";
  ctx.beginPath();
  if (ctxPts.length) {
    const lastCtx = ctxPts[ctxPts.length - 1];
    ctx.moveTo(toX(lastCtx.ms), toY(lastCtx.val));
    fcPts.forEach((p) => ctx.lineTo(toX(p.ms), toY(p.mid)));
  } else {
    fcPts.forEach((p, idx) => (idx === 0 ? ctx.moveTo(toX(p.ms), toY(p.mid)) : ctx.lineTo(toX(p.ms), toY(p.mid))));
  }
  ctx.stroke();
  ctx.restore();

  for (const p of fcPts) {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#16a34a";
    ctx.lineWidth = Math.max(2, 3.5 * scale);
    ctx.beginPath();
    ctx.arc(toX(p.ms), toY(p.mid), Math.round(7.5 * scale), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Annotate final forecast point
  const lastFc = fcPts[fcPts.length - 1];
  drawCalloutAnnotation(
    ctx,
    plot,
    toX(lastFc.ms),
    toY(lastFc.mid),
    `Forecast: P${fmtNum(lastFc.mid, 2)} (${fmtShortDate(lastFc.date)})`,
    "#16a34a",
    true,
    scale
  );

  drawRotatedTimeXLabels(ctx, timeTicks, plot.top + plot.height, scale);

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Forecasted Price — ${priceSection.commodity_name}${varietyPart}`,
  };
}

export function renderPriceAverageChartPng(priceSection, placement = "landscape") {
  if (!priceSection || priceSection.status !== "available" || !priceSection.period_summaries?.length) {
    return null;
  }
  const summaries = priceSection.period_summaries;
  const validVals = summaries
    .map((s) => s.average_price)
    .filter((v) => v != null && Number.isFinite(Number(v)));
  if (!validVals.length) return null;

  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const uom = priceSection.uom || "kg";
  const freqTitle =
    priceSection.frequency === "annual"
      ? "Annual"
      : priceSection.frequency === "quarterly"
        ? "Quarterly"
        : priceSection.frequency === "monthly"
          ? "Monthly"
          : "Weekly";

  const legendItems = [{ label: `${freqTitle} Average Price (PHP/${uom})`, color: "#2563eb" }];
  drawInlineLegend(ctx, legendItems, Math.round(170 * scale), Math.round(36 * scale), scale);

  // Bar chart strictly uses zero-based Y-axis
  const { minVal, maxVal, ticks } = niceAxisBounds(0, Math.max(...validVals) * 1.14, { zeroBased: true, tickCount: 5 });
  const n = summaries.length;
  const useRotated = n > 8;
  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(70 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round((useRotated ? 245 : 165) * scale),
  };
  drawYGrid(ctx, plot, minVal, maxVal, ticks, "P", `Avg Price (PHP/${uom})`, scale);

  const span = maxVal - minVal || 1;
  const stepX = plot.width / Math.max(1, n);
  const barW = Math.max(Math.round(14 * scale), Math.min(Math.round(150 * scale), stepX * 0.66));
  const tickItems = [];

  summaries.forEach((s, i) => {
    const cx = plot.left + stepX * (i + 0.5);
    const lbl = String(s.label || "").replace(/\(YTD\)/gi, "(Year-to-Date)");
    tickItems.push({ x: cx, label: lbl });
    if (s.average_price == null) return; // Never draw missing periods as zero

    const val = Number(s.average_price);
    const barH = Math.max(4, ((val - minVal) / span) * plot.height);
    const bx = cx - barW / 2;
    const by = plot.top + plot.height - barH;

    ctx.fillStyle = "#2563eb";
    ctx.fillRect(bx, by, barW, barH);

    if (n <= 18) {
      drawValueLabel(ctx, `P${fmtNum(val, 2)}`, cx, by - Math.round(10 * scale), scale);
    }
  });

  if (useRotated) {
    drawRotatedTimeXLabels(ctx, tickItems, plot.top + plot.height, scale);
  } else {
    drawNonOverlappingXLabels(ctx, tickItems, plot.top + plot.height, scale);
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Historical Average Price (${freqTitle}) — ${priceSection.commodity_name}`,
  };
}

export function renderArrivalTrendChartPng(arrivalSection, placement = "landscape") {
  if (!arrivalSection || arrivalSection.status !== "available" || !arrivalSection.records?.length) {
    return null;
  }
  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const sorted = [...arrivalSection.records].sort((a, b) =>
    String(a.arrival_date).localeCompare(String(b.arrival_date))
  );
  const firstMs = parseIsoMs(sorted[0].arrival_date);
  const lastMs = parseIsoMs(sorted[sorted.length - 1].arrival_date);
  const spanDays = Number.isFinite(firstMs) && Number.isFinite(lastMs) ? (lastMs - firstMs) / 86_400_000 : 0;

  // Use clean monthly reporting-period aggregation ONLY when there is no overlap warning
  // and coverage spans > 95 days; otherwise plot discrete recorded dates without merging.
  const useMonthlyPeriods =
    !arrivalSection.overlap_warning &&
    Array.isArray(arrivalSection.period_summaries) &&
    arrivalSection.period_summaries.length > 0 &&
    spanDays > 95;

  const slots = [];
  if (useMonthlyPeriods) {
    const byKey = new Map(arrivalSection.period_summaries.map((s) => [s.period_key, s]));
    const firstKey = arrivalSection.period_summaries[0].period_key;
    const lastKey = arrivalSection.period_summaries[arrivalSection.period_summaries.length - 1].period_key;
    let [cy, cm] = firstKey.split("-").map(Number);
    const [ey, em] = lastKey.split("-").map(Number);
    while (cy < ey || (cy === ey && cm <= em)) {
      const mk = `${cy}-${String(cm).padStart(2, "0")}`;
      const found = byKey.get(mk);
      const baseLbl = `${SHORT_MONTHS[cm - 1]} ${cy}`;
      if (found) {
        slots.push({
          label: found.is_partial ? `${baseLbl}*` : baseLbl,
          farm: Number(found.farm_source_kg || 0),
          other: Number(found.other_source_kg || 0),
          total: Number(found.combined_total_kg || 0),
          hasData: true,
          isPartial: Boolean(found.is_partial),
        });
      } else {
        // Explicit empty slot for missing month (never drawn as zero)
        slots.push({ label: baseLbl, farm: 0, other: 0, total: 0, hasData: false, isPartial: false });
      }
      cm += 1;
      if (cm > 12) {
        cm = 1;
        cy += 1;
      }
    }
  } else {
    for (const r of sorted) {
      const ms = parseIsoMs(r.arrival_date);
      slots.push({
        label: Number.isFinite(ms) ? fmtShortTimeTick(ms, spanDays > 300 ? "month" : "day") : String(r.arrival_date),
        farm: Number(r.farm_source_kg || 0),
        other: Number(r.other_source_kg || 0),
        total: Number(r.combined_total_kg || 0),
        hasData: true,
        isPartial: false,
      });
    }
  }

  const maxRaw = Math.max(...slots.filter((s) => s.hasData).map((s) => s.total), 10);
  const { minVal, maxVal, ticks } = niceAxisBounds(0, maxRaw * 1.15, { zeroBased: true, tickCount: 5 });

  const hasPartial = slots.some((s) => s.isPartial);
  const legendItems = [
    { label: "Farm Source (kg)", color: "#15803d" },
    { label: "Other Sources (kg)", color: "#d97706" },
  ];
  drawInlineLegend(ctx, legendItems, Math.round(170 * scale), Math.round(36 * scale), scale);
  if (hasPartial || arrivalSection.overlap_warning) {
    ctx.fillStyle = "#4b5563";
    ctx.font = `600 ${Math.round(22 * scale)}px Arial, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    const note = arrivalSection.overlap_warning
      ? "Discrete reporting dates shown (mixed frequencies not merged)"
      : "* Partial / in-progress month · Gaps indicate months with no records";
    ctx.fillText(note, width - Math.round(60 * scale), Math.round(36 * scale));
  }

  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(70 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round(245 * scale),
  };
  drawYGrid(ctx, plot, minVal, maxVal, ticks, "", "Volume (kg)", scale);

  const n = slots.length;
  const slotW = plot.width / Math.max(1, n);
  const barW = Math.max(Math.round(16 * scale), Math.min(Math.round(110 * scale), slotW * 0.66));
  const tickItems = [];
  let lastLabelRight = -Infinity;

  slots.forEach((s, i) => {
    const cx = plot.left + slotW * (i + 0.5);
    tickItems.push({ x: cx, label: s.label });
    if (!s.hasData) return;

    const farmH = (s.farm / maxVal) * plot.height;
    const otherH = (s.other / maxVal) * plot.height;
    const totalH = (s.total / maxVal) * plot.height;

    if (s.farm > 0 || s.other > 0) {
      ctx.fillStyle = "#15803d";
      ctx.fillRect(cx - barW / 2, plot.top + plot.height - farmH, barW, farmH);
      ctx.fillStyle = "#d97706";
      ctx.fillRect(cx - barW / 2, plot.top + plot.height - farmH - otherH, barW, otherH);
    } else {
      ctx.fillStyle = "#15803d";
      ctx.fillRect(cx - barW / 2, plot.top + plot.height - totalH, barW, totalH);
    }

    if (n <= 26 && cx - Math.round(52 * scale) > lastLabelRight) {
      const topH = Math.max(totalH, farmH + otherH);
      drawValueLabel(ctx, fmtCompactAxis(s.total), cx, plot.top + plot.height - topH - Math.round(10 * scale), scale);
      lastLabelRight = cx + Math.round(52 * scale);
    }
  });

  drawRotatedTimeXLabels(ctx, tickItems, plot.top + plot.height, scale);

  const titleSuffix = arrivalSection.aggregate_varieties
    ? ""
    : ` (${arrivalSection.variety_scope})`;
  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Historical Arrival Volume Trend — ${arrivalSection.commodity_name}${titleSuffix}`,
  };
}

function drawStaticPieChart(title, slices, unit = "kg", placement = "landscape") {
  const valid = slices.filter((s) => Number(s.value) > 0);
  if (!valid.length) return null;
  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const total = valid.reduce((acc, s) => acc + Number(s.value), 0);
  const isNarrow = placement === "portrait";
  const outerR = isNarrow ? Math.round(height * 0.34) : Math.round(height * 0.41);
  const innerR = Math.round(outerR * 0.45);
  const cx = isNarrow ? Math.round(width * 0.5) : Math.round(width * 0.29);
  const cy = isNarrow ? Math.round(height * 0.39) : Math.round(height * 0.5);

  let angle = -Math.PI / 2;
  for (const slice of valid) {
    const sweep = (Number(slice.value) / total) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, outerR, angle, angle + sweep);
    ctx.closePath();
    ctx.fillStyle = slice.color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = Math.max(3, 5 * scale);
    ctx.stroke();
    angle += sweep;
  }

  ctx.beginPath();
  ctx.arc(cx, cy, innerR, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.fillStyle = "#111827";
  ctx.font = `bold ${Math.round(42 * scale)}px Arial, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(fmtCompactAxis(total), cx, cy - Math.round(20 * scale));
  ctx.fillStyle = "#6b7280";
  ctx.font = `600 ${Math.round(28 * scale)}px Arial, sans-serif`;
  ctx.fillText(`Total (${unit})`, cx, cy + Math.round(26 * scale));

  if (isNarrow) {
    const cols = valid.length <= 2 ? valid.length : 2;
    const colW = (width - 160) / cols;
    const startY = cy + outerR + 70;
    valid.forEach((slice, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const lx = 80 + col * colW;
      const ly = startY + row * 90;
      const pct = total > 0 ? ((Number(slice.value) / total) * 100).toFixed(2) : "0.00";
      ctx.fillStyle = slice.color;
      ctx.fillRect(lx, ly - 14, 28, 28);
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#111827";
      ctx.font = `bold 30px Arial, sans-serif`;
      ctx.fillText(slice.label, lx + 44, ly - 10);
      ctx.fillStyle = "#374151";
      ctx.font = `26px Arial, sans-serif`;
      ctx.fillText(`${fmtNum(slice.value, 2)} ${unit} (${pct}%)`, lx + 44, ly + 24);
    });
  } else {
    const lx = cx + outerR + Math.round(140 * scale);
    const rowStep = Math.min(Math.round(150 * scale), Math.floor((height - 160) / Math.max(1, valid.length)));
    const blockH = valid.length * rowStep;
    let ly = Math.max(Math.round(110 * scale), Math.round((height - blockH) / 2 + rowStep * 0.35));
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (const slice of valid) {
      const pct = total > 0 ? ((Number(slice.value) / total) * 100).toFixed(2) : "0.00";
      ctx.fillStyle = slice.color;
      ctx.fillRect(lx, ly - Math.round(18 * scale), Math.round(34 * scale), Math.round(34 * scale));
      ctx.fillStyle = "#111827";
      ctx.font = `bold ${Math.round(34 * scale)}px Arial, sans-serif`;
      ctx.fillText(slice.label, lx + Math.round(52 * scale), ly - Math.round(6 * scale));
      ctx.fillStyle = "#374151";
      ctx.font = `${Math.round(30 * scale)}px Arial, sans-serif`;
      ctx.fillText(`${fmtNum(slice.value, 2)} ${unit}  (${pct}%)`, lx + Math.round(52 * scale), ly + Math.round(34 * scale));
      ly += rowStep;
    }
  }

  return { dataUrl: canvas.toDataURL("image/png"), width, height, title };
}

export function renderArrivalSourcesPiePng(arrivalSection, placement = "landscape") {
  if (!arrivalSection || arrivalSection.status !== "available") return null;
  const farm = Number(arrivalSection.farm_source_total_kg || 0);
  const other = Number(arrivalSection.other_source_total_kg || 0);
  if (farm + other <= 0) return null;
  const titleSuffix = arrivalSection.aggregate_varieties
    ? ""
    : ` (${arrivalSection.variety_scope})`;
  return drawStaticPieChart(
    `Arrival Volume Sources Distribution — ${arrivalSection.commodity_name}${titleSuffix}`,
    [
      { label: "Farm Source", value: farm, color: "#15803d" },
      { label: "Other Sources", value: other, color: "#f59e0b" },
    ],
    "kg",
    placement
  );
}

export function renderSeasonalProductionChartPng(prodSection, placement = "landscape") {
  if (!prodSection || prodSection.status !== "available" || !prodSection.records?.length) {
    return null;
  }
  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  const qOrder = ["Q1", "Q2", "Q3", "Q4"];
  const years = [...new Set(prodSection.records.map((r) => r.reference_year))].sort((a, b) => a - b);
  const quartersPresent = qOrder.filter((q) =>
    prodSection.records.some((r) => r.reference_quarter === q)
  );
  const byYQ = new Map();
  let maxRaw = 0;
  for (const r of prodSection.records) {
    const v = Number(r.total_production_mt || 0);
    byYQ.set(`${r.reference_year}-${r.reference_quarter}`, { val: v, cls: r.classification });
    if (v > maxRaw) maxRaw = v;
  }
  const { minVal, maxVal, ticks } = niceAxisBounds(0, maxRaw * 1.15, { zeroBased: true, tickCount: 5 });

  drawInlineLegend(
    ctx,
    [
      { label: "Low", color: CLASSIFICATION_HEX.Low },
      { label: "Lower Middle", color: CLASSIFICATION_HEX["Lower Middle"] },
      { label: "Upper Middle", color: CLASSIFICATION_HEX["Upper Middle"] },
      { label: "High", color: CLASSIFICATION_HEX.High },
    ],
    Math.round(170 * scale),
    Math.round(36 * scale),
    scale
  );
  if (prodSection.records.length > 8) {
    ctx.fillStyle = "#4b5563";
    ctx.font = `600 ${Math.round(23 * scale)}px Arial, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText("Bars per year: Q1 → Q4 (left to right)", width - Math.round(60 * scale), Math.round(36 * scale));
  }

  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(72 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round(175 * scale),
  };
  drawYGrid(ctx, plot, minVal, maxVal, ticks, "", "Production (MT)", scale);

  const isSparse = prodSection.records.length <= 8;
  if (isSparse) {
    const chronological = [...prodSection.records].sort(
      (a, b) =>
        a.reference_year - b.reference_year ||
        qOrder.indexOf(a.reference_quarter) - qOrder.indexOf(b.reference_quarter)
    );
    const slotW = plot.width / Math.max(1, chronological.length);
    const barW = Math.min(Math.round(140 * scale), slotW * 0.55);
    const tickItems = [];
    chronological.forEach((r, i) => {
      const val = Number(r.total_production_mt || 0);
      const cx = plot.left + slotW * (i + 0.5);
      const barH = (val / maxVal) * plot.height;
      ctx.fillStyle = CLASSIFICATION_HEX[r.classification] || "#2563eb";
      ctx.fillRect(cx - barW / 2, plot.top + plot.height - barH, barW, barH);
      drawValueLabel(ctx, `${fmtNum(val, 2)} MT`, cx, plot.top + plot.height - barH - Math.round(10 * scale), scale);
      tickItems.push({ x: cx, label: `${r.reference_year} ${r.reference_quarter}` });
    });
    drawNonOverlappingXLabels(ctx, tickItems, plot.top + plot.height, scale);
  } else {
    const groupW = plot.width / Math.max(1, years.length);
    const subCount = Math.max(1, quartersPresent.length);
    const barW = Math.max(Math.round(14 * scale), Math.min(Math.round(68 * scale), (groupW * 0.78) / subCount));
    const showQuarterMicroLabels = years.length <= 14;

    years.forEach((yr, yi) => {
      if (yi > 0) {
        const divX = plot.left + yi * groupW;
        ctx.save();
        ctx.strokeStyle = "#e5e7eb";
        ctx.lineWidth = Math.max(1.5, 2 * scale);
        ctx.setLineDash([Math.round(8 * scale), Math.round(6 * scale)]);
        ctx.beginPath();
        ctx.moveTo(divX, plot.top);
        ctx.lineTo(divX, plot.top + plot.height);
        ctx.stroke();
        ctx.restore();
      }

      const gLeft = plot.left + yi * groupW + (groupW - barW * subCount) / 2;
      quartersPresent.forEach((q, qi) => {
        const entry = byYQ.get(`${yr}-${q}`);
        const bx = gLeft + qi * barW;
        const bw = Math.max(6, barW - Math.round(4 * scale));
        if (entry && entry.val > 0) {
          const barH = (entry.val / maxVal) * plot.height;
          ctx.fillStyle = CLASSIFICATION_HEX[entry.cls] || "#2563eb";
          ctx.fillRect(bx, plot.top + plot.height - barH, bw, barH);
        }
        if (showQuarterMicroLabels) {
          ctx.fillStyle = "#6b7280";
          ctx.font = `600 ${Math.round(17 * scale)}px Arial, sans-serif`;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText(q, bx + bw / 2, plot.top + plot.height + Math.round(10 * scale));
        }
      });

      ctx.fillStyle = "#111827";
      ctx.font = `bold ${Math.round(25 * scale)}px Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText(
        String(yr),
        plot.left + (yi + 0.5) * groupW,
        plot.top + plot.height + Math.round((showQuarterMicroLabels ? 38 : 16) * scale)
      );
    });
  }

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Historical Quarterly Production — ${prodSection.commodity_name}`,
  };
}

export function renderSeasonalPatternChartPng(prodSection, placement = "landscape") {
  if (!prodSection || prodSection.status !== "available" || !prodSection.quarterly_profiles?.length) {
    return null;
  }
  const profiles = prodSection.quarterly_profiles;
  const vals = profiles.map((p) => Number(p.average_production_mt || 0));
  const grandAvg = Number(prodSection.grand_average_quarterly_mt || 0);
  const { minVal, maxVal, ticks } = niceAxisBounds(0, Math.max(...vals, grandAvg) * 1.18, { zeroBased: true, tickCount: 5 });

  const { width, height } = getPlacementDims(placement);
  const scale = width / 3180;
  const c = createPrintCanvas(width, height);
  if (!c) return null;
  const { canvas, ctx } = c;

  drawInlineLegend(
    ctx,
    [
      { label: "Low", color: CLASSIFICATION_HEX.Low },
      { label: "Lower Middle", color: CLASSIFICATION_HEX["Lower Middle"] },
      { label: "Upper Middle", color: CLASSIFICATION_HEX["Upper Middle"] },
      { label: "High", color: CLASSIFICATION_HEX.High },
    ],
    Math.round(170 * scale),
    Math.round(36 * scale),
    scale
  );

  const baselineSpan =
    prodSection.baseline_year_from && prodSection.baseline_year_to
      ? `PSA Historical Baseline (${prodSection.baseline_year_from}–${prodSection.baseline_year_to})`
      : "PSA Historical Baseline (All Available Years)";
  ctx.fillStyle = "#4b5563";
  ctx.font = `600 ${Math.round(23 * scale)}px Arial, sans-serif`;
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.fillText(baselineSpan, width - Math.round(60 * scale), Math.round(36 * scale));

  const plot = {
    left: Math.round(170 * scale),
    top: Math.round(72 * scale),
    width: width - Math.round(230 * scale),
    height: height - Math.round(165 * scale),
  };
  drawYGrid(ctx, plot, minVal, maxVal, ticks, "", "Avg Production (MT)", scale);

  const slotW = plot.width / Math.max(1, profiles.length);
  const barW = Math.min(Math.round(200 * scale), slotW * 0.52);
  const tickItems = [];

  profiles.forEach((p, i) => {
    const val = Number(p.average_production_mt || 0);
    const cx = plot.left + slotW * (i + 0.5);
    const barH = (val / maxVal) * plot.height;
    ctx.fillStyle = CLASSIFICATION_HEX[p.classification] || "#2563eb";
    ctx.fillRect(cx - barW / 2, plot.top + plot.height - barH, barW, barH);
    const ratioTxt = p.seasonal_ratio != null ? ` (${p.seasonal_ratio.toFixed(2)}x)` : "";
    drawValueLabel(
      ctx,
      `${fmtNum(val, 2)} MT${ratioTxt}`,
      cx,
      plot.top + plot.height - barH - Math.round(12 * scale),
      scale
    );
    tickItems.push({ x: cx, label: `${p.quarter} (${p.calendar_period})` });
  });

  if (grandAvg > 0) {
    const baseY = plot.top + plot.height - (grandAvg / maxVal) * plot.height;
    ctx.save();
    ctx.strokeStyle = "#374151";
    ctx.lineWidth = Math.max(2, 3 * scale);
    ctx.setLineDash([Math.round(14 * scale), Math.round(10 * scale)]);
    ctx.beginPath();
    ctx.moveTo(plot.left, baseY);
    ctx.lineTo(plot.left + plot.width, baseY);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = "#111827";
    ctx.font = `bold ${Math.round(24 * scale)}px Arial, sans-serif`;
    ctx.textAlign = "right";
    ctx.textBaseline = "bottom";
    ctx.fillText(`Grand Avg Baseline: ${fmtNum(grandAvg, 2)} MT`, plot.left + plot.width - Math.round(12 * scale), baseY - Math.round(8 * scale));
  }

  drawNonOverlappingXLabels(ctx, tickItems, plot.top + plot.height, scale);

  return {
    dataUrl: canvas.toDataURL("image/png"),
    width,
    height,
    title: `Historical Seasonal Production Pattern — ${prodSection.commodity_name}`,
  };
}

export function renderProductionSourcesPiePng(prodSection, placement = "landscape") {
  if (!prodSection || prodSection.status !== "available" || !prodSection.source_areas?.length) {
    return null;
  }
  return drawStaticPieChart(
    `Major Production Sources — ${prodSection.commodity_name}`,
    prodSection.source_areas.map((sa, idx) => ({
      label: sa.name,
      value: Number(sa.total_production_mt || 0),
      color: SOURCE_PIE_PALETTE[idx % SOURCE_PIE_PALETTE.length],
    })),
    "MT",
    placement
  );
}

export function generateTrendReportCharts(report, placement = "landscape") {
  if (!report) return {};
  return {
    priceTrend: renderPriceTrendChartPng(report.price, placement),
    priceForecast: renderPriceForecastChartPng(report.price, placement),
    priceAvg: renderPriceAverageChartPng(report.price, placement),
    arrivalTrend: renderArrivalTrendChartPng(report.arrival, placement),
    arrivalSources: renderArrivalSourcesPiePng(report.arrival, placement),
    prodQuarterly: renderSeasonalProductionChartPng(report.production, placement),
    prodSeasonalPattern: renderSeasonalPatternChartPng(report.production, placement),
    prodSources: renderProductionSourcesPiePng(report.production, placement),
  };
}

const yieldToMain = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Non-blocking chart renderer that yields between charts so the UI
 * remains responsive and can paint loading states immediately.
 */
export async function generateTrendReportChartsAsync(report, placement = "landscape", isCancelled = () => false) {
  if (!report) return {};
  const tasks = [
    ["priceTrend", () => renderPriceTrendChartPng(report.price, placement)],
    ["priceForecast", () => renderPriceForecastChartPng(report.price, placement)],
    ["priceAvg", () => renderPriceAverageChartPng(report.price, placement)],
    ["arrivalTrend", () => renderArrivalTrendChartPng(report.arrival, placement)],
    ["arrivalSources", () => renderArrivalSourcesPiePng(report.arrival, placement)],
    ["prodQuarterly", () => renderSeasonalProductionChartPng(report.production, placement)],
    ["prodSeasonalPattern", () => renderSeasonalPatternChartPng(report.production, placement)],
    ["prodSources", () => renderProductionSourcesPiePng(report.production, placement)],
  ];
  const out = {};
  for (const [key, fn] of tasks) {
    if (isCancelled()) return null;
    await yieldToMain();
    if (isCancelled()) return null;
    out[key] = fn();
  }
  return out;
}
