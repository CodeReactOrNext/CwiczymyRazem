import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "utils/firebase/client/firebase.utils";

/** One doc per player: `rooms` maps a room's key (see `chatReadKey`) to the ms it is read up to. */
const readsRef = (uid: string) =>
  doc(db, "users", uid, "settings", "chatReads");

export type ChatReadMarks = Record<string, number>;

export const subscribeChatReads = (
  uid: string,
  onMarks: (marks: ChatReadMarks) => void,
  onError: () => void,
) =>
  onSnapshot(
    readsRef(uid),
    (snapshot) => {
      const rooms: unknown = snapshot.data()?.rooms;
      const marks: ChatReadMarks = {};
      if (rooms && typeof rooms === "object") {
        for (const [key, value] of Object.entries(rooms)) {
          if (typeof value === "number" && Number.isFinite(value)) {
            marks[key] = value;
          }
        }
      }
      onMarks(marks);
    },
    (error) => {
      console.error("Chat read marks listener failed:", error);
      onError();
    },
  );

/** Merged key by key, so a write from one room never touches another's mark. */
export const saveChatReads = (uid: string, marks: ChatReadMarks) =>
  setDoc(readsRef(uid), { rooms: marks }, { merge: true });
