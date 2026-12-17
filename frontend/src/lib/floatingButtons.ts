/**
 * Decided 18/12/2026 (owner): the round buttons stacked at the bottom right, over the assistant's:
 * the notebook, then "add a lead", then the chat. Each sits 12 px above the one below it.
 */
export const FAB_CLASS =
  'fixed right-5 z-40 flex size-12 cursor-pointer items-center justify-center rounded-full border-2 border-primary bg-canvas text-primary transition-[transform,background-color,opacity] duration-200 ease-out hover:scale-105 hover:bg-band-blue focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:outline-none motion-reduce:transition-none md:right-7'

/** The assistant's button: 80 px from the bottom, 56 px tall. */
const ASSISTANT_TOP = 80 + 56
const GAP = 12
const SIZE = 48

/** How far from the bottom the button in `slot` sits (0 is the lowest of these, the notebook's). */
export const fabBottom = (slot: number, aboveAssistant: boolean): number =>
  (aboveAssistant ? ASSISTANT_TOP + GAP : 80) + slot * (SIZE + GAP)
