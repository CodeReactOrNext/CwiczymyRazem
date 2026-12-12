// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const router = vi.hoisted(() => ({
  query: {} as Record<string, string>,
  replace: vi.fn(),
}));

vi.mock("next/router", () => ({ useRouter: () => router }));
vi.mock("../../hooks/useMarketplace", () => ({
  useMarketplace: () => ({ data: [{}, {}, {}], isLoading: false }),
  useBuyItem: () => ({ mutate: vi.fn(), isPending: false }),
  useCancelListing: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock("../../hooks/usePartRequests", () => ({
  usePartRequests: () => ({ data: [{}, {}], isLoading: false }),
}));
vi.mock("./MarketListingCard", () => ({
  MarketListingCard: () => <div>listing-card</div>,
}));
vi.mock("./PartRequestsSection", () => ({
  PartRequestsSection: () => <div>requests-room</div>,
}));
vi.mock("../../hooks/useArsenalData", () => ({
  useArsenalData: () => ({ data: undefined }),
}));
vi.mock("store/hooks", () => ({ useAppSelector: () => undefined }));

import { MarketplaceView } from "./MarketplaceView";

describe("MarketplaceView tabs", () => {
  beforeEach(() => {
    router.query = { tab: "market" };
    router.replace.mockClear();
  });
  afterEach(cleanup);

  it("opens on the listings, with a count on each tab", () => {
    render(<MarketplaceView />);
    expect(
      screen.getByRole("button", { name: "For sale 3" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByRole("button", { name: "Part requests 2" })).toBeTruthy();
    expect(screen.queryByText("requests-room")).toBeNull();
  });

  it("opens the requests when the link asks for them", () => {
    router.query = { tab: "market", market: "requests" };
    render(<MarketplaceView />);
    expect(screen.getByText("requests-room")).toBeTruthy();
  });

  it("keeps the picked tab in the URL, next to the Arsenal tab", () => {
    render(<MarketplaceView />);
    fireEvent.click(screen.getByRole("button", { name: "Part requests 2" }));
    expect(router.replace).toHaveBeenCalledWith(
      { query: { tab: "market", market: "requests" } },
      undefined,
      { shallow: true },
    );
  });

  it("drops the parameter on the way back to the listings", () => {
    router.query = { tab: "market", market: "requests" };
    render(<MarketplaceView />);
    fireEvent.click(screen.getByRole("button", { name: "For sale 3" }));
    expect(router.replace).toHaveBeenCalledWith(
      { query: { tab: "market" } },
      undefined,
      { shallow: true },
    );
  });
});
