import type { GuildBadge } from "feature/guilds/types/guild.types";
import type { SortByType } from "feature/leadboard/components/LeadboardLayout";
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  sendPasswordResetEmail,
  signInWithCredential,
  signInWithCustomToken,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
} from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  initializeFirestore,
  limit,
  memoryLocalCache,
  orderBy,
  query,
  startAfter,
  Timestamp,
  updateDoc,
} from "firebase/firestore";
import { getStorage, } from "firebase/storage";
import type { StreakHoliday } from "utils/gameLogic/streakHolidays";

import { firebaseApp } from "./firebase.config";
import type {
  FirebaseUserDataInterface,
} from "./firebase.types";
import {
  trackedGetDoc,
  trackedGetDocs,
  trackedUpdateDoc
} from "./firestoreTracking";

const provider = new GoogleAuthProvider();

provider.setCustomParameters({
  prompt: "select_account",
});

export const auth = getAuth();

export const firebaseSignInWithGooglePopup = () =>
  signInWithPopup(auth, provider);

export const firebaseSignInWithCredential = (credential: any) =>
  signInWithCredential(auth, credential);

export const firebaseSignInWithCustomToken = (token: string) =>
  signInWithCustomToken(auth, token);

/**
 * A memory cache in every tab, never the IndexedDB one.
 *
 * The persistent cache can be owned by one tab at a time. With the single-tab
 * manager a second tab died outright (`INTERNAL ASSERTION FAILED: Unexpected
 * state (b815)` — "Failed to obtain exclusive access to the persistence
 * layer"), and a tab frozen overnight lost its lease to another one and
 * failed every operation afterwards ("The current tab is not in the required
 * state…") until it was reloaded. The multi-tab manager was tried and reverted
 * on 2026-03-24. In memory each tab owns its cache, so there is nothing to
 * contend for; the cost is re-reading listener results after a reload, which
 * every second tab already paid.
 */
export const db = initializeFirestore(firebaseApp, {
  localCache: memoryLocalCache(),
});

export const storage = getStorage(firebaseApp);

export const firebaseSignInWithEmail = (email: string, password: string) =>
  signInWithEmailAndPassword(auth, email, password);

export const firebaseCreateAccountWithEmail = (
  email: string,
  password: string
) => createUserWithEmailAndPassword(auth, email, password);

export const firebaseLogUserOut = async () => {
  await signOut(auth);
};

export const firebaseSendPasswordResetEmail = (email: string) =>
  sendPasswordResetEmail(auth, email);





const firebaseGetUserAvatarURL = async () => {
  const userDocRef = doc(db, "users", auth.currentUser?.uid!);
  const userSnapshot = await getDoc(userDocRef);
  return userSnapshot.data()!.avatar;
};


export const firebaseGetUsersExerciseReport = async (
  sortBy: SortByType,
  itemsPerPage: number,
  lastVisible?: any
) => {
  try {
    let q = query(
      collection(db, "users"),
      orderBy(`statistics.${sortBy}`, "desc"),
      limit(itemsPerPage)
    );

    if (lastVisible) {
      q = query(q, startAfter(lastVisible));
    }

    const querySnapshot = await trackedGetDocs(q);

    const users = querySnapshot.docs.map((doc: any) => ({
      profileId: doc.id,
      ...doc.data(),
    })) as FirebaseUserDataInterface[];

    return {
      users,
      lastVisible: querySnapshot.docs[querySnapshot.docs.length - 1],
      hasMore: users.length === itemsPerPage,
    };
  } catch (error) {
    console.error("Error fetching users:", error);
    throw error;
  }
};

/** Asked through the API: signup runs it before the account exists. */
export const firebaseCheckUsersNameIsNotUnique = async (
  displayName: string
): Promise<boolean> => {
  const response = await fetch(
    `/api/user/display-name-taken?name=${encodeURIComponent(displayName)}`
  );
  if (!response.ok) throw new Error("display-name-check-failed");
  const { taken } = (await response.json()) as { taken: boolean };
  return taken;
};

export const firebaseGetUserDocument = async (userAuth: string) => {
  const userDocRef = doc(db, "users", userAuth);
  const userSnapshot = await trackedGetDoc(userDocRef);
  const userData = userSnapshot.data();
  return userData;
};

export const firebaseGetUserProviderData = async () => {
  const providerData = auth.currentUser?.providerData[0];
  if (providerData) {
    return providerData;
  }
  return {
    providerId: null,
    uid: null,
    displayName: null,
    email: null,
    photoURL: null,
  };
};


export const firebaseReauthenticateUser = async ({
  email,
  password,
}: {
  email: string;
  password: string;
}) => {
  const user = auth.currentUser;
  if (user && email) {
    const credential = EmailAuthProvider.credential(email, password);

    return await reauthenticateWithCredential(user, credential);
  }
  return null;
};

export const firebaseGetCurrentUser = (
  timeoutMs = 10000
): Promise<import("firebase/auth").User | null> => {
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      unsubscribe();
      reject(new Error("Firebase auth state timeout - no response within " + timeoutMs + "ms"));
    }, timeoutMs);

    const unsubscribe = auth.onAuthStateChanged(
      (userAuth) => {
        clearTimeout(timeout);
        unsubscribe();
        resolve(userAuth);
      },
      (error) => {
        clearTimeout(timeout);
        unsubscribe();
        reject(error);
      }
    );
  });
};

export const firebaseUpdateUserDocument = async (
  key: string,
  value: string
) => {
  const userDocRef = doc(db, "users", auth.currentUser?.uid!);
  await trackedUpdateDoc(userDocRef, { [key]: value });
};


export interface UserTooltipData {
  displayName: string;
  avatar: string | null;
  band: string;
  selectedGuitar?: number | string;
  selectedGuitarYear?: number;
  selectedGuitarCountry?: string;
  /** The guild kit this player wears, if they are in a guild. */
  guildBadge?: GuildBadge;
  statistics: {
    totalPracticeTime: number;
    totalPoints: number;
    level: number;
    fame: number;
    achievements: string[];
    actualDayWithoutBreak: number;
    currentLevelMaxPoints: number;
    dayWithoutBreak: number;
    habitCount: number;
    lastReportDate: string;
    streakRestDays?: boolean;
    streakHolidays?: StreakHoliday[];
    lvl: number;
    maxPoints: number;
    points: number;
    sessionCount: number;
    time: {
      creativity: number;
      hearing: number;
      longestSession: number;
    };
  };
}

export const firebaseGetUserTooltipData = async (
  userId: string
): Promise<UserTooltipData | null> => {
  try {
    const userDocRef = doc(db, "users", userId);
    const userSnapshot = await trackedGetDoc(userDocRef);

    if (!userSnapshot.exists()) return null;

    const userData = userSnapshot.data();

    return {
      displayName: userData.displayName,
      avatar: userData.avatar || null,
      band: userData.band,
      selectedGuitar: userData.selectedGuitar,
      selectedGuitarYear: userData.selectedGuitarYear,
      selectedGuitarCountry: userData.selectedGuitarCountry,
      guildBadge: userData.guildBadge,
      statistics: {
        totalPracticeTime:
          userData.statistics.time.creativity +
          userData.statistics.time.hearing +
          userData.statistics.time.technique +
          userData.statistics.time.theory || 0,
        totalPoints: userData.statistics.points || 0,
        level: userData.statistics.lvl || 0,
        fame: userData.statistics.fame || 0,
        achievements: userData.statistics.achievements || [],
        actualDayWithoutBreak: userData.statistics.actualDayWithoutBreak || 0,
        currentLevelMaxPoints: userData.statistics.currentLevelMaxPoints || 0,
        dayWithoutBreak: userData.statistics.dayWithoutBreak || 0,
        habitCount: userData.statistics.habitsCount || 0,
        lastReportDate: userData.statistics.lastReportDate || "",
        streakRestDays: userData.statistics.streakRestDays,
        streakHolidays: userData.statistics.streakHolidays,
        lvl: userData.statistics.lvl || 0,
        maxPoints: userData.statistics.maxPoints || 0,
        points: userData.statistics.points || 0,
        sessionCount: userData.statistics.sessionCount || 0,
        time: {
          creativity: userData.statistics.time?.creativity || 0,
          hearing: userData.statistics.time?.hearing || 0,
          longestSession: userData.statistics.time?.longestSession || 0,
        },
      },
    };
  } catch (error) {
    console.error("Error fetching user tooltip data:", error);
    return null;
  }
};





export const updateGuitarStartDate = async (date: Date) => {
  const userDocRef = doc(db, "users", auth.currentUser?.uid!);
  await updateDoc(userDocRef, {
    guitarStartDate: Timestamp.fromDate(date),
  });
};
