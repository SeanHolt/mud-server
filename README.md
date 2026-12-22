# Still needs LOTS of work, AI did some of the code to scaffold the project, now I need to improve upon it and make it shine!

# Realm of TypeScript — Modern Diku/ROM MUD Engine

A full-stack, extensible Multi-User Dungeon (MUD) server and hybrid web client built from scratch in **TypeScript**, **Node.js**, **PostgreSQL**, and **Drizzle ORM**. Playable from classic Telnet clients (Mudlet, TinTin++, MushClient) with full GMCP telemetry or directly in the browser with a live graphical HUD and SVG minimap.

## Key Features

### Dual Networking & Web Interfaces

- **Telnet & WebSocket Servers:** Unified `ClientSession` abstraction handling ANSI colors, `NAWS` window sizing, `TTYPE`, `ECHO` password masking, and `GMCP` (`201`) / `MSDP` (`69`) subnegotiation.
- **Hybrid Browser Client (`/index.html`):** Retro CRT terminal with scrollback pruning, `;` semicolon command chaining, live SVG minimap, Spellbook & Talent Constellation modal, Clan Armory & Custom Gear Designer modal, tabbed chat channels, and a built-in **Client Triggers & JavaScript Scripting Engine** (`/triggers` or `Triggers` button).
- **Modular Visual World Builder (`/builder.html`):** Split into clean HTML/CSS/JS modules (`builder.css`, `builder.js`, `builder-scripts.js`) with a drag-and-drop room/exit canvas, **Room Spawn & Loadout Editor** (`maxRoom`, `maxWorld`, `loadChance`, and equipped/inventory `mobLoads`), and an integrated **QuickJS & DGScripts Visual Code Editor** featuring live syntax highlighting, starter script templates, `Test Syntax` validation, and one-click `ctx.*` helpers.
- **Live Admin Monitor (`/admin.html`):** Real-time server health, active combat tracker, one-click player actions (`Restore`, `Transfer`, `Kick`, `Ban`), and audit trail rollback.

### Deep RPG Gameplay & Endgame

- **4 Playable Races & 11 Playable Classes (Level 1–100):** `Human`, `Elf`, `Dwarf`, and `Halfling` passives combined with `Warrior`, `Mage`, `Cleric`, `Rogue`, `Paladin`, `Necromancer`, `Ranger`, `Monk`, `Wizard`, `Shaman`, and `Druid` abilities spanning Levels 1–100—including Monk unarmed fist scaling & 10-attack martial arts (fists/staves only) and a Vancian **Wizard Spellbook** (`spellbook`, `scribe`, `memorize`, `forget`).
- **Multi-Class Remort & Prestige Re-Tiering (`remort` / `retier`):** Ascend at Level 100 (`remort <newClass>`) to accumulate all abilities from completed cycle classes (non-Apex abilities unlock at Level 1; Level 100 Apex abilities stay gated), and after completing at least 4 distinct classes (or all 11), `retier <startingClass>` to advance your Prestige Tier (`+2` permanent base stats/Tier, `+150` HP/Mana, and `-5` levels/Tier on spell & equipment requirements).
- **Endgame Talents, Paragon & Living Relics:** Earn up to 25 Talent Points (`talents`, `invest`), infinite `paragon` ranks (`Might`, `Arcana`, `Fortune`), Apex `evolve` skill upgrades, and Soul-Forged Tier 1–10 Relic weapons (`soulforge`, `relic`).
- **Instanced Dungeons, Endless Rifts, Endless Spire, Clans, Factions & PvP Arena:** Party-scaled instanced dungeons (`dungeon`), procedural Endless Rifts (`rift`, `rift top`), 100-floor Endless Spire (`tower`), 7 dynamic Factions with reputation spillover & KOS guards (`reputation`), player Clans with private Clan Halls & custom stat-budgeted Clan Armory gear (`clan`, `ctell`), Mounts & Stables (`stable`, `mount`), and zero-loss PvP Arena duels with parimutuel betting (`duel`, `arena`, `wager`).
- **Rich Itemization, Risk-Reward Enchanting & Socketed Gems:** 16 equipment slots, database-backed tiered Equipment Sets (`sets`, `setinfo`), 4 Crafting Guilds (`guild`, `salvage`, `enhance`, `workorder`), item-level capped **Risk-Reward Enchanting** (`enchant` — amplifies 1–3 existing stats based on roll margin; first 25% of enchants are safe while higher failures shatter the item), **Gem Socketing** (`punchsocket`, `socket`, `unsocket` across 5 item-level gated gem tiers), **0.5% ultra-rare global auto-looted gem drops**, player housing, and an offline Consignment Bazaar (`market`).
- **43+ Zones, Spread-Out Regional Frontiers & BFS Auto-Run (`runto`):** 43+ seeded zones spanning Levels 1–110—including 6 spread-out regional frontier zones linked across distinct world regions—plus a dynamic Breadth-First Search pathfinder (`runto <area>`) that recalls to Town Square (`#1`), unlocks/opens doors along the route, and auto-walks you to any zone entrance.
- **Monster Bestiary, Quests & Quest Finder:** Kill-count mastery tiers unlocking monster lore, elemental weaknesses/resistances, and bonus damage (`bestiary`, `study`), 70+ quests across the realm, and a realm-wide `questfinder` (`qfind`) noticeboard.

### In-Game World Building & Operations

- **OasisOLC Numbered Menu Suite, Centralized Flag Catalog & Virtual Stat (`vstat`):** Guided menu editors (`redit`, `medit`, `oedit`, `zedit`, `qedit`, `cedit`, `sedit`, `setedit`, `dedit`, `pedit`) backed by a strict, centralized `FlagCatalog.ts` (`ROOM_FLAGS`, `DOOR_FLAGS`, `MOB_BEHAVIOR_FLAGS`, `WEAK_FLAGS`, `RESIST_FLAGS`, `WEAR_SLOTS`, `ITEM_BEHAVIOR_FLAGS`) plus dynamic script-only `TAG_*` tags, `redit` Option `8) Room Spawns`, cloning (`rclone`/`mclone`/`oclone`), live instance tweaks (`mset`/`oset`), and virtual prototype inspection (`vstat <mob|obj|room> <id>`).
- **Immortal Telemetry & Operations Tools:** Live streaming Admin Log channel (`adminlog [on|off|tail|filter]`), primary-only Immortal command reference (`wizhelp`), zone mob spawn auditor (`mobcounts`), timed realm/personal blessings (`bestow`, `boons`), and character seed exporter (`exportchar` -> `src/db/exports/`).
- **Pooled QuickJS & DGScripts Engine:** High-speed pooled WebAssembly `quickjs-emscripten` scripting engine (`15ms` CPU cap, `2MB` RAM limit, `O(1)` indexed trigger lookup) supporting `ON_ENTER`, `ON_LEAVE`, `ON_SAY`, `ON_COMMAND`, `ON_GIVE`, `ON_DROP`, `ON_EQUIP`, `ON_REMOVE`, `ON_FIGHT_TICK`, `ON_DEATH`, `ON_USE`, `ON_RANDOM`, and `ON_HOUR` events with combat, movement, door-locking, dice, quest, faction, and `TAG_*` sandbox APIs.
- **Legacy Area Importers:** CLI importer (`npm run db:import`) supporting classic Diku/ROM (`.are`) and CircleMUD (`.wld/.mob/.obj/.zon`) area files.
- **Audit Trail & Feature Kill-Switches:** Full JSON snapshot history (`audit` / `revert`) for all admin/OLC actions plus live database/`.env` feature flags (`feature`).

---

## Tech Stack

- **Runtime:** Node.js + TypeScript (`NodeNext` ESM)
- **Database:** PostgreSQL + Drizzle ORM (`drizzle-kit`)
- **Networking:** Native `node:net` (Telnet), `ws` (WebSockets), `node:http` (Web Client & REST APIs)
- **Scripting Sandbox:** `quickjs-emscripten`

---

## Quick Start

### 1. Prerequisites

- Node.js 20+
- PostgreSQL 14+ running locally (`mud_db` database created)

### 2. Install & Configure

```bash
npm install
```
Create a `.env` file in the project root:

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/mud_db"
TELNET_PORT=4000
WS_PORT=8080
WEB_PORT=3000
```

### 3. Push Schema & Seed the Full World (Levels 1–100)

```bash
npm run db:reset:all
```
Or run individual seed steps:

- `npm run db:push` — Sync Drizzle PostgreSQL schema
- `npm run db:seed -- --fresh` — Seed the 4 core starter zones (`42` rooms, `22` mobs, `27` items, quests, recipes) + `admin`/`admin123` (**Aurelius**) and `player`/`player123` (**Roland**)
- `npm run db:expand` — Generate 18 original Level 1–50 zones (`990` rooms, `180` items) linked via the _Grand Astral Nexus_
- `npm run db:expand:endgame` — Generate 15 original Level 50–100 & Re-Tier endgame zones (`825` rooms, `150` items) linked via the _High Astral Sanctum_ plus the Level 110 Mythic zone
- `npx tsx src/db/seedRegionalFrontierZones.ts` — Seed 6 spread-out regional frontier zones (`330` rooms) linked across distinct world regions (also included automatically in `npm run db:reset:all`)
- `npm run db:expand:quests` — Auto-generate Patrol & Boss Bounty quests across expansion zones
- `npm run db:restore:exports` — Restore any exported character gear snapshots from `src/db/exports/*_seed.ts`
- `npm test` — Run the full `Vitest` automated regression suite

### 4. Run the Server

```bash
npm run dev
```

- **Browser Client:** `http://localhost:3000`
- **Visual World Builder:** `http://localhost:3000/builder.html`
- **Admin Dashboard:** `http://localhost:3000/admin.html`
- **Telnet:** `telnet localhost 4000`

---

## License

MIT
