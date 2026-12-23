export interface HelpTopic {
  usage: string;
  description: string;
}

export const COMMAND_HELP: Record<string, HelpTopic> = {
  // === General & Navigation ===
  help: {
    usage: 'help [command|spell|skill]',
    description:
      'Displays the categorized command directory or detailed syntax and descriptions for any command, spell, or skill.',
  },
  look: {
    usage: 'look [target|direction]',
    description:
      'Inspects your current room, peers into an adjacent direction, or examines a player, mob, or item.',
  },
  north: {
    usage: 'north (n)',
    description: 'Moves your character north into the adjacent room.',
  },
  south: {
    usage: 'south (s)',
    description: 'Moves your character south into the adjacent room.',
  },
  east: {
    usage: 'east (e)',
    description: 'Moves your character east into the adjacent room.',
  },
  west: {
    usage: 'west (w)',
    description: 'Moves your character west into the adjacent room.',
  },
  up: {
    usage: 'up (u)',
    description: 'Moves your character upward through a vertical exit.',
  },
  down: {
    usage: 'down (d)',
    description: 'Moves your character downward through a vertical exit.',
  },
  map: {
    usage: 'map',
    description: 'Renders an ASCII local area map centered on your current room.',
  },
  scan: {
    usage: 'scan',
    description: 'Scans adjacent rooms in all directions for creatures and adventurers.',
  },
  where: {
    usage: 'where',
    description: 'Lists all players currently exploring your active zone.',
  },
  who: {
    usage: 'who',
    description: 'Displays all adventurers currently connected to the realm.',
  },
  score: {
    usage: 'score',
    description: 'Displays your character sheet, attributes, combat stats, Remort lineage, and active mount.',
  },
  rest: {
    usage: 'rest',
    description: 'Sits down to rest, doubling HP, Mana, and Stamina regeneration.',
  },
  stand: {
    usage: 'stand',
    description: 'Stands back up from resting so you can move and fight.',
  },
  recall: {
    usage: 'recall (rec)',
    description: 'Teleports you safely back to Town Square (#1) for half your remaining stamina.',
  },
  missed: {
    usage: 'missed (replay)',
    description: 'Displays and clears any chat or world messages buffered while you were in an OLC editor.',
  },
  time: {
    usage: 'time',
    description: 'Displays the current in-game hour and day/night phase.',
  },
  weather: {
    usage: 'weather',
    description: 'Checks the current outdoor weather conditions.',
  },
  config: {
    usage: 'config [option]',
    description:
      'Views or toggles auto-preferences (autogold, autoloot, autosac, autoexit, autoassist, brief, color).',
  },
  prompt: {
    usage: 'prompt [template|preset]',
    description:
      'Customizes your status prompt using tokens (%h, %H, %m, %M, %v, %V, %x, %X, %g, %l, %r, %t).',
  },
  alias: {
    usage: 'alias <name> <commands>',
    description: 'Creates a custom command macro supporting semicolon chains and $1/$* arguments.',
  },
  unalias: {
    usage: 'unalias <name>',
    description: 'Deletes one of your saved command aliases.',
  },
  quit: {
    usage: 'quit',
    description: 'Saves your character and cleanly disconnects from the server.',
  },
  consider: {
    usage: 'consider (con) <mobKeyword>',
    description: 'Evaluates a creature’s level and boss aura against your own before engaging in combat.',
  },
  exits: {
    usage: 'exits',
    description:
      'Lists all obvious exits from your current room, including door status and destination room names.',
  },
  compare: {
    usage: 'compare <item1> [item2]',
    description:
      'Compares two weapons or armor pieces side-by-side for damage averages, AC, and hit/dam bonuses.',
  },
  emote: {
    usage: 'emote (:, pose) <action>',
    description: 'Broadcasts a custom roleplay emote to everyone in your current room.',
  },
  shout: {
    usage: 'shout (yell) <message>',
    description: 'Broadcasts a shout to all adventurers currently inside your active zone.',
  },
  sleep: {
    usage: 'sleep',
    description: 'Lies down to sleep for accelerated HP, Mana, and Stamina recovery.',
  },
  wake: {
    usage: 'wake',
    description: 'Wakes up from sleeping or resting and stands back up.',
  },
  areas: {
    usage: 'areas (zones)',
    description: 'Displays all open-world zones in the realm sorted by recommended level range.',
  },
  // === Combat, Skills, Duels & Progression ===
  kill: {
    usage: 'kill <mobKeyword>',
    description: 'Initiates melee combat against a creature in your current room.',
  },
  flee: {
    usage: 'flee (escape)',
    description: 'Attempts to escape from active combat through a random open exit.',
  },
  wimpy: {
    usage: 'wimpy <hpThreshold>',
    description: 'Sets an HP threshold at which your character automatically attempts to flee.',
  },
  skills: {
    usage: 'skills',
    description: 'Lists all physical combat skills unlocked for your class and legacy Remorts.',
  },
  spells: {
    usage: 'spells',
    description: 'Lists all magical spells unlocked for your class and legacy Remorts.',
  },
  cast: {
    usage: "cast '<spellName>' [target]",
    description: 'Casts a magical spell using Mana against a target or yourself.',
  },
  affects: {
    usage: 'affects (aff)',
    description: 'Lists all active buffs, debuffs, and remaining durations on your character.',
  },
  train: {
    usage: 'train <str|dex|con|int|wis|hp|mana>',
    description: 'Spends Training sessions at a Guildmaster or Town Square (#1) to raise permanent stats.',
  },
  practice: {
    usage: 'practice [skillOrSpell]',
    description: 'Spends Practice sessions at a Guildmaster to raise ability proficiency up to 100%.',
  },
  talents: {
    usage: 'talents',
    description:
      'Inspects the 3 Endgame Talent Constellations (Bulwark, Executioner, Astral) and spent points.',
  },
  invest: {
    usage: 'invest <nodeKey>',
    description: 'Spends 1 Endgame Talent Point to unlock or rank up a constellation node.',
  },
  respec: {
    usage: 'respec',
    description: 'Resets all allocated Endgame Talent Points for 2,500 gold.',
  },
  paragon: {
    usage: 'paragon [might|arcana|fortune]',
    description: 'Spends 2,500 overflow Ascension XP at Level 50 for infinite incremental Paragon Ranks.',
  },
  evolve: {
    usage: 'evolve [skillOrSpell]',
    description:
      'Spends 5,000 Ascension XP at Level 50 to evolve a 100%-mastered ability into its Apex form.',
  },
  remort: {
    usage: 'remort <newClass>',
    description:
      'Rebirths a max-level character into a new non-repeating class within the current Prestige Tier, resetting stats to the new class base (+1 per cycle remort, +2 per Tier) while keeping all previous cycle abilities gated by level.',
  },
  retier: {
    usage: 'retier <startingClass>',
    description:
      'Advances a max-level character who has completed 4 distinct classes to the next Prestige Tier, resetting cycle classes/spells while granting permanent +2 all base stats per Tier, +150 HP/Mana, and -5 levels/Tier on spell & equipment requirements.',
  },
  duel: {
    usage: 'duel <player> [stakeGold] | accept | decline | forfeit | top',
    description: 'Challenges another player to a safe, zero-loss PvP duel with optional gold stakes.',
  },
  arena: {
    usage: 'arena',
    description: 'Displays the active duel in your room and the live spectator betting pool.',
  },
  wager: {
    usage: 'wager <fighterName> <gold>',
    description: 'Places a spectator parimutuel gold bet on an active arena duel in your room.',
  },

  // === Items, Economy, Crafting & Relics ===
  inventory: {
    usage: 'inventory (inv, i)',
    description: 'Lists all items currently carried in your pack (automatically stacking identical items).',
  },
  equipment: {
    usage: 'equipment (eq)',
    description: 'Displays all 16 equipment wear slots and currently equipped gear.',
  },
  get: {
    usage: 'get <item|all> [container]',
    description: 'Picks up items from the room floor or retrieves items from an open container.',
  },
  drop: {
    usage: 'drop <item|all>',
    description: 'Drops unbound items from your inventory onto the room floor.',
  },
  give: {
    usage: 'give <item> <player> | give <amount> gold <player>',
    description: 'Transfers unbound items or gold coins to another player in the same room.',
  },
  wear: {
    usage: 'wear <item|all>',
    description: 'Equips weapons, armor, shields, jewelry, or light sources from your inventory.',
  },
  remove: {
    usage: 'remove <itemKeyword>',
    description: 'Unequips an item and returns it to your inventory.',
  },
  identify: {
    usage: 'identify (id, lore) <item>',
    description:
      'Reveals full stats, dice averages, procs, wear affects, and Equipment Set tiers for an item.',
  },
  examine: {
    usage: 'examine (exam) <item|container>',
    description: 'Inspects an item closely or lists the contents inside a container or corpse.',
  },
  put: {
    usage: 'put <item> <container>',
    description: 'Places an unbound item from your inventory into a container.',
  },
  loot: {
    usage: 'loot',
    description: 'Loots all gold and items from slain corpses in the room.',
  },
  open: {
    usage: 'open <direction|container>',
    description: 'Opens a closed door or container.',
  },
  close: {
    usage: 'close <direction|container>',
    description: 'Closes an open door or container.',
  },
  lock: {
    usage: 'lock <direction>',
    description: 'Locks a closed door if you hold its matching key on your keyring.',
  },
  unlock: {
    usage: 'unlock <direction>',
    description: 'Unlocks a locked door if you hold its matching key on your keyring.',
  },
  keyring: {
    usage: 'keyring (keys) [all]',
    description: 'Displays all permanent keys stored on your character keyring.',
  },
  list: {
    usage: 'list',
    description: 'Lists items available for purchase from a shopkeeper in your room.',
  },
  buy: {
    usage: 'buy <itemKeyword>',
    description: 'Purchases an item from a local shopkeeper.',
  },
  sell: {
    usage: 'sell <itemKeyword>',
    description: 'Sells an unbound item in your inventory to a local shopkeeper.',
  },
  value: {
    usage: 'value (appraise) <itemKeyword>',
    description: 'Checks how much gold a shopkeeper will pay for an item.',
  },
  quaff: {
    usage: 'quaff <potionKeyword>',
    description: 'Drinks a consumable potion from your inventory to restore HP or Mana.',
  },
  balance: {
    usage: 'balance (bal)',
    description: 'Checks your personal bank account gold balance at a Bank or Town Square.',
  },
  deposit: {
    usage: 'deposit <amount|all>',
    description: 'Deposits gold from your purse into your safe bank account.',
  },
  withdraw: {
    usage: 'withdraw <amount|all>',
    description: 'Withdraws gold from your bank account into your purse.',
  },
  consign: {
    usage: 'consign <itemKeyword> <price>',
    description: 'Lists an unbound item on the global Consignment Bazaar for other players to buy.',
  },
  market: {
    usage: 'market list | market identify <id> | market buy <id> | market cancel <id>',
    description:
      'Browse Grand Bazaar player listings, inspect full item stats/enchants/sockets before buying, or purchase items.',
  },
  collect: {
    usage: 'collect',
    description: 'Collects gold earned from your sold Consignment Bazaar listings.',
  },
  sets: {
    usage: 'sets',
    description: 'Lists all named Equipment Sets registered in the realm.',
  },
  setinfo: {
    usage: 'setinfo <setName>',
    description: 'Displays the tier bonuses and piece counts for a specific Equipment Set.',
  },
  guild: {
    usage: 'guild [join|buy|leave]',
    description: 'Joins 1 of the 4 Crafting Guilds, views known recipes, or buys master vendor recipes.',
  },
  materials: {
    usage: 'materials',
    description:
      'Lists all gathered ores, herbs, leather, fish, dust, shards, and gems in your material pouch.',
  },

  trademat: {
    usage: 'trademat <materialKey> <qty> <player>',
    description: 'Hands stackable crafting materials directly to another player in your room.',
  },
  salvage: {
    usage: 'salvage (disenchant) <item>',
    description: 'Breaks down an unbound weapon or armor piece into crafting materials and Profession XP.',
  },
  learn: {
    usage: 'learn <schematic>',
    description: 'Studies a rare Boss-Dropped Schematic scroll in your pack to permanently learn its recipe.',
  },
  enhance: {
    usage: 'enhance (temper) <recipeKey> <item>',
    description: 'Applies a known Crafting Guild upgrade onto an item (up to +3) or brews mythic elixirs.',
  },
  workorder: {
    usage: 'workorder <list|recipes|post|fulfill|claim|cancel>',
    description:
      'Posts escrowed equipment upgrade commissions or fulfills open orders for gold and Profession XP.',
  },
  soulforge: {
    usage: 'soulforge <weapon> [Custom Name]',
    description: 'Binds an unbound weapon at Town Square (#1) or a Forge into a Level 1-10 Living Relic.',
  },
  relic: {
    usage: 'relic [status|invest|rename|reclaim]',
    description: 'Views your Soul-Forged Relic tier/XP, awakens weapon perks, or renames your living weapon.',
  },
  stable: {
    usage: 'stable [list|buy|travel]',
    description: 'Purchases permanent mounts or fast-travels between open-world zones via the Royal Stables.',
  },
  mount: {
    usage: 'mount [key|name|rename]',
    description:
      'Summons your mount outdoors (halving stamina cost and expanding carry capacity) or renames it.',
  },
  dismount: {
    usage: 'dismount',
    description: 'Dismounts from your active steed.',
  },

  // === Dungeons, Rifts, Quests & Social ===
  dungeon: {
    usage: 'dungeon (raid) <list|start|status|leave>',
    description:
      'Lists builder-crafted Instanced Dungeons & Raids, launches party instances, or exits active runs.',
  },
  rift: {
    usage: 'rift <start|status|boon|descend|leave|top>',
    description: 'Enters procedural Endless Rifts, selects temporary Rift Boons, and climbs the leaderboard.',
  },
  talk: {
    usage: 'talk <npcKeyword>',
    description: 'Speaks with an NPC to trigger greetings, scripts, or available quests.',
  },
  quests: {
    usage: 'quests',
    description: 'Displays your active quest log and objective progress.',
  },
  bestiary: {
    usage: 'bestiary',
    description: 'Displays all monsters you have defeated, kill counts, and mastery damage tiers.',
  },
  study: {
    usage: 'study <mobKeyword>',
    description:
      'Inspects a monster’s known elemental weaknesses and resistances unlocked via Bestiary mastery.',
  },
  follow: {
    usage: 'follow (fol) <player|self>',
    description: 'Follows another player as your party leader, or stops following.',
  },
  group: {
    usage: 'group (party)',
    description: 'Displays your active party members, HP/Mana bars, and shared XP status.',
  },
  gtell: {
    usage: 'gtell (gt, ;) <message>',
    description: 'Sends a private chat message to all members of your party.',
  },
  clan: {
    usage: 'clan <info|list|create|invite|accept|kick|leave|hall|leavehall|forge|shop|buy>',
    description:
      'Manages your Clan, enters your private Clan Hall, designs level-budgeted Clan Gear, and buys from the Clan Armory.',
  },
  ctell: {
    usage: 'ctell (cc) <message>',
    description: 'Broadcasts a private message to all online members of your Clan.',
  },
  mentor: {
    usage: 'mentor <player>',
    description: 'Forms a Veteran Mentor / Apprentice bond granting bonus XP.',
  },
  graduate: {
    usage: 'graduate',
    description: 'Completes an active mentorship bond once the apprentice reaches graduation level.',
  },
  tell: {
    usage: 'tell <player> <message>',
    description: 'Sends a direct private whisper to an online player.',
  },
  reply: {
    usage: 'reply <message>',
    description: 'Replies directly to the last player who sent you a tell.',
  },
  ooc: {
    usage: 'ooc (gossip) <message>',
    description: 'Broadcasts an out-of-character message to everyone online.',
  },
  note: {
    usage: 'note (board) <list|read|write|delete>',
    description: 'Reads or posts public messages on the realm bulletin board.',
  },
  mail: {
    usage: 'mail <list|read|send|delete>',
    description: 'Sends or reads persistent offline mail messages between characters.',
  },
  buyhouse: {
    usage: 'buyhouse',
    description: 'Purchases a player-owned house in a room flagged FOR_SALE.',
  },
  chest: {
    usage: 'chest [put|get] <item>',
    description: 'Accesses your persistent private storage chest inside your house.',
  },

  // === OLC & Staff Administration ===
  boons: {
    usage: 'boons (blessings)',
    description:
      'Lists all active Realm-Wide and Personal Divine Boons blessing your character and their remaining timers.',
  },
  bestow: {
    usage: 'bestow <all|playerName> <boon|all|clear> [minutes]',
    description:
      'Immortal command to grant timed realm-wide or personal blessings (double_exp, double_gold, double_quest, double_damage, double_health, double_mana, double_loot, swiftness).',
  },
  redit: {
    usage: 'redit [create]',
    description: 'Opens the OasisOLC numbered menu editor for your current room (or creates a new room).',
  },
  medit: {
    usage: 'medit <mobTemplateId|create>',
    description:
      'Opens the OasisOLC numbered menu editor for a mob template (stats, loot, shop, boss abilities).',
  },
  oedit: {
    usage: 'oedit <itemTemplateId|create>',
    description: 'Opens the OasisOLC numbered menu editor for an item template.',
  },
  zedit: {
    usage: 'zedit [zoneId|create]',
    description: 'Opens the OasisOLC numbered menu editor for zone metadata and reset intervals.',
  },
  qedit: {
    usage: 'qedit <questId|create>',
    description: 'Opens the OasisOLC numbered menu editor for quests.',
  },
  cedit: {
    usage: 'cedit <recipeId|create>',
    description: 'Opens the OasisOLC numbered menu editor for station crafting recipes.',
  },
  sedit: {
    usage: 'sedit <scriptId|create>',
    description: 'Opens the OasisOLC numbered menu editor for sandboxed QuickJS triggers.',
  },
  setedit: {
    usage: 'setedit <setId|create>',
    description: 'Opens the OasisOLC numbered menu editor for named Equipment Sets.',
  },
  dedit: {
    usage: 'dedit <dungeonId|create>',
    description: 'Opens the OasisOLC numbered menu editor for Instanced Dungeons & Raids.',
  },
  pedit: {
    usage: 'pedit <playerName>',
    description:
      'Opens the Admin live player editor to modify class, level, gold, trains, practices, or stats.',
  },
  rlist: {
    usage: 'rlist [zoneId]',
    description: 'Lists all room templates (optionally filtered by Zone ID) with automatic pagination.',
  },
  mlist: {
    usage: 'mlist [zoneId]',
    description: 'Lists all mob templates (optionally filtered by Zone ID) with automatic pagination.',
  },
  olist: {
    usage: 'olist [zoneId]',
    description: 'Lists all item templates (optionally filtered by Zone ID) with automatic pagination.',
  },
  stat: {
    usage: 'stat <mob|item|player>',
    description: 'Inspects full internal template IDs, dice, properties, and flags of a target.',
  },
  mset: {
    usage: 'mset <mobKeyword> <field> <value>',
    description:
      'Modifies a live mob instance in your room (level, hp, maxHp, dice, exp, gold, short, long).',
  },
  oset: {
    usage: 'oset <itemKeyword> <field> <value>',
    description:
      'Modifies a live item in your inventory (short, long, keywords, type, slot, prop <key> <val>).',
  },
  goto: {
    usage: 'goto <roomId|playerName>',
    description: 'Teleports staff directly to a room ID or online player.',
  },
  purge: {
    usage: 'purge [keyword]',
    description: 'Removes all mobs and floor items in your room, or removes the first matching target.',
  },
  godmode: {
    usage: 'godmode',
    description: 'Toggles staff combat immortality on or off.',
  },
  feature: {
    usage: 'feature [key] [on|off]',
    description: 'Views or toggles runtime server feature kill-switches.',
  },
  hire: {
    usage: 'hire <tank|healer|dps> [level]',
    description:
      'Hires a persistent AI mercenary (up to 1 of each role) up to your level at a safe hub for a level-scaled gold fee.',
  },
  merc: {
    usage: 'merc [status|summon <type>|dismiss|equip <item>|unequip <slot>|eq|rename <name>]',
    description:
      'Manages your contracted AI mercenaries, summoning, revival, 70/30 combat XP leveling, and 16-slot equipment.',
  },
  mercedit: {
    usage: 'mercedit <onlinePlayerName> <tank|healer|dps>',
    description: "Opens an OasisOLC editor for a specific online player's owned mercenary instance.",
  },
  spellbook: {
    usage: 'spellbook',
    description: "Displays a Wizard's Vancian spellbook, scribed spells, and active memorization slots.",
  },
  scribe: {
    usage: 'scribe <spellName>',
    description: 'Scribes an eligible Wizard or Mage spell into your Wizard spellbook.',
  },
  memorize: {
    usage: 'memorize <scribedSpellName>',
    description: 'Prepares a scribed spell from your spellbook into an active memorization slot.',
  },
  forget: {
    usage: 'forget <memorizedSpellName>',
    description: 'Clears a memorized spell from your active slots so you can prepare another.',
  },
  mobcounts: {
    usage: 'mobcounts [zoneId]',
    description:
      'Lists all mobs in the current (or specified) zone with spawn point counts, per-room max, per-zone max, and live counts.',
  },
  adminlog: {
    usage: 'adminlog [on|off|status|tail [count] [category]|filter <category>]',
    description:
      'Toggles live server event streaming on the Admin Log channel and views recent system/combat/boss/economy logs.',
  },
  wizhelp: {
    usage: 'wizhelp [filter]',
    description:
      'Lists all primary Immortal/Builder commands (excluding aliases), optionally filtered by keyword.',
  },
  exportchar: {
    usage: 'exportchar [playerName]',
    description:
      "Exports your (or an online player's) full character, gear, stats, skills, and progression into src/db/exports/ for re-seeding.",
  },
  reputation: {
    usage: 'reputation [factionKey]',
    description:
      'Displays your standing across all realm factions, vendor price multipliers, KOS warnings, and rivalries.',
  },
  raidedit: {
    usage: 'raidedit <wingKey>',
    description: 'Opens an OasisOLC editor for an endgame raid wing and its 3 bosses.',
  },
  resets: {
    usage: 'resets [zoneId]',
    description:
      'Lists all mob spawns, equipped/inventory mob item loads, ground item resets, and door states in a zone.',
  },
  shopedit: {
    usage: 'shopedit <mobTemplateId>',
    description:
      'Opens an OasisOLC shopkeeper editor to configure stocked items, buy/sell markup rates, and operating hours.',
  },
  helpedit: {
    usage: 'helpedit <topic> | helpedit create <newTopic>',
    description:
      'Opens an OasisOLC editor to create or customize PostgreSQL-backed help files and world lore entries.',
  },
  helpdel: {
    usage: 'helpdel <topic>',
    description: 'Deletes a custom or imported help entry from PostgreSQL.',
  },
  helpimport: {
    usage: 'helpimport [overwrite]',
    description:
      'Converts all registered commands and CommandHelpCatalog descriptions into PostgreSQL help_entries rows.',
  },
  factionedit: {
    usage: 'factionedit <FACTION_KEY> | factionedit create <NEW_KEY>',
    description:
      'Opens an OasisOLC editor to create or customize PostgreSQL-backed realm factions, starting standings, rivals, and allies.',
  },
  factiondel: {
    usage: 'factiondel <FACTION_KEY>',
    description: 'Deletes a custom faction record from PostgreSQL.',
  },
  factionimport: {
    usage: 'factionimport',
    description: 'Imports the 7 built-in realm factions into PostgreSQL for live OLC customization.',
  },
  tower: {
    usage: 'tower [status|start|leave|loot|roll <#>|pass <#>|shop|redeem <slot>]',
    description:
      'Climbs the Endless Astral Spire with auto-advancing floors, group loot roll chests, and floor-scaled Tower Set gear.',
  },
  junk: {
    usage: 'junk <item> confirm | junk soulbound (Admin)',
    description:
      'Permanently destroys an unwanted item (including soulbound gear) from your inventory. Admins can run `junk soulbound` to clear all soulbound items at once.',
  },
  runto: {
    usage: 'runto [area name | stop]',
    description:
      'Recalls to Town Square (#1) and queues movement commands along the shortest BFS path to any area entrance.',
  },
  vstat: {
    usage: 'vstat <mob|obj|item|room> <id>',
    description:
      'Inspects the template definition, properties, AI flags, and live spawn counts of any virtual mob, item, or room.',
  },
  enchant: {
    usage: 'enchant <item>',
    description:
      'Enchants a weapon or armor piece up to its item-level cap (+1 per 10 item levels). First 25% of enchants are safe; higher failures destroy the item.',
  },
  punchsocket: {
    usage: 'punchsocket <item>',
    description: 'Punches a gem socket into a weapon or armor piece (max 1-3 sockets by item level).',
  },
  socket: {
    usage: 'socket <gem> <item>',
    description:
      'Sockets a gem into an open socket on a weapon or armor piece meeting the gem tier item level.',
  },
  unsocket: {
    usage: 'unsocket <item>',
    description: 'Extracts all socketed gems from an item back into your inventory.',
  },
  bounties: {
    usage: 'bounties',
    description: 'Lists all active player-placed hit contracts and monster bounties across the realm.',
  },
  bounty: {
    usage: 'bounty <player|mob <keyword>> <gold> | bounty cancel <id> | bounty info <name>',
    description:
      'Places an escrowed gold hit contract on a player or monster, paid out automatically on kill.',
  },
  events: {
    usage: 'events | event start <key|random> [zoneId] | event stop',
    description:
      'Displays active dynamic world events, regional invasion waves, zone XP/gold modifiers, and contributor standings.',
  },
  professions: {
    usage: 'professions',
    description: 'Lists your 2 Primary Professions, Secondary Professions, and WoW 1-450 skill ranks.',
  },
  learnprof: {
    usage: 'learnprof <professionName>',
    description:
      'Learns up to 2 Primary Professions and all Secondary Professions (Cooking, First Aid, Fishing).',
  },
  trainprof: {
    usage: 'trainprof <professionName>',
    description:
      'Advances your profession rank cap (Apprentice -> Journeyman -> Expert -> Artisan -> Master -> Grand Master).',
  },
  craft: {
    usage: 'craft [profession] [recipeKey]',
    description:
      'Displays your color-coded recipe book ([Orange]/[Yellow]/[Green]/[Gray]) or crafts an item.',
  },
  mine: {
    usage: 'mine',
    description: 'Mines ore veins and rough gems using your Mining primary profession.',
  },
  herb: {
    usage: 'herb',
    description: 'Harvests herbs and rare blossoms using your Herbalism primary profession.',
  },
  skin: {
    usage: 'skin',
    description: 'Skins slain corpses for hides and wyrm scales using your Skinning primary profession.',
  },
  fish: {
    usage: 'fish',
    description:
      'Fishes in water rooms for fish and sunken lockboxes using your Fishing secondary profession.',
  },
  champions: {
    usage: 'champions | champions recruit <key>',
    description: 'Displays your Class Order Hall champions, hazard counters, and recruitment options.',
  },
  missions: {
    usage: 'missions | missions claim',
    description: 'Views your Class Order Hall Mission Table and claims completed champion rewards.',
  },
  dispatch: {
    usage: 'dispatch <missionId> <championKey>',
    description: 'Dispatches an Order Champion on a timed scouting, gathering, or boss mission.',
  },
  gearset: {
    usage: 'gearset save <name> | gearset equip <name> | gearset list | gearset delete <name>',
    description: 'Saves and swaps 16-slot equipment loadouts in one command.',
  },
  wardrobe: {
    usage: 'wardrobe [slot]',
    description: 'Lists all unlocked account-wide Look-and-Feel styles available for transmogrification.',
  },
  transmog: {
    usage: 'transmog <slot|item> <styleKey> | transmog clear <slot|item>',
    description: 'Projects an unlocked account-wide Look-and-Feel appearance onto equipped or carried gear.',
  },
  colors: {
    usage: 'help colors',
    description:
      'Displays all MUD ANSI color codes (use {{ to print a literal brace):\n' +
      '  Standard Colors:  {{d {dDark Gray{x   {{r {rDark Red{x     {{g {gDark Green{x   {{y {yBrown/Gold{x\n' +
      '                    {{b {bDark Blue{x   {{m {mDark Magenta{x {{c {cDark Cyan{x    {{w {wLight Gray{x\n' +
      '  Bright / Bold:    {{D {DBold Gray{x   {{R {RBright Red{x   {{G {GBright Green{x {{Y {YBright Yellow{x\n' +
      '                    {{B {BBright Blue{x {{M {MBright Mag.{x  {{C {CBright Cyan{x  {{W {WBright White{x\n' +
      '  Reset Code:       {{x  Resets text color back to default terminal color.',
  },
  autoskin: {
    usage: 'autoskin',
    description:
      'Toggles automatic corpse skinning upon killing a monster (1/2 tax when combined with autoloot; 1/3 tax without autoloot).',
  },
  setprof: {
    usage: 'setprof all [1-450] | setprof <player> <profession|all> [1-450]',
    description:
      'Admin tool to set profession skills. Allows all professions on ADMIN characters while enforcing the 2-primary limit on players.',
  },
};
