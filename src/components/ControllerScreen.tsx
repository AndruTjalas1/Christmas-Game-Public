import { useEffect, useState } from 'react'
import { gameData } from '../data/gameData'
import { normalizeRoomCode } from '../net/room'
import { useControllerRoom } from '../net/useRoomSync'
import type { Character, Move } from '../types/game'
import './controller.css'

interface ControllerScreenProps {
  roomCode: string
}

export function ControllerScreen({ roomCode }: ControllerScreenProps) {
  const code = normalizeRoomCode(roomCode)
  return code.length === 4 ? <Controller code={code} /> : <JoinForm />
}

/** Fallback when the QR code did not carry a room code */
function JoinForm() {
  const [text, setText] = useState('')
  const code = normalizeRoomCode(text)

  function join() {
    if (code.length === 4) window.location.assign(`?role=controller&room=${code}`)
  }

  return (
    <main className="pad">
      <h1>Join the Battle</h1>
      <p>Type the room code shown on the TV.</p>
      <input
        className="code-input"
        value={text}
        maxLength={4}
        autoCapitalize="characters"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        placeholder="ABCD"
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && join()}
      />
      <button className="pad-btn" disabled={code.length !== 4} onClick={join}>
        Join
      </button>
    </main>
  )
}

function Meter({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className="meter">
      <span>{label}</span>
      <div className={`meter-bar meter-${label.toLowerCase()}`}>
        <div style={{ width: `${(value / max) * 100}%` }} />
      </div>
      <span>{value}/{max}</span>
    </div>
  )
}

const STATUS_LABEL = {
  connecting: 'Connecting…',
  connected: 'Connected',
  weak: 'Weak connection…',
  lost: 'Reconnecting…',
} as const

function Controller({ code }: { code: string }) {
  const { status, room, myId, claimRejected, claim, release, sendMove } = useControllerRoom(code)
  /** An ally heal that is waiting for a target */
  const [pending, setPending] = useState<Move | null>(null)
  /** A move is on its way, so a second tap does nothing */
  const [sent, setSent] = useState(false)

  const me: Character | undefined = gameData.characters.find((c) => c.id === myId)
  const myTurn = !!me && room?.phase === 'playerTurn' && room.activeCharacterId === me.id
  const active = gameData.characters.find((c) => c.id === room?.activeCharacterId)

  // Any new turn unlocks the buttons
  useEffect(() => {
    setSent(false)
    setPending(null)
  }, [room?.phase, room?.activeCharacterId])

  // A small buzz so nobody misses their turn
  useEffect(() => {
    if (myTurn) navigator.vibrate?.(200)
  }, [myTurn])

  function choose(move: Move, targetId?: Character['id']) {
    if (move.target === 'ally' && !targetId) return setPending(move)
    setPending(null)
    setSent(true)
    sendMove(move.id, targetId)
    // If the TV ignored it, let the player try again
    window.setTimeout(() => setSent(false), 3000)
  }

  function body() {
    if (!room) {
      return <p className="pad-note">{status === 'lost' ? 'Can’t find the TV. Retrying…' : 'Joining the room…'}</p>
    }

    if (!me) {
      return (
        <>
          <h1>Choose Your Hero</h1>
          {claimRejected && <p className="pad-warn">Someone just took that hero. Pick another!</p>}
          <div className="pad-grid">
            {gameData.characters.map((c) => {
              const taken = room.claimed.includes(c.id)
              return (
                <button
                  key={c.id}
                  className="pad-btn hero-btn"
                  disabled={taken || (status !== 'connected' && status !== 'weak')}
                  onClick={() => claim(c.id)}
                >
                  <span className="pad-emoji">
                    {c.portrait ? <img src={c.portrait} alt="" /> : c.emoji}
                  </span>
                  <strong>{c.name}</strong>
                  <small>{taken ? 'Taken' : 'Tap to join'}</small>
                </button>
              )
            })}
          </div>
        </>
      )
    }

    const mine = room.party[me.id]
    return (
      <>
        <section className="pad-hero">
          <span className="pad-emoji">
            {me.portrait ? <img src={me.portrait} alt="" /> : me.emoji}
          </span>
          <strong>{me.name}</strong>
          <Meter label="HP" value={mine.hp} max={me.maxHp} />
          <Meter label="Stamina" value={mine.stamina} max={me.maxStamina} />
        </section>

        {room.phase === 'lobby' ? (
          <p className="pad-note">Waiting for the battle to start…</p>
        ) : room.phase === 'victory' ? (
          <p className="pad-note pad-big">🎄 VICTORY! Merry Christmas! 🎄</p>
        ) : room.phase === 'defeat' ? (
          <p className="pad-note pad-big">The party has fallen…</p>
        ) : room.phase === 'bossTurn' ? (
          <p className="pad-note">{gameData.boss.name} is plotting…</p>
        ) : !myTurn ? (
          <p className="pad-note">
            {mine.hp === 0 ? 'You are down! Hope someone heals you…' : `Waiting for ${active?.name ?? 'your turn'}…`}
          </p>
        ) : pending ? (
          <>
            <h2>
              {pending.name}:{' '}
              {pending.kind === 'restoreStamina' ? 'restore stamina for who?' : 'heal who?'}
            </h2>
            <div className="pad-grid">
              {gameData.characters.map((c) => (
                <button key={c.id} className="pad-btn" disabled={sent} onClick={() => choose(pending, c.id)}>
                  <span className="pad-emoji">
                    {c.portrait ? <img src={c.portrait} alt="" /> : c.emoji}
                  </span>
                  <span>{c.name}</span>
                  <small>
                    {pending.kind === 'restoreStamina'
                      ? `${room.party[c.id].stamina}/${c.maxStamina} stamina`
                      : `${room.party[c.id].hp}/${c.maxHp} HP`}
                  </small>
                </button>
              ))}
            </div>
            <button className="pad-link" onClick={() => setPending(null)}>Back</button>
          </>
        ) : (
          <>
            <h2 className="your-turn">YOUR TURN!</h2>
            <div className="pad-moves">
              {me.moves.map((m) => (
                <button
                  key={m.id}
                  className="pad-btn move-btn"
                  disabled={sent || mine.stamina < m.staminaCost}
                  onClick={() => choose(m)}
                >
                  <strong>{m.name}</strong>
                  <small>{m.description}</small>
                  <small>{m.staminaCost} stamina</small>
                </button>
              ))}
            </div>
          </>
        )}

        <button className="pad-link" onClick={release}>Switch hero</button>
      </>
    )
  }

  return (
    <main className="pad">
      <header className="pad-head">
        <span>Room {code}</span>
        <span className={`pad-status pad-${status}`}>{STATUS_LABEL[status]}</span>
      </header>
      {body()}
    </main>
  )
}
