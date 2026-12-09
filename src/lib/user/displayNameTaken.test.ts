// Lives outside src/pages: every file there is a route to the Pages Router.
import type { NextApiRequest, NextApiResponse } from "next";
import { describe, expect, it, vi } from "vitest";

const where = vi.fn();
vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: {
    collection: () => ({
      where: (...args: unknown[]) => {
        where(...args);
        return {
          limit: () => ({ get: async () => ({ empty: args[2] !== "taken-name" }) }),
        };
      },
    }),
  },
}));

const { default: handler } = await import("src/pages/api/user/display-name-taken");

const call = async (method: string, name?: unknown) => {
  const res = { statusCode: 0, body: undefined as unknown };
  const response = {
    status: (code: number) => {
      res.statusCode = code;
      return { json: (body: unknown) => void (res.body = body) };
    },
  } as unknown as NextApiResponse;
  await handler({ method, query: { name } } as unknown as NextApiRequest, response);
  return res;
};

describe("/api/user/display-name-taken", () => {
  it("answers whether the name is in use, and nothing else", async () => {
    expect(await call("GET", "taken-name")).toEqual({ statusCode: 200, body: { taken: true } });
    expect(await call("GET", "free-name")).toEqual({ statusCode: 200, body: { taken: false } });
    expect(where).toHaveBeenCalledWith("displayName", "==", "free-name");
  });

  it("rejects a missing, oversized or repeated name and other methods", async () => {
    expect((await call("GET")).statusCode).toBe(400);
    expect((await call("GET", "x".repeat(65))).statusCode).toBe(400);
    expect((await call("GET", ["a", "b"])).statusCode).toBe(400);
    expect((await call("POST", "a")).statusCode).toBe(405);
  });
});
