// @ts-check
/**
 * dnd5e-anchored-templates
 *
 * Self-origin AREA spells (Thunderwave cube, Burning Hands cone, self lines) place by
 * ORBITING the caster: the shape stays anchored to the caster's token and aims by cursor
 * direction, rotating freely with no grid snap. Left-click confirms.
 *
 * Approach: ride dnd5e's own "cube-as-ray" representation (the trick dnd5e itself uses when
 * `gridAlignedSquareTemplates` is off) so the square rotates via native `direction` — no
 * custom shape math. The feature reduces to: at creation, tag qualifying templates (and
 * normalise cubes to a square ray); during placement, anchor the origin to the caster and
 * drive `direction` from the mouse; keep our off-grid origin on confirm.
 *
 * Verified against dnd5e 5.3.3 + Foundry v13.351 installed source:
 *   - dnd5e.canvas.AbilityTemplate.prototype._on{Move,Rotate,Confirm}Placement (the cast path)
 *   - dnd5e.createActivityTemplate(activity, templates) fires before the preview is drawn
 *   - core MeasuredTemplate renders/targets rays natively (no _computeShape override needed)
 */

import { computeAnchor } from "./geometry.js";
import { isTap } from "./pointer.js";

export const MODULE_ID = "dnd5e-anchored-templates";
const FLAG = MODULE_ID;
const KIND = { CUBE: "cube", CONE: "cone", LINE: "line" };

/* -------------------------------------------- */
/*  Qualification + caster resolution           */
/* -------------------------------------------- */

/**
 * Which orbit behaviour, if any, an activity's template should use.
 * Qualifies only self-origin, asymmetric areas; circle/sphere/radius/emanation are
 * rotationally symmetric so orbiting is meaningless — left untouched.
 * @param {object} activity
 * @returns {"cube"|"cone"|"line"|null}
 */
function orbitKind(activity) {
  if (activity?.range?.units !== "self") return null;
  switch (activity?.target?.template?.type) {
    case "cube": return KIND.CUBE;
    case "cone": return KIND.CONE;
    case "line": return KIND.LINE;
    default: return null;
  }
}

/**
 * The caster's token on the current scene: a controlled token for the actor if there is
 * one, otherwise its first active token. Null if the caster has no token to anchor to.
 * @param {object} activity
 * @returns {Token|null}
 */
function casterToken(activity) {
  const actor = activity?.actor;
  if (!actor || !canvas?.ready) return null;
  const controlled = canvas.tokens.controlled.find((t) => t.actor === actor);
  return controlled ?? actor.getActiveTokens?.(true)?.[0] ?? null;
}

const isOurs = (tmpl) => tmpl?.document?.flags?.[FLAG]?.orbit === true;

/* -------------------------------------------- */
/*  Create: tag + normalise                     */
/* -------------------------------------------- */

/**
 * Tag qualifying templates and normalise cubes to a rotatable square ray, before the
 * preview is drawn. Fires on `dnd5e.createActivityTemplate`.
 * @param {object} activity
 * @param {object[]} templates  AbilityTemplate instances.
 */
function onCreateActivityTemplate(activity, templates) {
  const kind = orbitKind(activity);
  if (!kind) return;
  const token = casterToken(activity);
  if (!token) return; // nothing to anchor to
  const center = token.center;
  for (const t of templates) {
    const doc = t.document;
    // Cube → square ray so it rotates via `direction` regardless of the
    // gridAlignedSquareTemplates setting (which would otherwise force an unrotatable rect).
    if (kind === KIND.CUBE) {
      const size = doc.flags?.dnd5e?.dimensions?.size ?? doc.distance;
      doc.updateSource({ t: "ray", distance: size, width: size });
    }
    // Start anchored on the caster (avoids a one-frame flash at the canvas origin).
    // `midi-qol.noTemplateSnap` opts out of MidiQoL's grid-snapping so our free orbit survives.
    doc.updateSource({
      x: center.x,
      y: center.y,
      direction: 0,
      flags: {
        [FLAG]: { orbit: true, tokenId: token.id, kind },
        "midi-qol": { noTemplateSnap: true },
      },
    });
    // Own property, so it shadows the prototype outright — see onMovePlacement's note.
    // dnd5e binds `this._onMovePlacement` later, in activatePreviewListeners().
    t._onMovePlacement = onMovePlacement;
  }
}

/* -------------------------------------------- */
/*  Placement handler wraps                      */
/* -------------------------------------------- */

/**
 * Anchor origin to the caster and aim by cursor direction — replaces the default
 * cursor-follow (and its grid snap) for our templates.
 *
 * ⚠️ Installed as an OWN property on each template we take over, NOT via libWrapper on the
 * prototype (unlike the two below). MidiQoL wraps the same prototype method and, for its own
 * anchored and range-clamped templates, deliberately returns WITHOUT chaining — and it
 * registers at `ready`, after our `setup`, so it sits outside us in the chain. Sharing that
 * chain cost us twice: self-origin cones and lines are exactly the shape MidiQoL anchors
 * itself (`flags.midi-qol.anchorToToken`), so our orbit was silently replaced by its
 * border-anchored placement; and every range-limited template (Faerie Fire et al) raised a
 * libWrapper "did not chain the wrapper" conflict toast naming us as the skipped package.
 * An own property shadows the prototype outright, so neither module can swallow the other.
 *
 * @this {object} AbilityTemplate
 */
function onMovePlacement(event) {
  event.stopPropagation();
  const { tokenId, kind } = this.document.flags[FLAG];
  const token = canvas.tokens.get(tokenId);
  // Token gone — hand back to the prototype chain (dnd5e's default, MidiQoL's wrapper and all).
  if (!token) return Object.getPrototypeOf(this)._onMovePlacement.call(this, event);
  const cursor = event.data.getLocalPosition(this.layer);
  const half = kind === KIND.CONE ? 0 : token.w / 2; // cone apex on centre; cube/line flush at edge
  const { x, y, direction } = computeAnchor(token.center, half, cursor);
  this.document.updateSource({ x, y, direction });
  this.refresh();
}

/**
 * Mouse-direction is the only control — swallow the wheel for our templates.
 * T162: a held Alt turns the wheel into canvas zoom on EVERY template preview (ours
 * included) — return without stopping propagation so the event reaches core
 * MouseManager's zoom fallthrough (its window listener; dnd5e's stopPropagation is
 * what normally starves it). Mirrors CPR Crosshairs' Alt convention.
 * @this {object} AbilityTemplate
 */
function onRotatePlacement(wrapped, event) {
  if (event?.altKey) return;
  if (!isOurs(this)) return wrapped(event);
  event.stopPropagation();
}

/**
 * T162: right-click DRAG pans the canvas; only a stationary right-click cancels.
 * dnd5e binds cancel to `contextmenu`, which also fires at the END of a right drag —
 * so panning aborted the placement. Discriminate against the recorded right-button
 * press. Applies to every template preview, not just ours.
 * @this {object} AbilityTemplate
 */
async function onCancelPlacement(wrapped, event) {
  if (event && rightDown && !isTap(rightDown, { x: event.screenX, y: event.screenY })) return;
  return wrapped(event);
}

/** Screen-space position of the last right-button press (for tap-vs-drag). */
let rightDown = null;
function onPointerDown(event) {
  if (event.button === 2) rightDown = { x: event.screenX, y: event.screenY };
}

/**
 * Keep our anchored (off-grid) origin: neutralise the confirm-time snap for our templates
 * by scoping an identity `getSnappedPoint` to just this confirm call.
 * @this {object} AbilityTemplate
 */
async function onConfirmPlacement(wrapped, event) {
  if (!isOurs(this)) return wrapped(event);
  const layer = this.layer; // === canvas.templates; the original snaps via canvas.templates.getSnappedPoint
  layer.getSnappedPoint = (p) => p;
  try {
    return await wrapped(event);
  } finally {
    delete layer.getSnappedPoint; // restore the inherited prototype method
  }
}

/* -------------------------------------------- */
/*  Registration                                 */
/* -------------------------------------------- */

function registerWraps() {
  // `_onMovePlacement` is deliberately absent — it is installed per template instance
  // instead, to stay out of MidiQoL's wrapper chain. See its doc comment.
  const P = "dnd5e.canvas.AbilityTemplate.prototype";
  libWrapper.register(MODULE_ID, `${P}._onRotatePlacement`, onRotatePlacement, "MIXED");
  libWrapper.register(MODULE_ID, `${P}._onConfirmPlacement`, onConfirmPlacement, "MIXED");
  libWrapper.register(MODULE_ID, `${P}._onCancelPlacement`, onCancelPlacement, "MIXED");
  window.addEventListener("mousedown", onPointerDown, { capture: true, passive: true });
}

Hooks.once("setup", () => {
  if (!game.modules.get("lib-wrapper")?.active) {
    console.error(`${MODULE_ID} | lib-wrapper is required but not active — aborting.`);
    return;
  }
  registerWraps();
  Hooks.on("dnd5e.createActivityTemplate", onCreateActivityTemplate);
  console.log(`${MODULE_ID} | ready — orbit placement active for self-origin area spells.`);
});
