# Project Specification: Holiday RPG Boss Battle

> **Document status:** This is the original design brief, not a guarantee that every listed requirement is implemented. For the current code structure and behavior, see [ARCHITECTURE.md](ARCHITECTURE.md) and the project [README](../README.md). Update this brief if it becomes an actively maintained requirements document.

## Overview
Build a comedic, 16-bit style turn-based holiday RPG boss battle web application for four players. The main battle screen runs on a large display, while players use their phones as lightweight web controllers (with a fallback host/remote mode in case a phone or display browser has connection issues).

## Technical Constraints & Stack
- **Hosting:** Static site deployed on GitHub Pages (zero custom backend server). Configure `vite.config.ts` cleanly for GitHub Pages base paths.
- **Stack:** Vite + React + TypeScript + Tailwind CSS (or clean CSS Modules; retro 16-bit aesthetic with crisp typography, high contrast, and clear visual feedback).
- **Architecture:** Strict single-responsibility design. Decouple:
  1. Static game configuration & content (`gameData.ts`: characters, moves, boss stats, dialogue, audio/image paths).
  2. Pure turn-based battle engine/state reducer (`battleReducer.ts` / `useBattleEngine.ts`).
  3. Networking / controller sync layer (`useRoomSync.ts` using PeerJS/WebRTC for serverless peer-to-peer phone-to-TV messaging).
  4. Audio manager (`audioManager.ts`).
  5. UI components (TV Host View vs. Phone Controller View).

## Dual-View Architecture (TV Host + Phone Controller)
Support a host view at `/` and a phone controller view via URL query parameters (e.g., `/?room=CODE&role=controller`). Characters without a connected phone remain playable from the host screen.
1. **TV Host View (`HostScreen`):**
   - Displays a scannable QR code (using a lightweight client library like `qrcode.react`) and short room code so phones can join quickly.
   - Shows which of the 4 players have connected, plus a "Start Battle" button (also usable via TV remote D-pad / keyboard Enter) that initializes browser audio.
   - **Battle Layout (TV-Optimized):**
     - **Top/Center:** Holiday Boss card/sprite, animated HP bar, status effects, and a retro dialogue box for boss reactions/taunts.
     - **Bottom:** 4 party member cards showing portrait/emoji fallback, HP/stamina bars, active turn highlight, and status.
     - **Fallback Control:** Allow clicking/selecting moves directly on the TV screen (and support keyboard arrow/Enter navigation) in case an older phone or smart TV browser has WebRTC issues.
2. **Phone Controller View (`ControllerScreen`):**
   - Lightweight, mobile-first UI (minimal animations/assets so older phones load it fast).
   - Lets the user pick an unclaimed character slot.
   - Displays "Waiting for your turn..." when inactive, and renders 3-4 big, tap-friendly move buttons with descriptions when it is their turn.
   - Sends the chosen move ID over PeerJS to the TV host.

## Audio & Media Handling
- **Audio Manager (`audioManager.ts`):**
  - Self-contained utility wrapping HTML5 Audio / Web Audio API for bundled local `.mp3`/`.wav` files (looping chiptune background track + short SFX for hit, heal, boss attack, and victory).
  - Include a prominent Mute/Unmute toggle on the TV screen and handle browser autoplay restrictions gracefully (unlock audio on the first button click; also allow muting BGM independently so external music like Spotify can be played if desired).
  - Use synthesized Web Audio fallback beeps/tones if audio files are missing so the app never errors out during early development.
- **Images & Placeholders:**
  - Support local image imports (`src/assets/`) for character portraits and boss art (standard PNG/JPEG, `image-rendering: pixelated` option for sprites), with automatic fallback to stylized emojis/initials if an image asset is not yet provided.

## Core Gameplay Loop
1. **Lobby / Title Screen:** Optionally connect phones via QR/room code, then click "Start Battle". Characters without a connected phone are controlled from the TV.
2. **Player Turns:** Active player picks 1 of 4 custom moves (Attack, Special, Heal/Support, Ultimate).
3. **Feedback & Resolution:** Trigger damage/heal calculation, floating damage numbers, CSS screen-shake on big hits, SFX, and updated battle dialogue.
4. **Boss Turn:** After the party acts, the Boss executes a randomized holiday-themed attack targeting one or all players with comedic dialogue.
5. **Victory / Defeat Screen:** Celebration screen with victory fanfare, funny "Loot Dropped" summary, and a "Play Again" button.

## Initial Deliverables (Step 1)
Before writing the full UI, make sure to create:
1. Recommended folder/file structure and required npm packages (`peerjs`, `qrcode.react`, etc.).
2. Complete TypeScript interfaces (`Character`, `Move`, `Boss`, `BattleState`, `PeerMessage`).
3. A modular `src/data/gameData.ts` populated with four generic starter heroes and a comedic holiday boss that can be customized with original names, moves, art, and audio.
