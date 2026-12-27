// Serverless phone <-> TV messaging over PeerJS (WebRTC).
// PeerJS's free cloud broker only helps the two sides find each other; game data flows peer to peer.
import Peer, { type DataConnection } from 'peerjs'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { gameData } from '../data/gameData'
import { createInitialState } from '../engine/battleReducer'
import type { BattleState, CharacterId } from '../types/game'
import type { PeerMessage, RoomState } from '../types/net'
import {
  characterIds,
  controllerUrl,
  isCharacterId,
  loadClientId,
  loadRoomCode,
  makeRoomCode,
  parseMessage,
  peerIdFor,
  saveRoomCode,
} from './room'

const RETRY_MS = 1500
const BROKER_RETRY_MS = 5000
/** A refreshed TV may find its old id still registered for a few seconds */
const ID_RETRIES = 4
const CONNECT_TIMEOUT_MS = 15000

// Heartbeat timing: a phone pings every PING_MS and the TV answers.
// Nothing visible happens for WEAK_MS; the connection is only given up after SILENT_MS.
const PING_MS = 3000
const WEAK_MS = 5000
const SILENT_MS = 10000
const WATCHDOG_MS = 2000
/** How long a waking phone waits for the TV to answer before it reconnects */
const PROBE_MS = 5000

/** Set to true in the console (localStorage.netDebug = '1') to see why connections drop */
function debug(...args: unknown[]) {
  try {
    if (localStorage.getItem('netDebug')) console.info('[net]', ...args)
  } catch {
    // ignore
  }
}

function safeSend(conn: DataConnection, msg: PeerMessage) {
  if (!conn.open) return
  try {
    conn.send(msg)
  } catch {
    // The connection is closing; its close handler cleans up.
  }
}

// ---------------------------------------------------------------------------
// TV side
// ---------------------------------------------------------------------------

export type HostStatus = 'starting' | 'ready' | 'error'
export type MoveHandler = (characterId: CharacterId, moveId: string, targetId?: CharacterId) => void

/** Opens a room, lets phones claim heroes, and passes their moves to the battle */
export function useHostRoom() {
  const [roomCode, setRoomCode] = useState(loadRoomCode)
  const [attempt, setAttempt] = useState(0)
  const [status, setStatus] = useState<HostStatus>('starting')
  const [claimed, setClaimed] = useState<CharacterId[]>([])
  const [phones, setPhones] = useState(0)

  const conns = useRef(new Set<DataConnection>())
  /** Which phone controls which hero */
  const claims = useRef(new Map<CharacterId, DataConnection>())
  /** Which phone (by its own id) each connection belongs to */
  const clientIds = useRef(new Map<DataConnection, string>())
  /** When each phone was last heard from */
  const lastSeen = useRef(new Map<DataConnection, number>())
  /** Phones that have sent at least one ping, so we know they keep a heartbeat */
  const beating = useRef(new Set<DataConnection>())
  const latest = useRef<BattleState>(createInitialState(gameData))
  const handlers = useRef(new Set<MoveHandler>())
  const idRetries = useRef(0)

  const pushState = useCallback(() => {
    const s = latest.current
    const base = {
      type: 'STATE_UPDATE' as const,
      phase: s.phase,
      activeCharacterId: s.phase === 'playerTurn' ? gameData.characters[s.activeIndex].id : null,
      party: s.party,
      claimed: characterIds.filter((id) => claims.current.has(id)),
    }
    for (const c of conns.current) {
      // Each phone is told which hero the TV has recorded for it
      const yourCharacter = characterIds.find((id) => claims.current.get(id) === c) ?? null
      safeSend(c, { ...base, yourCharacter })
    }
  }, [])

  const syncClaims = useCallback(() => {
    setClaimed(characterIds.filter((id) => claims.current.has(id)))
    setPhones(conns.current.size)
    pushState()
  }, [pushState])

  useEffect(() => {
    saveRoomCode(roomCode)
    setStatus('starting')
    let teardown: (() => void) | undefined
    // React's dev mode mounts effects twice; waiting a moment keeps it from grabbing the same id twice
    const startTimer = window.setTimeout(() => {
      teardown = open()
    }, 150)
    return () => {
      window.clearTimeout(startTimer)
      teardown?.()
    }

    function open() {
      const peer = new Peer(peerIdFor(roomCode))
      let timer: number | undefined
      const retryLater = (ms: number) => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => setAttempt((a) => a + 1), ms)
      }

      function dropClaims(conn: DataConnection) {
        for (const [id, owner] of claims.current) if (owner === conn) claims.current.delete(id)
      }

      function dropConn(conn: DataConnection, reason: string) {
        if (!conns.current.delete(conn)) return
        debug('phone dropped:', reason)
        clientIds.current.delete(conn)
        lastSeen.current.delete(conn)
        beating.current.delete(conn)
        dropClaims(conn)
        syncClaims()
      }

      // A phone that died or lost Wi-Fi never says goodbye, so drop it once it has been quiet
      // for a good while. Only phones that have shown a heartbeat are judged this way.
      const watchdog = window.setInterval(() => {
        const now = Date.now()
        for (const c of Array.from(conns.current)) {
          if (!beating.current.has(c)) continue
          if (now - (lastSeen.current.get(c) ?? now) <= SILENT_MS) continue
          dropConn(c, 'silent too long')
          try {
            c.close()
          } catch {
            // already gone
          }
        }
      }, WATCHDOG_MS)

      function handleMessage(conn: DataConnection, raw: unknown) {
        const msg = parseMessage(raw)
        if (!msg) return

        if (msg.type === 'PING') {
          beating.current.add(conn)
          safeSend(conn, { type: 'PONG' })
        } else if (msg.type === 'CLAIM_CHARACTER') {
          const owner = claims.current.get(msg.characterId)
          // A rejoining phone may replace its own old connection, but never another phone's claim
          const samePhone =
            msg.resume === true &&
            msg.clientId !== undefined &&
            !!owner &&
            clientIds.current.get(owner) === msg.clientId
          const accepted = !owner || owner === conn || !owner.open || samePhone
          if (accepted) {
            if (msg.clientId) clientIds.current.set(conn, msg.clientId)
            dropClaims(conn)
            claims.current.set(msg.characterId, conn)
          }
          safeSend(conn, { type: 'CLAIM_RESULT', characterId: msg.characterId, accepted })
          syncClaims()
        } else if (msg.type === 'RELEASE_CHARACTER') {
          dropClaims(conn)
          syncClaims()
        } else if (msg.type === 'SELECT_MOVE') {
          // Only the phone that owns a hero may move it
          if (claims.current.get(msg.characterId) !== conn) return
          handlers.current.forEach((h) => h(msg.characterId, msg.moveId, msg.targetId))
        }
      }

      peer.on('open', () => {
        idRetries.current = 0
        setStatus('ready')
      })

      peer.on('connection', (conn) => {
        conns.current.add(conn)
        lastSeen.current.set(conn, Date.now())
        syncClaims()
        if (conn.open) pushState()
        else conn.on('open', pushState)
        conn.on('data', (raw) => {
          lastSeen.current.set(conn, Date.now())
          handleMessage(conn, raw)
        })
        conn.on('close', () => dropConn(conn, 'closed'))
        conn.on('error', () => dropConn(conn, 'error'))
      })

      peer.on('disconnected', () => {
        // Lost the broker: existing phones keep working, but new ones cannot join until we reconnect
        if (peer.destroyed) return
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          try {
            peer.reconnect()
          } catch {
            retryLater(BROKER_RETRY_MS)
          }
        }, RETRY_MS)
      })

      peer.on('error', (err) => {
        const type: string = err.type
        debug('host peer error:', type)
        if (type === 'unavailable-id') {
          if (idRetries.current < ID_RETRIES) {
            idRetries.current += 1
            retryLater(RETRY_MS)
          } else {
            idRetries.current = 0
            setRoomCode(makeRoomCode())
          }
        } else if (['network', 'server-error', 'socket-error', 'socket-closed'].includes(type)) {
          setStatus('error')
          retryLater(BROKER_RETRY_MS)
        }
        // Any other error belongs to one phone's failed connection attempt
      })

      return () => {
        window.clearTimeout(timer)
        window.clearInterval(watchdog)
        peer.destroy()
        conns.current.clear()
        clientIds.current.clear()
        lastSeen.current.clear()
        beating.current.clear()
        claims.current.clear()
        setClaimed([])
        setPhones(0)
      }
    }
  }, [roomCode, attempt, pushState, syncClaims])

  /** Call whenever the battle state changes */
  const broadcast = useCallback(
    (state: BattleState) => {
      latest.current = state
      pushState()
    },
    [pushState],
  )

  /** The TV takes a hero back, e.g. when a phone died */
  const release = useCallback(
    (id: CharacterId) => {
      claims.current.delete(id)
      syncClaims()
    },
    [syncClaims],
  )

  const subscribeMoves = useCallback((handler: MoveHandler) => {
    handlers.current.add(handler)
    return () => {
      handlers.current.delete(handler)
    }
  }, [])

  return useMemo(
    () => ({
      roomCode,
      joinUrl: controllerUrl(roomCode),
      status,
      claimed,
      phones,
      broadcast,
      release,
      subscribeMoves,
    }),
    [roomCode, status, claimed, phones, broadcast, release, subscribeMoves],
  )
}

export type HostRoom = ReturnType<typeof useHostRoom>

// ---------------------------------------------------------------------------
// Phone side
// ---------------------------------------------------------------------------

/** `weak` means the TV has been quiet for a few seconds; nothing is torn down yet */
export type ControllerStatus = 'connecting' | 'connected' | 'weak' | 'lost'

const claimKey = (code: string) => `xmas-rpg-claim-${code}`

function readSavedClaim(code: string): CharacterId | null {
  try {
    const saved = sessionStorage.getItem(claimKey(code))
    return isCharacterId(saved) ? saved : null
  } catch {
    return null
  }
}

/** Joins a room, claims a hero and sends moves. Reconnects by itself. */
export function useControllerRoom(roomCode: string) {
  const [status, setStatus] = useState<ControllerStatus>('connecting')
  const [room, setRoom] = useState<RoomState | null>(null)
  const [myId, setMyId] = useState<CharacterId | null>(null)
  const [claimRejected, setClaimRejected] = useState(false)

  const connRef = useRef<DataConnection | null>(null)
  const myRef = useRef<CharacterId | null>(null)
  /** True while a saved hero is being re-claimed, so a stale update does not wipe it */
  const resuming = useRef(false)

  const setMine = useCallback(
    (id: CharacterId | null) => {
      myRef.current = id
      setMyId(id)
      try {
        if (id) sessionStorage.setItem(claimKey(roomCode), id)
        else sessionStorage.removeItem(claimKey(roomCode))
      } catch {
        // ignore
      }
    },
    [roomCode],
  )

  useEffect(() => {
    if (!roomCode) return
    let cancelled = false
    let timer: number | undefined
    let peer: Peer | null = null
    /** When the TV last said anything (state updates or ping replies) */
    let lastHeard = Date.now()
    /** Only a TV that has answered a ping once is expected to keep answering */
    let pongSeen = false

    function lose(owner: Peer, reason: string) {
      if (cancelled || owner !== peer) return
      debug('lost TV:', reason)
      connRef.current = null
      setStatus('lost')
      window.clearTimeout(timer)
      timer = window.setTimeout(connect, RETRY_MS)
    }

    function onData(raw: unknown) {
      lastHeard = Date.now()
      setStatus((s) => (s === 'weak' ? 'connected' : s))
      const msg = parseMessage(raw)
      if (!msg) return

      if (msg.type === 'PONG') {
        pongSeen = true
      } else if (msg.type === 'CLAIM_RESULT') {
        const wasResuming = resuming.current
        resuming.current = false
        if (msg.accepted) {
          setClaimRejected(false)
          setMine(msg.characterId)
        } else if (wasResuming) {
          // Someone else has that hero now, so go back to the picker
          setMine(null)
        } else {
          setClaimRejected(true)
        }
      } else if (msg.type === 'STATE_UPDATE') {
        setRoom({
          phase: msg.phase,
          activeCharacterId: msg.activeCharacterId,
          party: msg.party,
          claimed: msg.claimed,
          yourCharacter: msg.yourCharacter ?? null,
        })
        // The TV is the source of truth for who plays whom
        if (!resuming.current && myRef.current !== (msg.yourCharacter ?? null)) {
          setMine(msg.yourCharacter ?? null)
        }
      }
    }

    function connect() {
      if (cancelled) return
      window.clearTimeout(timer)
      peer?.destroy()
      setStatus('connecting')

      const mine = new Peer()
      peer = mine
      mine.on('error', (err) => lose(mine, `peer error ${String(err.type)}`))
      mine.on('open', () => {
        const conn = mine.connect(peerIdFor(roomCode), { serialization: 'json', reliable: true })
        conn.on('open', () => {
          connRef.current = conn
          setStatus('connected')
          lastHeard = Date.now()
          pongSeen = false

          // Heartbeat: ping the TV, show "weak" after a few quiet seconds, give up much later
          const ping = window.setInterval(() => {
            if (!conn.open || peer !== mine) return window.clearInterval(ping)
            const quiet = Date.now() - lastHeard
            if (pongSeen && quiet > SILENT_MS) {
              window.clearInterval(ping)
              return lose(mine, 'TV silent too long')
            }
            if (pongSeen && quiet > WEAK_MS) setStatus('weak')
            safeSend(conn, { type: 'PING' })
          }, PING_MS)

          const saved = readSavedClaim(roomCode)
          if (saved) {
            resuming.current = true
            safeSend(conn, {
              type: 'CLAIM_CHARACTER',
              characterId: saved,
              resume: true,
              clientId: loadClientId(),
            })
          }
        })
        conn.on('data', onData)
        conn.on('close', () => lose(mine, 'connection closed'))
        conn.on('error', () => lose(mine, 'connection error'))
        // Some networks leave a connection hanging forever
        window.setTimeout(() => {
          if (!conn.open) lose(mine, 'connect timeout')
        }, CONNECT_TIMEOUT_MS)
      })
    }

    // A phone that slept may hold a connection the TV already dropped. Ask the TV first and
    // only rebuild if it stays silent, so a quick app switch does not cause a reconnect blip.
    function onVisible() {
      if (document.visibilityState !== 'visible') return
      const conn = connRef.current
      if (!conn?.open) return connect()
      const heardBefore = lastHeard
      safeSend(conn, { type: 'PING' })
      window.setTimeout(() => {
        if (!cancelled && connRef.current === conn && lastHeard === heardBefore) connect()
      }, PROBE_MS)
    }

    myRef.current = readSavedClaim(roomCode)
    setMyId(myRef.current)
    document.addEventListener('visibilitychange', onVisible)
    connect()

    return () => {
      cancelled = true
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisible)
      peer?.destroy()
      connRef.current = null
    }
  }, [roomCode, setMine])

  const send = useCallback((msg: PeerMessage) => {
    if (connRef.current) safeSend(connRef.current, msg)
  }, [])

  const claim = useCallback(
    (characterId: CharacterId) => {
      setClaimRejected(false)
      send({ type: 'CLAIM_CHARACTER', characterId, clientId: loadClientId() })
    },
    [send],
  )

  const release = useCallback(() => {
    send({ type: 'RELEASE_CHARACTER' })
    setMine(null)
  }, [send, setMine])

  const sendMove = useCallback(
    (moveId: string, targetId?: CharacterId) => {
      if (myRef.current) send({ type: 'SELECT_MOVE', characterId: myRef.current, moveId, targetId })
    },
    [send],
  )

  return { status, room, myId, claimRejected, claim, release, sendMove }
}
