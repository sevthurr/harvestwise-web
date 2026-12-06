/**
 * DFTC Trends Price Trends — prices API wiring (no XGBoost in React).
 */
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import DFTCTrends from "../app/dftc/pages/DFTCTrends";
import * as pricesApi from "../services/api/pricesApi";
import * as analyticsApi from "../services/api/analyticsApi";
import * as dftcApi from "../services/api/dftcApi";
import {
  buildForecastChartData,
  buildForecastSummaries,
  buildHistoricalChartData,
  filterRecordsByPeriod,
  findCommodityId,
  isApiBackedPriceSeries,
  toPriceTypeKey,
} from "../app/dftc/pages/dftcTrendsPriceData";

function renderTrends(ui) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
    },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

vi.mock("recharts", () => {
  const Passthrough = ({ children }) => <div>{children}</div>;
  return {
    ResponsiveContainer: ({ children }) => <div data-testid="dftc-chart">{children}</div>,
    LineChart: Passthrough,
    ComposedChart: Passthrough,
    BarChart: Passthrough,
    PieChart: Passthrough,
    Pie: Passthrough,
    Cell: () => null,
    Line: () => null,
    Bar: ({ children }) => <div>{children}</div>,
    Area: () => null,
    XAxis: () => null,
    YAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    Brush: () => null,
    ReferenceLine: () => null,
    ReferenceArea: () => null,
    Legend: () => null,
  };
});

vi.mock("../app/global/components/shared/ArrivalVolumeTrendChart", () => ({
  ArrivalVolumeTrendChart: ({ chartData }) => (
    <div data-testid="arrival-chart-dates">
      {chartData.map((point) => point.month).join("|")}
    </div>
  ),
}));

function dailyPoints(horizon, origin = "2026-07-31") {
  const [y, m, d] = origin.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, d));
  return Array.from({ length: horizon }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index + 1);
    const iso = day.toISOString().slice(0, 10);
    const mid = 80 + (index + 1) / 10;
    return {
      forecast_date: iso,
      horizon_days: index + 1,
      forecast_midpoint: mid,
      lower_forecast: mid - 10,
      upper_forecast: mid + 10,
    };
  });
}

function detailBody({
  commodityId = "COM-KAM-DIAM",
  name = "Kamatis",
  variety = "Diamante Big",
  priceType = "dftc_retail",
  horizon = 14,
  records = undefined,
  points = undefined,
  forecast = undefined,
} = {}) {
  const resolvedPoints = points === undefined ? dailyPoints(horizon) : points;
  const endpoint = resolvedPoints[resolvedPoints.length - 1];
  const resolvedForecast =
    forecast === undefined
      ? endpoint
        ? {
            forecast_id: "FCS-1",
            forecast_date: endpoint.forecast_date,
            horizon_days: horizon,
            lower_forecast: endpoint.lower_forecast,
            upper_forecast: endpoint.upper_forecast,
            forecast_midpoint: endpoint.forecast_midpoint,
            trend: "Rising",
            advisory_text: "ok",
            price_type: priceType,
            generated_at: "2026-07-31T12:00:00Z",
            points: resolvedPoints,
          }
        : null
      : forecast;

  return {
    commodity_id: commodityId,
    name,
    category: "Lowland Vegetables",
    variety,
    unit_of_measure: "kg",
    selected_price_type: priceType,
    current_price: 70,
    forecast: resolvedForecast,
    recent_records:
      records === undefined
        ? [
            {
              record_id: "PRC-2",
              price_date: "2026-07-31",
              prevail_price: 72,
              price_min: null,
              price_max: null,
              change_pct: 2.8,
              data_source: priceType.includes("dftc") ? "dftc_daily_retail" : "bankerohan_daily_retail",
              price_type: priceType.includes("wholesale") ? "wholesale" : "retail",
            },
            {
              record_id: "PRC-1",
              price_date: "2026-07-30",
              prevail_price: 70,
              price_min: null,
              price_max: null,
              change_pct: null,
              data_source: priceType.includes("dftc") ? "dftc_daily_retail" : "bankerohan_daily_retail",
              price_type: priceType.includes("wholesale") ? "wholesale" : "retail",
            },
          ]
        : records,
  };
}

const CATALOG = {
  items: [
    {
      commodity_id: "COM-KAM-DIAM",
      name: "Kamatis",
      variety: "Diamante Big",
      category: "Lowland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {},
      forecast: null,
    },
    {
      commodity_id: "COM-AMP-GALAXY",
      name: "Ampalaya",
      variety: "Galaxy",
      category: "Lowland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {},
      forecast: null,
    },
    {
      commodity_id: "COM-CAR",
      name: "Carrots",
      variety: null,
      category: "Highland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {},
      forecast: null,
    },
  ],
  total: 1,
  page: 1,
  page_size: 100,
};

// The widened catalogue (include_supported_varieties=true) also returns the
// variety rows of a top-10 commodity whose own is_top10 flag is false.
const SUPPORTED_CATALOG = {
  items: [
    {
      commodity_id: "COM-KAM-DIAM",
      name: "Kamatis",
      variety: "Diamante Big",
      category: "Lowland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {},
      forecast: null,
    },
    {
      commodity_id: "COM-AMP-GALAXY",
      name: "Ampalaya",
      variety: "Galaxy",
      category: "Lowland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {
        bangkerohan_retail: 45,
        bangkerohan_wholesale: 40,
        dftc_retail: 50,
        dftc_wholesale: 46,
      },
      forecast: null,
    },
    {
      commodity_id: "COM-AMP-MILKYWAVE",
      name: "Ampalaya",
      variety: "Milky Wave",
      category: "Lowland Vegetables",
      unit_of_measure: "kg",
      is_top10: false,
      updated_at: "2026-07-31",
      prices: {
        bangkerohan_retail: null,
        bangkerohan_wholesale: null,
        dftc_retail: null,
        dftc_wholesale: null,
      },
      forecast: null,
    },
    {
      commodity_id: "COM-CAR",
      name: "Carrots",
      variety: null,
      category: "Highland Vegetables",
      unit_of_measure: "kg",
      is_top10: true,
      updated_at: "2026-07-31",
      prices: {},
      forecast: null,
    },
  ],
  total: 4,
  page: 1,
  page_size: 100,
};

// Every active commodity, top-10 or not — the arrival tab's scope.
const COMMODITY_CATALOG = {
  items: [
    { id: "COM-KAM-DIAM", name: "Kamatis", variety: "Diamante Big", category: "Lowland Vegetables", unit_of_measure: "kg", is_top10: true },
    { id: "COM-AMP-GALAXY", name: "Ampalaya", variety: "Galaxy", category: "Lowland Vegetables", unit_of_measure: "kg", is_top10: true },
    { id: "COM-AMP-MILKYWAVE", name: "Ampalaya", variety: "Milky Wave", category: "Lowland Vegetables", unit_of_measure: "kg", is_top10: false },
    { id: "COM-SAL", name: "Saluyot", variety: null, category: "Lowland Vegetables", unit_of_measure: "kg", is_top10: false },
    { id: "COM-CAR", name: "Carrots", variety: null, category: "Highland Vegetables", unit_of_measure: "kg", is_top10: true },
    { id: "COM-AVO", name: "Avocado", variety: "Medium", category: "Fruits", unit_of_measure: "kg", is_top10: false },
  ],
  total: 6,
};

describe("dftcTrendsPriceData helpers", () => {
  it("maps DFTC and Bangkerohan markets to price_type keys", () => {
    expect(toPriceTypeKey("DFTC", "Retail")).toBe("dftc_retail");
    expect(toPriceTypeKey("DFTC", "Wholesale")).toBe("dftc_wholesale");
    expect(toPriceTypeKey("Bankerohan", "Retail")).toBe("bangkerohan_retail");
    expect(isApiBackedPriceSeries("Carbon Public Market", "Retail")).toBe(false);
    expect(isApiBackedPriceSeries("DFTC", "Landing")).toBe(false);
  });

  it("resolves commodity_id with Pechay/Petchay and variety identity", () => {
    const pairs = [
      { commodity: "Chinese Petchay", variety: null, commodity_id: "COM-PECH" },
      { commodity: "Kamatis", variety: "Diamante Big", commodity_id: "COM-KAM" },
      { commodity: "Atsal", variety: "Sultan", commodity_id: "COM-ATS-S" },
    ];
    expect(findCommodityId(pairs, "Chinese Pechay", "")).toBe("COM-PECH");
    expect(findCommodityId(pairs, "Kamatis", "Diamante Big")).toBe("COM-KAM");
    expect(findCommodityId(pairs, "Atsal", "Smooth Cayene")).toBeNull();
  });

  it("keeps period filtering on historical records only", () => {
    const records = [
      { price_date: "2026-07-31", prevail_price: 72 },
      { price_date: "2026-07-30", prevail_price: 71 },
      { price_date: "2026-07-20", prevail_price: 68 },
    ];
    const filtered = filterRecordsByPeriod(records, "7d");
    expect(filtered.map((row) => row.price_date)).toEqual(["2026-07-31", "2026-07-30"]);
  });

  it.each([7, 14, 21, 28])("horizon=%s returns that many consecutive daily forecast points", (horizon) => {
    const chart = buildForecastChartData([
      {
        varietyKey: "Diamante Big",
        detail: detailBody({ horizon }),
      },
    ]);
    expect(chart).toHaveLength(horizon);
    expect(chart[0].date).toBe("2026-08-01");
    expect(chart[horizon - 1].date).toBe(
      new Date(Date.UTC(2026, 6, 31 + horizon)).toISOString().slice(0, 10)
    );
    for (let i = 1; i < chart.length; i += 1) {
      const prev = new Date(`${chart[i - 1].date}T00:00:00Z`);
      const cur = new Date(`${chart[i].date}T00:00:00Z`);
      expect((cur - prev) / 86400000).toBe(1);
    }
  });

  it("maps forecast_date to x-axis and forecast_midpoint to the forecast line", () => {
    const chart = buildForecastChartData([
      {
        varietyKey: "Diamante Big",
        detail: detailBody({ horizon: 7 }),
      },
    ]);
    expect(chart[0].date).toBe("2026-08-01");
    expect(chart[0]["Diamante Big"]).toBeCloseTo(80.1, 5);
    expect(chart[0]["Diamante Big__lo"]).toBeCloseTo(70.1, 5);
    expect(chart[0]["Diamante Big__hi"]).toBeCloseTo(90.1, 5);
  });

  it("uses the +N endpoint forecast for summary cards, not +1 or an average", () => {
    const summaries = buildForecastSummaries([
      {
        varietyKey: "Diamante Big",
        detail: detailBody({ horizon: 14 }),
      },
    ]);
    expect(summaries[0].avgMid).toBeCloseTo(81.4, 5);
    expect(summaries[0].lo).toBeCloseTo(71.4, 5);
    expect(summaries[0].hi).toBeCloseTo(91.4, 5);
    expect(summaries[0].change).toBeCloseTo(14.647887, 3);
    expect(summaries[0].recentAvg).toBeCloseTo(71, 5);
  });

  it("returns null change when forecast or recent records are missing", () => {
    const withoutForecast = buildForecastSummaries([
      {
        varietyKey: "Diamante Big",
        detail: detailBody({ forecast: null }),
      },
    ]);
    expect(withoutForecast[0].change).toBeNull();

    const withoutRecords = buildForecastSummaries([
      {
        varietyKey: "Diamante Big",
        detail: detailBody({ records: [] }),
      },
    ]);
    expect(withoutRecords[0].change).toBeNull();
  });

  it("keeps historical chart data when forecast is missing", () => {
    const historical = buildHistoricalChartData(
      [
        {
          varietyKey: "Diamante Big",
          detail: detailBody({ horizon: 7, forecast: null, points: [] }),
        },
      ],
      "7d"
    );
    expect(historical.some((row) => row["Diamante Big"] === 72)).toBe(true);
    expect(
      buildForecastChartData([
        { varietyKey: "Diamante Big", detail: detailBody({ forecast: null, points: [] }) },
      ])
    ).toEqual([]);
  });

  it.each(["7d", "14d", "21d", "28d"])(
    "matches the number of historical days depending on filter %s before forecast starts",
    (preset) => {
      const dayCount = parseInt(preset, 10);
      const records = Array.from({ length: 40 }, (_, i) => ({
        price_date: new Date(Date.UTC(2026, 6, 31 - i)).toISOString().slice(0, 10),
        prevail_price: 70 + (i % 5),
      }));
      const historical = buildHistoricalChartData(
        [
          {
            varietyKey: "Diamante Big",
            detail: detailBody({ horizon: 7, records }),
          },
        ],
        preset
      );
      expect(historical).toHaveLength(dayCount + 1);
    }
  );
});

describe("DFTC Trends page prices API integration", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    // Tab clicks write ?tab=... to the URL; reset so the next test mounts on Price.
    window.history.replaceState({}, "", "/dftc/trends");
  });

  function installApi() {
    const detailCalls = [];
    vi.spyOn(pricesApi, "getPriceList").mockImplementation(async (params = {}) =>
      params.include_supported_varieties ? SUPPORTED_CATALOG : CATALOG
    );
    vi.spyOn(dftcApi, "getCommodityCatalog").mockResolvedValue(COMMODITY_CATALOG);
    vi.spyOn(pricesApi, "getPriceDetail").mockImplementation(async (commodityId, params = {}) => {
      detailCalls.push({ commodityId, ...params });
      return detailBody({
        commodityId,
        priceType: params.price_type || "bangkerohan_retail",
        horizon: Number(params.horizon || 7),
      });
    });
    vi.spyOn(analyticsApi, "getArrivalPressure").mockResolvedValue({
      status: "processed",
      classification: "High",
      commodity_id: "COM-CAR",
      commodity_name: "Carrots",
      current_arrival_kg: 2400,
      average_arrival_kg: 1200,
      source_breakdown: {
        farm_source_volume_kg: 9000,
        other_source_volume_kg: 6000,
      },
      records: [
        {
          arrival_date: "2025-03-31",
          volume_kg: 600,
          farm_source_volume_kg: 250,
          other_source_volume_kg: 350,
          commodity_name: "Carrots",
        },
        {
          arrival_date: "2025-09-30",
          volume_kg: 800,
          farm_source_volume_kg: 400,
          other_source_volume_kg: 400,
          commodity_name: "Carrots",
        },
        {
          arrival_date: "2026-10-02",
          volume_kg: 2400,
          farm_source_volume_kg: 1000,
          other_source_volume_kg: 1400,
          commodity_name: "Carrots",
        },
      ],
    });
    vi.spyOn(analyticsApi, "getHistoricalSeasonalProduction").mockImplementation(async (commodityId) => ({
      status: "processed",
      source: "PSA OpenSTAT",
      commodity_id: commodityId,
      commodity_name: "Kamatis",
      years_covered: "2020–2025",
      grand_average_quarterly_mt: 100,
      source_areas: [
        { name: "Bukidnon", total_production_mt: 45 },
        { name: "City of Davao", total_production_mt: 30 },
        { name: "Davao del Sur", total_production_mt: 50 },
      ],
      quarterly_profiles: [
        { quarter: "Q1", average_production_mt: 80, classification: "Low", years_available: 6 },
        { quarter: "Q2", average_production_mt: 90, classification: "Moderate", years_available: 6 },
        { quarter: "Q3", average_production_mt: 110, classification: "Moderate", years_available: 6 },
        { quarter: "Q4", average_production_mt: 120, classification: "High", years_available: 6 },
      ],
      records: [
        { reference_year: 2025, reference_quarter: "Q4", volume_produced: 125 },
      ],
      geo_records: [
        { reference_year: 2025, reference_quarter: "Q4", location: "Bukidnon", volume_produced: 45 },
        { reference_year: 2025, reference_quarter: "Q4", location: "City of Davao", volume_produced: 30 },
        { reference_year: 2025, reference_quarter: "Q4", location: "Davao del Sur", volume_produced: 50 },
      ],
    }));
    return detailCalls;
  }

  async function openCommodityCombobox(toggleText) {
    const toggle = screen
      .getAllByRole("button")
      .find((b) => (b.textContent || "").includes(toggleText));
    fireEvent.click(toggle);
    const input = await screen.findByPlaceholderText("Search commodities...");
    return { input, dropdown: () => input.closest("div.border") };
  }

  it("does not offer Landing as a Price Type", async () => {
    installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => expect(screen.getByText("Forecast Midpoint")).toBeInTheDocument());
    const priceTypeSelect = screen.getByDisplayValue("Retail");
    expect(Array.from(priceTypeSelect.options).map((o) => o.textContent)).toEqual([
      "Retail",
      "Wholesale",
    ]);
  });

  it("offers only catalog-backed commodities on Price and only top-10 commodities on Arrival", async () => {
    installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => expect(screen.getByText("Forecast Midpoint")).toBeInTheDocument());

    const priceFilter = await openCommodityCombobox("Ampalaya");
    fireEvent.change(priceFilter.input, { target: { value: "Avocado" } });
    expect(await screen.findByText("No commodities found")).toBeInTheDocument();
    fireEvent.change(priceFilter.input, { target: { value: "Kamatis" } });
    expect(
      within(priceFilter.dropdown()).getByRole("button", { name: /Kamatis/ })
    ).toBeInTheDocument();
    // Close before switching tabs: the combobox is reconciled across tabs,
    // so an open dropdown would carry its state into the arrival filter.
    fireEvent.keyDown(priceFilter.input, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/ }));
    const arrivalFilter = await openCommodityCombobox("Ampalaya");
    expect(arrivalFilter.dropdown()).toHaveClass("absolute");
    fireEvent.change(arrivalFilter.input, { target: { value: "Avocado" } });
    expect(within(arrivalFilter.dropdown()).getByText("No commodities found")).toBeInTheDocument();
  });

  it("keeps the full commodity list while the price catalog is still loading", async () => {
    installApi();
    vi.spyOn(pricesApi, "getPriceList").mockReturnValue(new Promise(() => {}));
    renderTrends(<DFTCTrends />);

    const priceFilter = await openCommodityCombobox("Ampalaya");
    fireEvent.change(priceFilter.input, { target: { value: "Avocado" } });
    expect(
      within(priceFilter.dropdown()).getByRole("button", { name: /Avocado/ })
    ).toBeInTheDocument();
  });

  it("renders the honest no-data state for a commodity outside the catalog", async () => {
    const detailCalls = installApi();
    window.history.replaceState({}, "", "/dftc/trends?tab=price&commodity=Avocado");
    renderTrends(<DFTCTrends />);

    expect(await screen.findByText("No price trend data available")).toBeInTheDocument();
    expect(
      screen.getByText(/No price records found for Avocado/)
    ).toBeInTheDocument();
    // No catalog commodity_id means no trend query is fired at all.
    expect(detailCalls).toHaveLength(0);
  });

  it("loads Bangkerohan/DFTC historical + forecast for the catalog commodity_id", async () => {
    const detailCalls = installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => {
      expect(detailCalls.some((call) => call.commodityId === "COM-AMP-GALAXY")).toBe(true);
    });
    expect(detailCalls[0].price_type).toBe("bangkerohan_retail");
    expect(detailCalls[0].horizon).toBe(7);
    expect(detailCalls[0].records_limit).toBe(100);
    await waitFor(() => {
      expect(screen.getByText("Forecast Midpoint")).toBeInTheDocument();
      expect(screen.getByText("Lower Forecast")).toBeInTheDocument();
      expect(screen.getByText("Upper Forecast")).toBeInTheDocument();
    });
  });

  it("renders Variety selector and defaults to data-driven variety without fake no-variety", async () => {
    installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => {
      expect(screen.getByDisplayValue("Galaxy")).toBeInTheDocument();
    });
    // Confirm no generic "No variety" option when commodity only has named varieties
    const varietySelect = screen.getByDisplayValue("Galaxy");
    expect(varietySelect).toBeInTheDocument();
    expect(screen.queryByText("Walay klase")).not.toBeInTheDocument();
  });

  it("offers a non-top-10 variety of a top-10 commodity and loads its own price detail", async () => {
    const detailCalls = installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => expect(screen.getByText("Forecast Midpoint")).toBeInTheDocument());

    // "Milky Wave" is not a top-10 row of its own, but it belongs to the
    // default top-10 commodity Ampalaya, so it must be listed and selectable.
    const varietySelect = await screen.findByDisplayValue("Galaxy");
    expect(Array.from(varietySelect.options).map((o) => o.textContent)).toEqual([
      "Galaxy",
      "Milky Wave",
    ]);

    fireEvent.change(varietySelect, { target: { value: "Milky Wave" } });
    await waitFor(() => {
      expect(detailCalls.some((call) => call.commodityId === "COM-AMP-MILKYWAVE")).toBe(
        true
      );
    });
  });

  it("loads DFTC Retail and Wholesale with isolated price_type keys", async () => {
    const detailCalls = installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => {
      expect(detailCalls.some((call) => call.price_type === "bangkerohan_retail")).toBe(true);
    });
    fireEvent.change(screen.getByDisplayValue("Bankerohan Public Market"), {
      target: { value: "DFTC Taboan" },
    });
    await waitFor(() => {
      expect(detailCalls.some((call) => call.price_type === "dftc_retail")).toBe(true);
    });
    fireEvent.change(screen.getByDisplayValue("Retail"), {
      target: { value: "Wholesale" },
    });
    await waitFor(() => {
      expect(detailCalls.some((call) => call.price_type === "dftc_wholesale")).toBe(true);
    });
  });

  it("requests horizon 14/21/28 from the Forecast Horizon control", async () => {
    const detailCalls = installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => expect(detailCalls.length).toBeGreaterThan(0));

    const openHorizon = async (label) => {
      const horizonBtn = await screen.findByRole("button", { name: /Next \d+ days/ });
      fireEvent.click(horizonBtn);
      const options = await screen.findAllByText(label);
      fireEvent.click(options[options.length - 1]);
    };

    await openHorizon("Next 21 days");
    await waitFor(() => {
      expect(detailCalls.some((call) => call.horizon === 21)).toBe(true);
    });
    await openHorizon("Next 28 days");
    await waitFor(() => {
      expect(detailCalls.some((call) => call.horizon === 28)).toBe(true);
    });
    await openHorizon("Next 7 days");
    await waitFor(() => {
      expect(detailCalls.some((call) => call.horizon === 7)).toBe(true);
    });
  });

  it("calculates Forecast Price Change using the formula and does not expose Price Outlook", async () => {
    installApi();
    renderTrends(<DFTCTrends />);
    await waitFor(() => {
      expect(screen.getByText("Forecast Price Change")).toBeInTheDocument();
    });
    expect(screen.queryByText("Price Outlook")).not.toBeInTheDocument();
    const changeTitle = screen.getByText("Forecast Price Change");
    // With horizon 7: midpoint 80.7, recentAvg 71 => change is +13.7%
    expect(changeTitle.parentElement?.textContent || "").toMatch(/Forecast Price Change[\s\S]*↑\s*13\.7%/);
  });

  it("shows em dash for Forecast Price Change when forecast data is unavailable", async () => {
    installApi();
    vi.spyOn(pricesApi, "getPriceDetail").mockImplementation(async (commodityId, params = {}) => {
      return detailBody({
        commodityId,
        forecast: null,
        records: [],
      });
    });
    renderTrends(<DFTCTrends />);
    await waitFor(() => {
      expect(screen.getByText("Forecast Price Change")).toBeInTheDocument();
    });
    const changeTitle = screen.getByText("Forecast Price Change");
    expect(changeTitle.parentElement?.textContent || "").toMatch(/Forecast Price Change[\s\S]*—/);
  });

  it("does not call removed /forecasts helpers", () => {
    expect(pricesApi.getPriceDetail).toBeTypeOf("function");
    expect(pricesApi).not.toHaveProperty("getForecastChart");
    expect(pricesApi).not.toHaveProperty("getForecastCatalog");
  });

  it("uses Admin arrival-pressure output and its history for the DFTC arrival tab", async () => {
    installApi();
    renderTrends(<DFTCTrends />);

    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/ }));

    await waitFor(() => {
      expect(analyticsApi.getArrivalPressure).toHaveBeenCalledWith(
        "COM-AMP-GALAXY",
        null,
        null,
        { aggregateVarieties: true, strictVariety: false }
      );
    });
    expect(await screen.findByText("Historical Average Arrival")).toBeInTheDocument();
    expect(screen.queryByText("Arrival Pressure Classification")).not.toBeInTheDocument();
    expect(await screen.findByTestId("arrival-chart-dates")).toHaveTextContent(
      "Oct 2, 2026"
    );
    expect(screen.getByLabelText("Year")).toHaveValue(String(new Date().getFullYear()));
  });

  it("does not offer a trend view filter", async () => {
    installApi();
    renderTrends(<DFTCTrends />);
    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/ }));

    await screen.findByTestId("arrival-chart-dates");
    expect(screen.queryByLabelText("Arrival trend view")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Year")).toBeInTheDocument();
  });

  it("does not offer arrival commodities outside the top-10 list", async () => {
    installApi();
    renderTrends(<DFTCTrends />);

    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/ }));
    const arrivalFilter = await openCommodityCombobox("Ampalaya");
    fireEvent.change(arrivalFilter.input, { target: { value: "Saluyot" } });
    expect(within(arrivalFilter.dropdown()).getByText("No commodities found")).toBeInTheDocument();
    expect(analyticsApi.getArrivalPressure).not.toHaveBeenCalledWith(
      "COM-SAL",
      null,
      null,
      { aggregateVarieties: true }
    );
  });

  it("loads and displays the Admin seasonal-production classification in DFTC Trends", async () => {
    installApi();
    renderTrends(<DFTCTrends />);

    fireEvent.click(screen.getByRole("button", { name: /Seasonal Production/ }));

    await waitFor(() => {
      expect(analyticsApi.getHistoricalSeasonalProduction).toHaveBeenCalledWith(
        "COM-AMP-GALAXY",
        expect.stringMatching(/^Q[1-4]$/)
      );
    });
    fireEvent.click(await screen.findByRole("button", { name: "Q4" }));
    expect(await screen.findByText("Historical seasonal average")).toBeInTheDocument();
    expect(screen.queryByText("Production level")).not.toBeInTheDocument();
    expect(screen.getAllByText("High").length).toBeGreaterThan(0);
    expect(screen.getByText(/PSA OpenSTAT/)).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Bukidnon" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "City of Davao" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Davao del Sur" })).toBeInTheDocument();
    expect(screen.getByText("45.00 MT")).toBeInTheDocument();
    expect(screen.getByText("30.00 MT")).toBeInTheDocument();
    expect(screen.getByText("50.00 MT")).toBeInTheDocument();
  });

  it("renders the clean Commodities with Sudden Price Change section with minimal date filter, scrollable table, and paging", async () => {
    installApi();
    renderTrends(<DFTCTrends />);

    // Check date filter buttons scoped to Sudden Price Change section
    const suddenHeading = await screen.findByRole("heading", { name: "Commodities with Sudden Price Change" });
    expect(suddenHeading).toBeInTheDocument();
    expect(screen.getByText("Recent significant price movements and documented field causes")).toBeInTheDocument();

    const suddenHeaderRow = suddenHeading.closest("div")?.parentElement;
    expect(within(suddenHeaderRow).getByRole("button", { name: "Last 7 Days" })).toBeInTheDocument();
    expect(within(suddenHeaderRow).getByRole("button", { name: "Last 30 Days" })).toBeInTheDocument();
    expect(within(suddenHeaderRow).getByRole("button", { name: "Last 90 Days" })).toBeInTheDocument();

    // Check table column headers
    expect(screen.getByRole("columnheader", { name: "Commodity" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Market & Type" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Price" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Change" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Reason" })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Date" })).toBeInTheDocument();
  });
});

describe("DFTC Trends Alert Commodities Modal", () => {
  const MOCK_HOME_WITH_ALERTS = {
    kpis: {
      price_volatility_alerts_count: 2,
      oversupply_commodities_count: 2,
      volatile_commodities: [
        {
          commodity_id: "COM-KAM-DIAM",
          crop_name: "Kamatis",
          variety: "Diamante Big",
          change_pct: 14.5,
          direction: "up",
          current_price: 72.0,
          unit: "kg",
        },
        {
          commodity_id: "COM-CAR-KURO",
          crop_name: "Carrots",
          variety: "Kuroda",
          change_pct: -12.0,
          direction: "down",
          current_price: 85.0,
          unit: "kg",
        },
      ],
      oversupply_commodities: [
        {
          commodity_id: "COM-CAR-KURO",
          crop_name: "Carrots",
          variety: "Kuroda",
          volume_kg: 2500,
          classification: "High",
        },
        {
          commodity_id: "COM-PECH",
          crop_name: "Chinese Pechay",
          variety: null,
          volume_kg: 3200,
          classification: "High",
        },
      ],
    },
  };

  beforeEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/dftc/trends");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url) => {
        if (String(url).includes("/dftc/home")) {
          return {
            ok: true,
            status: 200,
            json: async () => MOCK_HOME_WITH_ALERTS,
          };
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ items: [] }),
        };
      })
    );
    vi.spyOn(pricesApi, "getPriceList").mockResolvedValue(CATALOG);
    vi.spyOn(pricesApi, "getPriceDetail").mockImplementation(async (commodityId, params = {}) => {
      return detailBody({
        commodityId,
        priceType: params.price_type || "bangkerohan_retail",
        horizon: Number(params.horizon || 7),
      });
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/dftc/trends");
  });

  it("displays Price Volatility Alerts modal when alert=volatility in URL", async () => {
    window.history.replaceState({}, "", "/dftc/trends?tab=price&alert=volatility");
    renderTrends(<DFTCTrends />);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "Price Volatility Alerts" })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Check the trend for these commodities experiencing sharp price swings/i)
    ).toBeInTheDocument();

    // Renders list of volatile commodities once home data loads
    expect(await within(dialog).findByText(/Kamatis/)).toBeInTheDocument();
    expect(within(dialog).getByText(/Diamante Big/)).toBeInTheDocument();
    const carrotsBtn = within(dialog).getByText(/Carrots/);
    expect(carrotsBtn).toBeInTheDocument();

    // Selecting a commodity updates selection and closes modal
    fireEvent.click(carrotsBtn);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });

  it("displays High Arrival Commodities modal when alert=oversupply in URL", async () => {
    window.history.replaceState({}, "", "/dftc/trends?tab=arrival&alert=oversupply");
    renderTrends(<DFTCTrends />);

    const dialog = await screen.findByRole("dialog");
    expect(dialog).toBeInTheDocument();
    expect(within(dialog).getByRole("heading", { name: "High Arrival Commodities" })).toBeInTheDocument();
    expect(
      within(dialog).getByText(/Check the trend for these commodities currently with high arrival volume/i)
    ).toBeInTheDocument();

    // Renders list of oversupply commodities once home data loads
    expect(await within(dialog).findByText(/Carrots/)).toBeInTheDocument();
    expect(await within(dialog).findByText(/Chinese Pechay/)).toBeInTheDocument();
    expect(within(dialog).getByText("2,500 kg")).toBeInTheDocument();

    // Clicking Close dismisses modal
    const closeBtns = within(dialog).getAllByRole("button", { name: /close/i });
    fireEvent.click(closeBtns[0]);
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
  });
});

describe("DFTC Trends enhancements: Recent Price Records, Annual Avg & Arrival Volume Records", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.history.replaceState({}, "", "/dftc/trends");
  });

  function isoDaysAgo(days) {
    const now = new Date();
    const manila = new Date(
      now.toLocaleString("en-US", { timeZone: "Asia/Manila" })
    );
    manila.setDate(manila.getDate() - days);
    const y = manila.getFullYear();
    const m = String(manila.getMonth() + 1).padStart(2, "0");
    const d = String(manila.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function isoMonthsAgo(months, day = 15) {
    const now = new Date();
    const manila = new Date(
      now.toLocaleString("en-US", { timeZone: "Asia/Manila" })
    );
    manila.setMonth(manila.getMonth() - months, day);
    const y = manila.getFullYear();
    const m = String(manila.getMonth() + 1).padStart(2, "0");
    const d = String(manila.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function monthEndMonthsAgo(monthsAgo) {
    const now = new Date();
    const manila = new Date(
      now.toLocaleString("en-US", { timeZone: "Asia/Manila" })
    );
    const y = manila.getFullYear();
    const m = manila.getMonth() - monthsAgo; // 0-indexed target month
    const end = new Date(y, m + 1, 0);
    const yy = end.getFullYear();
    const mm = String(end.getMonth() + 1).padStart(2, "0");
    const dd = String(end.getDate()).padStart(2, "0");
    return `${yy}-${mm}-${dd}`;
  }

  it("renders dynamic Recent Price Records title (with & without variety), 5 columns, actual UOM, boundary change, encoder names, 7/30/90d filtering, pagination reset & empty state", async () => {
    vi.spyOn(pricesApi, "getPriceList").mockResolvedValue({
      items: [
        {
          commodity_id: "COM-0001",
          name: "Ampalaya",
          category: "Lowland Vegetables",
          variety: "Galaxy",
          unit_of_measure: "kg",
          sources: { bangkerohan_retail: { prevail_price: 120 } },
        },
        {
          commodity_id: "COM-0002",
          name: "Carrots",
          category: "Highland Vegetables",
          variety: null,
          unit_of_measure: "bundle",
          sources: { bangkerohan_retail: { prevail_price: 80 } },
        },
      ],
    });
    vi.spyOn(pricesApi, "getPriceDetail").mockResolvedValue({
      commodity_id: "COM-0001",
      name: "Ampalaya",
      variety: "Galaxy",
      unit_of_measure: "kg",
      selected_price_type: "bangkerohan_retail",
      current_price: 120,
      recent_records: [],
      forecast: null,
    });
    vi.spyOn(pricesApi, "getHistoricalAveragePrices").mockResolvedValue({
      frequency: "weekly",
      commodity_id: "COM-0001",
      commodity_name: "Ampalaya",
      variety: "Galaxy",
      price_type: "bangkerohan_retail",
      unit_of_measure: "kg",
      records: [],
    });

    const getRecordsSpy = vi.spyOn(pricesApi, "getPriceRecords").mockImplementation(async (cid, params = {}) => {
      if (cid === "COM-0002") return [];
      if (params.days === 7) {
        return Array.from({ length: 22 }, (_, idx) => ({
          record_id: `PRC-${idx}`,
          commodity_id: cid,
          price_date: isoDaysAgo(idx === 21 ? 6 : 0),
          prevail_price: 120 - idx,
          change: idx === 21 ? 5.0 : -1.0,
          change_pct: 4.35,
          uom: "kg",
          encoded_by: idx === 0 ? "Maria Santos" : idx === 1 ? "System Import" : null,
        }));
      }
      if (params.days === 30) {
        return [
          {
            record_id: "PRC-30",
            commodity_id: cid,
            price_date: isoDaysAgo(20),
            prevail_price: 95,
            change: 5,
            change_pct: 5.56,
            uom: "sack",
            encoded_by: "Dev SectionHead with Very Long Full Name For Wrapping",
          },
        ];
      }
      return [];
    });

    renderTrends(<DFTCTrends />);

    // Default commodity is Ampalaya with variety Galaxy
    const sectionHeading = await screen.findByRole("heading", {
      name: "Recent Price Records of Ampalaya - Galaxy",
    });
    expect(sectionHeading).toBeInTheDocument();

    const sectionRoot = sectionHeading.closest("div").parentElement;
    expect(await within(sectionRoot).findByText("Maria Santos")).toBeInTheDocument();
    const table = within(sectionRoot).getByRole("table");
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual(["Date", "UOM", "Price", "Change", "Encoded By"]);

    expect(within(table).getByText("System Import")).toBeInTheDocument();

    // Advance to page 2
    fireEvent.click(within(sectionRoot).getByRole("button", { name: "2" }));
    expect(await within(sectionRoot).findByText("+₱5")).toBeInTheDocument();

    // Switch to Last 30 Days -> resets pagination to page 1, calls getPriceRecords with days: 30, renders actual UOM "sack"
    fireEvent.click(within(sectionRoot).getByRole("button", { name: "Last 30 Days" }));
    await waitFor(() => {
      expect(getRecordsSpy).toHaveBeenCalledWith("COM-0001", {
        price_type: "bangkerohan_retail",
        days: 30,
      });
    });
    expect(await within(sectionRoot).findByText("sack")).toBeInTheDocument();
    expect(within(sectionRoot).getByText("Dev SectionHead with Very Long Full Name For Wrapping")).toBeInTheDocument();

    // Switch to Last 90 Days -> empty state
    fireEvent.click(within(sectionRoot).getByRole("button", { name: "Last 90 Days" }));
    expect(
      await within(sectionRoot).findByText(/No price records found in the last 90 days/i)
    ).toBeInTheDocument();

    // Switch to Carrots (no named variety) -> omits hyphen and variety suffix
    fireEvent.click(screen.getByRole("button", { name: /Ampalaya/i }));
    fireEvent.click(await screen.findByRole("button", { name: "Carrots" }));
    expect(
      await screen.findByRole("heading", { name: "Recent Price Records of Carrots" })
    ).toBeInTheDocument();
  });

  it("enables Annual frequency in Historical Average Price on DFTC Market Trends and displays YTD and observation counts", async () => {
    vi.spyOn(pricesApi, "getPriceList").mockResolvedValue({
      items: [
        {
          commodity_id: "COM-0001",
          name: "Ampalaya",
          category: "Lowland Vegetables",
          variety: "Galaxy",
          unit_of_measure: "kg",
          is_top10: true,
          prices: {},
          forecast: null,
        },
      ],
    });
    vi.spyOn(dftcApi, "getCommodityCatalog").mockResolvedValue({
      items: [{ id: "COM-0001", name: "Ampalaya", variety: "Galaxy", is_top10: true }],
      total: 1,
    });
    vi.spyOn(pricesApi, "getPriceDetail").mockResolvedValue({
      commodity_id: "COM-0001",
      name: "Ampalaya",
      variety: "Galaxy",
      unit_of_measure: "kg",
      selected_price_type: "bangkerohan_retail",
      current_price: 120,
      recent_records: [],
      forecast: null,
    });
    vi.spyOn(pricesApi, "getPriceRecords").mockResolvedValue([]);
    const curYear = new Date().getFullYear();
    const histSpy = vi.spyOn(pricesApi, "getHistoricalAveragePrices").mockImplementation(async (_cid, params = {}) => ({
      frequency: params.frequency || "weekly",
      commodity_id: "COM-0001",
      commodity_name: "Ampalaya",
      variety: "Galaxy",
      price_type: "bangkerohan_retail",
      unit_of_measure: "kg",
      records:
        params.frequency === "annual"
          ? [
              { period_start: `${curYear - 2}-01-01`, period_end: `${curYear - 2}-12-31`, average_price: 110.5, observation_count: 250 },
              { period_start: `${curYear - 1}-01-01`, period_end: `${curYear - 1}-12-31`, average_price: null, observation_count: 0 },
              { period_start: `${curYear}-01-01`, period_end: `${curYear}-12-31`, average_price: 125.0, observation_count: 180 },
            ]
          : [],
    }));

    renderTrends(<DFTCTrends />);
    const annualOpt = await screen.findByRole("option", { name: "Annual" });
    const freqSelect = annualOpt.closest("select");
    expect(freqSelect.querySelector('option[value="weekly"]')).toBeInTheDocument();
    expect(freqSelect.querySelector('option[value="monthly"]')).toBeInTheDocument();

    fireEvent.change(freqSelect, { target: { value: "annual" } });
    await waitFor(() => {
      expect(histSpy).toHaveBeenCalledWith("COM-0001", {
        price_type: "bangkerohan_retail",
        frequency: "annual",
        variety: "Galaxy",
        start_offset_days: 0,
      });
    });
    expect(await screen.findByText(new RegExp(`${curYear} \\(YTD\\).*₱125\\.00\\/kg`, "i"))).toBeInTheDocument();
  });

  it("renders Recent Arrival Volume Records with dynamic title, 3/6/12m controls, location overlay popover, Volume Change, and multiple encoders", async () => {
    vi.spyOn(dftcApi, "getCommodityCatalog").mockResolvedValue({
      items: [
        { id: "COM-0003", name: "Ampalaya", category: "Lowland Vegetables", variety: null, is_top10: true },
      ],
      total: 1,
    });
    vi.spyOn(pricesApi, "getPriceList").mockResolvedValue({ items: [] });
    vi.spyOn(analyticsApi, "getHistoricalSeasonalProduction").mockResolvedValue({
      status: "unavailable",
      records: [],
    });

    const m1 = monthEndMonthsAgo(1);
    const m2 = monthEndMonthsAgo(2);
    const m4 = monthEndMonthsAgo(4);
    const m5 = monthEndMonthsAgo(5);

    // Build history spanning > 3 months with monthly File Upload + zero prev
    const historyRecords = [
      {
        arrival_date: m1,
        volume_kg: 1500,
        farm_source_volume_kg: 1000,
        other_source_volume_kg: 500,
        other_source_locations: ["Balutakay", "Surallah, South Cotabato"],
        recorded_at: `${m1}T08:00:00Z`,
        submission_method: "File Upload",
        encoded_by: "Maria Santos, Dev SectionHead",
      },
      {
        arrival_date: m2,
        volume_kg: 1000,
        farm_source_volume_kg: 1000,
        other_source_volume_kg: 0,
        other_source_locations: [],
        recorded_at: `${m2}T08:00:00Z`,
        submission_method: "File Upload",
        encoded_by: "Maria Santos",
      },
      {
        arrival_date: m4,
        volume_kg: 1200,
        farm_source_volume_kg: 1200,
        other_source_volume_kg: 0,
        other_source_locations: [],
        recorded_at: `${m4}T08:00:00Z`,
        submission_method: "File Upload",
        encoded_by: null,
      },
      {
        arrival_date: m5,
        volume_kg: 0,
        farm_source_volume_kg: 0,
        other_source_volume_kg: 0,
        other_source_locations: [],
        recorded_at: `${m5}T08:00:00Z`,
        submission_method: "File Upload",
        encoded_by: "System Import",
      },
    ];

    vi.spyOn(analyticsApi, "getArrivalPressure").mockResolvedValue({
      status: "processed",
      classification: "Normal",
      commodity_id: "COM-0003",
      commodity_name: "Carrots",
      records: historyRecords.slice(0, 2),
      history_records: historyRecords,
    });

    renderTrends(<DFTCTrends />);
    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/i }));

    const arrivalHeading = await screen.findByRole("heading", {
      name: "Recent Arrival Volume Records for Ampalaya",
    });
    expect(arrivalHeading).toBeInTheDocument();

    // Default Last 3 Months shows m1 (+50.00%) and m2
    const sectionRoot = arrivalHeading.closest("div").parentElement;
    expect(await within(sectionRoot).findByText("+50.00%")).toBeInTheDocument();

    // Recorded Other Sources Locations below totals in Card 2
    expect(screen.getByText("Recorded Other Sources Locations")).toBeInTheDocument();
    expect(screen.getByText("Balutakay, Surallah, South Cotabato")).toBeInTheDocument();

    // Open Volume Change Details popover for the first row (+50.00%)
    fireEvent.click(within(sectionRoot).getAllByRole("button", { name: /View Volume Change details/i })[0]);
    expect(await screen.findByText("Volume Change Details")).toBeInTheDocument();
    expect(screen.getByText("1,500 kg")).toBeInTheDocument();
    expect(screen.getByText("1,000 kg")).toBeInTheDocument();
    expect(screen.getByText("+500 kg")).toBeInTheDocument();

    const table = within(sectionRoot).getByRole("table");
    const headers = within(table).getAllByRole("columnheader").map((th) => th.textContent);
    expect(headers).toEqual([
      "Date",
      "Farm Source",
      "Other Sources",
      "Combined Total",
      "Volume Change",
      "Date Added",
      "Encoded By",
      "Unit",
    ]);

    expect(within(table).getByText("Maria Santos, Dev SectionHead")).toBeInTheDocument();

    // Only the row with positive Other Sources + locations renders the MapPin button
    const locButtons = within(table).getAllByRole("button", { name: /View Other Sources Locations/i });
    expect(locButtons).toHaveLength(1);
    fireEvent.click(locButtons[0]);

    expect(await screen.findByText("Other Sources Locations")).toBeInTheDocument();
    expect(screen.getByText("Balutakay")).toBeInTheDocument();
    expect(screen.getByText("Surallah, South Cotabato")).toBeInTheDocument();

    // Switch to Last 6 Months -> reveals m4 (N/A because prev m5 is 0) and m5 (System Import)
    fireEvent.click(within(sectionRoot).getByRole("button", { name: "Last 6 Months" }));
    expect(await within(sectionRoot).findByText("N/A")).toBeInTheDocument();
    expect(within(sectionRoot).getByText("System Import")).toBeInTheDocument();

    // Switch to Last 12 Months -> works cleanly
    fireEvent.click(within(sectionRoot).getByRole("button", { name: "Last 12 Months" }));
    expect(within(sectionRoot).getByRole("button", { name: "Last 12 Months" })).toHaveAttribute("aria-pressed", "true");
  });

  it("synchronizes Variety filter (All Varieties, Regular, named variety, empty variety state, and commodity without varieties)", async () => {
    vi.spyOn(dftcApi, "getCommodityCatalog").mockResolvedValue({
      items: [
        { id: "COM-AMP-REG", name: "Ampalaya", category: "Lowland Vegetables", variety: null, is_top10: true },
        { id: "COM-AMP-GAL", name: "Ampalaya", category: "Lowland Vegetables", variety: "Galaxy", is_top10: false },
      ],
      total: 2,
    });
    vi.spyOn(pricesApi, "getPriceList").mockResolvedValue({ items: [] });
    vi.spyOn(analyticsApi, "getHistoricalSeasonalProduction").mockResolvedValue({
      status: "unavailable",
      records: [],
    });

    const m1 = monthEndMonthsAgo(1);
    const apSpy = vi.spyOn(analyticsApi, "getArrivalPressure").mockImplementation(async (cid, _y, _s, opts = {}) => {
      if (opts.aggregateVarieties) {
        return {
          status: "processed",
          classification: "Normal",
          commodity_id: cid,
          commodity_name: "Ampalaya",
          current_arrival_kg: 300,
          average_arrival_kg: 300,
          records: [{ arrival_date: m1, volume_kg: 300, farm_source_volume_kg: 200, other_source_volume_kg: 100, other_source_locations: ["Tagum"] }],
          history_records: [{ arrival_date: m1, volume_kg: 300, farm_source_volume_kg: 200, other_source_volume_kg: 100, other_source_locations: ["Tagum"], submission_method: "File Upload", encoded_by: "Maria Santos" }],
        };
      }
      if (cid === "COM-AMP-REG") {
        return {
          status: "processed",
          classification: "Low",
          commodity_id: "COM-AMP-REG",
          commodity_name: "Ampalaya",
          current_arrival_kg: 200,
          average_arrival_kg: 200,
          records: [{ arrival_date: m1, volume_kg: 200, farm_source_volume_kg: 200, other_source_volume_kg: 0, other_source_locations: [] }],
          history_records: [{ arrival_date: m1, volume_kg: 200, farm_source_volume_kg: 200, other_source_volume_kg: 0, other_source_locations: [], submission_method: "File Upload", encoded_by: "Maria Santos" }],
        };
      }
      return {
        status: "unavailable",
        message: "No arrival volume records were found for this commodity.",
        commodity_id: cid,
        commodity_name: "Ampalaya",
        records: [],
        history_records: [],
      };
    });

    renderTrends(<DFTCTrends />);
    fireEvent.click(screen.getByRole("button", { name: /Arrival Volume Trends/i }));

    const varietySelect = await screen.findByLabelText("Variety");
    expect(await within(varietySelect).findByRole("option", { name: "Regular, Galaxy" })).toBeInTheDocument();
    expect(within(varietySelect).getByRole("option", { name: "Regular" })).toBeInTheDocument();
    expect(within(varietySelect).getByRole("option", { name: "Galaxy" })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { name: "Recent Arrival Volume Records for Ampalaya" })).toBeInTheDocument();

    // Switch to Regular -> calls strictVariety: true with COM-AMP-REG, updates title & Recorded Other Sources Locations
    fireEvent.change(varietySelect, { target: { value: "__REGULAR__" } });
    await waitFor(() => {
      expect(apSpy).toHaveBeenCalledWith("COM-AMP-REG", null, null, {
        aggregateVarieties: false,
        strictVariety: true,
      });
    });
    expect(await screen.findByRole("heading", { name: "Recent Arrival Volume Records for Ampalaya - Regular" })).toBeInTheDocument();
    expect(await screen.findByText("No recorded locations")).toBeInTheDocument();

    // Switch to Galaxy (no records) -> calls strictVariety: true with COM-AMP-GAL and shows empty state
    fireEvent.change(varietySelect, { target: { value: "COM-AMP-GAL" } });
    await waitFor(() => {
      expect(apSpy).toHaveBeenCalledWith("COM-AMP-GAL", null, null, {
        aggregateVarieties: false,
        strictVariety: true,
      });
    });
    expect(await screen.findByRole("heading", { name: "Recent Arrival Volume Records for Ampalaya - Galaxy" })).toBeInTheDocument();
    expect(await screen.findByText(/No arrival-volume records found in the last 3 months for Ampalaya - Galaxy/i)).toBeInTheDocument();
  });
});

describe("dftcTrendsArrivalData conservative Volume Change & location helpers", () => {
  it("handles daily, weekly, monthly, annual, percentage, zero prev (N/A), ambiguous month-end Manual Input, mixed-frequency, and variety options", async () => {
    const {
      computeArrivalVolumeChangesByDate,
      normalizeOtherSourceLocations,
      collectRecordedOtherSourceLocations,
      buildArrivalVarietyOptions,
      filterArrivalRecordsByMonths,
    } = await import("../app/dftc/pages/dftcTrendsArrivalData");

    const map = computeArrivalVolumeChangesByDate([
      // Annual sole-in-year File Upload (2024 -> 2025: +25.00%)
      { arrival_date: "2024-12-31", volume_kg: 1000, submission_method: "File Upload" },
      { arrival_date: "2025-12-31", volume_kg: 1250, submission_method: "File Upload" },
      // Monthly File Upload series (2026-09-30 -> 2026-10-31: 0.00%)
      { arrival_date: "2026-09-30", volume_kg: 1200, submission_method: "File Upload" },
      { arrival_date: "2026-10-31", volume_kg: 1200, submission_method: "File Upload" },
      // Ambiguous month-end Manual Input
      { arrival_date: "2026-11-30", volume_kg: 900, submission_method: "Manual Input" },
      // Mixed provenance on same date
      { arrival_date: "2026-12-03", volume_kg: 300, submission_method: "File Upload, Manual Input" },
      // Consecutive daily Manual Input
      { arrival_date: "2026-12-04", volume_kg: 400, submission_method: "Manual Input" },
      { arrival_date: "2026-12-05", volume_kg: 340, submission_method: "Manual Input" },
      // Zero previous volume -> N/A
      { arrival_date: "2026-12-08", volume_kg: 0, submission_method: "Manual Input" },
      { arrival_date: "2026-12-09", volume_kg: 50, submission_method: "Manual Input" },
    ]);

    expect(map.get("2025-12-31")?.volumeChangePct).toBe(25);
    expect(map.get("2026-10-31")?.volumeChangePct).toBe(0);
    expect(map.get("2026-11-30")?.status).toBe("unavailable");
    expect(map.get("2026-12-03")?.status).toBe("unavailable");
    expect(map.get("2026-12-04")?.status).toBe("unavailable"); // prev day was mixed
    expect(map.get("2026-12-05")?.volumeChange).toBe(-60);
    expect(map.get("2026-12-05")?.volumeChangePct).toBe(-15);
    expect(map.get("2026-12-09")?.isPrevZero).toBe(true);
    expect(map.get("2026-12-09")?.volumeChangePct).toBeNull();

    expect(
      normalizeOtherSourceLocations({
        other_source_volume_kg: 10,
        other_source_locations: [" tagum ", "Balutakay", "Tagum", ""],
      })
    ).toEqual(["Balutakay", "tagum"]);
    expect(
      collectRecordedOtherSourceLocations([
        { other_source_volume_kg: 10, other_source_locations: ["Tagum"] },
        { other_source_volume_kg: 0, other_source_locations: ["Ignored"] },
        { other_source_volume_kg: 20, other_source_locations: ["Balutakay", "tagum"] },
      ])
    ).toEqual(["Balutakay", "Tagum"]);

    const withNamed = buildArrivalVarietyOptions(
      [
        { id: "C1", name: "Carrots", variety: null },
        { id: "C2", name: "Carrots", variety: "Small" },
        { id: "C3", name: "Carrots", variety: "Big" },
      ],
      "Carrots"
    );
    expect(withNamed.options.map((o) => o.label)).toEqual(["Regular, Big, Small", "Regular", "Big", "Small"]);
    expect(withNamed.defaultValue).toBe("__ALL__");

    const withoutNamed = buildArrivalVarietyOptions(
      [{ id: "K1", name: "Kamatis", variety: null }],
      "Kamatis"
    );
    expect(withoutNamed.options.map((o) => o.label)).toEqual(["Regular"]);
    expect(withoutNamed.defaultValue).toBe("__REGULAR__");

    const filtered = filterArrivalRecordsByMonths(
      [{ arrival_date: "2026-09-04" }, { arrival_date: "2026-09-05" }, { arrival_date: "2026-12-05" }],
      3,
      "2026-12-05"
    );
    expect(filtered.map((r) => r.arrival_date)).toEqual(["2026-09-05", "2026-12-05"]);
  });
});



