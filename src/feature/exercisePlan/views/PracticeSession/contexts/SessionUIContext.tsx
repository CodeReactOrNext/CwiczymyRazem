import React, { createContext, useCallback,useContext, useState } from "react";

interface SessionUIContextType {
  isLeaderboardOpen: boolean;
  openLeaderboard: () => void;
  closeLeaderboard: () => void;
  backingVideoId: string | null;
  setBackingVideoId: (id: string | null) => void;
  /** One of the player's own Jam Room tracks (band or file) playing instead of a video. */
  backingJamTrackId: string | null;
  setBackingJamTrackId: (id: string | null) => void;
  isTimingCalibrationOpen: boolean;
  openTimingCalibration: () => void;
  closeTimingCalibration: () => void;
  /** Opens the mic setup wizard again (input, level, tuning, timing). */
  openMicSetup: () => void;
  /** A listening round's verdict was read — the held clock runs on. */
  onQuizContinue: () => void;
}

const SessionUIContext = createContext<SessionUIContextType | undefined>(undefined);

const noop = () => { /* nothing to open or hold outside a session */ };

export const SessionUIProvider: React.FC<{
  children: React.ReactNode;
  onOpenMicSetup?: () => void;
  onQuizContinue?: () => void;
}> = ({
  children,
  onOpenMicSetup = noop,
  onQuizContinue = noop,
}) => {
  const [isLeaderboardOpen, setIsLeaderboardOpen] = useState(false);
  const [backingVideoId, setBackingVideoId] = useState<string | null>(null);
  const [backingJamTrackId, setBackingJamTrackId] = useState<string | null>(null);
  const [isTimingCalibrationOpen, setIsTimingCalibrationOpen] = useState(false);

  const openLeaderboard = useCallback(() => setIsLeaderboardOpen(true), []);
  const closeLeaderboard = useCallback(() => setIsLeaderboardOpen(false), []);
  const openTimingCalibration = useCallback(() => setIsTimingCalibrationOpen(true), []);
  const closeTimingCalibration = useCallback(() => setIsTimingCalibrationOpen(false), []);

  return (
    <SessionUIContext.Provider value={{
      isLeaderboardOpen, openLeaderboard, closeLeaderboard, backingVideoId, setBackingVideoId,
      backingJamTrackId, setBackingJamTrackId,
      isTimingCalibrationOpen, openTimingCalibration, closeTimingCalibration,
      openMicSetup: onOpenMicSetup, onQuizContinue,
    }}>
      {children}
    </SessionUIContext.Provider>
  );
};

export const useSessionUI = () => {
  const context = useContext(SessionUIContext);
  if (!context) throw new Error("useSessionUI must be used within a SessionUIProvider");
  return context;
};
