# Still needs LOTS of work, AI did some of the code to scaffold the project, now I need to improve upon it and make it shine!


# Realm of TypeScript — Modern Diku/ROM MUD Engine

A full-stack, extensible Multi-User Dungeon (MUD) server and hybrid web client built from scratch in **TypeScript**, **Node.js**, **PostgreSQL**, and **Drizzle ORM**. Playable from classic Telnet clients (Mudlet, TinTin++, MushClient) with full GMCP telemetry or directly in the browser with a live graphical HUD and SVG minimap.

## Key Features

### Dual Networking & Web Interfaces
* **Telnet & WebSocket Servers:** Unified `ClientSession` abstraction handling ANSI colors, `NAWS` window sizing, `TTYPE`, `ECHO` password masking, and `GMCP` (`201`) / `MSDP` (`69`) subnegotiation.
* **Hybrid Browser Client (`/index.html`):** Retro CRT terminal paired with a live SVG minimap, clickable room entity actions (`Kill`, `Talk`, `Shop`, `Loot`, `Get`), combat target HP bar, and vital gauges.
* **Visual World Builder (`/builder.html`):** Drag-and-drop node canvas for `BUILDER`/`ADMIN` accounts to lay out zones, link exits, and spawn mobs/items directly into PostgreSQL.
* **Live Admin Monitor (`/admin.html`):** Real-time server health, active combat tracker, one-click player actions (`Restore`, `Transfer`, `Kick`, `Ban`), and audit trail rollback.

### Deep RPG Gameplay & Endgame
* **4 Playable Races & 4 Classes:** `Human`, `Elf`, `Dwarf`, and `Halfling` passives combined with `Warrior`, `Mage`, `Cleric`, and `Rogue` abilities, multi-attack scaling (up to 5 swings/round), passive `dodge`/`parry`, and timed buffs/debuffs (`affects`).
* **Prestige Remort & Multiclassing:** Ascend at Level 50 (`remort`) for permanent stat growth and carry over up to 2 signature abilities from previous classes.
* **Procedural Endless Rifts (`rift`):** On-demand roguelike dungeon floors with themed biomes, scaling guardians, stackable temporary Rift Boons, and a global leaderboard (`rift top`).
* **Rich Itemization & Economy:** 16 equipment slots, database-backed tiered Equipment Sets (`equipmentSets`), weapon combat procs, wear-triggered spells, `minLevel` & `Bind-on-Equip`, resource gathering, crafting, player housing, and an offline Consignment Bazaar (`market`).
* **Monster Bestiary & Quests:** Kill-count mastery tiers unlocking monster lore, elemental weaknesses/resistances, and bonus damage (`bestiary`, `study`), plus multi-objective quests.

### In-Game World Building & Operations
* **OasisOLC Numbered Menu Suite:** Guided menu editors (`redit`, `medit`, `oedit`, `zedit`, `qedit`, `cedit`, `sedit`, `setedit`) with flag toggle grids, multi-line text editors, cloning (`rclone`/`mclone`/`oclone`), and live instance tweaks (`mset`/`oset`).
* **Sandboxed JavaScript Triggers:** WebAssembly `quickjs-emscripten` scripting engine (`15ms` CPU cap, `2MB` RAM limit) for `ON_ENTER`, `ON_SAY`, `ON_FIGHT_TICK`, `ON_DEATH`, and `ON_USE` events.
* **Legacy Area Importers:** CLI importer (`npm run db:import`) supporting classic Diku/ROM (`.are`) and CircleMUD (`.wld/.mob/.obj/.zon`) area files.
* **Audit Trail & Feature Kill-Switches:** Full JSON snapshot history (`audit` / `revert`) for all admin/OLC actions plus live database/`.env` feature flags (`feature`).

---

## Tech Stack
* **Runtime:** Node.js + TypeScript (`NodeNext` ESM)
* **Database:** PostgreSQL + Drizzle ORM (`drizzle-kit`)
* **Networking:** Native `node:net` (Telnet), `ws` (WebSockets), `node:http` (Web Client & REST APIs)
* **Scripting Sandbox:** `quickjs-emscripten`

---

## Quick Start

### 1. Prerequisites
* Node.js 20+
* PostgreSQL 14+ running locally (`mud_db` database created)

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

### 3. Push Schema & Seed Default World
```bash
npm run db:push
npm run db:seed -- --fresh
```
This seeds **4 zones** (*Grand City of Midgaard*, *The Whispering Woods*, *Sunken Catacombs of Malakor*, *Dragonspire Peaks*), **42 rooms**, **22 mobs**, **22 items**, **4 quests**, and **4 recipes**, along with two test accounts:
* **Admin / Builder:** `admin` / `admin123` (Character: **Aurelius**, Level 50 Mage)
* **Standard Player:** `player` / `player123` (Character: **Roland**, Level 1 Warrior)

### 4. Run the Server
```bash
npm run dev
```
* **Browser Client:** `http://localhost:3000`
* **Visual World Builder:** `http://localhost:3000/builder.html`
* **Admin Dashboard:** `http://localhost:3000/admin.html`
* **Telnet:** `telnet localhost 4000`

---

## License
MIT
