import type { GetServerSideProps } from "next";
import { getServerSession } from "next-auth/next";
import { authOptions } from "src/pages/api/auth/[...nextauth]";
import { firestore } from "utils/firebase/api/firebase.config";

/**
 * `getServerSideProps` for every /admin page: a 404 unless the session's user
 * has `role: "admin"`. Reads the user through the Admin SDK — the server has
 * no Firebase sign-in of its own, so the client SDK would be an anonymous
 * reader, and the Firestore rules keep `users` closed to those.
 */
export const requireAdminPage: GetServerSideProps = async (context) => {
  const session = await getServerSession(context.req, context.res, authOptions);
  const userId = (session?.user as { id?: string } | undefined)?.id;
  if (!userId) return { notFound: true };

  try {
    const snap = await firestore.collection("users").doc(userId).get();
    if (snap.data()?.role !== "admin") return { notFound: true };
    return { props: {} };
  } catch (error) {
    console.error("Admin check error:", error);
    return { notFound: true };
  }
};
