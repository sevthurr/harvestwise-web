import { useState, useEffect, useMemo } from "react";
import { useParams, useNavigate } from "react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { TrendingUp, TrendingDown, Minus, RefreshCw, ChevronRight, BarChart2, X, Info, AlertCircle } from "lucide-react";
import { useLanguage } from "../../global/contexts/LanguageContext";
import { CommodityIllustration } from "../../global/components/shared/CommodityIllustrations";
import { Breadcrumb } from "../components/shared/Breadcrumb";
import { toCamelCase, formatPrice, manilaTodayIso } from "../../global/utils/apiTransforms";
import { apiGet, parseResponse } from "../../global/api";
import { Skeleton } from "../components/shared/FarmerSkeletons";
import {
  fetchSupportedPricesList,
  allVarietyRecordsKey,
  SUPPORTED_PRICES_KEY,
} from "../../global/hooks/useFarmerPrefetch";


const PRICE_TYPE_KEY = {
  "bangkerohan": "bangkerohan_retail",
  "bangkerohan-wholesale": "bangkerohan_wholesale",
  "dftc-retail": "dftc_retail",
  "dftc-wholesale": "dftc_wholesale"
};

const MARKET_LABEL = {
  "bangkerohan": "Bangkerohan Retail",
  "bangkerohan-wholesale": "Bangkerohan Wholesale",
  "dftc-retail": "Davao Food Terminal Complex (DFTC) Retail",
  "dftc-wholesale": "Davao Food Terminal Complex (DFTC) Wholesale"
};

const RECORDS_DATE_RANGE_OPTIONS = [
  { days: 7, key: "farmer.commodityDetail.last_7_days", fallback: "Last 7 days" },
  { days: 14, key: "farmer.commodityDetail.last_14_days", fallback: "Last 14 days" },
  { days: 21, key: "farmer.commodityDetail.last_21_days", fallback: "Last 21 days" },
  { days: 28, key: "farmer.commodityDetail.last_28_days", fallback: "Last 28 days" },
];

function subtractDaysIso(isoDateStr, daysToSubtract) {
  const [y, m, d] = String(isoDateStr).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - daysToSubtract);
  return dt.toISOString().slice(0, 10);
}

const DIR_CFG = {
  Rising: { color: "text-emerald-600", Icon: TrendingUp },
  Falling: { color: "text-red-500", Icon: TrendingDown },
  Stable: { color: "text-blue-500", Icon: Minus },
  default: { color: "text-[var(--hw-neutral-500)]", Icon: Minus }
};

const VOLATILITY_REASON_I18N = {
  "Increased Supply": { ceb: "Midaghan ang Suplay", tl: "Dumami ang Suplay" },
  "Decreased Supply": { ceb: "Mimenos ang Suplay", tl: "Bumaba ang Suplay" },
  "Oversupply in Market": { ceb: "Sobra nga Suplay sa Palengke", tl: "Labis na Suplay sa Pamilihan" },
  "Limited Harvest Volume": { ceb: "Gamay nga Ani", tl: "Mababang Dami ng Ani" },
  "Crop Failure": { ceb: "Pagkadaot sa Tanom", tl: "Pagkasira ng Pananim" },
  "Increased Consumer Demand": { ceb: "Misaka ang Panginahanglan", tl: "Tumaas ang Pangangailangan" },
  "Decreased Consumer Demand": { ceb: "Miubos ang Panginahanglan", tl: "Bumaba ang Pangangailangan" },
  "Seasonal Demand Increase": { ceb: "Panahon sa Pagsaka sa Panginahanglan", tl: "Pana-panahong Pagtaas ng Pangangailangan" },
  "Seasonal Demand Decrease": { ceb: "Panahon sa Pag-ubos sa Panginahanglan", tl: "Pana-panahong Pagbaba ng Pangangailangan" },
  "Heavy Rainfall": { ceb: "Kusog nga Ulan", tl: "Malakas na Ulan" },
  "Drought": { ceb: "Ting-uga", tl: "Tagtuyot" },
  "Flooding": { ceb: "Baha", tl: "Baha" },
  "Typhoon": { ceb: "Bagyo", tl: "Bagyo" },
  "Extreme Heat": { ceb: "Grabe nga Kainit", tl: "Matinding Init" },
  "Transportation Cost Increase": { ceb: "Pagsaka sa Plete sa Paghatod", tl: "Pagtaas ng Gastos sa Transportasyon" },
  "Fuel Price Increase": { ceb: "Pagsaka sa Presyo sa Gasolina", tl: "Pagtaas ng Presyo ng Krudo" },
  "Delivery Delays": { ceb: "Kadelatar sa Paghatod", tl: "Pagkaantala ng Paghahatid" },
  "Market Access Issues": { ceb: "Kalisod sa Pag-access sa Palengke", tl: "Kahirapan sa Pag-access sa Pamilihan" },
  "Trader Buying Surge": { ceb: "Kalit nga Pagpamalit sa mga Komprador", tl: "Biglaang Pamimili ng mga Komprador" },
  "Import Competition": { ceb: "Kompetisyon sa Import", tl: "Kompetisyon mula sa Import" },
  "Export Demand Increase": { ceb: "Pagsaka sa Demand sa Export", tl: "Pagtaas ng Demand sa Export" },
  "Competition from Alternative Products": { ceb: "Kompetisyon sa Alternatibong Produkto", tl: "Kompetisyon mula sa Ibang Produkto" },
  "Government Intervention": { ceb: "Interbensyon sa Gobyerno", tl: "Interbensyon ng Gobyerno" },
  "Pest Infestation": { ceb: "Peste sa Tanom", tl: "Peste sa Pananim" },
  "Disease Outbreak": { ceb: "Sakit sa Tanom", tl: "Sakit sa Pananim" },
  "Delayed Harvest": { ceb: "Nadelatar nga Pag-ani", tl: "Naantalang Pag-ani" },
  "Early Harvest": { ceb: "Sayo nga Pag-ani", tl: "Maagang Pag-ani" },
  "Other": { ceb: "Uban pa", tl: "Iba pa" },
};

const segCls = (active) =>
  `flex-1 min-w-0 py-2 text-[11px] sm:text-[12px] font-medium transition-colors text-center leading-tight px-1 break-words ${
    active ? "bg-[var(--hw-green-700)] text-white" : "text-[var(--hw-neutral-900)] hover:bg-[var(--hw-neutral-50)]"
  }`;

const periodChipCls = (active) =>
  `px-3 py-1.5 rounded-full text-[13px] font-medium border transition-colors flex-shrink-0 ${
    active
      ? "bg-[var(--hw-green-700)] border-[var(--hw-green-700)] text-white"
      : "bg-white border-[var(--hw-neutral-200)] text-[var(--hw-neutral-900)] hover:bg-[var(--hw-neutral-50)]"
  }`;

function CommodityDetailPage() {
  const { t, langCode, effectiveLanguage } = useLanguage();
  const currentLang = langCode || effectiveLanguage || "ceb";
  const { commodityId } = useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [market, setMarket] = useState("bangkerohan");
  const [period, setPeriod] = useState(7);
  const [recordsDays, setRecordsDays] = useState(7);
  const [showRecordsModal, setShowRecordsModal] = useState(false);
  const [modalPageLimit, setModalPageLimit] = useState(50);

  // Reuse prefetched supported-list for navigation chips and all-variety rows
  const { data: pricesListData } = useQuery({
    queryKey: SUPPORTED_PRICES_KEY,
    queryFn: fetchSupportedPricesList,
    staleTime: 1000 * 60 * 30,
  });

  const { allCommodities, topCommodities } = useMemo(() => {
    const rawItems = (pricesListData?.items || []).map(toCamelCase);
    const top10Items = rawItems.filter(item => item.isTop10 === true || item.is_top10 === true);

    const getBase = (str) => {
      if (!str) return '';
      let s = String(str);
      if (s.includes(' - ')) s = s.split(' - ')[0];
      if (s.includes(' (')) s = s.split(' (')[0];
      return s.trim();
    };

    const seen = new Set();
    const uniqueTop10 = [];
    for (const item of top10Items) {
      const rawName = item.baseName || item.name;
      const name = getBase(rawName);
      const hasPrices = item.prices && Object.values(item.prices).some(v => v != null);

      if (name) {
        if (!seen.has(name)) {
          seen.add(name);
          uniqueTop10.push({ ...item, displayName: name });
        } else if (hasPrices) {
          const idx = uniqueTop10.findIndex(u => u.displayName === name);
          if (idx !== -1) {
            uniqueTop10[idx] = { ...item, displayName: name };
          }
        }
      }
    }

    return { allCommodities: rawItems, topCommodities: uniqueTop10 };
  }, [pricesListData]);

  const priceTypeKey = PRICE_TYPE_KEY[market];

  // Fetch detailed price data with React Query
  const {
    data: detailData,
    isLoading: loading,
    error: detailError,
    fetchStatus,
    refetch: refetchDetail,
  } = useQuery({
    queryKey: ["prices", "detail", commodityId, priceTypeKey, period],
    queryFn: async () => {
      const response = await apiGet(
        `/prices/${commodityId}?price_type=${priceTypeKey}&horizon=${period}&records_limit=5`
      );
      if (!response.ok) {
        // The HTTP status is the only thing that tells "this commodity does not
        // exist" (404) apart from "the request never reached the server" (a
        // network-level failure carries no status at all).
        const httpError = new Error(`HTTP error! status: ${response.status}`);
        httpError.status = response.status;
        throw httpError;
      }
      const data = await parseResponse(response);
      return toCamelCase(data);
    },
    enabled: Boolean(commodityId),
    staleTime: 1000 * 60 * 30,
    placeholderData: (previousData) => previousData,
  });

  // The records modal belongs to the market + commodity + date range, so
  // switching any of them closes the modal and resets pagination.
  useEffect(() => {
    setShowRecordsModal(false);
    setModalPageLimit(50);
  }, [market, commodityId]);

  useEffect(() => {
    setModalPageLimit(50);
  }, [recordsDays]);

  useEffect(() => {
    if (!showRecordsModal) return;
    const handleKeyDown = (e) => {
      if (e.key === "Escape") setShowRecordsModal(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showRecordsModal]);

  // Offline detection. Three independent signals, because the app's global
  // network mode decides which one fires:
  //   - navigator.onLine === false → the browser knows there is no connection
  //   - fetchStatus === "paused"   → React Query's "online" mode refuses to fire
  //   - an error with no status    → the request failed at the network level
  // A 404 is the opposite case: it proves the server answered.
  const detailErrorStatus = detailError?.status;
  const isNotFound = detailErrorStatus === 404;
  const isOffline =
    (typeof navigator !== "undefined" && navigator.onLine === false) ||
    fetchStatus === "paused" ||
    (detailError != null && typeof detailErrorStatus !== "number");

  // The offline bundle always includes the Prices list, while the per-market
  // detail section can be partial when its snapshot budget is exhausted. Keep
  // the specific-price view useful in that case by falling back to the list's
  // cached commodity row instead of showing the cache-miss notice.
  const offlinePriceKey = priceTypeKey.replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  const resolvedDetailData = useMemo(() => {
    if (detailData || !isOffline) return detailData;
    const fallbackList =
      pricesListData?.items?.length
        ? pricesListData.items
        : (queryClient.getQueryData(["prices", "list"])?.items || []);
    const offlineListItem = fallbackList
      .map(toCamelCase)
      .find((item) => String(item.commodityId) === String(commodityId));
    return offlineListItem
      ? {
          ...offlineListItem,
          selectedPriceType: priceTypeKey,
          currentPrice: offlineListItem.prices?.[offlinePriceKey] ?? null,
          recentRecords: [],
        }
      : null;
  }, [detailData, isOffline, pricesListData, queryClient, commodityId, priceTypeKey, offlinePriceKey]);

  // Derived straight from the query's data. Copying it into useState through a
  // useEffect left commodity/priceDetail null on the first render, so the
  // "not found" branch could flash even when the data was already cached.
  const commodity = useMemo(() => {
    if (!resolvedDetailData) return null;
    return {
      id: resolvedDetailData.commodityId,
      name: resolvedDetailData.name || '–',
      baseName: resolvedDetailData.baseName,
      variety: resolvedDetailData.variety,
      icon: resolvedDetailData.icon,
      unitOfMeasure: resolvedDetailData.unitOfMeasure || 'kg',
      prices: resolvedDetailData.prices,
    };
  }, [resolvedDetailData]);

  const priceRecords = resolvedDetailData?.recentRecords || [];

  const familyCacheKey = useMemo(() => {
    const raw = (commodity?.baseName || commodity?.name || "").trim().toLowerCase();
    if (!raw) return String(commodityId || "");
    return raw.split(" - ")[0].split(" (")[0].trim() || String(commodityId || "");
  }, [commodity, commodityId]);

  const {
    data: allVarietyRecordsData,
    isLoading: recordsLoading,
    isError: recordsError,
    fetchStatus: recordsFetchStatus,
  } = useQuery({
    queryKey: allVarietyRecordsKey(familyCacheKey, priceTypeKey, 28),
    queryFn: async () => {
      const response = await apiGet(
        `/prices/${commodityId}/records?price_type=${priceTypeKey}&days=28&include_all_varieties=true`
      );
      if (!response.ok) {
        const httpError = new Error(`HTTP error! status: ${response.status}`);
        httpError.status = response.status;
        throw httpError;
      }
      const data = await parseResponse(response);
      const list = Array.isArray(data) ? data : (data?.recentRecords || data?.recent_records || []);
      return {
        records: list.map(toCamelCase),
        fetchedAt: Date.now(),
        anchorDate: manilaTodayIso(),
      };
    },
    enabled: Boolean(commodityId),
    staleTime: 1000 * 60 * 30,
  });

  const todayIso = manilaTodayIso();
  const allVarietyRecords = useMemo(() => {
    const raw = allVarietyRecordsData?.records;
    if (!Array.isArray(raw)) return [];
    const cutoffIso = subtractDaysIso(todayIso, recordsDays - 1);
    return raw.filter((row) => {
      const d = String(row?.priceDate || "").slice(0, 10);
      if (!d) return false;
      return d >= cutoffIso && d <= todayIso;
    });
  }, [allVarietyRecordsData, recordsDays, todayIso]);

  const recordsUnavailableOffline =
    !allVarietyRecordsData &&
    (isOffline || recordsFetchStatus === "paused" || recordsError);

  const handleOpenRecordsModal = () => {
    setModalPageLimit(50);
    setShowRecordsModal(true);
  };

  const forecast = resolvedDetailData?.forecast || {};
  const cfg = DIR_CFG[forecast.trend] || DIR_CFG.default;
  const DirIcon = cfg.Icon;
  const uom = commodity?.unitOfMeasure || 'kg';

  // Build a translated advisory from structured fields (forecastMidpoint / lowerForecast / upperForecast / trend)
  // displaying the midpoint rather than the range.
  const buildPriceAdvisory = (forecastObj, commodityName, unitOfMeasure) => {
    const trend = forecastObj?.trend;
    const lower = forecastObj?.lowerForecast;
    const upper = forecastObj?.upperForecast;
    const midpoint = forecastObj?.forecastMidpoint != null
      ? forecastObj.forecastMidpoint
      : (lower != null && upper != null ? (Number(lower) + Number(upper)) / 2 : null);
    const days = forecastObj?.horizonDays || 7;
    const name = commodityName || '';
    const unit = unitOfMeasure || 'kg';

    const formattedTarget = midpoint != null
      ? `₱${Number(midpoint).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${unit}`
      : null;

    if (trend === 'Rising') {
      return formattedTarget
        ? t('farmer.prices.advisory_rising', { commodity: name, range: formattedTarget, days }, `Prices for ${name} are expected to rise to ${formattedTarget} over the next ${days} days.`)
        : t('farmer.prices.advisory_rising_no_range', { commodity: name }, `Prices for ${name} are expected to rise in the coming days.`);
    }
    if (trend === 'Falling') {
      return formattedTarget
        ? t('farmer.prices.advisory_falling', { commodity: name, range: formattedTarget, days }, `Prices for ${name} are expected to drop to ${formattedTarget} over the next ${days} days.`)
        : t('farmer.prices.advisory_falling_no_range', { commodity: name }, `Prices for ${name} are expected to drop in the coming days.`);
    }
    return formattedTarget
      ? t('farmer.prices.advisory_stable', { commodity: name, range: formattedTarget }, `Prices for ${name} are expected to remain stable around ${formattedTarget}.`)
      : t('farmer.prices.advisory_stable_no_range', { commodity: name }, `Prices for ${name} are expected to remain stable.`);
  };

  const advisoryMessage = buildPriceAdvisory(forecast, commodity?.baseName || commodity?.name, uom);

  const latestRecord = priceRecords[0];
  const volatilityAdvisory = useMemo(() => {
    const rawReason = (latestRecord?.volatilityReason || resolvedDetailData?.volatilityReason || "").trim();
    const rawCategory = (latestRecord?.volatilityCategory || resolvedDetailData?.volatilityCategory || "").trim();
    const notes = (latestRecord?.volatilityNotes || resolvedDetailData?.volatilityNotes || "").trim();

    // Do not display advisory on farmer card if no reason was provided, or if reason is "Other" / "Others"
    if (!rawReason) return null;
    const lowerReason = rawReason.toLowerCase();
    const lowerCategory = rawCategory.toLowerCase();
    if (
      lowerReason === "other" ||
      lowerReason === "others" ||
      lowerCategory === "other" ||
      lowerCategory === "others"
    ) {
      return null;
    }

    let translatedReason = rawReason;
    if (rawReason && VOLATILITY_REASON_I18N[rawReason]?.[currentLang]) {
      translatedReason = VOLATILITY_REASON_I18N[rawReason][currentLang];
    }

    const reasonText = notes ? `${translatedReason} (${notes})` : translatedReason;

    const changeVal = latestRecord?.change ?? null;
    const changePctVal = latestRecord?.changePct ?? null;
    const isFalling = (changeVal != null && changeVal < 0) || (changePctVal != null && changePctVal < 0);
    const isRising = (changeVal != null && changeVal > 0) || (changePctVal != null && changePctVal > 0);

    const Icon = isFalling ? TrendingDown : isRising ? TrendingUp : AlertCircle;
    const color = isFalling ? "text-red-500" : isRising ? "text-emerald-600" : "text-amber-600";

    let message = "";
    if (isFalling) {
      message = t(
        "farmer.commodityDetail.volatility_reason_drop",
        { reason: reasonText },
        `Reason for sudden price drop: ${reasonText}`
      );
    } else if (isRising) {
      message = t(
        "farmer.commodityDetail.volatility_reason_rise",
        { reason: reasonText },
        `Reason for sudden price increase: ${reasonText}`
      );
    } else {
      message = t(
        "farmer.commodityDetail.volatility_reason_change",
        { reason: reasonText },
        `Reason for sudden price change: ${reasonText}`
      );
    }

    return { Icon, color, message };
  }, [latestRecord, resolvedDetailData, currentLang, t]);

  const currentPrice = forecast.currentPrice != null ? forecast.currentPrice : (priceRecords[0]?.prevailPrice ?? null);
  const lowerForecast = forecast.lowerForecast != null ? forecast.lowerForecast : null;
  const upperForecast = forecast.upperForecast != null ? forecast.upperForecast : null;

  const familyVariants = useMemo(() => {
    if (!commodity || !allCommodities.length) return [];
    const getBase = (str) => {
      if (!str) return '';
      let s = String(str);
      if (s.includes(' - ')) s = s.split(' - ')[0];
      if (s.includes(' (')) s = s.split(' (')[0];
      return s.trim().toLowerCase();
    };
    const targetBase = getBase(commodity.baseName || commodity.name);
    const matches = allCommodities.filter(item => {
      const itemBase = getBase(item.baseName || item.name);
      return itemBase === targetBase || (targetBase && itemBase.startsWith(targetBase)) || (itemBase && targetBase.startsWith(itemBase));
    });
    return matches.length > 0 ? matches : [commodity];
  }, [commodity, allCommodities]);

  // The /prices list payload carries no forecast data, so sibling varieties on the
  // FORECASTED PRICE card used to fall back to "-/kg". Fetch each family variant's
  // own detail (same market + period) so every variety shows its forecasted range.
  const siblingIds = familyVariants
    .map(v => String(v.commodityId || v.id))
    .filter(id => id !== String(commodityId));

  const siblingDetailQuery = useQuery({
    queryKey: [
      "prices", "family-detail",
      [...siblingIds].sort().join('|'),
      priceTypeKey, period,
    ],
    queryFn: async () => {
      const entries = await Promise.all(
        siblingIds.map(async (id) => {
          const cached = queryClient.getQueryData(["prices", "detail", id, priceTypeKey, period]);
          if (cached) return [id, cached];
          const response = await apiGet(
            `/prices/${id}?price_type=${priceTypeKey}&horizon=${period}&records_limit=5`
          );
          if (!response.ok) return [id, null];
          const data = await parseResponse(response);
          return [id, toCamelCase(data)];
        })
      );
      return Object.fromEntries(entries);
    },
    enabled: siblingIds.length > 0,
    staleTime: 1000 * 60 * 30,
  });
  const siblingForecastById = siblingDetailQuery.data || {};

  const variantRows = useMemo(() => {
    if (!familyVariants.length) {
      if (!commodity) return [];
      const priceVal = forecast.currentPrice ?? resolvedDetailData?.currentPrice ?? priceRecords[0]?.prevailPrice ?? null;
      const currentPriceText = priceVal != null ? `${formatPrice(priceVal)}/${uom}` : `-/${uom}`;
      const midpoint = forecast.forecastMidpoint != null
        ? forecast.forecastMidpoint
        : (lowerForecast != null && upperForecast != null ? (Number(lowerForecast) + Number(upperForecast)) / 2 : null);
      const forecastPriceText = midpoint != null
        ? `₱${Number(midpoint).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${uom}`
        : `-/${uom}`;
      return [{
        id: commodity.id,
        label: commodity.variety || commodity.name,
        currentPriceText,
        forecastRangeText: forecastPriceText,
        forecastPriceText,
      }];
    }

    const mapCamelKey = {
      "bangkerohan": "bangkerohanRetail",
      "bangkerohan-wholesale": "bangkerohanWholesale",
      "dftc-retail": "dftcRetail",
      "dftc-wholesale": "dftcWholesale"
    }[market];

    const getAvailablePrice = (pricesObj) => {
      if (!pricesObj) return null;
      return pricesObj[mapCamelKey] ?? null;
    };

    return familyVariants.map((v, i) => {
      const isCurrentActive = String(v.commodityId || v.id) === String(commodityId);

      let label = v.variety;
      if (!label && v.name && v.baseName && v.name !== v.baseName) {
        label = v.name.replace(v.baseName, '').replace(/^[\s\-()]+|[\s\-()]+$/g, '').trim();
      }
      if (!label && v.name && v.name.includes(' - ')) {
        label = v.name.split(' - ')[1]?.trim();
      }
      if (!label) {
        label = familyVariants.length > 1 ? v.name : (v.baseName || v.name);
      }

      let priceVal = null;
      let lower = null;
      let upper = null;
      let midpoint = null;

      if (isCurrentActive && resolvedDetailData) {
        priceVal = forecast.currentPrice ?? resolvedDetailData.currentPrice ?? priceRecords[0]?.prevailPrice ?? getAvailablePrice(v.prices);
        midpoint = forecast.forecastMidpoint ?? null;
        lower = forecast.lowerForecast ?? v.forecast?.lowerForecast ?? null;
        upper = forecast.upperForecast ?? v.forecast?.upperForecast ?? null;
      } else {
        priceVal = getAvailablePrice(v.prices);
        const siblingDetail = siblingForecastById[v.commodityId || v.id];
        midpoint = siblingDetail?.forecast?.forecastMidpoint ?? v.forecast?.forecastMidpoint ?? null;
        lower = siblingDetail?.forecast?.lowerForecast ?? v.forecast?.lowerForecast ?? null;
        upper = siblingDetail?.forecast?.upperForecast ?? v.forecast?.upperForecast ?? null;
      }

      if (midpoint == null && lower != null && upper != null) {
        midpoint = (Number(lower) + Number(upper)) / 2;
      }

      const currentPriceText = priceVal != null ? `${formatPrice(priceVal)}/${uom}` : `-/${uom}`;
      const forecastPriceText = midpoint != null
        ? `₱${Number(midpoint).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${uom}`
        : `-/${uom}`;

      return {
        id: v.commodityId || v.id || i,
        label,
        currentPriceText,
        forecastRangeText: forecastPriceText,
        forecastPriceText,
      };
    });
  }, [familyVariants, market, uom, commodity, commodityId, resolvedDetailData, forecast, priceRecords, lowerForecast, upperForecast, siblingForecastById]);

  // Loading state (only show full screen skeleton on cold start if NO data exists in cache)
  //
  // `loading` is React Query's isLoading — true only while a request is
  // genuinely in flight. Between the first render and the fetch being kicked
  // off the query reports fetchStatus "idle", and that frame is loading too,
  // so it is covered here as well. A paused query (offline) and an errored
  // query are neither: they fall through to the message branch below instead
  // of spinning forever.
  const isLoadingDetail = loading || (Boolean(commodityId) && fetchStatus === "idle");
  if (isLoadingDetail && !resolvedDetailData && !detailError) {
    return (
      <div className="px-4 md:px-8 lg:px-10 py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto space-y-5">
        {/* Breadcrumb Skeleton */}
        <div className="flex items-center gap-2">
          <Skeleton className="h-4 w-16 rounded" />
          <span className="text-[var(--hw-neutral-300)]">/</span>
          <Skeleton className="h-4 w-24 rounded" />
        </div>

        {/* Header Card Skeleton */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-5 space-y-4 animate-pulse">
          <div className="flex items-center gap-4">
            <Skeleton className="w-14 h-14 rounded-2xl flex-shrink-0" />
            <div className="space-y-2 flex-1">
              <Skeleton className="h-6 w-36 rounded" />
              <Skeleton className="h-3.5 w-24 rounded" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Skeleton className="h-20 rounded-xl" />
            <Skeleton className="h-20 rounded-xl" />
          </div>
        </div>

        {/* Section Skeletons */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-5 space-y-3 animate-pulse">
          <Skeleton className="h-5 w-40 rounded" />
          <Skeleton className="h-32 w-full rounded-xl" />
        </div>
      </div>
    );
  }

  // Error state. "Commodity not found." is reserved for a real 404 — an
  // offline device or a server error gets its own message and a retry, so the
  // farmer is never told a crop does not exist just because the network is
  // down.
  if (!commodity) {
    return (
      <div className="px-4 py-8 text-center">
        {isNotFound ? (
          <p className="text-[var(--hw-neutral-900)]">Commodity not found.</p>
        ) : (
          <p className="text-[var(--hw-neutral-900)]">
            {isOffline
              ? t(
                  "farmer.commodityDetail.offline_notice",
                  {},
                  "You're offline — this price isn't saved on this device yet."
                )
              : t(
                  "farmer.commodityDetail.load_failed",
                  {},
                  "We couldn't load this price. Check your connection and try again."
                )}
          </p>
        )}
        <div className="mt-3 flex flex-col items-center gap-2">
          {!isNotFound && (
            <button
              onClick={() => refetchDetail()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--hw-green-700)] px-4 py-2 text-sm font-medium text-white transition-colors hover:bg-[var(--hw-green-800)]"
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" />
              {t("farmer.commodityDetail.btn_retry", {}, "Retry")}
            </button>
          )}
          <button onClick={() => navigate("/farmer/prices")} className="text-sm font-medium text-[var(--hw-green-700)]">
            Back to Prices
          </button>
        </div>
      </div>
    );
  }

  const handleViewPriceTrend = () => {
    const midpoint = forecast.forecastMidpoint != null
      ? forecast.forecastMidpoint
      : (lowerForecast != null && upperForecast != null ? (Number(lowerForecast) + Number(upperForecast)) / 2 : null);
    const forecastMidText = midpoint != null
      ? `₱${Number(midpoint).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}/${uom}`
      : `-/${uom}`;
    const state = {
      commodityName: commodity.name,
      marketLabel: MARKET_LABEL[market],
      currentPrice: currentPrice,
      direction: forecast.trend || 'Stable',
      range: forecastMidText,
    };
    navigate(`/farmer/prices/${commodity.id}/price-trend`, { state });
  };

  const displayRecords = allVarietyRecords.slice(0, 5);
  const modalVisibleRecords = allVarietyRecords.slice(0, modalPageLimit);
  const hasMoreModalRecords = allVarietyRecords.length > modalPageLimit;
  const activeRangeLabel =
    RECORDS_DATE_RANGE_OPTIONS.find((opt) => opt.days === recordsDays) || RECORDS_DATE_RANGE_OPTIONS[0];

  return (
    <div className="px-4 md:px-8 lg:px-10 py-5 pb-24 md:pb-8 max-w-[1440px] mx-auto space-y-4">

        {/* Breadcrumb + commodity switcher */}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <Breadcrumb
            items={[
              { label: t("nav.prices", {}, "Prices"), onClick: () => navigate("/farmer/prices") },
              { label: commodity.baseName || commodity.name || '–' }
            ]}
          />
          <div className="flex gap-1.5 overflow-x-auto" style={{ scrollbarWidth: "none", msOverflowStyle: "none" }}>
            {topCommodities.map((c) => (
              <button
                key={c.commodityId}
                onClick={() => navigate(`/farmer/prices/${c.commodityId}`)}
                className={`flex-shrink-0 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
                  c.commodityId === commodity.id
                    ? "bg-[var(--hw-green-700)] border-[var(--hw-green-700)] text-white"
                    : "bg-white border-[var(--hw-neutral-200)] text-[var(--hw-neutral-900)] hover:bg-[var(--hw-neutral-50)]"
                }`}
              >
                {c.displayName || c.name}
              </button>
            ))}
          </div>
        </div>

        {/* Crop header */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4">
          <div className="flex items-center gap-4">
            <CommodityIllustration 
              commodityId={commodity.id} 
              baseName={commodity.baseName}
              commodityName={commodity.name}
              className="w-14 h-14 flex-shrink-0" 
            />
            <div className="flex-1 min-w-0">
              <h1 className="text-xl font-bold text-[var(--hw-neutral-900)]">{commodity.baseName || commodity.name || '–'}</h1>
              <p className="text-[13px] text-[var(--hw-neutral-600)] mt-0.5">{t("farmer.commodityDetail.price_details", {}, "Price Details")}</p>
            </div>
          </div>
        </div>

        {/* 4-option market selector */}
        <div className="flex rounded-xl border border-[var(--hw-neutral-200)] overflow-hidden bg-white shadow-[var(--shadow-xs)]">
          <button onClick={() => setMarket("bangkerohan")} className={segCls(market === "bangkerohan")}>
            Bangkerohan Retail
          </button>
          <div className="w-px bg-[var(--hw-neutral-200)]" />
          <button onClick={() => setMarket("bangkerohan-wholesale")} className={segCls(market === "bangkerohan-wholesale")}>
            Bangkerohan Wholesale
          </button>
          <div className="w-px bg-[var(--hw-neutral-200)]" />
          <button onClick={() => setMarket("dftc-retail")} className={segCls(market === "dftc-retail")}>
            DFTC Retail
          </button>
          <div className="w-px bg-[var(--hw-neutral-200)]" />
          <button onClick={() => setMarket("dftc-wholesale")} className={segCls(market === "dftc-wholesale")}>
            DFTC Wholesale
          </button>
        </div>

        {/* Price Outlook — period selector */}
        <div className="space-y-2">
          <p className="text-[12px] font-semibold text-[var(--hw-neutral-900)] uppercase tracking-wide">
            {t("farmer.commodityDetail.price_outlook", {}, "PRICE OUTLOOK")}
          </p>
          <div className="flex flex-wrap gap-2">
            {[7, 14, 21, 28].map((p) => (
              <button key={p} onClick={() => setPeriod(p)} className={periodChipCls(period === p)}>
                {t("farmer.forecast.days_count", { days: p }, `${p} days`)}
              </button>
            ))}
          </div>
        </div>

        {/* Two side-by-side price cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {/* Card 1: Current price */}
          <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 flex flex-col justify-between min-h-[160px]">
            <div>
              <p className="text-[11px] font-semibold text-[var(--hw-neutral-500)] uppercase tracking-wide mb-3">
                {t("farmer.commodityDetail.current_price", {}, "CURRENT PRICE")}
              </p>
              <div className="space-y-2.5">
                {variantRows.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[var(--hw-neutral-900)]">
                      {row.label}
                    </span>
                    <span className="text-[15px] font-bold text-[var(--hw-neutral-900)]">
                      {row.currentPriceText}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-2 border-t border-[var(--hw-neutral-100)] space-y-1">
              <p className="text-[12px] text-[var(--hw-neutral-500)]">
                {t("farmer.commodityDetail.today", {}, "Today")} · {MARKET_LABEL[market] || '–'}
              </p>
              {volatilityAdvisory && (
                <div className={`flex items-center gap-1 ${volatilityAdvisory.color}`}>
                  <volatilityAdvisory.Icon className="w-3.5 h-3.5 flex-shrink-0" />
                  <span className="text-[12px] font-medium leading-snug">{volatilityAdvisory.message}</span>
                </div>
              )}
            </div>
          </div>

          {/* Card 2: Forecasted price */}
          <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-4 flex flex-col justify-between min-h-[160px]">
            <div>
              <p className="text-[11px] font-semibold text-[var(--hw-neutral-500)] uppercase tracking-wide mb-3">
                {t("farmer.commodityDetail.forecasted_price", {}, "FORECASTED PRICE")}
              </p>
              <div className="space-y-2.5">
                {variantRows.map((row) => (
                  <div key={row.id} className="flex items-center justify-between gap-2">
                    <span className="text-[14px] font-semibold text-[var(--hw-neutral-900)]">
                      {row.label}
                    </span>
                    <span className="text-[15px] font-bold text-[var(--hw-neutral-900)]">
                      {row.forecastRangeText}
                    </span>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-4 pt-2 border-t border-[var(--hw-neutral-100)] space-y-1.5">
              <p className="text-[12px] text-[var(--hw-neutral-500)]">
                {t("farmer.commodityDetail.next_days", { count: period }, `Next ${period} days`)}
              </p>
              <div className={`flex items-center gap-1 ${cfg.color}`}>
                <DirIcon className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="text-[12px] font-medium">
                  {advisoryMessage}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[11px] sm:text-[12px] font-medium text-black pt-1">
                <Info className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-black shrink-0" />
                <span>
                  {t(
                    "farmer.factors.price.forecast_historical_only_notice",
                    {},
                    "Forecasts are based on past price trends alone. Actual market prices may vary due to weather, fuel, and supply changes."
                  )}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* View price trend details */}
        <button
          onClick={handleViewPriceTrend}
          className="w-full flex items-center justify-between gap-3 bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] px-4 py-3.5 hover:bg-[var(--hw-neutral-50)] transition-colors text-left"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-[var(--hw-green-50)] flex items-center justify-center flex-shrink-0">
              <BarChart2 className="w-5 h-5 text-[var(--hw-green-700)]" />
            </div>
            <div>
              <p className="text-[14px] font-semibold text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.view_price_trend", {}, "View price trend details")}</p>
              <p className="text-[12px] text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.hist_forecast_chart", {}, "Historical prices + forecast chart")}</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-[var(--hw-neutral-900)] flex-shrink-0" />
        </button>

        {/* Recent price records */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--hw-neutral-100)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.recent_records", {}, "Recent price records")}</p>
              <p className="text-[12px] text-[var(--hw-neutral-900)] mt-0.5 break-words">
                {MARKET_LABEL[market] || '–'} · {allVarietyRecords[0]?.location || priceRecords[0]?.location || 'Davao City'}
              </p>
            </div>
            <div className="self-end sm:self-auto flex-shrink-0">
              <label htmlFor="records-date-range" className="sr-only">
                {t("farmer.commodityDetail.date_range", {}, "Date range")}
              </label>
              <select
                id="records-date-range"
                aria-label={t("farmer.commodityDetail.date_range", {}, "Date range")}
                value={recordsDays}
                onChange={(e) => setRecordsDays(Number(e.target.value))}
                className="text-[12px] font-medium text-[var(--hw-neutral-900)] bg-[var(--hw-neutral-50)] border border-[var(--hw-neutral-200)] rounded-lg px-2.5 py-1.5 outline-none focus:border-[var(--hw-green-600)] cursor-pointer"
              >
                {RECORDS_DATE_RANGE_OPTIONS.map((opt) => (
                  <option key={opt.days} value={opt.days}>
                    {t(opt.key, {}, opt.fallback)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          
          <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-[var(--hw-neutral-100)] bg-[var(--hw-neutral-50)]">
                <th className="text-left px-3 sm:px-4 py-2 font-semibold text-[var(--hw-neutral-900)]">{t("common.date", {}, "Date")}</th>
                <th className="text-left px-3 sm:px-4 py-2 font-semibold text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.variety", {}, "Variety")}</th>
                <th className="text-right px-3 sm:px-4 py-2 font-semibold text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.price", {}, "Price")}</th>
                <th className="text-right px-3 sm:px-4 py-2 font-semibold text-[var(--hw-neutral-900)]">{t("farmer.commodityDetail.change", {}, "Change")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--hw-neutral-100)]">
              {recordsLoading && !allVarietyRecordsData ? (
                <tr>
                  <td colSpan="4" className="text-center py-6 text-[13px] text-[var(--hw-neutral-500)]">
                    <span className="inline-flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      {t("common.loading", {}, "Loading...")}
                    </span>
                  </td>
                </tr>
              ) : recordsUnavailableOffline ? (
                <tr>
                  <td colSpan="4" className="text-center py-6 px-4 text-[13px] text-[var(--hw-neutral-500)]">
                    {isOffline
                      ? t(
                          "farmer.commodityDetail.records_offline_unavailable",
                          {},
                          "All-variety price records for this market aren't saved on this device yet."
                        )
                      : t(
                          "farmer.commodityDetail.records_load_failed",
                          {},
                          "Couldn't load recent price records. Check your connection and try again."
                        )}
                  </td>
                </tr>
              ) : displayRecords.length === 0 ? (
                <tr>
                  <td colSpan="4" className="text-center py-6 px-4 text-[13px] text-[var(--hw-neutral-500)]">
                    <p>{t("farmer.commodityDetail.no_records_for_period", { days: recordsDays }, `No price records available for the last ${recordsDays} days.`)}</p>
                    {recordsDays < 28 && (
                      <p className="mt-1 text-[12px] text-[var(--hw-neutral-500)]">
                        {t("farmer.commodityDetail.try_longer_range", {}, "Try selecting a longer date range.")}
                      </p>
                    )}
                  </td>
                </tr>
              ) : (
                displayRecords.map((row, i) => {
                  const rowDateIso = String(row.priceDate || "").slice(0, 10);
                  const isTodayRow = row.isToday || rowDateIso === todayIso;
                  return (
                    <tr key={row.recordId || i} className={isTodayRow ? "bg-[var(--hw-neutral-50)]" : ""}>
                      <td className="px-4 py-2.5 text-[var(--hw-neutral-900)] whitespace-nowrap">
                        {row.priceDate ? new Date(typeof row.priceDate === 'string' && row.priceDate.length === 10 ? row.priceDate + "T00:00:00" : row.priceDate).toLocaleDateString('en-US', { 
                          month: 'short', 
                          day: 'numeric' 
                        }) : '–'}
                        {isTodayRow && <span className="ml-1.5 text-[10px] font-semibold text-[var(--hw-green-700)]">{t("farmer.commodityDetail.today", {}, "Today")}</span>}
                      </td>
                      <td className="px-4 py-2.5 text-[var(--hw-neutral-900)] whitespace-nowrap italic text-[12px]">
                        {row.variety || '–'}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-[var(--hw-neutral-900)] whitespace-nowrap">
                        {row.prevailPrice != null ? `₱${Number(row.prevailPrice).toFixed(2)}` : '–'}
                      </td>
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        {row.change == null || row.change === 0 ? (
                          <span className="text-[var(--hw-neutral-900)]">—</span>
                        ) : (
                          <span className={row.change > 0 ? "text-emerald-600 font-medium" : "text-red-500 font-medium"}>
                            {row.change > 0 ? "+" : ""}₱{Number(row.change).toFixed(2)}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          </div>

          {displayRecords.length > 0 && (
            <div className="px-4 py-3 border-t border-[var(--hw-neutral-100)] flex items-center justify-between">
              <button
                type="button"
                onClick={handleOpenRecordsModal}
                className="text-[13px] font-medium text-[var(--hw-green-700)] hover:opacity-70 transition-opacity flex items-center gap-1.5 cursor-pointer"
              >
                {t("farmer.commodityDetail.view_more", {}, "View more records")}
              </button>
            </div>
          )}
        </div>

        {/* Bottom action card */}
        <div className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-[var(--shadow-xs)] p-5 space-y-3">
          <div>
            <p className="text-[15px] font-semibold text-[var(--hw-neutral-900)]">
              {t("farmer.commodityDetail.check_crop_title", {}, "Check if this crop is good to plant")}
            </p>
            <p className="text-[13px] text-[var(--hw-neutral-900)] mt-0.5 leading-snug">
              {t("farmer.commodityDetail.check_crop_desc", {}, "See price, weather, and estimated profit before you plant.")}
            </p>
          </div>
          <button
            onClick={() => navigate(`/farmer/assess?commodity=${commodity.id}`)}
            className="w-full flex items-center justify-center gap-2 bg-[var(--hw-green-700)] text-white px-4 py-2.5 rounded-xl text-sm font-medium hover:bg-[var(--hw-green-800)] transition-colors"
          >
            {t("farmer.commodityDetail.btn_check_crop", {}, "Check crop")}
            <ChevronRight className="w-4 h-4" />
          </button>
          <div className="text-center">
            <button
              onClick={() => navigate("/farmer/prices")}
              className="text-[13px] font-medium text-[var(--hw-neutral-900)] hover:text-[var(--hw-neutral-700)] transition-colors"
            >
              {t("farmer.commodityDetail.btn_view_another", {}, "View another crop")}
            </button>
          </div>
        </div>

      {/* Records Only Modal */}
      {showRecordsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="records-modal-title"
          className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setShowRecordsModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-[var(--hw-neutral-200)] shadow-2xl max-w-lg w-full max-h-[85vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-[var(--hw-neutral-100)] flex items-center justify-between gap-3 bg-[var(--hw-neutral-50)]">
              <div>
                <h3
                  id="records-modal-title"
                  className="text-[15px] font-semibold text-[var(--hw-neutral-900)]"
                >
                  {t("farmer.commodityDetail.recent_records", {}, "Recent price records")}
                </h3>
                <p className="text-[12px] text-[var(--hw-neutral-600)] mt-0.5">
                  {commodity?.baseName || commodity?.name || ''} · {MARKET_LABEL[market] || '–'} · {t(activeRangeLabel.key, {}, activeRangeLabel.fallback)} · {allVarietyRecords[0]?.location || priceRecords[0]?.location || 'Davao City'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRecordsModal(false)}
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--hw-neutral-500)] hover:bg-[var(--hw-neutral-200)] hover:text-[var(--hw-neutral-800)] transition-colors cursor-pointer"
                aria-label="Close records modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body - Records Table Only */}
            <div className="overflow-y-auto flex-1 divide-y divide-[var(--hw-neutral-100)]">
              {recordsLoading && !allVarietyRecordsData ? (
                <div className="p-8 text-center text-[13px] text-[var(--hw-neutral-500)] flex flex-col items-center justify-center gap-2">
                  <RefreshCw className="w-5 h-5 animate-spin text-[var(--hw-green-700)]" />
                  <span>{t("common.loading", {}, "Loading records...")}</span>
                </div>
              ) : allVarietyRecords.length === 0 ? (
                <div className="p-8 text-center text-[13px] text-[var(--hw-neutral-500)]">
                  <p>{t("farmer.commodityDetail.no_records_for_period", { days: recordsDays }, `No price records available for the last ${recordsDays} days.`)}</p>
                  {recordsDays < 28 && (
                    <p className="mt-1 text-[12px] text-[var(--hw-neutral-500)]">
                      {t("farmer.commodityDetail.try_longer_range", {}, "Try selecting a longer date range.")}
                    </p>
                  )}
                </div>
              ) : (
                <>
                  <table className="w-full text-[13px]">
                    <thead className="sticky top-0 bg-[var(--hw-neutral-50)] border-b border-[var(--hw-neutral-100)] z-10 shadow-xs">
                      <tr>
                        <th className="text-left px-4 py-2.5 font-semibold text-[var(--hw-neutral-900)]">
                          {t("common.date", {}, "Date")}
                        </th>
                        <th className="text-left px-4 py-2.5 font-semibold text-[var(--hw-neutral-900)]">
                          {t("farmer.commodityDetail.variety", {}, "Variety")}
                        </th>
                        <th className="text-right px-4 py-2.5 font-semibold text-[var(--hw-neutral-900)]">
                          {t("farmer.commodityDetail.price", {}, "Price")}
                        </th>
                        <th className="text-right px-4 py-2.5 font-semibold text-[var(--hw-neutral-900)]">
                          {t("farmer.commodityDetail.change", {}, "Change")}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--hw-neutral-100)]">
                      {modalVisibleRecords.map((row, i) => {
                        const rowDateIso = String(row.priceDate || "").slice(0, 10);
                        const isTodayRow = row.isToday || rowDateIso === todayIso;
                        return (
                          <tr
                            key={row.recordId || i}
                            className={isTodayRow ? "bg-[var(--hw-green-50)]/40" : "hover:bg-[var(--hw-neutral-50)] transition-colors"}
                          >
                            <td className="px-4 py-2.5 text-[var(--hw-neutral-900)] whitespace-nowrap">
                              {row.priceDate ? new Date(typeof row.priceDate === 'string' && row.priceDate.length === 10 ? row.priceDate + "T00:00:00" : row.priceDate).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              }) : '–'}
                              {isTodayRow && (
                                <span className="ml-1.5 text-[10px] font-semibold text-[var(--hw-green-700)]">
                                  {t("farmer.commodityDetail.today", {}, "Today")}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-2.5 text-[var(--hw-neutral-900)] whitespace-nowrap italic text-[12px]">
                              {row.variety || '–'}
                            </td>
                            <td className="px-4 py-2.5 text-right font-semibold text-[var(--hw-neutral-900)] whitespace-nowrap">
                              {row.prevailPrice != null ? `₱${Number(row.prevailPrice).toFixed(2)}` : '–'}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap">
                              {row.change == null || row.change === 0 ? (
                                <span className="text-[var(--hw-neutral-900)]">—</span>
                              ) : (
                                <span className={row.change > 0 ? "text-emerald-600 font-medium" : "text-red-500 font-medium"}>
                                  {row.change > 0 ? "+" : ""}₱{Number(row.change).toFixed(2)}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {hasMoreModalRecords && (
                    <div className="px-4 py-3 text-center">
                      <button
                        type="button"
                        onClick={() => setModalPageLimit((prev) => prev + 50)}
                        className="text-[13px] font-medium text-[var(--hw-green-700)] hover:opacity-75 cursor-pointer"
                      >
                        {t("farmer.commodityDetail.load_more_records", {}, "Load more records")}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3 border-t border-[var(--hw-neutral-100)] bg-[var(--hw-neutral-50)] flex items-center justify-between">
              <span className="text-[12px] text-[var(--hw-neutral-600)]">
                {allVarietyRecords.length} {t("farmer.commodityDetail.records_count", {}, "records")}
              </span>
              <button
                type="button"
                onClick={() => setShowRecordsModal(false)}
                className="px-4 py-1.5 rounded-lg text-[13px] font-medium bg-[var(--hw-neutral-200)] text-[var(--hw-neutral-800)] hover:bg-[var(--hw-neutral-300)] transition-colors cursor-pointer"
              >
                {t("common.close", {}, "Close")}
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}

export {
  CommodityDetailPage as default
};
