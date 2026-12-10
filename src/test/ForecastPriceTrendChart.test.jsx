import React from "react";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ForecastPriceTrendChart } from "../app/global/components/shared/ForecastPriceTrendChart";

const originalResizeObserver = globalThis.ResizeObserver;

beforeAll(() => {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

afterAll(() => {
  if (originalResizeObserver) {
    globalThis.ResizeObserver = originalResizeObserver;
  } else {
    delete globalThis.ResizeObserver;
  }
});

describe("ForecastPriceTrendChart legend", () => {
  it("only shows actual prices when forecast data is absent", () => {
    render(
      <ForecastPriceTrendChart
        commodity="Kamatis"
        chartData={[{ date: "Dec 7", actual: 75, predicted: null }]}
        isUnified
      />
    );

    expect(screen.getByText("Actual price")).toBeInTheDocument();
    expect(screen.queryByText("Forecast")).not.toBeInTheDocument();
    expect(screen.queryByText("Forecast range")).not.toBeInTheDocument();
  });

  it("only shows the range legend when forecast bounds are present", () => {
    render(
      <ForecastPriceTrendChart
        commodity="Kamatis"
        chartData={[
          { date: "Dec 7", actual: 75, predicted: null },
          {
            date: "Dec 8",
            actual: null,
            predicted: 78,
            lower: 74,
            upper: 82,
          },
        ]}
        isUnified
      />
    );

    expect(screen.getByText("Forecast")).toBeInTheDocument();
    expect(screen.getByText("Forecast range")).toBeInTheDocument();
  });
});
