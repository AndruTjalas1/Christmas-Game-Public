// Room codes, PeerJS ids and message checks shared by the TV and the phones.
import { gameData } from '../data/gameData'
import type { CharacterId } from '../types/game'
import type { PeerMessage } from '../types/net'

/** No I, L or O: easy to read off a TV and type on a phone */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'
const CODE_LENGTH = 4
const SAVED_CODE_KEY = 'xmas-rpg-room'
const CLIENT_ID_KEY = 'xmas-rpg-client'

export const characterIds: CharacterId[] = gameData.characters.map((c) => c.id)

export function isCharacterId(value: unknown): value is CharacterId {
  return typeof value === 'string' && (characterIds as string[]).includes(value)
}

export function makeRoomCode(): string {
  let code = ''
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[Math.floor(Math.random() * ALPHABET.length)]
  return code
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH)
}

/** The id the TV registers with the PeerJS broker */
export const peerIdFor = (code: string) => `xmas-rpg-${code}`

/** Where the QR code points. BASE_URL keeps this right on GitHub Pages */
export function controllerUrl(code: string): string {
  // For local testing: open the TV page as ...?origin=http://192.168.1.50:5173
  const override = new URLSearchParams(window.location.search).get('origin')
  const origin = override ? override.replace(/\/+$/, '') : window.location.origin
  return `${origin}${import.meta.env.BASE_URL}?role=controller&room=${code}`
}

/** A phone can never reach "localhost", so the QR code would be useless */
export function qrPointsAtLocalhost(code: string): boolean {
  return /\/\/(localhost|127\.0\.0\.1|\[::1\])/.test(controllerUrl(code))
}

/** A refreshed TV keeps its room, so phones can find it again */
export function loadRoomCode(): string {
  try {
    const saved = normalizeRoomCode(sessionStorage.getItem(SAVED_CODE_KEY) ?? '')
    if (saved.length === CODE_LENGTH) return saved
  } catch {
    // storage can be blocked on some TV browsers
  }
  return makeRoomCode()
}

export function saveRoomCode(code: string) {
  try {
    sessionStorage.setItem(SAVED_CODE_KEY, code)
  } catch {
    // ignore
  }
}

/** Stays the same when a phone refreshes, so the TV can tell "same phone" from "another phone" */
export function loadClientId(): string {
  try {
    const saved = sessionStorage.getItem(CLIENT_ID_KEY)
    if (saved) return saved
    const fresh = Math.random().toString(36).slice(2, 12)
    sessionStorage.setItem(CLIENT_ID_KEY, fresh)
    return fresh
  } catch {
    return Math.random().toString(36).slice(2, 12)
  }
}

/** Anything can arrive over the network, so check before trusting it */
export function parseMessage(raw: unknown): PeerMessage | null {
  if (typeof raw !== 'object' || raw === null || !('type' in raw)) return null
  const msg = raw as Record<string, unknown>

  switch (msg.type) {
    case 'CLAIM_CHARACTER':
      return isCharacterId(msg.characterId)
        ? {
            type: 'CLAIM_CHARACTER',
            characterId: msg.characterId,
            resume: msg.resume === true,
            clientId: typeof msg.clientId === 'string' ? msg.clientId.slice(0, 40) : undefined,
          }
        : null
    case 'RELEASE_CHARACTER':
      return { type: 'RELEASE_CHARACTER' }
    case 'PING':
      return { type: 'PING' }
    case 'PONG':
      return { type: 'PONG' }
    case 'SELECT_MOVE':
      if (!isCharacterId(msg.characterId) || typeof msg.moveId !== 'string') return null
      if (msg.targetId !== undefined && !isCharacterId(msg.targetId)) return null
      return {
        type: 'SELECT_MOVE',
        characterId: msg.characterId,
        moveId: msg.moveId,
        targetId: msg.targetId as CharacterId | undefined,
      }
    case 'CLAIM_RESULT':
      return isCharacterId(msg.characterId) && typeof msg.accepted === 'boolean'
        ? { type: 'CLAIM_RESULT', characterId: msg.characterId, accepted: msg.accepted }
        : null
    case 'STATE_UPDATE':
      return typeof msg.phase === 'string' && typeof msg.party === 'object' && Array.isArray(msg.claimed)
        ? (msg as unknown as PeerMessage)
        : null
    default:
      return null
  }
}
