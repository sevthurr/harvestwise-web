/**
 * PlantingSuitabilityCard — monthly crop advisories on the farmer dashboard.
 *
 * Aligned with the Crop Calendar: displays each crop's monthly advisory.
 * Clicking a crop proceeds to the detailed factors view (/farmer/market/factors).
 */
import { useEffect, useRef, useState, useMemo } from "react";
import { useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertOctagon, AlertTriangle, CheckCircle2, Sprout } from "lucide-react";
import { CommodityIllustration } from "../../../global/components/shared/CommodityIllustrations";
import { useLanguage } from "../../../global/contexts/LanguageContext";
import { SkeletonListRow } from "../shared/FarmerSkeletons";
import {
  fetchMonthlyRecommendations,
  monthlyRecommendationsKey,
} from "../../../global/hooks/useFarmerPrefetch";
import { refetchOnMountIfOnline } from "../../../global/lib/queryClient";
import { sortWithPreferredFirst, isPreferredCrop } from "../../utils/cropPreferences";
import { PreferredStar } from "../shared/PreferredStar";
import { isHWCommodity } from "../../../global/data/commodities";
import { toCamelCase } from "../../../global/utils/apiTransforms";
import { ADVISORY_CODES, normalizeAdvisoryCode } from "../../utils/farmerCodes";
import { recommendationSummary, localizeRecommendationExplanation } from "../../utils/plantingLabels";

const ADVISORY_CONFIG = {
  [ADVISORY_CODES.RECOMMENDED]: {
    Icon: CheckCircle2,
    color: "text-[var(--hw-green-700)]",
    labelKey: "farmer.advisory.labels.recommended",
    fallback: "Recommended",
  },
  [ADVISORY_CODES.PROCEED_WITH_CAUTION]: {
    Icon: AlertTriangle,
    color: "text-amber-600",
    labelKey: "farmer.advisory.labels.proceed_with_caution",
    fallback: "Proceed with Caution",
  },
  [ADVISORY_CODES.AVOID_FOR_NOW]: {
    Icon: AlertOctagon,
    color: "text-red-500",
    labelKey: "farmer.advisory.labels.avoid_for_now",
    fallback: "Avoid for Now",
  },
};

export function getAdvisoryConfig(advisory) {
  return ADVISORY_CONFIG[advisory] || ADVISORY_CONFIG[ADVISORY_CODES.RECOMMENDED];
}

/** Normalize the full monthly advisory response used by the home card. */
export function getDashboardAdvisories(rawRecommendations = []) {
  const seen = new Set();
  return rawRecommendations.reduce((result, raw) => {
    const rec = { ...raw, ...toCamelCase(raw) };
    const id = rec.commodityId || rec.commodity_id;
    const name = rec.commodityName || rec.commodity_name || "Crop";
    if (!id || seen.has(id) || (!isHWCommodity(name) && !isHWCommodity(id))) return result;
    if (rec.isTop10 === false || rec.is_top10 === false) return result;

    seen.add(id);
    result.push({
      ...rec,
      id,
      name,
      advisory: normalizeAdvisoryCode(rec.advisoryCategory || rec.advisory) || ADVISORY_CODES.RECOMMENDED,
      explanation: rec.explanation || "",
    });
    return result;
  }, []);
}

/**
 * Normalizes snake_case crop payloads. Exported for test compatibility.
 */
export function normalizeCrop(raw) {
  if (!raw) return null;
  return {
    ...raw,
    commodityId: raw.commodity_id,
    excludedRef: raw.excluded_ref,
    advisoryText: raw.advisory_text,
    suitableDays: raw.suitable_days,
    assessedDays: raw.assessed_days,
    ruleCount: raw.rule_count,
    missingGroups: raw.missing_groups ?? [],
  };
}

function useOverflowHint(revision) {
  const ref = useRef(null);
  const [scrollable, setScrollable] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const measure = () => setScrollable(el.scrollHeight - el.clientHeight > 4);
    measure();
    const observer =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(measure) : null;
    observer?.observe(el);
    window.addEventListener("resize", measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [revision]);

  return [ref, scrollable];
}

export default function PlantingSuitabilityCard({ preferredCropIds = [], preferredCrops = [] }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const now = new Date();
  const formattedRefMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

  const { data: recommendationsData, isLoading, isError, fetchStatus } = useQuery({
    queryKey: monthlyRecommendationsKey(formattedRefMonth),
    queryFn: () => fetchMonthlyRecommendations(formattedRefMonth),
    staleTime: 1000 * 60 * 30,
    refetchOnMount: refetchOnMountIfOnline(true),
  });

  const rawRecommendations = useMemo(() => {
    if (recommendationsData?.items?.length) return recommendationsData.items;
    if (typeof navigator !== "undefined" && navigator.onLine !== false) return [];
    if (!isError && fetchStatus !== "paused") return [];
    const legacy = queryClient.getQueryData(["market", "monthly-recommendations"]);
    if (legacy?.items?.length) return legacy.items;
    // Older persisted bundles kept only the dashboard projection. Rebuild the
    // small raw shape this card needs rather than showing an empty offline card.
    return (queryClient.getQueryData(["dashboard", "recommendations"]) || []).map((rec) => ({
      commodity_id: rec.id,
      commodity_name: rec.name,
      advisory_category: rec.advisoryCategory || "Recommended",
    }));
  }, [recommendationsData, queryClient, isError, fetchStatus]);

  const recommendedCrops = useMemo(() => {
    const result = getDashboardAdvisories(rawRecommendations).map((rec) => {
      const summaryText = recommendationSummary(rec, t);
      const localizedExplanation = localizeRecommendationExplanation(rec, t);
      return {
        ...rec,
        advisoryText: summaryText && summaryText !== rec.explanation
          ? summaryText
          : localizedExplanation || rec.explanation,
      };
    });

    const prefSource = preferredCrops && preferredCrops.length > 0 ? preferredCrops : preferredCropIds;
    return sortWithPreferredFirst(result, prefSource);
  }, [rawRecommendations, t, preferredCrops, preferredCropIds]);

  const [cropsListRef, cropsScrollable] = useOverflowHint(`${recommendedCrops.length}:${isLoading}`);

  const handleViewDetails = (crop) => {
    const advisoryConfig = getAdvisoryConfig(crop.advisory);
    navigate("/farmer/market/factors", {
      state: {
        commodityId: crop.id,
        commodityName: crop.name,
        title: `${crop.name} — ${t("farmer.advisory.detailed_factors_title", {}, "Detailed Factors")}`,
        subtitle: `${t("farmer.advisory.assessment_result_title", {}, "Assessment result")} · ${t(advisoryConfig.labelKey, {}, advisoryConfig.fallback)}`,
        breadcrumbs: [
          { label: t("farmer.dashboard.title", {}, "Dashboard"), path: "/farmer" },
          { label: crop.name },
          { label: t("farmer.advisory.detailed_factors_title", {}, "Detailed Factors") },
        ],
        backPath: "/farmer",
        backLabel: t("farmer.dashboard.title", {}, "Dashboard"),
        advisoryCode: crop.advisory,
        advisoryLabel: t(advisoryConfig.labelKey, {}, advisoryConfig.fallback),
      },
    });
  };

  return (
    <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] flex-1 flex flex-col min-h-0 overflow-hidden">
      {isLoading ? (
        <div className="divide-y divide-[var(--hw-neutral-100)]">
          <SkeletonListRow />
          <SkeletonListRow />
          <SkeletonListRow />
        </div>
      ) : recommendedCrops.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 sm:p-8 text-center min-h-[200px]">
          <div className="w-12 h-12 rounded-full bg-[var(--hw-neutral-100)] flex items-center justify-center text-[var(--hw-neutral-400)] mb-2.5">
            <Sprout className="w-6 h-6" />
          </div>
          <p className="text-[13px] sm:text-[14px] font-medium text-[var(--hw-neutral-600)] max-w-[260px] leading-snug">
            {t("farmer.plantingSuitability.no_recommendations", {}, "No planting recommendations available right now.")}
          </p>
        </div>
      ) : (
        <>
          <div className="relative flex-1 flex flex-col min-h-0">
            <div
              ref={cropsListRef}
              className="divide-y divide-[var(--hw-neutral-100)] flex-1 min-h-0 max-h-[240px] overflow-y-auto [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden"
            >
              {recommendedCrops.map((crop) => (
                (() => {
                  const advisoryConfig = getAdvisoryConfig(crop.advisory);
                  const AdvisoryIcon = advisoryConfig.Icon;
                  return (
                <button
                  key={crop.id}
                  type="button"
                  onClick={() => handleViewDetails(crop)}
                  className="w-full flex items-center gap-3 px-4 py-2.5 h-[80px] hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
                >
                  <span className={`w-1 self-stretch rounded-full flex-shrink-0 ${advisoryConfig.color.replace("text-", "bg-")}`} />
                  <CommodityIllustration
                    commodityId={crop.id}
                    commodityName={crop.name}
                    baseName={crop.name}
                    className="w-9 h-9 flex-shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className={`flex items-center gap-1.5 mb-0.5 ${advisoryConfig.color}`}>
                      <AdvisoryIcon className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="text-[12px] font-semibold">
                        {t(advisoryConfig.labelKey, {}, advisoryConfig.fallback)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 min-w-0">
                      <p className="text-[14px] font-semibold text-[var(--hw-neutral-900)] truncate">
                        {crop.variety ? `${crop.name} (${crop.variety})` : crop.name}
                      </p>
                      {isPreferredCrop(crop, preferredCrops && preferredCrops.length > 0 ? preferredCrops : preferredCropIds) && (
                        <PreferredStar className="w-4 h-4 text-amber-500" />
                      )}
                    </div>
                    <p className="text-[12px] text-[var(--hw-neutral-600)] truncate">
                      {crop.advisoryText || t("farmer.dashboard.no_advisory_details", {}, "No additional advisory details available.")}
                    </p>
                  </div>
                  <span className="flex-shrink-0 text-[12px] font-medium text-[var(--hw-green-700)] hover:opacity-70 whitespace-nowrap pt-0.5">
                    {t("farmer.dashboard.view_guide", {}, "View guide")}
                  </span>
                </button>
                  );
                })()
              ))}
            </div>
          </div>
          {cropsScrollable && (
            <div className="flex-shrink-0 flex items-center justify-center border-t border-[var(--hw-neutral-100)] bg-[var(--hw-neutral-50)] px-4 py-2 text-[12px] font-medium text-[var(--hw-neutral-700)]">
              {t("farmer.dashboard.scroll_more_prices", {}, "Scroll to see more")}
            </div>
          )}
        </>
      )}
    </div>
  );
}
