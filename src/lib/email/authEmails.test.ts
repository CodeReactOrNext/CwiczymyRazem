import { beforeEach, describe, expect, it, vi } from "vitest";

const authUsers = new Map<string, { uid: string; email?: string }>();
const getUsersCalls: number[] = [];

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: {
    getUsers: async (identifiers: { uid: string }[]) => {
      getUsersCalls.push(identifiers.length);
      return {
        users: identifiers.map(({ uid }) => authUsers.get(uid)).filter(Boolean),
        notFound: [],
      };
    },
    getUser: async (uid: string) => {
      const user = authUsers.get(uid);
      if (!user)
        throw Object.assign(new Error("missing"), {
          code: "auth/user-not-found",
        });
      return user;
    },
    getUserByEmail: async (email: string) => {
      const user = [...authUsers.values()].find((u) => u.email === email);
      if (!user)
        throw Object.assign(new Error("missing"), {
          code: "auth/user-not-found",
        });
      return user;
    },
  },
}));

const { findUidByEmail, getAuthEmail, getAuthEmails } =
  await import("./authEmails");

beforeEach(() => {
  authUsers.clear();
  getUsersCalls.length = 0;
});

describe("getAuthEmails", () => {
  it("maps each account to its address and skips the ones without", async () => {
    authUsers.set("u1", { uid: "u1", email: "ola@gmail.com" });
    authUsers.set("u2", { uid: "u2" });

    const emails = await getAuthEmails(["u1", "u2", "ghost"]);

    expect([...emails]).toEqual([["u1", "ola@gmail.com"]]);
  });

  it("asks Auth in batches of at most 100", async () => {
    const uids = Array.from({ length: 250 }, (_, i) => `u${i}`);
    uids.forEach((uid) => authUsers.set(uid, { uid, email: `${uid}@x.com` }));

    const emails = await getAuthEmails([...uids, "u0"]);

    expect(emails.size).toBe(250);
    expect(getUsersCalls).toEqual([100, 100, 50]);
  });

  it("makes no call for an empty list", async () => {
    expect((await getAuthEmails([])).size).toBe(0);
    expect(getUsersCalls).toEqual([]);
  });
});

describe("getAuthEmail", () => {
  it("returns null for an unknown account instead of throwing", async () => {
    expect(await getAuthEmail("ghost")).toBeNull();
  });
});

describe("findUidByEmail", () => {
  it("finds the account behind an address, or nobody", async () => {
    authUsers.set("u1", { uid: "u1", email: "ola@gmail.com" });

    expect(await findUidByEmail("ola@gmail.com")).toBe("u1");
    expect(await findUidByEmail("nobody@gmail.com")).toBeNull();
  });
});
