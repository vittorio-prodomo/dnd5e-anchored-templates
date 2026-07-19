# Anchored Orbit Templates (dnd5e, v13)

Self-origin **area** spells — Thunderwave (cube), Burning Hands (cone), self lines — place by
**orbiting the caster**: the shape stays flush against the caster's token and aims by the
cursor direction, rotating freely with **no grid snap**. Left-click confirms and fires.

Everything else is untouched: ranged templates (Fireball), circles/spheres/emanations, and
manually-placed templates all behave exactly as before.

## How it works

Rather than compute a custom rotated shape, it rides dnd5e's own representation: a cube is
normalised to a **square `ray`** (the same trick dnd5e uses when *grid-aligned square
templates* is off), which rotates natively via `direction`. Cones and lines already rotate
that way. So the whole feature is just: **anchor the origin to the caster, set `direction`
from the mouse** — native Foundry rendering and midi targeting handle the rest.

Implemented as three `libWrapper` wraps on `dnd5e.canvas.AbilityTemplate` (move / rotate /
confirm) plus the `dnd5e.createActivityTemplate` hook for tagging, all gated to qualifying
self-origin templates and passing everything else straight through.

## Requirements

- Foundry VTT v13, dnd5e 5.x
- [lib-wrapper](https://foundryvtt.com/packages/lib-wrapper)

## Tests

`npm test` — unit tests for the pure anchor math (`scripts/geometry.js`). The placement
behaviour itself is verified live in Foundry.
