import { getDatabase, onValue, ref } from "firebase/database";
import { useEffect, useState } from "react";
import type { CurrentActivityInterface } from "types/api.types";
import { firebaseApp, isDatabaseEnabled } from "utils/firebase/client/firebase.config";
import type { PresencePlatform } from "utils/presencePlatform";

interface OnlineUser {
  uid: string;
  displayName: string;
  avatar: string;
  state: "online" | "offline";
  last_changed: number;
  platform?: PresencePlatform;
  currentActivity?: CurrentActivityInterface;
}

/** `enabled: false` keeps the listener off — it downloads the whole presence node. */
export const useOnlineUsers = (enabled = true) => {
  const [onlineUsers, setOnlineUsers] = useState<OnlineUser[]>([]);
  // We explicitly check purely for the ability to use the database
  const [isDbEnabled] = useState(true);

  // Listen to all users
  useEffect(() => {
    if (!isDatabaseEnabled || !enabled) return;

    let db;
    try {
      db = getDatabase(firebaseApp);
    } catch {
      return;
    }

    const allStatusRef = ref(db, "status");
    const unsubscribe = onValue(allStatusRef, (snapshot) => {
      const val = snapshot.val();
      if (val) {
        const users: OnlineUser[] = (Object.values(val) as OnlineUser[]).filter(
          (u) => u.state === "online"
        );
        setOnlineUsers(users);
      } else {
        setOnlineUsers([]);
      }
    });

    return () => unsubscribe();
  }, [enabled]);

  return { onlineUsers, isDbEnabled };
};
