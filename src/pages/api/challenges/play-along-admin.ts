import type { ChallengePlayAlong } from "feature/challenges/types/challenge.types";
import {
  MAX_NUDGE_MS,
  nudgePlayAlongStart,
} from "feature/challenges/utils/playAlongSync";
import {
  mayEditPlayAlong,
  preparePlayAlong,
  updateSongPlayAlong,
} from "lib/challenges/playAlongServer";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "utils/firebase/api/firebase.config";

/**
 * The same play-along edits as /admin/challenges, made from the board itself
 * or from inside a run: link a song, unlink it, or move its start by a few
 * milliseconds. Signed in as an account on the owner's list or with the
 * admin role (feature/challenges/utils/playAlongEditors) — no password.
 */
export default async function handler(
  req: NextApiRequest,
  res: NextApiResponse,
) {
  if (req.method !== "POST")
    return res.status(405).json({ error: "Method not allowed" });

  const { idToken, action, challengeId, songId, playAlong, deltaMs } =
    req.body ?? {};
  if (typeof idToken !== "string" || !idToken)
    return res.status(401).json({ error: "Unauthorized" });
  if (
    typeof challengeId !== "string" ||
    !/^\d{4}-\d{2}$/.test(challengeId) ||
    typeof songId !== "string"
  ) {
    return res.status(400).json({ error: "Bad request" });
  }

  let userId: string;
  try {
    userId = (await auth.verifyIdToken(idToken)).uid;
  } catch {
    return res.status(401).json({ error: "Unauthorized" });
  }

  let update: (
    current: ChallengePlayAlong | undefined,
  ) => ChallengePlayAlong | null;
  if (action === "save") {
    const prepared = preparePlayAlong(playAlong, {
      draft: playAlong?.draft === true,
    });
    if ("error" in prepared)
      return res.status(400).json({ error: prepared.error });
    update = () => prepared.playAlong;
  } else if (action === "clear") {
    update = () => null;
  } else if (action === "nudge") {
    const delta = Number(deltaMs);
    if (
      !Number.isFinite(delta) ||
      delta === 0 ||
      Math.abs(delta) > MAX_NUDGE_MS
    ) {
      return res.status(400).json({ error: "Bad nudge" });
    }
    update = (current) => {
      if (!current) throw new Error("not_found");
      return { ...nudgePlayAlongStart(current, delta), updatedAt: Date.now() };
    };
  } else {
    return res.status(400).json({ error: "Unknown action" });
  }

  try {
    if (!(await mayEditPlayAlong(userId)))
      return res.status(403).json({ error: "Forbidden" });
    const songs = await updateSongPlayAlong(challengeId, songId, update);
    return res.status(200).json({ songs });
  } catch (error) {
    if (error instanceof Error && error.message === "not_found") {
      return res.status(404).json({ error: "No such play along" });
    }
    console.error("play-along-admin", error);
    return res.status(500).json({ error: "Internal error" });
  }
}
