import { normalizeDuelLeague } from "feature/duels/data/duelLeagues";
import type { DuelInvite } from "feature/duels/types/duel.types";
import type { DocumentReference, Transaction } from "firebase-admin/firestore";
import { FieldValue } from "firebase-admin/firestore";
import { getAuthEmail } from "lib/email/authEmails";
import { canSendEmail } from "lib/email/consent";
import {
  EMAIL_COOLDOWNS_COLLECTION,
  type EmailCooldownData,
  isOnEmailCooldown,
} from "lib/email/cooldown";
import { sendDuelChallengeEmail } from "lib/email/send";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * At most one challenge email per player per rolling day (owner, 2026-12-05):
 * anyone may challenge anyone, so without it one player could fill another's
 * inbox. Later challenges still reach the bell in the app.
 */
export const DUEL_CHALLENGE_EMAIL_WINDOW_DAYS = 1;

const HOUR_MS = 60 * 60 * 1000;

export type DuelChallengeEmailOutcome =
  | "sent"
  | "no_target"
  | "no_consent"
  | "cooldown"
  | "failed";

/** The link the email's button opens: the challenge screen on /duels. */
export const duelChallengeEmailUrl = (inviteId: string, baseUrl: string) =>
  `${baseUrl}/duels?invite=${encodeURIComponent(inviteId)}`;

/** Hours the challenge stays open, as the email quotes them — never below one. */
export const duelChallengeHoursLeft = (expiresAt: number, now: number) =>
  Math.max(1, Math.round((expiresAt - now) / HOUR_MS));

/**
 * Emails the player a challenge names, if they agreed to these emails and have
 * not had one in the last day. Runs after the challenge is saved and never
 * throws: a failed email must not take the challenge down with it.
 */
export async function emailDuelChallenge(
  invite: DuelInvite,
  now: number = Date.now(),
): Promise<DuelChallengeEmailOutcome> {
  const toUserId = invite.toUserId;
  if (!toUserId) return "no_target";

  try {
    const userSnap = await firestore.collection("users").doc(toUserId).get();
    const user = userSnap.data();
    if (!canSendEmail(user, "duelChallenges")) return "no_consent";
    const email = await getAuthEmail(toUserId);
    if (!email) return "no_consent";

    // Claim the day's slot first, in a transaction, so two challenges sent at
    // once cannot both pass the check.
    const cooldownRef = firestore
      .collection(EMAIL_COOLDOWNS_COLLECTION)
      .doc(toUserId) as DocumentReference;
    const claim = await firestore.runTransaction(
      async (tx: Transaction): Promise<{ previous: string | null } | null> => {
        const snap = await tx.get(cooldownRef);
        const cooldown = (snap.data() as EmailCooldownData | undefined) ?? null;
        if (
          isOnEmailCooldown(
            cooldown,
            "duel_challenge",
            new Date(now),
            DUEL_CHALLENGE_EMAIL_WINDOW_DAYS,
          )
        ) {
          return null;
        }
        tx.set(
          cooldownRef,
          { duel_challenge: new Date(now).toISOString() },
          { merge: true },
        );
        return { previous: cooldown?.duel_challenge ?? null };
      },
    );
    if (!claim) return "cooldown";

    const baseUrl = process.env.NEXT_PUBLIC_APP_URL ?? "https://riff.quest";
    try {
      await sendDuelChallengeEmail({
        to: email,
        uid: toUserId,
        userName: user?.displayName ?? null,
        fromName: invite.fromName,
        categories: invite.categories,
        league: normalizeDuelLeague(invite.league),
        hoursLeft: duelChallengeHoursLeft(invite.expiresAt, now),
        inviteUrl: duelChallengeEmailUrl(invite.id, baseUrl),
      });
      return "sent";
    } catch (error) {
      // Not sent, so give the slot back for the next challenge.
      await cooldownRef
        .set(
          { duel_challenge: claim.previous ?? FieldValue.delete() },
          { merge: true },
        )
        .catch(() => undefined);
      throw error;
    }
  } catch (error) {
    console.error("[duels] challenge email failed", {
      inviteId: invite.id,
      error,
    });
    return "failed";
  }
}
