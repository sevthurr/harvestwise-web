import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DFTCTrendReportModal, resolveCoveredDateRange } from "../app/dftc/components/DFTCTrendReportModal";
import { DFTCTrendReportPreview } from "../app/dftc/components/DFTCTrendReportPreview";
import { buildMarketTrendPdf, buildTrendReportFilename } from "../app/dftc/utils/trendReportPdf";
import { buildMarketTrendWorkbook } from "../app/dftc/utils/trendReportExcel";
import * as analyticsApi from "../services/api/analyticsApi";
import * as dftcApi from "../services/api/dftcApi";

const TINY_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function renderWithQuery(ui) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>);
}

const SAMPLE_REPORT = {
  generated_at: "2026-12-05T18:00:00+08:00",
  generated_by: "Dev SectionHead",
  commodity_id: "COM-0001",
  commodity_name: "Ampalaya",
  sections: ["price", "arrival", "production"],
  requested_date_from: "2025-01-01",
  requested_date_to: "2026-12-05",
  price: {
    status: "available",
    commodity_id: "COM-0001",
    commodity_name: "Ampalaya",
    variety: "Galaxy",
    market: "Bankerohan Public Market",
    price_type: "Retail",
    price_type_key: "bangkerohan_retail",
    frequency: "annual",
    uom: "kg",
    covered_from: "2025-01-02",
    covered_to: "2026-11-30",
    average_prevailing_price: 112.5,
    min_prevailing_price: 90.0,
    min_prevailing_date: "2025-03-15",
    max_prevailing_price: 140.0,
    max_prevailing_date: "2026-08-20",
    latest_prevailing_price: 120.0,
    latest_prevailing_date: "2026-11-30",
    observation_count: 2,
    period_net_change: 20.0,
    period_net_change_pct: 20.0,
    period_summaries: [
      { period_start: "2025-01-01", period_end: "2025-12-31", label: "2025", average_price: 100.0, min_price: 90.0, max_price: 110.0, observation_count: 1, is_incomplete: false, is_ytd: false },
      { period_start: "2026-01-01", period_end: "2026-12-31", label: "2026 (YTD)", average_price: 125.0, min_price: 120.0, max_price: 140.0, observation_count: 1, is_incomplete: true, is_ytd: true },
    ],
    significant_increases: [],
    significant_decreases: [],
    volatility_reasons: [
      { reason_name: "Weather Disturbance", category: "Weather", count: 1, percentage: 100.0 },
    ],
    records: [
      {
        record_id: "PRC-1",
        price_date: "2026-11-30",
        uom: "kg",
        prevail_price: 120.0,
        price_min: 115.0,
        price_max: 125.0,
        change: 10.0,
        change_pct: 9.09,
        volatility_reason: "Weather Disturbance",
        volatility_category: "Weather",
        volatility_notes: "Heavy rain in highland farms",
        is_volatility_flagged: true,
        encoded_by: "Maria Santos",
      },
    ],
    forecast: {
      status: "available",
      cutoff_date: "2026-11-30",
      generated_at: "2026-12-01T00:00:00Z",
      horizon_days: 7,
      forecast_from: "2026-12-01",
      forecast_to: "2026-12-07",
      trend: "rising",
      percent_change: 4.17,
      context_records: [{ price_date: "2026-11-30", prevail_price: 120.0 }],
      points: [
        { forecast_date: "2026-12-01", horizon_days: 1, forecast_midpoint: 122.0, lower_forecast: 118.0, upper_forecast: 126.0 },
        { forecast_date: "2026-12-07", horizon_days: 7, forecast_midpoint: 125.0, lower_forecast: 120.0, upper_forecast: 130.0 },
      ],
    },
  },
  arrival: {
    status: "available",
    commodity_id: "COM-0001",
    commodity_name: "Ampalaya",
    variety_scope: "All Supported Varieties",
    recorded_varieties: ["Galaxy", "Regular"],
    aggregate_varieties: true,
    covered_from: "2026-10-31",
    covered_to: "2026-12-05",
    unit: "kg",
    farm_source_total_kg: 1000.0,
    other_source_total_kg: 500.0,
    combined_total_kg: 1500.0,
    farm_source_pct: 66.67,
    other_source_pct: 33.33,
    record_count: 2,
    recorded_other_source_locations: ["Balutakay", "Tagum"],
    overlap_warning: null,
    period_summaries: [
      { period_key: "2026-11", label: "Nov 2026", farm_source_kg: 1000.0, other_source_kg: 500.0, combined_total_kg: 1500.0, farm_source_pct: 66.67, other_source_pct: 33.33, record_count: 2, other_source_locations: ["Balutakay", "Tagum"] },
    ],
    records: [
      {
        arrival_date: "2026-11-30",
        farm_source_kg: 1000.0,
        other_source_kg: 500.0,
        other_source_locations: ["Balutakay", "Tagum"],
        combined_total_kg: 1500.0,
        volume_change_kg: 300.0,
        volume_change_pct: 25.0,
        is_prev_zero: false,
        comparison_basis: "vs. Oct 2026 (1,200.00 kg; +300.00 kg)",
        comparison_status: "comparable",
        unavailable_reason: null,
        date_added: "2026-12-01T08:00:00",
        encoded_by: "Maria Santos, Dev SectionHead",
        submission_method: "File Upload",
        unit: "kg",
      },
    ],
  },
  production: {
    status: "available",
    commodity_id: "COM-0001",
    commodity_name: "Ampalaya",
    source: "PSA OpenSTAT",
    unit: "MT",
    quarter_scope: "All Quarters",
    geographic_scope: "All Locations (Overall)",
    covered_year_from: 2025,
    covered_year_to: 2026,
    available_years: [2025, 2026],
    available_locations: ["Bukidnon", "Davao del Sur"],
    incomplete_years: ["2026 (Q1, Q2 only)"],
    valid_record_count: 2,
    average_quarterly_production_mt: 120.5,
    grand_average_quarterly_mt: 115.0,
    peak_quarter: "Q3",
    lean_quarter: "Q1",
    baseline_note: "Seasonal ratios reflect PSA baseline.",
    quarterly_profiles: [
      { quarter: "Q1", calendar_period: "Jan–Mar", years_available: 2, average_production_mt: 100.0, seasonal_ratio: 0.87, classification: "Low" },
      { quarter: "Q2", calendar_period: "Apr–Jun", years_available: 2, average_production_mt: 130.0, seasonal_ratio: 1.13, classification: "High" },
    ],
    source_areas: [
      { name: "Bukidnon", value: 60.0, total_production_mt: 144.6 },
      { name: "Davao del Sur", value: 40.0, total_production_mt: 96.4 },
    ],
    records: [
      {
        reference_year: 2026,
        reference_quarter: "Q1",
        province_volumes_mt: { Bukidnon: 70.0, "Davao del Sur": 50.0 },
        total_production_mt: 120.0,
        classification: "Low",
        is_incomplete_year: true,
        period_status: "Incomplete Year (Q1, Q2 only)",
      },
    ],
  },
};

describe("Generate Trend Report — Configuration, PDF, Excel, and Preview", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("validates covered date range presets and custom date validation in DFTCTrendReportModal", async () => {
    vi.spyOn(analyticsApi, "getHistoricalSeasonalProduction").mockResolvedValue({
      status: "processed",
      records: [
        { reference_year: 2016, reference_quarter: "Q1", volume_produced: 50 },
        { reference_year: 2026, reference_quarter: "Q2", volume_produced: 80 },
      ],
      geo_records: [{ reference_year: 2026, reference_quarter: "Q2", location: "Bukidnon", volume_produced: 80 }],
      source_areas: [{ name: "Bukidnon", value: 100, total_production_mt: 80 }],
    });

    const onPreview = vi.fn();
    renderWithQuery(
      <DFTCTrendReportModal
        open
        onClose={vi.fn()}
        onPreview={onPreview}
        activeTab="price"
        initialCommodity="Ampalaya"
        initialPriceVariety="Galaxy"
        initialMarket="Bankerohan Public Market"
        initialPriceType="Retail"
        priceCatalogPairs={[{ commodity_id: "COM-0001", commodity: "Ampalaya", variety: "Galaxy", is_top10: true }]}
        commodityCatalogItems={[
          { id: "COM-0001", name: "Ampalaya", variety: "Galaxy", is_top10: true },
          { id: "COM-0126", name: "Ampalaya", variety: null, is_top10: false },
        ]}
      />
    );

    // Defaults to active tab ("price")
    expect(screen.getByLabelText("Price Trends")).toBeChecked();
    expect(screen.getByLabelText("Arrival Volume Trends")).not.toBeChecked();

    // Removed controls must not be rendered in simplified modal
    expect(screen.queryByLabelText(/Summary Frequency/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/PDF Detail Mode/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Page Orientation/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/From Year/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Geographic Coverage/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Independent of Price\/Arrival dates/i)).not.toBeInTheDocument();

    // Covered Period has only the 5 simplified presets; custom inputs hidden initially
    const periodSelect = screen.getByLabelText("Covered Period");
    expect([...periodSelect.options].map((o) => o.text)).toEqual([
      "Last 3 Months",
      "Last 6 Months",
      "Last 12 Months",
      "All Available History",
      "Custom Date Range",
    ]);
    expect(screen.queryByLabelText("Start Date (PHT)")).not.toBeInTheDocument();

    // Unchecking all categories shows validation error and disables Preview Report
    fireEvent.click(screen.getByLabelText("Price Trends"));
    expect(screen.getByText(/Select at least one report category/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Preview Report" })).toBeDisabled();

    // Re-check Price + Arrival + Seasonal Production
    fireEvent.click(screen.getByLabelText("Price Trends"));
    fireEvent.click(screen.getByLabelText("Arrival Volume Trends"));
    fireEvent.click(screen.getByLabelText("Seasonal Production"));

    // Custom date range inverted -> validation error
    fireEvent.change(periodSelect, { target: { value: "custom" } });
    fireEvent.change(screen.getByLabelText("Start Date (PHT)"), { target: { value: "2026-10-10" } });
    fireEvent.change(screen.getByLabelText("End Date (PHT)"), { target: { value: "2026-10-01" } });
    expect(screen.getByText(/Start date must be on or before end date/i)).toBeInTheDocument();

    // Fix dates and submit
    fireEvent.change(screen.getByLabelText("End Date (PHT)"), { target: { value: "2026-10-20" } });
    fireEvent.click(screen.getByRole("button", { name: "Preview Report" }));

    expect(onPreview).toHaveBeenCalledTimes(1);
    const arg = onPreview.mock.calls[0][0];
    expect(arg.queryParams.sections).toBe("price,arrival,production");
    expect(arg.queryParams.date_from).toBe("2026-10-10");
    expect(arg.queryParams.date_to).toBe("2026-10-20");
    expect(arg.queryParams.price_frequency).toBe("auto");
    expect(arg.queryParams.production_year_from).toBeUndefined();
    expect(arg.queryParams.production_year_to).toBeUndefined();
    expect(arg.queryParams.production_quarter).toBeUndefined();
    expect(arg.queryParams.production_location).toBeUndefined();
    expect(arg.exportFormat).toBe("PDF");
    expect(arg.pdfOrientation).toBe("landscape");

    expect(resolveCoveredDateRange("3m", "", "", "2026-12-05")).toEqual({
      dateFrom: "2026-09-07",
      dateTo: "2026-12-05",
    });
    expect(resolveCoveredDateRange("all", "", "", "2026-12-05")).toEqual({
      dateFrom: null,
      dateTo: null,
    });
  });

  it("builds 1-chart-per-page visualization PDFs (Landscape/Portrait, Forecast, unavailable sections) and sanitized filenames", () => {
    const charts = {
      priceTrend: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      priceForecast: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      priceAvg: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      arrivalTrend: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      arrivalSources: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      prodQuarterly: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      prodSeasonalPattern: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
      prodSources: { dataUrl: TINY_PNG, width: 3180, height: 1530 },
    };

    const pdfAll = buildMarketTrendPdf(SAMPLE_REPORT, charts, {
      orientation: "landscape",
    });
    // 3 Price (Historical + Forecast + Avg) + 2 Arrival + 3 Production = 8 visualization pages
    expect(pdfAll.getNumberOfPages()).toBe(8);

    const pdfPortrait = buildMarketTrendPdf(
      {
        ...SAMPLE_REPORT,
        sections: ["price", "arrival"],
        arrival: { ...SAMPLE_REPORT.arrival, status: "unavailable", message: "No arrival records." },
        production: null,
      },
      {
        priceTrend: { dataUrl: TINY_PNG, width: 2220, height: 1540 },
        priceForecast: { dataUrl: TINY_PNG, width: 2220, height: 1540 },
        priceAvg: { dataUrl: TINY_PNG, width: 2220, height: 1540 },
      },
      { orientation: "portrait" }
    );
    // 3 Price + 1 Unavailable Arrival page = 4 pages
    expect(pdfPortrait.getNumberOfPages()).toBe(4);

    expect(buildTrendReportFilename(SAMPLE_REPORT, "pdf")).toBe(
      "DFTC_Market_Trends_Ampalaya_Price-Arrival-Production_2025-01-01_to_2026-12-05.pdf"
    );
    expect(
      buildTrendReportFilename(
        {
          ...SAMPLE_REPORT,
          sections: ["production"],
          requested_date_from: null,
          requested_date_to: null,
        },
        "xlsx"
      )
    ).toBe("DFTC_Market_Trends_Ampalaya_Production_2025-to-2026.xlsx");
  });

  it("builds visualization-only ExcelJS workbook with 1 worksheet per category, large vertical charts, and no records tables", async () => {
    const charts = {
      priceTrend: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      priceForecast: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      priceAvg: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      arrivalTrend: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      arrivalSources: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      prodQuarterly: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      prodSeasonalPattern: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
      prodSources: { dataUrl: TINY_PNG, width: 2400, height: 1360 },
    };

    const wb = await buildMarketTrendWorkbook(SAMPLE_REPORT, charts);
    expect(wb.worksheets.map((ws) => ws.name)).toEqual([
      "PRICE TRENDS",
      "ARRIVAL TRENDS",
      "SEASONAL PRODUCTION",
    ]);

    const wsPT = wb.getWorksheet("PRICE TRENDS");
    expect(wsPT.getImages().length).toBe(3);
    expect(wsPT.pageSetup.paperSize).toBe(9);
    expect(wsPT.pageSetup.fitToWidth).toBe(1);
    expect(wsPT.pageSetup.fitToHeight).toBe(0);

    const wsSP = wb.getWorksheet("SEASONAL PRODUCTION");
    expect(wsSP.getImages().length).toBe(3);

    // Price-only workbook creates only PRICE TRENDS
    const wbPriceOnly = await buildMarketTrendWorkbook(
      { ...SAMPLE_REPORT, sections: ["price"], arrival: null, production: null },
      charts
    );
    expect(wbPriceOnly.worksheets.map((ws) => ws.name)).toEqual(["PRICE TRENDS"]);
  });

  it("reuses one report snapshot across PDF and Excel preview tabs with Fit/Zoom controls and without re-fetching", async () => {
    const fetchSpy = vi.spyOn(dftcApi, "getMarketTrendReport").mockResolvedValue(SAMPLE_REPORT);
    renderWithQuery(
      <DFTCTrendReportPreview
        config={{
          queryParams: { commodity_id: "COM-0001", sections: "price,arrival,production" },
          exportFormat: "Excel",
          pdfOrientation: "landscape",
        }}
        onBack={vi.fn()}
      />
    );

    expect(await screen.findByRole("button", { name: "PRICE TRENDS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ARRIVAL TRENDS" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "SEASONAL PRODUCTION" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "PRICE RECORDS" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "SUMMARY" })).not.toBeInTheDocument();
    expect(screen.getByText("Preview Scale:")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "125%" }));
    expect(screen.getByRole("button", { name: "125%" })).toHaveAttribute("aria-pressed", "true");

    // Switch to PDF tab -> same snapshot, no second fetch
    fireEvent.click(screen.getByRole("button", { name: "PDF" }));
    expect(await screen.findByText("Preview Scale:")).toBeInTheDocument();
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
