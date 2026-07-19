// @ts-check

/**
 * Compute the anchored origin + aim direction for an orbiting self-origin template.
 *
 * The origin is placed `half` pixels from the caster's centre along the cursor
 * direction — `half = tokenWidth/2` for cubes/lines (near edge flush against the
 * token), or `0` for cones (apex sits on the caster's centre). The direction is the
 * cursor bearing in degrees, which native Foundry ray/cone rendering rotates to.
 *
 * Pure: no Foundry globals, so it is unit-tested directly.
 *
 * @param {{x:number,y:number}} center  Caster token centre (px).
 * @param {number} half                 Offset of the origin from the centre (px); 0 for cones.
 * @param {{x:number,y:number}} cursor  Cursor position (px, same frame as `center`).
 * @returns {{x:number,y:number,direction:number}} Origin (px) and aim direction (degrees).
 */
export function computeAnchor(center, half, cursor) {
  const theta = Math.atan2(cursor.y - center.y, cursor.x - center.x);
  return {
    x: center.x + Math.cos(theta) * half,
    y: center.y + Math.sin(theta) * half,
    direction: (theta * 180) / Math.PI,
  };
}
