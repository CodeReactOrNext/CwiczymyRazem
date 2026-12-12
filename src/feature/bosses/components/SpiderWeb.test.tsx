// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { SpiderWeb } from "./SpiderWeb";

afterEach(cleanup);

const webOf = (container: HTMLElement) => container.querySelector("g[aria-hidden]");

describe("SpiderWeb", () => {
  it("thins out toward the art's edges behind the spider", () => {
    const { container } = render(
      <svg>
        <SpiderWeb torn={0} fadeEdges />
      </svg>,
    );
    const mask = webOf(container)?.getAttribute("mask");
    expect(mask).toMatch(/^url\(#web-fade-/);
    expect(container.querySelector(`mask${mask?.slice(4, -1)}`)).toBeTruthy();
  });

  it("stays whole where it covers the tab", () => {
    const { container } = render(
      <svg>
        <SpiderWeb torn={0} stroke='#71717a' />
      </svg>,
    );
    expect(webOf(container)?.getAttribute("mask")).toBeNull();
    expect(container.querySelector("mask")).toBeNull();
  });
});
