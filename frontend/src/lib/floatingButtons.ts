/**
 * Decided 22/12/2026 (owner): the round buttons at the bottom right (chat, "add a lead", the notebook,
 * the assistant) are one utility button. Pressed, it fans its tools out around itself, over a quarter
 * circle from straight up to straight left; the chat's bubbles stack above it while it is closed.
 */

/** The utility button: 80 px from the bottom, 56 px across. */
const BUTTON_TOP = 80 + 56
const GAP = 12
/** A tool and a chat bubble are 48 px across. */
export const TOOL_SIZE = 48
/** From the middle of the button to the middle of a tool: four tools then sit 12 px apart. */
export const FAN_RADIUS = 116

/** Where each of `count` tools sits: px to the left of and above the middle of the button. */
export function fanOffsets(count: number): { left: number; up: number }[] {
  return Array.from({ length: count }, (_, index) => {
    const angle = count === 1 ? Math.PI / 4 : (index * Math.PI) / 2 / (count - 1)
    return { left: Math.round(FAN_RADIUS * Math.sin(angle)), up: Math.round(FAN_RADIUS * Math.cos(angle)) }
  })
}

/** How far from the bottom the chat bubble at `index` sits (0 is the one just above the button). */
export const bubbleBottom = (index: number): number => BUTTON_TOP + GAP + index * (TOOL_SIZE + GAP)
