# Realm of TypeScript — Architecture & Feature Blueprint

## 1. Stack & Core Conventions

- **Runtime & Language:** Node.js + TypeScript (`"module": "NodeNext"`, `.js` relative import specifiers across `src/` and `tests/`).
- **Database & ORM:** PostgreSQL + Drizzle ORM (`src/db/schema.ts`, `src/db/index.ts`, `npm run db:push`).
- **Dedicated Schema Rule:** Every persistent feature gets dedicated PostgreSQL tables/columns and typed fields on `LivePlayer` (`src/world/Entities.ts`)—never dump structured feature data into `player.flags`.
- **Networking & UI:** Dual TCP Telnet (`port 4000`, IAC echo & GMCP) + HTTP/WebSocket server (`port 3000`, `public/index.html`, modular ES6 browser HUD in `public/js/*`, plus `/builder.html` visual zone editor).
- **Scripting Sandbox:** `quickjs-emscripten` (`src/engine/ScriptRunner.ts`) with strict instruction/memory limits for room, mob, and item triggers (`ON_ENTER`, `ON_SAY`, `ON_DEATH`, `ON_FIGHT_TICK`, `ON_USE`).
- **Level Cap & Progression:** Max mortal level `100` (`MAX_PLAYER_LEVEL = 100` in `src/world/Constants.ts`). At `MAX_PLAYER_LEVEL`, kills award `ascensionExp` (`1,000` XP per Talent Point up to `25`, then uncapped overflow XP for `paragon` & `evolve`), `remort <newClass>` cycles through unplayed classes (minimum 4 distinct classes, up to all 11 classes) with exponential XP scaling (`1.35^remort * 2.0^tier`), resetting stats to the new class base (`+1` per cycle remort, `+2` per Tier) while keeping all abilities from completed cycle classes (gated by normal level requirements), and `retier <startingClass> [confirm]` advances Prestige Tier (`+2` all stats, `+150` base HP/Mana, resets cycle classes/spells, and reduces spell/gear level requirements by `5 * tier`).
- **Automated Testing:** `Vitest` (`vitest.config.ts`, `tests/*.test.ts`, `npm test`) — every new system or command includes in-memory unit/integration regression tests.

---

## 2. Database Schema (`src/db/schema.ts`)

- `accounts`: `id`, `username` (unique), `passwordHash`, `role` (`PLAYER` | `BUILDER` | `ADMIN`), `createdAt`
- `characters`: `id`, `accountId`, `name` (unique), `characterClass` (`WARRIOR` | `MAGE` | `CLERIC` | `ROGUE`), `level`, `exp`, `talentPoints`, `ascensionExp`, `paragonMight`, `paragonArcana`, `paragonFortune`, `trains`, `practices`, `gold`, `bankGold`, `hp`/`maxHp`, `mana`/`maxMana`, `moves`/`maxMoves`, `stats` (`str,dex,con,int,wis`), `mentorId`, `roomId`, `flags` (`Record<string, boolean | number | string | string[]>`), `updatedAt`
- `zones`: `id`, `name`, `resetIntervalMinutes`, `minLevel`, `maxLevel`
- `roomTemplates`: `id`, `zoneId`, `title`, `description`, `exits` (JSONB direction -> `{ targetRoomId, doorFlags?, keyItemId? }`), `flags` (`SAFE`, `NO_MOB`, `INDOORS`, `DARK`, `FOR_SALE`, `BANK`, `MARKET`, `FORGE`, `ALCHEMY`, `STABLE`, `INN`, `RECALL`)
- `mobTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `level`, `maxHp`, `damageDice`, `expReward`, `goldReward`, `aiFlags` (`SENTINEL`, `WANDER`, `AGGRESSIVE`, `ASSIST`, `SHOPKEEPER`, `GUILDMASTER`, `FIRE_BREATH`, `LIFE_DRAIN`, `SUMMON_ADDS`, `ENRAGE_50`, `FROST_NOVA`, `SHOP_<itemId>`, `LOOT_<itemId>_<chance>`, `WEAK_<ELEMENT>`, `RES_<ELEMENT>`), `spawnRoomId`, `maxWorld`, `maxRoom`
- `itemTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `itemType` (`WEAPON` | `ARMOR` | `CONSUMABLE` | `CONTAINER` | `KEY` | `MISC`), `wearSlot`, `setName`, `properties` (JSONB), `spawnRoomId`, `maxWorld`, `maxRoom`
- `itemInstances`: `id`, `templateId`, `ownerCharacterId`, `roomId`, `containerInstanceId`, `equippedSlot`, `overrides` (JSONB)
- `equipmentSets`: `id`, `name` (unique), `displayName`, `tiers` (JSONB array of `{ piecesRequired, ac?, hitroll?, damroll?, str?, dex?, con?, int?, wis?, maxHp?, maxMana?, affects? }`)
- `quests` & `characterQuests`: `id`, `giverMobTemplateId`, `title`, `description`, `minLevel`, `objectiveType` (`KILL_MOB` | `COLLECT_ITEM`), `targetId`, `targetCount`, `rewardExp`, `rewardGold`, `rewardItemTemplateId`; progress tracked in `characterQuests` (`status`: `ACTIVE` | `COMPLETED`)
- `craftingRecipes`: `id`, `stationFlag`, `resultItemTemplateId`, `resultQuantity`, `ingredients` (JSONB)
- `gameScripts`: `id`, `targetType` (`ROOM` | `MOB` | `ITEM`), `targetId`, `triggerEvent`, `code`, `enabled`
- `boardNotes` & `playerMail`: Persistent public bulletin board notes (`boardNotes`) and offline character-to-character mail (`playerMail`)
- `marketListings` & `marketEarnings`: Global Consignment Bazaar listings (`marketListings`) and pending seller gold payouts (`marketEarnings`)
- `playerHouses` & `houseStorage`: Player-owned housing deeds (`playerHouses`) and persistent private storage chests (`houseStorage`)
- `characterBestiary`: `id`, `characterId`, `mobTemplateId`, `killCount`, `updatedAt`
- `characterAliases`: `id`, `characterId`, `aliasName`, `commandTemplate`
- `characterTalents`: `id`, `characterId`, `nodeKey`, `rank`
- `characterSkillEvolutions`: `id`, `characterId`, `skillName`, `evolvedAt`
- `characterKeys`: `id`, `characterId`, `itemTemplateId`, `obtainedAt`
- `characterSkills`: `id`, `characterId`, `skillName`, `proficiency` (`1–100`)
- `characterRemorts`: `id`, `characterId`, `remortNumber`, `previousClass`, `retainedSkills`, `remortedAt`
- `dungeonTemplates` & `dungeonLockouts`: Builder-crafted Instanced Dungeons & Raids (`DYNAMIC` procedural or `HANDCRAFTED` fixed layouts, `scaleToParty` 70/30 party level blending, `cooldownMinutes` lockouts)
- `riftLeaderboard`: `characterId` (PK), `characterName`, `characterClass`, `highestFloor`, `updatedAt`
- `characterProfessions`, `characterMaterials`, `characterKnownRecipes`, `workOrders`: 4 Crafting Guilds (`BLACKSMITHING`, `ALCHEMY`, `ENCHANTING`, `LEATHERWORKING`), stackable reagent pouch, learned schematics, and escrowed player-to-player equipment commissions
- `duelRecords`: `characterId` (PK), `characterName`, `wins`, `losses`, `goldWon`, `updatedAt`
- `characterRelics`: `characterId` (PK), `weaponName`, `baseTemplateId`, `level` (`1–10`), `exp`, `perkPoints`, `unlockedPerks`, `createdAt`
- `characterMounts`: `id`, `characterId`, `mountKey`, `customName`, `isMounted`, `obtainedAt`
- `clans`, `clanMembers`, `clanEquipmentDesigns`: Player Clans (`LEADER` | `OFFICER` | `MEMBER`), private Clan Halls (`-50000 - clan.id`), and level-budgeted custom Clan Armory blueprints (confiscated automatically upon leave/kick)
- `characterSpellbook`: `characterId` (PK), `scribedSpells` (JSONB `string[]`), `memorizedSpells` (JSONB `string[]`), `updatedAt`
- `characterMercenaries` & `mercenaryEquipment`: Persistent contracted AI mercenaries per character (up to 1 of each role: `TANK`, `HEALER`, `DPS`; max 1 active at a time), tracking `level`, `exp`, `hp`/`maxHp`, `mana`/`maxMana`, `stats` (JSONB), `isSummoned`, `isIncapacitated`, and full 16-slot equipment (`mercenaryId`, `slot`, `templateId`, `customName`, `overrides`)
- `characterFactions`: Persistent NPC faction standings per character (`characterId`, `factionKey`, `standing` from `-3000` Hated to `+3000` Exalted)
- `raidWings`: PostgreSQL-persisted endgame raid wings (`id`, `wingKey`, `name`, `minLevel`, `recommendedPlayers`, `description`, and JSONB `bosses` array with `bossKey`, `level`, `maxHp`, `damageDice`, `tokenReward`, `telegraphSpell`, `telegraphDamage`, `aiFlags`)
- `helpEntries`: PostgreSQL-backed dynamic help & lore entries (`id`, `topic` unique, `category`, JSONB `aliases`, `usage`, `description`, `builderOnly`, `updatedAt`)
- `socials`: PostgreSQL-backed custom social emotes (`id`, `verb` unique, `charNoArg`, `othersNoArg`, `charFound`, `othersFound`, `victFound`, `charAuto`, `othersAuto`)
- `factions`: PostgreSQL-backed realm factions (`id`, `factionKey` unique, `name`, `description`, JSONB `rivals`, JSONB `allies`, `defaultStanding`)

## 3. Codebase & Module Architecture

### Database & World Seeders (`src/db/`)

- `index.ts` & `schema.ts`: PostgreSQL pool + Drizzle schema definitions.
- `PlayerPersistence.ts`: `savePlayer(player)` — atomically persists character vitals, stats, inventory/equipment, talents, keyring, skills, paragon ranks, evolved skills, professions, materials, known recipes, relics, mounts, and aliases.

* `src/db/seedAll.ts` & `src/db/seeds/01_zones.ts` .. `09_accounts.ts` (`npm run db:seed` / `npm run db:seed:all` / `npm run db:reset:all`): Modular OLC-domain seeder suite populating core zones, rooms, equipment sets & items, mobs, room spawns + `mobLoads`, quests, crafting recipes, endgame raid wings, default accounts (`admin`/`admin123`, `player`/`player123`), and `src/db/exports/*_seed.ts` character snapshots in strict foreign-key dependency order.

- `seedExpandedWorld.ts`: `npm run db:expand` — generates 18 original, copyright-free zones spanning Levels 1–50 (`55` rooms each = `990` rooms, `180` items, `~880` live mob spawns & Boss encounters) connected via the _Grand Astral Nexus of Realms_ north of Town Square (`#1`).
- `seedHighTierWorld.ts` & `seedExpansionQuests.ts`: `npm run db:expand:endgame` generates 15 original Level 50–100 & Re-Tier endgame zones (`825` rooms); `npm run db:expand:quests` auto-generates 2 thematic quests (Cull + Boss Bounty) for every expansion zone Quartermaster from Level 1 to 100; `npm run db:reset:all` runs a full schema push + fresh base seed + all world and quest expansions.
- `src/importers/DikuRomParser.ts`, `CircleMudParser.ts`, `importCli.ts`: `npm run db:import -- <file>` — imports legacy ROM 2.4 `.are` and CircleMUD `.wld`/`.mob`/`.obj`/`.zon` world files into PostgreSQL.

* `src/db/seedAll.ts` (`npm run db:seed:all` / `npm run db:reset:all`): Unified 6-stage seeder pipeline running `seed.ts --fresh` -> `seedExpandedWorld.ts` -> `seedHighTierWorld.ts` (including `seedLevel110Zone.ts`) -> `seedExpansionQuests.ts` -> `seedRaids.ts` -> `restoreExportedCharacters.ts` in strict foreign-key dependency order.

### Networking, Utils & Web Interfaces (`src/network/`, `src/utils/`, `public/`)

- `TelnetServer.ts` & `WebSocketServer.ts`: Dual Telnet (`4000`) + HTTP/WS (`3000`) servers + `/api/builder/*` REST endpoints for the visual zone builder.
- `ClientSession.ts` & `src/utils/sprintf.ts`: Color-aware `sprintf` width/truncation formatter, `send`, `sendf`, `sendLine` (overloaded with `sprintf`), `sendLinef`, `sendPaged` (`[More — Enter/q]` automatic pagination), `;` semicolon command chaining in `enqueueCommand`, `isQuietMode` message buffering, `setEcho`, `sendGmcp`.
- `AnsiFormatter.ts`: Converts ROM `{r`–`{W` / `{x` color tags to ANSI escape codes or strips them when `colorEnabled = false`.
- `public/index.html`, `public/styles.css`, `public/js/*` (`ansi.js`, `hud.js`, `modals.js`, `clanModal.js`, `chat.js`, `app.js`): Responsive browser client with vitals bars, SVG compass, interactive minimap, Spellbook & Talent Constellation modal, Clan Armory & Custom Gear Forge modal, dedicated chat tabs, and `MAX_TERMINAL_CHUNKS = 500` scrollback pruning.
- `public/builder.html`: Visual drag-and-drop room/zone map editor for Builders/Admins.

### World, Combat & Engine (`src/world/`, `src/combat/`, `src/engine/`)

- `Constants.ts`, `Entities.ts`, `Room.ts`, `World.ts`: `MAX_PLAYER_LEVEL = 100` (`Constants.ts`) and core runtime state (`LivePlayer`, `LiveMob`, `LiveItem`, `Room`, `World` caches with `syncEquipmentSetsFromWorld`).
- `PlayerUtils.ts`: Shared helpers (`matchesKeyword`, `findInventoryItem`, `findInventoryItemWithIndex`, `findRoomItem`, `findRoomMob`, `findRoomPlayer`, `findOnlinePlayer`, `isAtServiceHub`, `teleportPlayerToRoom`, `parseRepeatCount`).
- `ItemStats.ts`, `EquipmentSets.ts`, `ItemStacker.ts`: Aggregates equipment stats, set tier bonuses, wear affects, weapon procs, and stacks identical items as `(N) <item>` (`groupItemsForDisplay`).
- `Races.ts`, `DungeonManager.ts`, `RiftGenerator.ts`, `ProfessionCatalog.ts`, `RelicManager.ts`, `MountCatalog.ts`, `ClanManager.ts`, `BoonManager.ts`: Domain managers for playable races, instanced dungeons/raids (`70/30` party level scaling), procedural Endless Rifts, 4 Crafting Guilds, Tier 1–10 Soul-Forged Relics, Mounts/Stables, Clans/Clan Halls, and Immortal Timed Boons (`DOUBLE_EXP`, `DOUBLE_GOLD`, `DOUBLE_QUEST`, `DOUBLE_DAMAGE`, `DOUBLE_HEALTH`, `DOUBLE_MANA`, `DOUBLE_LOOT`, `SWIFTNESS`).
- `CombatManager.ts`, `LootGenerator.ts`, `BossMechanics.ts`, `Skills.ts`, `HighTierAbilities.ts`, `Affects.ts`, `Talents.ts`, `AscensionSinks.ts`, `ArenaManager.ts`: Multi-swing combat loop, `LootGenerator` (materials, `LOOT_*` drops, `[Ascended Lvl X]` scaling, corpse `autogold`/`autoloot`/`autosac`), `BossMechanicsManager` (`FIRE_BREATH`, `FROST_NOVA`, `LIFE_DRAIN`, `SUMMON_ADDS`, `ENRAGE_50`), `HighTierAbilities` (34 Level 25–100 class skills & spells), `AffectManager`, `TalentManager`, `AscensionManager` (`paragon` & `evolve`), and `ArenaManager` (zero-loss PvP duels + parimutuel spectator betting).
- `GameEngine.ts`, `NpcAiManager.ts`, `AtmosphereManager.ts`, `ScriptRunner.ts`, `FeatureFlags.ts`: Main pulse loop, wandering AI with `15–35s` room dwell cooldowns, day/night/weather & darkness rules, QuickJS sandbox triggers, and runtime feature switches.

### States & Commands (`src/states/`, `src/commands/`)

- `LoginStates.ts`, `CharacterStates.ts`, `OlcEntityStates.ts`: Connection state machine (login, character creation with class & race selection, active play, and OasisOLC numbered menu editors `redit`, `medit`, `oedit`, `zedit`, `qedit`, `cedit`, `sedit`, `setedit`, `dedit`, `pedit`).
- `CommandRegistry.ts` & `CommandHelpCatalog.ts`: Dynamic categorized & paginated `help [command|spell|skill]`, movement, `look`, `scan`, `where`, `who`, `score`, `recall`, `rest`/`stand`, `alias`, `prompt`.
- Command Modules: `ClassicMudCommands.ts` (`consider`, `exits`, `compare`, `emote`, `shout`, `sleep`/`wake`, `areas`), `InventoryCommands.ts` (`inventory`, `equipment` [16-slot canonical order], `get`, `drop`, `give`, `wear`, `remove`, `identify`), `SetCommands.ts` (`sets`, `setinfo`), `BoonCommands.ts` (`boons`, `bestow`), `ContainerCommands.ts`, `DoorCommands.ts`, `KeyringCommands.ts`, `ShopCommands.ts`, `BankCommands.ts`, `MarketCommands.ts`, `SkillCommands.ts`, `TrainPracticeCommands.ts`, `TalentCommands.ts`, `AscensionCommands.ts`, `RemortCommands.ts` (`remort`, `retier`), `ArenaCommands.ts`, `ProfessionCommands.ts`, `WorkOrderCommands.ts`, `RelicCommands.ts`, `MountCommands.ts`, `ClanCommands.ts`, `DungeonCommands.ts`, `RiftCommands.ts`, `QuestCommands.ts`, `QuestFinderCommands.ts` (`questfinder`, `qfind`, `findquests`),
  `BestiaryCommands.ts`, `GroupCommands.ts`, `MentorCommands.ts`, `SocialCommands.ts`, `BoardMailCommands.ts`, `HouseCommands.ts`, `ConfigCommands.ts`, `OlcCommands.ts`.
## 4. Roadmap & Implementation Status

### Completed Systems

- [x] Dual Telnet (`4000`) + WebSocket/HTTP (`3000`) Server, Drizzle PostgreSQL Schema, & Seed Data (`seed.ts`)
- [x] Modular ES6 Browser HUD (`public/js/*`), GMCP Telemetry, & Visual Drag-and-Drop Zone Builder (`public/builder.html`)
- [x] OasisOLC Numbered Menu Editors (`redit`, `medit`, `oedit`, `zedit`, `qedit`, `cedit`, `sedit`, `setedit`, `dedit`, `pedit`) & Legacy Diku/ROM + CircleMUD Importers
- [x] Multi-Swing Combat Engine, 4 Classes (`WARRIOR`, `MAGE`, `CLERIC`, `ROGUE`), 4 Races (`HUMAN`, `ELF`, `DWARF`, `HALFLING`), Timed Affects, & Weapon Procs
- [x] Endgame Progression: Level 50 Talent Constellations (`talents`, `invest`, `respec`), Remort Rebirth (`remort`), & Uncapped Max-Level Ascension XP Sinks (`paragon`, `evolve`)
- [x] Instanced Dungeons & Raids (`dungeon`, 70/30 party scaling, lockouts) & Procedural Endless Rifts (`rift`, Boons, Leaderboard)
- [x] 4 Crafting Guilds (`guild`, `materials`, `salvage`, `learn`, `enhance`), Player Work Orders (`workorder`), & Global Consignment Bazaar (`consign`, `market`, `collect`)
- [x] Soul-Forged Living Relic Weapons (`soulforge`, `relic` Tier 1–10 scaling & perks) & Mounts / Fast-Travel Stables (`stable`, `mount`, `dismount`)
- [x] Safe PvP Arena Duels, Champion Leaderboard & Spectator Parimutuel Wagering (`duel`, `arena`, `wager`)
- [x] Clans, Private Clan Halls & Custom Stat-Budgeted Clan Equipment with Visual Web Client Designer (`clan`, `ctell`, `public/js/clanModal.js`)
- [x] Boss Special Combat Abilities & Enrage Mechanics (`FIRE_BREATH`, `FROST_NOVA`, `LIFE_DRAIN`, `SUMMON_ADDS`, `ENRAGE_50`)
- [x] 18-Zone World Expansion Seeder (`npm run db:expand` — 990 interconnected rooms, 180 items, ~880 mob spawns across Levels 1–50)
- [x] Quality-of-Life & Infrastructure: `Vitest` Automated Test Suite (`npm test`), Automatic Output Pager (`[More — Enter/q]`), Color-Aware `sprintf` (`ClientSession.sendLine`), Item Stacking (`groupItemsForDisplay`), Canonical 16-Slot `eq`, `PlayerUtils` shared helpers, `LootGenerator` extraction, Multi-Count Commands (`paragon`/`train`/`practice`/`invest`/`buy`), & Classic MUD Commands (`consider`, `exits`, `compare`, `emote`, `shout`, `sleep`/`wake`, `areas`)
- [x] Raise level cap to `MAX_PLAYER_LEVEL = 100` (`src/world/Constants.ts`), enforce non-repeating 4-class `remort` cycles with exponential XP scaling, add `retier` Prestige Tiers (permanent skill lock-in + `-5` levels/Tier on spell & equipment requirements), & add 34 High-Tier Abilities (`src/combat/HighTierAbilities.ts`)
- [x] Build Endgame & Re-Tier World Expansion Seeder (`src/db/seedHighTierWorld.ts` / `npm run db:expand:endgame` — 15 zones, 825 rooms, 150 items & ~735 mobs spanning Levels 50–100) + `npm run db:reset:all`
- [x] Add Equipment Set inspection commands (`SetCommands.ts`: `sets` & `setinfo <setName>`) and fix `setName` hydration & `syncEquipmentSetsFromWorld` on startup
- [x] Cap Web Client `#terminal` scrollback buffer (`MAX_TERMINAL_CHUNKS = 500`) and support `;` semicolon command chaining in `ClientSession.enqueueCommand`
- [x] Add Immortal Bestowable Timed Boons (`BoonManager.ts`, `BoonCommands.ts`: `bestow <all|player> <boon|all|clear> [minutes]` & `boons`)
- [x] Add `questfinder` (`qfind`, `findquests`) command to discover available and upcoming quests across all zones with giver NPC and room locations (`src/commands/QuestFinderCommands.ts` & `tests/questFinder.test.ts`)
- [x] Auto-generate 66 Patrol & Boss Bounty quests across all 33 expansion zones (Levels 1–100) via `src/db/seedExpansionQuests.ts` (`npm run db:expand:quests`)
- [x] Add `maxWorld` & `maxRoom` spawn limit enforcement for mobs and floor items on zone reset (`src/db/schema.ts`, `src/world/World.ts` `resetWorld()`, & `tests/spawnLimits.test.ts`)
- [x] Add 7 new playable classes (`PALADIN`, `NECROMANCER`, `RANGER`, `MONK`, `WIZARD`, `SHAMAN`, `DRUID`) with full Level 1–100 abilities (`NewClassAbilities.ts`), 4-distinct-classes-per-Tier `remort`/`retier` cycles, and Wizard Vancian Spellbook memorization (`characterSpellbook`, `SpellbookCommands.ts`: `spellbook`, `scribe`, `memorize`, `forget` + `tests/newClassesAndSpellbook.test.ts`)
- [x] Add Monk martial-arts combat mechanics (`CombatManager.ts`: unarmed fist `damageDice` scaling up to `11d12+69` at `MAX_PLAYER_LEVEL`, 1–10 attacks per round every 10 levels for fists/staves, and 1-attack / -50% damage stance penalty for non-staff weapons + `tests/monkCombat.test.ts`)
- [x] Add Immortal Admin Log Channel (`AdminLogManager.ts`, `AdminLogCommands.ts`: `adminlog [on|off|status|tail|filter]` streaming `SYSTEM`, `COMBAT`, `BOSS`, `ECONOMY`, `PROGRESSION`, `SECURITY`, and `AI` tick/world events + `tests/adminLog.test.ts`)
- [x] Support `get all.<item>` and `drop all.<item>` keyword bulk filters and restrict `wear all` to only equip items into empty equipment slots (`src/commands/InventoryCommands.ts` & `tests/inventoryAllFilters.test.ts`)
- [x] Replace full-table reset scans with an in-memory Zone-Indexed Spawn Registry (`World.spawnsByZone`, per-zone `resetIntervalMinutes` timers via `resetDueZones()`, `zreset [zoneId]`, and live instance sync on `medit`/`oedit` save via `onMobPrototypeUpdated`/`onItemPrototypeUpdated`)
- [x] Consolidate procedural zone generation (`seedExpandedWorld.ts` & `seedHighTierWorld.ts`) into shared `src/db/ZoneSeederBuilder.ts` (`seedProceduralZone`) with built-in `maxWorld` & `maxRoom` spawn limits and extract shared `AbilityHelpers.ts` & `PlayerUtils` factories
- [x] Add Web Client Triggers & JavaScript Scripting Engine (`public/js/triggers.js` with plain-text/Regex matching, `$1`–`$4` capture groups, `send()`/`echo()` JS actions, loop cooldown protection, `localStorage` persistence, and `#hotbar` client/MUD button grouping in `public/index.html`)
- [x] Add `wizhelp [filter]` command listing primary Immortal/Builder commands without aliases (`src/commands/CommandRegistry.ts` & `tests/wizhelp.test.ts`)
- [x] Migrate all mob & item spawn points exclusively onto the `roomSpawns` PostgreSQL table (`RoomSpawnSubMenuState` in `redit` Option `8`, `World.spawnsByZone`, `medit`/`mclone`, `WebSocketServer`, `AuditLogger`, `seed.ts`, `importArea.ts`, and `ZoneSeederBuilder.ts`)
- [x] Add `mobcounts [zoneId]` (`mcounts`, `zcounts`) builder command listing all mobs in the current zone with spawn point counts, per-room max, per-zone total, and currently live counts (`src/commands/MobCountsCommands.ts` & `tests/mobCounts.test.ts`)
- [x] Add `exportchar [playerName]` (`charexport`, `seedexport`) admin command exporting a player's full character, gear, stats, skills, and progression to `src/db/exports/<name>_seed.ts` for database re-seeding (`src/commands/CharExportCommands.ts` & `tests/charExport.test.ts`)
- [x] Implement Persistent Hired AI NPC Mercenaries (`characterMercenaries`, `mercenaryEquipment`, `MercenaryManager.ts`, `MercenaryCommands.ts`: `hire <tank|healer|dps> [level]`, `merc [status|summon|dismiss|equip|unequip|eq|rename]`, 70/30 combat XP split, `-1 level` + Barracks recall on death, and per-instance `mercedit <playerName> <role>` OLC editor + `tests/mercenaries.test.ts`)
- [x] Deduplicate room movement, paired equipment slot resolution, and tier-adjusted item `minLevel` checks into shared helpers (`movePlayerToRoom`, `resolveWearSlot`, `getEffectiveItemMinLevel` in `src/world/PlayerUtils.ts`) reused across `CommandRegistry.ts`, `InventoryCommands.ts`, and `MercenaryCommands.ts`
- [x] Extract command registration barrel (`src/commands/index.ts` exporting `registerAllCoreCommands` & `registerAllRouterCommands`) to declutter `src/commands/CommandRegistry.ts`
- [x] Upgrade GMCP telemetry to full IRE/Mudlet/MushClient standards compliance (`TelnetNegotiator.ts` handling `Core.Hello`, `Core.Supports.Set/Add/Remove`, and `Core.Ping`; `ClientSession.supportsGmcpPackage`; `GmcpEmitter.ts` emitting `Char.Base`, `Char.Status`, `Char.Items.List`, `Comm.Channel.Text`, and `Char.Vitals` mercenary state)
- [x] Add Monk Martial Arts Stances (`MonkStances.ts`, `StanceCommands.ts`: `stance <mantis|crane|tiger|dragon|none>` mapping to `PIERCE`, `SLASH`, `BLUDGEON`, and `FORCE` damage types with `WEAK_<TYPE>` / `RES_<TYPE>` support) and Off-Hand Dual-Wielding (`second <weapon>` slot for `WARRIOR`, `ROGUE`, `RANGER`, `PALADIN` + `tests/monkStancesAndDualWield.test.ts`)
- [x] Upgrade Web Client Triggers & JavaScript Scripting Engine (`public/js/triggers.js`: exposed `mud` API with live GMCP vitals/room/mercenary telemetry, persistent `mud.vars`, `mud.delay()`, `mud.beep()`, `mud.echo(msg, color)`, and 5 built-in showcase script presets)
- [x] Implement NPC Faction Reputation, Dynamic KOS/Vendor Standing & Rivalries (`characterFactions`, `FactionManager.ts`, `FactionCommands.ts`: `reputation [factionKey]`, automatic rival spillover on kills, dynamic KOS aggro & Exalted aggro immunity in `NpcAiManager.ts`, vendor refusal & price multipliers in `ShopCommands.ts` + `tests/factionReputation.test.ts`)
- [x] Implement NPC Faction Reputation, Dynamic KOS/Vendor Standing & Rivalries (`characterFactions`, `FactionManager.ts`, `FactionCommands.ts`: `reputation [factionKey]`, automatic rival spillover on kills & quest turn-ins in `QuestCommands.ts`, dynamic KOS aggro & Exalted aggro immunity in `NpcAiManager.ts`, vendor refusal & price multipliers in `ShopCommands.ts`, `medit` Option `12) Faction Affiliation` + `tests/factionReputation.test.ts`)
- [x] Add Level 108–115 Mythic Endgame Zone _The Astral Throne of Eternity_ (`src/db/seedLevel110Zone.ts` hooked via `apex16` in `seedHighTierWorld.ts` — 55 rooms, Level 108–115 mobs & boss _Chronarch Vael'thar_, 6-piece `EternityAscendant` set, and 18 rare-load items covering all 17 equipment slots)
- [x] Implement Multi-Wing Endgame Raids with Weekly Lockouts, Interruptible Boss Casts & Raid Set Tokens (`RaidManager.ts`, `RaidCommands.ts`: `raid [list|enter|leave|tokens|redeem]`, `interrupt`, 3 instanced 3-boss raid wings `void_vault`, `shattered_sun`, `astral_core`, and `tests/endgameRaids.test.ts`)
- [x] Migrate Endgame Raid Wings into PostgreSQL (`raidWings` table, `src/db/seedRaids.ts` / `npm run db:seed:raids`, `World.raidWings` hydration, and OasisOLC `raidedit <wingKey>` + `RaidBossEditSubMenuState` editor)
- [x] Upgrade Web Client Tactical Sidebar (`public/index.html`, `public/js/hud.js`) with live GMCP Active Mercenary Vitals (`#merc-card`), Combat Target HP% + `Interrupt`/`Flee` action buttons, and real-time `Char.Status` Attributes/AC/Hitroll/Damroll & `NL` XP grid (`#stats-card`)
- [x] Broadcast real-time GMCP `Room.Info` updates (`GmcpEmitter.emitRoomInfo` & `broadcastRoomInfo`) on mob deaths (`CombatManager.ts`), NPC wandering (`NpcAiManager.ts`), and player room transitions (`PlayerUtils.ts`) so Web Client NPC/item/player lists update live without requiring `look`
- [x] Restore zone doors to their default `CLOSED` / `LOCKED` state on periodic and admin `zreset` zone resets (`World.defaultRoomDoorFlags` + `World.resetZone()` + `tests/zoneResetDoors.test.ts`)
- [x] Add `resets` (`resetlist`) builder command in `src/commands/OlcCommands.ts` displaying all zone mob spawns, `[E]` equipped & `[I]` inventory item load rates, `[O]` ground object spawns, and `[D]` door reset states
- [x] Add OasisOLC `shopedit <mobTemplateId>` (`src/states/ShopEditState.ts`, `OlcCommands.ts`) for live shopkeeper stock management, buy/sell price multipliers (`SHOP_BUY_<pct>` / `SHOP_SELL_<pct>`), and operating hours (`SHOP_HOURS_<open>_<close>`)
- [x] Add OasisOLC `helpedit <topic|create <newTopic>>`, `helpdel <topic>`, and `helpimport [overwrite]` converter (`helpEntries` table, `src/states/HelpEditState.ts`, `World.helpEntries` cache, and live DB-first lookup in `CommandRegistry.ts` `help`)
- [x] Add OasisOLC `socialedit <verb|create <newVerb>>`, `socialdel <verb>`, `socialimport`, and player `socials` command (`socials` table, `SocialManager.ts` with default Diku/ROM socials, `SocialEditState.ts`, and `CommandRegistry.ts` fallback execution)
- [x] Add OasisOLC `factionedit <KEY|create <NEW_KEY>>`, `factiondel <KEY>`, and `factionimport` (`factions` table, `src/states/FactionEditState.ts`, `World.factions` cache, and live DB-merged diplomacy in `FactionManager.ts` & `FactionCommands.ts`)
- [x] Implement Endless Astral Spire Challenge (`EndlessTowerManager.ts`, `TowerCommands.ts`: `tower [start|leave|loot|roll|pass|shop|redeem]`, auto-advancing floors with escalating mobs & every-5th-floor bosses, post-climb group loot roll queue, Tower Tokens, full 17-slot floor-scaled `AstralSpire` set gear + 16-piece capstone set bonus + `tests/endlessTower.test.ts`)
- [x] Implement reactive & sustain combat affects (`FIRESHIELD` 25% melee fire reflection, `ICESHIELD` 10% melee mitigation + 20% frost reflection, and `REGENERATION` per-round HP restore) in `CombatManager.ts` alongside castable class spells `fireshield`, `iceshield`, and `regeneration` in `Skills.ts`
- [x] Optimize `GameEngine.ts` hot-path pulse loop: eliminate per-round PostgreSQL `ClanManager.getClanDesigns()` queries & heavy modal GMCP serialization from `sendPrompt()` (split into `sendFullUiSync()` + synchronous `sendPrompt()`), add re-entrancy guard `isPulsing`, and optimize corpse decay to skip empty rooms with in-place backward `splice`
- [x] Optimize `NpcAiManager.processAiTick` hot-path: skip empty rooms (`room.mobs.size === 0`), bypass `ASSIST` & `AGGRESSIVE`/`KOS` checks when `room.players.size === 0`, reuse per-room player/mob snapshots, guard `GmcpEmitter.broadcastRoomInfo` to occupied rooms only, and prune expired `nextWanderAt` entries
- [x] Optimize `CombatManager.ts` hot-path & fix solo-kill progression bug: hoist per-round Rift boons & Relic perks out of the multi-swing attack loop, restrict mob retaliation to `activeCombatRooms` (`O(active rooms)` instead of `O(1,912 rooms)`), eliminate `cleaving_arc` array allocations, and move `FactionManager.onMobKilled`, `RaidManager.onRaidBossKilled`, and `EndlessTowerManager.onMobKilledInTower` outside `if (activeMerc)` so solo kills advance raids, towers, and faction standings
- [x] Add 200ms per-tick `WeakMap` memoization (`ItemStats.bonusCache` + `invalidateCache`) to `ItemStats.getBonuses()`, eliminating ~93% of redundant equipment/set/affect/talent stat recalculations during combat rounds and GMCP prompt updates
- [x] Upgrade OLC multiline editor (`src/states/MenuOlcBase.ts`) with CircleMUD/DGScripts dot-commands: `.l`/`.s` numbered listing, `.d [#|#-#]` single/range line deletion, `.i <#> <text>` line insertion, `.r <#> <old> => <new>` inline replacement, and `.f` auto-indentation formatter
- [x] Expand QuickJS Scripting Engine with DGScripts triggers & capabilities (`ON_RANDOM`, `ON_HOUR`, `ON_COMMAND`, `ON_GIVE`, `ON_DROP`, scoped `ctx.getVar`/`ctx.setVar`, server-wide `ctx.getGlobalVar`/`ctx.setGlobalVar`, `ctx.spawnItem`, and pulse-queued `ctx.delay(ms, code)` in `ScriptRunner.ts`, `GameEngine.ts`, `CommandRegistry.ts`, `InventoryCommands.ts`, and `ScriptEditState.ts`)
- [x] Add Visual QuickJS & DGScripts Editor Modal (`{ } Scripts`) to `public/builder.html` and `src/network/BuilderApiHandler.ts` (`GET/POST/PUT/DELETE /api/builder/scripts`) with real-time syntax highlighting for JavaScript and custom `ctx.*` sandbox properties/methods, 1-click `ctx.*` snippet chips, `Tab` indentation, and one-click code formatting
- [x] Expand QuickJS & DGScripts sandbox with combat, movement, door-locking, dice, quest, faction, and movement/equipment triggers (`ctx.mobAttack`, `ctx.mobMove`, `ctx.damageMob`, `ctx.healMob`, `ctx.lockExit`, `ctx.roll`, `ctx.hasQuest`, `ctx.startQuest`, `ctx.completeQuest`, `ctx.getRep`, `ctx.addRep`, `ON_LEAVE`, `ON_EQUIP`, `ON_REMOVE`) plus Visual Script Editor starter templates & live `Test Syntax` validation
- [x] Optimize `ScriptRunner.ts` & `GameEngine.ts` hot-paths: pre-index `world.activeScripts` (`O(1)` lookup by `trigger:targetType:targetTemplateId`), reuse a pooled QuickJS WASM runtime across script executions, restrict `ON_RANDOM` mob script checks to player-occupied rooms, and skip redundant `sendFullUiSync` GMCP/DB queries during movement and chat commands
- [x] Seed 6 spread-out regional frontier zones (`src/db/seedRegionalFrontierZones.ts` — 330 new rooms across Whispering Fen, Sunscorch Badlands, Frostfang Glacier, Thunderpeak Citadel, Sunken Abyssal Trench, and Cinderforge Caldera linked across distinct world zones) and implement dynamic BFS pathfinding `runto` (`src/commands/RunToCommands.ts` + `tests/runToAndRegionalZones.test.ts`)
- [x] Add builder/admin `vstat <mob|obj|item|room> <id>` inspection command in `src/commands/AdminCommands.ts` to view prototype fields, item properties, AI flags, shop stock, and live world spawn counts
- [x] Centralize hard-coded flag registries (`ROOM_FLAGS`, `DOOR_FLAGS`, `MOB_BEHAVIOR_FLAGS`, `WEAK_FLAGS`, `RESIST_FLAGS`, `ITEM_TYPES`, `WEAR_SLOTS`, `ITEM_BEHAVIOR_FLAGS`) in `src/world/FlagCatalog.ts`, enforce them in `OlcEntityStates.ts` & `GET /api/builder/flags`, and add dynamic script-only `TAG_*` support (`ctx.hasTag`, `ctx.addTag`, `ctx.removeTag`) across rooms, mobs, and items
- [x] Implement Item-Level Risk-Reward Enchanting, Gem Socketing & `0.5%` Global Auto-Looted Gem Drops (`src/world/GemAndEnchantSystem.ts`, `enchant`, `punchsocket`, `socket`, `unsocket` in `ProfessionCommands.ts`, `LootGenerator.ts`, `ItemStats.ts`, and `tests/enchantAndSockets.test.ts`)
- [x] Implement Bounty Board & Player-Placed Hit Contracts (`bounties` table in `schema.ts`, `BountyManager.ts`, `BountyCommands.ts`, automatic PvP & mob-kill bounty payouts in `CombatManager.ts` & `ArenaCommands.ts`, and `tests/bountyBoard.test.ts`)
- [x] Implement Dynamic World Events & Rotating Invasions (`src/world/WorldEventManager.ts`, `src/commands/WorldEventCommands.ts`, 2-wave invasion spawning + Commander bosses, zone XP/gold modifiers in `CombatManager.ts`, 1-minute scheduler in `GameEngine.ts`, and `tests/worldEvents.test.ts`)
- [x] Overhaul crafting into a World of Warcraft-style Profession System (`src/world/ProfessionCatalog.ts`, `src/commands/ProfessionCommands.ts`: up to 2 Primary Professions + unlimited Secondary Professions `Cooking`, `First Aid`, `Fishing`; `1-450` Apprentice-to-Grand Master ranks; `[Orange]`/`[Yellow]`/`[Green]`/`[Gray]` skill-up difficulty; `mine`, `herb`, `skin`, `fish`, `cook`, `bandage`, `craft`, and `tests/wowProfessions.test.ts`)
- [x] Add visible, terrain-matched Mining ore veins & Herbalism herb nodes (`src/world/ResourceNodeManager.ts`, `NODE_MINE`/`NODE_HERB` in `FlagCatalog.ts`, visible ground node items with 3-minute respawn cooldowns, and room node verification in `mine` & `herb`)
- [x] Expand Blacksmithing into a complete 14-tier 1–450 recipe progression (`bs_bronze_longsword` through `bs_abyssal_worldbreaker` in `src/world/ProfessionCatalog.ts`) with overlapping Orange/Yellow/Green/Gray brackets every 25–35 skill points
- [x] Expand Alchemy, Jewelcrafting, Leatherworking, Tailoring, and Engineering into full 1–450 recipe progressions (`src/world/ProfessionCatalog.ts`) with overlapping Orange/Yellow/Green/Gray brackets across all skill ranks
- [x] Add ultra-rare `1.5%` Boss/Raid schematic drops (`bossDropOnly` Mythic Skill 425–450 recipes across all 6 crafting professions in `src/world/ProfessionCatalog.ts`, auto-looted boss scroll drops in `src/combat/LootGenerator.ts`, and `learn <scroll>` in `src/commands/ProfessionCommands.ts`)
- [x] Implement Class Order Halls, Order Champions & Passive Mission Table (`src/world/ClassOrderManager.ts`, `src/commands/ClassOrderCommands.ts`: `champions`, `missions`, `dispatch`, `missions claim`) and Saved 16-Slot Equipment Loadouts (`src/commands/GearsetCommands.ts`: `gearset save`, `gearset equip`, `gearset list`, `gearset delete`, plus `tests/orderHallAndGearsets.test.ts`)
- [x] Implement Account-Wide Appearance Wardrobe & Transmogrification (`accounts.unlockedAppearances` in `src/db/schema.ts`, `src/world/WardrobeManager.ts` curated Look-and-Feel styles + generic slot defaults, `oedit` Option `13) Look & Feel Style`, `src/commands/TransmogCommands.ts`: `wardrobe`, `transmog`, `transmog clear`, and `tests/wardrobe.test.ts`)

* **Tooling & Diagnostics:** `tsx` for dev/seed execution, `Vitest` (`tests/*.test.ts`), `Biome` (`biome.json`, `npm run lint` / `npm run lint:fix`), `Knip` (`knip.json`, `npm run knip`), and strict TypeScript Compiler Diagnostics (`npm run typecheck`, unified via `npm run check`)

### Upcoming Feature Ideas

- [ ] **Monster Taming & Evolving Combat Pets** (`characterPets` table, `tame`, `pet`, `order <attack|guard|stay>`)
- [ ] **Ambient Traps, Detection & Rogue Disarming** (`TRAP_*` room/door/chest flags, `disarm`)
- [ ] **Moon Phases & Zodiac Shrine Blessings** (`AtmosphereManager` lunar cycle, `stargaze`, `pray`)
- [ ] **Automated Elimination Bracket Tournaments** (`tournament create/join/start` in `ArenaManager`)
- [ ] Add OasisOLC `mountedit <mountKey>` (PostgreSQL-backed Mounts, Stables & Travel Perks Editor)
