// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getSuggestedPartRequestPrice } from "feature/arsenal/data/partRequests";
import type { PartRequest } from "feature/arsenal/types/marketplace.types";
import { afterEach, describe, expect, it, vi } from "vitest";

import { FillPartRequestDialog } from "./FillPartRequestDialog";
import { NewPartRequestDialog } from "./NewPartRequestDialog";
import { PartRequestRow } from "./PartRequestRow";

const request: PartRequest = {
  id: "r1",
  buyerId: "buyer",
  buyerName: "Cookie",
  buyerAvatarUrl: null,
  buyerFrame: 0,
  partId: "enclosure",
  tier: "Unique",
  qty: 3,
  filled: 1,
  price: 1500,
  status: "active",
  createdAt: 1,
};

describe("PartRequestRow", () => {
  afterEach(cleanup);

  const renderRow = (props: Partial<Parameters<typeof PartRequestRow>[0]>) =>
    render(
      <PartRequestRow
        request={request}
        isOwn={false}
        held={0}
        onSell={vi.fn()}
        onCancel={vi.fn()}
        isCancelling={false}
        {...props}
      />,
    );

  it("says who wants how many of what is still open", () => {
    renderRow({});
    expect(screen.getByText(/Cookie · wants 2/)).toBeTruthy();
  });

  it("only lets a player sell what they hold", () => {
    renderRow({ held: 0 });
    expect(
      (screen.getByRole("button", { name: "Sell" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("opens the sale for a player holding the part", () => {
    const onSell = vi.fn();
    renderRow({ held: 2, onSell });
    fireEvent.click(screen.getByRole("button", { name: "Sell" }));
    expect(onSell).toHaveBeenCalled();
  });

  it("gives the buyer a cancel key instead", () => {
    const onCancel = vi.fn();
    renderRow({ isOwn: true, onCancel });
    expect(screen.queryByRole("button", { name: "Sell" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
  });
});

describe("NewPartRequestDialog", () => {
  afterEach(cleanup);

  const renderDialog = (currentFame: number, onConfirm = vi.fn()) => {
    render(
      <NewPartRequestDialog
        isOpen
        currentFame={currentFame}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );
    return {
      price: screen.getByLabelText("Price each") as HTMLInputElement,
      place: screen.getByRole("button", { name: "Place request" }),
      onConfirm,
    };
  };

  it("opens on a Unique Enclosure at the rework price", () => {
    const { price } = renderDialog(100_000);
    expect(price.value).toBe(
      String(getSuggestedPartRequestPrice("enclosure", "Unique")),
    );
  });

  it("reprices when the part changes, and drops a tier the part lacks", () => {
    const { price } = renderDialog(100_000);
    fireEvent.click(screen.getByRole("button", { name: "Screw" }));
    expect(price.value).toBe(
      String(getSuggestedPartRequestPrice("screws", "Standard")),
    );
    expect(screen.queryByRole("button", { name: /Unique/ })).toBeNull();
  });

  it("places the request it shows", () => {
    const { price, place, onConfirm } = renderDialog(100_000);
    fireEvent.change(price, { target: { value: "1200" } });
    fireEvent.click(screen.getByRole("button", { name: "One more" }));
    fireEvent.click(place);
    expect(onConfirm).toHaveBeenCalledWith({
      partId: "enclosure",
      tier: "Unique",
      qty: 2,
      price: 1200,
    });
  });

  it("will not place a request the player cannot pay for", () => {
    const { price, place, onConfirm } = renderDialog(500);
    fireEvent.change(price, { target: { value: "1200" } });
    expect((place as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(place);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("FillPartRequestDialog", () => {
  afterEach(cleanup);

  it("sells no more than the request still wants", () => {
    const onConfirm = vi.fn();
    render(
      <FillPartRequestDialog
        request={request}
        held={5}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );
    const more = screen.getByRole("button", { name: "One more" });
    fireEvent.click(more);
    fireEvent.click(more);
    // The total in the locale the test runs in: 3,000 / 3 000 / 3000.
    expect(screen.getByText(/^3\D?000$/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Sell 2" }));
    expect(onConfirm).toHaveBeenCalledWith(2);
  });

  it("sells no more than the player holds", () => {
    const onConfirm = vi.fn();
    render(
      <FillPartRequestDialog
        request={request}
        held={1}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );
    expect(screen.queryByRole("button", { name: "One more" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Sell 1" }));
    expect(onConfirm).toHaveBeenCalledWith(1);
  });
});
