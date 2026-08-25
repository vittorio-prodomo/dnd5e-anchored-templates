// @ts-check
/**
 * Wiring tests for the move-placement handler (T84).
 *
 * The point of these is the *installation shape*, not the geometry (that is
 * geometry.test.js): our move handler must live as an OWN property on each
 * template we take over, and must NOT be registered on the shared
 * AbilityTemplate prototype via libWrapper. MidiQoL wraps that same prototype
 * method and deliberately returns without chaining for its own anchored /
 * range-clamped templates, which silently swallowed our handler.
 */
import test from "node:test";
import assert from "node:assert/strict";

/* -------------------------------------------- */
/*  Foundry global stubs                        */
/* -------------------------------------------- */

const hooks = { once: new Map(), on: new Map() };
const libWrapperCalls = [];

globalThis.Hooks = {
  once: (name, fn) => hooks.once.set(name, fn),
  on: (name, fn) => hooks.on.set(name, fn),
};
globalThis.libWrapper = {
  register: (id, target, fn, type) => libWrapperCalls.push({ id, target, fn, type }),
};
globalThis.game = { modules: { get: () => ({ active: true }) } };
globalThis.window = { addEventListener: () => {} };

const TOKEN = {
  id: "tok1",
  w: 100,
  center: { x: 1000, y: 1000 },
};
globalThis.canvas = {
  ready: true,
  tokens: {
    controlled: [],
    get: (id) => (id === TOKEN.id ? TOKEN : null),
  },
};

const { MODULE_ID } = await import("../scripts/module.js");

// Run the module's own setup, exactly as Foundry would.
hooks.once.get("setup")();
const onCreateActivityTemplate = hooks.on.get("dnd5e.createActivityTemplate");

/* -------------------------------------------- */
/*  Fixtures                                    */
/* -------------------------------------------- */

/** A stand-in AbilityTemplate whose document records every updateSource patch. */
function fakeTemplate() {
  const doc = {
    x: 0,
    y: 0,
    distance: 15,
    flags: {},
    updateSource(patch) {
      Object.assign(this, patch);
      if (patch.flags) this.flags = foundryMerge(this.flags, patch.flags);
    },
  };
  return { document: doc, layer: {}, refreshed: 0, refresh() { this.refreshed++; } };
}

const foundryMerge = (a, b) => {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) ? foundryMerge(out[k] ?? {}, v) : v;
  }
  return out;
};

const activity = (type) => ({
  actor: { getActiveTokens: () => [TOKEN] },
  range: { units: "self" },
  target: { template: { type } },
});

const moveEvent = (x, y) => ({
  stopPropagation() { this.stopped = true; },
  stopped: false,
  data: { getLocalPosition: () => ({ x, y }) },
});

/* -------------------------------------------- */
/*  Tests                                       */
/* -------------------------------------------- */

test("the move handler is NOT registered on the shared prototype via libWrapper", () => {
  const moveRegs = libWrapperCalls.filter((c) => c.target.endsWith("._onMovePlacement"));
  assert.equal(
    moveRegs.length, 0,
    "registering _onMovePlacement on the prototype puts us in MidiQoL's wrapper chain, "
    + "where its non-chaining anchored/range-clamped paths silently drop us",
  );
});

test("rotate + confirm stay on the prototype (MidiQoL does not wrap those)", () => {
  const targets = libWrapperCalls.map((c) => c.target);
  assert.ok(targets.some((t) => t.endsWith("._onRotatePlacement")), targets.join(", "));
  assert.ok(targets.some((t) => t.endsWith("._onConfirmPlacement")), targets.join(", "));
});

for (const kind of ["cone", "cube", "line"]) {
  test(`a self-origin ${kind} gets its own move handler installed on the instance`, () => {
    const t = fakeTemplate();
    onCreateActivityTemplate(activity(kind), [t]);
    assert.ok(
      Object.prototype.hasOwnProperty.call(t, "_onMovePlacement"),
      "own property missing — the prototype (and MidiQoL's wrapper) would win",
    );
    assert.equal(typeof t._onMovePlacement, "function");
  });
}

test("a template we do not own is left completely untouched", () => {
  const t = fakeTemplate();
  onCreateActivityTemplate({ ...activity("cone"), range: { units: "ft" } }, [t]);
  assert.equal(Object.prototype.hasOwnProperty.call(t, "_onMovePlacement"), false);
  assert.equal(t.document.flags[MODULE_ID], undefined);
});

test("the installed handler anchors a cone apex on the caster centre", () => {
  const t = fakeTemplate();
  onCreateActivityTemplate(activity("cone"), [t]);
  const ev = moveEvent(2000, 1000); // due east of the caster
  t._onMovePlacement(ev);
  assert.equal(ev.stopped, true, "must swallow the event so nothing else moves the template");
  assert.equal(t.document.x, 1000);
  assert.equal(t.document.y, 1000);
  assert.equal(t.document.direction, 0);
  assert.equal(t.refreshed, 1);
});

test("the installed handler holds a cube flush at the token edge", () => {
  const t = fakeTemplate();
  onCreateActivityTemplate(activity("cube"), [t]);
  t._onMovePlacement(moveEvent(2000, 1000));
  assert.equal(t.document.x, 1050); // centre + w/2
  assert.equal(t.document.y, 1000);
});

test("the handler falls back to the prototype when the caster token is gone", () => {
  const t = fakeTemplate();
  onCreateActivityTemplate(activity("cone"), [t]);
  t.document.flags[MODULE_ID].tokenId = "vanished";

  let fellBack = 0;
  Object.setPrototypeOf(t, { _onMovePlacement() { fellBack++; } });

  t._onMovePlacement(moveEvent(2000, 1000));
  assert.equal(fellBack, 1, "must defer to the prototype chain (dnd5e + MidiQoL) if we cannot anchor");
  assert.equal(t.refreshed, 0);
});
