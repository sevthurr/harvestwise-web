import { describe, expect, it } from "vitest";
import { t } from "../app/global/i18n/index.js";

const LOCALES = ["en", "ceb", "tl"];
const TREND_KEYS = [
  "above_recent_trend",
  "within_recent_trend",
  "below_recent_trend",
];

describe("price trend classification translations", () => {
  it.each(LOCALES)("resolves labels and descriptions in %s", (locale) => {
    TREND_KEYS.forEach((trend) => {
      const label = t(`farmer.factors.price.${trend}_label`, {}, locale);
      const description = t(`farmer.factors.price.${trend}_desc`, {}, locale);

      expect(label).not.toContain("farmer.factors.price");
      expect(description).not.toContain("farmer.factors.price");
      expect(label).toBeTruthy();
      expect(description).toBeTruthy();
    });
  });

  it("uses localized text for the within-trend classification", () => {
    const english = t("farmer.factors.price.within_recent_trend_label", {}, "en");
    expect(t("farmer.factors.price.within_recent_trend_label", {}, "ceb")).not.toBe(english);
    expect(t("farmer.factors.price.within_recent_trend_label", {}, "tl")).not.toBe(english);
  });
});
