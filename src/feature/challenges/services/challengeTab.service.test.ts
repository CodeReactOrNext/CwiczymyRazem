import { describe, expect, it, vi } from "vitest";

vi.mock("feature/songs/services/userGpFiles.service", () => ({}));
vi.mock("feature/songs/services/tabFile.service", () => ({}));

import { challengeTabCandidates } from "./challengeTab.service";

const files = [
  { id: "a", name: "Incubus - Drive.gp3" },
  { id: "b", name: "AC DC - Highway To Hell.rqpack" },
  { id: "c", name: "ACDC - Highway_to_Hell (ver 2).gp3" },
];

describe("challengeTabCandidates", () => {
  it("looks through the tabs named after the song", () => {
    expect(challengeTabCandidates(files, "Highway to Hell", null).map((file) => file.id)).toEqual(["b", "c"]);
  });

  it("tries the tab used last time first, whatever it is called", () => {
    expect(challengeTabCandidates(files, "Highway to Hell", "a").map((file) => file.id)).toEqual(["a", "b", "c"]);
    expect(challengeTabCandidates(files, "Highway to Hell", "c").map((file) => file.id)).toEqual(["c", "b"]);
  });

  it("forgets a remembered tab that is gone", () => {
    expect(challengeTabCandidates(files, "Drive", "deleted").map((file) => file.id)).toEqual(["a"]);
  });

  it("matches nothing for a title with no letters", () => {
    expect(challengeTabCandidates(files, "...", null)).toEqual([]);
  });
});
