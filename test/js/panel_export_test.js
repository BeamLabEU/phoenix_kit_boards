// Export as PDF from a board's tile: the hook waits for the off-screen board
// to be drawn, runs Fresco's export, and always tells the server when it is
// done — so the copy is taken down whatever happened.
//
//   node test/js/panel_export_test.js
//
// Readiness is a flag the test flips, never the wall clock: under
// `node --test` the files run in parallel on a busy box, and a
// `Date.now() >= readyAt` plus a fixed `tick(20)` loses that race (the hook's
// onReady -> poll -> rAF -> rAF chain has four timer hops to make first).

const fs = require("fs");
const path = require("path");
const assert = require("assert");

const src = fs.readFileSync(
  path.join(__dirname, "..", "..", "priv", "static", "assets", "boards_panel_export.js"),
  "utf8"
);
const hookDef = eval(src);

global.requestAnimationFrame = (f) => setTimeout(f, 0);
// Object URL cleanup should not keep this Node process alive.
const browserSetTimeout = global.setTimeout;
global.setTimeout = (fn, ms, ...args) => {
  const timer = browserSetTimeout(fn, ms, ...args);
  if (ms === 30000) timer.unref();
  return timer;
};
const tick = (ms) => new Promise((r) => setTimeout(r, ms || 0));

// Wait until `cond()` holds. Positive assertions go through here — a fixed
// sleep says nothing under load; a deadline says "it did not happen" only
// when it truly did not.
async function until(cond, label, ms = 10000) {
  const deadline = Date.now() + ms;
  while (!cond()) {
    if (Date.now() > deadline) assert.fail("not within " + ms + "ms: " + label);
    await tick(10);
  }
}

function world({ exportPdf, ready = false, noFresco = false } = {}) {
  const state = { ready };
  const calls = [];
  const impl = exportPdf || (() => Promise.resolve({}));
  const handle = {
    exportPdf: (opts) => {
      calls.push(opts);
      return impl(opts);
    }
  };
  global.window = noFresco ? {} : {
    Fresco: { onReady: (id, cb) => { assert.strictEqual(id, "panel-export-1"); setTimeout(() => cb(handle), 0); } },
    Etcher: { layerFor: () => ({ isReady: () => state.ready }) }
  };
  const downloads = [];
  global.URL = { createObjectURL: () => "blob:pdf", revokeObjectURL: () => {} };
  global.document = {
    body: { appendChild: () => {} },
    createElement: () => ({
      style: {},
      click() { downloads.push({ filename: this.download, href: this.href }); },
      remove() {}
    })
  };
  const sent = [];
  const hook = Object.create(hookDef);
  hook.el = { dataset: { frescoId: "panel-export-1", filename: "Q3 plan", seq: "1" } };
  hook.pushEventTo = (_t, name, payload) => sent.push({ name, payload });
  return { hook, sent, calls, downloads, state };
}

(async function () {
  // Exported once the layer has drawn, under the board's name.
  {
    const w = world();
    w.hook.mounted();
    await tick(250); // several 100ms polls pass with the layer not ready
    assert.deepStrictEqual(w.calls, [], "not before the shapes are drawn");
    w.state.ready = true;
    await until(() => w.sent.length === 2, "export started and done");
    assert.deepStrictEqual(w.calls, [{ filename: "Q3 plan.pdf", download: false }]);
    assert.deepStrictEqual(w.sent, [
      { name: "export_started", payload: { seq: "1" } },
      { name: "export_done", payload: { ok: true, seq: "1", reason: null } }
    ]);
    assert.deepStrictEqual(w.downloads, [{ filename: "Q3 plan.pdf", href: "blob:pdf" }]);
    w.hook.destroyed();
  }

  // Rasterisation may finish after the host has timed out or changed place.
  // Fresco returns the blob without downloading; only a live hook saves it.
  {
    let resolve;
    const w = world({ exportPdf: () => new Promise((r) => { resolve = r; }) });
    w.state.ready = true;
    w.hook.mounted();
    await until(() => w.calls.length === 1, "export started");
    w.hook.destroyed();
    resolve({});
    await tick(50);
    assert.deepStrictEqual(w.downloads, [], "no download after the export was taken down");
    assert.deepStrictEqual(w.sent.map((s) => s.name), ["export_started"]);
  }

  // A failed export is reported, once.
  {
    const w = world({ exportPdf: () => Promise.reject(new Error("tainted")) });
    w.state.ready = true;
    w.hook.mounted();
    await until(() => w.sent.length === 2, "failure reported");
    assert.deepStrictEqual(w.sent, [
      { name: "export_started", payload: { seq: "1" } },
      { name: "export_done", payload: { ok: false, seq: "1", reason: "tainted" } }
    ]);
    w.hook.destroyed();
  }

  // No viewer on the page: reported at once, never left hanging.
  {
    const w = world({ noFresco: true });
    w.hook.mounted();
    assert.deepStrictEqual(w.sent, [{ name: "export_done", payload: { ok: false, seq: "1", reason: "viewer not loaded" } }]);
    w.hook.destroyed();
  }

  // A viewer too old to export.
  {
    const w = world();
    global.window.Fresco.onReady = (_id, cb) => cb({});
    w.hook.mounted();
    await until(() => w.sent.length === 1, "old viewer reported");
    assert.deepStrictEqual(w.sent, [{ name: "export_done", payload: { ok: false, seq: "1", reason: "this viewer cannot export" } }]);
    w.hook.destroyed();
  }

  // Taken down before the layer was ready: it stops waiting and never
  // reports, so a late answer cannot land on the export after it.
  {
    const w = world();
    w.hook.mounted();
    await tick(250); // the poll runs, the layer is not ready
    w.hook.destroyed();
    w.state.ready = true; // too late
    await tick(250);
    assert.deepStrictEqual(w.calls, [], "no export after it was taken down");
    assert.deepStrictEqual(w.sent, [], "no report after it was taken down");
  }

  // Taken down after the layer is ready, before the frames run: no download.
  {
    const frames = [];
    const realFrame = global.requestAnimationFrame;
    global.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
    try {
      const w = world({ ready: true });
      w.hook.mounted();
      await until(() => frames.length === 1, "the first frame is queued once the layer is ready");
      w.hook.destroyed();
      frames[0]();
      assert.strictEqual(frames.length, 1, "a destroyed export does not queue the next frame");
      assert.deepStrictEqual(w.calls, []);
      assert.deepStrictEqual(w.sent, []);
    } finally {
      global.requestAnimationFrame = realFrame;
    }
  }

  // And after the first frame has queued the second.
  {
    const frames = [];
    const realFrame = global.requestAnimationFrame;
    global.requestAnimationFrame = (f) => { frames.push(f); return frames.length; };
    try {
      const w = world({ ready: true });
      w.hook.mounted();
      await until(() => frames.length === 1, "first frame queued");
      frames[0]();
      await until(() => frames.length === 2, "second frame queued");
      w.hook.destroyed();
      frames[1]();
      assert.deepStrictEqual(w.calls, []);
      assert.deepStrictEqual(w.sent, []);
    } finally {
      global.requestAnimationFrame = realFrame;
    }
  }

  // The 30s give-up is only for a layer that never gets ready. Once the
  // export starts it is cleared, and the server is told before exportPdf.
  {
    const realSet = global.setTimeout;
    const realClear = global.clearTimeout;
    const long = [];
    const cleared = [];
    global.setTimeout = (fn, ms, ...rest) => {
      const id = realSet(fn, ms, ...rest);
      if (ms === 30000) long.push(id);
      return id;
    };
    global.clearTimeout = (id) => {
      cleared.push(id);
      return realClear(id);
    };
    try {
      const w = world({ ready: true, exportPdf: () => new Promise(() => {}) });
      w.hook.mounted();
      await until(() => long.length === 1 && w.calls.length === 1, "give-up armed then export started");
      assert.ok(cleared.includes(long[0]), "the 30s give-up is cleared once export starts");
      assert.deepStrictEqual(w.sent.map((s) => s.name), ["export_started"]);
      assert.deepStrictEqual(w.calls, [{ filename: "Q3 plan.pdf", download: false }]);
      w.hook.destroyed();
    } finally {
      global.setTimeout = realSet;
      global.clearTimeout = realClear;
    }
  }

  // exportPdf throwing still reports, once, after the start.
  {
    const w = world({ ready: true, exportPdf: () => { throw new Error("boom"); } });
    w.hook.mounted();
    await until(() => w.sent.length === 2, "throw reported");
    assert.deepStrictEqual(w.sent, [
      { name: "export_started", payload: { seq: "1" } },
      { name: "export_done", payload: { ok: false, seq: "1", reason: "boom" } }
    ]);
    w.hook.destroyed();
  }

  // Same cleaning as BoardsPanel.pdf_filename/1. Keep the two in step.
  {
    const names = {
      "Q3 plan": "Q3 plan.pdf",
      "Q3 plan.pdf": "Q3 plan.pdf",
      "notes.PDF": "notes.pdf",
      "Q3: plan": "Q3_ plan.pdf",
      "a/b\\c*d?e\"f<g>h|i": "a_b_c_d_e_f_g_h_i.pdf",
      "Q3:\nplan": "Q3_plan.pdf",
      "   ": "board.pdf",
      "...": "board.pdf",
      "...hidden": "hidden.pdf",
      ".pdf": "board.pdf"
    };
    for (const [raw, expected] of Object.entries(names)) {
      const w = world({ ready: true });
      w.hook.el.dataset.filename = raw;
      w.hook.mounted();
      await until(() => w.calls.length === 1, "export for " + JSON.stringify(raw));
      assert.deepStrictEqual(w.calls, [{ filename: expected, download: false }], raw);
      w.hook.destroyed();
    }
  }

  console.log("Panel export: all checks passed");
})().catch((e) => { console.error(e); process.exit(1); });
