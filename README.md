# Blood Rage — online tabletop (3–4 players, AI optional)

A browser implementation of the 4-clan Blood Rage base game (102-card deck, 9 monsters):
play **online with friends** (rooms + invite link), **hot-seat** on one device, or **against AI**.
EN / 简体中文 UI, drag-and-drop for invading, marching, upgrades, quests, drafting and battle cards.

## Custom Ragnarök rule (always on)

After the doomed province (and its supporting fjord) is destroyed and its figures go to Valhalla,
**every remaining figure on the board returns to its owner's Reserve** — in every Age.
*Thor's Conquest* scores immediately **before** the Age III wipe.

## Run locally

```bash
npm install
npm run dev          # http://127.0.0.1:5173  (online rooms work with an in-memory store, no Redis needed)
npm run dev -- --host   # let friends on your LAN join via your IP
npm test             # 97+ tests: engine rules, AI full games, redaction, room API
```

The board image lives at `public/board.jpg` (700×700). Replace it with your own scan if you like; use the
⚙ icon in the lobby (**Board calibration**) to line up village pins and change village counts.

## Deploy online (Netlify or Vercel)

Neither host keeps WebSocket connections open, so clients poll one serverless endpoint (`POST /api/room`) and
game state lives in **Upstash Redis** (free tier is plenty for a few friends). The static site alone is *not*
enough: without the function you get "The online API was not found on this site".

Both hosts read the same env vars (either pair works):
- `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN`, or
- `KV_REST_API_URL` + `KV_REST_API_TOKEN`

Without them the API answers `storeNotConfigured` (the UI shows a hint). Rooms expire 24 h after the last move.

### Netlify

The repo already contains `netlify.toml` and the function `netlify/functions/room.mts` (served at `/api/room`;
Netlify bundles it itself, so nothing needs committing).

1. Create a free Redis database at [console.upstash.com](https://console.upstash.com) and copy its
   **REST URL** and **REST token** (the *REST API* section, not the `redis://` URL).
2. Netlify → *Site configuration → Environment variables*: add `UPSTASH_REDIS_REST_URL` and
   `UPSTASH_REDIS_REST_TOKEN` (make sure they are available to **Functions**).
3. Deploy from Git (build command `npm run build`, publish dir `dist` — already set in `netlify.toml`).
   **Drag-and-drop uploads of `dist` do not include functions**; use Git or `netlify deploy --build --prod`.
4. Open the site → **Online room → Create a room**.

### Vercel

1. Push this folder to a Git repo and import it in Vercel (framework preset **Vite** is picked up from `vercel.json`).
2. *Storage → Create → Upstash Redis* (Marketplace) and connect it to the project; this sets the env vars above.
3. Redeploy and use **Online room → Create a room**.

#### Why `api/room.js` is committed (Vercel only)

Vercel runs files in `api/` as plain Node ESM *without bundling*, so the TypeScript server code
(`server/room.ts` + the shared game engine) is bundled by esbuild into one self-contained `api/room.js`.
`npm run build` regenerates it, but Vercel only detects functions that already exist in the repo, so
**after changing anything in `server/` or `src/engine/`, run `npm run build:api` and commit `api/room.js`.**

## How online play works

- The **server is authoritative**: it runs the same deterministic engine used locally and validates every action.
- Each player only receives a **redacted view**: other hands, committed quests, unrevealed battle cards, other
  players' draft packs and the decks are replaced by face-down placeholders (`hidden:*` ids).
- AI seats are stepped by the connected clients (`aiStep` with the current room version; duplicates are no-ops).
- Reconnect: the address bar keeps `?room=CODE`, so a refresh, bookmark or the shared link always leads back to the room. Open it and enter **the same name** to get your seat back (also from another browser or device). The saved key in `localStorage` makes a plain refresh automatic, and ☰ Menu → Leave keeps your seat reserved. Names are compared case-insensitively, so everyone in a room needs a different name (friends-only trust: anyone who knows your name can take your seat).
- God's Gifts is **simultaneous**: everyone marks a card from their own pack (change your mind freely), presses **Ready**, and the packs pass left once all seats are ready. AI seats pick after the humans. Other players' picks stay hidden.
- If a friend disappears, the host can hand their seat to the AI (🤖 buttons in the top bar).
- Undo works only right after your own action, while nothing hidden has been revealed and nobody has acted since.

## Rules notes / assumptions (search the code for `VERIFY`)

- Stat tracks: Rage 6-7-8-9-12-12, Axes 3-4-5-6-8-9 (last step **VERIFY**), Horns 4-5-6-7-10-10; legendary bonus +10 at steps 4–5, +20 at step 6 (per track, not cumulative).
- Pillage token mix (3 Rage, 2 Axes, 2 Horns, 1 × +5 Glory) and village counts per province come from the board art (**VERIFY**; Myrkulor 3, Elvagar 4, Angerboda 5, Muspelheim 5, Horgr 4, Utgard 3, Andlang 3, Gimle 5).
- Expansion cards (Mystics, K1/K2 monsters) are optional, drafted and counted correctly (+5/+4/+4) but their special rules are **not implemented**; they can only be used as 0-STR cards.
- Ties in battle or quests fail for everyone; rage 0 prevents initiating any action but still allows reactions.
- Heimdall's Sight, Thor's Primacy, Odin's Smite/Tide and the other interactions follow the card text in `src/data/cards.ts` — see `src/engine/battle.ts` for the exact interpretation.

## Project layout

```
src/data/     cards, map geometry, clans/stat tracks, pillage tokens
src/engine/   pure rules engine, AI policy, redaction (no React)
src/store/    Zustand stores (game + online session, UI)
src/components/  React UI (board, draft, battle stage, prompts, lobby, room lobby…)
server/       room API (store, handler); bundled to api/room.js for Vercel
netlify/      Netlify Function wrapper (functions/room.mts) around the same room API
```
