/**
 * Someone who has burned tokens on a board item, and how much they put in.
 *
 * Built on read from the vote ledger rather than stored on the item, so a name
 * or an avatar that changed since the vote shows as it is now, and the votes
 * cast before anyone thought to display them are still attributable.
 */
export interface Backer {
  uid: string;
  name: string;
  avatar: string | null;
  /** Weight behind the item — never more than the per-item cap. */
  weight: number;
}

/** The signed-in supporter's wallet: a lifetime pile, not a monthly one. */
export interface SupporterWallet {
  /** Lifetime USD donated through Buy Me a Coffee — 0 for a hand-marked supporter. */
  supportTotal: number;
  /** What the donations alone are worth, before the badge and any grant. */
  fromDonation: number;
  /** Everything the wallet has ever held: welcome tokens, donations, grants. */
  earned: number;
  /** Extra tokens handed out by hand, kept for good like the rest. */
  granted: number;
  /** Lifetime tokens spent. */
  spent: number;
  left: number;
}

/**
 * What the supporter panel loads first: the wallet every tab spends, and who
 * is reading. Named for the roadmap board of ideas it used to carry too; that
 * board moved to /feedback (see lib/support/roadmapBoard).
 */
export interface RoadmapBoard {
  myUid: string;
  wallet: SupporterWallet;
  isOwner: boolean;
}
