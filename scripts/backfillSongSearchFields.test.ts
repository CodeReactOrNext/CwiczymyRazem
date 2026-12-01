// @vitest-environment node

/**
 * One-off backfill: writes `search_words` and `match_key` on every library
 * song (see src/feature/songs/utils/songSearchFields.ts).
 *
 * New songs get both fields when they are added; songs added before that are
 * invisible to the word search ("sandman" → "Enter Sandman") and to the
 * duplicate check by match_key until this runs. Rerunnable: songs whose
 * fields are already current are skipped.
 *
 * Also prints the groups of songs that already share a match_key — likely
 * duplicates to merge by hand. It never merges or deletes anything.
 *
 * Dry-run by default — only prints what it would write. Set BACKFILL_WRITE=1
 * to actually write. Cost: one read per song, one write per changed song.
 *
 * Run with: npm run backfill-song-search
 * Guarded by `--mode backfill-song-search` so a plain `vitest`/`npm run test` skips it.
 */
import { songSearchFields } from 'feature/songs/utils/songSearchFields';
import * as admin from 'firebase-admin';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { describe, it } from 'vitest';

const PAGE_SIZE = 500;
const BATCH_SIZE = 400;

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

// Vitest does not pass this worker's console through to the terminal, so the
// report goes to a file too; its path is the last thing printed.
const REPORT_PATH = path.join(os.tmpdir(), 'backfill-song-search-report.txt');

const sameWords = (a: unknown, b: string[]) =>
  Array.isArray(a) && a.length === b.length && a.every((word, i) => word === b[i]);

const isBackfillMode = (import.meta as any).env?.MODE === 'backfill-song-search';

(isBackfillMode ? describe : describe.skip)('Backfill song search fields', () => {
  it('writes search_words and match_key on every song', async () => {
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
    fs.writeFileSync(REPORT_PATH, '');
    const report = (line: string) => {
      fs.appendFileSync(REPORT_PATH, `${line}
`);
      console.log(line);
    };

    let scanned = 0;
    let alreadyCurrent = 0;
    let searchWordsTotal = 0;
    const updates: {
      ref: admin.firestore.DocumentReference;
      label: string;
      data: ReturnType<typeof songSearchFields>;
    }[] = [];
    const byMatchKey = new Map<string, string[]>();

    let lastDoc: admin.firestore.QueryDocumentSnapshot | undefined;
    for (;;) {
      let pageQuery = firestore
        .collection('songs')
        .orderBy(admin.firestore.FieldPath.documentId())
        .select('title', 'artist', 'search_words', 'match_key')
        .limit(PAGE_SIZE);
      if (lastDoc) pageQuery = pageQuery.startAfter(lastDoc);

      const snapshot = await pageQuery.get();
      if (snapshot.empty) break;

      for (const songDoc of snapshot.docs) {
        scanned++;
        const { title = '', artist = '', search_words, match_key } = songDoc.data();
        const fields = songSearchFields(String(title), String(artist));
        searchWordsTotal += fields.search_words.length;

        const label = `${artist} — ${title} (${songDoc.id})`;
        byMatchKey.set(fields.match_key, [...(byMatchKey.get(fields.match_key) ?? []), label]);

        if (match_key === fields.match_key && sameWords(search_words, fields.search_words)) {
          alreadyCurrent++;
          continue;
        }
        updates.push({ ref: songDoc.ref, label, data: fields });
      }

      lastDoc = snapshot.docs[snapshot.docs.length - 1];
      if (snapshot.size < PAGE_SIZE) break;
    }

    const duplicateGroups = [...byMatchKey.entries()].filter(([, songs]) => songs.length > 1);

    report(`\nSongs scanned: ${scanned}`);
    report(`Already current: ${alreadyCurrent}`);
    report(`To update: ${updates.length}`);
    report(
      `Average search_words per song: ${scanned ? (searchWordsTotal / scanned).toFixed(1) : 0}`
    );
    report(`Cost of this run: ${scanned} reads, ${isWriteRun ? updates.length : 0} writes`);

    report('\nSample updates:');
    for (const update of updates.slice(0, 5)) {
      report(`  ${update.label}`);
      report(`    match_key: ${update.data.match_key}`);
      report(`    search_words: ${update.data.search_words.slice(0, 12).join(', ')}…`);
    }

    report(`\nSongs sharing a match_key (likely duplicates): ${duplicateGroups.length} groups`);
    for (const [key, songs] of duplicateGroups) {
      report(`  ${key}`);
      for (const song of songs) report(`    ${song}`);
    }

    if (!isWriteRun) {
      report('\nDry run — nothing written. Set BACKFILL_WRITE=1 to write.');
      return;
    }

    for (let i = 0; i < updates.length; i += BATCH_SIZE) {
      const batch = firestore.batch();
      for (const update of updates.slice(i, i + BATCH_SIZE)) {
        batch.update(update.ref, update.data);
      }
      await batch.commit();
      report(`Written ${Math.min(i + BATCH_SIZE, updates.length)} / ${updates.length}`);
    }
    report('\nDone.');
  }, 30 * 60 * 1000);
});
