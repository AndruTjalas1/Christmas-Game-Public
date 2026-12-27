// Turns battle events into juice: floating numbers, screen shake, sound effects and music.
// Purely presentational: it reads BattleState and never changes it.
import { useEffect, useRef, useState, type RefObject } from 'react'
import { audioManager } from '../audio/audioManager'
import type { BattleState, CharacterId } from '../types/game'

export interface Floater {
  id: number
  target: CharacterId | 'boss'
  kind: 'damage' | 'heal' | 'stamina'
  amount: number
  big: boolean
}

const FLOAT_MS = 1400
/** Boss damage at or above this plays the big-hit sound (ultimates) */
const BIG_HIT = 50
/** Floating numbers at or above this are drawn extra large */
const BIG_NUMBER = 40
/** Total damage from one action that rattles the screen */
const SHAKE_TOTAL = 30
const HEAVY_SHAKE_TOTAL = 60
/** Let the final blow land before the fanfare starts */
const FANFARE_DELAY_MS = 700

function shake(el: HTMLElement | null, heavy: boolean) {
  if (!el || typeof el.animate !== 'function') return
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return
  const d = heavy ? 18 : 9
  el.animate(
    [
      { transform: 'translate(0, 0)' },
      { transform: `translate(${-d}px, ${d / 3}px)` },
      { transform: `translate(${d}px, ${-d / 3}px)` },
      { transform: `translate(${-d / 2}px, 0)` },
      { transform: `translate(${d / 2}px, ${d / 4}px)` },
      { transform: 'translate(0, 0)' },
    ],
    { duration: heavy ? 520 : 340, easing: 'ease-out' },
  )
}

export function useBattleFeedback(state: BattleState, shakeRef: RefObject<HTMLElement | null>) {
  const [floaters, setFloaters] = useState<Floater[]>([])
  const nextId = useRef(0)
  const prevPhase = useRef<BattleState['phase'] | null>(null)

  // React to whatever just happened (a new lastEvents array = a new action)
  useEffect(() => {
    const events = state.lastEvents
    if (!events.length) return

    const fresh: Floater[] = events
      .filter((e) => e.amount > 0)
      .map((e) => ({
        id: nextId.current++,
        target: e.target,
        kind: e.type,
        amount: e.amount,
        big: e.amount >= BIG_NUMBER,
      }))
    if (fresh.length) {
      setFloaters((cur) => [...cur, ...fresh])
      const ids = new Set(fresh.map((f) => f.id))
      window.setTimeout(() => setFloaters((cur) => cur.filter((f) => !ids.has(f.id))), FLOAT_MS)
    }

    const damage = events.filter((e) => e.type === 'damage' && e.amount > 0)
    const total = damage.reduce((sum, e) => sum + e.amount, 0)
    if (events.some((e) => e.type === 'heal' || e.type === 'stamina')) audioManager.play('heal')
    const bossHit = damage.find((e) => e.target === 'boss')
    if (bossHit) audioManager.play(bossHit.amount >= BIG_HIT ? 'bigHit' : 'hit')
    else if (damage.length) audioManager.play('bossAttack')
    if (total >= SHAKE_TOTAL) shake(shakeRef.current, total >= HEAVY_SHAKE_TOTAL)
  }, [state.lastEvents, shakeRef])

  // Music and jingles follow the phase of the battle
  useEffect(() => {
    const prev = prevPhase.current
    prevPhase.current = state.phase
    if (prev === state.phase) return undefined

    if (state.phase === 'playerTurn' && prev !== 'bossTurn') audioManager.startBgm()
    if (state.phase === 'lobby') audioManager.startMenuMusic()
    if (state.phase === 'victory' || state.phase === 'defeat') {
      audioManager.stopBgm()
      const won = state.phase === 'victory'
      const timer = window.setTimeout(() => audioManager.play(won ? 'victory' : 'defeat'), FANFARE_DELAY_MS)
      return () => window.clearTimeout(timer)
    }
    return undefined
  }, [state.phase])

  return { floaters }
}
