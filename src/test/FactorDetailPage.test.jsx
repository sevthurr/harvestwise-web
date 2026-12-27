import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, fireEvent, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";

const {
  getArrivalPressureMock,
  getSeasonalProductionMock,
  listWeatherRulesMock,
  getWeatherForecastMock,
  apiGetMock,
  parseResponseMock,
} = vi.hoisted(() => ({
  getArrivalPressureMock: vi.fn(),
  getSeasonalProductionMock: vi.fn(),
  listWeatherRulesMock: vi.fn(),
  getWeatherForecastMock: vi.fn(),
  apiGetMock: vi.fn(),
  parseResponseMock: vi.fn(),
}));

vi.mock("../services/api/analyticsApi.js", () => ({
  getArrivalPressure: getArrivalPressureMock,
  getHistoricalSeasonalProduction: getSeasonalProductionMock,
  listWeatherRules: listWeatherRulesMock,
  getWeatherForecast: getWeatherForecastMock,
}));

vi.mock("../app/global/contexts/LanguageContext.jsx", () => ({
  useLanguage: () => ({
    langCode: "en",
    t: (key, params = {}, fallback = key) =>
      fallback.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`)),
  }),
}));

// fetchPricesList (["prices","list"]) goes through this module.
vi.mock("../app/global/api.js", () => ({
  apiGet: apiGetMock,
  parseResponse: parseResponseMock,
}));

// Capture what the tabs receive instead of rendering the whole chart tree.
vi.mock("../app/farmer/components/shared/FactorDetailTabs.jsx", () => ({
  FactorDetailTabs: ({ arrival, production, weather }) => (
    <div>
      <span data-testid="arrival-classification">{arrival?.arrivalPressure ?? "none"}</span>
      <span data-testid="production-level">{production?.productionLevel ?? "none"}</span>
      <span data-testid="weather-classification">{weather?.risk ?? "none"}</span>
      <span data-testid="weather-forecast-count">{weather?.forecast_14d?.length ?? 0}</span>
      <span data-testid="weather-actions-count">{weather?.actions?.length ?? 0}</span>
      <span data-testid="weather-why">{weather?.why ?? ""}</span>
    </div>
  ),
}));

import FactorDetailPage from "../app/farmer/pages/FactorDetailPage.jsx";

// Snapshot of GET /prices?is_top10=true: per-variety commodity rows.
const PRICE_ITEMS = {
  items: [
    { commodity_id: "COM-0024", name: "Lettuce", variety: "Curly", prices: { bangkerohan_retail: 80 } },
    { commodity_id: "COM-0025", name: "Lettuce", variety: "Ball", prices: { bangkerohan_retail: 75 } },
  ],
};

const PROFILE = {
  first_name: "Juan",
  latitude: 7.0731,
  longitude: 125.6128,
};

const WEATHER_ADVISORY = {
  fetched_at: "2026-01-01T00:00:00Z",
  daily_forecasts: Array.from({ length: 14 }, (_, i) => ({
    date: `2026-01-${String(i + 1).padStart(2, "0")}`,
    day_label: `Day ${i + 1}`,
    temperature_min: 23,
    temperature_max: 31,
    rainfall_mm: 4,
    rain_probability_pct: 40,
    humidity_pct: 75,
    wind_speed_max_kmh: 12,
    weather_condition: "Partly cloudy",
  })),
  advisories: [
    {
      commodity_id: "COM-0025",
      commodity_name: "Lettuce",
      suitability: "Caution",
      headline: "Watch for excess moisture",
      recommended_actions: ["Improve bed drainage", "Monitor for leaf diseases"],
      explanation: "Heavy rain is expected; improve drainage and watch for leaf diseases.",
    },
  ],
};

function renderPage(state) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[{ pathname: "/farmer/assess/factors", state }]}>
        <Routes>
          <Route path="/farmer/assess/factors" element={<FactorDetailPage />} />
          <Route path="/farmer/market" element={<div data-testid="market-page">Market Page</div>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  apiGetMock.mockImplementation((url) =>
    Promise.resolve({ ok: true, url, payload: url.startsWith("/weather/advisory") ? WEATHER_ADVISORY : PROFILE })
  );
  parseResponseMock.mockImplementation((response) => {
    if (response?.url?.startsWith("/weather/advisory")) return Promise.resolve(WEATHER_ADVISORY);
    if (response?.url === "/farmer/profile") return Promise.resolve(PROFILE);
    return Promise.resolve(PRICE_ITEMS);
  });
  getArrivalPressureMock.mockResolvedValue({
    status: "processed",
    classification: "High",
    current_arrival_kg: 500,
    average_arrival_kg: 250,
    records: [],
  });
  getSeasonalProductionMock.mockResolvedValue({
    status: "processed",
    classification: "High",
    quarterly_profiles: [
      { quarter: "Q4", classification: "High", average_production_mt: 125, years_available: 4 },
    ],
    records: [],
  });
  listWeatherRulesMock.mockResolvedValue({ items: [] });
  getWeatherForecastMock.mockResolvedValue({ forecast: [] });
});

describe("FactorDetailPage — arrival and production data", () => {
  it("queries and displays arrival and production data on the first view", async () => {
    renderPage({
      title: "Lettuce — Detailed Factors",
      commodityId: "COM-0025",
      commodityName: "Lettuce",
      selectedQuarter: "Q4",
      backPath: "/farmer/assess",
      backLabel: "Assessment Result",
    });

    await waitFor(() =>
      expect(screen.getByTestId("arrival-classification")).toHaveTextContent("High")
    );
    expect(screen.getByTestId("production-level")).toHaveTextContent("High");
    expect(getArrivalPressureMock).toHaveBeenCalledWith("COM-0025");
    expect(getSeasonalProductionMock).toHaveBeenCalledWith("COM-0025", "Q4");
  });

  it("resolves a catalog icon key to a real commodity id instead of 404ing", async () => {
    // What the assessment wizard used to hand over: the icon key, not the id.
    renderPage({
      title: "Lettuce — Detailed Factors",
      commodityId: "lettuce",
      commodityName: "Lettuce",
      selectedQuarter: "Q4",
      backPath: "/farmer/assess",
      backLabel: "Assessment Result",
    });

    await waitFor(() =>
      expect(screen.getByTestId("arrival-classification")).toHaveTextContent("High")
    );
    expect(screen.getByTestId("production-level")).toHaveTextContent("High");
    expect(getArrivalPressureMock).toHaveBeenCalledWith("COM-0024");
    expect(getSeasonalProductionMock).toHaveBeenCalledWith("COM-0024", "Q4");
    expect(getArrivalPressureMock).not.toHaveBeenCalledWith("lettuce");
  });

  it("uses recommendation module classifications for the detailed-factors result", async () => {
    renderPage({
      title: "Lettuce — Detailed Factors",
      commodityId: "COM-0025",
      commodityName: "Lettuce",
      selectedQuarter: "Q4",
      moduleResults: {
        arrival_pressure: "Lower Middle",
        historical_seasonal_production_level: "Upper Middle",
        weather_risk: "Severe",
      },
      advisoryCode: "avoid_for_now",
      backPath: "/farmer/assess",
      backLabel: "Assessment Result",
    });

    await waitFor(() =>
      expect(screen.getByTestId("arrival-classification")).toHaveTextContent("Lower Middle")
    );
    expect(screen.getByTestId("production-level")).toHaveTextContent("Upper Middle");
    expect(screen.getByTestId("weather-classification")).toHaveTextContent("Severe");
  });

  it("automatically queries historical seasonal production for the harvest window quarter when expectedHarvestDate is given", async () => {
    renderPage({
      title: "Lettuce — Detailed Factors",
      commodityId: "COM-0025",
      commodityName: "Lettuce",
      plantingDate: "2025-11-12",
      expectedHarvestDate: "2026-01-06",
      backPath: "/farmer/assess",
      backLabel: "Assessment Result",
    });

    await waitFor(() =>
      expect(getSeasonalProductionMock).toHaveBeenCalledWith("COM-0025", "Q1")
    );
  });

  it("renders the commodity icon before page title and supports clicking previous breadcrumb for back navigation", async () => {
    renderPage({
      title: "Tomato — Detailed Factors",
      commodityId: "COM-0004",
      commodityName: "Tomato",
      backPath: "/farmer/market",
      backLabel: "Market",
      breadcrumbs: [
        { label: "Market", path: "/farmer/market" },
        { label: "Tomato" },
        { label: "Detailed Factors" },
      ],
    });

    // Check heading exists
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading).toHaveTextContent("Tomato — Detailed Factors");

    // Check SVG illustration exists right before heading in the same container
    const iconContainer = heading.closest("div")?.parentElement;
    const svg = iconContainer?.querySelector("svg");
    expect(svg).toBeInTheDocument();

    // Check breadcrumb items
    const breadcrumbNav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(breadcrumbNav).toBeInTheDocument();

    // "Market" and "Tomato" are buttons (clickable)
    const marketBtn = within(breadcrumbNav).getByRole("button", { name: "Market" });
    const tomatoBtn = within(breadcrumbNav).getByRole("button", { name: "Tomato" });
    expect(marketBtn).toBeInTheDocument();
    expect(tomatoBtn).toBeInTheDocument();

    // Clicking previous breadcrumb "Tomato" triggers back navigation to /farmer/market
    fireEvent.click(tomatoBtn);
    expect(await screen.findByTestId("market-page")).toBeInTheDocument();
  });
});

describe("FactorDetailPage — weather advisory fallback", () => {
  it("uses /weather/advisory forecasts and crop-specific advisory when persisted weather forecast rows are unavailable", async () => {
    getWeatherForecastMock.mockResolvedValue({ status: "unavailable" });
    renderPage({
      title: "Lettuce — Detailed Factors",
      commodityId: "COM-0025",
      commodityName: "Lettuce",
      selectedQuarter: "Q4",
      backPath: "/farmer/market",
      backLabel: "Market",
    });

    await waitFor(() =>
      expect(screen.getByTestId("weather-forecast-count")).toHaveTextContent("14")
    );
    expect(screen.getByTestId("weather-classification")).toHaveTextContent("Caution");
    expect(screen.getByTestId("weather-actions-count")).toHaveTextContent("2");
    expect(screen.getByTestId("weather-why")).toHaveTextContent(/Heavy rain is expected/);
    expect(apiGetMock).toHaveBeenCalledWith("/weather/advisory?latitude=7.0731&longitude=125.6128");
    expect(getWeatherForecastMock).not.toHaveBeenCalled();
  });
});
