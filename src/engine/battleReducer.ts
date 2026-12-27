// Pure battle rules: no React, timers, randomness or I/O in here.
import type {
  BattleAction,
  BattleEvent,
  BattleState,
  CharacterId,
  Combatant,
  GameData,
  Move,
} from '../types/game'

const MAX_LOG = 20

export function createInitialState(data: GameData): BattleState {
  const party = {} as Record<CharacterId, Combatant>
  for (const c of data.characters) party[c.id] = { hp: c.maxHp, stamina: c.maxStamina }

  return {
    phase: 'lobby',
    party,
    bossHp: data.boss.maxHp,
    activeIndex: 0,
    round: 1,
    log: [],
    lastEvents: [],
  }
}

const addLog = (log: string[], ...lines: string[]) => [...log, ...lines].slice(-MAX_LOG)

/** Index of the next hero still standing at or after `from`, or -1 */
function nextAlive(data: GameData, party: BattleState['party'], from: number): number {
  for (let i = from; i < data.characters.length; i++) {
    if (party[data.characters[i].id].hp > 0) return i
  }
  return -1
}

/** The living or fallen hero with the lowest share of HP */
function weakestHero(data: GameData, party: BattleState['party']): CharacterId {
  return data.characters.reduce((low, c) =>
    party[c.id].hp / c.maxHp < party[low.id].hp / low.maxHp ? c : low,
  ).id
}

function playerMove(
  data: GameData,
  state: BattleState,
  characterId: CharacterId,
  moveId: string,
  targetId?: CharacterId,
): BattleState {
  const actor = data.characters[state.activeIndex]
  // Ignore stale or cheating input, e.g. a double tap from a phone
  if (state.phase !== 'playerTurn' || actor.id !== characterId) return state
  const move: Move | undefined = actor.moves.find((m) => m.id === moveId)
  if (!move || state.party[actor.id].stamina < move.staminaCost) return state

  const party = {
    ...state.party,
    [actor.id]: {
      ...state.party[actor.id],
      stamina: state.party[actor.id].stamina - move.staminaCost,
    },
  }
  if (move.kind === 'restoreStamina' && move.target === 'boss') return state

  let bossHp = state.bossHp
  const events: BattleEvent[] = []
  const lines = [`${actor.name} uses ${move.name}!`]

  if (move.target === 'boss') {
    const amount = Math.min(move.power, bossHp)
    bossHp -= amount
    events.push({ type: 'damage', target: 'boss', amount })
    if (bossHp > 0) lines.push(data.boss.hurtLines[(state.round + state.activeIndex) % data.boss.hurtLines.length])
  } else {
    const targets =
      move.target === 'party'
        ? data.characters.map((c) => c.id)
        : move.target === 'self'
          ? [actor.id]
          : [targetId ?? weakestHero(data, party)]
    for (const id of targets) {
      if (move.kind === 'restoreStamina') {
        const max = data.characters.find((c) => c.id === id)!.maxStamina
        const amount = Math.min(move.power, max - party[id].stamina)
        party[id] = { ...party[id], stamina: party[id].stamina + amount }
        events.push({ type: 'stamina', target: id, amount })
      } else {
        const max = data.characters.find((c) => c.id === id)!.maxHp
        const amount = Math.min(move.power, max - party[id].hp)
        party[id] = { ...party[id], hp: party[id].hp + amount }
        events.push({ type: 'heal', target: id, amount })
      }
    }
  }

  const base = { ...state, party, bossHp, lastEvents: events }

  if (bossHp === 0) {
    return { ...base, phase: 'victory', log: addLog(state.log, ...lines, data.boss.defeatLine) }
  }

  const next = nextAlive(data, party, state.activeIndex + 1)
  return {
    ...base,
    phase: next === -1 ? 'bossTurn' : 'playerTurn',
    activeIndex: next === -1 ? state.activeIndex : next,
    log: addLog(state.log, ...lines),
  }
}

const pick = <T>(items: T[], roll: number): T =>
  items[Math.min(items.length - 1, Math.floor(roll * items.length))]

function bossTurn(
  data: GameData,
  state: BattleState,
  attackRoll: number,
  targetRoll: number,
): BattleState {
  if (state.phase !== 'bossTurn') return state

  const attack = pick(data.boss.attacks, attackRoll)
  const alive = data.characters.filter((c) => state.party[c.id].hp > 0)
  const targets = attack.target === 'all' ? alive : [pick(alive, targetRoll)]

  const party = { ...state.party }
  const events: BattleEvent[] = []
  const lines = [attack.line.replace('{target}', targets[0].name)]

  for (const c of targets) {
    const amount = Math.min(attack.power, party[c.id].hp)
    party[c.id] = { ...party[c.id], hp: party[c.id].hp - amount }
    events.push({ type: 'damage', target: c.id, amount })
    if (party[c.id].hp === 0) lines.push(`${c.name} is down!`)
  }

  const first = nextAlive(data, party, 0)
  if (first === -1) {
    return {
      ...state,
      party,
      phase: 'defeat',
      lastEvents: events,
      log: addLog(state.log, ...lines, data.boss.victoryLine),
    }
  }

  // New round: everyone still standing gets a little stamina back
  for (const c of data.characters) {
    if (party[c.id].hp > 0) {
      party[c.id] = {
        ...party[c.id],
        stamina: Math.min(c.maxStamina, party[c.id].stamina + data.staminaRegenPerRound),
      }
    }
  }

  return {
    ...state,
    party,
    phase: 'playerTurn',
    activeIndex: first,
    round: state.round + 1,
    lastEvents: events,
    log: addLog(state.log, ...lines),
  }
}

/** Build a reducer for a given set of game content (handy for tests) */
export function createBattleReducer(data: GameData) {
  return function battleReducer(state: BattleState, action: BattleAction): BattleState {
    switch (action.type) {
      case 'START':
        return state.phase === 'lobby'
          ? { ...state, phase: 'playerTurn', log: [data.boss.introLine] }
          : state
      case 'PLAYER_MOVE':
        return playerMove(data, state, action.characterId, action.moveId, action.targetId)
      case 'BOSS_TURN':
        return bossTurn(data, state, action.attackRoll, action.targetRoll)
      case 'RESET':
        return createInitialState(data)
    }
  }
}
