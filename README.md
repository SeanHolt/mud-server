# TypeScript Multi-User Dungeon (MUD)

A classic Diku/ROM-inspired hack-and-slash Multi-User Dungeon built in TypeScript and Node.js, featuring dual Telnet and WebSocket connectivity, full PostgreSQL persistence via Drizzle ORM, Online Creation (OLC) world editing, and sandboxed custom scripting for mobs and objects.

---

## Features (Planned & Implemented)
* **Dual Connectivity:** Connect via classic MUD clients (Mudlet, TinTin++, MUSHclient) over Telnet or through a modern browser WebSocket terminal.
* **Hack-and-Slash Combat:** Real-time pulse-based combat rounds, skills, spells, wait-state cooldowns, and loot tables.
* **Full Database Persistence:** PostgreSQL-backed accounts, characters, persistent inventories, and live world prototypes.
* **Online Creation (OLC):** Build and edit rooms, mobs, items, and zones live in-game without server reboots.
* **Sandboxed Custom Scripting:** Attach event-driven JavaScript triggers (`ON_ENTER`, `ON_SAY`, `ON_FIGHT_TICK`, `ON_DEATH`, `ON_USE`) to mobs, items, and rooms safely.

---

## Prerequisites
* **Node.js:** v20+
* **PostgreSQL:** v15+ running locally or in production

---

## Getting Started

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Configure environment variables:**
   Create a `.env` file in the project root:
   ```env
   DATABASE_URL="postgresql://postgres:password@127.0.0.1:5432/mud_db"
   TELNET_PORT=4000
   WS_PORT=8080
   ```

3. **Create the database and push the schema:**
   ```bash
   psql -U postgres -c "CREATE DATABASE mud_db;"
   npm run db:push
   ```

4. **Seed the starter world:**
   ```bash
   npm run db:seed
   ```

5. **Start the development server:**
   ```bash
   npm run dev
   ```

---

## Available Scripts
* `npm run dev` — Run the server in watch mode via `tsx`.
* `npm run build` — Compile TypeScript to `./dist`.
* `npm start` — Run the compiled production server.
* `npm run db:push` — Push `src/db/schema.ts` changes directly to PostgreSQL.
* `npm run db:generate` — Generate SQL migration files in `./drizzle`.
* `npm run db:studio` — Open Drizzle Studio in your browser to inspect and edit tables.
* `npm run db:seed` — Populate PostgreSQL with the starter zone, rooms, training dummy, and starter sword.
* `npm run db:import -- zones/area.are` — Import a classic Diku/ROM `.are` zone file into PostgreSQL with automatic ID remapping.
* `npm run db:import -- zones/30.wld` — Import a CircleMUD / tbaMUD zone bundle (`.wld`/`.mob`/`.obj`/`.zon`) into PostgreSQL.

---

## Connecting to the Server
* **Telnet Client:** Connect to `localhost` on port `4000`
* **WebSocket Client:** Connect to `ws://localhost:8080`
* **Browser Web Terminal:** Open `http://localhost:3000` in your browser (connects automatically to WebSocket port `8080`).

## Supported Color Tags
Use ROM-style brace codes in room descriptions, scripts, and messages:
* `{r` / `{R` (Red), `{g` / `{G` (Green), `{y` / `{Y` (Yellow), `{b` / `{B` (Blue)
* `{c` / `{C` (Cyan), `{m` / `{M` (Magenta), `{w` / `{W` (White), `{x` (Reset)
