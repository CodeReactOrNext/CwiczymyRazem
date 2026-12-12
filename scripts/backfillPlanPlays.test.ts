// @vitest-environment node

/**
 * Rerunnable recount: the plays of every published plan, from its session logs.
 *
 * Plays are counted live since the Community list got its ranking (the report
 * route, lib/exercisePlans/planEngagement). Everything played before that only
 * exists in `logs`, which carry the plan's id — this counts it by the same
 * rules (scored sessions, not the author's, one per player per day), writes
 * `stats.plays` on the plan and marks each of those players as having played
 * it, so they can rate it. Views cannot be recounted: they were never logged.
 *
 * The logs also hold every play counted live, so running it again only puts
 * the same numbers back.
 *
 * Run with: npm run backfill-plan-plays
 * Guarded by `--mode backfill-plan-plays` so a plain `vitest`/`npm run test` skips it.
 */
import fs from "fs";
import * as admin from "firebase-admin";
import path from "path";
import { describe, it } from "vitest";

import { countPlanPlays } from "../src/lib/exercisePlans/planPlaysBackfill";

// Vitest only auto-loads .env files matching its mode, so fall back to the
// project env files Next.js uses in dev.
const readServiceAccountJson = (): string | undefined => {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  }
  for (const file of [".env.development.local", ".env.local", ".env"]) {
    const envPath = path.resolve(__dirname, "..", file);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, "utf-8").split(/\r?\n/)) {
      if (!line.startsWith("FIREBASE_SERVICE_ACCOUNT_JSON=")) continue;
      let value = line.slice("FIREBASE_SERVICE_ACCOUNT_JSON=".length).trim();
      if (
        (value.startsWith("'") && value.endsWith("'")) ||
        (value.startsWith('"') && value.endsWith('"'))
      ) {
        value = value.slice(1, -1);
      }
      if (value) return value;
    }
  }
  return undefined;
};

const isBackfillMode = (import.meta as any).env?.MODE === "backfill-plan-plays";

(isBackfillMode ? describe : describe.skip)("Backfill community plan plays", () => {
  it("writes stats.plays and players/{uid} for every published plan", async () => {
    const serviceAccountJson = readServiceAccountJson();
    if (!serviceAccountJson) {
      throw new Error(
        "FIREBASE_SERVICE_ACCOUNT_JSON not found in process.env or project .env files",
      );
    }
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(JSON.parse(serviceAccountJson)),
      });
    }
    const firestore = admin.firestore();

    const plans = await firestore
      .collection("exercisePlans")
      .where("isPublic", "==", true)
      .get();

    const summary: Record<string, { plays: number; players: number }> = {};

    for (const planDoc of plans.docs) {
      const authorId = String(planDoc.get("userId") ?? "");
      const logs = await firestore
        .collection("logs")
        .where("planId", "==", planDoc.id)
        .select("uid", "timestamp", "points")
        .get();

      const { plays, players } = countPlanPlays(
        logs.docs.map((log) => log.data()),
        authorId,
      );

      await planDoc.ref.update({ "stats.plays": plays });
      // A batch holds 500 writes at most.
      const entries = Object.entries(players);
      for (let i = 0; i < entries.length; i += 400) {
        const batch = firestore.batch();
        for (const [uid, lastPlayDay] of entries.slice(i, i + 400)) {
          batch.set(
            planDoc.ref.collection("players").doc(uid),
            { played: true, lastPlayDay },
            { merge: true },
          );
        }
        await batch.commit();
      }

      summary[String(planDoc.get("title") ?? planDoc.id).slice(0, 40)] = {
        plays,
        players: Object.keys(players).length,
      };
    }

    console.log(`[backfill-plan-plays] recounted ${plans.size} published plans`);
    console.table(summary);
  }, 10 * 60 * 1000);
});
