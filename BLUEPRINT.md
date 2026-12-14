# Project Blueprint: TypeScript Hack-and-Slash MUD

## 1. Stack & Core Conventions
* **Runtime & ESM:** Node.js + TypeScript (`tsx` dev runner). `tsconfig.json` uses `"module": "NodeNext"` — **all relative imports in `src/` MUST use `.js` extensions**.
* **Database:** PostgreSQL + **Drizzle ORM** (`drizzle-orm`, `pg`, `drizzle-kit`) at `127.0.0.1:5432/mud_db`.
* **Networking:** Dual Telnet (`TELNET_PORT=4000`) + WebSocket (`WS_PORT=8080`) + HTTP Web Terminal & Builder (`WEB_PORT=3000`) unified via `ClientSession`.
* **Color Codes:** ROM brace tags (`{r`/`{R`, `{g`/`{G`, `{y`/`{Y`, `{b`/`{B`, `{c`/`{C`, `{m`/`{M`, `{w`/`{W`, `{x` reset).
* **Level Cap:** `MAX_PLAYER_LEVEL = 50`.
* **Automated Testing:** `Vitest` (`vitest.config.ts`, `tests/*.test.ts`, `npm test`) — every new system or command includes unit/integration regression tests.

---

## 2. Database Schema (`src/db/schema.ts`)
* `accounts`: `id`, `username`, `passwordHash`, `role` (`PLAYER` | `BUILDER` | `ADMIN`), `isBanned`, `createdAt`
* `characters`: `id`, `accountId`, `name`, `characterClass` (`varchar(16)`), `level`, `exp`, `talentPoints`, `ascensionExp`, `paragonMight`, `paragonArcana`, `paragonFortune`, `trains`, `practices`, `gold`, `bankGold`, `hp`/`maxHp`, `mana`/`maxMana`, `moves`/`maxMoves`, `stats` (`str,dex,con,int,wis`), `roomId`, `flags` (`Record<string, boolean | number | string | string[]>`), `updatedAt`
* `characterBestiary`: `id`, `characterId`, `mobTemplateId`, `killCount`, `updatedAt` (unique index on `(characterId, mobTemplateId)`)
* `characterAliases`: `id`, `characterId`, `aliasName`, `expansion` (unique index on `(characterId, aliasName)`)
* `characterMentorships`: `id`, `mentorCharacterId`, `apprenticeCharacterId`, `status` (`ACTIVE` | `GRADUATED`), `createdAt`, `graduatedAt`
* `characterTalents`: `id`, `characterId`, `nodeKey`, `rank` (unique index on `(characterId, nodeKey)`)
* `characterKeyring`: `id`, `characterId`, `keyTemplateId`, `obtainedAt` (unique index on `(characterId, keyTemplateId)`)
* `characterProfessions`: `characterId` (PK), `profession` (`BLACKSMITHING` | `ENCHANTING` | `ALCHEMY` | `ARTIFICING`), `level` (1–100), `exp`, `joinedAt`
* `characterMaterials`: `id`, `characterId`, `materialKey`, `quantity` (unique index on `(characterId, materialKey)`)
* `characterKnownRecipes`: `id`, `characterId`, `recipeKey`, `learnedAt` (unique index on `(characterId, recipeKey)`)
* `workOrders`: `id`, `requesterCharacterId`, `requesterName`, `profession`, `recipeKey`, `goldFee`, `itemPayload`, `status` (`OPEN` | `COMPLETED`), `crafterName`, `createdAt`, `completedAt`
* `duelRecords`: `characterId` (PK), `characterName`, `wins`, `losses`, `goldWon`, `updatedAt`
* `characterRelics`: `characterId` (PK), `weaponName`, `baseTemplateId`, `level` (1–10), `exp`, `perkPoints`, `unlockedPerks`, `createdAt`
* `characterMounts`: `id`, `characterId`, `mountKey`, `customName`, `isMounted`, `obtainedAt` (unique index on `(characterId, mountKey)`)
* `clans`: `id`, `name`, `tag`, `leaderCharacterId`, `treasuryGold`, `motd`, `createdAt`
* `clanMembers`: `characterId` (PK), `clanId`, `rank` (`LEADER` | `OFFICER` | `MEMBER`), `joinedAt`
* `clanEquipmentDesigns`: `id`, `clanId`, `keywords`, `shortDesc`, `longDesc`, `itemType` (`WEAPON` | `ARMOR`), `wearSlot`, `minLevel`, `goldCost`, `properties`, `createdAt`
* `characterSkills`: `id`, `characterId`, `skillName`, `proficiency` (unique index on `(characterId, skillName)`)
* `characterSkillEvolutions`: `id`, `characterId`, `skillName`, `evolvedAt` (unique index on `(characterId, skillName)`)
* `zones`: `id`, `name`, `resetIntervalMinutes`, `minLevel`, `maxLevel`
* `dungeonTemplates`: `id`, `name`, `dungeonType` (`DUNGEON` | `RAID`), `minLevel`, `maxLevel`, `maxPlayers`, `scaleToParty`, `generationMode` (`DYNAMIC` | `HANDCRAFTED`), `roomCount`, `startRoomId`, `endRoomId`, `trashMobIds`, `bossMobId`, `cooldownMinutes`
* `characterDungeonLockouts`: `id`, `characterId`, `dungeonTemplateId`, `expiresAt` (unique index on `(characterId, dungeonTemplateId)`)
* `roomTemplates`: `id`, `zoneId`, `title`, `description`, `exits` (`Record<dir, { targetRoomId, doorFlags?, keyItemId? }>`), `flags` (`SAFE`, `NO_MOB`, `DARK`, `INDOORS`, `INN`, `BANK`, `MARKET`, `FORGE`, `ALCHEMY`, `RECALL`, `FOR_SALE`, `PRICE_<n>`, `GATHER_<itemId>`)
* `mobTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `level`, `maxHp`, `damageDice`, `expReward`, `goldReward`, `aiFlags` (`SENTINEL`, `WANDER`, `AGGRESSIVE`, `ASSIST`, `SHOPKEEPER`, `GUILDMASTER`, `SHOP_<itemId>`, `LOOT_<itemId>_<chance>`, `WEAK_<ELEMENT>`, `RES_<ELEMENT>`), `spawnRoomId`
* `itemTemplates`: `id`, `zoneId`, `keywords`, `shortDesc`, `longDesc`, `itemType` (`WEAPON` | `ARMOR` | `CONSUMABLE` | `CONTAINER` | `KEY` | `MISC`), `wearSlot`, `setName`, `properties` (`damageDice`, `ac`, `hitroll`, `damroll`, `str/dex/con/int/wis`, `maxHp`, `maxMana`, `healHp`, `healMana`, `capacity`, `keyId`, `value`, `minLevel`, `bindOnEquip`, `bound`, `wearAffects`, `wearSpell`, `procSpell`, `procChance`)
* `equipmentSets`: `id`, `name`, `displayName`, `tiers` (`[{ piecesRequired, ac?, hitroll?, damroll?, str?, dex?, con?, int?, wis?, maxHp?, maxMana?, affects? }]`)
* `serverFeatures`: `key` (PK), `enabled`, `description`, `updatedBy`, `updatedAt`
* `riftLeaderboard`: `id`, `characterId`, `characterName`, `characterClass`, `remortTier`, `deepestFloor`, `clearTimeSeconds`, `achievedAt`
* `itemInstances`: `id`, `templateId`, `ownerCharacterId`, `containerInstanceId`, `equippedSlot`, `customName`, `overrides`
* `quests`: `id`, `name`, `giverMobId`, `minLevel`, `questType` (`KILL_MOB` | `COLLECT_ITEM` | `VISIT_ROOM`), `targetId`, `targetCount`, `introText`, `progressText`, `completeText`, `expReward`, `goldReward`, `itemRewardId`
* `recipes`: `id`, `name`, `stationFlag`, `minLevel`, `ingredients` (`[{ itemTemplateId, count }]`), `resultItemId`, `resultCount`
* `playerHouses` (`id`, `roomId`, `ownerCharacterId`, `guests`), `storageItems` (`id`, `ownerCharacterId`, `templateId`, `customName`, `overrides`), `marketListings` (`id`, `sellerCharacterId`, `sellerName`, `templateId`, `customName`, `overrides`, `price`, `status`, `createdAt`), `notes` (`id`, `boardName`, `authorName`, `subject`, `body`, `createdAt`), `playerMail` (`id`, `recipientCharacterId`, `senderName`, `subject`, `body`, `isRead`, `createdAt`), `auditLogs` (`id`, `actorName`, `actorRole`, `category`, `action`, `targetType`, `targetId`, `summary`, `beforeSnapshot`, `afterSnapshot`, `revertedAt`, `createdAt`), `scripts` (`id`, `name`, `trigger`, `condition`, `code`, `targetType`, `targetTemplateId`, `isActive`)

---

## 3. Implemented Modules & API Contracts

### Database & Importers (`src/db/`, `src/importers/`)
* `src/db/index.ts`: Exports `db`, `pool`.
* `src/db/PlayerPersistence.ts`: `PlayerPersistence.savePlayer(player)` (syncs character stats/class/gold/bankGold/trains/practices/talents, `itemInstances`, `characterBestiary`, `characterAliases`, `characterTalents`, `characterKeyring`, `characterSkills`, `characterProfessions`, `characterMaterials`, and `characterKnownRecipes`).
* `src/db/seed.ts`, `seedWorldData.ts`, `seedCatalogData.ts`: `npm run db:seed [-- --fresh]` — populates 4 zones (*Grand City of Midgaard*, *The Whispering Woods*, *Sunken Catacombs of Malakor*, *Dragonspire Peaks & Obsidian Citadel*), 42 rooms, 22 mobs with explicit `LOOT_*` drop tables, 22 items, 4 quests, 4 recipes, plus `admin`/`admin123` (Aurelius, Lvl 50 Mage) and `player`/`player123` (Roland, Lvl 1 Warrior + Mordist, Lvl 50 Cleric endgame tester).
* `src/importers/` & `src/db/importArea.ts`: `npm run db:import -- <file>` with `DikuRomParser` (`.are`) and `CircleMudParser` (`.wld/.mob/.obj/.zon`).
* `src/db/AuditLogger.ts`: `AuditLogger.log(entry)`, `getRecent(limit)`, `revert(auditId, revertedBy, world)` — logs all admin commands and OLC edits/deletions with JSON snapshots and restores `beforeSnapshot` state to PostgreSQL and live `World` cache.

### Networking & Web Interfaces (`src/network/`, `public/`)
* `AnsiFormatter.ts`: `AnsiFormatter.format(text, enableColor?)`
* `ClientSession.ts`: `id`, `protocol`, `commandQueue`, `accountId`, `characterId`, `terminalWidth`, `terminalHeight`, `clientName`, `gmcpEnabled`, `isQuietMode`, `missedMessages`, `send(text, bypassQuiet?)`, `sendLine(text, bypassQuiet?)`, `readAndClearMissed()`, `setEcho(bool)`, `sendGmcp(pkg, data)`, `disconnect()`
* `TelnetServer.ts` & `TelnetNegotiator.ts`: Handles IAC `NAWS`, `TTYPE`, `SGA`, `ECHO` masking, `GMCP` (opt `201`), and `MSDP` (opt `69`).
* `WebSocketServer.ts`, `WebClientServer.ts`, `public/index.html`, `public/styles.css` & `public/js/*` (`ansi.js`, `hud.js`, `modals.js`, `chat.js`, `app.js`): Modular ES-module browser client (`http://localhost:3000`) serving static assets with strict MIME types and forwarding `\x00GMCP:` telemetry frames for live SVG minimap, scroll-locked room entity panels, combat target HP bar, interactive SVG Talent Constellation modal, Spellbook & Macro Alias Manager modal (`Char.Abilities`), dedicated Chat Dock tabs (`All`, `Group`, `Tells`, `Gossip/OOC`), and Web Audio API sound alerts.
* `BuilderApiHandler.ts` & `public/builder.html`: Basic-Auth REST API (`/api/builder/world`, rooms, zones, mobs, items) and visual drag-and-drop world builder (`http://localhost:3000/builder.html`).
* `AdminApiHandler.ts` & `public/admin.html`: Basic-Auth `ADMIN` REST API (`/api/admin/status`, `/announce`, `/reload`, `/player-action`, `/account-action`) and live server/player monitor dashboard (`http://localhost:3000/admin.html`).
### World, Items, Combat & Engine (`src/world/`, `src/combat/`, `src/engine/`)
* `ItemStats.ts`, `EquipmentSets.ts` & `ItemStacker.ts`: `groupItemsForDisplay` (stacks identical inventory, container, and room items as `(N) <item>`),
 16 slots (`LIGHT`, `HEAD`, `NECK`, `BODY`, `BACK`, `WAIST`, `ARMS`, `HANDS`, `WRIST_L/R`, `FINGER_L/R`, `LEGS`, `FEET`, `WIELD`, `SHIELD`), stat/AC aggregator, tiered equipment set bonuses (`DragonPower`, `DwarfsMight`, `Archmage`, `Shadowstalker`, plus dynamic custom sets via `itemTemplates.setName`), wear-on & timed affects (`sanctuary`, `haste`, `infravision`, `detect invis`, `fly`), zero-mana/zero-lag weapon procs (`magic missile`, `fireball`, `lightning bolt`, `life drain`, `smite` at 1–75% frequency).
* `CombatManager.ts`: `getExpForNextLevel(level)` (`level^2 * 75 + level * 25` curve), `rollDice()`, `getPlayerArmorClass()`, `getAttackCount(player)` (Warriors scale 1–5 attacks; non-Warriors cap at 2 base attacks and scale up to 5 when hasted), `tryDodgeOrParry(player, mob)` (scaled by `dodge`/`parry` proficiency), `isImmortal(player)` (default staff immortality unless `godmode` toggled off), `processCombatRound()` (includes party `autoassist`, Rift Boons, and Talent crit/lifesteal/mitigation), `handleMobDeath()` (rolls per-mob `LOOT_<itemId>_<chance>` drop tables exclusively, scales `[Ascended Lvl X]` drops in scaled dungeons, strips duplicate keyring keys, drops reagents & rare Boss Schematic Scrolls, creates decaying 3-min `CONTAINER` corpses with safe multi-kill `autosac`, awards max-level Ascension XP, and triggers `DungeonManager.onMobKilled`, `RiftManager.onMobKilled`, `QuestTracker.onMobKilled`, `BestiaryTracker.recordKill`, and `ON_DEATH`).
* `Skills.ts`, `Affects.ts`, `Talents.ts`, `AscensionSinks.ts` & `ArenaManager.ts`: `AffectManager` (`affects (aff)`), `TalentManager` (`TALENT_NODES`), `AscensionManager` (`SKILL_EVOLUTIONS` + `paragon`), `ArenaManager` (zero-loss PvP duels, parimutuel spectator betting pools, and `duelRecords` leaderboard), `CLASS_CONFIG` + abilities per class.
* `Entities.ts`, `Room.ts`, `World.ts`, `Races.ts`, `RiftGenerator.ts`, `DungeonManager.ts`, `ProfessionCatalog.ts`, `RelicManager.ts`, `MountCatalog.ts`, `ClanManager.ts`:
* `ScriptRunner.ts`: `ScriptRunner.trigger()` & `runScript()` — WebAssembly `quickjs-emscripten` sandbox (`15ms` timeout, `2MB` limit) exposing `ctx` (`say`, `echo`, `sendToPlayer`, `damagePlayer`, `healPlayer`, `giveGold`, `giveItem`, `spawnMob`, `getFlag`, `setFlag`).
* `GameEngine.ts`, `NpcAiManager.ts`, `RegenManager.ts`, `AtmosphereManager.ts`, `FeatureFlags.ts`: `FeatureFlags` (`load`, `isEnabled`, `setEnabled`, `getAll` — DB-backed + `DISABLE_<KEY>` `.env` overrides), 250ms pulse loop draining commands (`waitTicks`), 2s combat, 3s AI (`ASSIST`, `AGGRESSIVE`, `WANDER` — strictly locked to home `zoneId`), 10s regen (`RESTING` 2x, Recall/Inn sanctuaries 5x), 15s corpse decay, 60s zone reset + Day/Night clock & dynamic weather, 120s player autosave.

### States & Commands (`src/states/`, `src/commands/`)
* `ConnectionState.ts`, `AuthStates.ts`, `CharacterStates.ts`: `SessionRouter` (`isPlaying`), login/registration (`scryptSync`, checks `isBanned`), character creation with class pick, `PlayingState`.
* `CommandRegistry.ts` & `CommandHelpCatalog.ts`: Dynamic categorized, paginated & searchable `help [command|spell|skill] (commands, ?)` (`sendPaged`, `COMMAND_HELP` dictionary + `ABILITIES` spell/skill lookup, column-padded commands & aliases, role-filtered), target-aware `look` (rooms, directions, players + equipment, mobs + health condition, items), `north/south/east/west/up/down`, `say`, `who`, `score`, `rest`, `stand`, `kill`, `flee (escape)` (`attemptFlee`), `wimpy`, `recall (rec)`, `missed (replay, buffer)`, `quit`.
* `InventoryCommands.ts` (`inventory`, `equipment`, `get [all]`, `drop [all]`, `give`, `wear [all]`, `remove`, `identify (id, lore)`), `ContainerCommands.ts` (`examine`, `put`, `loot`), `DoorCommands.ts` (`open`, `close`, `lock`, `unlock`), `KeyringCommands.ts` (`keyring (keys) [all]`, `addKeyToKeyring`, `hasKeyForDoor`), `ShopCommands.ts` (`list`, `buy`, `sell`, `value (appraise)`, `quaff`), `BankCommands.ts` (`balance (bal)`, `deposit`, `withdraw`), `MarketCommands.ts` (`consign (auction)`, `market (bazaar) <list|buy|cancel>`, `collect`), `RemortCommands.ts` (`remort (ascend)`, `getRemortCount`, `getRetainedSkills`, `getCompletedClasses`), `TalentCommands.ts` (`talents (constellation)`, `invest`, `respec`), `AscensionCommands.ts` (`paragon <might|arcana|fortune>`, `evolve [skillName]`), `ArenaCommands.ts` (`duel <player|accept|decline|forfeit|top>`, `arena`, `wager (bet)`), `TrainPracticeCommands.ts` (`train`, `practice (prac)`, `getSkillProficiency`, `getProficiencyMultiplier`, `tryImproveSkillPassive`), `RiftCommands.ts` (`rift <start|status|boon|descend|leave|top>`), `DungeonCommands.ts` (`dungeon (raid) <list|start|status|leave>`), `BoardMailCommands.ts` & `NoteComposeState.ts` (`note (board) <list|read|write|delete>`, `mail <list|read|send|delete>`, multi-line composer with `isQuietMode`, `notifyUnreadMail`), `QuestCommands.ts` (`talk`, `quests`, `QuestTracker`), `CraftingCommands.ts` (`recipes`, `craft`, `gather`), `HousingCommands.ts` (`buyhouse`, `permit`, `chest`), `MapCommands.ts` (`map`, `scan`, `where`), `BestiaryCommands.ts` (`bestiary`, `study`, `BestiaryTracker`), `ConfigCommands.ts` (`config`, `autogold`, `autoloot`, `autosac`, `autoexit`, `autoassist`, `brief`, `color`), `PromptCommands.ts` (`prompt`, `formatPlayerPrompt`), `AliasCommands.ts` (`alias (macro)`, `unalias`, `tryExecuteAlias`), `SocialCommands.ts` (`tell`, `reply`, `ooc`, `gossip`, `channels`, `ignore`, `emote`, `socials`, + 10 emotes), `GroupCommands.ts` (`GroupManager`, `follow (fol)`, `group (party)`, `gtell (gt, ;)`, leader movement & shared XP), `MentorCommands.ts` (`mentor (apprentice)`, `graduate`, `getMentorXpMultiplier`), `SkillCommands.ts` (`skills`, `cast`, plus physical skill shortcuts), `ProfessionCommands.ts` (`guild`, `materials (mats)`, `trademat`, `salvage (disenchant)`, `learn`, `enhance (temper)`), `WorkOrderCommands.ts` (`workorder (commission) <list|recipes|post|fulfill|claim|cancel>`), `RelicCommands.ts` (`soulforge`, `relic <status|invest|rename|reclaim>`), `MountCommands.ts` (`stable <list|buy|travel>`, `mount [key|rename]`, `dismount`), `ClanCommands.ts` (`clan <info|list|create|invite|accept|promote|kick|leave|hall|leavehall|motd|forge|shop|buy>`, `ctell (cc)`).
* `AdminCommands.ts`: `setrole`, `ban`, `unban`, `kick`, `transfer (trans)`, `restore`, `slay`, `purge [keyword]`, `peace`, `givegold`, `setstat`, `wiznet (wiz, :)`, `announce (echoall)`, `reloadworld`, `shutdown`, `audit (auditlog)`, `revert (rollback)`, `feature (features, killswitch)`, `godmode (immortal, nohassle)`.
* OLC (`MenuOlcBase.ts`, `OlcStates.ts`, `OlcEntityStates.ts`, `ZoneEditState.ts`, `QuestEditState.ts`, `CraftEditState.ts`, `ScriptEditState.ts`, `SetEditState.ts`, `DungeonEditState.ts`, `PlayerEditState.ts`, `OlcCommands.ts`): Unified `MenuOlcState` numbered menu engine (flag checklists, multi-line editor & audit snapshots) powering all 10 editors (`redit`, `medit`, `oedit`, `zedit`, `qedit`, `cedit`, `sedit`, `setedit`, `dedit`, `pedit`), live instance CLI modifiers (`mset`, `oset`), list/delete commands (`setlist`/`setdel`, `dlist`/`ddel`), `rclone`/`mclone`/`oclone`, `mspawn`, `oload`, `zreset`, `goto`, `setlevel`, and `stat`.

---

## 4. Remaining / Upcoming Roadmap
- [x] Initialize project & Drizzle PostgreSQL schema (`accounts`, `characters`, `zones`, `roomTemplates`, `mobTemplates`, `itemTemplates`, `itemInstances`, `scripts`)
- [x] Build dual Telnet & WebSocket networking layer (`ClientSession`, `AnsiFormatter`, `TelnetServer`, `TelnetNegotiator`, `WebSocketServer`)
- [x] Build connection state machine (`SessionRouter`, login/registration with `scryptSync`, character creation & selection)
- [x] Implement core Pulse loop, Command registry (`look`, `move`, `say`, `who`, `quit`), and `src/index.ts`
- [x] Build Diku-style hack-and-slash combat system (`kill`, `score`, damage dice, wait-state cooldowns, XP/gold/level-ups)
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
- [x] Upgrade Item System with full stat modifiers, 16 equipment slots (dual rings/wrists), wear-triggered spell affects, and weapon combat procs
- [x] Add World Map & Auto-Mapper (`map`, `scan`, `where`)
- [x] Build Retro Browser Web Client (`public/index.html` + `WebClientServer.ts` on `WEB_PORT=3000`)
- [x] Build modular Multi-Format Area Importer (`src/importers/` + `npm run db:import`) with Diku/ROM (`.are`) & CircleMUD (`.wld/.mob/.obj/.zon`) parsers
- [x] Set Level 50 cap (`MAX_PLAYER_LEVEL`), expand all 4 classes to 5 skills/spells each, and add builder testing commands (`goto`, `setlevel`, `stat`)
- [x] Build Admin & Staff Management Suite (`setrole`, `ban`, `unban`, `kick`, `transfer`, `restore`, `slay`, `purge`, `peace`, `givegold`, `setstat`, `wiznet`, `announce`, `reloadworld`, `shutdown`)
- [x] Integrate sandboxed ScriptRunner (`sedit`, `slist`, `sdel` & `ON_ENTER` / `ON_SAY` / `ON_FIGHT_TICK` / `ON_DEATH` / `ON_USE` hooks)
- [x] Add GMCP (`201`) & MSDP (`69`) Telnet subnegotiation (`Char.Vitals`, `Room.Info`)
- [x] Build Web Visual World Builder (`BuilderApiHandler.ts` + `public/builder.html` with room/mob/item creation & placement)
- [x] Add Social Emotes, Global Channels (`ooc`, `gossip`), Private Messaging (`tell`, `reply`), and `ignore` System
- [x] Add Monster Bestiary, Kill Mastery Tiers & Elemental Weaknesses/Resistances (`characterBestiary` table, `bestiary`, `study`, `medit` `weak`/`res`)
- [x] Add Player Auto-Toggles & Preferences (`config`, `autogold`, `autoloot`, `autosac`, `autoexit`, `brief`, `color`)
- [x] Upgrade combat with passive `dodge` & `parry`, multi-attack scaling (up to 5 attacks), and castable `haste`
- [x] Expand seeded world (`seedWorldData.ts`, `seedCatalogData.ts` — 4 zones, 42 rooms, 22 mobs, 22 items, 4 quests, 4 recipes)
- [x] Implement Core QoL Polish Pack (`look` targets/directions, `flee`, `wimpy`, `recall`, `get/drop/wear all`, `value`, NPC `talk` greetings)
- [x] Convert OLC editors (`redit`, `medit`, `oedit`) to OasisOLC-style numbered menu system (`MenuOlcBase.ts`)
- [x] Build Player-Run Consignment Bazaar (`marketListings` table, `consign`, `market <list|buy|cancel>`, `collect`)
- [x] Prestige / Remort & Multiclassing System (`remort`, `ascend` at Level 50)
- [x] In-Game Mail & Bulletin Boards (`notes` & `playerMail` tables, `board`/`note`, `mail`, `notifyUnreadMail`)
- [x] Build Live Web Admin & Player Monitor Dashboard (`AdminApiHandler.ts` + `public/admin.html`)
- [x] Add Admin & OLC Audit Trail with JSON Snapshots & `revert` Rollback (`auditLogs` table, `AuditLogger`, `audit`, `revert`)
- [x] Add Quiet-Mode Message Buffering during OLC/non-playing states (`isQuietMode`, `missed` command, `echoall` bypass)
- [x] Add Multi-Line Note & Mail Composer (`NoteComposeState.ts` with `isQuietMode` protection)
- [x] Upgrade Browser Web Client with Live Graphical HUD, SVG Minimap, Entity Action Buttons & Target HP Bar (`public/index.html` + `WebSocketServer.ts` GMCP bridge)
- [x] Convert all remaining OLC editors (`zedit`, `qedit`, `cedit`, `sedit`) to `MenuOlcState` & add `rclone`/`mclone`/`oclone`
- [x] Party / Group System (`src/commands/GroupCommands.ts`: `follow`, `group`, `gtell`, shared XP, and leader movement)
- [x] Day/Night Cycle, Weather & Light Sources (`src/engine/AtmosphereManager.ts`: `LIGHT` slot + `DARK` rooms, `time`, `weather`)
- [x] Add Per-Mob Weighted Loot Drop Tables (`LOOT_<itemId>_<chance>` in `medit` & `CombatManager.handleMobDeath`)
- [x] Add Item Level Requirements (`minLevel`) & Soulbound (`bindOnEquip` / `bound`) protections across `oedit`, `wear`, `drop`, `put`, `sell`, and `consign`
- [x] Add Playable Races & Racial Passives (`src/world/Races.ts`: `HUMAN`, `ELF`, `DWARF`, `HALFLING` in character creation, `ItemStats`, `CombatManager`, `RegenManager`, `score`)
- [x] Add Named Equipment Sets & Tiered Set Bonuses (`itemTemplates.setName` column, `src/world/EquipmentSets.ts`, `ItemStats`, `examine`, `oedit` #10)
- [x] Add Database-Backed Equipment Sets & `setedit` (`setlist`, `setdel`) OLC Menu Editor (`equipmentSets` table, `SetEditState.ts`, auto-create from `oedit`)
- [x] Add Database & `.env` Feature Flags / Emergency Kill-Switches (`serverFeatures` table, `src/engine/FeatureFlags.ts`, `feature` admin command)
- [x] Add Custom Player Prompt Templates & Presets (`src/commands/PromptCommands.ts`: `prompt`, `%h/%H`, `%m/%M`, `%v/%V`, `%x/%X`, `%g`, `%l`, `%r/%R`, `%e`, `%t`, `%n`)
- [x] Timed Status Effects, Buffs & Debuffs (`src/combat/Affects.ts`: Poison DOTs, Stun, Blindness, `bless`, `armor`, `haste`, `affects` command)
- [x] Build Procedural Endless Dungeon & Roguelike Runs (`riftLeaderboard` table, `src/world/RiftGenerator.ts`, `RiftCommands.ts`, Rift Boons & Floor Guardians)
- [x] Add live instance CLI editors `mset` (room mobs) and `oset` (inventory items) with AuditLogger integration
- [x] Add Server-Side Custom Command Aliases & Chained Macros (`src/commands/AliasCommands.ts`: `alias`, `unalias`, `$1`/`$*` expansion)
- [x] Migrate `aliases` to `characterAliases` table & add Veteran Mentorship system (`characterMentorships` table, `MentorCommands.ts`, `mentor`, `graduate`)
- [x] Build Max-Level Endgame Talent Constellations & Respec (`characterTalents` table, `src/combat/Talents.ts`, `TalentCommands.ts`, crit/mitigation/spell-power combat hooks & Web HUD SVG Constellation)
- [x] Add Permanent Player Keyring System (`characterKeyring` table, `KeyringCommands.ts`, auto-add on loot/get, duplicate-key corpse cleanup, `keyring [all]`)
- [x] Remove random zone-wide loot fallback & seed explicit per-mob `LOOT_<itemId>_<chance>` drop tables across all 22 seeded mobs (`seedCatalogData.ts`, `seed.ts`, `CombatManager.ts`)
- [x] Replace flat `level * 100` leveling with quadratic XP curve (`getExpForNextLevel(level)` in `CombatManager.ts`, `PromptCommands.ts`, `GameEngine.ts`, and `score`)
- [x] Add `identify` (`id`, `lore`) command in `InventoryCommands.ts` for full inventory item stat, dice average, proc, and set breakdowns
- [x] Build Builder-Configured Instanced Dungeons & Raids (`dungeonTemplates` & `characterDungeonLockouts` tables, `dedit`/`dlist`/`ddel` OLC menu editor, `DungeonManager.ts` supporting `DYNAMIC` & `HANDCRAFTED` modes, `DungeonCommands.ts`)
- [x] Add Stat Training & Skill Proficiency System (`characters.trains`/`practices`, `characterSkills` table, `TrainPracticeCommands.ts`, `train`, `practice`)
- [x] Add Gold Banking (`characters.bankGold`, `BankCommands.ts`: `balance`, `deposit`, `withdraw`)
- [x] Complete OLC Menu Coverage (`medit` elemental traits & `spawnRoomId`, `oedit` `LIGHT` slot, and `pedit` Admin Player OLC Menu Editor)
- [x] Add player-to-player `give` command for items and gold in `InventoryCommands.ts` (respects soulbound `bound` items)
- [x] Add 70/30 Party-Level Scaling for Instanced Dungeons & Drops (`dungeonTemplates.scaleToParty` in `dedit`, `DungeonManager.computeTargetLevel`, and `[Ascended Lvl X]` item scaling in `CombatManager`)
- [x] Modularize Browser Web Client (`public/styles.css`, `public/js/*`) with Spellbook/Macro Manager Modal, Dedicated Chat Tabs, and Web Audio Alerts
- [x] Add Staff Immortality (`isImmortal` in `CombatManager.ts` & `godmode` toggle in `AdminCommands.ts`) and `purge [keyword]` room/target cleanup
- [x] Add 5x Recall/Inn Sanctuary Mega-Regen (`RegenManager.ts`) and strict `zoneId` mob wandering lock (`NpcAiManager.ts`)
- [x] Fix multi-kill AoE `autosac` corpse reference removal and `RemortCommands.ts` class lineage tracking (`remortHistory`, `remort addskill`)
- [x] Add Party `autoassist` toggle (`ConfigCommands.ts` & `CombatManager.processCombatRound`) and Crafting Guilds (`characterProfessions`, `characterMaterials`, `characterKnownRecipes`, `ProfessionCatalog.ts`, `ProfessionCommands.ts`)
- [x] Add Player-to-Player Escrowed Work Order & Commission Board (`workOrders` table, `WorkOrderCommands.ts`: `workorder post/fulfill/claim/cancel`)
- [x] Build Max-Level Ascension XP Sinks: Infinite Paragon Ranks (`paragon might/arcana/fortune`) & Apex Skill Evolution (`characterSkillEvolutions`, `evolve`)
- [x] Build Safe PvP Arena Duels, Champion Leaderboard & Spectator Parimutuel Wagering (`duelRecords` table, `ArenaManager.ts`, `ArenaCommands.ts`, PvP spell targeting)
- [x] Add `Vitest` Automated Regression Test Suite (`vitest.config.ts`, `tests/helpers/testFixtures.ts`, `combatAndStats`, `arenaAndKeyring`, `professionsAndEquipment`, `dungeonsAndRifts`, `talentsAffectsAndTrain`, `worldImportersAndAnsi` — `npm test`)
- [x] Build Soul-Forged Relics & Living Evolving Weapons (`characterRelics` table, `RelicManager.ts`, `RelicCommands.ts`, Tier 1–10 scaling, Relic Perks, & `tests/relics.test.ts`)
- [x] Add Automatic Inventory, Container & Floor Item Stacking (`src/world/ItemStacker.ts`: `groupItemsForDisplay` + `tests/itemStacker.test.ts`)
- [x] Build Mounts & Fast-Travel Stables (`characterMounts` table, `MountCatalog.ts`, `MountCommands.ts`: `stable`, `mount`, `dismount`, outdoor move-cost reduction & bonus bag slots + `tests/mounts.test.ts`)
- [x] Add comprehensive `CommandHelpCatalog.ts` (`COMMAND_HELP`) and `ABILITIES` spell/skill lookup inside `help <topic>` (`CommandRegistry.ts` & `tests/pagerAndCommands.test.ts`)
- [x] Build Clans, Private Clan Halls & Custom Stat-Budgeted Clan Equipment (`clans`, `clanMembers`, `clanEquipmentDesigns` tables, `ClanManager.ts`, `ClanCommands.ts` with automatic gear confiscation on leave/kick + `tests/clans.test.ts`)
