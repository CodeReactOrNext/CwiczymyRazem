import { EventEmitter } from "events";
import { PassThrough } from "stream";
import { describe, expect, it, vi } from "vitest";

import { createHelperAddon } from "./vstHelper";

const INFO = { slot: "s1", name: "UADx Woodrow '55 Amp", vendor: "Universal Audio", latencySamples: 0, sampleRate: 48000 };

/** A stand-in for the vsthost-helper process: answers calls the way
 *  src/vsthost.cpp's helper does, over line-delimited JSON on stdin/stdout. */
function fakeHelper(handlers = {}) {
  const child = new EventEmitter();
  child.stdin = new PassThrough();
  child.stdout = new PassThrough();
  child.stderr = new PassThrough();
  child.kill = vi.fn((signal) => child.emit("exit", null, signal));
  const calls = [];
  const send = (message) => child.stdout.write(`${JSON.stringify(message)}\n`);
  let buffered = "";
  child.stdin.setEncoding("utf8");
  child.stdin.on("data", (chunk) => {
    buffered += chunk;
    let nl;
    while ((nl = buffered.indexOf("\n")) >= 0) {
      const message = JSON.parse(buffered.slice(0, nl));
      buffered = buffered.slice(nl + 1);
      calls.push(message);
      const handler = handlers[message.method];
      Promise.resolve()
        .then(() => (handler ? handler(...message.args) : null))
        .then(
          (result) => send({ type: "reply", id: message.id, ok: true, result: result ?? null }),
          (err) => send({ type: "reply", id: message.id, ok: false, error: { message: err.message } }),
        );
    }
  });
  // Closing stdin is the real helper's cue to exit.
  child.stdin.on("finish", () => setTimeout(() => child.emit("exit", 0, null), 0));
  return {
    child,
    calls,
    send,
    ready: (bridgeName = "/rq.vst.100") => send({ type: "event", name: "ready", payload: { bridgeName } }),
    hostEvent: (type, payload) => send({ type: "event", name: "vst", payload: { type, payload } }),
    crash: () => child.emit("exit", null, "SIGSEGV"),
  };
}

const flush = () => new Promise((r) => setTimeout(r, 10));
const quietLog = { warn: vi.fn() };

function setup(handlers) {
  const helpers = [];
  const spawn = vi.fn(() => {
    const helper = fakeHelper(handlers);
    helpers.push(helper);
    setTimeout(() => helper.ready(`/rq.vst.${100 + helpers.length - 1}`), 0);
    return helper.child;
  });
  const addon = createHelperAddon({ spawn, log: quietLog });
  const events = [];
  addon.init((type, payload) => events.push({ type, ...payload }));
  return { addon, spawn, helpers, events };
}

describe("vstHelper (macOS: plugins in the vsthost-helper process)", () => {
  it("starts one helper and hands its audio bridge name over", async () => {
    const { addon, spawn } = setup();
    await expect(addon.serveAudio()).resolves.toBe("/rq.vst.100");
    await expect(addon.serveAudio()).resolves.toBe("/rq.vst.100");
    expect(spawn).toHaveBeenCalledTimes(1);
  });

  it("rejects when the helper cannot serve audio", async () => {
    const spawn = () => {
      const helper = fakeHelper();
      setTimeout(() => helper.send({ type: "event", name: "failed", payload: { message: "shm_open: denied" } }), 0);
      return helper.child;
    };
    const addon = createHelperAddon({ spawn, log: quietLog });
    await expect(addon.serveAudio()).rejects.toThrow(/shm_open: denied/);
  });

  it("sends settings as base64, caches info for the synchronous getInfo(), and returns state as a Buffer", async () => {
    const { addon, helpers } = setup({
      load: (opts) => ({ ...INFO, slot: opts.slot, restored: Buffer.from(opts.state, "base64").toString() }),
      unload: () => Buffer.from("woodrow-state").toString("base64"),
    });
    const info = await addon.load({ slot: "s1", path: "/Library/Audio/Plug-Ins/VST3/W.vst3", state: new Uint8Array(Buffer.from("saved")) });
    expect(info.restored).toBe("saved");
    expect(addon.getInfo("s1")).toMatchObject({ name: INFO.name });

    const state = await addon.unload("s1");
    expect(Buffer.isBuffer(state)).toBe(true);
    expect(state.toString()).toBe("woodrow-state");
    expect(addon.getInfo("s1")).toBeNull();
    expect(helpers[0].calls.map((c) => c.method)).toEqual(["load", "unload"]);
  });

  it("refreshes the cache from restart events before the host sees them", async () => {
    const { addon, helpers, events } = setup({ load: () => INFO });
    await addon.load({ slot: "s1", path: "/x.vst3" });
    helpers[0].hostEvent("restart", { slot: "s1", flags: 4, info: { ...INFO, latencySamples: 480 } });
    await flush();
    expect(addon.getInfo("s1").latencySamples).toBe(480);
    expect(events.at(-1)).toMatchObject({ type: "restart", slot: "s1" });
  });

  it("updates every slot on configure and still reports the failure", async () => {
    const { addon } = setup({
      load: () => INFO,
      configure: (rate) => ({ infos: { s1: { ...INFO, sampleRate: rate } }, error: "Pro EQ: setupProcessing failed" }),
    });
    await addon.load({ slot: "s1", path: "/x.vst3" });
    await expect(addon.configure(96000, 512)).rejects.toThrow(/setupProcessing failed/);
    expect(addon.getInfo("s1").sampleRate).toBe(96000);
  });

  it("reads messages split across chunks and skips what a plugin printed", async () => {
    const { addon, helpers, events } = setup({ openEditor: () => true });
    await expect(addon.openEditor("s1")).resolves.toBe(true);
    const line = JSON.stringify({ type: "event", name: "vst", payload: { type: "editor-closed", payload: { slot: "s1" } } });
    helpers[0].child.stdout.write("JUCE v8.0.4\n");
    helpers[0].child.stdout.write(line.slice(0, 20));
    await flush();
    expect(events).toEqual([]);
    helpers[0].child.stdout.write(`${line.slice(20)}\n`);
    await flush();
    expect(events).toEqual([{ type: "editor-closed", slot: "s1" }]);
    expect(quietLog.warn).toHaveBeenCalledWith("[vst-helper] JUCE v8.0.4");
  });

  it("survives a plugin crash: the rack hears about it, and the next call starts a fresh helper on a new bridge", async () => {
    const { addon, helpers, events, spawn } = setup({ load: () => INFO });
    await addon.load({ slot: "s1", path: "/x.vst3" });
    helpers[0].crash();
    await flush();
    expect(events.find((e) => e.type === "error").message).toMatch(/plugin host stopped/);
    expect(addon.getInfo("s1")).toBeNull();

    await addon.load({ slot: "s1", path: "/x.vst3" });
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(events.find((e) => e.type === "bridge")).toMatchObject({ bridgeName: "/rq.vst.101" });
  });

  it("fails a call that was waiting on a helper that died", async () => {
    const { addon, helpers } = setup({ load: () => new Promise(() => {}) });
    const loading = addon.load({ slot: "s1", path: "/x.vst3" });
    await flush();
    helpers[0].crash();
    await expect(loading).rejects.toThrow(/plugin host stopped/);
  });

  it("shuts the helper down by closing its stdin", async () => {
    const { addon, helpers } = setup();
    await addon.serveAudio();
    const exited = new Promise((r) => helpers[0].child.once("exit", r));
    addon.shutdown();
    await exited;
    expect(helpers[0].child.kill).not.toHaveBeenCalled();
  });
});
