/** The red count on the corner of a round button or chat bubble. */
export function CountBadge({ value }: { value: number }) {
  return (
    <span aria-hidden className="absolute -top-1 -right-1 min-w-5 rounded-sm bg-alert px-1 text-center text-xs leading-5 font-medium text-canvas tabular-nums">
      {value > 99 ? '99+' : value}
    </span>
  )
}
