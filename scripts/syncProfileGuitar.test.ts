// @vitest-environment node

/**
 * One-off repair: points users/{uid}.selectedGuitar back at the guitar the
 * player actually equipped (arsenal.equippedItemId).
 *
 * Until 2026-12-12 the rack wrote the guitar on its first hook into
 * `selectedGuitar` without touching the equipped item, so a player could equip
 * one guitar and be shown with another — at that other guitar's mint rarity —
 * on the leaderboard, seasonal cards and anywhere else that reads the copy.
 *
 * Only users with an equipped item are touched; a `selectedGuitar` with nothing
 * equipped behind it (picks from before the arsenal) is left as it is.
 *
 *   npm run sync-profile-guitar         — dry run, lists what would change
 *   npm run sync-profile-guitar:apply   — writes it
 *
 * Guarded by `--mode` so a plain `vitest`/`npm run test` skips it.
 */
import fs from 'fs';
import * as admin from 'firebase-admin';
import path from 'path';
import { describe, it } from 'vitest';

import { findEquippedGuitar } from '../src/feature/arsenal/data/equippedGuitar';
import { GUITARS_BY_ID } from '../src/feature/arsenal/data/guitarDefinitions';
import type { ArsenalUserData } from '../src/feature/arsenal/types/arsenal.types';

const PAGE_SIZE = 300;
const TAG = '[sync-profile-guitar]';

const readServiceAccountJson = (): string | undefined => {
  if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
    return process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  }
  for (const file of ['.env.development.local', '.env.local', '.env']) {
    const envPath = path.resolve(__dirname, '..', file);
    if (!fs.existsSync(envPath)) continue;
    for (const line of fs.readFileSync(envPath, 'utf-8').split(/\r?\n/)) {
      if (!line.startsWith('FIREBASE_SERVICE_ACCOUNT_JSON=')) continue;
      let value = line.slice('FIREBASE_SERVICE_ACCOUNT_JSON='.length).trim();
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

/** What equip-guitar would have written for this user's equipped item. */
const expectedProfileGuitar = (arsenal: Partial<ArsenalUserData> | undefined) => {
  const item = findEquippedGuitar(arsenal);
  if (!item) return null;
  return {
    selectedGuitar: GUITARS_BY_ID.get(item.guitarId)?.imageId ?? item.guitarId,
    selectedGuitarYear: item.year ?? null,
    selectedGuitarCountry: item.country ?? null,
  };
};

const mode = (import.meta as any).env?.MODE;
const isDry = mode === 'sync-profile-guitar-dry';
const isApply = mode === 'sync-profile-guitar-apply';

describe.skipIf(!isDry && !isApply)('Sync selectedGuitar with the equipped item', () => {
  it(isApply ? 'writes the equipped guitar back' : 'lists drifted profiles', async () => {
    const serviceAccountJson = readServiceAccountJson();
    if (!serviceAccountJson) {
      throw new Error(
        'FIREBASE_SERVICE_ACCOUNT_JSON not found in process.env or project .env files'
      );
    }
    if (!admin.apps.length) {
      admin.initializeApp({
        credential: admin.credential.cert(JSON.parse(serviceAccountJson)),
      });
    }

    const firestore = admin.firestore();
    const writer = isApply ? firestore.bulkWriter() : null;
    let scanned = 0;
    let drifted = 0;
    let failed = 0;
    let lastDoc: admin.firestore.QueryDocumentSnapshot | undefined;

    for (;;) {
      // Only the fields this needs: a user document carries a lot more.
      let pageQuery = firestore
        .collection('users')
        .select(
          'displayName',
          'selectedGuitar',
          'arsenal.inventory',
          'arsenal.equippedItemId',
          'arsenal.equippedGuitarId'
        )
        .orderBy(admin.firestore.FieldPath.documentId())
        .limit(PAGE_SIZE);
      if (lastDoc) pageQuery = pageQuery.startAfter(lastDoc);

      const snapshot = await pageQuery.get();
      if (snapshot.empty) break;

      for (const doc of snapshot.docs) {
        scanned++;
        const data = doc.data();
        const expected = expectedProfileGuitar(data.arsenal);
        if (!expected || expected.selectedGuitar === data.selectedGuitar) continue;

        drifted++;
        console.log(
          `${TAG} ${doc.id} (${data.displayName ?? '?'}): ${String(
            data.selectedGuitar ?? '—'
          )} → ${String(expected.selectedGuitar)}`
        );
        writer?.update(doc.ref, expected).catch((error) => {
          failed++;
          console.error(`${TAG} write failed for ${doc.id}:`, error);
        });
      }

      lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < PAGE_SIZE) break;
    }

    await writer?.close();
    console.log(
      `${TAG} scanned ${scanned} users, ${drifted} drifted, ${
        isApply ? `updated ${drifted - failed}, failed ${failed}` : 'dry run — nothing written'
      }`
    );
    if (failed > 0) throw new Error(`${failed} writes failed`);
  }, 10 * 60 * 1000);
});
