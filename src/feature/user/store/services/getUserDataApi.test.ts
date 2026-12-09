import { FieldValue } from "firebase-admin/firestore";
import type { NextApiRequest, NextApiResponse } from "next";
import { beforeEach, describe, expect, it, vi } from "vitest";

const verifyIdToken = vi.fn();
const docGet = vi.fn();
const docSet = vi.fn();
const docUpdate = vi.fn();
const docFor = vi.fn();
const hasPendingSupporter = vi.fn();
const claimPendingSupporter = vi.fn();
const sendWelcomeEmail = vi.fn();

vi.mock("utils/firebase/api/firebase.config", () => ({
  auth: { verifyIdToken: (token: string) => verifyIdToken(token) },
  firestore: {
    collection: () => ({
      doc: (uid: string) => {
        docFor(uid);
        return { get: docGet, set: docSet, update: docUpdate };
      },
    }),
  },
}));

vi.mock("lib/support/supporterGrant", () => ({
  hasPendingSupporter: (email: string) => hasPendingSupporter(email),
  claimPendingSupporter: (uid: string, email: string) => claimPendingSupporter(uid, email),
}));

vi.mock("lib/email/send", () => ({
  sendWelcomeEmail: (args: unknown) => sendWelcomeEmail(args),
}));
vi.mock("lib/email/cooldown", () => ({ todayKey: () => "2026-10-22" }));
vi.mock("lib/email/cooldownStore", () => ({ markCooldown: vi.fn() }));

import handler from "../../../../pages/api/user/getUserData";

const call = async (body: unknown) => {
  const res = {
    statusCode: 0,
    payload: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.payload = payload;
      return this;
    },
    end() {
      return this;
    },
  };
  await handler(
    { method: "POST", body } as NextApiRequest,
    res as unknown as NextApiResponse,
  );
  return res;
};

const existingDoc = (data: object) => ({ exists: true, data: () => data });

describe("POST /api/user/getUserData", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    hasPendingSupporter.mockResolvedValue(false);
    sendWelcomeEmail.mockResolvedValue(undefined);
  });

  it("refuses a request without a token", async () => {
    const res = await call({ user: { uid: "victim" } });

    expect(res.statusCode).toBe(401);
    expect(docFor).not.toHaveBeenCalled();
  });

  it("refuses a token that does not verify", async () => {
    verifyIdToken.mockRejectedValue(new Error("bad token"));

    const res = await call({ idToken: "forged" });

    expect(res.statusCode).toBe(401);
    expect(docFor).not.toHaveBeenCalled();
  });

  it("reads the profile of the token's uid, never one named in the body", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(existingDoc({ displayName: "Riffer", statistics: { points: 5 } }));

    const res = await call({ idToken: "token", user: { uid: "victim" } });

    expect(res.statusCode).toBe(200);
    expect(docFor).toHaveBeenCalledWith("uid-1");
    expect(res.payload).toMatchObject({ userAuth: "uid-1", userInfo: { displayName: "Riffer" } });
    // An existing document is read once.
    expect(docGet).toHaveBeenCalledTimes(1);
  });

  it("still accepts the serialized Firebase user sent by older clients", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(existingDoc({}));

    const res = await call({ user: { uid: "uid-1", stsTokenManager: { accessToken: "legacy" } } });

    expect(verifyIdToken).toHaveBeenCalledWith("legacy");
    expect(res.statusCode).toBe(200);
  });

  it("sends the welcome email to the verified address, not one from the body", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "real@b.c" });
    docGet
      .mockResolvedValueOnce({ exists: false, data: () => undefined })
      .mockResolvedValueOnce(existingDoc({}));

    await call({ idToken: "token", displayName: "NewNick", user: { email: "other@b.c" } });

    expect(docSet).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: "NewNick" }),
    );
    expect(sendWelcomeEmail).toHaveBeenCalledWith(
      expect.objectContaining({ to: "real@b.c" }),
    );
  });

  it("never puts the address on the document other players can read", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "real@b.c" });
    docGet
      .mockResolvedValueOnce({ exists: false, data: () => undefined })
      .mockResolvedValueOnce(existingDoc({ displayName: "NewNick" }));

    await call({ idToken: "token", displayName: "NewNick" });

    expect(docSet.mock.calls[0][0]).not.toHaveProperty("email");
    expect(docUpdate).not.toHaveBeenCalled();
  });

  it("takes the address off an account created before it moved to Auth", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(existingDoc({ displayName: "Riffer", email: "a@b.c" }));

    await call({ idToken: "token" });

    expect(docUpdate).toHaveBeenCalledWith({ email: FieldValue.delete() });
  });

  it("stores the sign-up checkbox on the new account", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet
      .mockResolvedValueOnce({ exists: false, data: () => undefined })
      .mockResolvedValueOnce(
        existingDoc({ emailConsent: { granted: true, source: "signup" } }),
      );

    const res = await call({ idToken: "token", displayName: "NewNick", emailConsent: true });

    expect(docSet).toHaveBeenCalledWith(
      expect.objectContaining({
        emailConsent: expect.objectContaining({ granted: true, source: "signup" }),
      }),
    );
    expect(res.payload).toMatchObject({
      userInfo: { emailConsent: { granted: true, source: "signup" } },
    });
  });

  it("leaves a Google sign-up unanswered, so the in-app prompt asks", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet
      .mockResolvedValueOnce({ exists: false, data: () => undefined })
      .mockResolvedValueOnce(existingDoc({}));

    const res = await call({ idToken: "token" });

    expect(docSet).toHaveBeenCalledWith(
      expect.not.objectContaining({ emailConsent: expect.anything() }),
    );
    expect(res.payload).toMatchObject({ userInfo: { emailConsent: null } });
  });

  it("adds the sign-up answer to a document an auto-login created first", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(existingDoc({ displayName: "Nick" }));

    await call({ idToken: "token", emailConsent: false });

    expect(docUpdate).toHaveBeenCalledWith({
      emailConsent: expect.objectContaining({ granted: false, source: "signup" }),
    });
  });

  it("never overwrites an answer already given", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(
      existingDoc({
        displayName: "Nick",
        emailConsent: { granted: false, source: "prompt" },
      }),
    );

    const res = await call({ idToken: "token", emailConsent: true });

    expect(docUpdate).not.toHaveBeenCalled();
    expect(res.payload).toMatchObject({
      userInfo: { emailConsent: { granted: false, source: "prompt" } },
    });
  });

  it("claims a parked donation only when one is waiting", async () => {
    verifyIdToken.mockResolvedValue({ uid: "uid-1", email: "a@b.c" });
    docGet.mockResolvedValue(existingDoc({}));

    await call({ idToken: "token" });
    expect(claimPendingSupporter).not.toHaveBeenCalled();

    hasPendingSupporter.mockResolvedValue(true);
    await call({ idToken: "token" });
    expect(claimPendingSupporter).toHaveBeenCalledWith("uid-1", "a@b.c");
  });
});
