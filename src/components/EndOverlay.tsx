import { useEffect, useRef, useState } from 'react'
import type { BattleState, GameData } from '../types/game'

const DEFAULT_FINALE = {
  title: 'VICTORY!',
  message: 'The heroes saved the day!',
}

const DEFAULT_LOOT = [
  '🧭 A tiny map of the workshop (mostly upside-down)',
  '🎀 A coil of perfectly untangled ribbon',
  '🍪 One cookie returned (with a bite missing)',
  '📝 A list of the party\'s best moments',
  '🏅 Title: Official Prank Detective',
]

const FLAKES = ['❄️', '🎄', '⭐', '🎁', '✨']
// Fixed pseudo-random layout so the confetti is the same every render
const PIECES = Array.from({ length: 28 }, (_, i) => ({
  emoji: FLAKES[i % FLAKES.length],
  left: (i * 37) % 100,
  delay: (i * 0.37) % 3,
  duration: 4 + (i % 5) * 0.8,
}))

/** Buttons stay locked briefly so a mashed OK press can't skip the finale */
const READY_MS = 1800

interface Props {
  data: GameData
  state: BattleState
  onPlayAgain: () => void
}

export function EndOverlay({ data, state, onPlayAgain }: Props) {
  const won = state.phase === 'victory'
  const { boss, characters } = data
  const finale = data.finale ?? DEFAULT_FINALE
  const loot = boss.loot ?? DEFAULT_LOOT
  const standing = characters.filter((c) => state.party[c.id].hp > 0).length

  const [ready, setReady] = useState(false)
  const button = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const timer = window.setTimeout(() => setReady(true), READY_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (ready) button.current?.focus()
  }, [ready])

  return (
    <div className={`end ${won ? 'end-win' : 'end-lose'}`} role="dialog" aria-live="polite">
      {won &&
        PIECES.map((p, i) => (
          <span
            key={i}
            className="flake"
            aria-hidden="true"
            style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.duration}s` }}
          >
            {p.emoji}
          </span>
        ))}

      <div className="end-card box">
        {won ? (
          <>
            <p className="end-eyebrow">Victory!</p>
            <h1 className="merry">🎄 {finale.title} 🎄</h1>
            <p>{finale.message}</p>
            <p className="end-line">{boss.defeatLine}</p>
            <h2>🎁 LOOT DROPPED 🎁</h2>
            <ul className="loot">
              {loot.map((item, i) => (
                <li key={item} style={{ animationDelay: `${1 + i * 0.45}s` }}>
                  {item}
                </li>
              ))}
            </ul>
            <p className="music-credit">
              Victory music: Deck The Halls by{' '}
              <a href="https://onsound.eu/" target="_blank" rel="noreferrer">Alex-Productions</a>.
              {' '}Music promoted by{' '}
              <a href="https://www.chosic.com/free-music/all/" target="_blank" rel="noreferrer">Chosic</a>.
              {' '}Licensed under{' '}
              <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
                Creative Commons CC BY 3.0
              </a>. Track used without modifications.
            </p>
          </>
        ) : (
          <>
            <p className="end-eyebrow">Defeat</p>
            <h1>💀 DEFEAT 💀</h1>
            <p className="end-line">{boss.victoryLine}</p>
            <p>Even heroes get coal sometimes. Merry Christmas anyway! 🎄</p>
          </>
        )}

        <p className="end-stats">
          Rounds: {state.round} · Heroes standing: {standing}/{characters.length}
        </p>
        <button ref={button} type="button" disabled={!ready} onClick={onPlayAgain}>
          {won ? 'Play Again' : 'Try Again'}
        </button>
      </div>
    </div>
  )
}
