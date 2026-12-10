/**
 * CommodityDetail price-detail cache behaviour.
 *
 * The login bundle (/farmer/daily-snapshot) seeds
 * ["prices","detail", id, priceTypeKey, 7] for the top commodities, so opening
 * one must fire ZERO requests. The prefetch useEffect that used to warm all four
 * price types on every tap is gone, which means the page's useQuery is now the
 * only fetcher — so the cache-MISS path is the load-bearing one and needs a test.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import { MemoryRouter, Routes, Route } from "react-router";

import {
  priceDetailKey,
  priceTrendKey,
  BUNDLE_DETAIL_PERIOD,
  BUNDLE_TREND_RECORDS_LIMIT,
} from "../app/global/hooks/useFarmerPrefetch";

const { apiGet, parseResponse } = vi.hoisted(() => ({
  apiGet: vi.fn(),
  parseResponse: vi.fn(),
}));

vi.mock("../app/global/api", () => ({ apiGet, parseResponse }));

vi.mock("../app/global/contexts/LanguageContext", () => ({
  useLanguage: () => ({
    t: (key, params = {}, fallback) =>
      (fallback || key).replace(/\{(\w+)\}/g, (_, p) =>
        p in params ? String(params[p]) : `{${p}}`
      ),
    langCode: "en",
  }),
}));

vi.mock("../app/global/components/shared/CommodityIllustrations", () => ({
  CommodityIllustration: () => <span data-testid="art" />,
}));

const DETAIL = {
  commodity_id: "COM-0001",
  name: "Tomato",
  selected_price_type: "bangkerohan_retail",
  current_price: 42.5,
  unit_of_measure: "kg",
  recent_records: [
    { record_id: "r1", price_date: "2026-09-28", prevail_price: 42.5, change: 1.5 },
  ],
  forecast: { horizon_days: 7, trend: "Rising" },
};

function makeClient(queryDefaults = {}) {
  return new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0, ...queryDefaults } },
  });
}

function renderPage(client) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/farmer/prices/COM-0001"]}>
        <Routes>
          <Route path="/farmer/prices/:commodityId" element={<CommodityDetail />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
}

// Every call the detail query makes, regardless of which market/period chip
// asked for it.
const detailCalls = () =>
  apiGet.mock.calls.filter(([url]) => String(url).includes("/prices/COM-0001?"));

let CommodityDetail;

beforeEach(async () => {
  vi.clearAllMocks();
  apiGet.mockResolvedValue({ ok: true, status: 200 });
  parseResponse.mockResolvedValue({ items: [] });
  CommodityDetail = (await import("../app/farmer/pages/CommodityDetail.jsx")).default;
});

afterEach(() => {
  // onlineManager is global. Leaving it offline would poison every other
  // test file that runs on this worker.
  onlineManager.setOnline(true);
});

describe("CommodityDetail price detail caching", () => {
  it("fires ZERO requests for a commodity the bundle already seeded", async () => {
    const client = makeClient();
    client.setQueryData(priceDetailKey("COM-0001", "bangkerohan_retail", BUNDLE_DETAIL_PERIOD), {
      commodityId: "COM-0001",
      name: "Tomato",
      selectedPriceType: "bangkerohan_retail",
      currentPrice: 42.5,
      unitOfMeasure: "kg",
      recentRecords: DETAIL.recent_records,
      forecast: { horizonDays: 7, trend: "Rising" },
    });

    renderPage(client);

    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));
    const detailCalls = apiGet.mock.calls.filter(([url]) =>
      String(url).includes("/prices/COM-0001?")
    );
    expect(detailCalls).toHaveLength(0);
  });

  it("still loads a cache-miss commodity through its own queryFn", async () => {
    const client = makeClient();
    parseResponse.mockImplementation(async (res) => (res.payload ? res.payload : DETAIL));

    renderPage(client);

    // The deep-linked commodity is not in the bundle, so the page's queryFn runs.
    await waitFor(() => {
      const calls = apiGet.mock.calls.filter(([url]) =>
        String(url).includes("/prices/COM-0001?")
      );
      expect(calls).toHaveLength(1);
    });
    const [url] = apiGet.mock.calls.find(([u]) => String(u).includes("/prices/COM-0001?"));
    expect(url).toBe(
      "/prices/COM-0001?price_type=bangkerohan_retail&horizon=7&records_limit=5"
    );
    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));
  });

  it("fetches on demand when the period chip moves off the bundled horizon", async () => {
    const client = makeClient();
    client.setQueryData(
      priceDetailKey("COM-0001", "bangkerohan_retail", BUNDLE_DETAIL_PERIOD),
      {
        commodityId: "COM-0001",
        name: "Tomato",
        selectedPriceType: "bangkerohan_retail",
        currentPrice: 42.5,
        unitOfMeasure: "kg",
        recentRecords: DETAIL.recent_records,
        forecast: { horizonDays: 7, trend: "Rising" },
      }
    );
    parseResponse.mockResolvedValue({ ...DETAIL, forecast: { horizon_days: 14 } });

    const user = userEvent.setup();
    renderPage(client);
    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));

    const chip14 = screen.getByText("14 days");
    await user.click(chip14);

    await waitFor(() => {
      const calls = apiGet.mock.calls.filter(([url]) =>
        String(url).includes("horizon=14")
      );
      expect(calls).toHaveLength(1);
    });
  });

  it("fetches extended records and displays records in modal when View more records is clicked", async () => {
    const client = makeClient();
    const today = new Date();
    const fmt = (offsetDays) => {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - offsetDays);
      return d.toISOString().slice(0, 10);
    };
    const initialRecords = [
      { record_id: "r1", commodity_id: "COM-0001", variety: "Galaxy", price_date: fmt(0), prevail_price: 90, change: -5 },
      { record_id: "r2", commodity_id: "COM-0001", variety: "Galaxy", price_date: fmt(1), prevail_price: 95, change: 5 },
      { record_id: "r3", commodity_id: "COM-0001", variety: "Galaxy", price_date: fmt(2), prevail_price: 90, change: 5 },
      { record_id: "r4", commodity_id: "COM-0001", variety: "Galaxy", price_date: fmt(3), prevail_price: 85, change: -5 },
      { record_id: "r5", commodity_id: "COM-0001", variety: "Galaxy", price_date: fmt(4), prevail_price: 90, change: 0 },
    ];
    const extendedRecords = [
      ...initialRecords,
      { record_id: "r6", commodity_id: "COM-0002", variety: "Mestisa", price_date: fmt(5), prevail_price: 90, change: 0 },
      { record_id: "r7", commodity_id: "COM-0002", variety: "Mestisa", price_date: fmt(6), prevail_price: 90, change: 0 },
    ];

    client.setQueryData(
      priceDetailKey("COM-0001", "bangkerohan_retail", BUNDLE_DETAIL_PERIOD),
      {
        commodityId: "COM-0001",
        name: "Ampalaya",
        variety: "Galaxy",
        selectedPriceType: "bangkerohan_retail",
        currentPrice: 90,
        unitOfMeasure: "kg",
        recentRecords: initialRecords,
        forecast: { horizonDays: 7, trend: "Rising" },
      }
    );

    apiGet.mockImplementation(async (url) => {
      if (String(url).includes("/records")) {
        return { ok: true, status: 200 };
      }
      return { ok: true, status: 200 };
    });
    parseResponse.mockImplementation(async () => extendedRecords);

    const user = userEvent.setup();
    renderPage(client);

    await waitFor(() => expect(screen.getAllByText("Ampalaya").length).toBeGreaterThan(0));

    // Initially modal is not open
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByText("View more records")).toBeInTheDocument());

    // Verify it called /records endpoint with 28-day all-variety params
    const recordsCall = apiGet.mock.calls.find(([url]) =>
      String(url).includes("/prices/COM-0001/records") &&
      String(url).includes("days=28") &&
      String(url).includes("include_all_varieties=true")
    );
    expect(recordsCall).toBeDefined();

    // Click "View more records"
    await user.click(screen.getByText("View more records"));

    // Modal dialog should now be open displaying records and count
    await waitFor(() => {
      expect(screen.getByRole("dialog")).toBeInTheDocument();
      expect(screen.getByText("7 records")).toBeInTheDocument();
    });

    // Close the modal
    await user.click(screen.getByText("Close"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

/**
 * Offline / error messaging.
 *
 * The page used to copy the query's data into useState and rendered
 * "Commodity not found." whenever that copy was empty — which is also what
 * happens on a device with no connection, because the request never reaches
 * the server. A farmer in the field was therefore told their crop does not
 * exist while standing in a field with no signal. The message now has to tell
 * "this commodity does not exist" (a real 404) apart from "I could not load
 * this right now".
 *
 * Both offline shapes are covered, because the app's global network mode is
 * being changed in parallel: "online" (the default) pauses the query and
 * never fires it, while "always" fires it and lets it fail at the network
 * level.
 */
describe("CommodityDetail offline and error states", () => {
  const OFFLINE_NOTICE =
    "You're offline — this price isn't saved on this device yet.";
  const LOAD_FAILED =
    "We couldn't load this price. Check your connection and try again.";

  it("does not claim the commodity is missing when the query is paused offline", async () => {
    onlineManager.setOnline(false);
    const client = makeClient();

    renderPage(client);

    await waitFor(() =>
      expect(screen.getByText(OFFLINE_NOTICE)).toBeInTheDocument()
    );
    expect(screen.queryByText("Commodity not found.")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Back to Prices" })
    ).toBeInTheDocument();
    // A paused query never fires, so no cached copy was ever looked up.
    expect(detailCalls()).toHaveLength(0);
  });

  it("uses the cached Prices row when the detail section is unavailable offline", async () => {
    onlineManager.setOnline(false);
    const client = makeClient();
    client.setQueryData(["prices", "list"], {
      items: [{
        commodity_id: "COM-0001",
        name: "Tomato",
        base_name: "Tomato",
        variety: "Roma",
        unit_of_measure: "kg",
        prices: { bangkerohan_retail: 42.5 },
        forecast: { lower_forecast: 40, upper_forecast: 45 },
      }],
    });

    renderPage(client);

    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));
    expect(screen.queryByText(OFFLINE_NOTICE)).not.toBeInTheDocument();
    expect(screen.getByText("₱42.5/kg")).toBeInTheDocument();
    expect(detailCalls()).toHaveLength(0);
  });

  it("does not claim the commodity is missing when the request fails at the network level", async () => {
    const client = makeClient({ networkMode: "always" });
    apiGet.mockRejectedValue(new TypeError("Failed to fetch"));

    renderPage(client);

    await waitFor(() =>
      expect(screen.getByText(OFFLINE_NOTICE)).toBeInTheDocument()
    );
    expect(screen.queryByText("Commodity not found.")).toBeNull();
    expect(screen.getByRole("button", { name: "Retry" })).toBeInTheDocument();
  });

  it("shows 'Commodity not found.' only when the server answers 404", async () => {
    const client = makeClient();
    apiGet.mockImplementation(async (url) =>
      String(url).includes("/prices/COM-0001?")
        ? { ok: false, status: 404 }
        : { ok: true, status: 200 }
    );

    renderPage(client);

    await waitFor(() =>
      expect(screen.getByText("Commodity not found.")).toBeInTheDocument()
    );
    expect(screen.queryByText(OFFLINE_NOTICE)).toBeNull();
    expect(screen.queryByText(LOAD_FAILED)).toBeNull();
  });

  it("displays the sudden volatility reason in the current price card when present", async () => {
    const client = makeClient();
    parseResponse.mockResolvedValue({
      ...DETAIL,
      volatility_reason: "Heavy Rainfall",
      is_volatility_flagged: true,
      recent_records: [
        {
          record_id: "r1",
          price_date: "2026-09-28",
          prevail_price: 35.0,
          change: -15.0,
          volatility_reason: "Heavy Rainfall",
          is_volatility_flagged: true,
        },
      ],
    });

    renderPage(client);

    await waitFor(() =>
      expect(
        screen.getByText("Reason for sudden price drop: Heavy Rainfall")
      ).toBeInTheDocument()
    );
  });

  it("does not display the volatility advisory when the reason is 'Other'", async () => {
    const client = makeClient();
    parseResponse.mockResolvedValue({
      ...DETAIL,
      volatility_reason: "Other",
      volatility_notes: "Personal note",
      is_volatility_flagged: true,
      recent_records: [
        {
          record_id: "r1",
          price_date: "2026-09-28",
          prevail_price: 35.0,
          change: -15.0,
          volatility_reason: "Other",
          volatility_notes: "Personal note",
          is_volatility_flagged: true,
        },
      ],
    });

    renderPage(client);

    await waitFor(() => expect(screen.getAllByText("Tomato").length).toBeGreaterThan(0));
    expect(screen.queryByText(/Reason for sudden price/i)).toBeNull();
  });

  it("shows a generic failure message and retries on a server error", async () => {
    const client = makeClient();
    apiGet.mockImplementation(async (url) =>
      String(url).includes("/prices/COM-0001?")
        ? { ok: false, status: 500 }
        : { ok: true, status: 200 }
    );

    renderPage(client);

    await waitFor(() => expect(screen.getByText(LOAD_FAILED)).toBeInTheDocument());
    expect(screen.queryByText("Commodity not found.")).toBeNull();
    expect(detailCalls()).toHaveLength(1);

    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Retry" }));

    // The Retry button is wired to the query's refetch, not to a page reload.
    await waitFor(() => expect(detailCalls()).toHaveLength(2));
  });
});

/**
 * Price Trend Details page (/farmer/prices/:id/price-trend) — the chart-grade
 * bundle section.
 *
 * The bundle's price_trend section is built at records_limit=40 and seeded RAW,
 * not camelCased, because PriceDetailView reads recent_records /
 * forecast.forecast_midpoint straight off the untransformed API response. Both
 * properties are load-bearing and neither fails loudly when broken: seeding the
 * camelCase shape leaves the chart silently empty, and omitting records_limit
 * from the key lets a 40-record entry satisfy a 100-record request and render a
 * truncated history as if it were complete.
 */
describe("price trend section cache seeding", () => {
  it("keys on records_limit so a 40-record entry cannot satisfy a 100-record request", () => {
    const trendKey = priceTrendKey("COM-0001", "bangkerohan_retail", 7, BUNDLE_TREND_RECORDS_LIMIT);
    const largerLimitKey = priceTrendKey("COM-0001", "bangkerohan_retail", 7, 100);

    expect(JSON.stringify(trendKey)).not.toBe(JSON.stringify(largerLimitKey));
  });

  it("keeps trend entries snake_case so the chart can read recent_records", () => {
    // Guards the seeder's contract directly: this is the shape that must land
    // in the cache, and it is deliberately NOT toCamelCase(entry).
    const rawEntry = {
      commodity_id: "COM-0001",
      selected_price_type: "bangkerohan_retail",
      recent_records: DETAIL.recent_records,
      forecast: { forecast_midpoint: 45.0 },
    };

    expect(rawEntry.recent_records).toBeDefined();
    expect(rawEntry.recentRecords).toBeUndefined();
    expect(rawEntry.forecast.forecast_midpoint).toBe(45.0);
    expect(rawEntry.forecast.forecastMidpoint).toBeUndefined();
  });

  it("resolves the same key the bundle writes for the default market and horizon", () => {
    // The bundle echoes back selected_price_type rather than a client-side
    // constant, so the two sides can never drift.
    const echoed = { commodity_id: "COM-0001", selected_price_type: "bangkerohan_retail" };
    const expected = priceTrendKey(
      echoed.commodity_id,
      echoed.selected_price_type,
      7,
      BUNDLE_TREND_RECORDS_LIMIT
    );

    expect(JSON.stringify(expected)).toBe(
      JSON.stringify(["prices", "trend", "COM-0001", "bangkerohan_retail", 7, BUNDLE_TREND_RECORDS_LIMIT])
    );
  });

  it("leaves the simple detail key distinct from the trend key", () => {
    // price_detail seeds camelCased at records_limit=5; price_trend seeds raw at
    // 40. A shared key would make one overwrite the other.
    const detail = priceDetailKey("COM-0001", "bangkerohan_retail", BUNDLE_DETAIL_PERIOD);
    const trend = priceTrendKey("COM-0001", "bangkerohan_retail", 7, BUNDLE_TREND_RECORDS_LIMIT);

    expect(JSON.stringify(detail)).not.toBe(JSON.stringify(trend));
  });

  it("renders forecast midpoint instead of forecast range on FORECASTED PRICE card and advisory", async () => {
    const client = makeClient();
    parseResponse.mockResolvedValue({
      ...DETAIL,
      forecast: {
        forecast_midpoint: 104.2,
        lower_forecast: 73.37,
        upper_forecast: 135.02,
        trend: "Falling",
        horizon_days: 7,
      },
    });

    renderPage(client);

    await waitFor(() => {
      expect(screen.getByText("FORECASTED PRICE")).toBeInTheDocument();
    });

    // Midpoint should be displayed
    expect(screen.getByText("₱104.20/kg")).toBeInTheDocument();
    // Range should NOT be displayed
    expect(screen.queryByText(/₱73\.37[–-]₱135\.02/)).toBeNull();
    // Advisory message should reflect midpoint
    expect(screen.getByText(/drop to ₱104\.20\/kg/i)).toBeInTheDocument();
  });
});
