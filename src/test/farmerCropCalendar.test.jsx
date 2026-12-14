import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import RecommendationPage from "../app/farmer/pages/Recommendation";
import { LanguageProvider } from "../app/global/contexts/LanguageContext";
import { apiGet, apiPost } from "../app/global/api";
import { plantingOpportunitiesKey } from "../app/global/hooks/useFarmerPrefetch";

vi.mock("../app/global/contexts/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "USR-001", role: "farmer" },
    isAuthenticated: true,
  }),
  AuthProvider: ({ children }) => children,
}));

// Mock the API calls
vi.mock("../app/global/api", () => {
  const plantingOpportunitiesResponse = () => {
    const dateParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date()).reduce((parts, part) => {
      if (part.type !== "literal") parts[part.type] = part.value;
      return parts;
    }, {});
    const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
    const year = Number(dateParts.year);
    const month = Number(dateParts.month);
    const day = Number(dateParts.day);
    const windowEnd = new Date(Date.UTC(year, month - 1, day + 14))
      .toISOString()
      .slice(0, 10);
    const makeFactors = (price, arrival, production, weather) => ({
      price_outlook: { status: "available", classification: price, score: 0, adjusted_weight: 41.18 },
      arrival_pressure: { status: "available", classification: arrival, score: 1, adjusted_weight: 23.53 },
      historical_seasonal_production_level: { status: "available", classification: production, score: 1, adjusted_weight: 17.65 },
      weather_risk: { status: "available", classification: weather, score: 0, adjusted_weight: 17.65 },
    });
    const items = [
      {
        id: "opp-kamatis",
        commodity_id: "COM-0004",
        commodity_name: "Kamatis",
        commodity_variety: "Diamante Big",
        candidate_date: today,
        advisory_category: "Recommended",
        status: "evaluated",
        total_weighted_score: 0.65,
        factor_evidence: makeFactors("Favorable", "Low", "Lower Middle", "Suitable"),
        explanation: "Planning-stage four-factor assessment.",
        is_top10: true,
      },
      {
        id: "opp-ampalaya",
        commodity_id: "COM-0001",
        commodity_name: "Ampalaya",
        commodity_variety: "Galaxy",
        candidate_date: today,
        advisory_category: "Proceed with Caution",
        status: "evaluated",
        total_weighted_score: 1.25,
        factor_evidence: makeFactors("Neutral", "Upper Middle", "Lower Middle", "Caution"),
        explanation: "Planning-stage assessment with moderate risks.",
        is_top10: true,
      },
      {
        id: "opp-atsal",
        commodity_id: "COM-0006",
        commodity_name: "Atsal",
        commodity_variety: "Sweet",
        candidate_date: today,
        advisory_category: "Avoid for Now",
        status: "evaluated",
        total_weighted_score: 2.2,
        factor_evidence: makeFactors("Unfavorable", "High", "Upper Middle", "Severe"),
        explanation: "Planning-stage assessment indicates unfavorable conditions.",
        is_top10: false,
      },
    ];
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({
        evaluation_date: today,
        window_start: today,
        window_end: windowEnd,
        status: "evaluated",
        items,
        total: items.length,
      }),
    });
  };

  return {
  apiPost: vi.fn(() => Promise.resolve({
    ok: true,
    json: () => Promise.resolve({}),
  })),
  apiGet: vi.fn((url) => {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    if (url.includes("/market/planting-opportunities")) {
      return plantingOpportunitiesResponse();
    }
    if (url.includes("/market/calendar")) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            items: [
              {
                calendar_date: "2026-09-15",
                holiday_name: "Payday",
                is_payday: true,
              },
              {
                calendar_date: `${ym}-15`,
                holiday_name: "Payday",
                is_payday: true,
              },
              {
                calendar_date: "2026-09-30",
                holiday_name: "Payday",
                is_payday: true,
              },
            ],
          }),
      });
    }
    if (url.includes("/market/monthly-recommendations")) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            items: [
              {
                commodity_id: "COM-0004",
                commodity_name: "Kamatis",
                advisory_category: "Recommended",
                explanation: "Price may rise soon",
                bestVariety: "Diamante Big",
                price_outlook: "Favorable",
                arrival_pressure: "Moderate",
                historical_seasonal_production_level: "Moderate",
                weather_risk_level: "Suitable",
              },
              {
                commodity_id: "COM-0001",
                commodity_name: "Ampalaya",
                advisory_category: "Recommended",
                explanation: "Good estimated profit",
                bestVariety: "Galaxy",
                price_outlook: "Favorable",
                arrival_pressure: "Moderate",
                historical_seasonal_production_level: "Moderate",
                weather_risk_level: "Suitable",
              },
              {
                commodity_id: "COM-0006",
                commodity_name: "Atsal",
                advisory_category: "Caution",
                explanation: "High price volatility",
              },
            ],
          }),
      });
    }
    if (url.includes("/weather/advisory")) {
      return Promise.resolve({
        ok: true,
        json: () =>
          Promise.resolve({
            daily_forecasts: [
              {
                date: "2026-09-28",
                rainfall_mm: 18.0,
                suitability: "Storm",
                temperature_max: 30,
                temperature_min: 24,
              },
              {
                date: `${ym}-28`,
                rainfall_mm: 18.0,
                suitability: "Storm",
                temperature_max: 30,
                temperature_min: 24,
              },
              {
                date: `${ym}-29`,
                rainfall_mm: 0,
                suitability: "Hot",
                temperature_max: 34,
                temperature_min: 25,
              },
              {
                date: `${ym}-30`,
                rainfall_mm: 0,
                suitability: "Fair",
                temperature_max: 30,
                temperature_min: 24,
              },
            ],
          }),
      });
    }
    return Promise.resolve({
      ok: true,
      json: () => Promise.resolve({ items: [] }),
    });
  }),
  parseResponse: vi.fn(async (res) => res.json()),
  };
});

// Mock CropsContext
vi.mock("../app/farmer/components/crops/CropsContext", () => ({
  useCrops: () => ({
    crops: [],
    loading: false,
  }),
}));

describe("Farmer Crop Calendar Page", () => {
  let queryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
        },
      },
    });
    vi.clearAllMocks();
  });

  const renderComponent = () =>
    render(
      <QueryClientProvider client={queryClient}>
        <LanguageProvider>
          <MemoryRouter>
            <RecommendationPage />
          </MemoryRouter>
        </LanguageProvider>
      </QueryClientProvider>
    );

  it("renders page title and subtitle without redundant update timestamp", async () => {
    renderComponent();

    expect(await screen.findByText(/Crop Calendar|Kalendaryo sa Tanom/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Track crop schedules and harvest timing|Subaya ang iskedyul/i)
    ).toBeInTheDocument();
    // Verify redundant update timestamp badge was removed
    expect(
      screen.queryByText(/Updated today at 7:30 AM|Gi-update karon sa 7:30 AM/i)
    ).not.toBeInTheDocument();
  });

  it("reads the saved planting opportunities with GET and never triggers evaluation", async () => {
    renderComponent();

    await waitFor(() => {
      expect(queryClient.getQueryState(plantingOpportunitiesKey())?.status).toBe("success");
    });

    expect(apiGet).toHaveBeenCalledWith("/market/planting-opportunities");
    expect(
      apiPost.mock.calls.filter(([url]) => String(url).includes("planting-opportunities")),
    ).toHaveLength(0);
  });

  it("renders the calendar legend matching weather cards, events, and crop milestones", async () => {
    renderComponent();

    expect(await screen.findByText(/Light rain|Gamay nga ulan/i)).toBeInTheDocument();
    expect(screen.getByText(/Heavy rain|Kusog nga ulan/i)).toBeInTheDocument();
    expect(screen.getByText(/Hot days|Init nga mga adlaw/i)).toBeInTheDocument();
    expect(screen.getByText(/Events|Mga Events/i)).toBeInTheDocument();
    expect(screen.getAllByText(/^Crop schedule$|^Iskedyul sa tanom$/i).length).toBeGreaterThanOrEqual(1);
    const advisoryIndicators = screen.getByRole("group", { name: "Planting advisory indicators" });
    expect(advisoryIndicators.previousElementSibling.textContent).toMatch(/Crop schedule|Iskedyul sa tanom/i);
  });

  it("renders fair weather without requiring a crop plan", async () => {
    renderComponent();

    const fairWeatherDay = await screen.findByRole("button", { name: /30/i });
    fireEvent.click(fairWeatherDay);
    expect(await screen.findByText(/Weather Note|Pahinumdom sa Panahon/i)).toBeInTheDocument();
  });

  it("displays all three advisory classifications and includes non-top-10 commodity varieties", async () => {
    renderComponent();

    expect(await screen.findAllByText("Kamatis")).not.toHaveLength(0);
    expect(screen.getAllByText("Ampalaya")).not.toHaveLength(0);
    expect(screen.getAllByText("Atsal")).not.toHaveLength(0);
    expect(screen.getAllByText("Recommended", { selector: "span" })).not.toHaveLength(0);
    expect(screen.getAllByText("Proceed with Caution", { selector: "span" })).not.toHaveLength(0);
    expect(screen.getAllByText("Avoid for Now", { selector: "span" })).not.toHaveLength(0);
  });

  it("renders only the four planning factors without a weighted score summary", async () => {
    renderComponent();

    expect(await screen.findAllByText("Kamatis")).not.toHaveLength(0);
    expect(screen.queryByText(/Weighted assessment score:/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/Price|Presyo/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Supply|Suplay/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Historical Production|Produksyon/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/Weather Risk|Panahon/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/^Profitability$/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Profitability:/i)).not.toBeInTheDocument();
  });

  it("shows factor classifications without per-factor scores or weights", async () => {
    renderComponent();
    await screen.findAllByText("Kamatis");

    expect(screen.queryByText(/₱85\/kg|₱90\/kg/)).not.toBeInTheDocument();
    expect(screen.getAllByText("Favorable").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Suitable").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText(/(?:0|1|2)\/[23]/)).not.toBeInTheDocument();
    expect(screen.queryByText(/\d+\.\d{2}%/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Planning-stage assessment:/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Planning-stage assessment (with moderate risks|indicates unfavorable conditions)/i)).not.toBeInTheDocument();
  });

  it("keeps the original advisory card layout inside an internally scrollable list", async () => {
    renderComponent();

    const advisoryList = await screen.findByRole("region", { name: /Planting Advisories for|Mga Tambag sa Pagtanom para sa/i });
    expect(advisoryList).toHaveClass(
      "h-[354px]",
      "overflow-y-auto",
      "overscroll-y-contain",
      "scroll-smooth",
      "snap-y",
      "snap-mandatory",
      "pb-4",
    );
    expect(advisoryList.querySelector("article.bg-white.rounded-2xl.border.p-4")).not.toBeNull();
    expect(advisoryList.querySelectorAll(":scope > .snap-start")).toHaveLength(3);
    expect(screen.queryByText(/Assessment date:/i)).not.toBeInTheDocument();
    expect(Array.from(advisoryList.querySelectorAll("article h3")).map((heading) => heading.textContent))
      .toEqual(["Kamatis · Diamante Big", "Ampalaya · Galaxy", "Atsal · Sweet"]);
    const assessmentButtons = screen.getAllByRole("button", {
      name: /View detailed factors|Tan-awa ang detalyadong mga hinungdan|Tingnan ang detalyadong mga salik/i,
    });
    expect(assessmentButtons.some((button) => button.getAttribute("aria-expanded") === "true")).toBe(true);

    const filterGrid = screen.getByLabelText(/Advisory classification|Klase sa tambag/i).closest("div.grid");
    expect(filterGrid).toHaveClass("grid-cols-1", "sm:grid-cols-2", "lg:grid-cols-3", "gap-3");
    expect(filterGrid.querySelectorAll("select")).toHaveLength(3);
    expect(Array.from(filterGrid.querySelectorAll("select")).every((select) => select.classList.contains("min-w-0"))).toBe(true);
  });

  it("uses the right-arrow detailed-factors control without changing expansion behavior", async () => {
    renderComponent();
    await screen.findAllByText("Kamatis");

    const buttons = await screen.findAllByRole("button", {
      name: /View detailed factors|Tan-awa ang detalyadong mga hinungdan|Tingnan ang detalyadong mga salik/i,
    });
    const toggle = buttons.find((button) => button.hasAttribute("aria-expanded"));
    expect(toggle).toBeDefined();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(toggle.querySelector("svg")?.classList.contains("lucide-arrow-right")).toBe(true);
    expect(toggle.querySelector(".lucide-chevron-down, .lucide-chevron-up")).toBeNull();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("shows advisories only for the selected calendar date", async () => {
    const original = apiGet.getMockImplementation();
    const dateParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date()).reduce((parts, part) => {
      if (part.type !== "literal") parts[part.type] = part.value;
      return parts;
    }, {});
    const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
    const otherDay = Number(dateParts.day) < 15 ? 15 : 10;
    const otherDate = `${dateParts.year}-${dateParts.month}-${String(otherDay).padStart(2, "0")}`;
    const emptyDay = [2, 3, 4, 5, 6, 8, 9, 11, 12, 13, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27]
      .find((day) => day !== Number(dateParts.day) && day !== otherDay);
    const items = [
      {
        id: "opp-today",
        commodity_id: "COM-TODAY",
        commodity_name: "Today crop",
        commodity_variety: "Sample",
        candidate_date: today,
        advisory_category: "Recommended",
        status: "evaluated",
      },
      {
        id: "opp-other-day",
        commodity_id: "COM-OTHER",
        commodity_name: "Other-day crop",
        commodity_variety: "Sample",
        candidate_date: otherDate,
        advisory_category: "Recommended",
        status: "evaluated",
      },
    ];
    apiGet.mockImplementation((url) => {
      if (!url.includes("/market/planting-opportunities")) return original(url);
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          evaluation_date: today,
          window_start: today,
          window_end: otherDate,
          status: "evaluated",
          items,
          total: items.length,
        }),
      });
    });

    try {
      renderComponent();

      expect(await screen.findByRole("heading", { name: "Today crop · Sample" })).toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Other-day crop · Sample" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("region", { name: /Planting Advisories for|Mga Tambag sa Pagtanom para sa/i })).toHaveLength(1);
      expect(screen.getByRole("heading", { name: /^(Planting Advisories for|Mga Tambag sa Pagtanom para sa)/i })).toBeInTheDocument();

      fireEvent.click(await screen.findByRole("button", {
        name: new RegExp(`${otherDay}, planting advisories`, "i"),
      }));

      expect((await screen.findAllByRole("heading", { name: "Other-day crop · Sample" })).length).toBeGreaterThan(0);
      expect(screen.queryByRole("heading", { name: "Today crop · Sample" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("region", { name: /Planting Advisories for|Mga Tambag sa Pagtanom para sa/i })).toHaveLength(1);

      fireEvent.click(await screen.findByRole("button", {
        name: new RegExp(`^${emptyDay}(?:$|\\s|,)`),
      }));

      expect(screen.queryByRole("heading", { name: /^(Planting Advisories for|Mga Tambag sa Pagtanom para sa)/i })).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Advisory classification/i)).not.toBeInTheDocument();
    } finally {
      apiGet.mockImplementation(original);
    }
  });

  it("filters advisory results by classification without dropping other classes from the source", async () => {
    renderComponent();

    const dateButton = await screen.findByRole("button", { name: /planting advisories/i });
    fireEvent.click(dateButton);
    const classification = await screen.findByLabelText(/Advisory classification|Klase sa tambag/i);
    fireEvent.change(classification, { target: { value: "Avoid for Now" } });

    expect(await screen.findAllByRole("heading", { name: "Atsal · Sweet" })).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: /Kamatis/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Ampalaya/ })).not.toBeInTheDocument();
    expect(screen.getByText(/Daily Calendar & Farming Details|Inadlaw nga Detalye sa Kalendaryo ug Pag-uma/i)).toBeInTheDocument();
  });

  it("does not render an empty message when no advisories match the classification filter", async () => {
    const original = apiGet.getMockImplementation();
    const evaluationDate = plantingOpportunitiesKey()[2];
    apiGet.mockImplementation((url) => {
      if (!url.includes("/market/planting-opportunities")) return original(url);
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          evaluation_date: evaluationDate,
          window_start: evaluationDate,
          window_end: evaluationDate,
          status: "evaluated",
          total: 1,
          items: [{
            id: "opp-recommended",
            commodity_id: "COM-0004",
            commodity_name: "Kamatis",
            commodity_variety: "Diamante Big",
            candidate_date: evaluationDate,
            advisory_category: "Recommended",
            status: "evaluated",
          }],
        }),
      });
    });

    try {
      renderComponent();
      await waitFor(() => {
        expect(queryClient.getQueryState(plantingOpportunitiesKey())?.status).toBe("success");
      });
      const classification = screen.getByLabelText(/Advisory classification|Klase sa tambag/i);
      fireEvent.change(classification, { target: { value: "Avoid for Now" } });

      expect(screen.queryByText(/No advisories match these filters/i)).not.toBeInTheDocument();
      expect(screen.getByLabelText(/Advisory classification|Klase sa tambag/i)).toBeInTheDocument();
    } finally {
      apiGet.mockImplementation(original);
    }
  });

  it("shows every advisory for a date selected in the calendar", async () => {
    renderComponent();

    const dateButton = await screen.findByRole("button", { name: /planting advisories/i });
    fireEvent.click(dateButton);

    expect(await screen.findByText(/Daily Calendar & Farming Details|Inadlaw nga Detalye sa Kalendaryo ug Pag-uma/i)).toBeInTheDocument();
    expect(screen.getAllByText("Kamatis").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Ampalaya").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Atsal").length).toBeGreaterThanOrEqual(1);
  });

  it("renders Weather Note and Check Crop action cards without redundant footer hyperlinks", async () => {
    renderComponent();

    expect(await screen.findByText(/Weather note|Pahibalo sa panahon/i)).toBeInTheDocument();
    expect(
      screen.getByText(/Check a crop before planting|Susiha ang tanom sa dili pa itanom/i)
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Start check|Sugdi ang pagsusi/i)
    ).toBeInTheDocument();
    // Redundant privacy and terms hyperlinks removed (already present in the global footer)
    expect(
      screen.queryByText(/Privacy Policy|Patakaran sa Pribasidad/i)
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/Terms & Conditions|Mga Termino ug Kondisyon/i)
    ).not.toBeInTheDocument();
  });

  it("renders detailed breakdown cards below the calendar when a day is clicked", async () => {
    renderComponent();

    // Find and click on day 28 (which has storm weather in mock)
    const day28Btn = await screen.findByRole("button", { name: /28/i });
    expect(day28Btn).toBeInTheDocument();
    expect(day28Btn.querySelector(".calendar-day-advisories")).toBeNull();
    fireEvent.click(day28Btn);

    // Verify details container appears with date title and weather note
    expect(
      await screen.findByText(/Daily Calendar & Farming Details|Inadlaw nga Detalye sa Kalendaryo ug Pag-uma/i)
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(/Weather Note|Pahinumdom sa Panahon/i).length
    ).toBeGreaterThanOrEqual(1);

    // When there is no crop schedule on this day, the empty crop schedule card is omitted
    expect(
      screen.queryByText(/No crop schedule on this date|Walay iskedyul sa tanom niining petsaha/i)
    ).not.toBeInTheDocument();
    // When there is no market event on this day, the empty market note card is omitted
    expect(
      screen.queryByText(/Regular trading day|Normal nga adlaw sa pamatigayon/i)
    ).not.toBeInTheDocument();

    // Now click day 15 (which has Payday event in mock)
    const day15Btn = await screen.findByRole("button", { name: /15/i });
    fireEvent.click(day15Btn);
    expect(
      screen.getAllByText(/Market Note|Pahinumdom sa (?:palengke|merkado)|Panahon sa sweldo/i).length
    ).toBeGreaterThanOrEqual(1);
  });

  it("keeps the original temperature and rainfall details from the API weather forecast", async () => {
    const original = apiGet.getMockImplementation();
    const dateParts = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Manila",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date()).reduce((parts, part) => {
      if (part.type !== "literal") parts[part.type] = part.value;
      return parts;
    }, {});
    const today = `${dateParts.year}-${dateParts.month}-${dateParts.day}`;
    apiGet.mockImplementation((url) => {
      if (url.includes("/weather/advisory")) {
        return Promise.resolve({
          ok: true,
          json: () => Promise.resolve({
            daily_forecasts: [{
              date: today,
              rainfall_mm: 2,
              suitability: "Caution",
              temperature_max: 27,
              temperature_min: 18,
            }],
          }),
        });
      }
      return original(url);
    });

    try {
      renderComponent();
      const dateButton = await screen.findByRole("button", {
        name: new RegExp(`^${Number(dateParts.day)}, planting advisories`, "i"),
      });
      const advisoryIndicators = dateButton.querySelector(".calendar-day-advisories");
      const calendarIcons = dateButton.querySelector(".calendar-day-icons");
      expect(dateButton.firstElementChild.textContent).toBe(String(Number(dateParts.day)));
      expect(advisoryIndicators).not.toBeNull();
      expect(advisoryIndicators.querySelectorAll("span.rounded-full")).toHaveLength(3);
      expect(calendarIcons).not.toBeNull();
      expect(advisoryIndicators.parentElement.firstElementChild).toBe(advisoryIndicators);
      expect(advisoryIndicators.parentElement.lastElementChild).toBe(calendarIcons);
      expect(dateButton.querySelector('[aria-label="light rain"]')).not.toBeNull();

      fireEvent.click(dateButton);

      expect(await screen.findByText("27°C / 18°C")).toBeInTheDocument();
      expect(await screen.findByText((text) => /2\.0 mm/.test(text))).toBeInTheDocument();
    } finally {
      apiGet.mockImplementation(original);
    }
  });

  it("does not turn incomplete assessments into Recommended", async () => {
    const original = apiGet.getMockImplementation();
    apiGet.mockImplementation((url) => {
      if (!url.includes("/market/planting-opportunities")) return original(url);
      return Promise.resolve({
        ok: true,
        json: () => Promise.resolve({
          evaluation_date: "2026-12-07",
          window_start: "2026-12-07",
          window_end: "2026-12-21",
          status: "unavailable",
          total: 1,
          items: [{
            id: "opp-incomplete",
            commodity_id: "COM-0099",
            commodity_name: "Ahos",
            commodity_variety: "Native",
            candidate_date: "2026-12-07",
            advisory_category: null,
            status: "unavailable",
            total_weighted_score: null,
            explanation: "Required factor evidence is unavailable.",
            factor_evidence: {
              price_outlook: { status: "unavailable", reason: "No price records." },
              arrival_pressure: { status: "unavailable", reason: "No arrival records." },
              historical_seasonal_production_level: { status: "unavailable", reason: "No production records." },
              weather_risk: { status: "unavailable", reason: "No weather rules." },
            },
          }],
        }),
      });
    });

    try {
      renderComponent();
      await waitFor(() => {
        expect(queryClient.getQueryState(plantingOpportunitiesKey())?.status).toBe("success");
      });
      expect(screen.queryByText(/Assessment unavailable|Dili pa magamit ang pagsusi/i)).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Ahos · Native" })).not.toBeInTheDocument();
      expect(screen.queryByRole("option", { name: /Assessment unavailable|Dili pa magamit ang pagsusi/i }))
        .not.toBeInTheDocument();
      expect(screen.queryByText("Recommended", { selector: "span" })).not.toBeInTheDocument();
    } finally {
      apiGet.mockImplementation(original);
    }
  });

  it("filters by variety and retains the selected commodity-variety advisory", async () => {
    renderComponent();

    await screen.findByRole("option", { name: "Sweet" });
    const variety = screen.getByLabelText(/Variety|Barayti|Uri/i);
    fireEvent.change(variety, { target: { value: "Sweet" } });

    expect(await screen.findByRole("heading", { name: "Atsal · Sweet" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Kamatis/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: /Ampalaya/ })).not.toBeInTheDocument();
  });
});
