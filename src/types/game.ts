export type CharacterId = 'hero-1' | 'hero-2' | 'hero-3' | 'hero-4'

export type MoveKind = 'attack' | 'special' | 'heal' | 'restoreStamina' | 'ultimate'

/** boss = damage, self = acting hero, ally = one hero, party = everyone */
export type MoveTarget = 'boss' | 'self' | 'ally' | 'party'

export interface Move {
  id: string
  name: string
  description: string
  kind: MoveKind
  target: MoveTarget
  /** Damage dealt, HP healed, or stamina restored */
  power: number
  staminaCost: number
}

export interface Character {
  id: CharacterId
  name: string
  /** Shown when there is no portrait */
  emoji: string
  portrait?: string
  maxHp: number
  maxStamina: number
  moves: Move[]
}

export interface BossAttack {
  id: string
  name: string
  target: 'one' | 'all'
  power: number
  /** "{target}" is replaced with the hero's name */
  line: string
}

export interface Boss {
  name: string
  emoji: string
  sprite?: string
  maxHp: number
  attacks: BossAttack[]
  introLine: string
  hurtLines: string[]
  defeatLine: string
  victoryLine: string
  /** Silly items for the "Loot Dropped" list on the victory screen */
  loot?: string[]
}

/** The big message on the victory screen */
export interface Finale {
  title: string
  message: string
}

export interface GameData {
  characters: Character[]
  boss: Boss
  staminaRegenPerRound: number
  finale?: Finale
}

export type BattlePhase = 'lobby' | 'playerTurn' | 'bossTurn' | 'victory' | 'defeat'

export interface Combatant {
  hp: number
  stamina: number
}

/** What just happened, for floating numbers and sound effects */
export interface BattleEvent {
  type: 'damage' | 'heal' | 'stamina'
  target: CharacterId | 'boss'
  amount: number
}

export interface BattleState {
  phase: BattlePhase
  party: Record<CharacterId, Combatant>
  bossHp: number
  /** Index into GameData.characters */
  activeIndex: number
  round: number
  log: string[]
  lastEvents: BattleEvent[]
}

export type BattleAction =
  | { type: 'START' }
  | { type: 'PLAYER_MOVE'; characterId: CharacterId; moveId: string; targetId?: CharacterId }
  /** Rolls are numbers in [0, 1), passed in so the reducer stays pure */
  | { type: 'BOSS_TURN'; attackRoll: number; targetRoll: number }
  | { type: 'RESET' }
