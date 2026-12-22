import {
  boolean,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  varchar,
} from 'drizzle-orm/pg-core';

export const accountRoleEnum = pgEnum('account_role', ['PLAYER', 'BUILDER', 'ADMIN']);
export const itemTypeEnum = pgEnum('item_type', [
  'WEAPON',
  'ARMOR',
  'CONSUMABLE',
  'CONTAINER',
  'KEY',
  'MISC',
]);
export const scriptTriggerEnum = pgEnum('script_trigger', [
  'ON_ENTER',
  'ON_LEAVE',
  'ON_SAY',
  'ON_FIGHT_TICK',
  'ON_DEATH',
  'ON_USE',
  'ON_EQUIP',
  'ON_REMOVE',
  'ON_RANDOM',
  'ON_HOUR',
  'ON_COMMAND',
  'ON_GIVE',
  'ON_DROP',
]);
export const questTypeEnum = pgEnum('quest_type', ['KILL_MOB', 'COLLECT_ITEM', 'VISIT_ROOM']);

// --- ACCOUNTS & CHARACTERS ---
export const accounts = pgTable('accounts', {
  id: serial('id').primaryKey(),
  username: varchar('username', { length: 32 }).notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: accountRoleEnum('role').default('PLAYER').notNull(),
  isBanned: boolean('is_banned').default(false).notNull(),
  unlockedAppearances: jsonb('unlocked_appearances').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const characters = pgTable('characters', {
  id: serial('id').primaryKey(),
  accountId: integer('account_id')
    .references(() => accounts.id, { onDelete: 'cascade' })
    .notNull(),
  name: varchar('name', { length: 32 }).notNull().unique(),
  level: integer('level').default(1).notNull(),
  characterClass: varchar('character_class', { length: 16 }).default('WARRIOR').notNull(),
  trains: integer('trains').default(2).notNull(),
  practices: integer('practices').default(5).notNull(),
  exp: integer('exp').default(0).notNull(),
  talentPoints: integer('talent_points').default(0).notNull(),
  ascensionExp: integer('ascension_exp').default(0).notNull(),
  paragonMight: integer('paragon_might').default(0).notNull(),
  paragonArcana: integer('paragon_arcana').default(0).notNull(),
  paragonFortune: integer('paragon_fortune').default(0).notNull(),
  gold: integer('gold').default(50).notNull(),
  bankGold: integer('bank_gold').default(0).notNull(),
  hp: integer('hp').default(100).notNull(),
  maxHp: integer('max_hp').default(100).notNull(),
  mana: integer('mana').default(50).notNull(),
  maxMana: integer('max_mana').default(50).notNull(),
  moves: integer('moves').default(100).notNull(),
  maxMoves: integer('max_moves').default(100).notNull(),
  stats: jsonb('stats')
    .$type<{
      str: number;
      dex: number;
      con: number;
      int: number;
      wis: number;
    }>()
    .notNull(),
  roomId: integer('room_id').default(1).notNull(),
  flags: jsonb('flags').$type<Record<string, boolean | number | string | string[]>>().default({}).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
export const characterSpellbook = pgTable('character_spellbook', {
  characterId: integer('character_id')
    .primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  scribedSpells: jsonb('scribed_spells').$type<string[]>().default([]).notNull(),
  memorizedSpells: jsonb('memorized_spells').$type<string[]>().default([]).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const characterSkills = pgTable(
  'character_skills',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    skillName: varchar('skill_name', { length: 48 }).notNull(),
    proficiency: integer('proficiency').default(25).notNull(), // 1 - 100
  },
  (table) => ({
    charSkillUnique: uniqueIndex('char_skill_idx').on(table.characterId, table.skillName),
  }),
);
export const characterMercenaries = pgTable(
  'character_mercenaries',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    role: varchar('role', { length: 16 }).notNull(), // 'TANK' | 'HEALER' | 'DPS'
    name: varchar('name', { length: 32 }).notNull(),
    level: integer('level').default(1).notNull(),
    exp: integer('exp').default(0).notNull(),
    hp: integer('hp').default(120).notNull(),
    maxHp: integer('max_hp').default(120).notNull(),
    mana: integer('mana').default(50).notNull(),
    maxMana: integer('max_mana').default(50).notNull(),
    stats: jsonb('stats')
      .$type<{ str: number; dex: number; con: number; int: number; wis: number }>()
      .notNull(),
    isSummoned: boolean('is_summoned').default(false).notNull(),
    isIncapacitated: boolean('is_incapacitated').default(false).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    charMercRoleUnique: uniqueIndex('char_merc_role_idx').on(table.characterId, table.role),
  }),
);

export const mercenaryEquipment = pgTable(
  'mercenary_equipment',
  {
    id: serial('id').primaryKey(),
    mercenaryId: integer('mercenary_id')
      .references(() => characterMercenaries.id, { onDelete: 'cascade' })
      .notNull(),
    slot: varchar('slot', { length: 24 }).notNull(),
    templateId: integer('template_id')
      .references(() => itemTemplates.id, { onDelete: 'cascade' })
      .notNull(),
    customName: varchar('custom_name', { length: 120 }),
    overrides: jsonb('overrides').$type<Record<string, unknown>>().default({}).notNull(),
  },
  (table) => ({
    mercSlotUnique: uniqueIndex('merc_slot_idx').on(table.mercenaryId, table.slot),
  }),
);
export const characterFactions = pgTable(
  'character_factions',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    factionKey: varchar('faction_key', { length: 24 }).notNull(),
    standing: integer('standing').default(0).notNull(),
  },
  (table) => ({
    charFactionUnique: uniqueIndex('char_faction_idx').on(table.characterId, table.factionKey),
  }),
);
export interface RaidBossConfig {
  bossKey: string;
  name: string;
  keywords: string;
  level: number;
  maxHp: number;
  damageDice: string;
  expReward: number;
  goldReward: number;
  tokenReward: number;
  telegraphSpell: string;
  telegraphDamage: number;
  aiFlags: string[];
}

export const raidWings = pgTable('raid_wings', {
  id: serial('id').primaryKey(),
  wingKey: varchar('wing_key', { length: 32 }).notNull().unique(),
  name: varchar('name', { length: 120 }).notNull(),
  minLevel: integer('min_level').default(100).notNull(),
  recommendedPlayers: varchar('recommended_players', { length: 64 }).default('2-6 Players').notNull(),
  description: text('description').notNull(),
  bosses: jsonb('bosses').$type<RaidBossConfig[]>().default([]).notNull(),
});

export type RaidWingRecord = typeof raidWings.$inferSelect;

export const characterSkillEvolutions = pgTable(
  'character_skill_evolutions',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    skillName: varchar('skill_name', { length: 48 }).notNull(),
    evolvedAt: timestamp('evolved_at').defaultNow().notNull(),
  },
  (table) => ({
    charEvolvedSkillUnique: uniqueIndex('char_evolved_skill_idx').on(table.characterId, table.skillName),
  }),
);
export const characterTalents = pgTable(
  'character_talents',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    nodeKey: varchar('node_key', { length: 48 }).notNull(),
    rank: integer('rank').default(1).notNull(),
  },
  (table) => ({
    charTalentUnique: uniqueIndex('char_talent_idx').on(table.characterId, table.nodeKey),
  }),
);
export const characterKeyring = pgTable(
  'character_keyring',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    keyTemplateId: integer('key_template_id')
      .references(() => itemTemplates.id, { onDelete: 'cascade' })
      .notNull(),
    obtainedAt: timestamp('obtained_at').defaultNow().notNull(),
  },
  (table) => ({
    charKeyUnique: uniqueIndex('char_keyring_idx').on(table.characterId, table.keyTemplateId),
  }),
);
export const characterProfessions = pgTable('character_professions', {
  characterId: integer('character_id')
    .primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  profession: varchar('profession', { length: 24 }).notNull(), // 'BLACKSMITHING' | 'ENCHANTING' | 'ALCHEMY' | 'ARTIFICING'
  level: integer('level').default(1).notNull(), // 1 - 100
  exp: integer('exp').default(0).notNull(),
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const characterMaterials = pgTable(
  'character_materials',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    materialKey: varchar('material_key', { length: 48 }).notNull(),
    quantity: integer('quantity').default(0).notNull(),
  },
  (table) => ({
    charMatUnique: uniqueIndex('char_material_idx').on(table.characterId, table.materialKey),
  }),
);

export const characterKnownRecipes = pgTable(
  'character_known_recipes',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    recipeKey: varchar('recipe_key', { length: 48 }).notNull(),
    learnedAt: timestamp('learned_at').defaultNow().notNull(),
  },
  (table) => ({
    charRecipeUnique: uniqueIndex('char_known_recipe_idx').on(table.characterId, table.recipeKey),
  }),
);
export const workOrders = pgTable('work_orders', {
  id: serial('id').primaryKey(),
  requesterCharacterId: integer('requester_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  requesterName: varchar('requester_name', { length: 32 }).notNull(),
  profession: varchar('profession', { length: 24 }).notNull(),
  recipeKey: varchar('recipe_key', { length: 48 }).notNull(),
  goldFee: integer('gold_fee').notNull(),
  itemPayload: jsonb('item_payload').$type<Record<string, unknown>>().notNull(),
  status: varchar('status', { length: 16 }).default('OPEN').notNull(), // 'OPEN' | 'COMPLETED'
  crafterName: varchar('crafter_name', { length: 32 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  completedAt: timestamp('completed_at'),
});
export const duelRecords = pgTable('duel_records', {
  characterId: integer('character_id')
    .primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  characterName: varchar('character_name', { length: 32 }).notNull(),
  wins: integer('wins').default(0).notNull(),
  losses: integer('losses').default(0).notNull(),
  goldWon: integer('gold_won').default(0).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
export const characterRelics = pgTable('character_relics', {
  characterId: integer('character_id')
    .primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  weaponName: varchar('weapon_name', { length: 64 }).notNull(),
  baseTemplateId: integer('base_template_id').notNull(),
  level: integer('level').default(1).notNull(), // 1 - 10
  exp: integer('exp').default(0).notNull(),
  perkPoints: integer('perk_points').default(0).notNull(),
  unlockedPerks: jsonb('unlocked_perks').$type<string[]>().default([]).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export const characterMounts = pgTable(
  'character_mounts',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    mountKey: varchar('mount_key', { length: 32 }).notNull(),
    customName: varchar('custom_name', { length: 48 }).notNull(),
    isMounted: boolean('is_mounted').default(false).notNull(),
    obtainedAt: timestamp('obtained_at').defaultNow().notNull(),
  },
  (table) => ({
    charMountUnique: uniqueIndex('char_mount_idx').on(table.characterId, table.mountKey),
  }),
);
export const clans = pgTable('clans', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 48 }).notNull().unique(),
  tag: varchar('tag', { length: 12 }).notNull().unique(),
  leaderCharacterId: integer('leader_character_id').notNull(),
  treasuryGold: integer('treasury_gold').default(0).notNull(),
  motd: text('motd').default('Welcome to the Clan Hall!').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const clanMembers = pgTable('clan_members', {
  characterId: integer('character_id')
    .primaryKey()
    .references(() => characters.id, { onDelete: 'cascade' }),
  clanId: integer('clan_id')
    .references(() => clans.id, { onDelete: 'cascade' })
    .notNull(),
  rank: varchar('rank', { length: 16 }).default('MEMBER').notNull(), // 'LEADER' | 'OFFICER' | 'MEMBER'
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

export const clanEquipmentDesigns = pgTable('clan_equipment_designs', {
  id: serial('id').primaryKey(),
  clanId: integer('clan_id')
    .references(() => clans.id, { onDelete: 'cascade' })
    .notNull(),
  keywords: varchar('keywords', { length: 80 }).notNull(),
  shortDesc: varchar('short_desc', { length: 80 }).notNull(),
  longDesc: varchar('long_desc', { length: 160 }).notNull(),
  itemType: varchar('item_type', { length: 16 }).notNull(), // 'WEAPON' | 'ARMOR'
  wearSlot: varchar('wear_slot', { length: 16 }).notNull(),
  minLevel: integer('min_level').default(1).notNull(),
  goldCost: integer('gold_cost').default(250).notNull(),
  properties: jsonb('properties').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// --- WORLD OLC PROTOTYPES ---
export const zones = pgTable('zones', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 64 }).notNull(),
  resetIntervalMinutes: integer('reset_interval_minutes').default(15).notNull(),
  minLevel: integer('min_level').default(1).notNull(),
  maxLevel: integer('max_level').default(50).notNull(),
});
export const dungeonTemplates = pgTable('dungeon_templates', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 64 }).notNull(),
  dungeonType: varchar('dungeon_type', { length: 16 }).default('DUNGEON').notNull(), // 'DUNGEON' | 'RAID'
  minLevel: integer('min_level').default(1).notNull(),
  maxLevel: integer('max_level').default(50).notNull(),
  maxPlayers: integer('max_players').default(5).notNull(),
  scaleToParty: boolean('scale_to_party').default(true).notNull(),
  generationMode: varchar('generation_mode', { length: 16 }).default('DYNAMIC').notNull(), // 'DYNAMIC' | 'HANDCRAFTED'
  roomCount: integer('room_count').default(8).notNull(),
  startRoomId: integer('start_room_id'),
  endRoomId: integer('end_room_id'),
  trashMobIds: jsonb('trash_mob_ids').$type<number[]>().default([]).notNull(),
  bossMobId: integer('boss_mob_id'),
  cooldownMinutes: integer('cooldown_minutes').default(30).notNull(),
});
export const characterDungeonLockouts = pgTable(
  'character_dungeon_lockouts',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    dungeonTemplateId: integer('dungeon_template_id')
      .references(() => dungeonTemplates.id, { onDelete: 'cascade' })
      .notNull(),
    expiresAt: timestamp('expires_at').notNull(),
  },
  (table) => ({
    charDungeonUnique: uniqueIndex('char_dungeon_lockout_idx').on(table.characterId, table.dungeonTemplateId),
  }),
);

export const roomTemplates = pgTable('room_templates', {
  id: serial('id').primaryKey(),
  zoneId: integer('zone_id')
    .references(() => zones.id, { onDelete: 'cascade' })
    .notNull(),
  title: varchar('title', { length: 120 }).notNull(),
  description: text('description').notNull(),
  exits: jsonb('exits')
    .$type<Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }>>()
    .default({})
    .notNull(),
  flags: jsonb('flags').$type<string[]>().default([]).notNull(),
});

export const mobTemplates = pgTable('mob_templates', {
  id: serial('id').primaryKey(),
  zoneId: integer('zone_id')
    .references(() => zones.id, { onDelete: 'cascade' })
    .notNull(),
  keywords: varchar('keywords', { length: 120 }).notNull(),
  shortDesc: varchar('short_desc', { length: 120 }).notNull(),
  longDesc: text('long_desc').notNull(),
  level: integer('level').default(1).notNull(),
  maxHp: integer('max_hp').default(50).notNull(),
  damageDice: varchar('damage_dice', { length: 16 }).default('1d6+1').notNull(),
  expReward: integer('exp_reward').default(25).notNull(),
  goldReward: integer('gold_reward').default(5).notNull(),
  aiFlags: jsonb('ai_flags').$type<string[]>().default([]).notNull(),
});

export interface SetTierConfig {
  piecesRequired: number;
  ac?: number;
  hitroll?: number;
  damroll?: number;
  str?: number;
  dex?: number;
  con?: number;
  int?: number;
  wis?: number;
  maxHp?: number;
  maxMana?: number;
  affects?: string[];
}

export const equipmentSets = pgTable('equipment_sets', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 64 }).notNull().unique(),
  displayName: varchar('display_name', { length: 120 }).notNull(),
  tiers: jsonb('tiers').$type<SetTierConfig[]>().default([]).notNull(),
});

export const itemTemplates = pgTable('item_templates', {
  id: serial('id').primaryKey(),
  zoneId: integer('zone_id')
    .references(() => zones.id, { onDelete: 'cascade' })
    .notNull(),
  keywords: varchar('keywords', { length: 120 }).notNull(),
  shortDesc: varchar('short_desc', { length: 120 }).notNull(),
  longDesc: text('long_desc').notNull(),
  itemType: itemTypeEnum('item_type').default('MISC').notNull(),
  wearSlot: varchar('wear_slot', { length: 24 }),
  setName: varchar('set_name', { length: 64 }),
  properties: jsonb('properties').$type<Record<string, unknown>>().default({}).notNull(),
});

export interface RoomSpawnMobLoad {
  itemTemplateId: number;
  location: 'EQUIP' | 'INVENTORY';
  loadChance: number; // 1 - 100 (%)
}

export const roomSpawns = pgTable('room_spawns', {
  id: serial('id').primaryKey(),
  roomId: integer('room_id')
    .references(() => roomTemplates.id, { onDelete: 'cascade' })
    .notNull(),
  kind: varchar('kind', { length: 8 }).notNull(), // 'MOB' | 'ITEM'
  templateId: integer('template_id').notNull(),
  maxRoom: integer('max_room').default(1).notNull(),
  maxWorld: integer('max_world'),
  loadChance: integer('load_chance').default(100).notNull(),
  mobLoads: jsonb('mob_loads').$type<RoomSpawnMobLoad[]>().default([]).notNull(),
});

export type RoomSpawnRecord = typeof roomSpawns.$inferSelect;

// --- PERSISTENT INSTANCES & CUSTOM SCRIPTS ---
export const itemInstances = pgTable('item_instances', {
  id: serial('id').primaryKey(),
  templateId: integer('template_id').references(() => itemTemplates.id, { onDelete: 'cascade' }),
  ownerCharacterId: integer('owner_character_id').references(() => characters.id, { onDelete: 'cascade' }),
  containerInstanceId: integer('container_instance_id'),
  equippedSlot: varchar('equipped_slot', { length: 24 }),
  customName: varchar('custom_name', { length: 120 }),
  overrides: jsonb('overrides').$type<Record<string, unknown>>().default({}).notNull(),
});

export const scripts = pgTable('scripts', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 64 }).notNull(),
  trigger: scriptTriggerEnum('trigger').notNull(),
  condition: varchar('condition', { length: 120 }),
  code: text('code').notNull(),
  targetType: varchar('target_type', { length: 16 }).notNull(), // 'ROOM' | 'MOB' | 'ITEM'
  targetTemplateId: integer('target_template_id').notNull(),
  isActive: boolean('is_active').default(true).notNull(),
});

export const quests = pgTable('quests', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 80 }).notNull(),
  giverMobId: integer('giver_mob_id').references(() => mobTemplates.id, {
    onDelete: 'set null',
  }),
  minLevel: integer('min_level').default(1).notNull(),
  questType: questTypeEnum('quest_type').default('KILL_MOB').notNull(),
  targetId: integer('target_id').notNull(), // mobTemplateId, itemTemplateId, or roomTemplateId
  targetCount: integer('target_count').default(1).notNull(),
  introText: text('intro_text').notNull(),
  progressText: text('progress_text').notNull(),
  completeText: text('complete_text').notNull(),
  expReward: integer('exp_reward').default(50).notNull(),
  goldReward: integer('gold_reward').default(25).notNull(),
  itemRewardId: integer('item_reward_id'),
});
export const recipes = pgTable('recipes', {
  id: serial('id').primaryKey(),
  name: varchar('name', { length: 64 }).notNull(),
  stationFlag: varchar('station_flag', { length: 24 }), // e.g., 'FORGE', 'ALCHEMY', or null for anywhere
  minLevel: integer('min_level').default(1).notNull(),
  ingredients: jsonb('ingredients')
    .$type<Array<{ itemTemplateId: number; count: number }>>()
    .default([])
    .notNull(),
  resultItemId: integer('result_item_id')
    .references(() => itemTemplates.id, { onDelete: 'cascade' })
    .notNull(),
  resultCount: integer('result_count').default(1).notNull(),
});
export const playerHouses = pgTable('player_houses', {
  id: serial('id').primaryKey(),
  roomId: integer('room_id')
    .references(() => roomTemplates.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  ownerCharacterId: integer('owner_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  guests: jsonb('guests').$type<string[]>().default([]).notNull(),
  purchasedAt: timestamp('purchased_at').defaultNow().notNull(),
});

export const storageItems = pgTable('storage_items', {
  id: serial('id').primaryKey(),
  ownerCharacterId: integer('owner_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  templateId: integer('template_id')
    .references(() => itemTemplates.id, { onDelete: 'cascade' })
    .notNull(),
  customName: varchar('custom_name', { length: 120 }),
  overrides: jsonb('overrides').$type<Record<string, unknown>>().default({}).notNull(),
});
export const characterBestiary = pgTable(
  'character_bestiary',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    mobTemplateId: integer('mob_template_id')
      .references(() => mobTemplates.id, { onDelete: 'cascade' })
      .notNull(),
    killCount: integer('kill_count').default(0).notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    charMobUnique: uniqueIndex('char_mob_bestiary_idx').on(table.characterId, table.mobTemplateId),
  }),
);
export const marketListings = pgTable('market_listings', {
  id: serial('id').primaryKey(),
  sellerCharacterId: integer('seller_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  sellerName: varchar('seller_name', { length: 32 }).notNull(),
  templateId: integer('template_id')
    .references(() => itemTemplates.id, { onDelete: 'cascade' })
    .notNull(),
  customName: varchar('custom_name', { length: 120 }),
  overrides: jsonb('overrides').$type<Record<string, unknown>>().default({}).notNull(),
  price: integer('price').notNull(),
  status: varchar('status', { length: 16 }).default('ACTIVE').notNull(), // 'ACTIVE' | 'SOLD'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export const notes = pgTable('notes', {
  id: serial('id').primaryKey(),
  boardName: varchar('board_name', { length: 32 }).default('GENERAL').notNull(), // 'GENERAL' | 'STAFF'
  authorName: varchar('author_name', { length: 32 }).notNull(),
  subject: varchar('subject', { length: 100 }).notNull(),
  body: text('body').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const playerMail = pgTable('player_mail', {
  id: serial('id').primaryKey(),
  recipientCharacterId: integer('recipient_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  senderName: varchar('sender_name', { length: 32 }).notNull(),
  subject: varchar('subject', { length: 100 }).notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').default(false).notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorName: varchar('actor_name', { length: 32 }).notNull(),
  actorRole: varchar('actor_role', { length: 16 }).notNull(),
  category: varchar('category', { length: 16 }).notNull(), // 'ADMIN' | 'OLC' | 'WEB_API'
  action: varchar('action', { length: 64 }).notNull(),
  targetType: varchar('target_type', { length: 24 }), // 'ROOM' | 'MOB' | 'ITEM' | 'ZONE' | 'QUEST' | 'RECIPE' | 'SCRIPT' | 'ACCOUNT' | 'PLAYER'
  targetId: integer('target_id'),
  summary: text('summary').notNull(),
  beforeSnapshot: jsonb('before_snapshot').$type<Record<string, unknown> | null>().default(null),
  afterSnapshot: jsonb('after_snapshot').$type<Record<string, unknown> | null>().default(null),
  revertedAt: timestamp('reverted_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});
export const serverFeatures = pgTable('server_features', {
  key: varchar('key', { length: 48 }).primaryKey(),
  enabled: boolean('enabled').default(true).notNull(),
  description: text('description').notNull(),
  updatedBy: varchar('updated_by', { length: 32 }).default('SYSTEM').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});
export const riftLeaderboard = pgTable('rift_leaderboard', {
  id: serial('id').primaryKey(),
  characterId: integer('character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  characterName: varchar('character_name', { length: 32 }).notNull(),
  characterClass: varchar('character_class', { length: 16 }).notNull(),
  remortTier: integer('remort_tier').default(0).notNull(),
  deepestFloor: integer('deepest_floor').notNull(),
  clearTimeSeconds: integer('clear_time_seconds').notNull(),
  achievedAt: timestamp('achieved_at').defaultNow().notNull(),
});
export const characterAliases = pgTable(
  'character_aliases',
  {
    id: serial('id').primaryKey(),
    characterId: integer('character_id')
      .references(() => characters.id, { onDelete: 'cascade' })
      .notNull(),
    aliasName: varchar('alias_name', { length: 32 }).notNull(),
    expansion: varchar('expansion', { length: 200 }).notNull(),
  },
  (table) => ({
    charAliasUnique: uniqueIndex('char_alias_idx').on(table.characterId, table.aliasName),
  }),
);

export const characterMentorships = pgTable('character_mentorships', {
  id: serial('id').primaryKey(),
  mentorCharacterId: integer('mentor_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull(),
  apprenticeCharacterId: integer('apprentice_character_id')
    .references(() => characters.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  status: varchar('status', { length: 16 }).default('ACTIVE').notNull(), // 'ACTIVE' | 'GRADUATED'
  createdAt: timestamp('created_at').defaultNow().notNull(),
  graduatedAt: timestamp('graduated_at'),
});
export const helpEntries = pgTable('help_entries', {
  id: serial('id').primaryKey(),
  topic: varchar('topic', { length: 64 }).notNull().unique(),
  category: varchar('category', { length: 48 }).default('General').notNull(),
  aliases: jsonb('aliases').$type<string[]>().default([]).notNull(),
  usage: text('usage').notNull(),
  description: text('description').notNull(),
  builderOnly: boolean('builder_only').default(false).notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export type HelpEntryRecord = typeof helpEntries.$inferSelect;

export const socials = pgTable('socials', {
  id: serial('id').primaryKey(),
  verb: varchar('verb', { length: 32 }).notNull().unique(),
  charNoArg: text('char_no_arg').notNull(),
  othersNoArg: text('others_no_arg').notNull(),
  charFound: text('char_found').notNull(),
  othersFound: text('others_found').notNull(),
  victFound: text('vict_found').notNull(),
  charAuto: text('char_auto').notNull(),
  othersAuto: text('others_auto').notNull(),
});

export type SocialRecord = typeof socials.$inferSelect;

export const factions = pgTable('factions', {
  id: serial('id').primaryKey(),
  factionKey: varchar('faction_key', { length: 24 }).notNull().unique(),
  name: varchar('name', { length: 80 }).notNull(),
  description: text('description').notNull(),
  rivals: jsonb('rivals').$type<string[]>().default([]).notNull(),
  allies: jsonb('allies').$type<string[]>().default([]).notNull(),
  defaultStanding: integer('default_standing').default(0).notNull(),
});

export type FactionRecord = typeof factions.$inferSelect;

export const bounties = pgTable('bounties', {
  id: serial('id').primaryKey(),
  issuerCharacterId: integer('issuer_character_id').references(() => characters.id, {
    onDelete: 'set null',
  }),
  issuerName: varchar('issuer_name', { length: 32 }).notNull(),
  targetKind: varchar('target_kind', { length: 12 }).notNull(), // 'PLAYER' | 'MOB'
  targetCharacterId: integer('target_character_id').references(() => characters.id, {
    onDelete: 'cascade',
  }),
  targetMobTemplateId: integer('target_mob_template_id').references(() => mobTemplates.id, {
    onDelete: 'cascade',
  }),
  targetName: varchar('target_name', { length: 120 }).notNull(),
  rewardGold: integer('reward_gold').notNull(),
  status: varchar('status', { length: 16 }).default('ACTIVE').notNull(), // 'ACTIVE' | 'CLAIMED' | 'CANCELLED'
  claimedByName: varchar('claimed_by_name', { length: 32 }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type BountyRecord = typeof bounties.$inferSelect;
