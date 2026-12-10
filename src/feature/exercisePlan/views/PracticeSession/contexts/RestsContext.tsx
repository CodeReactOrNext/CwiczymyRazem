import { createContext, useContext } from "react";

import type { RestSetting } from "../../../types/exercise.types";

interface RestsContextValue {
  setting: RestSetting | null;
  onChange: (setting: RestSetting | null) => void;
  /** The exercise's length, to show what the rounds come to. */
  minutes: number;
}

const RestsContext = createContext<RestsContextValue | null>(null);

/** Playing in rounds, for the key both session views put among their tools.
 *  Null where the exercise can't be played that way. */
export const RestsProvider = RestsContext.Provider;

export const useRests = () => useContext(RestsContext);
