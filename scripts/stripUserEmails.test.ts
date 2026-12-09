// @vitest-environment node

/**
 * One-off cleanup: removes `email` from every users/{uid} document.
 *
 * Any signed-in player can read user documents (leaderboards, profiles), so an
 * address stored there could be listed by anybody with an account. Addresses
 * now live in Firebase Auth only (src/lib/email/authEmails.ts) and getUserData
 * strips the field on login; this takes it off the accounts that never log in
 * again.
 *
 * Dry run by default — counts what it would remove and how many of those
 * accounts Firebase Auth has no (or a different) address for:
 *   npm run strip-user-emails
 * Then for real:
 *   STRIP_APPLY=1 npm run strip-user-emails
 *
 * Guarded by `--mode stripemails` so a plain `vitest`/`npm run test` skips it.
 * Rerunnable: a second run finds nothing to remove.
 */
import fs from "fs";
import * as admin from "firebase-admin";
import path from "path";
import { describe, it } from "vitest";

const PAGE_SIZE = 300;
const GET_USERS_LIMIT = 100;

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

const isStripMode = (import.meta as any).env?.MODE === "stripemails";
const apply = process.env.STRIP_APPLY === "1";

(isStripMode ? describe : describe.skip)(
  "Strip email from user documents",
  () => {
    it(
      "removes users/{uid}.email",
      async () => {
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
        const writer = firestore.bulkWriter();
        let scanned = 0;
        let withEmail = 0;
        let authDiffers = 0;
        let failed = 0;
        let lastDoc: admin.firestore.QueryDocumentSnapshot | undefined;

        for (;;) {
          let pageQuery = firestore
            .collection("users")
            .orderBy(admin.firestore.FieldPath.documentId())
            .limit(PAGE_SIZE);
          if (lastDoc) pageQuery = pageQuery.startAfter(lastDoc);

          const snapshot = await pageQuery.get();
          if (snapshot.empty) break;

          const carrying = snapshot.docs.filter((doc) => "email" in doc.data());
          scanned += snapshot.size;
          withEmail += carrying.length;

          // Only a report: the field goes either way, but an account whose Auth
          // address is missing or different is worth knowing about before it does.
          for (let i = 0; i < carrying.length; i += GET_USERS_LIMIT) {
            const chunk = carrying.slice(i, i + GET_USERS_LIMIT);
            const { users } = await admin
              .auth()
              .getUsers(chunk.map((doc) => ({ uid: doc.id })));
            const authEmail = new Map(
              users.map((u) => [u.uid, u.email?.trim().toLowerCase() ?? null]),
            );
            for (const doc of chunk) {
              const stored = doc.data().email;
              const normalized =
                typeof stored === "string" ? stored.trim().toLowerCase() : null;
              if (normalized && authEmail.get(doc.id) !== normalized)
                authDiffers++;
            }
          }

          if (apply) {
            for (const doc of carrying) {
              writer
                .update(doc.ref, { email: admin.firestore.FieldValue.delete() })
                .catch((error) => {
                  failed++;
                  console.error(
                    `[strip-user-emails] write failed for ${doc.id}:`,
                    error,
                  );
                });
            }
          }

          lastDoc = snapshot.docs[snapshot.docs.length - 1];
          if (snapshot.size < PAGE_SIZE) break;
        }

        await writer.close();
        console.log(
          `[strip-user-emails] ${apply ? "APPLIED" : "DRY RUN"}: scanned ${scanned} users, ` +
            `${withEmail} carried an email (${authDiffers} with no or a different address in Auth), ` +
            `${apply ? `removed ${withEmail - failed}, failed ${failed}` : "nothing written — rerun with STRIP_APPLY=1"}`,
        );
        if (failed > 0) throw new Error(`${failed} writes failed`);
      },
      30 * 60 * 1000,
    );
  },
);
