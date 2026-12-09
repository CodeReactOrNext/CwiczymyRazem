import type {
  ReportDataInterface,
  ReportSongEntry,
} from "feature/user/view/ReportView/ReportView.types";
import { firestore } from "utils/firebase/api/firebase.config";

// Server-only: called by `submitPracticeReport` (the report route and the MCP
// server), which has no Firebase sign-in — so the Admin SDK, never the client
// one, whose reads and writes the rules refuse for a signed-out caller.

export const firebaseGetUserData = async (userAuth: string) => {
  const userSnapshot = await firestore.collection("users").doc(userAuth).get();
  return userSnapshot.data();
};

export const firebaseSetUserExerciseRaprot = async (
  userAuth: string,
  raport: ReportDataInterface,
  exceriseTitle: string,
  isDateBackReport: number,
  timeSumary: {
    techniqueTime: number;
    theoryTime: number;
    hearingTime: number;
    creativityTime: number;
    sumTime: number;
  },
  seasonId: string,
  planId?: string | null,
  songDetails?: {
    songId?: string;
    songTitle?: string;
    songArtist?: string;
    /** Every song of a multi-song session with its own slice of the time. */
    songs?: ReportSongEntry[];
  }
) => {
  const dataRaport = {
    ...raport,
    exceriseTitle,
    timeSumary,
    isDateBackReport,
    seasonId,
    ...(planId !== undefined && { planId }),
    ...songDetails,
  };

  await firestore
    .collection("users")
    .doc(userAuth)
    .collection("exerciseData")
    .doc(raport.reportDate.toISOString())
    .set(dataRaport);
};
