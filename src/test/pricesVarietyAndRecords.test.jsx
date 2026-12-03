import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter, Route, Routes } from "react-router";

const { getPriceDetailMock, priceListResponse, navigateMock } = vi.hoisted(() => ({
  getPriceDetailMock: vi.fn(),
  priceListResponse: { current: { items: [] } },
  navigateMock: vi.fn(),
}));

vi.mock("react-router", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock("../app/global/api.js", () => ({
  apiGet: vi.fn(async (url) => ({ ok: true, url })),
  parseResponse: vi.fn(async () => priceListResponse.current),
}));

vi.mock("../services/api/pricesApi.js", () => ({
  getPriceDetail: getPriceDetailMock,
}));

vi.mock("../app/global/contexts/LanguageContext.jsx", () => ({
  useLanguage: () => ({
    t: (_key, _params, fallback) => fallback,
  }),
}));

vi.mock("../app/global/components/shared/CommodityIllustrations.jsx", async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    CommodityIllustration: () => <span data-testid="commodity-art" />,
  };
});

import PricesPage, { selectDefaultVariant } from "../app/farmer/pages/Prices.jsx";
import CommodityDetailPage from "../app/farmer/pages/CommodityDetail.jsx";
import { allVarietyRecordsKey, priceDetailKey } from "../app/global/hooks/useFarmerPrefetch.js";
import { en } from "../app/global/i18n/locales/en.js";
import { ceb } from "../app/global/i18n/locales/ceb.js";
import { tl } from "../app/global/i18n/locales/tl.js";

function makeClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
}

function renderPrices(client = makeClient()) {
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <PricesPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  priceListResponse.current = { items: [] };
});

describe("Default variety selection & Prices card binding", () => {
  it("selects default variety deterministically using 6-tier priority", () => {
    const picked = selectDefaultVariant([
      {
        id: "COM-10",
        variety: "Small",
        isTop10: true,
        updatedAt: "2026-12-03",
        displayData: {
          bangkerohanRetail: 50,
          bangkerohanWholesale: null,
          dftcRetail: null,
          dftcWholesale: null,
          estimatedFields: {},
        },
      },
      {
        id: "COM-11",
        variety: "Medium",
        isTop10: false,
        updatedAt: "2026-12-02",
        displayData: {
          bangkerohanRetail: 60,
          bangkerohanWholesale: 50,
          dftcRetail: 58,
          dftcWholesale: null,
          estimatedFields: {},
        },
      },
      {
        id: "COM-12",
        variety: "Big",
        isTop10: true,
        updatedAt: "2026-12-03",
        displayData: {
          bangkerohanRetail: 70,
          bangkerohanWholesale: 60,
          dftcRetail: 68,
          dftcWholesale: 58,
          estimatedFields: { dftcWholesale: true },
        },
      },
    ]);
    // COM-11 has 3 actuals vs COM-12's 3 actuals (dftcWholesale is estimated); COM-12 has newer updatedAt (2026-12-03 > 2026-12-02)
    expect(picked.id).toBe("COM-12");
  });

  it("renders dropdown for multi-variety, read-only text for single-variety, and no cross-variety price mixing", async () => {
    priceListResponse.current = {
      items: [
        {
          commodity_id: "COM-C1",
          name: "Carrots",
          variety: "Big",
          unit_of_measure: "kg",
          is_top10: true,
          updated_at: "2026-12-03",
          prices: {
            bangkerohan_retail: 90,
            bangkerohan_wholesale: null,
            dftc_retail: null,
            dftc_wholesale: null,
          },
          historical_movement: "Rising",
          price_difference: 5,
          previous_price: 85,
        },
        {
          commodity_id: "COM-C2",
          name: "Carrots",
          variety: "Small",
          unit_of_measure: "kg",
          is_top10: false,
          updated_at: "2026-12-03",
          prices: {
            bangkerohan_retail: null,
            bangkerohan_wholesale: 55,
            dftc_retail: 65,
            dftc_wholesale: 50,
          },
          historical_movement: "Falling",
          price_difference: -5,
          previous_price: 70,
        },
        {
          commodity_id: "COM-A1",
          name: "Ampalaya",
          variety: "Galaxy",
          unit_of_measure: "kg",
          is_top10: true,
          updated_at: "2026-12-03",
          prices: {
            bangkerohan_retail: 100,
          },
          historical_movement: "Stable",
          price_difference: 0,
          previous_price: 100,
        },
      ],
    };

    renderPrices();

    // Carrots default should be Small (3 actual prices vs Big's 1)
    const select = await screen.findByLabelText("Carrots Variety");
    expect(select).toHaveValue("COM-C2");
    expect(screen.getAllByText("Dvo Food Trm Cmplx Retail").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Dvo Food Trm Cmplx Wholesale").length).toBeGreaterThan(0);
    // Small has no bangkerohan_retail -> must show -/kg, NOT Big's ₱90/kg
    expect(screen.queryByText("₱90/kg")).not.toBeInTheDocument();
    expect(screen.getByText("₱65/kg")).toBeInTheDocument();
    // Market attribution should reflect Dvo Food Trm Cmplx Retail when Bangkerohan Retail is null
    expect(
      screen.getByText("Price decreased by ₱5/kg from previous price of ₱70/kg on Dvo Food Trm Cmplx Retail.")
    ).toBeInTheDocument();

    // Single-variety Ampalaya renders read-only text instead of a select dropdown
    expect(screen.queryByLabelText("Ampalaya Variety")).not.toBeInTheDocument();
    expect(screen.getByText("Galaxy")).toBeInTheDocument();

    // Switching Carrots to Big updates all 4 prices and movement advisory
    fireEvent.change(select, { target: { value: "COM-C1" } });
    expect(screen.getByText("₱90/kg")).toBeInTheDocument();
    expect(screen.queryByText("₱65/kg")).not.toBeInTheDocument();
    expect(
      screen.getByText("Price increased by ₱5/kg from previous price of ₱85/kg on Bankerohan Retail.")
    ).toBeInTheDocument();

    // Navigating opens the selected variety's commodity ID
    const detailButtons = screen.getAllByRole("button", { name: /View details/i });
    fireEvent.click(detailButtons[1]); // Carrots (after Ampalaya alphabetically)
    expect(navigateMock).toHaveBeenCalledWith("/farmer/prices/COM-C1");
  });

  it("preserves manually selected variety across background data refreshes", async () => {
    const client = makeClient();
    priceListResponse.current = {
      items: [
        {
          commodity_id: "COM-L1",
          name: "Lettuce",
          variety: "Ball",
          unit_of_measure: "kg",
          is_top10: true,
          updated_at: "2026-12-03",
          prices: { bangkerohan_retail: 150, bangkerohan_wholesale: 120, dftc_retail: 140, dftc_wholesale: 110 },
        },
        {
          commodity_id: "COM-L2",
          name: "Lettuce",
          variety: "Curly",
          unit_of_measure: "kg",
          is_top10: true,
          updated_at: "2026-12-03",
          prices: { bangkerohan_retail: 160 },
        },
      ],
    };

    renderPrices(client);
    const select = await screen.findByLabelText("Lettuce Variety");
    expect(select).toHaveValue("COM-L1");

    fireEvent.change(select, { target: { value: "COM-L2" } });
    expect(select).toHaveValue("COM-L2");

    // Simulate background refetch updating prices
    priceListResponse.current = {
      items: [
        { ...priceListResponse.current.items[0], prices: { bangkerohan_retail: 155, bangkerohan_wholesale: 120, dftc_retail: 140, dftc_wholesale: 110 } },
        { ...priceListResponse.current.items[1], prices: { bangkerohan_retail: 165 } },
      ],
    };
    await client.invalidateQueries({ queryKey: ["prices", "supported-list"] });

    await waitFor(() => expect(screen.getByText("₱165/kg")).toBeInTheDocument());
    expect(screen.getByLabelText("Lettuce Variety")).toHaveValue("COM-L2");
  });
});

describe("CommodityDetail date range & all-variety records", () => {
  it("filters cached 28-day all-variety records locally across 7/14/21/28 days offline", async () => {
    const client = makeClient();
    const today = new Date();
    const fmt = (offsetDays) => {
      const d = new Date(today);
      d.setUTCDate(d.getUTCDate() - offsetDays);
      return d.toISOString().slice(0, 10);
    };

    client.setQueryData(priceDetailKey("COM-L1", "bangkerohan_retail", 7), {
      commodityId: "COM-L1",
      name: "Lettuce",
      variety: "Ball",
      selectedPriceType: "bangkerohan_retail",
      currentPrice: 150,
      unitOfMeasure: "kg",
      recentRecords: [],
      forecast: { horizonDays: 7, trend: "Stable" },
    });

    client.setQueryData(priceDetailKey("COM-L1", "dftc_retail", 7), {
      commodityId: "COM-L1",
      name: "Lettuce",
      variety: "Ball",
      selectedPriceType: "dftc_retail",
      currentPrice: 140,
      unitOfMeasure: "kg",
      recentRecords: [],
      forecast: { horizonDays: 7, trend: "Stable" },
    });

    client.setQueryData(allVarietyRecordsKey("lettuce", "bangkerohan_retail", 28), {
      records: [
        { recordId: "r1", commodityId: "COM-L1", variety: "Ball", priceDate: fmt(1), prevailPrice: 150, change: 5 },
        { recordId: "r2", commodityId: "COM-L2", variety: "Curly", priceDate: fmt(10), prevailPrice: 170, change: -10 },
        { recordId: "r3", commodityId: "COM-L3", variety: "Romaine", priceDate: fmt(25), prevailPrice: 190, change: 15 },
      ],
      fetchedAt: Date.now(),
    });

    const { apiGet } = await import("../app/global/api.js");
    apiGet.mockImplementation(async () => {
      throw new TypeError("Failed to fetch");
    });

    const origOnline = Object.getOwnPropertyDescriptor(Navigator.prototype, "onLine");
    Object.defineProperty(navigator, "onLine", { configurable: true, get: () => false });

    try {
      render(
        <QueryClientProvider client={client}>
          <MemoryRouter initialEntries={["/farmer/prices/COM-L1"]}>
            <Routes>
              <Route path="/farmer/prices/:commodityId" element={<CommodityDetailPage />} />
            </Routes>
          </MemoryRouter>
        </QueryClientProvider>
      );

      // Default Last 7 days shows only r1 (Ball) in the records table
      await waitFor(() => expect(screen.getAllByText("Ball").length).toBeGreaterThanOrEqual(3));
      expect(screen.queryByText("Curly")).not.toBeInTheDocument();

      // Switch to Last 14 days offline
      const rangeSelect = screen.getByLabelText("Date range");
      fireEvent.change(rangeSelect, { target: { value: "14" } });
      expect(screen.getByText("Curly")).toBeInTheDocument();
      expect(screen.queryByText("Romaine")).not.toBeInTheDocument();

      // Switch to Last 28 days offline
      fireEvent.change(rangeSelect, { target: { value: "28" } });
      expect(screen.getByText("Romaine")).toBeInTheDocument();

      // Switch to DFTC Retail tab -> expanded subtitle & unavailable offline notice (no single-variety fallback)
      fireEvent.click(screen.getByRole("button", { name: "DFTC Retail" }));
      expect(await screen.findByText(/Davao Food Terminal Complex \(DFTC\) Retail · Davao City/)).toBeInTheDocument();
      expect(
        await screen.findByText("All-variety price records for this market aren't saved on this device yet.")
      ).toBeInTheDocument();
    } finally {
      if (origOnline) Object.defineProperty(Navigator.prototype, "onLine", origOnline);
    }
  });
});

describe("Localization (en, ceb, tl) & Bisaya Klase check", () => {
  it("provides required date range and variety keys in en, ceb, and tl with zero Barayti in ceb", () => {
    expect(en.farmer.commodityDetail.variety).toBe("Variety");
    expect(en.farmer.commodityDetail.last_7_days).toBe("Last 7 days");
    expect(en.farmer.commodityDetail.last_28_days).toBe("Last 28 days");

    expect(ceb.farmer.commodityDetail.variety).toBe("Klase");
    expect(ceb.farmer.commodityDetail.last_7_days).toBe("Last 7 ka adlaw");
    expect(ceb.farmer.commodityDetail.last_14_days).toBe("Last 14 ka adlaw");
    expect(ceb.farmer.commodityDetail.last_21_days).toBe("Last 21 ka adlaw");
    expect(ceb.farmer.commodityDetail.last_28_days).toBe("Last 28 ka adlaw");
    expect(ceb.farmer.commodityDetail.no_records_for_period).toBe("Walay magamit nga rekord sa presyo sa miaging {days} ka adlaw.");
    expect(ceb.farmer.commodityDetail.try_longer_range).toBe("Sulayi pagpili og mas taas nga sakop sa petsa.");

    expect(tl.farmer.commodityDetail.last_7_days).toBe("Nakaraang 7 araw");
    expect(tl.farmer.commodityDetail.last_28_days).toBe("Nakaraang 28 araw");
    expect(tl.farmer.commodityDetail.no_records_for_period).toBe("Walang available na talaan ng presyo para sa nakaraang {days} araw.");

    expect(JSON.stringify(ceb)).not.toMatch(/barayti/i);
  });
});
