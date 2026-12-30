import { useEffect, useReducer, useRef, useState } from 'react'
import { audioManager } from '../audio/audioManager'
import { gameData } from '../data/gameData'
import { createBattleReducer, createInitialState } from '../engine/battleReducer'
import { useBattleFeedback } from '../hooks/useBattleFeedback'
import type { HostRoom } from '../net/useRoomSync'
import type { CharacterId, Move } from '../types/game'
import { EndOverlay } from './EndOverlay'
import { FeedbackLayer } from './FeedbackLayer'
import { SoundToggles } from './SoundToggles'
import './battle.css'
import './effects.css'

const reducer = createBattleReducer(gameData)
const BOSS_DELAY_MS = 1800
/** Boss shows the ENRAGED badge at or below this share of its HP */
const ENRAGE_AT = 0.3
/** Heroes show LOW HP at or below this share of their HP */
const LOW_HP_AT = 0.3
const BUTTONS = 'button:not(:disabled)'

function Bar({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="bar-row">
      <span>{label}</span>
      <div className={`bar bar-${label.toLowerCase()}`}>
        <div style={{ width: `${(value / max) * 100}%` }} />
      </div>
      <span>{value}/{max}</span>
    </div>
  )
}

/** Everything a TV remote can reach: the current panel plus the sound toggles */
function navButtons(root: HTMLElement | null): HTMLButtonElement[] {
  return [
    ...Array.from(root?.querySelectorAll<HTMLButtonElement>(BUTTONS) ?? []),
    ...Array.from(document.querySelectorAll<HTMLButtonElement>(`.sound-toggles ${BUTTONS}`)),
  ]
}

interface LocalCouchScreenProps {
  /** TV Host mode: heroes claimed by a phone are played from that phone */
  room?: HostRoom
  battlePage: boolean
  onStartBattle: () => void
  onReturnToLobby: () => void
}

export function LocalCouchScreen({
  room,
  battlePage,
  onStartBattle,
  onReturnToLobby,
}: LocalCouchScreenProps) {
  const [state, dispatch] = useReducer(reducer, gameData, createInitialState)
  /** An ally heal that is waiting for a target */
  const [pending, setPending] = useState<Move | null>(null)
  const controls = useRef<HTMLDivElement>(null)
  const overlay = useRef<HTMLDivElement>(null)
  const stage = useRef<HTMLElement>(null)

  const { floaters } = useBattleFeedback(state, stage)

  const { boss, characters } = gameData
  const hero = characters[state.activeIndex]
  const over = state.phase === 'victory' || state.phase === 'defeat'
  const enraged = state.bossHp > 0 && state.bossHp / boss.maxHp <= ENRAGE_AT
  /** The active hero is being played from a phone, so the TV buttons stay out of the way */
  const phoneHero = !!room && room.claimed.includes(hero.id)

  const broadcast = room?.broadcast
  const subscribeMoves = room?.subscribeMoves

  // Browsers block sound until the first click or key press
  useEffect(() => audioManager.installAutoUnlock(), [])

  // Phones see every state change
  useEffect(() => {
    broadcast?.(state)
  }, [broadcast, state])

  // Moves chosen on a phone; the reducer ignores anything out of turn
  useEffect(
    () =>
      subscribeMoves?.((characterId, moveId, targetId) =>
        dispatch({ type: 'PLAYER_MOVE', characterId, moveId, targetId }),
      ),
    [subscribeMoves],
  )

  useEffect(() => {
    if (battlePage && state.phase === 'lobby') dispatch({ type: 'START' })
    if (!battlePage && state.phase !== 'lobby') dispatch({ type: 'RESET' })
  }, [battlePage, state.phase])

  // The boss acts on its own after a short pause
  useEffect(() => {
    if (state.phase !== 'bossTurn') return
    const timer = setTimeout(
      () => dispatch({ type: 'BOSS_TURN', attackRoll: Math.random(), targetRoll: Math.random() }),
      BOSS_DELAY_MS,
    )
    return () => clearTimeout(timer)
  }, [state.phase])

  // Keep a button focused so a TV remote always has somewhere to be
  useEffect(() => {
    const root = overlay.current ?? controls.current
    root?.querySelector<HTMLButtonElement>(BUTTONS)?.focus()
  }, [state.phase, state.activeIndex, state.round, pending, phoneHero])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // A held OK button must not click through several turns
      if (e.key === 'Enter' && e.repeat) return e.preventDefault()
      if (e.key === 'Escape' || e.key === 'Backspace') {
        e.preventDefault()
        return setPending(null)
      }
      const step = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]
      if (!step) return
      e.preventDefault()
      const buttons = navButtons(overlay.current ?? controls.current)
      if (!buttons.length) return
      const at = buttons.indexOf(document.activeElement as HTMLButtonElement)
      buttons[(at + step + buttons.length) % buttons.length].focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  function start() {
    audioManager.unlock()
    audioManager.play('click')
    onStartBattle()
    dispatch({ type: 'START' })
  }

  function playAgain() {
    audioManager.stopBgm()
    audioManager.play('click')
    dispatch({ type: 'RESET' })
    dispatch({ type: 'START' })
  }

  function play(move: Move, targetId?: CharacterId) {
    audioManager.play('click')
    if (move.target === 'ally' && !targetId) return setPending(move)
    setPending(null)
    dispatch({ type: 'PLAYER_MOVE', characterId: hero.id, moveId: move.id, targetId })
  }

  if (state.phase === 'lobby') {
    return (
      <main className="screen">
        <SoundToggles />
        <section className="panel" ref={controls}>
          <p className="eyebrow">Family RPG Boss Battle</p>
          <h1>{boss.emoji} {boss.name}</h1>
          <p>Pass the remote. Arrows to choose, OK to attack.</p>
          <p className="music-credit">
            Menu music: First Snow by{' '}
            <a href="https://soundcloud.com/sakuragirl_official" target="_blank" rel="noreferrer">Sakura Girl</a>.
            {' '}Music promoted by{' '}
            <a href="https://www.chosic.com/free-music/all/" target="_blank" rel="noreferrer">Chosic</a>.
            {' '}Licensed under{' '}
            <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noreferrer">
              Creative Commons CC BY 3.0
            </a>. Track used without modifications.
          </p>
          <div className="actions">
            <button onClick={start}>Start Battle</button>
          </div>
        </section>
      </main>
    )
  }

  return (
    <>
      <main className="battle" ref={stage}>
        <SoundToggles />

        <section className={`boss box${enraged ? ' enraged' : ''}`}>
          <FeedbackLayer floaters={floaters} target="boss" />
          <div className="sprite">
            {boss.sprite ? <img src={boss.sprite} alt="" /> : boss.emoji}
          </div>
          <h1>{boss.name}</h1>
          <Bar label="HP" value={state.bossHp} max={boss.maxHp} />
          <div className="badges">
            {enraged && <span className="badge badge-rage">😡 ENRAGED</span>}
          </div>
        </section>

        <section className="dialogue box" aria-live="polite">
          {state.log.slice(-3).map((line, i) => (
            <p key={i}>{line}</p>
          ))}
        </section>

        <section className="party">
          {characters.map((c, i) => {
            const { hp, stamina } = state.party[c.id]
            const active = state.phase === 'playerTurn' && i === state.activeIndex
            return (
              <div key={c.id} className={`hero box${active ? ' active' : ''}${hp === 0 ? ' down' : ''}`}>
                <FeedbackLayer floaters={floaters} target={c.id} />
                <div className="portrait">
                  {c.portrait ? <img src={c.portrait} alt="" /> : c.emoji}
                </div>
                <strong>{c.name}{hp === 0 ? ' (down)' : ''}</strong>
                <Bar label="HP" value={hp} max={c.maxHp} />
                <Bar label="Stamina" value={stamina} max={c.maxStamina} />
                <div className="badges">
                  {room?.claimed.includes(c.id) && <span className="badge badge-phone">📱 PHONE</span>}
                  {hp === 0 ? (
                    <span className="badge badge-down">💀 DOWN</span>
                  ) : (
                    hp / c.maxHp <= LOW_HP_AT && <span className="badge badge-low">⚠️ LOW HP</span>
                  )}
                </div>
              </div>
            )
          })}
        </section>

        <div className="controls box" ref={controls}>
          {over ? (
            <h2>{state.phase === 'victory' ? `${boss.name} is defeated!` : 'The party has fallen…'}</h2>
          ) : state.phase === 'bossTurn' ? (
            <h2>{boss.name} is plotting…</h2>
          ) : phoneHero ? (
            <>
              <h2>Waiting for {hero.name}&rsquo;s phone…</h2>
              <button className="wide" onClick={() => room?.release(hero.id)}>
                Play {hero.name} on the TV instead
              </button>
            </>
          ) : pending ? (
            <>
              <h2>
                {pending.name}:{' '}
                {pending.kind === 'restoreStamina' ? 'restore stamina for who?' : 'heal who?'}
              </h2>
              {characters.map((c) => (
                <button key={c.id} onClick={() => play(pending, c.id)}>
                  <span className="target-avatar">
                    {c.portrait ? <img src={c.portrait} alt="" /> : c.emoji}
                  </span>
                  {c.name}
                </button>
              ))}
              <button className="wide" onClick={() => setPending(null)}>Back</button>
            </>
          ) : (
            <>
              <h2>Turn: {hero.name}</h2>
              {hero.moves.map((m) => (
                <button
                  key={m.id}
                  disabled={state.party[hero.id].stamina < m.staminaCost}
                  onClick={() => play(m)}
                >
                  <strong>{m.name}</strong>
                  <small>{m.description} · {m.staminaCost} stamina</small>
                </button>
              ))}
            </>
          )}
          <button className="wide" type="button" onClick={onReturnToLobby}>
            Back to Lobby
          </button>
        </div>
      </main>

      {over && (
        <div ref={overlay}>
          <EndOverlay data={gameData} state={state} onPlayAgain={playAgain} />
        </div>
      )}
    </>
  )
}
