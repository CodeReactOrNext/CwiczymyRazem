// @vitest-environment node

/**
 * One-off backfill: copies the accuracy of song-tab runs onto the songs.
 *
 * Until the fix that came with this script, a scored run of a song's tab was
 * only kept in the run history (users/{uid}/exerciseRuns/song-{songId}/runs)
 * and never reached users/{uid}/songProgress/{songId}, so the song list showed
 * "not played" under Backing track for songs that had been played with the mic.
 * This sets `bestAccuracy` (never lowers one) and, where missing,
 * `lastAccuracy` from the runs still kept — the last 30 per song.
 *
 * Dry-run by default — only prints what it would write. Set BACKFILL_WRITE=1
 * to actually write.
 *
 * Run with: npm run backfill-song-accuracy
 * Guarded by `--mode backfill-song-accuracy` so a plain `vitest`/`npm run test` skips it.
 */
import * as admin from 'firebase-admin';
import fs from 'fs';
import path from 'path';
import { describe, it } from 'vitest';

const PAGE_SIZE = 300;
const SONG_RUNS_PREFIX = 'song-';

// Vitest only auto-loads .env files matching its mode, so fall back to the
// project env files Next.js uses in dev.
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

const isBackfillMode = (import.meta as any).env?.MODE === 'backfill-song-accuracy';

(isBackfillMode ? describe : describe.skip)('Backfill song accuracy', () => {
  it('copies the best run accuracy of each song tab onto the song', async () => {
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
    const isWriteRun = process.env.BACKFILL_WRITE === '1';

    let usersScanned = 0;
    let songsWithRuns = 0;
    let alreadyCurrent = 0;
    const updates: {
      ref: admin.firestore.DocumentReference;
      userId: string;
      songId: string;
      data: { songId: string; bestAccuracy: number; lastAccuracy?: number };
      previousBest: number | null;
      runs: number;
    }[] = [];

    let lastDoc: admin.firestore.QueryDocumentSnapshot | undefined;
    for (;;) {
      let pageQuery = firestore
        .collection('users')
        .orderBy(admin.firestore.FieldPath.documentId())
        .select()
        .limit(PAGE_SIZE);
      if (lastDoc) pageQuery = pageQuery.startAfter(lastDoc);

      const snapshot = await pageQuery.get();
      if (snapshot.empty) break;

      for (const userDoc of snapshot.docs) {
        usersScanned++;
        const userId = userDoc.id;
        // The run docs sit under exercise ids that are not documents of their
        // own, so they are listed rather than queried.
        const exerciseRefs = await userDoc.ref.collection('exerciseRuns').listDocuments();

        for (const exerciseRef of exerciseRefs) {
          if (!exerciseRef.id.startsWith(SONG_RUNS_PREFIX)) continue;
          const songId = exerciseRef.id.slice(SONG_RUNS_PREFIX.length);

          const runsSnapshot = await exerciseRef.collection('runs').get();
          const runs = runsSnapshot.docs
            .map((run) => run.data())
            .filter((run) => typeof run.accuracy === 'number' && run.accuracy > 0);
          if (runs.length === 0) continue;
          songsWithRuns++;

          const millisOf = (run: admin.firestore.DocumentData): number =>
            typeof run.createdAt?.toMillis === 'function'
              ? run.createdAt.toMillis()
              : typeof run.createdAt === 'number'
                ? run.createdAt
                : 0;
          const best = Math.max(...runs.map((run) => run.accuracy as number));
          const latest = runs.reduce((a, b) => (millisOf(b) > millisOf(a) ? b : a));

          const progressRef = userDoc.ref.collection('songProgress').doc(songId);
          const progress = (await progressRef.get()).data();
          const previousBest: number | null =
            typeof progress?.bestAccuracy === 'number' ? progress.bestAccuracy : null;
          const hasLast = typeof progress?.lastAccuracy === 'number';

          if (previousBest !== null && previousBest >= best && hasLast) {
            alreadyCurrent++;
            continue;
          }

          updates.push({
            ref: progressRef,
            userId,
            songId,
            data: {
              songId,
              bestAccuracy: previousBest === null ? best : Math.max(previousBest, best),
              ...(!hasLast && { lastAccuracy: latest.accuracy as number }),
            },
            previousBest,
            runs: runs.length,
          });
        }
      }

      lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < PAGE_SIZE) break;
    }

    console.log(`[backfill-song-accuracy] ${updates.length} song(s) to update:`);
    for (const update of updates) {
      console.log(
        `  - user ${update.userId} song ${update.songId}: best ${update.previousBest ?? '—'} → ` +
          `${update.data.bestAccuracy}% (${update.runs} run(s))`
      );
    }

    if (isWriteRun) {
      const writer = firestore.bulkWriter();
      let failed = 0;
      for (const update of updates) {
        writer.set(update.ref, update.data, { merge: true }).catch((error) => {
          failed++;
          console.error(`[backfill-song-accuracy] write failed for ${update.ref.path}:`, error);
        });
      }
      await writer.close();
      console.log(`[backfill-song-accuracy] wrote ${updates.length - failed}, ${failed} failed`);
      if (failed > 0) throw new Error(`${failed} writes failed`);
    } else {
      console.log('[backfill-song-accuracy] DRY RUN — set BACKFILL_WRITE=1 to actually write.');
    }

    console.log(
      `[backfill-song-accuracy] usersScanned=${usersScanned} songsWithRuns=${songsWithRuns} ` +
        `toUpdate=${updates.length} alreadyCurrent=${alreadyCurrent}`
    );
  }, 30 * 60 * 1000);
});
