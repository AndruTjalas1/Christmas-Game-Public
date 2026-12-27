# Christmas Game

A browser-based, turn-based holiday RPG boss battle. The game is built with React, TypeScript, and Vite. It can be played locally on one screen or hosted on a display with phones joining as controllers.

> **Before publishing:** Review the full Git history and bundled media. Removing content from the current files does not remove it from earlier commits. Check the licenses and attribution requirements for all bundled audio and other media.

## Get started

Install dependencies and start the local development server:

```sh
npm install
npm run dev
```

Vite prints a local URL when the server is ready. Open it in a browser. For local checks:

```sh
npm test
npm run lint
npm run build
```

`npm run build` runs the TypeScript project build before creating the Vite production bundle in `dist/`.

## Play modes

The app selects its screen from URL query parameters in [`src/App.tsx`](src/App.tsx):

| URL | Screen |
| --- | --- |
| `/` | Host lobby: displays the room QR code and connected players |
| `/?mode=couch` | Local couch game, controlled from the current screen |
| `/?role=controller&room=ABCD` | Phone controller joining room `ABCD` |

The host can also click **Play on This Screen** in the lobby. Players without a connected phone are controlled from the host screen. The battle controls support keyboard arrows and Enter for TV remotes.

For phone testing on the same Wi-Fi, open the Vite server from the host machine's network address, not `localhost`. The host lobby also supports an `origin` query parameter for constructing a controller URL, for example `?origin=http://192.168.1.50:5173`. Phones and the host need a network path that allows WebRTC connections. The PeerJS signaling service is third-party infrastructure; couch mode does not depend on it.

## Where to make changes

### Change characters, moves, boss, and story text

Edit [`src/data/gameData.ts`](src/data/gameData.ts). It contains:

- Character names, portrait imports, emoji fallbacks, health, stamina, and move lists.
- Boss name, art, health, attacks, dialogue, and optional loot.
- Stamina restored at the start of each new round.
- Optional victory title and message (`finale`).

The shape of this content is defined by [`src/types/game.ts`](src/types/game.ts). Move kinds and targets are part of the engine contract; see the type definitions and engine notes in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) before adding a new kind of move.

### Change art and audio

- Character and boss art is imported from `src/assets/` by `gameData.ts`. If an image is omitted, the UI uses the character or boss emoji.
- Audio files live under `src/audio/`. The audio manager recognizes files named `menu`, `bgm`, `click`, `hit`, `bigHit`, `heal`, `bossAttack`, `victory`, and `defeat` with `.mp3`, `.wav`, or `.ogg` extensions. Bundled battle tracks in `src/audio/battle music/` are shuffled and played sequentially.
- If an expected sound is not bundled, synthesized sound is used where supported. Browsers require a user gesture before audio can start.
- Keep any required attribution with the project; the current UI includes credits for the bundled menu and victory music.

### Change the battle rules

The reducer in [`src/engine/battleReducer.ts`](src/engine/battleReducer.ts) is the pure rules layer. It receives game data and state, then returns the next state; it does not render UI or perform network and audio work. Add or adjust rule tests in [`src/engine/battleReducer.test.ts`](src/engine/battleReducer.test.ts).

### Change screens and phone networking

- [`src/components/HostScreen.tsx`](src/components/HostScreen.tsx): room lobby, QR code, and host entry point.
- [`src/components/LocalCouchScreen.tsx`](src/components/LocalCouchScreen.tsx): battle view, local controls, and TV-side game loop.
- [`src/components/ControllerScreen.tsx`](src/components/ControllerScreen.tsx): phone join, character selection, and move controls.
- [`src/net/useRoomSync.ts`](src/net/useRoomSync.ts): PeerJS host/controller connections, character claims, state updates, and move messages.
- [`src/net/room.ts`](src/net/room.ts) and [`src/types/net.ts`](src/types/net.ts): room helpers and the network message contract.

More detail on state flow, boundaries, and current limitations is in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md). The original design brief is [`docs/SPEC.md`](docs/SPEC.md); it describes intended requirements and may not match the implementation in every detail.

## Current customization limits

This is not yet a general-purpose game template. `CharacterId` in `src/types/game.ts` and the phone protocol currently assume four hero IDs (`hero-1` through `hero-4`). The reducer and UI also expect at least one living character and at least one boss attack. Changing the roster size or supporting arbitrary character IDs needs coordinated updates to the types, UI, and room validation—not only a change to `gameData.ts`.

## Project commands

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start the Vite development server |
| `npm run build` | Type-check and build the production site |
| `npm run preview` | Preview the production build locally |
| `npm run lint` | Run Oxlint |
| `npm test` | Run the Vitest suite once |

The Vite base path is currently `/Christmas-Game/` in [`vite.config.ts`](vite.config.ts), suitable for this repository's GitHub Pages project URL. If the repository name or hosting path changes, update and verify that value before publishing.

## Documentation map

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): how the current app is organized and how gameplay/networking state moves through it.
- [`docs/NOTES.md`](docs/NOTES.md): recorded design decisions, risks, and device-test log.
- [`docs/SPEC.md`](docs/SPEC.md): original product and implementation brief.
