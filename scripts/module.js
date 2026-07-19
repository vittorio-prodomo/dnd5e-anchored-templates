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
  }
}

/* -------------------------------------------- */
/*  Placement handler wraps                      */
/* -------------------------------------------- */

/**
 * Anchor origin to the caster and aim by cursor direction — replaces the default
 * cursor-follow (and its grid snap) for our templates.
 * @this {object} AbilityTemplate
 */
function onMovePlacement(wrapped, event) {
  if (!isOurs(this)) return wrapped(event);
  event.stopPropagation();
  const { tokenId, kind } = this.document.flags[FLAG];
  const token = canvas.tokens.get(tokenId);
  if (!token) return wrapped(event); // token gone — fall back to default
  const cursor = event.data.getLocalPosition(this.layer);
  const half = kind === KIND.CONE ? 0 : token.w / 2; // cone apex on centre; cube/line flush at edge
  const { x, y, direction } = computeAnchor(token.center, half, cursor);
  this.document.updateSource({ x, y, direction });
  this.refresh();
}

/**
 * Mouse-direction is the only control — swallow the wheel for our templates.
 * @this {object} AbilityTemplate
 */
function onRotatePlacement(wrapped, event) {
  if (!isOurs(this)) return wrapped(event);
  event.stopPropagation();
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
  const P = "dnd5e.canvas.AbilityTemplate.prototype";
  libWrapper.register(MODULE_ID, `${P}._onMovePlacement`, onMovePlacement, "MIXED");
  libWrapper.register(MODULE_ID, `${P}._onRotatePlacement`, onRotatePlacement, "MIXED");
  libWrapper.register(MODULE_ID, `${P}._onConfirmPlacement`, onConfirmPlacement, "MIXED");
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
