import type { Exercise } from "feature/exercisePlan/types/exercise.types";

const shared = {
  addedAt: "2026-12-11",
  isHiddenFromLanding: true,
  difficulty: "easy",
  category: "theory",
  timeInMinutes: 3,
  tips: [
    "Say each note's name as you find it, so the name and the spot stick together.",
    "Find the roots first. The rest of the box sits around them in the same shape in every key.",
    "Once all five boxes go without hints, take one to the Scale Map and play it at tempo.",
  ],
  whyItMatters:
    "Playing a box at tempo only works once you know where its notes are. This is the step before: one box at a time, at your own speed, until you can see it on a bare neck.",
  metronomeSpeed: null,
  relatedSkills: ["scales", "music_theory"],
  disableBackingTrack: true,
} satisfies Partial<Exercise>;

/** Scale Note Hunt answered on the diagram: no guitar needed. */
export const scaleNoteHuntExercise: Exercise = {
  ...shared,
  id: "scale_note_hunt",
  title: "Scale Note Hunt — Click",
  description: "Pick a scale, key and box, learn where its notes are, then click every one of them. No tab, no tempo.",
  instructions: [
    "Under the neck, pick a scale, a key and a box.",
    "Learn the box first: every note is shown with its name, the roots in amber. Hear the box plays it through.",
    "Press Practise and click every note of the box. Take the hints away as it sticks: all notes, roots only, then none.",
    "Pick an order to make it harder: low to high, high to low, or up and back down.",
  ],
  disableMic: true,
  scaleHuntConfig: { input: "click" },
};

/** The same hunt, played into the mic. */
export const scaleNoteHuntMicExercise: Exercise = {
  ...shared,
  id: "scale_note_hunt_mic",
  title: "Scale Note Hunt — With Mic",
  description: "Pick a scale, key and box, learn where its notes are, then play every one of them into the mic. No tab, no tempo.",
  instructions: [
    "Under the neck, pick a scale, a key and a box.",
    "Learn the box first: every note is shown with its name, the roots in amber. Hear the box plays it through.",
    "Press Practise and play every note of the box. The mic marks each one as it hears it, in its own octave.",
    "Take the hints away as it sticks, and pick an order: low to high, high to low, or up and back down.",
  ],
  scaleHuntConfig: { input: "mic" },
};
