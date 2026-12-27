import type { CharacterId } from '../types/game'
import type { Floater } from '../hooks/useBattleFeedback'

/** Floating damage / heal numbers and a quick colour flash. Put inside a `position: relative` box. */
export function FeedbackLayer({
  floaters,
  target,
}: {
  floaters: Floater[]
  target: CharacterId | 'boss'
}) {
  const mine = floaters.filter((f) => f.target === target)
  const last = mine[mine.length - 1]

  return (
    <div className="fx" aria-hidden="true">
      {/* A new key restarts the flash animation on every hit */}
      {last && <span key={last.id} className={`flash flash-${last.kind}`} />}
      {mine.map((f) => (
        <span
          key={f.id}
          className={`float float-${f.kind}${f.big ? ' big' : ''}`}
          style={{ marginLeft: `${((f.id % 3) - 1) * 28}px` }}
        >
          {f.kind === 'damage' ? '-' : '+'}
          {f.amount}
        </span>
      ))}
    </div>
  )
}
