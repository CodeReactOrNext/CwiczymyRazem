import {
  PlanEngagementError,
  type PlanEngagementErrorCode,
} from "lib/exercisePlans/planEngagement";
import type { NextApiRequest, NextApiResponse } from "next";
import { auth } from "utils/firebase/api/firebase.config";

const STATUS: Record<PlanEngagementErrorCode, number> = {
  BAD_INPUT: 400,
  NOT_FOUND: 404,
  FORBIDDEN: 403,
};

/**
 * One community-plan route: POST only, any signed-in player (from the Firebase
 * id token in the body), a PlanEngagementError answered with its status and
 * code, anything else a 500.
 */
export const planEngagementRoute =
  <T>(
    context: string,
    run: (uid: string, body: Record<string, unknown>) => Promise<T>,
  ) =>
  async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    if (typeof body.idToken !== "string" || !body.idToken) {
      return res.status(401).json({ error: "UNAUTHORIZED" });
    }

    let uid: string;
    try {
      uid = (await auth.verifyIdToken(body.idToken)).uid;
    } catch {
      return res.status(401).json({ error: "UNAUTHORIZED" });
    }

    try {
      return res.status(200).json(await run(uid, body));
    } catch (error) {
      if (error instanceof PlanEngagementError) {
        return res.status(STATUS[error.code]).json({ error: error.code });
      }
      console.error(`exercise-plans/${context} failed`, error);
      return res.status(500).json({ error: "INTERNAL" });
    }
  };
