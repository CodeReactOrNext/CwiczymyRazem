import type { RoadmapBoard } from "feature/supporterPanel/types/supporterPanel.types";
import type { SupporterSession } from "lib/support/supporterAuth";
import { describeWallet, userRef } from "lib/support/tokenWallet";

/**
 * What the supporter panel reads when it opens: the wallet every tab spends.
 *
 * It used to carry the roadmap board of ideas as well. That board was retired
 * on 2026-12-06 in favour of the feedback board (/feedback), open to every
 * player; the ideas and votes already in Firestore (`roadmapIdeas`,
 * `roadmapVotes`) were left where they are, and the tokens spent on them stay
 * spent.
 */
export async function readBoard(
  session: SupporterSession,
): Promise<RoadmapBoard> {
  const user = await userRef(session.uid).get();

  return {
    myUid: session.uid,
    wallet: describeWallet(user.data()),
    isOwner: session.isOwner,
  };
}
