# Project Blueprint: TypeScript Hack-and-Slash MUD

## 1. Stack & Core Conventions

- **Runtime & ESM:** Node.js + TypeScript (`tsx` dev runner). `tsconfig.json` uses `"module": "NodeNext"` — **all relative imports in `src/` MUST use `.js` extensions**.
- **Database:** PostgreSQL + **Drizzle ORM** (`drizzle-orm`, `pg`, `drizzle-kit`) at `127.0.0.1:5432/mud_db`.
- **Networking:** Dual Telnet (`TELNET_PORT=4000`) + WebSocket (`WS_PORT=8080`) + HTTP Web Terminal (`WEB_PORT=3000`) unified via `ClientSession`.
- **Color Codes:** ROM brace tags (`{r`/`{R`, `{g`/`{G`, `{y`/`{Y`, `{b`/`{B`, `{c`/`{C`, `{m`/`{M`, `{w`/`{W`, `{x` reset).
- **Level Cap:** `MAX_PLAYER_LEVEL = 50`.

---

## 2. Database Schema (`src/db/schema.ts`)

- `accounts`: `id`, `username`, `passwordHash`, `role` (`PLAYER` | `BUILDER` | `ADMIN`), `createdAt`
- `characters`: `id`, `accountId`, `name`, `characterClass` (`WARRIOR` | `MAGE` | `CLERIC` | `ROGUE`), `level`, `exp`, `gold`, `hp`/`maxHp`, `mana`/`maxMana`, `moves`/`maxMoves`, `stats` (`str,dex,con,int,wis`), `roomId`, `flags` (stores `position`, `quest_<id>`, `quest_<id>_count`), `updatedAt`
- `zones`: `id`, `name`, `resetIntervalMinutes`, `minLevel`, `maxLevel`
- `roomTemplates`: `id`, `zoneId`, `title`, `description`, `exits` (`Record<dir, { targetRoomId, doorFlags?, keyItemId? }>`), `flags` (`SAFE`, `NO_MOB`, `INN`, `BANK`, `FORGE`, `ALCHEMY`, `FOR_SALE`, `PRICE_<n>`, `GATHER_<itemId>`)
- `mobTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `level`, `maxHp`, `damageDice`, `expReward`, `goldReward`, `aiFlags` (`SENTINEL`, `WANDER`, `AGGRESSIVE`, `ASSIST`, `SHOPKEEPER`, `SHOP_<itemId>`), `spawnRoomId`
- `itemTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `itemType` (`WEAPON` | `ARMOR` | `CONSUMABLE` | `CONTAINER` | `KEY` | `MISC`), `wearSlot`, `properties` (`damageDice`, `ac`, `hitroll`, `damroll`, `str/dex/con/int/wis`, `maxHp`, `maxMana`, `healHp`, `healMana`, `capacity`, `keyId`, `value`, `wearAffects`, `wearSpell`, `procSpell`, `procChance`)
- `itemInstances`: `id`, `templateId`, `ownerCharacterId`, `containerInstanceId`, `equippedSlot`, `customName`, `overrides`
- `quests`: `id`, `name`, `giverMobId`, `minLevel`, `questType` (`KILL_MOB` | `COLLECT_ITEM` | `VISIT_ROOM`), `targetId`, `targetCount`, `introText`, `progressText`, `completeText`, `expReward`, `goldReward`, `itemRewardId`
- `recipes`: `id`, `name`, `stationFlag`, `minLevel`, `ingredients` (`[{ itemTemplateId, count }]`), `resultItemId`, `resultCount`
- `playerHouses` (`id`, `roomId`, `ownerCharacterId`, `guests`), `storageItems` (`id`, `ownerCharacterId`, `templateId`, `customName`, `overrides`), `scripts` (deferred)

---

## 3. Implemented Modules & API Contracts

### Database & Importers (`src/db/`, `src/importers/`)

- `src/db/index.ts`: Exports `db`, `pool`.
- `src/db/PlayerPersistence.ts`: `PlayerPersistence.savePlayer(player)` (syncs character + `itemInstances`).
- `src/db/seed.ts`: `npm run db:seed [-- --fresh]` — seeds 3 zones, 14 rooms, 9 mobs, 11 items, 2 quests, 2 recipes, plus `admin`/`admin123` (Aurelius, Lvl 50 Mage) and `player`/`player123` (Roland, Lvl 1 Warrior).
- `src/importers/` & `src/db/importArea.ts`: `npm run db:import -- <file>` with `DikuRomParser` (`.are`) and `CircleMudParser` (`.wld/.mob/.obj/.zon`).

### Networking & Web Client (`src/network/`, `public/`)

- `AnsiFormatter.ts`: `AnsiFormatter.format(text, enableColor?)`
* `ClientSession.ts`: `id`, `protocol`, `commandQueue`, `accountId`, `characterId`, `terminalWidth`, `terminalHeight`, `clientName`, `gmcpEnabled`, `send()`, `sendLine()`, `setEcho(bool)`, `sendGmcp(pkg, data)`, `disconnect()`
* `TelnetServer.ts` & `TelnetNegotiator.ts`: Handles IAC `NAWS`, `TTYPE`, `SGA`, `ECHO` masking, `GMCP` (opt `201`, emits `'gmcp'`), and `MSDP` (opt `69`).
- `WebSocketServer.ts` & `WebClientServer.ts` + `public/index.html`: Browser CRT terminal with ANSI rendering and live HP/Mana/Move bars.

### World, Items, Combat & Engine (`src/world/`, `src/combat/`, `src/engine/`)

- `Entities.ts`, `Room.ts`, `World.ts`: `World` caches `zones`, `rooms`, `mobPrototypes`, `itemPrototypes`, `quests`, `recipes`, `players`; provides `loadFromDatabase()` & `resetWorld()`.
- `ItemStats.ts`: 16 slots (`LIGHT`, `HEAD`, `NECK`, `BODY`, `BACK`, `WAIST`, `ARMS`, `HANDS`, `WRIST_L/R`, `FINGER_L/R`, `LEGS`, `FEET`, `WIELD`, `SHIELD`), stat/AC aggregator, wear-on spells (`sanctuary`, `haste`, `infravision`, `detect invis`, `fly`), zero-mana/zero-lag weapon procs (`magic missile`, `fireball`, `lightning bolt`, `life drain`, `smite` at 1–75% frequency).
- `CombatManager.ts`: `rollDice()`, `getPlayerArmorClass()`, `processCombatRound()` (2s rounds, single-chunk output), `handleMobDeath()` (drops decaying 3-min `CONTAINER` corpses + triggers `QuestTracker.onMobKilled`).
- `Skills.ts`: `CLASS_CONFIG` + 5 abilities per class (`WARRIOR`: `bash`, `cleave`, `shieldslam`, `whirlwind`, `execute`; `MAGE`: `magic missile`, `fireball`, `frost nova`, `lightning bolt`, `meteor`; `CLERIC`: `heal`, `smite`, `cure serious`, `holy word`, `divine restoration`; `ROGUE`: `backstab`, `gouge`, `envenom`, `assassinate`).
- `GameEngine.ts`, `NpcAiManager.ts`, `RegenManager.ts`: 250ms pulse loop draining commands (`waitTicks`), 2s combat, 3s AI (`ASSIST`, `AGGRESSIVE`, `WANDER`), 10s regen (`RESTING` 2x), 15s corpse decay, 60s zone reset, 120s player autosave.

### States & Commands (`src/states/`, `src/commands/`)

- `ConnectionState.ts`, `AuthStates.ts`, `CharacterStates.ts`: `SessionRouter` (`isPlaying`), login/registration (`scryptSync`), character creation with class pick, `PlayingState`.
- `CommandRegistry.ts`: Dynamic categorized `help` (column-padded, color-coded commands & aliases, role-filtered), `look`, `north/south/east/west/up/down`, `say`, `who`, `score`, `rest`, `stand`, `kill`, `quit`.
- `InventoryCommands.ts` (`inventory`, `equipment`, `get`, `drop`, `wear`, `remove`), `ContainerCommands.ts` (`examine`, `put`, `loot`), `DoorCommands.ts` (`open`, `close`, `lock`, `unlock`), `ShopCommands.ts` (`list`, `buy`, `sell`, `quaff`), `QuestCommands.ts` (`talk`, `quests`, `QuestTracker`), `CraftingCommands.ts` (`recipes`, `craft`, `gather`), `HousingCommands.ts` (`buyhouse`, `permit`, `chest`), `MapCommands.ts` (`map`, `scan`, `where`), `SkillCommands.ts` (`skills`, `cast`, + physical skill shortcuts).
- OLC (`OlcStates.ts`, `OlcEntityStates.ts`, `ZoneEditState.ts`, `QuestEditState.ts`, `CraftEditState.ts`, `OlcCommands.ts`): `zedit`, `redit`, `medit`, `oedit`, `qedit`, `cedit`, `zlist/rlist/mlist/olist/qlist/clist`, `rdel/mdel/odel/qdel/cdel`, `mspawn`, `oload`, `zreset`, `goto`, `setlevel`, `stat`.
* `ConfigCommands.ts` (`config`, `autogold`, `autoloot`, `autosac`, `autoexit`, `brief`, `color` — persisted as `pref_<key>` in `player.flags` and hooked into `CombatManager.handleMobDeath` & `CommandRegistry.handleLook`).

### Admin & Staff Suite (`src/commands/AdminCommands.ts`)

- **`src/db/schema.ts` (`accounts.isBanned`)**: Boolean ban flag checked during `LoginPasswordState`.
- **`src/commands/AdminCommands.ts`**: `registerAdminCommands(registry)` — registers role-restricted commands under `OLC / Admin`: `setrole`, `ban`, `unban`, `kick`, `transfer (trans)`, `restore`, `slay`, `purge`, `peace`, `givegold`, `setstat`, `wiznet (wiz, :)`, `announce (echoall)`, `reloadworld`, and `shutdown` (saves all online players and closes DB pool cleanly).

### Sandboxed Scripting Engine (`src/engine/ScriptRunner.ts`)
* **`src/engine/ScriptRunner.ts`**: `ScriptRunner.trigger(triggerType, targetType, targetTemplateId, execCtx)` & `ScriptRunner.runScript(script, execCtx)`. Executes builder JavaScript inside a `quickjs-emscripten` WebAssembly sandbox (`15ms` timeout, `2MB` memory limit) with curated `ctx` middleware (`roomId`, `playerName`, `playerLevel`, `mobName`, `itemName`, `speech`, `say()`, `echo()`, `sendToPlayer()`, `damagePlayer()`, `healPlayer()`, `giveGold()`, `giveItem()`, `spawnMob()`, `getFlag()`, `setFlag()`).

* **`src/states/ScriptEditState.ts` & `src/commands/OlcCommands.ts`**: Interactive `sedit` editor (`name`, `trigger`, `target <ROOM|MOB|ITEM> <id>`, `cond`, `toggle`, multi-line `code` ended with `@`), plus `slist` and `sdel`.
* **Event Hooks**: `ON_ENTER` (`CommandRegistry.handleMove`), `ON_SAY` (`CommandRegistry.say`), `ON_FIGHT_TICK` (`CombatManager.processCombatRound`), `ON_DEATH` (`CombatManager.handleMobDeath`), `ON_USE` (`ShopCommands.quaff`).

### Web Visual World Builder (`src/network/BuilderApiHandler.ts`, `public/builder.html`)
* **`src/network/BuilderApiHandler.ts`**: Basic-Auth protected REST API (`/api/builder/world`, `POST /api/builder/rooms`, `PUT /api/builder/rooms/:id`, `POST /api/builder/zones`) requiring `BUILDER` or `ADMIN` role.
* **`public/builder.html` & `WebClientServer.ts`**: Drag-and-drop node canvas at `http://localhost:3000/builder.html` for visual room layout, exit linking, and live room property updates.

### Monster Bestiary & Elemental Weaknesses (`src/commands/BestiaryCommands.ts`)
* **`src/commands/BestiaryCommands.ts`**: `BestiaryTracker` (`getKills`, `recordKill`, `getMasteryBonusMultiplier`, `getMobWeaknesses`, `getMobResistances`) & `registerBestiaryCommands(registry)` (`bestiary [name|id]`, `study [mob]`). Tracks per-mob kill counts (`kills_<templateId>` in `player.flags`), unlocking HP/dice at 1 kill, weaknesses/resistances + `1.05x` damage at 5 kills, and rewards/AI + `1.12x` damage at 15 kills.
* **OLC & Combat Integration**: `medit` supports `weak <ELEMENT>` (`WEAK_<ELEMENT>`) and `res <ELEMENT>` (`RES_<ELEMENT>`); `CombatManager` and `SkillCommands` apply mastery and elemental multipliers (`1.5x` weakness / `0.5x` resistance).

---

## 4. Development Roadmap
- [x] Define core architecture, stack, and OLC/scripting requirements
- [x] Initialize `BLUEPRINT.md` and `README.md`
- [x] Initialize `package.json`, `tsconfig.json`, and Drizzle ORM configuration
- [x] Define relational database schema (`src/db/schema.ts`) & database client (`src/db/index.ts`)
- [x] Build unified Telnet + WebSocket networking layer & ANSI formatter (`src/network/`)
- [x] Build in-memory World graph & database prototype loader (`src/world/` + `src/db/seed.ts`)
- [x] Implement connection state machine (Account login & Character creation in `src/states/`)
- [x] Implement core Pulse loop, Command registry (`look`, `move`, `say`, `who`, `quit`), and `src/index.ts`
- [x] Build Diku-style hack-and-slash combat system (`kill`, `bash`, `score`, damage dice, wait-state cooldowns, XP/gold/level-ups)
- [x] Build player persistence & inventory commands (`get`, `drop`, `wear`, `remove`, `inventory`, `equipment`, autosave)
- [x] Implement Online Creation (OLC) CLI editors (`redit`, `medit`, `oedit`, `oload`, `zreset`)
- [x] Add Character Classes, Active Skills & Spells (`Warrior`, `Mage`, `Cleric`, `Rogue` + mana/cooldowns)
- [x] Add NPC AI Behaviors (`AGGRESSIVE`, `WANDER`, `ASSIST`) & Vital Regeneration ticks (`rest`, `stand`)
- [x] Add Shops, Economy & Equipment Stat Bonuses (`list`, `buy`, `sell`, `quaff` potions, Armor Class)
- [x] Add Lootable Decaying Corpses & Container Items (`examine`, `put`, `get <item|all> <container>`)
- [x] Upgrade OLC suite (`zedit`, `medit` AI/shop/rewards, `oedit` containers/keys/mana/props, `redit` doors/keys, `rlist`/`mlist`/`olist`, `rdel`/`mdel`/`odel`)
- [x] Add Quest & NPC Dialogue System (`talk`, `quests`, `QuestTracker`, + `qedit`/`qlist`/`qdel` OLC)
- [x] Add Crafting, Gathering & Recipes (`recipes`, `craft`, `gather`, + `cedit`/`clist`/`cdel` OLC)
- [x] Add Player Housing, Guest Permissions & Persistent Storage Chests (`buyhouse`, `permit`, `chest`)
- [x] Upgrade Item System with full stat modifiers, 16 equipment slots (dual rings/wrists), wear-triggered spell affects, and percentage-based weapon combat procs
- [x] Add World Map & Auto-Mapper (`map`, `scan`, `where`)
- [x] Build Retro Browser Web Client (`public/index.html` + `WebClientServer.ts` on `WEB_PORT=3000`)
- [x] Build modular Multi-Format Area Importer (`src/importers/` + `npm run db:import`) starting with Diku/ROM `.are` support
- [x] Set Level 50 cap (`MAX_PLAYER_LEVEL`) and expand all 4 classes to 5 skills/spells each
- [x] Add Builder testing commands (`goto <roomId>`, `setlevel [player] <1-50>`, `stat <target>`)
- [x] Build Admin & Staff Management Suite (`setrole`, `ban`, `unban`, `kick`, `transfer`, `restore`, `slay`, `purge`, `peace`, `givegold`, `setstat`, `wiznet`, `announce`, `reloadworld`, `shutdown`)
- [ ] Timed Status Effects, Buffs & Debuffs (`src/combat/Affects.ts`: Poison DOTs, Stun, Blindness, timed buffs, `affects` command)
- [ ] Party / Group System (`src/commands/GroupCommands.ts`: `follow`, `group`, `gtell`, shared XP)
- [ ] Day/Night Cycle, Weather & Light Sources (`src/engine/AtmosphereManager.ts`: `LIGHT` slot + `DARK` rooms)
- [x] Integrate sandboxed ScriptRunner (`sedit`, `slist`, `sdel` & `ON_ENTER` / `ON_SAY` / `ON_FIGHT_TICK` / `ON_DEATH` / `ON_USE` hooks)
- [x] Add Social Emotes, Global Channels (`ooc`, `gossip`), Private Messaging (`tell`, `reply`), and `ignore` System
- [x] Add Monster Bestiary, Kill Mastery Tiers & Elemental Weaknesses/Resistances (`bestiary`, `study`, `medit` `weak`/`res`)
- [x] Add Player Auto-Toggles & Preferences (`config`, `autogold`, `autoloot`, `autosac`, `autoexit`, `brief`, `color`)
