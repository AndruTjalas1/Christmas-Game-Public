// All game content lives here. Customize the roster, moves, boss, and balance freely.
import type { GameData } from '../types/game'
import bossImage from '../assets/boss.png'

export const gameData: GameData = {
  staminaRegenPerRound: 5,

  // Big message on the victory screen
  finale: {
    title: 'VICTORY!',
    message: 'The heroes saved the day!',
  },

  // Turn order follows this list
  characters: [
    {
      id: 'hero-1',
      name: 'Hero 1',
      emoji: '🛡️',
      maxHp: 120,
      maxStamina: 60,
      moves: [
        { id: 'hero-1-attack', name: 'Quick Strike', description: 'A swift attack against the boss.', kind: 'attack', target: 'boss', power: 18, staminaCost: 0 },
        { id: 'hero-1-special', name: 'Power Strike', description: 'A stronger attack against the boss.', kind: 'special', target: 'boss', power: 32, staminaCost: 12 },
        { id: 'hero-1-heal', name: 'First Aid', description: 'Restore health to one ally.', kind: 'heal', target: 'ally', power: 25, staminaCost: 18 },
        { id: 'hero-1-ultimate', name: 'Finishing Blow', description: 'Unleash a powerful attack.', kind: 'ultimate', target: 'boss', power: 60, staminaCost: 30 },
      ],
    },
    {
      id: 'hero-2',
      name: 'Hero 2',
      emoji: '⚔️',
      maxHp: 100,
      maxStamina: 60,
      moves: [
        { id: 'hero-2-attack', name: 'Quick Strike', description: 'A swift attack against the boss.', kind: 'attack', target: 'boss', power: 20, staminaCost: 0 },
        { id: 'hero-2-special', name: 'Power Strike', description: 'A stronger attack against the boss.', kind: 'special', target: 'boss', power: 35, staminaCost: 14 },
        { id: 'hero-2-heal', name: 'Second Wind', description: 'Restore your own health.', kind: 'heal', target: 'self', power: 45, staminaCost: 12 },
        { id: 'hero-2-ultimate', name: 'Finishing Blow', description: 'Unleash a powerful attack.', kind: 'ultimate', target: 'boss', power: 65, staminaCost: 32 },
      ],
    },
    {
      id: 'hero-3',
      name: 'Hero 3',
      emoji: '🏹',
      maxHp: 110,
      maxStamina: 50,
      moves: [
        { id: 'hero-3-attack', name: 'Quick Strike', description: 'A swift attack against the boss.', kind: 'attack', target: 'boss', power: 22, staminaCost: 0 },
        { id: 'hero-3-special', name: 'Power Strike', description: 'A stronger attack against the boss.', kind: 'special', target: 'boss', power: 36, staminaCost: 14 },
        { id: 'hero-3-heal', name: 'Second Wind', description: 'Restore your own health.', kind: 'heal', target: 'self', power: 40, staminaCost: 12 },
        { id: 'hero-3-ultimate', name: 'Finishing Blow', description: 'Unleash a powerful attack.', kind: 'ultimate', target: 'boss', power: 70, staminaCost: 34 },
      ],
    },
    {
      id: 'hero-4',
      name: 'Hero 4',
      emoji: '✨',
      maxHp: 100,
      maxStamina: 70,
      moves: [
        { id: 'hero-4-attack', name: 'Quick Strike', description: 'A swift attack against the boss.', kind: 'attack', target: 'boss', power: 19, staminaCost: 0 },
        { id: 'hero-4-special', name: 'Restore Energy', description: 'Restore stamina to the whole party.', kind: 'restoreStamina', target: 'party', power: 15, staminaCost: 20 },
        { id: 'hero-4-heal', name: 'Group Recovery', description: 'Restore health to the whole party.', kind: 'heal', target: 'party', power: 20, staminaCost: 25 },
        { id: 'hero-4-ultimate', name: 'Finishing Blow', description: 'Unleash a powerful attack.', kind: 'ultimate', target: 'boss', power: 75, staminaCost: 40 },
      ],
    },
  ],

  boss: {
    name: 'The Shelf Scout',
    sprite: bossImage,
    emoji: '🧝',
    maxHp: 800,
    introLine: 'The Shelf Scout leaps from the mantel, notebook open and mischief planned!',
    hurtLines: [
      '"You weren\'t supposed to see my map!"',
      '"That was a strategic tumble!"',
      '"I still have a backup prank!"',
    ],
    defeatLine: 'The Shelf Scout calls a truce. Christmas is saved!',
    victoryLine: 'The Shelf Scout reports that the party has been out-pranked!',
    // Shown in the "Loot Dropped" list when the boss falls
    loot: [
      '🧭 A tiny map of the workshop (mostly upside-down)',
      '🎀 A coil of perfectly untangled ribbon',
      '🍪 One cookie returned (with a bite missing)',
      '📝 A list of the party\'s best moments',
      '🏅 Title: Official Prank Detective',
    ],
    attacks: [
      { id: 'book-pile', name: 'Top-Shelf Tumble', target: 'one', power: 32, line: 'A pile of books topples onto {target}!' },
      { id: 'tinsel-snare', name: 'Tinsel Snare', target: 'one', power: 26, line: '{target} gets tangled in a suspiciously tidy loop of tinsel!' },
      { id: 'midnight-inspection', name: 'Midnight Inspection', target: 'all', power: 14, line: 'The scout checks every room at once. Everyone is caught!' },
      { id: 'scout-report', name: 'Scout Report', target: 'all', power: 18, line: '"I saw who took the last cookie!" Everyone panics.' },
    ],
  },
}
