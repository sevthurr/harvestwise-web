import { parseManilaDate } from "../../global/utils/apiTransforms";
import { normalizeCommodityLabel } from "../../global/utils/priceChartTransforms";

/**
 * Subtract calendar months from a YYYY-MM-DD date string, clamping day-of-month
 * when the target month has fewer days (e.g. Mar 31 - 1m -> Feb 28/29).
 */
export function subtractCalendarMonthsIso(isoDate, months) {
  const parts = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m, d] = parts;
  const targetTotalMonths = y * 12 + (m - 1) - months;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonth = ((targetTotalMonths % 12) + 12) % 12; // 0-indexed
  const lastDay = new Date(targetYear, targetMonth + 1, 0).getDate();
  const clampedDay = Math.min(d, lastDay);
  const mm = String(targetMonth + 1).padStart(2, "0");
  const dd = String(clampedDay).padStart(2, "0");
  return `${targetYear}-${mm}-${dd}`;
}

/**
 * Filter arrival records to a rolling calendar-month window ending on `todayIso`.
 */
export function filterArrivalRecordsByMonths(records, months, todayIso) {
  if (!Array.isArray(records) || !records.length) return [];
  const endIso = String(todayIso || "").slice(0, 10);
  const startIso = subtractCalendarMonthsIso(endIso, months);
  if (!startIso || !endIso) return [];
  return records.filter((r) => {
    const dKey = String(r?.arrival_date || r?.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dKey)) return false;
    return dKey >= startIso && dKey <= endIso;
  });
}

function isMonthEndIso(isoDate) {
  const parts = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return false;
  const [y, m, d] = parts;
  const lastDay = new Date(y, m, 0).getDate();
  return d === lastDay;
}

function shiftDaysIso(isoDate, deltaDays) {
  const parts = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function prevMonthEndIso(isoDate) {
  const parts = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const [y, m] = parts;
  const prevYear = m === 1 ? y - 1 : y;
  const prevMonth = m === 1 ? 12 : m - 1;
  const lastDay = new Date(prevYear, prevMonth, 0).getDate();
  return `${prevYear}-${String(prevMonth).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
}

function prevAnnualEndIso(isoDate) {
  const parts = String(isoDate || "").slice(0, 10).split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return `${parts[0] - 1}-12-31`;
}

function formatComparisonPeriodLabel(isoDate, frequency) {
  const dObj = parseManilaDate(isoDate);
  if (!dObj) return isoDate;
  if (frequency === "annual") {
    return String(isoDate).slice(0, 4);
  }
  if (frequency === "monthly") {
    return dObj.toLocaleDateString("en-US", {
      month: "short",
      year: "numeric",
      timeZone: "Asia/Manila",
    });
  }
  return dObj.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Manila",
  });
}

/**
 * Normalize Other Sources locations from a backend arrival record without
 * splitting on commas (since location names like "Surallah, South Cotabato"
 * contain commas) and only when other_source_volume_kg > 0.
 */
export function normalizeOtherSourceLocations(record) {
  const other = record?.other_source_volume_kg;
  if (other == null || !Number.isFinite(Number(other)) || Number(other) <= 0) {
    return [];
  }
  const rawList = Array.isArray(record?.other_source_locations)
    ? record.other_source_locations
    : typeof record?.origin_province === "string" && record.origin_province.trim()
      ? [record.origin_province.trim()]
      : [];

  const seen = new Map();
  for (const item of rawList) {
    if (typeof item !== "string") continue;
    const cleaned = item.trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, cleaned);
    }
  }
  return [...seen.values()].sort(
    (a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b)
  );
}

/**
 * Collect unique, trimmed, case-insensitively deduplicated, alphabetically sorted
 * Other Sources locations across a set of arrival records.
 */
export function collectRecordedOtherSourceLocations(records) {
  if (!Array.isArray(records) || !records.length) return [];
  const seen = new Map();
  for (const rec of records) {
    for (const loc of normalizeOtherSourceLocations(rec)) {
      const key = loc.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, loc);
      }
    }
  }
  return [...seen.values()].sort(
    (a, b) => a.toLowerCase().localeCompare(b.toLowerCase()) || a.localeCompare(b)
  );
}

/**
 * Build Variety filter options for Arrival Volume Trends from catalog items.
 * - Commodities with named varieties: ["All Varieties", "Regular", ...named] (default All Varieties)
 * - Commodities without named varieties: ["Regular"] (default Regular)
 */
export function buildArrivalVarietyOptions(catalogItems, commodityName) {
  const target = normalizeCommodityLabel(commodityName);
  const matching = (Array.isArray(catalogItems) ? catalogItems : []).filter(
    (item) => normalizeCommodityLabel(item?.name) === target
  );
  const regularItem =
    matching.find((item) => !item?.variety || !String(item.variety).trim()) || null;
  const namedItems = matching
    .filter((item) => item?.variety && String(item.variety).trim())
    .sort((a, b) => String(a.variety).localeCompare(String(b.variety)));

  if (namedItems.length > 0) {
    const enumeratedVarieties = [
      "Regular",
      ...namedItems.map((item) => String(item.variety).trim()),
    ].join(", ");
    return {
      defaultValue: "__ALL__",
      hasNamedVarieties: true,
      options: [
        {
          value: "__ALL__",
          label: enumeratedVarieties,
          commodityId: regularItem?.id || namedItems[0]?.id || null,
          aggregateVarieties: true,
          strictVariety: false,
          varietyLabel: null,
        },
        {
          value: "__REGULAR__",
          label: "Regular",
          commodityId: regularItem?.id || null,
          aggregateVarieties: false,
          strictVariety: true,
          varietyLabel: "Regular",
        },
        ...namedItems.map((item) => ({
          value: item.id,
          label: String(item.variety).trim(),
          commodityId: item.id,
          aggregateVarieties: false,
          strictVariety: true,
          varietyLabel: String(item.variety).trim(),
        })),
      ],
    };
  }

  return {
    defaultValue: "__REGULAR__",
    hasNamedVarieties: false,
    options: [
      {
        value: "__REGULAR__",
        label: "Regular",
        commodityId: regularItem?.id || null,
        aggregateVarieties: false,
        strictVariety: true,
        varietyLabel: null,
      },
    ],
  };
}

/**
 * Annotate full arrival history records with conservative Volume Change metadata
 * BEFORE applying the visible 3/6/12-month table filter.
 *
 * Rules:
 * - Never compare across different reporting frequencies, mixed-frequency aggregates,
 *   or missing calendar periods.
 * - Daily -> previous calendar day (d - 1).
 * - Weekly (only when explicitly identified via period_type) -> previous calendar week (d - 7).
 * - Monthly -> previous calendar month-end (when File Upload month-end has no non-month-end
 *   entries in that month and >= 2 month-end File Uploads in that year, or explicit period_type).
 * - Annual -> previous calendar year-end (YYYY-12-31 File Upload that is the sole entry in its year,
 *   or explicit period_type).
 */
export function computeArrivalVolumeChangesByDate(records) {
  const byDate = new Map();
  if (!Array.isArray(records)) return byDate;

  for (const r of records) {
    const dKey = String(r?.arrival_date || r?.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dKey)) continue;
    const combined =
      r?.volume_kg != null && Number.isFinite(Number(r.volume_kg))
        ? Number(r.volume_kg)
        : null;
    if (combined == null) continue;

    if (!byDate.has(dKey)) {
      byDate.set(dKey, {
        dateKey: dKey,
        combined,
        submissionMethod: r?.submission_method || null,
        explicitPeriodType: r?.period_type ? String(r.period_type).toLowerCase() : null,
      });
    }
  }

  const nonMonthEndByYearMonth = new Set();
  const monthEndUploadCountByYear = new Map();
  const countByYear = new Map();

  for (const entry of byDate.values()) {
    const ym = entry.dateKey.slice(0, 7);
    const yr = entry.dateKey.slice(0, 4);
    countByYear.set(yr, (countByYear.get(yr) || 0) + 1);
    if (!isMonthEndIso(entry.dateKey)) {
      nonMonthEndByYearMonth.add(ym);
    } else if (entry.submissionMethod === "File Upload") {
      monthEndUploadCountByYear.set(yr, (monthEndUploadCountByYear.get(yr) || 0) + 1);
    }
  }

  const frequencyByDate = new Map();
  const reasonByDate = new Map();
  for (const entry of byDate.values()) {
    const method = entry.submissionMethod;
    if (typeof method === "string" && method.includes(",")) {
      frequencyByDate.set(entry.dateKey, "ambiguous");
      reasonByDate.set(entry.dateKey, "Mixed reporting frequencies on this date.");
      continue;
    }

    if (
      entry.explicitPeriodType &&
      ["daily", "weekly", "monthly", "annual"].includes(entry.explicitPeriodType)
    ) {
      frequencyByDate.set(entry.dateKey, entry.explicitPeriodType);
      continue;
    }

    const ym = entry.dateKey.slice(0, 7);
    const yr = entry.dateKey.slice(0, 4);
    if (entry.dateKey.endsWith("-12-31") && method === "File Upload" && countByYear.get(yr) === 1) {
      frequencyByDate.set(entry.dateKey, "annual");
    } else if (isMonthEndIso(entry.dateKey)) {
      const isFileUploadMonthly =
        method === "File Upload" &&
        !nonMonthEndByYearMonth.has(ym) &&
        (monthEndUploadCountByYear.get(yr) || 0) >= 2;
      if (isFileUploadMonthly) {
        frequencyByDate.set(entry.dateKey, "monthly");
      } else {
        frequencyByDate.set(entry.dateKey, "ambiguous");
        reasonByDate.set(
          entry.dateKey,
          "Ambiguous reporting frequency (month-end entry without confirmed monthly series)."
        );
      }
    } else {
      frequencyByDate.set(entry.dateKey, "daily");
    }
  }

  const result = new Map();
  for (const entry of byDate.values()) {
    const freq = frequencyByDate.get(entry.dateKey);
    const currentLabel = formatComparisonPeriodLabel(entry.dateKey, freq === "ambiguous" ? "daily" : freq);
    if (!["daily", "weekly", "monthly", "annual"].includes(freq)) {
      result.set(entry.dateKey, {
        status: "unavailable",
        volumeChange: null,
        volumeChangePct: null,
        isPrevZero: false,
        currentDate: entry.dateKey,
        currentLabel,
        currentCombined: entry.combined,
        previousDate: null,
        previousLabel: null,
        previousCombined: null,
        comparisonLabel: null,
        frequency: freq || "ambiguous",
        unavailableReason:
          reasonByDate.get(entry.dateKey) || "Reporting frequency cannot be reliably identified.",
      });
      continue;
    }

    const prevKey =
      freq === "annual"
        ? prevAnnualEndIso(entry.dateKey)
        : freq === "monthly"
          ? prevMonthEndIso(entry.dateKey)
          : freq === "weekly"
            ? shiftDaysIso(entry.dateKey, -7)
            : shiftDaysIso(entry.dateKey, -1);

    const prevEntry = prevKey ? byDate.get(prevKey) : null;
    const prevFreq = prevKey ? frequencyByDate.get(prevKey) : null;

    if (!prevEntry) {
      result.set(entry.dateKey, {
        status: "unavailable",
        volumeChange: null,
        volumeChangePct: null,
        isPrevZero: false,
        currentDate: entry.dateKey,
        currentLabel,
        currentCombined: entry.combined,
        previousDate: null,
        previousLabel: null,
        previousCombined: null,
        comparisonLabel: null,
        frequency: freq,
        unavailableReason: "No comparable previous reporting period available.",
      });
      continue;
    }

    if (prevFreq !== freq) {
      result.set(entry.dateKey, {
        status: "unavailable",
        volumeChange: null,
        volumeChangePct: null,
        isPrevZero: false,
        currentDate: entry.dateKey,
        currentLabel,
        currentCombined: entry.combined,
        previousDate: null,
        previousLabel: null,
        previousCombined: null,
        comparisonLabel: null,
        frequency: freq,
        unavailableReason: "Previous period has an incompatible or ambiguous reporting frequency.",
      });
      continue;
    }

    const delta = Math.round((entry.combined - prevEntry.combined) * 100) / 100;
    const isPrevZero = prevEntry.combined === 0;
    const pct =
      prevEntry.combined > 0
        ? Math.round(((entry.combined - prevEntry.combined) / prevEntry.combined) * 10000) / 100
        : null;
    const previousLabel = formatComparisonPeriodLabel(prevKey, freq);

    result.set(entry.dateKey, {
      status: "comparable",
      volumeChange: delta,
      volumeChangePct: pct,
      isPrevZero,
      currentDate: entry.dateKey,
      currentLabel,
      currentCombined: entry.combined,
      previousDate: prevKey,
      previousLabel,
      previousCombined: prevEntry.combined,
      comparisonLabel: previousLabel,
      frequency: freq,
      unavailableReason: isPrevZero
        ? "Percentage change is N/A because the previous period Combined Total was 0 kg."
        : null,
    });
  }

  return result;
}
