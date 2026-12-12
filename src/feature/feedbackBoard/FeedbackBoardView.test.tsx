// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { FeedbackBoardView } from "feature/feedbackBoard/FeedbackBoardView";
import type {
  FeedbackThread,
  FeedbackThreadSummary,
} from "feature/feedbackBoard/types/feedbackBoard.types";
import { useSyncExternalStore } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/** A router whose shallow replaces really change the query, as Next's do. */
const nav = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const state = {
    query: {} as Record<string, string>,
    replace: vi.fn(),
    push: vi.fn(),
    listeners,
    set: (query: Record<string, string>) => {
      state.query = query;
      listeners.forEach((listener) => listener());
    },
  };
  return state;
});
vi.mock("next/router", () => ({
  useRouter: () => {
    const query = useSyncExternalStore(
      (listener) => {
        nav.listeners.add(listener);
        return () => nav.listeners.delete(listener);
      },
      () => nav.query,
    );
    return {
      pathname: "/feedback",
      query,
      replace: nav.replace,
      push: nav.push,
    };
  },
}));
vi.mock("store/hooks", () => ({ useAppSelector: () => "me" }));
vi.mock("feature/user/store/userSlice", () => ({ selectUserAuth: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));
// Both draw things that watch the viewport with observers jsdom doesn't have.
vi.mock("components/UI/HeroBanner", () => ({
  HeroBanner: () => null,
  HeroPattern: () => null,
}));
vi.mock("components/EmptyState/EmptyState", () => ({
  EmptyState: ({ title }: { title: string }) => <p>{title}</p>,
}));
vi.mock("components/UserLink/UserLink", () => ({
  UserLink: ({ userName }: { userName: string }) => <span>{userName}</span>,
}));

const api = vi.hoisted(() => ({
  fetchFeedbackBoard: vi.fn(),
  fetchFeedbackThread: vi.fn(),
  toggleFeedbackVote: vi.fn(),
  editFeedbackThread: vi.fn(),
}));
vi.mock(
  "feature/feedbackBoard/services/feedbackBoard.service",
  async (original) => ({ ...(await original<object>()), ...api }),
);
vi.mock("utils/firebase/client/firebase.utils", () => ({ auth: {} }));

const summary = (number: number, title: string): FeedbackThreadSummary => ({
  number,
  title,
  kind: "feedback",
  status: "open",
  closeReason: null,
  author: { uid: `u${number}`, name: "Ann", avatar: null, isOwner: false },
  createdAt: "2026-12-01T10:00:00Z",
  updatedAt: "2026-12-01T10:00:00Z",
  commentCount: 0,
  voteCount: 0,
  discordLikeCount: 0,
  hasMyVote: false,
});
const THREADS = [summary(86, "Split view"), summary(85, "Louder click")];
const thread = (number: number): FeedbackThread => ({
  ...THREADS.find((item) => item.number === number)!,
  body: `Body of ${number}`,
  client: null,
  entries: [],
  editedAt: null,
  discordUrl: null,
  likers: [],
  canClose: false,
  canEdit: false,
  canModerate: false,
});

const setWidth = (wide: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches: wide,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));

const renderBoard = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }>
      <FeedbackBoardView />
    </QueryClientProvider>,
  );

const row = (title: string) =>
  screen.findByRole("link", { name: new RegExp(title) });

/** The titles down the list, top to bottom. */
const order = () => screen.getAllByRole("link").map((link) => link.textContent);

describe("FeedbackBoardView", () => {
  beforeEach(() => {
    nav.query = {};
    nav.push.mockReset();
    nav.replace.mockReset().mockImplementation((url) => {
      if (typeof url === "object") nav.set(url.query);
      return Promise.resolve(true);
    });
    api.fetchFeedbackBoard.mockResolvedValue({
      threads: THREADS,
      counts: { open: 2, closed: 0 },
    });
    api.fetchFeedbackThread.mockImplementation((number: number) =>
      Promise.resolve(thread(number)),
    );
    Element.prototype.scrollIntoView = vi.fn();
    setWidth(true);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("opens a thread beside the list, and the next one without going back", async () => {
    nav.query = { kind: "feedback" };
    renderBoard();

    fireEvent.click(await row("Split view"));
    const panel = await screen.findByRole("region", { name: "#86" });
    expect(await within(panel).findByText("Body of 86")).toBeTruthy();
    expect(nav.query).toEqual({ kind: "feedback", thread: "86" });
    expect((await row("Split view")).getAttribute("aria-current")).toBe("true");

    fireEvent.click(await row("Louder click"));
    expect(await screen.findByText("Body of 85")).toBeTruthy();
    expect(screen.queryByText("Body of 86")).toBeNull();
    expect((await row("Split view")).getAttribute("aria-current")).toBeNull();
  });

  it("closes back to the full list, on the row it came from", async () => {
    nav.query = { thread: "86" };
    renderBoard();

    const splitRow = await row("Split view");
    fireEvent.click(await screen.findByRole("button", { name: "Close panel" }));
    await waitFor(() => expect(screen.queryByRole("region")).toBeNull());
    expect(nav.query).toEqual({});
    expect(document.activeElement).toBe(splitRow);
  });

  it("keeps a half-written comment while another thread is open", async () => {
    nav.query = { thread: "86" };
    renderBoard();

    fireEvent.change(await screen.findByLabelText("Leave a comment"), {
      target: { value: "Half a thought" },
    });
    fireEvent.click(await row("Louder click"));
    await screen.findByText("Body of 85");
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Leave a comment").value,
    ).toBe("");

    fireEvent.click(await row("Split view"));
    await screen.findByText("Body of 86");
    expect(
      screen.getByLabelText<HTMLTextAreaElement>("Leave a comment").value,
    ).toBe("Half a thought");
  });

  it("leaves a Ctrl-click to the browser, for a new tab", async () => {
    renderBoard();
    const link = await row("Split view");
    // jsdom can't follow the link; stop it after the row has had its say.
    let takenOver = true;
    const stop = (event: Event) => {
      takenOver = event.defaultPrevented;
      event.preventDefault();
    };
    window.addEventListener("click", stop);
    fireEvent.click(link, { ctrlKey: true });
    window.removeEventListener("click", stop);

    expect(takenOver).toBe(false);
    expect(nav.replace).not.toHaveBeenCalled();
    expect(link.getAttribute("href")).toBe("/feedback/86");
  });

  it("likes a thread from its row without opening it or moving it", async () => {
    api.toggleFeedbackVote.mockResolvedValue({ voteCount: 1, hasMyVote: true });
    renderBoard();

    const louder = (await row("Louder click")).closest("[data-thread]");
    expect(order()).toEqual(["Split view", "Louder click"]);
    const like = within(louder as HTMLElement).getByRole("button", {
      name: /^Like/,
    });
    fireEvent.click(like);

    await waitFor(() => expect(like.getAttribute("aria-pressed")).toBe("true"));
    expect(api.toggleFeedbackVote).toHaveBeenCalledWith(85);
    expect(nav.replace).not.toHaveBeenCalled();
    // More liked now, but it stays where it was clicked.
    expect(order()).toEqual(["Split view", "Louder click"]);
  });

  it("sorts by date and narrows to the viewer's own threads", async () => {
    api.fetchFeedbackBoard.mockResolvedValue({
      threads: [
        { ...summary(86, "Split view"), voteCount: 4 },
        { ...summary(85, "Louder click"), createdAt: "2026-12-05T10:00:00Z" },
        {
          ...summary(84, "Mine to fix"),
          createdAt: "2026-12-03T10:00:00Z",
          author: { uid: "me", name: "Me", avatar: null, isOwner: false },
        },
      ],
      counts: { open: 3, closed: 0 },
    });
    nav.query = { sort: "newest" };
    renderBoard();

    await row("Split view");
    expect(order()).toEqual(["Louder click", "Mine to fix", "Split view"]);

    fireEvent.click(screen.getByRole("button", { name: /Mine/ }));
    await waitFor(() => expect(order()).toEqual(["Mine to fix"]));
    expect(nav.query).toEqual({ sort: "newest", mine: "1" });
  });

  it("lets the author fix their thread's title and text in place", async () => {
    const mine: FeedbackThread = {
      ...thread(86),
      author: { uid: "me", name: "Me", avatar: null, isOwner: false },
      canEdit: true,
    };
    api.fetchFeedbackThread.mockResolvedValue(mine);
    api.editFeedbackThread.mockResolvedValue({
      ...mine,
      title: "Split view on wide screens",
      body: "Body of 86, now clearer",
      editedAt: "2026-12-11T10:00:00Z",
    });
    nav.query = { thread: "86" };
    renderBoard();

    const panel = await screen.findByRole("region", { name: "#86" });
    fireEvent.keyDown(
      await within(panel).findByRole("button", { name: "More" }),
      { key: "Enter" },
    );
    fireEvent.click(await screen.findByRole("menuitem", { name: "Edit" }));

    const save = within(panel).getByRole("button", { name: "Save" });
    // Nothing changed yet: nothing to save.
    expect(save.hasAttribute("disabled")).toBe(true);
    fireEvent.change(within(panel).getByLabelText("Title"), {
      target: { value: "Split view on wide screens" },
    });
    fireEvent.change(within(panel).getByLabelText("Details"), {
      target: { value: "Body of 86, now clearer " },
    });
    fireEvent.click(save);

    // Once the server answers, the form gives way to the new text.
    expect(await within(panel).findByText("edited")).toBeTruthy();
    expect(api.editFeedbackThread).toHaveBeenCalledWith(86, {
      title: "Split view on wide screens",
      body: "Body of 86, now clearer",
    });
    expect(within(panel).queryByRole("button", { name: "Save" })).toBeNull();
    expect(within(panel).getByText("Body of 86, now clearer")).toBeTruthy();
    expect(
      within(panel).getByRole("heading", {
        name: "Split view on wide screens",
      }),
    ).toBeTruthy();
  });

  it("offers no edit on somebody else's thread", async () => {
    nav.query = { thread: "86" };
    renderBoard();

    const panel = await screen.findByRole("region", { name: "#86" });
    await within(panel).findByText("Body of 86");
    expect(within(panel).queryByRole("button", { name: "More" })).toBeNull();
  });

  it("sends a split-view link opened on a narrow screen to the thread's page", async () => {
    setWidth(false);
    nav.query = { thread: "86" };
    renderBoard();

    await row("Split view");
    expect(nav.replace).toHaveBeenCalledWith("/feedback/86");
    expect(screen.queryByRole("region")).toBeNull();
  });
});
