import type { BattlePhase, BattleState, CharacterId } from './game'

/** Messages between phone controllers and the TV host */
export type PeerMessage =
  // phone -> TV
  /**
   * `resume` is set when a phone rejoins with its saved hero. It only wins over an old
   * connection that carried the same `clientId`, never over a different phone.
   */
  | { type: 'CLAIM_CHARACTER'; characterId: CharacterId; resume?: boolean; clientId?: string }
  | { type: 'RELEASE_CHARACTER' }
  /** Sent every few seconds so the TV can tell a phone has gone */
  | { type: 'PING' }
  | { type: 'SELECT_MOVE'; characterId: CharacterId; moveId: string; targetId?: CharacterId }
  // TV -> phone
  | { type: 'CLAIM_RESULT'; characterId: CharacterId; accepted: boolean }
  /** Answer to PING, so a phone can tell the TV has gone */
  | { type: 'PONG' }
  | ({ type: 'STATE_UPDATE' } & RoomState)

/** What a phone needs to know to draw itself */
export interface RoomState {
  phase: BattlePhase
  activeCharacterId: CharacterId | null
  party: BattleState['party']
  claimed: CharacterId[]
  /** The hero the TV has recorded for THIS phone: the TV is the source of truth */
  yourCharacter: CharacterId | null
}
