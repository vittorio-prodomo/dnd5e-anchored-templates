// @ts-check
/**
 * T162: discriminate a right-click TAP from a right-click DRAG in screen space.
 * A drag is a canvas pan and must not act (cancel/decrement); only a stationary
 * right-click is intent. Threshold matches CPR Crosshairs' 10px-per-axis rule so
 * every placement surface in this stack feels identical.
 */
export const TAP_THRESHOLD = 10;

/**
 * @param {{x: number, y: number}|null|undefined} down  screen-space right-button press
 * @param {{x: number, y: number}|null|undefined} up    screen-space release/contextmenu point
 * @param {number} [threshold]
 * @returns {boolean} true when this counts as a tap (missing data counts as a tap, so
 *   programmatic cancels with no pointer history keep working)
 */
export function isTap(down, up, threshold = TAP_THRESHOLD) {
  if (!down || !up) return true;
  return Math.abs(up.x - down.x) < threshold && Math.abs(up.y - down.y) < threshold;
}
