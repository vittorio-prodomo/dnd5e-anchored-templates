import { test } from "node:test";
import assert from "node:assert/strict";
import { isTap, TAP_THRESHOLD } from "../scripts/pointer.js";

test("stationary right-click is a tap", () => {
  assert.equal(isTap({ x: 100, y: 100 }, { x: 100, y: 100 }), true);
});

test("jitter under the threshold on both axes is a tap", () => {
  assert.equal(isTap({ x: 100, y: 100 }, { x: 109, y: 91 }), true);
});

test("a drag past the threshold on either axis is not a tap", () => {
  assert.equal(isTap({ x: 100, y: 100 }, { x: 100 + TAP_THRESHOLD, y: 100 }), false);
  assert.equal(isTap({ x: 100, y: 100 }, { x: 100, y: 100 - TAP_THRESHOLD }), false);
});

test("a diagonal pan is not a tap", () => {
  assert.equal(isTap({ x: 100, y: 100 }, { x: 240, y: 30 }), false);
});

test("missing pointer history counts as a tap (programmatic cancel keeps working)", () => {
  assert.equal(isTap(null, { x: 1, y: 2 }), true);
  assert.equal(isTap({ x: 1, y: 2 }, null), true);
  assert.equal(isTap(null, null), true);
});

test("custom threshold is respected", () => {
  assert.equal(isTap({ x: 0, y: 0 }, { x: 3, y: 0 }, 3), false);
  assert.equal(isTap({ x: 0, y: 0 }, { x: 2, y: 0 }, 3), true);
});
