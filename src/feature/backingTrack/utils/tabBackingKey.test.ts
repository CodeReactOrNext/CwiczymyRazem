import { describe, expect, it } from "vitest";

import { tabBackingKey } from "./tabBackingKey";

describe("tabBackingKey", () => {
  it("keys a tab's recording by its file, apart from any song", () => {
    expect(tabBackingKey("gp_1732_ab12")).toBe("tab_gp_1732_ab12");
    expect(tabBackingKey("1732883-x9.k/2")).toBe("tab_1732883-x9_k_2");
  });
});
