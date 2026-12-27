import { describe, expect, it } from 'vitest'
import { gameData } from '../data/gameData'
import type { BattleAction, BattleState, GameData } from '../types/game'
import { createBattleReducer, createInitialState } from './battleReducer'

const reducer = createBattleReducer(gameData)
const start = () => reducer(createInitialState(gameData), { type: 'START' })
const run = (state: BattleState, ...actions: BattleAction[]) => actions.reduce(reducer, state)

/** Use the strongest affordable move against the boss */
function bestAttack(state: BattleState): BattleAction {
  const actor = gameData.characters[state.activeIndex]
  const move = actor.moves
    .filter((m) => m.target === 'boss' && m.staminaCost <= state.party[actor.id].stamina)
    .sort((a, b) => b.power - a.power)[0]
  return { type: 'PLAYER_MOVE', characterId: actor.id, moveId: move.id }
}

describe('battleReducer', () => {
  it('starts on the first hero', () => {
    const state = start()
    expect(state.phase).toBe('playerTurn')
    expect(state.activeIndex).toBe(0)
  })

  it('damages the boss and passes the turn', () => {
    const state = run(start(), { type: 'PLAYER_MOVE', characterId: 'hero-1', moveId: 'hero-1-attack' })
    expect(state.bossHp).toBe(gameData.boss.maxHp - 18)
    expect(state.activeIndex).toBe(1)
  })

  it('ignores out-of-turn and unaffordable moves', () => {
    const state = start()
    expect(reducer(state, { type: 'PLAYER_MOVE', characterId: 'hero-4', moveId: 'hero-4-attack' })).toBe(state)
    const broke = { ...state, party: { ...state.party, 'hero-1': { hp: 120, stamina: 0 } } }
    expect(reducer(broke, { type: 'PLAYER_MOVE', characterId: 'hero-1', moveId: 'hero-1-ultimate' })).toBe(broke)
  })

  it('heals without going over max HP, and can revive', () => {
    const state = start()
    const hurt = { ...state, party: { ...state.party, 'hero-3': { hp: 0, stamina: 50 } } }
    const healed = reducer(hurt, { type: 'PLAYER_MOVE', characterId: 'hero-1', moveId: 'hero-1-heal' })
    expect(healed.party['hero-3'].hp).toBe(25)
    expect(healed.party['hero-1'].hp).toBe(120)
  })

  it('heals the acting hero with a self-targeted move', () => {
    const data: GameData = {
      ...gameData,
      characters: gameData.characters.map((character) =>
        character.id === 'hero-1'
          ? {
              ...character,
              moves: [
                ...character.moves,
                {
                  id: 'test-self-heal',
                  name: 'Catch My Breath',
                  description: 'A quick reset.',
                  kind: 'heal',
                  target: 'self',
                  power: 25,
                  staminaCost: 0,
                },
              ],
            }
          : character,
      ),
    }
    const customReducer = createBattleReducer(data)
    const state = customReducer(createInitialState(data), { type: 'START' })
    const hurt = { ...state, party: { ...state.party, 'hero-1': { hp: 100, stamina: 60 } } }

    const healed = customReducer(hurt, {
      type: 'PLAYER_MOVE',
      characterId: 'hero-1',
      moveId: 'test-self-heal',
    })

    expect(healed.party['hero-1'].hp).toBe(120)
    expect(healed.party['hero-2'].hp).toBe(100)
  })

  it('restores stamina for the selected target without exceeding its maximum', () => {
    const data: GameData = {
      ...gameData,
      characters: gameData.characters.map((character) =>
        character.id === 'hero-1'
          ? {
              ...character,
              moves: [
                ...character.moves,
                {
                  id: 'test-stamina-restoration',
                  name: 'Second Wind',
                  description: 'Take a breather.',
                  kind: 'restoreStamina',
                  target: 'ally',
                  power: 20,
                  staminaCost: 0,
                },
              ],
            }
          : character,
      ),
    }
    const customReducer = createBattleReducer(data)
    const state = customReducer(createInitialState(data), { type: 'START' })
    const tired = { ...state, party: { ...state.party, 'hero-3': { hp: 110, stamina: 45 } } }

    const restored = customReducer(tired, {
      type: 'PLAYER_MOVE',
      characterId: 'hero-1',
      moveId: 'test-stamina-restoration',
      targetId: 'hero-3',
    })

    expect(restored.party['hero-3'].stamina).toBe(50)
    expect(restored.party['hero-1'].stamina).toBe(60)
  })

  it('goes to the boss turn after everyone acts, then starts round 2', () => {
    let state = start()
    for (let i = 0; i < 4; i++) state = reducer(state, bestAttack(state))
    expect(state.phase).toBe('bossTurn')

    state = reducer(state, { type: 'BOSS_TURN', attackRoll: 0.99, targetRoll: 0 })
    expect(state.phase).toBe('playerTurn')
    expect(state.round).toBe(2)
    expect(state.party['hero-1'].hp).toBe(120 - 18)
  })

  it('skips fallen heroes and can end in defeat', () => {
    const state = start()
    const nearlyWiped: BattleState = {
      ...state,
      phase: 'bossTurn',
      party: {
        'hero-1': { hp: 0, stamina: 0 },
        'hero-2': { hp: 1, stamina: 0 },
        'hero-3': { hp: 0, stamina: 0 },
        'hero-4': { hp: 0, stamina: 0 },
      },
    }
    const end = reducer(nearlyWiped, { type: 'BOSS_TURN', attackRoll: 0, targetRoll: 0 })
    expect(end.phase).toBe('defeat')
  })

  it('plays a full battle to victory', () => {
    let state = start()
    for (let step = 0; step < 200 && state.phase !== 'victory' && state.phase !== 'defeat'; step++) {
      state = reducer(
        state,
        state.phase === 'bossTurn'
          ? { type: 'BOSS_TURN', attackRoll: (step % 4) / 4, targetRoll: (step % 3) / 3 }
          : bestAttack(state),
      )
    }
    console.log(`Full battle: ${state.phase} in round ${state.round}`)
    console.log(state.log.join('\n'))
    expect(state.phase).toBe('victory')
    expect(state.bossHp).toBe(0)
  })
})
