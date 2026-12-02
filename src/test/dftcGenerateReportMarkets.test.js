import { describe, expect, it } from "vitest";
import {
  buildArrivalVolumeFilename,
  getReportMarketOptions,
} from "../app/dftc/pages/DFTCGenerateReport";

describe("generate report market options", () => {
  it("uses the non-redundant DFTC Taboan arrival-volume filenames", () => {
    expect(
      buildArrivalVolumeFilename({ period: "monthly", periodSlug: "2026-12" })
    ).toBe("DFTC-Taboan-Monthly-Volume-2026-12.xlsx");
    expect(
      buildArrivalVolumeFilename({
        period: "weekly",
        periodSlug: "2026-12-01_to_2026-12-07",
      })
    ).toBe("DFTC-Taboan-Weekly-Volume-2026-12-01_to_2026-12-07.xlsx");
  });

  it("only offers DFTC for arrival reports", () => {
    expect(getReportMarketOptions("arrival_volume")).toEqual([
      { value: "DFTC Taboan", label: "Dvo Food Trm Cmplx" },
    ]);
  });

  it("keeps both markets available for price reports", () => {
    expect(getReportMarketOptions("price").map((option) => option.value)).toEqual([
      "Bangkerohan Public Market",
      "DFTC Taboan",
    ]);
  });
});
