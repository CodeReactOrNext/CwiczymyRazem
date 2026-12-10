// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("hooks/useTranslation", () => {
  const t = (key: string, values?: Record<string, unknown>) =>
    values ? `${key} ${Object.values(values).join("|")}` : key;
  return { useTranslation: () => ({ t }) };
});

import { VoterStack } from "./VoterStack";

const voters = ["Apoth", "Cookie", "Erric", "Dave", "Mia"].map((name, i) => ({
  id: `u${i}`,
  name,
}));

afterEach(cleanup);

describe("VoterStack", () => {
  it("draws nothing without votes", () => {
    const { container } = render(<VoterStack voters={[]} />);
    expect(container.innerHTML).toBe("");
  });

  it("folds the faces past the limit into +N", () => {
    render(<VoterStack voters={voters} max={3} />);
    expect(screen.getByText("+2")).toBeTruthy();
  });

  it("lists everybody by name on a click, each leading to the profile", () => {
    render(<VoterStack voters={voters} currentUserId='u0' max={3} />);
    fireEvent.keyDown(screen.getByRole("button"), { key: "Enter" });

    const items = screen.getAllByRole("menuitem");
    expect(items).toHaveLength(5);
    expect(items[0].textContent).toContain("voters.you");
    expect(items[4].textContent).toContain("Mia");
    expect(items[4].getAttribute("href")).toBe("/user/u4");
  });
});
