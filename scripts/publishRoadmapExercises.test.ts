// @vitest-environment node

/**
 * Rerunnable migration: a public roadmap publishes the player's own exercises
 * on its steps, the way the MCP tools do when an assistant saves or publishes
 * one. Roadmaps made public in the app (the visibility switch touches only the
 * roadmap) and the ones written before that rule kept their exercises private,
 * so other players could not open them. This takes every such exercise public.
 *
 * Only exercises by the roadmap's own owner, and only the ones ready to go
 * public (a title, a description and an instruction) — the rest are listed.
 *
 * Dry run: npm run publish-roadmap-exercises
 * Write:   APPLY=1 npm run publish-roadmap-exercises
 * Guarded by `--mode publishexercises` so a plain `vitest`/`npm run test` skips it.
 */
import * as admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { describe, it } from 'vitest';

import { isReadyToPublish } from '../src/feature/communityExercises/utils/isReadyToPublish';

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

const COMMUNITY_PREFIX = 'community-';
const isMode = (import.meta as any).env?.MODE === 'publishexercises';

interface StoredRoadmap {
  userId?: string;
  title?: string;
  visibility?: string;
  phases?: { steps?: { suggestedExerciseId?: string }[] }[];
}

(isMode ? describe : describe.skip)('Publish exercises of public roadmaps', () => {
  it('takes the owners’ private exercises on public roadmaps public', async () => {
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
    const apply = process.env.APPLY === '1';
    const firestore = admin.firestore();

    const roadmaps = await firestore.collection('roadmaps').get();
    // exercise id → the public roadmaps of its author that use it
    const wanted = new Map<string, { owner: string; roadmaps: string[] }>();
    let publicCount = 0;
    for (const doc of roadmaps.docs) {
      const roadmap = doc.data() as StoredRoadmap;
      // Absent visibility: written before the choice existed, always public.
      if (roadmap.visibility === 'private' || !roadmap.userId) continue;
      publicCount++;
      for (const phase of roadmap.phases ?? []) {
        for (const step of phase.steps ?? []) {
          const id = step.suggestedExerciseId ?? '';
          if (!id.startsWith(COMMUNITY_PREFIX)) continue;
          const docId = id.slice(COMMUNITY_PREFIX.length);
          if (!docId || docId.includes('/')) continue;
          const entry = wanted.get(docId) ?? { owner: roadmap.userId, roadmaps: [] };
          const label = roadmap.title ?? doc.id;
          if (!entry.roadmaps.includes(label)) entry.roadmaps.push(label);
          wanted.set(docId, entry);
        }
      }
    }

    const toPublish: { ref: admin.firestore.DocumentReference; row: Record<string, string> }[] = [];
    const skipped: Record<string, string>[] = [];
    let alreadyPublic = 0;
    for (const [docId, entry] of wanted) {
      const ref = firestore.collection('communityExercises').doc(docId);
      const snap = await ref.get();
      const data = snap.data();
      const row = {
        exercise: String(data?.title ?? docId),
        roadmaps: entry.roadmaps.join(' | '),
      };
      if (!data) {
        skipped.push({ ...row, why: 'missing' });
      } else if (data.isPublic === true) {
        alreadyPublic++;
      } else if (data.authorId !== entry.owner) {
        skipped.push({ ...row, why: 'someone else’s exercise' });
      } else if (!isReadyToPublish(data as any)) {
        skipped.push({ ...row, why: 'no description or instruction' });
      } else {
        toPublish.push({ ref, row });
      }
    }

    console.log(
      `[publish-roadmap-exercises] ${roadmaps.size} roadmaps, ${publicCount} public, ` +
        `${wanted.size} exercises on them: ${alreadyPublic} already public, ` +
        `${toPublish.length} to publish, ${skipped.length} skipped${apply ? '' : ' (dry run)'}`
    );
    if (toPublish.length) console.table(toPublish.map((item) => item.row));
    if (skipped.length) console.table(skipped);

    if (!apply) return;
    for (let i = 0; i < toPublish.length; i += 400) {
      const batch = firestore.batch();
      for (const item of toPublish.slice(i, i + 400)) {
        batch.update(item.ref, { isPublic: true });
      }
      await batch.commit();
    }
    console.log(`[publish-roadmap-exercises] published ${toPublish.length}`);
  }, 10 * 60 * 1000);
});
