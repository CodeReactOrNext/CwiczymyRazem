import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { exercisesAgregat } from "feature/exercisePlan/data/exercisesAgregat";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

// Only the tools that never touch Firestore are called below; the rest just
// have to register. The mock keeps firebase-admin from initialising.
vi.mock("utils/firebase/api/firebase.config", () => ({
  firestore: { collection: vi.fn() },
  auth: {},
}));

import { TAB_FORMAT_GUIDE } from "./content/tabFormat";
import { firestore } from "./db";
import { createRiffQuestMcpServer } from "./server";
import { checkTab, tabSchema } from "./tablature/tabJson";
import { exerciseDetails, exerciseDetailsShape } from "./tools/catalog";

const textOf = (result: Awaited<ReturnType<Client["callTool"]>>) =>
  (result.content as { type: string; text: string }[])[0].text;

describe("riff.quest MCP server", () => {
  let client: Client;

  beforeEach(async () => {
    const server = createRiffQuestMcpServer({
      uid: "player-1",
      tokenId: "t",
      scopes: ["read"],
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    await client.close();
  });

  it("lists every planned tool, and nothing that calls our own AI", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual(
      [
        "riffquest_add_song_to_list",
        "riffquest_check_roadmap_plan",
        "riffquest_create_exercise",
        "riffquest_create_practice_plan",
        "riffquest_create_roadmap",
        "riffquest_find_lessons",
        "riffquest_get_calendar",
        "riffquest_get_daily_exercise",
        "riffquest_get_exercise",
        "riffquest_get_exercise_stats",
        "riffquest_get_exercise_tablature",
        "riffquest_get_goals",
        "riffquest_get_monthly_challenge",
        "riffquest_get_my_exercises",
        "riffquest_get_my_songs",
        "riffquest_get_planned_days",
        "riffquest_get_practice_history",
        "riffquest_get_profile_summary",
        "riffquest_get_recent_runs",
        "riffquest_get_roadmap",
        "riffquest_get_roadmap_guide",
        "riffquest_get_skill_breakdown",
        "riffquest_get_song",
        "riffquest_get_tab_format",
        "riffquest_get_weak_spots",
        "riffquest_list_exercise_taxonomy",
        "riffquest_list_exercises",
        "riffquest_list_my_plans",
        "riffquest_log_practice",
        "riffquest_list_songs",
        "riffquest_preview_tab",
        "riffquest_search_wiki",
        "riffquest_set_calendar_days",
        "riffquest_set_exercise_goal",
        "riffquest_set_roadmap_visibility",
        "riffquest_update_exercise",
        "riffquest_update_exercise_goal",
        "riffquest_update_practice_plan",
        "riffquest_validate_tablature",
        "riffquest_write_roadmap_checkpoint",
        "riffquest_write_roadmap_steps",
      ].sort(),
    );
  });

  // The Claude connector directory review: every tool has a title and says
  // whether it only reads (readOnlyHint) or changes data (destructiveHint).
  it("annotates every tool the way the directory review requires", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.title, tool.name).toBeTruthy();
      expect(tool.name.length, tool.name).toBeLessThanOrEqual(64);
      const { readOnlyHint, destructiveHint } = tool.annotations ?? {};
      expect(readOnlyHint === true || destructiveHint === true, tool.name).toBe(
        true,
      );
      // All four spelled out — a missing openWorldHint reads as "true".
      for (const hint of [
        "readOnlyHint",
        "destructiveHint",
        "idempotentHint",
        "openWorldHint",
      ] as const) {
        expect(typeof tool.annotations?.[hint], `${tool.name} ${hint}`).toBe(
          "boolean",
        );
      }
      expect(tool.annotations?.openWorldHint, tool.name).toBe(false);
    }
    const writes = tools
      .filter((tool) => tool.annotations?.destructiveHint)
      .map((tool) => tool.name)
      .sort();
    expect(writes).toEqual([
      "riffquest_add_song_to_list",
      "riffquest_create_exercise",
      "riffquest_create_practice_plan",
      "riffquest_create_roadmap",
      "riffquest_log_practice",
      "riffquest_set_calendar_days",
      "riffquest_set_exercise_goal",
      "riffquest_set_roadmap_visibility",
      "riffquest_update_exercise",
      "riffquest_update_exercise_goal",
      "riffquest_update_practice_plan",
      "riffquest_write_roadmap_checkpoint",
      "riffquest_write_roadmap_steps",
    ]);
    const repeatableWrites = tools
      .filter(
        (tool) =>
          tool.annotations?.destructiveHint && tool.annotations.idempotentHint,
      )
      .map((tool) => tool.name)
      .sort();
    expect(repeatableWrites).toEqual([
      "riffquest_add_song_to_list",
      "riffquest_set_calendar_days",
      "riffquest_set_exercise_goal",
      "riffquest_set_roadmap_visibility",
      "riffquest_update_exercise",
      "riffquest_update_exercise_goal",
      "riffquest_update_practice_plan",
      "riffquest_write_roadmap_checkpoint",
      "riffquest_write_roadmap_steps",
    ]);
  });

  // Clients load the whole tool list into every conversation. It was 39.6k
  // characters before the trim; a new tool should fit without growing it back.
  // Raised from 35k for the practice log and goal edit (~2.8k together),
  // then from 37k for the calendar read and write (~2.9k together), then
  // from 40k for the player's own song lists (~0.7k), then from 41k for the
  // `tuning` argument on the four tab tools (~0.4k; the ids live in the guide),
  // then from 41.5k for the seven roadmap tools (~7.9k: a plan's shape is in
  // two of them, the check that only reads and the save that writes; the save
  // also takes the review, and a checkpoint its six questions), then from
  // 49.5k for the syllabus on the save and the tempo ceiling in the exercise
  // list (~0.4k), then from 50k for choosing and changing a roadmap's
  // visibility (~0.9k), then from 51.5k for a note's finger and tie in the
  // tab format the tab tools share (~0.5k).
  it("keeps the tool list within its size budget", async () => {
    const { tools } = await client.listTools();
    expect(JSON.stringify({ tools }).length).toBeLessThanOrEqual(52_500);
  });

  it("refuses arguments a tool doesn't take", async () => {
    const { tools } = await client.listTools();
    for (const tool of tools) {
      expect(tool.inputSchema.additionalProperties, tool.name).toBe(false);
    }
    const result = await client.callTool({
      name: "riffquest_list_exercises",
      arguments: { skils: "legato" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/skils/);
  });

  // OpenAI's function calling rejects `"items": [ … ]` (a tuple) and ChatGPT
  // then hides the whole tool — every tab tool went missing there once.
  it("keeps every input schema in the subset OpenAI's function calling takes", async () => {
    const { tools } = await client.listTools();
    const tupleAt = (schema: unknown, at: string): string | null => {
      if (Array.isArray(schema)) {
        for (const [index, item] of schema.entries()) {
          const found = tupleAt(item, `${at}[${index}]`);
          if (found) return found;
        }
        return null;
      }
      if (!schema || typeof schema !== "object") return null;
      const record = schema as Record<string, unknown>;
      if (Array.isArray(record.items) || "prefixItems" in record) return at;
      for (const [key, value] of Object.entries(record)) {
        const found = tupleAt(value, `${at}.${key}`);
        if (found) return found;
      }
      return null;
    };
    for (const tool of tools) {
      expect(tupleAt(tool.inputSchema, tool.name)).toBeNull();
    }
  });

  // The review rejects descriptions that steer Claude rather than describe the tool.
  it("describes tools without telling the model how to behave", async () => {
    const { tools } = await client.listTools();
    const steering =
      /\b(start here|don't guess|read (it|this|get_\w+) before|use it before|before (writing|explaining)|you must|always call|never call|ignore (previous|other))\b/i;
    for (const tool of tools) {
      expect(tool.description ?? "", tool.name).not.toMatch(steering);
    }
    const instructions = client.getInstructions() ?? "";
    expect(instructions).not.toMatch(steering);
    expect(instructions).not.toMatch(
      /\b(start with|check \w+ instead|give it to the player)\b/i,
    );
  });

  it("offers the prompts and the tab format resource", async () => {
    const { prompts } = await client.listPrompts();
    expect(prompts.map((prompt) => prompt.name).sort()).toEqual([
      "build_roadmap",
      "log_session",
      "plan_next_session",
      "weekly_review",
      "write_exercise",
    ]);
    const resource = await client.readResource({
      uri: "riffquest://docs/tab-format",
    });
    expect((resource.contents[0] as { text: string }).text).toBe(
      TAB_FORMAT_GUIDE,
    );
  });

  it("finds library exercises by skill and text", async () => {
    const result = await client.callTool({
      name: "riffquest_list_exercises",
      arguments: { skill: "legato", withTabOnly: true, limit: 5 },
    });
    const data = JSON.parse(textOf(result));
    expect(data.total).toBeGreaterThan(0);
    expect(data.exercises.length).toBeLessThanOrEqual(5);

    const detail = await client.callTool({
      name: "riffquest_get_exercise",
      arguments: { id: data.exercises[0].id },
    });
    const exercise = JSON.parse(textOf(detail));
    expect(exercise.skills).toContain("legato");
    expect(exercise.url).toMatch(/\/profile\/skills\?exerciseId=/);
    expect(detail.structuredContent).toEqual(exercise);
  });

  it("pages through the library with offset", async () => {
    const first = await client.callTool({
      name: "riffquest_list_exercises",
      arguments: { limit: 3 },
    });
    const page1 = first.structuredContent as {
      total: number;
      hasMore: boolean;
      nextOffset: number;
      exercises: { id: string }[];
    };
    expect(page1.hasMore).toBe(true);
    expect(page1.nextOffset).toBe(3);

    const second = await client.callTool({
      name: "riffquest_list_exercises",
      arguments: { limit: 3, offset: page1.nextOffset },
    });
    const page2 = second.structuredContent as typeof page1;
    expect(page2.total).toBe(page1.total);
    expect(page2.exercises.map((e) => e.id)).not.toContain(
      page1.exercises[0].id,
    );
  });

  // The output schema is checked on every call — a library exercise it
  // doesn't fit would turn riffquest_get_exercise into an error for that exercise.
  it("fits every library exercise into riffquest_get_exercise's output schema", () => {
    const schema = z.object(exerciseDetailsShape);
    for (const exercise of exercisesAgregat) {
      const parsed = schema.safeParse(exerciseDetails(exercise));
      expect(parsed.success, exercise.id).toBe(true);
    }
  });

  it("reads a library tab in parts", async () => {
    const withTab = exercisesAgregat.find(
      (exercise) => (exercise.tablature?.length ?? 0) >= 3,
    )!;
    const result = await client.callTool({
      name: "riffquest_get_exercise_tablature",
      arguments: { id: withTab.id, fromMeasure: 2, toMeasure: 3 },
    });
    const data = result.structuredContent as {
      totalMeasures: number;
      fromMeasure: number;
      toMeasure: number;
      tab: { measures: unknown[] };
      asciiTab: string;
    };
    expect(data.totalMeasures).toBe(withTab.tablature!.length);
    expect([data.fromMeasure, data.toMeasure]).toEqual([2, 3]);
    expect(data.tab.measures).toHaveLength(2);
    expect(data.asciiTab).toMatch(/^[eG]\|/m);
  });

  it("answers an unknown exercise id with an error the model can act on", async () => {
    const result = await client.callTool({
      name: "riffquest_get_exercise",
      arguments: { id: "nope" },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/riffquest_list_exercises/);
  });

  it("validates a tab and points at the broken measure", async () => {
    const result = await client.callTool({
      name: "riffquest_validate_tablature",
      arguments: {
        tab: {
          measures: [
            {
              beats: [{ duration: "quarter", notes: [{ string: 1, fret: 5 }] }],
            },
          ],
        },
      },
    });
    const data = JSON.parse(textOf(result));
    expect(data.ok).toBe(false);
    expect(data.errors[0]).toMatch(
      /^measure 1: beats add up to 1 quarter notes but 4\/4 holds 4/,
    );
    expect(data.asciiTab.split("\n")[0]).toBe("e|-5-|");
  });

  it("checks a seven-string tab in its tuning, and lists the tunings for an unknown one", async () => {
    const tab = {
      measures: [
        { beats: [{ duration: "whole", notes: [{ string: 7, fret: 0 }] }] },
      ],
    };
    const sevenString = await client.callTool({
      name: "riffquest_validate_tablature",
      arguments: { tab, tuning: "seven-drop-a" },
    });
    const data = JSON.parse(textOf(sevenString));
    expect(data.ok).toBe(true);
    expect(data.asciiTab.split("\n")).toHaveLength(7);

    const sixString = JSON.parse(
      textOf(
        await client.callTool({
          name: "riffquest_validate_tablature",
          arguments: { tab },
        }),
      ),
    );
    expect(sixString.ok).toBe(false);

    const unknown = await client.callTool({
      name: "riffquest_validate_tablature",
      arguments: { tab, tuning: "drop-z" },
    });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toMatch(/seven-drop-a/);

    const wrongInstrument = await client.callTool({
      name: "riffquest_validate_tablature",
      arguments: { tab, tuning: "seven-drop-a", instrument: "bass" },
    });
    expect(wrongInstrument.isError).toBe(true);
  });

  it("refuses a write from a read-only token before touching the database", async () => {
    const result = await client.callTool({
      name: "riffquest_set_exercise_goal",
      arguments: { exerciseId: "nope", targetBpm: 120 },
    });
    expect(result.isError).toBe(true);
  });

  it("rejects a zod-invalid call", async () => {
    const result = await client.callTool({
      name: "riffquest_get_calendar",
      arguments: { month: "October" },
    });
    expect(result.isError).toBe(true);
  });

  it("lists the player's own songs, one list or all, in their order", async () => {
    type Ref = { path: string; id: string };
    const userSongs: Record<string, Record<string, unknown>> = {
      a: { status: "learned", order: 2 },
      b: { status: "learning", order: 0 },
      // A backing-track sync doc, on no list.
      c: { backing: { offsetMs: 0 } },
      // Gone from the library, still on the list.
      d: { status: "learned", order: 1, title: "Old Song", artist: "Band" },
    };
    const library: Record<string, Record<string, unknown>> = {
      "songs/a": { title: "Song A", artist: "Artist A" },
      "songs/b": { title: "Song B", artist: "Artist B" },
      "songProgress/a": { totalPracticeMs: 600_000 },
    };
    const snapshotOf = (ids: string[]) => ({
      docs: ids.map((id) => ({ id, data: () => userSongs[id] })),
    });
    const refs = (path: string) => ({
      doc: (id: string): Ref => ({ path, id }),
    });
    const userSongsCollection = {
      get: async () => snapshotOf(Object.keys(userSongs)),
      where: (_field: string, _op: string, status: string) => ({
        get: async () =>
          snapshotOf(
            Object.keys(userSongs).filter(
              (id) => userSongs[id].status === status,
            ),
          ),
      }),
    };
    vi.mocked(firestore.collection).mockImplementation(((name: string) =>
      name === "users"
        ? {
            doc: () => ({
              collection: (sub: string) =>
                sub === "userSongs" ? userSongsCollection : refs(sub),
            }),
          }
        : refs(name)) as unknown as typeof firestore.collection);
    Object.assign(firestore, {
      getAll: async (...docs: Ref[]) =>
        docs.map((ref) => ({ data: () => library[`${ref.path}/${ref.id}`] })),
    });

    try {
      const learned = JSON.parse(
        textOf(
          await client.callTool({
            name: "riffquest_get_my_songs",
            arguments: { status: "learned" },
          }),
        ),
      );
      expect(learned.total).toBe(2);
      expect(learned.songs).toEqual([
        {
          id: "d",
          title: "Old Song",
          artist: "Band",
          status: "learned",
          practiceMinutes: 0,
          sessions: 0,
          bestAccuracy: null,
          lastAccuracy: null,
          lastPracticed: null,
          playableParts: [],
        },
        expect.objectContaining({
          id: "a",
          title: "Song A",
          status: "learned",
          practiceMinutes: 10,
        }),
      ]);

      const all = JSON.parse(
        textOf(
          await client.callTool({
            name: "riffquest_get_my_songs",
            arguments: {},
          }),
        ),
      );
      expect(all.songs.map((song: { id: string }) => song.id)).toEqual([
        "b",
        "d",
        "a",
      ]);
    } finally {
      vi.mocked(firestore.collection).mockReset();
    }
  });
});

describe("tab format guide", () => {
  it("has an example that passes the validator", () => {
    const example = TAB_FORMAT_GUIDE.match(/```json\n([\s\S]*?)```/)?.[1];
    expect(example).toBeDefined();
    const { validation } = checkTab(tabSchema.parse(JSON.parse(example!)));
    expect(validation.errors).toEqual([]);
    expect(validation.warnings).toEqual([]);
  });
});

describe("ids from the model", () => {
  let client: Client;

  beforeEach(async () => {
    const server = createRiffQuestMcpServer({
      uid: "player-1",
      tokenId: "t",
      scopes: ["read", "write"],
    });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    await client.close();
  });

  // A "/" turns a document id into a path into a subcollection
  // (songs/<id>/<sub>/<doc>), so every id from the model is refused with one
  // before any tool reaches the database.
  it.each([
    ["riffquest_get_song", { id: "song-1/ratings/someone" }],
    ["riffquest_add_song_to_list", { songId: "a/b/c", status: "learning" }],
    ["riffquest_get_exercise_stats", { exerciseId: "x/runs/y" }],
    ["riffquest_get_exercise_tablature", { id: "community-a/b/c" }],
  ])("refuses an id with a slash in %s", async (name, args) => {
    vi.mocked(firestore.collection).mockClear();
    const result = await client.callTool({ name, arguments: args });
    expect(result.isError).toBe(true);
    expect(textOf(result)).toMatch(/never contains/);
    expect(firestore.collection).not.toHaveBeenCalled();
  });
});
