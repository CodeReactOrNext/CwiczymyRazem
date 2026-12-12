import { describe, expect, it } from "vitest";

import { FUSION_FAME_COST } from "./fusion";
import {
  getPartRequestEscrow,
  getPartRequestMinPrice,
  getPartRequestPriceGuide,
  getPartRequestRemaining,
  getRequestableTiers,
  getSuggestedPartRequestPrice,
  isRequestablePart,
  MAX_PART_REQUEST_PRICE,
  MAX_PART_REQUEST_QTY,
  validatePartRequest,
} from "./partRequests";
import { PART_RESALE_VALUE } from "./resale";
import { getPartUnitPrice } from "./traderShop";

describe("getRequestableTiers", () => {
  it("opens Unique for the parts that can roll it", () => {
    expect(getRequestableTiers("enclosure")).toEqual([
      "Standard",
      "Epic",
      "Legendary",
      "Unique",
    ]);
    expect(getRequestableTiers("body")).toContain("Unique");
  });

  it("stops at the part's own ceiling", () => {
    expect(getRequestableTiers("opamp")).toEqual([
      "Standard",
      "Epic",
      "Legendary",
    ]);
    expect(getRequestableTiers("pot")).toEqual(["Standard", "Epic"]);
    expect(getRequestableTiers("screws")).toEqual(["Standard"]);
  });

  it("refuses tiers a part never comes in", () => {
    expect(isRequestablePart("opamp", "Unique")).toBe(false);
    expect(isRequestablePart("screws", "Epic")).toBe(false);
    expect(isRequestablePart("enclosure", "Unique")).toBe(true);
  });
});

describe("validatePartRequest", () => {
  const ok = { partId: "enclosure" as const, tier: "Unique" as const, qty: 2, price: 1500 };

  it("accepts a well-formed request", () => {
    expect(validatePartRequest(ok)).toBeNull();
  });

  it("rejects a part and tier that do not exist together", () => {
    expect(validatePartRequest({ ...ok, partId: "opamp" })).toBe("UNKNOWN_PART");
  });

  it("bounds the quantity", () => {
    expect(validatePartRequest({ ...ok, qty: 0 })).toBe("INVALID_QTY");
    expect(validatePartRequest({ ...ok, qty: 1.5 })).toBe("INVALID_QTY");
    expect(validatePartRequest({ ...ok, qty: MAX_PART_REQUEST_QTY + 1 })).toBe(
      "INVALID_QTY",
    );
  });

  it("never pays less than the bin", () => {
    const floor = PART_RESALE_VALUE.Legendary;
    expect(getPartRequestMinPrice("Legendary")).toBe(floor);
    expect(
      validatePartRequest({ ...ok, tier: "Legendary", price: floor - 1 }),
    ).toBe("PRICE_TOO_LOW");
    expect(
      validatePartRequest({ ...ok, tier: "Legendary", price: floor }),
    ).toBeNull();
  });

  it("rejects a broken or absurd price", () => {
    expect(validatePartRequest({ ...ok, price: 0 })).toBe("INVALID_PRICE");
    expect(validatePartRequest({ ...ok, price: 12.5 })).toBe("INVALID_PRICE");
    expect(
      validatePartRequest({ ...ok, price: MAX_PART_REQUEST_PRICE + 1 }),
    ).toBe("PRICE_TOO_HIGH");
  });
});

describe("price guide", () => {
  it("quotes the counter for tiers the trader sells", () => {
    expect(getPartRequestPriceGuide("enclosure", "Legendary")).toEqual({
      trader: getPartUnitPrice("enclosure", "Legendary"),
      rework: null,
    });
  });

  it("quotes a rework from Legendary for Unique", () => {
    const legendary = getPartUnitPrice("enclosure", "Legendary");
    expect(getPartRequestPriceGuide("enclosure", "Unique")).toEqual({
      trader: null,
      rework: legendary * 3 + FUSION_FAME_COST,
    });
  });

  it("opens the price field on something the request will accept", () => {
    for (const [partId, tier] of [
      ["enclosure", "Unique"],
      ["screws", "Standard"],
      ["pot", "Epic"],
    ] as const) {
      const price = getSuggestedPartRequestPrice(partId, tier);
      expect(validatePartRequest({ partId, tier, qty: 1, price })).toBeNull();
    }
  });
});

describe("escrow and remaining", () => {
  it("holds the whole request up front", () => {
    expect(getPartRequestEscrow(3, 1500)).toBe(4500);
  });

  it("counts what is still wanted, never below zero", () => {
    expect(getPartRequestRemaining({ qty: 3, filled: 1 })).toBe(2);
    expect(getPartRequestRemaining({ qty: 3, filled: 5 })).toBe(0);
  });
});
