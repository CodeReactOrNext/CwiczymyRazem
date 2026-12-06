import {
  SUPPORTER_WELCOME_TOKENS,
  TOKENS_PER_DOLLAR,
} from "feature/supporterPanel/constants/supporterPanel.constants";
import type { SupporterSession } from "lib/support/supporterAuth";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Fake Firestore covering exactly what the board does: document refs, one
 * unfiltered collection read, and transactions whose writes apply immediately
 * (nothing here runs concurrently).
 */
const store = new Map<string, Record<string, any>>();
let autoId = 0;

interface Ref {
  __path: string;
  id: string;
}

const ref = (path: string): Ref => ({
  __path: path,
  id: path.split("/").slice(1).join("/"),
});

const snapshot = (path: string) => ({
  id: ref(path).id,
  ref: ref(path),
  exists: store.has(path),
  data: () => store.get(path),
});

const applyPatch = (
  base: Record<string, any>,
  patch: Record<string, any>,
): Record<string, any> => {
  const next = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    next[key] =
      value && typeof value === "object" && "__increment" in value
        ? (next[key] ?? 0) + value.__increment
        : value;
  }
  return next;
};

const write = (target: Ref, value: Record<string, any>) =>
  store.set(target.__path, applyPatch(store.get(target.__path) ?? {}, value));

const collectionApi = (name: string) => ({
  doc: (id?: string) => {
    const docRef = ref(`${name}/${id ?? `auto-${++autoId}`}`);
    return {
      ...docRef,
      get: async () => snapshot(docRef.__path),
      update: async (patch: Record<string, any>) => write(docRef, patch),
    };
  },
  limit: () => ({
    get: async () => ({
      docs: [...store.keys()]
        .filter((path) => path.startsWith(`${name}/`))
        .map((path) => snapshot(path)),
    }),
  }),
});

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: {},
  firestore: {
    collection: (name: string) => collectionApi(name),
    getAll: async (...refs: Ref[]) => refs.map((one) => snapshot(one.__path)),
    runTransaction: async (fn: (tx: any) => Promise<unknown>) =>
      fn({
        get: async (target: Ref) => snapshot(target.__path),
        set: (target: Ref, value: Record<string, any>) => write(target, value),
        update: (target: Ref, patch: Record<string, any>) =>
          write(target, patch),
      }),
  },
}));

vi.mock("firebase-admin/firestore", () => ({
  FieldValue: {
    serverTimestamp: () => new Date("2026-08-28T00:00:00.000Z"),
    increment: (by: number) => ({ __increment: by }),
  },
}));

const { readBoard } = await import("./roadmapBoard");

const session = (
  overrides: Partial<SupporterSession> = {},
): SupporterSession => ({
  uid: "u1",
  supportTotal: 10,
  displayName: "Ola",
  avatar: null,
  isOwner: false,
  ...overrides,
});

/** What a lifetime donation of `usd` leaves a supporter holding. */
const walletOf = (usd: number) =>
  SUPPORTER_WELCOME_TOKENS + usd * TOKENS_PER_DOLLAR;

/** A supporter with a given lifetime donation and a fresh, untouched wallet. */
const seedSupporter = (supportTotal = 10) =>
  store.set("users/u1", { supportTotal, displayName: "Ola", isSupport: true });

beforeEach(() => {
  store.clear();
  autoId = 0;
});

describe("readBoard", () => {
  beforeEach(() => seedSupporter());

  it("reports the wallet the donation bought", async () => {
    const board = await readBoard(session());

    expect(board.wallet.earned).toBe(walletOf(10));
    expect(board.wallet.left).toBe(walletOf(10));
    expect(board.wallet.fromDonation).toBe(10 * TOKENS_PER_DOLLAR);
  });

  it("counts spending against the pile for good", async () => {
    store.set("users/u1", {
      supportTotal: 10,
      isSupport: true,
      supporterTokens: { spent: 40, granted: 0 },
    });

    const board = await readBoard(session());

    expect(board.wallet.spent).toBe(40);
    expect(board.wallet.left).toBe(walletOf(10) - 40);
  });

  it("opens a wallet left over from the monthly era with nothing spent", async () => {
    store.set("users/u1", {
      supportTotal: 10,
      isSupport: true,
      supporterTokens: { period: "1999-01", spent: 99 },
    });

    const board = await readBoard(session());

    expect(board.wallet.spent).toBe(0);
    expect(board.wallet.left).toBe(walletOf(10));
  });
});
