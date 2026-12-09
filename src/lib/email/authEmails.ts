import { auth } from "utils/firebase/api/firebase.config";

/**
 * Players' email addresses live in Firebase Auth only — never on the user
 * document. `users/{uid}` is readable by every signed-in player (leaderboards,
 * profiles, tooltips), and Firestore rules cannot hide a single field, so an
 * address stored there is an address anybody with an account can list.
 *
 * Server code that needs to mail someone, or match a donation to an account,
 * asks Auth through these helpers instead.
 */

/** `auth.getUsers` accepts at most 100 identifiers per call. */
const GET_USERS_LIMIT = 100;

/** uid → address for every given account that has one. Unknown uids are skipped. */
export async function getAuthEmails(
  uids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(uids.filter(Boolean))];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += GET_USERS_LIMIT) {
    chunks.push(unique.slice(i, i + GET_USERS_LIMIT));
  }

  const results = await Promise.all(
    chunks.map((chunk) => auth.getUsers(chunk.map((uid) => ({ uid })))),
  );

  const emails = new Map<string, string>();
  for (const { users } of results) {
    for (const user of users) {
      if (user.email) emails.set(user.uid, user.email);
    }
  }
  return emails;
}

/** The account's address, or null when it has none or does not exist. */
export async function getAuthEmail(uid: string): Promise<string | null> {
  if (!uid) return null;
  try {
    return (await auth.getUser(uid)).email ?? null;
  } catch {
    return null;
  }
}

/** The uid of the account signed up with this address, or null when there is none. */
export async function findUidByEmail(email: string): Promise<string | null> {
  try {
    return (await auth.getUserByEmail(email)).uid;
  } catch (error) {
    if ((error as { code?: string })?.code === "auth/user-not-found")
      return null;
    throw error;
  }
}
