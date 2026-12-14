import { useState, useMemo, useEffect, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ChevronLeft,
  ChevronRight,
  ArrowRight,
  CloudRain,
  CloudSun,
  Cloud,
  Sun,
  Calendar,
  CalendarClock,
  Sprout,
  X,
  Banknote,
  Package,
  Leaf,
} from "lucide-react";
import { CommodityIllustration } from "../../global/components/shared/CommodityIllustrations";
import { apiGet, parseResponse } from "../../global/api";
import { manilaTodayParts, toCamelCase } from "../../global/utils/apiTransforms";
import { useLanguage } from "../../global/contexts/LanguageContext";
import { Skeleton } from "../components/shared/FarmerSkeletons";
import { useCrops, isArchivedCrop } from "../components/crops/CropsContext";
import { DAVAO_CITY_FALLBACK_COORDINATES } from "../../global/constants/location";
import { WeatherLocationBanner } from "../components/shared/WeatherLocationBanner";
import { PreferredStar } from "../components/shared/PreferredStar";
import { refetchOnMountIfOnline } from "../../global/lib/queryClient";
import { explainRainfall } from "../../global/components/shared/weatherExplanations";
import { resolveFactorCondition } from "../utils/factorColors";
import { isPreferredCrop } from "../utils/cropPreferences";
import {
  currentPlantingEvaluationDate,
  fetchFarmerProfile,
  fetchPlantingOpportunities,
  plantingOpportunitiesKey,
} from "../../global/hooks/useFarmerPrefetch";
import {
  firstFourteenWeatherForecasts,
  addOpportunityMarkers,
} from "../utils/calendarMarkers";

const TwoToneStormIcon = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    strokeWidth={2}
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path stroke="#3b82f6" d="M6 16.326A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 .5 8.973" />
    <path stroke="#f59e0b" d="m13 12-3 5h4l-3 5" />
  </svg>
);

// Determine calendar weather marker type matching weather card classifications: storm, rain, heat, or fair
function forecastMarkerType(f) {
  if (!f) return null;
  const condition = String(f.suitability || f.weather_condition || f.condition || "").toLowerCase();
  const rainfall = Number(f.rainfall_mm ?? f.rainfall ?? f.rainfallMm ?? 0);
  const rainProb = Number(f.rain_probability_pct ?? f.rainProb ?? f.rainPct ?? 0);
  const tempMax = Number(f.temperature_max ?? f.temp_max ?? f.tempMax ?? 0);

  // 1. Heavy rain / Severe / Storm
  if (
    condition.includes("storm") ||
    condition.includes("lightning") ||
    condition.includes("thunder") ||
    condition.includes("severe") ||
    rainfall >= 10 ||
    condition.includes("heavy rain")
  ) {
    return "storm";
  }

  // 2. Hot days (Above normal temperature: tempMax >= 31°C with low precipitation)
  if (
    condition.includes("heat") ||
    condition.includes("hot") ||
    (tempMax >= 31 && rainfall < 3.0)
  ) {
    return "heat";
  }

  // 3. Light rain / passing showers
  if (
    rainfall >= 1.0 ||
    rainProb >= 50 ||
    condition.includes("rain") ||
    condition.includes("drizzle") ||
    condition.includes("shower")
  ) {
    return "rain";
  }

  // Keep fair-weather forecast days visible even when there is no crop plan.
  return "fair";
}

function buildCalendarMarkers(marketEvents, cropPlans, weatherForecasts, year, month) {
  const markers = {};

  // 1. Market Events & Payday Periods
  (marketEvents || []).forEach((item) => {
    const camel = toCamelCase(item);
    const origDate = camel.calendarDate || camel.date;
    if (!origDate) return;
    const ds = String(origDate).split("T")[0];
    const startParts = ds.split("-");
    if (startParts.length < 3) return;
    const startDay = parseInt(startParts[2], 10);
    if (isNaN(startDay)) return;
    if (startParts[0] !== String(year) || parseInt(startParts[1], 10) !== month) return;

    let endDay = startDay;
    const endParts = String(camel.endDate || camel.eventEnd || "").split("T")[0].split("-");
    if (endParts.length === 3 && endParts[0] === String(year) && parseInt(endParts[1], 10) === month) {
      endDay = Math.max(startDay, parseInt(endParts[2], 10) || startDay);
    }

    const eName = camel.holidayName || camel.eventName;

    for (let d = startDay; d <= endDay; d += 1) {
      if (!markers[d]) markers[d] = {};
      markers[d].hasEvent = true;
      if (camel.isPayday) {
        markers[d].payday = true;
      }
      if (eName) {
        markers[d].event = eName;
      }
    }
  });

  // 2. Existing Active Crop Plans Milestones (Target planting, planted, near-harvest, estimated harvest, harvested)
  (cropPlans || []).filter((c) => !isArchivedCrop(c)).forEach((c) => {
    const name = c.commodityName && c.commodityName !== "\u2013" ? c.commodityName : "Crop";
    const variant = c.variant || c.variety || null;
    const cropId = c.commodityId || c.commodity || "crop";
    const planId = c.id;
    const status = c.status || "Planning";

    // Actual Planted Date
    if (c.actualPlantingDate) {
      const parts = String(c.actualPlantingDate).split("T")[0].split("-");
      if (parts[0] === String(year) && parseInt(parts[1], 10) === month) {
        const d = parseInt(parts[2], 10);
        if (!isNaN(d)) {
          if (!markers[d]) markers[d] = {};
          markers[d].crop = {
            id: cropId,
            name,
            variant,
            cropPlanId: planId,
            milestone: "planted",
            purposeEn: "Planted",
            purposeCeb: "Natanom na",
            purposeTl: "Naitanim na",
            purposeDescEn: "Crop was successfully planted on this date.",
            purposeDescCeb: "Natanom kining maong tanom sa maong petsa.",
            purposeDescTl: "Naitanim ang pananim sa petsang ito.",
            harvestStr: c.harvestDate,
          };
        }
      }
    }
    // Target / Planned Planting Date
    else if (c.plannedPlantingDate || c.rawPlantingDate) {
      const pDate = c.plannedPlantingDate || c.rawPlantingDate;
      const parts = String(pDate).split("T")[0].split("-");
      if (parts[0] === String(year) && parseInt(parts[1], 10) === month) {
        const d = parseInt(parts[2], 10);
        if (!isNaN(d)) {
          if (!markers[d]) markers[d] = {};
          markers[d].crop = {
            id: cropId,
            name,
            variant,
            cropPlanId: planId,
            milestone: "target_planting_date",
            purposeEn: "Target Planting Date",
            purposeCeb: "Target nga Petsa sa Pagtanom",
            purposeTl: "Target na Petsa ng Pagtanim",
            purposeDescEn: "Planned target planting date.",
            purposeDescCeb: "Gitinguhang iskedyul sa pagtanom.",
            purposeDescTl: "Nakatakdang petsa ng pagtatanim.",
            harvestStr: c.harvestDate,
          };
        }
      }
    }

    // Actual Harvest Date
    if (c.actualHarvestDate) {
      const parts = String(c.actualHarvestDate).split("T")[0].split("-");
      if (parts[0] === String(year) && parseInt(parts[1], 10) === month) {
        const d = parseInt(parts[2], 10);
        if (!isNaN(d)) {
          if (!markers[d]) markers[d] = {};
          markers[d].crop = {
            id: cropId,
            name,
            variant,
            cropPlanId: planId,
            milestone: "harvested",
            purposeEn: "Harvested",
            purposeCeb: "Na-ani na",
            purposeTl: "Naani na",
            purposeDescEn: "Crop harvest completed on this date.",
            purposeDescCeb: "Nahuman na ang pag-ani niining petsaha.",
            purposeDescTl: "Natapos ang pag-aani sa petsang ito.",
          };
        }
      }
    }
    // Near-Harvest or Estimated Harvest Date
    else if (c.expectedHarvestDate || c.rawHarvestDate) {
      const hDate = c.expectedHarvestDate || c.rawHarvestDate;
      const parts = String(hDate).split("T")[0].split("-");
      if (parts[0] === String(year) && parseInt(parts[1], 10) === month) {
        const d = parseInt(parts[2], 10);
        if (!isNaN(d)) {
          if (!markers[d]) markers[d] = {};
          const isNearHarvest = status === "Pre-Harvest";
          markers[d].crop = {
            id: cropId,
            name,
            variant,
            cropPlanId: planId,
            milestone: isNearHarvest ? "near_harvest" : "estimated_harvest_date",
            purposeEn: isNearHarvest ? "Near-Harvest" : "Estimated Harvest Date",
            purposeCeb: isNearHarvest ? "Duol na sa Ani" : "Gilaom nga Petsa sa Pag-ani",
            purposeTl: isNearHarvest ? "Malapit nang Anihin" : "Inaasahang Petsa ng Pag-ani",
            purposeDescEn: isNearHarvest
              ? "Crop is maturing and approaching harvest."
              : "Projected harvest date based on crop growth timeline.",
            purposeDescCeb: isNearHarvest
              ? "Hapit na ang ting-ani niining tanoma."
              : "Gilaoman nga petsa sa pag-ani sumala sa iskedyul sa pagtubo.",
            purposeDescTl: isNearHarvest
              ? "Malapit na ang anihan ng pananim na ito."
              : "Inaasahang petsa ng pag-aani ayon sa iskedyul ng paglaki.",
          };
        }
      }
    }
  });

  // 3. 14-Day Weather Forecasts
  (weatherForecasts || []).forEach((f) => {
    const ds = String(f.date || f.weather_date || "");
    const parts = ds.split("T")[0].split("-");
    if (parts.length < 3) return;
    if (parts[0] === String(year) && parseInt(parts[1], 10) === month) {
      const d = parseInt(parts[2], 10);
      if (isNaN(d)) return;
      const markerType = forecastMarkerType(f);
      if (markerType) {
        if (!markers[d]) markers[d] = {};
        markers[d].weather = markerType;
        markers[d].weatherInfo = {
          tempMin: f.temperature_min ?? f.temp_min ?? f.tempMin,
          tempMax: f.temperature_max ?? f.temp_max ?? f.tempMax,
          rainfall: f.rainfall_mm ?? f.rainfall ?? f.rainfallMm,
          rainProb: f.rain_probability_pct ?? f.rainProb ?? f.rainPct,
          condition: f.suitability || f.weather_condition || null,
          occurrence: f.occurrence || null,
        };
      }
    }
  });

  return markers;
}

const DAY_LABELS = [
  { key: "farmer.calendar.days.sun", fallback: "Sun" },
  { key: "farmer.calendar.days.mon", fallback: "Mon" },
  { key: "farmer.calendar.days.tue", fallback: "Tue" },
  { key: "farmer.calendar.days.wed", fallback: "Wed" },
  { key: "farmer.calendar.days.thu", fallback: "Thu" },
  { key: "farmer.calendar.days.fri", fallback: "Fri" },
  { key: "farmer.calendar.days.sat", fallback: "Sat" }
];

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December"
];

function monthKey(year, month) {
  return `${year}-${month}`;
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function firstWeekday(year, month) {
  return new Date(year, month - 1, 1).getDay();
}

function hasAnyMarker(m) {
  return !!(m.crop || m.advisories?.length || m.weather || m.hasEvent || m.event || m.payday);
}

const DISPLAYABLE_ADVISORY_CATEGORIES = new Set([
  "Recommended",
  "Proceed with Caution",
  "Avoid for Now",
]);
const ADVISORY_CATEGORY_ORDER = [
  "Recommended",
  "Proceed with Caution",
  "Avoid for Now",
];

function isDisplayableAdvisory(item) {
  return (
    item?.status !== "unavailable" &&
    DISPLAYABLE_ADVISORY_CATEGORIES.has(item?.advisory_category)
  );
}

const WIcon = ({ type }) => {
  if (type === "storm") return <span className="text-[14px] leading-none select-none" role="img" aria-label="heavy rain">⛈️</span>;
  if (type === "rain") return <span className="text-[14px] leading-none select-none" role="img" aria-label="light rain">🌦️</span>;
  if (type === "heat") return <span className="text-[14px] leading-none select-none" role="img" aria-label="hot day">☀️</span>;
  return <span className="text-[14px] leading-none select-none" role="img" aria-label="weather">⛅</span>;
};

const weatherColor = (type, selected = false) => {
  if (selected) return "text-white/90";
  if (type === "heat") return "text-orange-500";
  if (type === "storm") return "text-blue-600";
  if (type === "rain") return "text-blue-500";
  return "text-amber-500";
};

const _weatherNote = (type, info, t) => {
  const hasInfo = !!(info && (info.rainProb != null || info.rainfall != null || info.tempMax != null));
  const rainProb = hasInfo && info.rainProb != null ? ` (${Math.round(info.rainProb)}% chance)` : "";
  const rainMm = hasInfo && info.rainfall != null ? ` ~${info.rainfall} mm` : "";
  const temps =
    hasInfo && info.tempMax != null && info.tempMin != null
      ? ` ${Math.round(info.tempMin)}°–${Math.round(info.tempMax)}°`
      : "";
  if (type === "storm") return t("farmer.calendar.weather_note_storm", { rain_mm: rainMm }, `Heavy rain / thunderstorm expected${rainMm}.`);
  if (type === "heat") return t("farmer.calendar.weather_note_heat", {}, "Consecutive hot days. Ensure sufficient irrigation for crops.");
  if (type === "rain") return t("farmer.calendar.weather_note_rain", { rain_mm: rainMm, rain_chance: rainProb }, `Light rain expected${rainMm}${rainProb}.`);
  return t("farmer.calendar.weather_note_sun", { temps }, `Fair weather${temps}.`);
};

// Default high-quality factor profiles for recommended crops matching the design
const CalendarGrid = ({ year, month, selectedDay, onSelectDay, calendarData }) => {
  const { t } = useLanguage();
  const today = new Date();
  const currentYear = today.getFullYear();
  const currentMonth = today.getMonth() + 1; // 1-indexed
  const currentDate = today.getDate();

  const isCurrentMonthView = currentYear === year && currentMonth === month;
  const todayDay = isCurrentMonthView ? currentDate : -1;
  const total = daysInMonth(year, month);
  const startCol = firstWeekday(year, month);
  const data = calendarData[monthKey(year, month)] ?? {};
  const cells = [
    ...Array(startCol).fill(null),
    ...Array.from({ length: total }, (_, i) => i + 1)
  ];
  while (cells.length % 7 !== 0) cells.push(null);

  // A day has passed ONLY if it is strictly before today
  const checkIsPassed = (day) => {
    if (year < currentYear) return true;
    if (year > currentYear) return false;
    if (month < currentMonth) return true;
    if (month > currentMonth) return false;
    return day < currentDate;
  };

  return (
    <>
      <div className="grid grid-cols-7 mb-0.5">
        {DAY_LABELS.map((d) => (
          <div key={d.key} className="text-center text-[11px] sm:text-[12px] font-semibold text-black py-0.5">
            {t(d.key, {}, d.fallback)}
          </div>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-y-1 gap-x-1 sm:gap-x-1.5">
        {cells.map((day, i) => {
          if (day === null) return <div key={`e${i}`} />;
          const m = data[day] ?? {};
          const marked = hasAnyMarker(m);
          const isToday = day === todayDay;
          const isSelected = day === selectedDay;
          const isPast = checkIsPassed(day);
          const advisories = (m.advisories || []).filter(isDisplayableAdvisory);
          const advisoryCounts = advisories.reduce((counts, item) => {
            const category = item.advisory_category;
            counts[category] = (counts[category] || 0) + 1;
            return counts;
          }, {});
          const advisoryLabel = Object.entries(advisoryCounts)
            .map(([category, count]) => `${category} ${count}`)
            .join(", ");

          return (
            <button
              key={day}
              type="button"
              onClick={() => onSelectDay(day)}
              aria-label={advisories.length
                ? `${day}, planting advisories: ${advisoryLabel}`
                : undefined}
              className={`flex flex-col items-center justify-start pt-1 pb-1 min-h-[44px] sm:min-h-[48px] rounded-xl text-[12px] sm:text-[13px] font-medium transition-all
                ${isSelected
                  ? "bg-[var(--hw-green-50)] text-black font-bold ring-2 ring-[var(--hw-green-700)] shadow-xs"
                  : isToday
                  ? "ring-2 ring-[var(--hw-green-700)] text-black font-bold hover:bg-[var(--hw-green-50)]"
                  : isPast
                  ? "text-[var(--hw-neutral-400)] hover:bg-[var(--hw-neutral-50)]"
                  : "text-black hover:bg-[var(--hw-green-50)]"
                }
              `}
            >
              <span className="leading-none mb-0.5">{day}</span>
              {marked && (
                <div className="flex flex-col items-center gap-0.5 px-0.5">
                  {advisories.length > 0 && (
                    <span className="calendar-day-advisories flex items-center justify-center gap-0.5" aria-hidden="true">
                      {[
                        ["Recommended", "bg-green-600"],
                        ["Proceed with Caution", "bg-amber-500"],
                        ["Avoid for Now", "bg-red-600"],
                      ]
                        .filter(([category]) => advisoryCounts[category] > 0)
                        .map(([category, color]) => (
                          <span
                            key={category}
                            className={`h-1.5 w-1.5 rounded-full ${color}`}
                            title={`${category}: ${advisoryCounts[category]}`}
                          />
                        ))}
                    </span>
                  )}
                  {(m.weather || m.hasEvent || m.crop) && (
                    <div className="calendar-day-icons flex max-w-full flex-wrap items-center justify-center gap-x-0.5 gap-y-0.5">
                        {m.weather && (
                          <WIcon
                            type={m.weather}
                            cls={`w-3.5 h-3.5 flex-shrink-0 ${weatherColor(m.weather, isSelected)}`}
                          />
                        )}
                        {m.hasEvent && (
                          <span
                            className="text-[12px] sm:text-[13px] leading-none select-none flex-shrink-0"
                            role="img"
                            aria-label="events"
                          >
                            📅
                          </span>
                        )}
                        {m.crop && (
                          <span
                            className="text-[12px] sm:text-[13px] leading-none select-none flex-shrink-0"
                            role="img"
                            aria-label="crop schedule"
                          >
                            🌱
                          </span>
                        )}
                    </div>
                  )}
                </div>
              )}
            </button>
          );
        })}
      </div>
    </>
  );
};

const ADVISORY_FACTORS = [
  {
    key: "price_outlook",
    labelKey: "farmer.calendar.factor_price",
    fallbackLabel: "Price",
    module: "price",
    Icon: Banknote,
  },
  {
    key: "arrival_pressure",
    labelKey: "farmer.calendar.factor_supply",
    fallbackLabel: "Supply",
    module: "supply",
    Icon: Package,
  },
  {
    key: "historical_seasonal_production_level",
    labelKey: "farmer.calendar.factor_production",
    fallbackLabel: "Production",
    module: "production",
    Icon: Leaf,
  },
  {
    key: "weather_risk",
    labelKey: "farmer.calendar.factor_weather",
    fallbackLabel: "Weather",
    module: "weather",
    Icon: Cloud,
  },
];

function PlantingAdvisoryCard({
  item,
  t,
  isExpanded,
  onToggle,
  isHighlighted = false,
  preferredCrops = [],
}) {
  const navigate = useNavigate();
  const factorEvidence = item.factor_evidence || {};
  const advisory = item.advisory_category;
  const categoryTone = advisory === "Recommended"
    ? "border-green-200 bg-green-50 text-green-800"
    : advisory === "Proceed with Caution"
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : advisory === "Avoid for Now"
        ? "border-red-200 bg-red-50 text-red-800"
        : "border-[var(--hw-neutral-200)] bg-[var(--hw-neutral-50)] text-[var(--hw-neutral-700)]";
  const riskIndicators = ADVISORY_FACTORS
    .map(({ key, labelKey, fallbackLabel }) => ({
      factor: factorEvidence[key],
      label: t(labelKey, {}, fallbackLabel),
    }))
    .filter(({ factor }) =>
      factor?.status === "available" &&
      typeof factor.score === "number" &&
      factor.score > 0
    );
  const harvestWindow = item.harvest_window_start && item.harvest_window_end
    ? `${item.harvest_window_start} – ${item.harvest_window_end}`
    : null;

  return (
    <article
      className={`bg-white rounded-2xl border p-4 space-y-3 transition-all duration-700 ease-out ${
        isHighlighted
          ? "bg-[var(--hw-green-50)] border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)]"
          : "border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)]"
      }`}
    >
      <div className="flex items-start gap-3.5">
        <CommodityIllustration
          commodityId={item.commodity_id}
          commodityName={item.commodity_name}
          baseName={item.commodity_name}
          className="w-11 h-11 flex-shrink-0 mt-0.5"
        />
        <div className="flex-1 min-w-0 space-y-1">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <h3 className="text-[15px] font-bold text-black">
                <span>{item.commodity_name || "Crop"}</span>
                {item.commodity_variety && (
                  <span className="text-[14px] font-medium">
                    {" · "}{item.commodity_variety}
                  </span>
                )}
                {isPreferredCrop(
                  { id: item.commodity_id, name: item.commodity_name },
                  preferredCrops,
                ) && <PreferredStar className="w-4 h-4 text-amber-500" />}
              </h3>
            </div>
            <span className={`shrink-0 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${categoryTone}`}>
              {advisory || t("farmer.calendar.advisory_unavailable", {}, "Assessment unavailable")}
            </span>
          </div>
          {harvestWindow && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[14px] text-black">
              <span>
                {t(
                  "farmer.calendar.harvest_prefix",
                  { window: harvestWindow },
                  `Harvest: ${harvestWindow}`,
                )}
              </span>
            </div>
          )}
        </div>
      </div>

      <div className="border-t border-[var(--hw-neutral-100)] pt-3">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={isExpanded}
          className="w-full flex items-center gap-1.5 text-left text-[14px] font-semibold text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] transition-colors"
        >
          <span>
            {t("farmer.calendar.assessment_details_title", {}, "View detailed factors")}
          </span>
          <ArrowRight className="w-4 h-4 flex-shrink-0 text-[var(--hw-green-700)]" />
        </button>

        {isExpanded && (
          <div className="mt-3 space-y-2.5 pt-0.5 text-[14px]">
            {ADVISORY_FACTORS.map(({ key, labelKey, fallbackLabel, module, Icon }) => {
              const factor = factorEvidence[key];
              const label = t(labelKey, {}, fallbackLabel);
              const classification = factor?.status === "available"
                ? factor.classification || t("farmer.calendar.advisory_unavailable", {}, "Unavailable")
                : t("farmer.calendar.advisory_unavailable", {}, "Unavailable");
              const condition = resolveFactorCondition(
                module,
                factor?.classification,
                "",
                factor?.reason || "",
              );
              const colorClass = factor?.status === "available"
                ? condition.colorClass
                : "text-[var(--hw-neutral-500)]";
              return (
                <div key={key} className="flex items-start gap-2.5">
                  <Icon className={`w-4 h-4 flex-shrink-0 mt-0.5 ${colorClass}`} />
                  <div className="leading-snug text-black">
                    <p>
                      <span className="font-semibold text-black">{label}</span>
                      {" · "}
                      <span>{classification}</span>
                    </p>
                    {factor?.reason && (
                      <p className="text-[12px] text-[var(--hw-neutral-700)] mt-0.5">
                        {factor.reason}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}

            {riskIndicators.length > 0 && (
              <p className="text-[13px] text-amber-800 leading-snug">
                <span className="font-semibold">
                  {t("farmer.calendar.risk_indicators", {}, "Risk indicators")}:
                </span>{" "}
                {riskIndicators.map(({ label, factor }) => `${label} (${factor.classification})`).join(", ")}
              </p>
            )}

            <div className="pt-1.5">
              <button
                type="button"
                onClick={() =>
                  navigate("/farmer/market/factors", {
                    state: {
                      commodityId: item.commodity_id,
                      commodityName: item.commodity_name,
                      plantingDate: item.candidate_date,
                      expectedHarvestDate: item.harvest_window_end,
                      backPath: "/farmer/market",
                      backLabel: t("nav.market", {}, "Market"),
                      breadcrumbs: [
                        { label: t("nav.market", {}, "Market"), path: "/farmer/market" },
                        { label: item.commodity_name },
                        { label: t("farmer.advisory.detailed_factors_title", {}, "Detailed Factors") },
                      ],
                    },
                  })
                }
                className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-[var(--hw-green-700)] hover:text-[var(--hw-green-800)] transition-colors"
              >
                {t("farmer.calendar.view_detailed_factors", {}, "View detailed factors")}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </article>
  );
}

const SelectedDateDetails = ({
  year,
  month,
  day,
  markers = {},
  onClose,
  t,
}) => {
  const navigate = useNavigate();
  const { langCode } = useLanguage();
  const currentLang = langCode || "ceb";
  const rawMonthName = MONTH_NAMES[month - 1];
  const localizedMonth = t(`farmer.calendar.months.${rawMonthName.toLowerCase()}`, {}, rawMonthName);

  const fullDateLabel = `${localizedMonth} ${day}, ${year}`;
  const detailsTitle = t("farmer.calendar.selected_date.title", {}, currentLang === "ceb" ? "Inadlaw nga Detalye sa Kalendaryo ug Pag-uma" : currentLang === "tl" ? "Arawang Detalye ng Kalendaryo at Pagsasaka" : "Daily Calendar & Farming Details");

  // Crop Milestone
  const crop = markers?.crop || null;
  const cropPurpose = crop
    ? (currentLang === "ceb" ? crop.purposeCeb : currentLang === "tl" ? crop.purposeTl : crop.purposeEn)
    : null;
  const cropDesc = crop
    ? (currentLang === "ceb" ? crop.purposeDescCeb : currentLang === "tl" ? crop.purposeDescTl : crop.purposeDescEn)
    : null;

  // Weather Details
  const weather = markers?.weather || null;
  const weatherInfo = markers?.weatherInfo || null;
  const rainExplanation = weatherInfo
    ? explainRainfall(weatherInfo.rainfall, weatherInfo.rainProb, currentLang)
    : weather
    ? _weatherNote(weather, null, t)
    : null;

  // Market & Calendar Event Details
  const hasEvent = markers?.hasEvent || false;
  const isPayday = markers?.payday || false;
  const eventName = markers?.event || (isPayday ? t("farmer.calendar.selected_date.payday_note", {}, "Panahon sa sweldo. Gilaom nga mas taas ang gastos sa mga konsumer ug ang panginahanglan sa merkado.") : null);

  const hasCrop = Boolean(crop);
  const hasWeather = Boolean(weather || weatherInfo);
  const hasMarketEvent = Boolean(hasEvent || isPayday || eventName);

  const activeCardCount =
    (hasCrop ? 1 : 0) +
    (hasWeather ? 1 : 0) +
    (hasMarketEvent ? 1 : 0);

  const gridCls = activeCardCount <= 1
    ? "grid grid-cols-1"
    : activeCardCount === 2
    ? "grid grid-cols-1 md:grid-cols-2 gap-3"
    : "grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5";

  return (
    <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 sm:p-5 space-y-3.5 transition-all animate-fadeIn">
      {/* Top Header with Date and Close button */}
      <div className="flex items-center justify-between gap-3 pb-2.5 border-b border-[var(--hw-neutral-100)]">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[var(--hw-green-100)] text-[var(--hw-green-700)] flex items-center justify-center flex-shrink-0">
            <Calendar className="w-4 h-4" />
          </div>
          <div>
            <p className="text-[15px] sm:text-[16px] font-bold text-black">
              {fullDateLabel}
            </p>
            <p className="text-[12px] text-black">
              {detailsTitle}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-black hover:bg-[var(--hw-neutral-100)] transition-colors"
            aria-label="Close details"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {activeCardCount === 0 ? (
        <div className="bg-[var(--hw-neutral-50)] rounded-xl border border-[var(--hw-neutral-200)] p-5 text-center">
          <p className="text-[13px] text-black font-medium">
            {t("farmer.calendar.selected_date.no_notes_for_day", {}, "Walay iskedyul o pahinumdom niining petsaha.")}
          </p>
        </div>
      ) : (
        <div className={gridCls}>
          {/* 1. Crop Milestone Card — ONLY if crop exists */}
          {hasCrop && (
            <div className="bg-[var(--hw-neutral-50)] rounded-xl border border-[var(--hw-neutral-200)] p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-black">
                  <Sprout className="w-4 h-4 text-[var(--hw-green-700)] flex-shrink-0" />
                  <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                    {t("farmer.calendar.legend.crop_schedule", {}, "Crop Schedule")}
                  </span>
                </div>

                <div className="pt-0.5">
                  <div className="flex items-center gap-2.5 mb-2">
                    <CommodityIllustration
                      commodityId={crop.id}
                      commodityName={crop.name}
                      baseName={crop.name}
                      className="w-10 h-10 flex-shrink-0"
                    />
                    <div>
                      <p className="text-[14px] font-bold text-black leading-snug">
                        {crop.variant ? `${crop.name} (${crop.variant})` : crop.name}
                      </p>
                      <p className="text-[12px] text-[var(--hw-green-700)] font-semibold">
                        {cropPurpose}
                      </p>
                    </div>
                  </div>
                  <p className="text-[12px] text-black leading-relaxed">
                    {cropDesc || (crop.harvestStr ? `${t("farmer.calendar.selected_date.expected_harvest", {}, "Expected harvest")}: ${crop.harvestStr}` : "")}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate(crop.cropPlanId ? `/farmer/crops/${crop.cropPlanId}` : "/farmer/crops")}
                className="w-full flex items-center justify-center gap-2 bg-[var(--hw-green-700)] text-white px-3 py-2 rounded-xl text-xs font-semibold hover:bg-[var(--hw-green-800)] transition-colors mt-auto"
              >
                {t("farmer.calendar.selected_date.check_crop", {}, "Check this crop")}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 2. Weather Details Card — ONLY if weather exists */}
          {hasWeather && (
            <div className="bg-[var(--hw-neutral-50)] rounded-xl border border-[var(--hw-neutral-200)] p-4 flex flex-col justify-between space-y-3">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-black">
                    {weather ? (
                      <WIcon type={weather} />
                    ) : (
                      <Cloud className="w-4 h-4 text-black flex-shrink-0" />
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                      {t("farmer.calendar.selected_date.weather_note", {}, "Weather Note")}
                    </span>
                  </div>
                  {weatherInfo && weatherInfo.tempMax != null && (
                    <span className="text-[12px] font-bold text-black">
                      {Math.round(weatherInfo.tempMax)}°C / {Math.round(weatherInfo.tempMin ?? 22)}°C
                    </span>
                  )}
                </div>

                <div className="pt-0.5">
                  <p className="text-[13px] text-black leading-relaxed">
                    {rainExplanation || _weatherNote(weather, weatherInfo, t)}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => navigate("/farmer/market/weather")}
                className="w-full flex items-center justify-center gap-1.5 bg-white border border-[var(--hw-neutral-300)] text-black px-3 py-2 rounded-xl text-xs font-medium hover:bg-[var(--hw-neutral-100)] transition-colors mt-auto"
              >
                {t("farmer.calendar.view_weather", {}, "View weather")}
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* 3. Market & Calendar Events Card — ONLY if event exists */}
          {hasMarketEvent && (
            <div className="bg-[var(--hw-neutral-50)] rounded-xl border border-[var(--hw-neutral-200)] p-4 flex flex-col justify-start space-y-2">
              <div className="flex items-center gap-1.5 text-black">
                <CalendarClock className="w-4 h-4 flex-shrink-0 text-[var(--hw-green-700)]" />
                <span className="text-[11px] font-bold uppercase tracking-wider text-black">
                  {isPayday
                    ? t("farmer.calendar.selected_date.payday", {}, "Payday Period")
                    : t("farmer.calendar.selected_date.market_note", {}, "Market Note")}
                </span>
              </div>

              <div className="pt-0.5">
                <p className="text-[13px] text-black font-medium leading-relaxed">
                  {eventName}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

function RecommendationPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { t, langCode } = useLanguage();
  const [viewYear, setViewYear] = useState(() => Number(manilaTodayParts().year));
  const [viewMonth, setViewMonth] = useState(() => Number(manilaTodayParts().month));
  const [selectedDay, setSelectedDay] = useState(null);
  const [classificationFilter, setClassificationFilter] = useState("all");
  const [commodityFilter, setCommodityFilter] = useState("all");
  const [varietyFilter, setVarietyFilter] = useState("all");
  const [expandedAdvisoryId, setExpandedAdvisoryId] = useState(null);
  const initializedAdvisoryExpansion = useRef(false);

  // Highlight requested crop briefly (e.g. from notification click)
  const highlightParam =
    searchParams.get("highlight") ||
    searchParams.get("commodity") ||
    searchParams.get("commodity_id");
  const [highlightedCropId, setHighlightedCropId] = useState(highlightParam);

  // 3-second temporary highlight timer
  useEffect(() => {
    if (!highlightParam) return;
    setHighlightedCropId(highlightParam);
    const timer = setTimeout(() => {
      setHighlightedCropId(null);
    }, 3000);
    return () => clearTimeout(timer);
  }, [highlightParam]);

  // Farmer profile coordinates reused by the weather advisory query (defaults to Davao City center)
  const { data: profileData } = useQuery({
    queryKey: ["farmer", "profile"],
    queryFn: fetchFarmerProfile,
    staleTime: 1000 * 60 * 5,
    initialData: () => queryClient.getQueryData(["farmer", "profile"]) || queryClient.getQueryData(["dashboard", "profile"]),
  });
  const preferredCrops = useMemo(
    () => profileData?.preferred_crops || profileData?.preferredCrops || [],
    [profileData],
  );
  const weatherLat = profileData?.latitude ?? DAVAO_CITY_FALLBACK_COORDINATES.latitude;
  const weatherLon = profileData?.longitude ?? DAVAO_CITY_FALLBACK_COORDINATES.longitude;

  // Reuse prefetched market calendar
  const { data: rawMarketEvents = [], isLoading: eventsLoading } = useQuery({
    queryKey: ["marketCalendar", "v2"],
    queryFn: async () => {
      const res = await apiGet("/market/calendar");
      if (!res.ok) return [];
      const data = await parseResponse(res);
      return data.items || [];
    },
    staleTime: 1000 * 60 * 5,
    refetchOnMount: refetchOnMountIfOnline("always"),
  });

  // Use normalized farmer crop plans
  const { crops: cropPlansData = [], loading: plansLoading } = useCrops();

  // Read the latest snapshot the scheduler persisted. The page never evaluates:
  // that path writes the recommendation run and can contend with the scheduler.
  const evaluationDate = currentPlantingEvaluationDate();
  const {
    data: recommendationsData,
    isLoading: recommendationsLoading,
    isError: recommendationsError,
  } = useQuery({
    queryKey: plantingOpportunitiesKey(evaluationDate),
    queryFn: fetchPlantingOpportunities,
    staleTime: 1000 * 60 * 30,
    refetchOnMount: refetchOnMountIfOnline(true),
    refetchOnWindowFocus: true,
  });

  const displayableRecommendations = useMemo(() => {
    return (recommendationsData?.items || []).filter(isDisplayableAdvisory);
  }, [recommendationsData]);

  // Weather forecast — fills the calendar's daily weather note + icons
  const { data: weatherData } = useQuery({
    queryKey: ["weather", "advisory", weatherLat, weatherLon],
    queryFn: async () => {
      const res = await apiGet(`/weather/advisory?latitude=${weatherLat}&longitude=${weatherLon}`);
      if (!res.ok) return null;
      return parseResponse(res);
    },
    enabled: true,
    staleTime: 1000 * 60 * 30,
    refetchOnMount: refetchOnMountIfOnline(true),
  });

  const weatherForecastList = useMemo(
    () => firstFourteenWeatherForecasts(weatherData),
    [weatherData]
  );

  // Build calendar data from cached data
  const calendarData = useMemo(
    () => ({
      [monthKey(viewYear, viewMonth)]: addOpportunityMarkers(
        buildCalendarMarkers(rawMarketEvents, cropPlansData, weatherForecastList, viewYear, viewMonth),
        displayableRecommendations,
        viewYear,
        viewMonth,
      ),
    }),
    [rawMarketEvents, cropPlansData, weatherForecastList, displayableRecommendations, viewYear, viewMonth]
  );

  const key = monthKey(viewYear, viewMonth);
  const dayMarkers = calendarData[key] ?? {};
  const rawMonthName = MONTH_NAMES[viewMonth - 1];
  const localizedMonth = t(`farmer.calendar.months.${rawMonthName.toLowerCase()}`, {}, rawMonthName);
  const selMarkers = selectedDay !== null ? dayMarkers[selectedDay] ?? null : null;
  const advisoryDate = selectedDay !== null
    ? `${viewYear}-${String(viewMonth).padStart(2, "0")}-${String(selectedDay).padStart(2, "0")}`
    : recommendationsData?.evaluation_date || evaluationDate;
  const [advisoryYear, advisoryMonth, advisoryDay] = advisoryDate.split("-");
  const advisoryMonthName = MONTH_NAMES[Number(advisoryMonth) - 1];
  const advisoryMonthLabel = advisoryMonthName
    ? t(`farmer.calendar.months.${advisoryMonthName.toLowerCase()}`, {}, advisoryMonthName)
    : "";
  const advisoryDateLabel = advisoryMonthLabel
    ? `${advisoryMonthLabel} ${advisoryDay}, ${advisoryYear}`
    : advisoryDate;
  const plantingAdvisoriesTitle = t(
    "farmer.calendar.planting_advisories_for",
    { date: advisoryDateLabel },
    `Planting Advisories for ${advisoryDateLabel}`,
  );

  const commodityOptions = useMemo(() => {
    const options = new Map();
    displayableRecommendations.forEach((item) => {
      if (item.commodity_id) {
        options.set(item.commodity_id, item.commodity_name || item.commodity_id);
      }
    });
    return Array.from(options, ([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [displayableRecommendations]);

  const varietyOptions = useMemo(() => {
    const varieties = new Set(
      displayableRecommendations
        .filter((item) => commodityFilter === "all" || item.commodity_id === commodityFilter)
        .map((item) => item.commodity_variety || "__unspecified__"),
    );
    return Array.from(varieties).sort((a, b) => a.localeCompare(b));
  }, [displayableRecommendations, commodityFilter]);

  const advisoriesForDate = useMemo(
    () => displayableRecommendations.filter((item) => item.candidate_date === advisoryDate),
    [displayableRecommendations, advisoryDate],
  );

  const filteredAdvisories = useMemo(() => {
    return advisoriesForDate
      .filter((item) => {
        const category = item.advisory_category;
        const variety = item.commodity_variety || "__unspecified__";
        return (
          (classificationFilter === "all" || category === classificationFilter) &&
          (commodityFilter === "all" || item.commodity_id === commodityFilter) &&
          (varietyFilter === "all" || variety === varietyFilter)
        );
      })
      .sort((a, b) =>
        ADVISORY_CATEGORY_ORDER.indexOf(a.advisory_category) -
          ADVISORY_CATEGORY_ORDER.indexOf(b.advisory_category) ||
        (a.commodity_name || "").localeCompare(b.commodity_name || "") ||
        (a.commodity_variety || "").localeCompare(b.commodity_variety || ""),
      );
  }, [
    advisoriesForDate,
    classificationFilter,
    commodityFilter,
    varietyFilter,
  ]);

  useEffect(() => {
    if (initializedAdvisoryExpansion.current || displayableRecommendations.length === 0) return;
    const firstAdvisory =
      displayableRecommendations.find((item) => item.commodity_id === "COM-0004") ||
      displayableRecommendations[0];
    setExpandedAdvisoryId(firstAdvisory.id);
    initializedAdvisoryExpansion.current = true;
  }, [displayableRecommendations]);

  // Auto-scroll to an advisory matching a linked crop.
  useEffect(() => {
    if (!highlightedCropId || displayableRecommendations.length === 0) return;
    const target = displayableRecommendations.find(
      (item) =>
        item.commodity_id === highlightedCropId ||
        (item.commodity_name || "").toLowerCase() === highlightedCropId.toLowerCase()
    );
    if (target) {
      setExpandedAdvisoryId(target.id);
      const el = document.getElementById(`planting-advisory-${target.id}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }
  }, [highlightedCropId, displayableRecommendations]);

  const prevMonth = () => {
    if (viewMonth === 1) {
      setViewYear((y) => y - 1);
      setViewMonth(12);
    } else setViewMonth((m) => m - 1);
    setSelectedDay(null);
  };

  const nextMonth = () => {
    if (viewMonth === 12) {
      setViewYear((y) => y + 1);
      setViewMonth(1);
    } else setViewMonth((m) => m + 1);
    setSelectedDay(null);
  };

  const handleSelectDay = (day) => setSelectedDay((d) => (d === day ? null : day));

  const loading = eventsLoading && plansLoading;

  if (loading) {
    return (
      <div className="px-4 md:px-8 lg:px-10 py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto space-y-6">
        <div className="space-y-1">
          <Skeleton className="h-7 w-40 rounded" />
          <Skeleton className="h-4 w-64 rounded" />
        </div>
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 space-y-3 animate-pulse">
          <div className="flex items-center justify-between">
            <Skeleton className="h-5 w-32 rounded" />
            <Skeleton className="h-8 w-20 rounded-xl" />
          </div>
          <div className="grid grid-cols-7 gap-2 pt-2">
            {Array.from({ length: 14 }).map((_, i) => (
              <Skeleton key={i} className="h-10 rounded-xl" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="px-4 md:px-8 lg:px-10 py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto space-y-4 sm:space-y-5">
      {/* ── 1. Page Header ── */}
      <div>
        <h1 className="text-[22px] md:text-3xl font-bold text-black leading-tight">
          {t("farmer.calendar.page_title", {}, "Crop Calendar")}
        </h1>
        <p className="text-[14px] sm:text-[15px] text-black mt-0.5">
          {t("farmer.calendar.page_subtitle", {}, "Track crop schedules and harvest timing.")}
        </p>
      </div>

      <WeatherLocationBanner />

      {/* ── 2. Crop Calendar Card ── */}
      <section className="space-y-4">
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-3.5 sm:p-4 md:p-5 w-full">
          {/* Month navigator */}
          <div className="flex items-center justify-between mb-2.5 sm:mb-3">
            <button
              type="button"
              onClick={prevMonth}
              className="p-2 rounded-lg hover:bg-[var(--hw-neutral-100)] text-black transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <p className="font-bold text-[16px] text-black">
              {localizedMonth} {viewYear}
            </p>
            <button
              type="button"
              onClick={nextMonth}
              className="p-2 rounded-lg hover:bg-[var(--hw-neutral-100)] text-black transition-colors"
              aria-label="Next month"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>

          <CalendarGrid
            year={viewYear}
            month={viewMonth}
            selectedDay={selectedDay}
            onSelectDay={handleSelectDay}
            calendarData={calendarData}
          />

          {/* Legend matching weather cards, events, and crop milestones */}
          <div className="mt-3.5 pt-2.5 border-t border-[var(--hw-neutral-100)] space-y-2 text-[11px] sm:text-[12px] text-black">
            <div className="flex flex-wrap items-center gap-3.5 sm:gap-5">
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] sm:text-[15px] leading-none select-none flex-shrink-0" role="img" aria-label="light rain">🌦️</span>
                <span>{t("farmer.calendar.legend.light_rain", {}, "Light rain")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] sm:text-[15px] leading-none select-none flex-shrink-0" role="img" aria-label="heavy rain">⛈️</span>
                <span>{t("farmer.calendar.legend.heavy_rain", {}, "Heavy rain")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] sm:text-[15px] leading-none select-none flex-shrink-0" role="img" aria-label="hot days">☀️</span>
                <span>{t("farmer.calendar.legend.hot_days", {}, "Hot days")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] sm:text-[15px] leading-none select-none flex-shrink-0" role="img" aria-label="events">📅</span>
                <span>{t("farmer.calendar.legend.events", {}, "Mga Events")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="text-[14px] sm:text-[15px] leading-none select-none flex-shrink-0" role="img" aria-label="crop schedule">🌱</span>
                <span>{t("farmer.calendar.legend.crop_schedule", {}, "Iskedyul sa tanom")}</span>
              </div>
            </div>
            <div
              role="group"
              aria-label="Planting advisory indicators"
              className="flex flex-wrap items-center gap-3.5 sm:gap-5"
            >
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-green-600" aria-hidden="true" />
                <span>{t("farmer.calendar.advisory_recommended", {}, "Recommended")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
                <span>{t("farmer.calendar.advisory_caution", {}, "Proceed with Caution")}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-red-600" aria-hidden="true" />
                <span>{t("farmer.calendar.advisory_avoid", {}, "Avoid for Now")}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Selected date details container — placed directly BELOW the calendar container */}
        {selectedDay !== null && (
          <SelectedDateDetails
            year={viewYear}
            month={viewMonth}
            day={selectedDay}
            markers={selMarkers || {}}
            onClose={() => setSelectedDay(null)}
            t={t}
          />
        )}
      </section>

      {/* ── 3. Rolling planting advisories ── */}
      {(recommendationsLoading || recommendationsError || advisoriesForDate.length > 0) && <section className="space-y-2.5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-[15px] font-bold text-black leading-tight">
              {plantingAdvisoriesTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={() => navigate("/farmer/prices")}
            className="text-[14px] font-semibold text-[var(--hw-green-700)] hover:underline whitespace-nowrap flex-shrink-0"
          >
            {t("farmer.calendar.view_all_crops", {}, "View all crops")}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <label className="min-w-0 space-y-1 text-xs font-medium text-[var(--hw-neutral-700)]">
            {t("farmer.calendar.filter_classification", {}, "Advisory classification")}
            <select
              aria-label={t("farmer.calendar.filter_classification", {}, "Advisory classification")}
              value={classificationFilter}
              onChange={(event) => setClassificationFilter(event.target.value)}
              className="w-full min-w-0 rounded-lg border border-[var(--hw-neutral-300)] bg-white px-2.5 py-2 text-sm text-black"
            >
              <option value="all">{t("farmer.calendar.filter_all", {}, "All classifications")}</option>
              <option value="Recommended">{t("farmer.calendar.advisory_recommended", {}, "Recommended")}</option>
              <option value="Proceed with Caution">{t("farmer.calendar.advisory_caution", {}, "Proceed with Caution")}</option>
              <option value="Avoid for Now">{t("farmer.calendar.advisory_avoid", {}, "Avoid for Now")}</option>
            </select>
          </label>

          <label className="min-w-0 space-y-1 text-xs font-medium text-[var(--hw-neutral-700)]">
            {t("farmer.calendar.filter_commodity", {}, "Commodity")}
            <select
              aria-label={t("farmer.calendar.filter_commodity", {}, "Commodity")}
              value={commodityFilter}
              onChange={(event) => {
                setCommodityFilter(event.target.value);
                setVarietyFilter("all");
              }}
              className="w-full min-w-0 rounded-lg border border-[var(--hw-neutral-300)] bg-white px-2.5 py-2 text-sm text-black"
            >
              <option value="all">{t("farmer.calendar.filter_all_commodities", {}, "All commodities")}</option>
              {commodityOptions.map((option) => (
                <option key={option.id} value={option.id}>{option.name}</option>
              ))}
            </select>
          </label>

          <label className="min-w-0 space-y-1 text-xs font-medium text-[var(--hw-neutral-700)]">
            {t("farmer.calendar.filter_variety", {}, "Variety")}
            <select
              aria-label={t("farmer.calendar.filter_variety", {}, "Variety")}
              value={varietyFilter}
              onChange={(event) => setVarietyFilter(event.target.value)}
              className="w-full min-w-0 rounded-lg border border-[var(--hw-neutral-300)] bg-white px-2.5 py-2 text-sm text-black"
            >
              <option value="all">{t("farmer.calendar.filter_all_varieties", {}, "All varieties")}</option>
              {varietyOptions.map((variety) => (
                <option key={variety} value={variety}>
                  {variety === "__unspecified__"
                    ? t("farmer.calendar.variety_unspecified", {}, "Unspecified variety")
                    : variety}
                </option>
              ))}
            </select>
          </label>
        </div>

        {recommendationsLoading ? (
          <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] p-4 space-y-3">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
          </div>
        ) : recommendationsError ? (
          <div role="alert" className="bg-white rounded-2xl border border-red-200 p-5 text-sm text-red-800">
            {t("farmer.calendar.advisory_load_error", {}, "Planting advisories could not be loaded. Please try again.")}
          </div>
        ) : displayableRecommendations.length === 0 || filteredAdvisories.length === 0 ? (
          null
        ) : (
          <div
            role="region"
            aria-label={plantingAdvisoriesTitle}
            className="h-[354px] overflow-y-auto overscroll-y-contain scroll-smooth snap-y snap-mandatory space-y-3 pr-1 pb-4"
          >
            {filteredAdvisories.map((item) => (
              <div id={`planting-advisory-${item.id}`} key={item.id} className="snap-start">
                <PlantingAdvisoryCard
                  item={item}
                  t={t}
                  preferredCrops={preferredCrops}
                  isExpanded={expandedAdvisoryId === item.id}
                  onToggle={() =>
                    setExpandedAdvisoryId((current) => current === item.id ? null : item.id)
                  }
                  isHighlighted={
                    Boolean(highlightedCropId) &&
                    (item.commodity_id === highlightedCropId ||
                      (item.commodity_name || "").toLowerCase() === highlightedCropId.toLowerCase())
                  }
                />
              </div>
            ))}
          </div>
        )}
      </section>}

      {/* ── 4. Weather Note Card (Image 3) ── */}
      <section>
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center flex-shrink-0">
              <CloudRain className="w-5 h-5" />
            </div>
            <h3 className="text-[15px] font-bold text-black">
              {t("farmer.calendar.weather_note_title", {}, "Weather note")}
            </h3>
          </div>
          <button
            type="button"
            onClick={() => navigate("/farmer/market/weather")}
            className="w-full flex items-center justify-center gap-2 bg-white border border-[var(--hw-neutral-300)] text-black hover:bg-[var(--hw-neutral-50)] py-2.5 px-4 rounded-xl text-sm font-semibold transition-colors"
          >
            {t("farmer.calendar.view_weather", {}, "View weather")}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>

      {/* ── 5. Check a crop before planting Card ── */}
      <section>
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-green-50 text-[var(--hw-green-700)] flex items-center justify-center flex-shrink-0">
              <Sprout className="w-5 h-5" />
            </div>
            <h3 className="text-[15px] font-bold text-black">
              {t("farmer.calendar.check_crop_title", {}, "Check a crop before planting")}
            </h3>
          </div>
          <p className="text-[13px] text-black leading-snug">
            {t("farmer.calendar.check_crop_desc", {}, "Enter your crop, farm size, cost, and expected harvest to get a recommendation.")}
          </p>
          <button
            type="button"
            onClick={() => navigate("/farmer/assess")}
            className="w-full bg-[var(--hw-green-700)] hover:bg-[var(--hw-green-800)] text-white font-semibold py-3 rounded-full flex items-center justify-center gap-2 transition-colors text-sm"
          >
            {t("farmer.calendar.start_check", {}, "Start check")}
            <ArrowRight className="w-4 h-4" />
          </button>
        </div>
      </section>
    </div>
  );
}

export { RecommendationPage as default };
