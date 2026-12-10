// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TRAIT_DEFINITIONS } from "../../data/traits";
import type { MergeTraitChoice } from "../../types/arsenal.types";
import { MergeTraitsDialog } from "./MergeTraitsDialog";

afterEach(cleanup);

const [a, b, c] = TRAIT_DEFINITIONS.filter((t) => t.kind === "guitar");

const renderDialog = (choice: MergeTraitChoice) => {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <MergeTraitsDialog
      itemName='Tidecaster'
      offer={{ targetId: "best", gain: 6, levelBefore: 10, levelAfter: 16 }}
      choice={choice}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
};

const merge = () =>
  screen.getByRole("button", { name: /Merge · \+6 lvl/ }) as HTMLButtonElement;

describe("MergeTraitsDialog", () => {
  const one: MergeTraitChoice = {
    slots: 1,
    options: [
      { itemId: "best", trait: { id: a.id, value: 4 } },
      { itemId: "dupe", trait: { id: b.id, value: 9 } },
    ],
  };

  it("starts on the trait the best copy already has", () => {
    const { onConfirm } = renderDialog(one);
    fireEvent.click(merge());
    expect(onConfirm).toHaveBeenCalledWith([{ itemId: "best", traitId: a.id }]);
  });

  it("keeps the duplicate's trait instead when that one is picked", () => {
    const { onConfirm } = renderDialog(one);
    fireEvent.click(screen.getAllByRole("radio")[1]);
    fireEvent.click(merge());
    expect(onConfirm).toHaveBeenCalledWith([{ itemId: "dupe", traitId: b.id }]);
  });

  it("merges nothing on cancel", () => {
    const { onConfirm, onCancel } = renderDialog(one);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("waits until every place is filled", () => {
    const { onConfirm } = renderDialog({
      slots: 2,
      options: [
        { itemId: "best", trait: { id: a.id, value: 4 } },
        { itemId: "best", trait: { id: b.id, value: 4 } },
        { itemId: "dupe", trait: { id: c.id, value: 4 } },
      ],
    });
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]);
    expect(merge().disabled).toBe(true);
    fireEvent.click(boxes[2]);
    fireEvent.click(merge());
    expect(onConfirm).toHaveBeenCalledWith([
      { itemId: "best", traitId: b.id },
      { itemId: "dupe", traitId: c.id },
    ]);
  });
});
