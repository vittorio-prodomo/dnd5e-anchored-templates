// @ts-check
import test from "node:test";
import assert from "node:assert/strict";
import { computeAnchor } from "../scripts/geometry.js";

const approx = (a, b, eps = 1e-9) => Math.abs(a - b) <= eps;

test("cursor due east → origin one half-step east, direction 0°", () => {
  const r = computeAnchor({ x: 1000, y: 1000 }, 70, { x: 1500, y: 1000 });
  assert.ok(approx(r.x, 1070), `x=${r.x}`);
  assert.ok(approx(r.y, 1000), `y=${r.y}`);
  assert.ok(approx(r.direction, 0), `dir=${r.direction}`);
});

test("cursor due south (+y) → origin one half-step south, direction 90°", () => {
  const r = computeAnchor({ x: 1000, y: 1000 }, 70, { x: 1000, y: 1500 });
  assert.ok(approx(r.x, 1000), `x=${r.x}`);
  assert.ok(approx(r.y, 1070), `y=${r.y}`);
  assert.ok(approx(r.direction, 90), `dir=${r.direction}`);
});

test("cursor due north (−y) → direction −90°", () => {
  const r = computeAnchor({ x: 1000, y: 1000 }, 70, { x: 1000, y: 500 });
  assert.ok(approx(r.direction, -90), `dir=${r.direction}`);
});

test("cone (half = 0): origin stays exactly on the caster centre, still aims", () => {
  const r = computeAnchor({ x: 640, y: 640 }, 0, { x: 900, y: 900 });
  assert.ok(approx(r.x, 640), `x=${r.x}`);
  assert.ok(approx(r.y, 640), `y=${r.y}`);
  assert.ok(approx(r.direction, 45), `dir=${r.direction}`);
});

test("origin is always exactly `half` from the centre along the aim (any angle)", () => {
  const center = { x: 200, y: 300 }, half = 70;
  for (const cursor of [{ x: -500, y: 120 }, { x: 700, y: -900 }, { x: 201, y: 299 }]) {
    const r = computeAnchor(center, half, cursor);
    const d = Math.hypot(r.x - center.x, r.y - center.y);
    assert.ok(approx(d, half, 1e-9), `dist ${d} ≠ ${half}`);
  }
});
