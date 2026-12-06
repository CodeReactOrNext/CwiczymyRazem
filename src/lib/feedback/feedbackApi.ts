import type { FeedbackErrorCode } from "feature/feedbackBoard/types/feedbackBoard.types";
import { FeedbackError } from "lib/feedback/feedbackBoard";
import { type PlayerSession, requirePlayer } from "lib/support/supporterAuth";
import type { NextApiRequest, NextApiResponse } from "next";

const STATUS: Record<FeedbackErrorCode, number> = {
  UNAUTHORIZED: 401,
  BAD_INPUT: 400,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  LIMIT: 429,
};

/**
 * One feedback-board route: POST-only, any signed-in player (resolved from the
 * Firebase id token in the body, the way the supporter routes do it), a
 * FeedbackError mapped to its status with the code as `error`, anything else
 * a 500.
 */
export const feedbackRoute =
  <T>(
    context: string,
    run: (session: PlayerSession, body: Record<string, unknown>) => Promise<T>,
  ) =>
  async (req: NextApiRequest, res: NextApiResponse) => {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      return res.status(405).json({ error: "Method not allowed" });
    }

    const auth = await requirePlayer(req);
    if (!auth.ok) return res.status(401).json({ error: "UNAUTHORIZED" });

    try {
      const body = (req.body ?? {}) as Record<string, unknown>;
      return res.status(200).json(await run(auth.session, body));
    } catch (error) {
      if (error instanceof FeedbackError) {
        return res.status(STATUS[error.code]).json({ error: error.code });
      }
      console.error(`feedback/${context} failed`, error);
      return res.status(500).json({ error: "INTERNAL" });
    }
  };
