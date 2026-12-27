import { describe, expect, it } from 'vitest'
import { makeRoomCode, normalizeRoomCode, parseMessage, peerIdFor } from './room'

describe('room codes', () => {
  it('makes 4 easy-to-read letters', () => {
    for (let i = 0; i < 50; i++) expect(makeRoomCode()).toMatch(/^[A-HJKMNP-Z]{4}$/)
  })

  it('cleans up what a person types', () => {
    expect(normalizeRoomCode(' ab-cd12 ')).toBe('ABCD')
  })

  it('builds the broker id', () => {
    expect(peerIdFor('ABCD')).toBe('xmas-rpg-ABCD')
  })
})

describe('parseMessage', () => {
  it('accepts a valid claim and move', () => {
    expect(parseMessage({ type: 'CLAIM_CHARACTER', characterId: 'hero-1' })).toEqual({
      type: 'CLAIM_CHARACTER',
      characterId: 'hero-1',
      resume: false,
    })
    expect(parseMessage({ type: 'SELECT_MOVE', characterId: 'hero-4', moveId: 'hero-4-attack' })).toMatchObject({
      type: 'SELECT_MOVE',
      moveId: 'hero-4-attack',
    })
  })

  it('rejects junk', () => {
    expect(parseMessage(null)).toBeNull()
    expect(parseMessage('hello')).toBeNull()
    expect(parseMessage({ type: 'NOPE' })).toBeNull()
    expect(parseMessage({ type: 'CLAIM_CHARACTER', characterId: 'unknown-hero' })).toBeNull()
    expect(parseMessage({ type: 'SELECT_MOVE', characterId: 'hero-1', moveId: 5 })).toBeNull()
    expect(parseMessage({ type: 'SELECT_MOVE', characterId: 'hero-1', moveId: 'x', targetId: 'unknown-hero' })).toBeNull()
  })
})
