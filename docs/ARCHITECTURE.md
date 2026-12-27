# Architecture and Code Map

This document describes the current implementation. For install and run commands, play modes, and common customization tasks, start with the [README](../README.md).

## At a glance

The app is a client-side Vite/React application. The TV/computer runs the authoritative battle state. A phone can connect to that host with PeerJS/WebRTC and send character selections and move choices. In couch mode, all choices are made on the host screen and no room connection is needed.

The main boundaries are:

1. **Content:** `src/data/gameData.ts`
2. **Battle rules and state:** `src/engine/` and `src/types/game.ts`
3. **Views and input:** `src/components/` and `src/App.tsx`
4. **Phone/host networking:** `src/net/` and `src/types/net.ts`
5. **Audio and visual feedback:** `src/audio/` and `src/hooks/useBattleFeedback.ts`

## App entry and screen selection

`src/main.tsx` mounts the React application. `src/App.tsx` reads the URL query:

- `role=controller` renders the phone controller. Without a valid four-letter room code, the controller shows a room-code entry form.
- `mode=couch` renders a standalone local couch game.
- With neither parameter, the app renders the host lobby.

The host lobby creates a room and shows its join QR code. Starting from that lobby enters the battle view with the room still attached; phone-claimed characters are controlled by their phones, and the other characters remain playable on the host.

## Gameplay and state

### Data model

`src/types/game.ts` defines the content and battle types: `GameData`, `Character`, `Move`, `Boss`, `BattleState`, and `BattleAction`. `src/data/gameData.ts` provides a starter instance of `GameData`, including a sample roster, boss, moves, text, and imported art.

The roster IDs are a union of four literal values (`hero-1` through `hero-4`). Party state is keyed by these IDs. This means content is configurable within the existing model, but arbitrary roster sizes/IDs are not yet a supported drop-in customization.

### Reducer

`src/engine/battleReducer.ts` exports `createInitialState(data)` and `createBattleReducer(data)`.

- `START` enters the first player turn.
- `PLAYER_MOVE` checks the current phase, active character, move ID, and stamina before applying the move.
- `BOSS_TURN` uses supplied rolls to select the boss attack and target. Passing rolls keeps the reducer deterministic and testable.
- `RESET` returns to a fresh lobby state.
- After all living heroes have acted, the reducer enters `bossTurn`. The screen waits briefly and dispatches the boss action with random rolls.
- The reducer returns `victory` when the boss reaches zero HP and `defeat` when all heroes are down.

The reducer owns game rules and log/event state. It does not own timers, sound playback, network connections, or React rendering.

### Battle presentation

`src/components/LocalCouchScreen.tsx` owns the React reducer instance, local move controls, boss-turn delay, and subscriptions to host-room moves. It renders the boss, dialogue, party, controls, and end overlay.

`src/hooks/useBattleFeedback.ts` observes reducer events and phase changes to play sounds, show floating feedback, shake the battle area, and switch music. It is presentation behavior; it does not change the battle state.

`src/components/EndOverlay.tsx` displays the victory or defeat panel and allows a new game to start.

## Host and phone networking

### Host is authoritative

`src/net/useRoomSync.ts` contains two hooks:

- `useHostRoom()` creates/maintains the host's PeerJS room, tracks phone connections and hero claims, broadcasts a limited view of battle state, and forwards validated phone move requests to subscribers.
- `useControllerRoom(roomCode)` connects a phone to the host, claims/releases a hero, receives state updates, and sends move requests.

The host's battle reducer remains the source of truth. A phone cannot directly set HP or advance turns; it submits a move request and the host reducer decides whether that request is valid for the current turn.

The phone receives the battle phase, active character ID, party HP/stamina, claimed IDs, and the character assigned to that specific connection. It does not receive the full dialogue log or boss HP in the current `RoomState` contract.

### Room helpers and messages

`src/net/room.ts` provides room-code generation/normalization, controller URL construction, session storage helpers, character-ID checks, and runtime checks for incoming messages. `src/types/net.ts` defines the `PeerMessage` union and `RoomState`.

The high-level exchange is:

1. The host opens a room identified by a four-letter code.
2. A phone joins that code and requests a character slot.
3. The host accepts/rejects the claim and sends room state.
4. The phone sends a selected move; the host checks that the connection owns that character and dispatches it to the game.
5. State changes are broadcast back to connected phones.

PeerJS signaling helps peers find each other; gameplay messages travel over the peer connection. This is still dependent on an external signaling service and network/browser WebRTC support. Couch mode avoids this dependency.

## Audio, art, and styles

- `src/audio/audioManager.ts` wraps Web Audio, loads optional files from `src/audio/`, plays/synthesizes effects and music, and retains mute preferences when browser storage is available.
- `src/components/SoundToggles.tsx` exposes sound controls.
- `src/assets/` holds the currently imported character and boss images.
- Component styles are colocated under `src/components/`; global styles are in `src/index.css` and `src/App.css`.

Audio playback may be blocked until a click, key, or touch gesture unlocks it. The game attempts to unlock audio through user interaction and continues to work without custom sound files.

## Tests and checks

- `src/engine/battleReducer.test.ts` exercises battle state/rule behavior.
- `src/net/room.test.ts` exercises room helpers and message validation.
- `npm test` runs Vitest.
- `npm run lint` runs Oxlint.
- `npm run build` runs the TypeScript build and Vite production build.

When changing move semantics, cover the reducer behavior in its tests. When changing room messages or validation, update `src/types/net.ts`, `src/net/room.ts`, and the corresponding tests together.

## Deployment and known limitations

- The Vite `base` is set to `/Christmas-Game/` in `vite.config.ts` for this repository's GitHub Pages path. A different repository path requires changing it.
- The app is static and has no custom backend or persistent battle save. The host's current battle is held in React state; refreshing the game does not restore the battle.
- Network rooms and reconnection behavior are best-effort and rely on PeerJS/WebRTC. Test on the devices and Wi-Fi network intended for play.
- The code and data use a fixed four-hero roster. Supporting arbitrary roster sizes requires coordinated changes to the types, UI, and room validation.
