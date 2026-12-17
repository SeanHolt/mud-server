import 'dotenv/config';
import { randomBytes, scryptSync } from 'node:crypto';
import { count, eq } from 'drizzle-orm';
import { db, pool } from './index.js';
import {
  accounts,
  characterSkills,
  characters,
  equipmentSets,
  itemInstances,
  itemTemplates,
  mobTemplates,
  quests,
  recipes,
  roomSpawns,
  roomTemplates,
  zones,
} from './schema.js';
import { SEED_ITEMS, SEED_MOBS } from './seedCatalogData.js';
import { SEED_ROOMS, SEED_ZONES } from './seedWorldData.js';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

async function seed() {
  const isFresh = process.argv.includes('--fresh');

  if (isFresh) {
    console.log('Resetting database tables (--fresh)...');
    await pool.query('TRUNCATE TABLE accounts, zones, quests, recipes RESTART IDENTITY CASCADE;');
  } else {
    const [{ value }] = await db.select({ value: count() }).from(zones);
    if (value > 0) {
      console.log('Database already contains zones. Run "npm run db:seed -- --fresh" to wipe and re-seed.');
      await pool.end();
      return;
    }
  }

  // 1. Default Accounts & Characters
  const adminPass = 'admin123';
  const playerPass = 'player123';
  const [adminAcc, playerAcc] = await db
    .insert(accounts)
    .values([
      { username: 'admin', passwordHash: hashPassword(adminPass), role: 'ADMIN' },
      { username: 'player', passwordHash: hashPassword(playerPass), role: 'PLAYER' },
    ])
    .returning();

  const [adminChar, playerChar] = await db
    .insert(characters)
    .values([
      {
        accountId: adminAcc.id,
        name: 'Aurelius',
        characterClass: 'MAGE',
        level: 50,
        exp: 4900,
        gold: 25000,
        hp: 900,
        maxHp: 900,
        mana: 1400,
        maxMana: 1400,
        stats: { str: 14, dex: 16, con: 16, int: 24, wis: 20 },
        roomId: 1,
      },
      {
        accountId: playerAcc.id,
        name: 'Roland',
        characterClass: 'WARRIOR',
        level: 1,
        exp: 0,
        gold: 100,
        hp: 120,
        maxHp: 120,
        mana: 30,
        maxMana: 30,
        stats: { str: 16, dex: 13, con: 15, int: 9, wis: 10 },
        roomId: 1,
      },
    ])
    .returning();

  // 2. Insert Zones
  const zoneKeyToId = new Map<string, number>();
  for (const z of SEED_ZONES) {
    const [inserted] = await db
      .insert(zones)
      .values({
        name: z.name,
        minLevel: z.minLevel,
        maxLevel: z.maxLevel,
        resetIntervalMinutes: z.resetIntervalMinutes,
      })
      .returning();
    zoneKeyToId.set(z.key, inserted.id);
  }

  // 3. Insert Rooms
  const roomKeyToId = new Map<string, number>();
  for (const r of SEED_ROOMS) {
    const [inserted] = await db
      .insert(roomTemplates)
      .values({
        zoneId: zoneKeyToId.get(r.zoneKey)!,
        title: r.title,
        description: r.description,
        flags: r.flags,
        exits: {},
      })
      .returning();
    roomKeyToId.set(r.key, inserted.id);
  }

  // 4. Insert Items
  const itemKeyToId = new Map<string, number>();
  for (const it of SEED_ITEMS) {
    const [inserted] = await db
      .insert(itemTemplates)
      .values({
        zoneId: zoneKeyToId.get(it.zoneKey)!,
        keywords: it.keywords,
        shortDesc: it.shortDesc,
        longDesc: it.longDesc,
        itemType: it.itemType,
        wearSlot: it.wearSlot,
        setName: it.setName ?? null,
        properties: it.properties,
      })
      .returning();
    itemKeyToId.set(it.key, inserted.id);
  }
  // 5. Remap & Link Room Exits
  for (const r of SEED_ROOMS) {
    const dbRoomId = roomKeyToId.get(r.key)!;
    const exits: Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }> = {};
    for (const [dir, ex] of Object.entries(r.exits)) {
      const targetRoomId = roomKeyToId.get(ex.targetKey);
      if (!targetRoomId) continue;
      exits[dir] = {
        targetRoomId,
        ...(ex.doorFlags ? { doorFlags: ex.doorFlags } : {}),
        ...(ex.keyItemKey ? { keyItemId: itemKeyToId.get(ex.keyItemKey) } : {}),
      };
    }
    await db.update(roomTemplates).set({ exits }).where(eq(roomTemplates.id, dbRoomId));
  }
  await db
    .insert(equipmentSets)
    .values({
      name: 'CelestialAscendant',
      displayName: 'Regalia of the Celestial Ascendant',
      tiers: [
        {
          piecesRequired: 2,
          ac: 15,
          maxHp: 200,
          maxMana: 200,
        },
        {
          piecesRequired: 4,
          ac: 30,
          hitroll: 8,
          damroll: 8,
          str: 3,
          dex: 3,
          con: 3,
          int: 3,
          wis: 3,
        },
        {
          piecesRequired: 5,
          ac: 55,
          hitroll: 16,
          damroll: 18,
          str: 6,
          dex: 6,
          con: 6,
          int: 6,
          wis: 6,
          maxHp: 650,
          maxMana: 650,
          affects: ['SANCTUARY', 'HASTE'],
        },
      ],
    })
    .onConflictDoNothing();

  // Seed Max-Level Endgame Raid Tester: "Mordist" (Level 50 Cleric) on the 'player' account
  const [mordist] = await db
    .insert(characters)
    .values({
      accountId: playerAcc.id,
      name: 'Mordist',
      characterClass: 'CLERIC',
      level: 50,
      exp: 0,
      talentPoints: 15,
      ascensionExp: 0,
      trains: 10,
      practices: 20,
      gold: 25000,
      bankGold: 50000,
      hp: 2500,
      maxHp: 2500,
      mana: 3000,
      maxMana: 3000,
      moves: 250,
      maxMoves: 250,
      stats: { str: 25, dex: 22, con: 25, int: 25, wis: 25 },
      roomId: roomKeyToId.get('mid_square') ?? 1,
      flags: { race: 'DWARF', autoexit: true, autogold: true, autoloot: true },
    })
    .returning();

  // Master all Cleric skills & defensive passives to 100%
  const mordistSkills = [
    'heal',
    'smite',
    'cure serious',
    'holy word',
    'divine restoration',
    'bless',
    'armor',
    'haste',
    'dodge',
    'parry',
  ];
  await db.insert(characterSkills).values(
    mordistSkills.map((skillName) => ({
      characterId: mordist.id,
      skillName,
      proficiency: 100,
    })),
  );

  // Equip full endgame raid gear across slots + stock inventory potions
  const fallbackItemId = Array.from(itemKeyToId.values())[0];
  const getTpl = (key: string) => itemKeyToId.get(key) ?? fallbackItemId;

  await db.insert(itemInstances).values([
    {
      templateId: getTpl('i_soul_reaver'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'WIELD',
      customName: '{YDawnbreaker, Hammer of the High Seraph{x',
      overrides: {
        damageDice: '5d10+18',
        hitroll: 12,
        damroll: 14,
        wis: 4,
        str: 3,
        procSpell: 'smite',
        procChance: 35,
      },
    },
    {
      templateId: getTpl('i_iron_shield'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'SHIELD',
      customName: '{WAegis of the Eternal Dawn{x',
      overrides: {
        ac: 18,
        con: 4,
        wis: 3,
        maxHp: 250,
        wearAffects: ['SANCTUARY'],
      },
    },
    {
      templateId: getTpl('i_ember_belt'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'WAIST',
      customName: '{YGirdle of Celestial Might{x',
      overrides: {
        ac: 8,
        str: 4,
        con: 4,
        maxHp: 200,
      },
    },
    {
      templateId: getTpl('i_bracer_haste'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'WRIST_L',
      customName: '{CBracer of Blinding Prayer{x',
      overrides: {
        ac: 6,
        dex: 3,
        hitroll: 4,
        wearAffects: ['HASTE'],
      },
    },
    {
      templateId: getTpl('i_wolf_cloak'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'BACK',
      customName: '{MMantle of the Starlit Sanctum{x',
      overrides: {
        ac: 9,
        wis: 4,
        int: 3,
        maxMana: 200,
      },
    },
    {
      templateId: getTpl('i_ring_sanc'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'FINGER_L',
      customName: '{YSignet of the High Hierophant{x',
      overrides: {
        ac: 5,
        wis: 4,
        maxHp: 150,
        maxMana: 150,
      },
    },
    {
      templateId: getTpl('i_lantern'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'LIGHT',
      customName: '{WStarlight Beacon of Midgaard{x',
      overrides: {
        ac: 4,
        wis: 2,
        wearAffects: ['INFRAVISION', 'DETECT INVIS'],
      },
    },
    {
      templateId: getTpl('i_celestial_helm'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'HEAD',
      overrides: { bound: true },
    },
    {
      templateId: getTpl('i_celestial_plate'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'BODY',
      overrides: { bound: true },
    },
    {
      templateId: getTpl('i_celestial_gauntlets'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'HANDS',
      overrides: { bound: true },
    },
    {
      templateId: getTpl('i_celestial_leggings'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'LEGS',
      overrides: { bound: true },
    },
    {
      templateId: getTpl('i_celestial_boots'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'FEET',
      overrides: { bound: true },
    },
    // Stock inventory with extra healing & mana potions for raid testing
    {
      templateId: getTpl('i_potion_heal'),
      ownerCharacterId: mordist.id,
      equippedSlot: null,
      overrides: { healHp: 500 },
    },
    {
      templateId: getTpl('i_potion_heal'),
      ownerCharacterId: mordist.id,
      equippedSlot: null,
      overrides: { healHp: 500 },
    },
    {
      templateId: getTpl('i_potion_mana'),
      ownerCharacterId: mordist.id,
      equippedSlot: null,
      overrides: { healMana: 500 },
    },
    {
      templateId: getTpl('i_potion_mana'),
      ownerCharacterId: mordist.id,
      equippedSlot: null,
      overrides: { healMana: 500 },
    },
  ]);

  // 6. Insert Mobs (with shop flags & per-mob LOOT_<itemId>_<chance> tables)
  const mobKeyToId = new Map<string, number>();
  for (const m of SEED_MOBS) {
    const shopFlags = (m.shopItemKeys ?? [])
      .map((k) => itemKeyToId.get(k))
      .filter((id): id is number => Boolean(id))
      .map((id) => `SHOP_${id}`);

    const mobLoads = (m.lootDrops ?? [])
      .map((drop) => {
        const itemId = itemKeyToId.get(drop.itemKey);
        const itemDef = SEED_ITEMS.find((it) => it.key === drop.itemKey);
        if (!itemId) return null;
        const location: 'EQUIP' | 'INVENTORY' = itemDef?.wearSlot ? 'EQUIP' : 'INVENTORY';
        return { itemTemplateId: itemId, location, loadChance: drop.chance };
      })
      .filter(
        (entry): entry is { itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number } =>
          Boolean(entry),
      );

    const [inserted] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zoneKeyToId.get(m.zoneKey)!,
        keywords: m.keywords,
        shortDesc: m.shortDesc,
        longDesc: m.longDesc,
        level: m.level,
        maxHp: m.maxHp,
        damageDice: m.damageDice,
        expReward: m.expReward,
        goldReward: m.goldReward,
        aiFlags: [...m.aiFlags, ...shopFlags],
      })
      .returning();
    mobKeyToId.set(m.key, inserted.id);

    const targetSpawnRoomId = roomKeyToId.get(m.spawnRoomKey);
    if (targetSpawnRoomId) {
      await db.insert(roomSpawns).values({
        roomId: targetSpawnRoomId,
        kind: 'MOB',
        templateId: inserted.id,
        maxRoom: 1,
        maxWorld: null,
        loadChance: 100,
        mobLoads,
      });
    }
  }

  // 7. Quests & Crafting Recipes
  await db.insert(quests).values([
    {
      name: 'Wolves at the Gate',
      giverMobId: mobKeyToId.get('m_ranger')!,
      minLevel: 1,
      questType: 'KILL_MOB',
      targetId: mobKeyToId.get('m_wolf')!,
      targetCount: 2,
      introText: 'Timber wolves have been ambushing travelers on the forest trail. Cull two of them for me!',
      progressText: 'Have you tracked down those timber wolves yet?',
      completeText: 'Fine work! Take this healing potion and gold for keeping the road safe.',
      expReward: 120,
      goldReward: 50,
      itemRewardId: itemKeyToId.get('i_potion_heal')!,
    },
    {
      name: 'Bandit Menace',
      giverMobId: mobKeyToId.get('m_ranger')!,
      minLevel: 3,
      questType: 'KILL_MOB',
      targetId: mobKeyToId.get('m_bandit_chief')!,
      targetCount: 1,
      introText: 'Varek and his bandits have set up camp north of the thicket. Put an end to their raids!',
      progressText: 'Varek still hides in his camp north of the Hollow Oak Thicket.',
      completeText: 'Midgaard owes you a debt! Wear these ranger boots on your travels.',
      expReward: 250,
      goldReward: 120,
      itemRewardId: itemKeyToId.get('i_ranger_boots')!,
    },
    {
      name: 'Purge the Sunken Altar',
      giverMobId: mobKeyToId.get('m_ranger')!,
      minLevel: 6,
      questType: 'KILL_MOB',
      targetId: mobKeyToId.get('m_lich')!,
      targetCount: 1,
      introText:
        'Malakor the Bone Lich has awakened beneath our watchpost. Descend into the catacombs and destroy him!',
      progressText: 'Malakor still defiles the obsidian altar below. Bring holy magic if you can!',
      completeText: 'The shadows in the woods are lifting! Accept this Runeblade as our gratitude.',
      expReward: 650,
      goldReward: 350,
      itemRewardId: itemKeyToId.get('i_inferno_blade')!,
    },
    {
      name: 'Slayer of the Cinder Wyrm',
      giverMobId: mobKeyToId.get('m_guard')!,
      minLevel: 15,
      questType: 'KILL_MOB',
      targetId: mobKeyToId.get('m_wyrm')!,
      targetCount: 1,
      introText:
        'Scouts report the ancient dragon Ignis has claimed the Obsidian Citadel high in Dragonspire Peaks!',
      progressText: 'Ignis still reigns atop Dragonspire Peaks. Ice magic pierces his scales!',
      completeText: 'Songs of your triumph will echo through Midgaard forever! Claim Soulreaver!',
      expReward: 2500,
      goldReward: 1500,
      itemRewardId: itemKeyToId.get('i_soul_reaver')!,
    },
  ]);

  await db.insert(recipes).values([
    {
      name: 'Steel Broadsword',
      stationFlag: 'FORGE',
      minLevel: 1,
      ingredients: [{ itemTemplateId: itemKeyToId.get('i_iron_ore')!, count: 2 }],
      resultItemId: itemKeyToId.get('i_steel_broadsword')!,
      resultCount: 1,
    },
    {
      name: 'Silverleaf Draught',
      stationFlag: null,
      minLevel: 1,
      ingredients: [{ itemTemplateId: itemKeyToId.get('i_silverleaf')!, count: 2 }],
      resultItemId: itemKeyToId.get('i_potion_heal')!,
      resultCount: 1,
    },
    {
      name: 'Reinforced Kite Shield',
      stationFlag: 'FORGE',
      minLevel: 2,
      ingredients: [{ itemTemplateId: itemKeyToId.get('i_iron_ore')!, count: 3 }],
      resultItemId: itemKeyToId.get('i_iron_shield')!,
      resultCount: 1,
    },
    {
      name: 'Sapphire Arcane Elixir',
      stationFlag: 'ALCHEMY',
      minLevel: 2,
      ingredients: [{ itemTemplateId: itemKeyToId.get('i_silverleaf')!, count: 3 }],
      resultItemId: itemKeyToId.get('i_potion_mana')!,
      resultCount: 1,
    },
  ]);

  // 8. Starter Gear for Default Characters
  await db.insert(itemInstances).values([
    { templateId: itemKeyToId.get('i_shortsword')!, ownerCharacterId: playerChar.id, equippedSlot: 'WIELD' },
    { templateId: itemKeyToId.get('i_leather_vest')!, ownerCharacterId: playerChar.id, equippedSlot: 'BODY' },
    { templateId: itemKeyToId.get('i_potion_heal')!, ownerCharacterId: playerChar.id, equippedSlot: null },
    { templateId: itemKeyToId.get('i_soul_reaver')!, ownerCharacterId: adminChar.id, equippedSlot: 'WIELD' },
    { templateId: itemKeyToId.get('i_dragon_plate')!, ownerCharacterId: adminChar.id, equippedSlot: 'BODY' },
    { templateId: itemKeyToId.get('i_ring_sanc')!, ownerCharacterId: adminChar.id, equippedSlot: 'FINGER_L' },
    {
      templateId: itemKeyToId.get('i_bracer_haste')!,
      ownerCharacterId: adminChar.id,
      equippedSlot: 'WRIST_L',
    },
    { templateId: itemKeyToId.get('i_crypt_key')!, ownerCharacterId: adminChar.id, equippedSlot: null },
  ]);

  console.log('\n======================================================');
  console.log(' Massive Multi-Zone World Seeded Successfully!');
  console.log('======================================================');
  console.log(
    ` Admin Account : username = "admin"  | password = "${adminPass}" | character = Aurelius (Lvl ${adminChar.level} ${adminChar.characterClass})`,
  );
  console.log(
    ` Player Account: username = "player" | password = "${playerPass}" | character = Roland (Lvl 1 Warrior)`,
  );
  console.log(
    ` World Totals  : ${SEED_ZONES.length} Zones | ${SEED_ROOMS.length} Rooms | ${SEED_MOBS.length} Mobs | ${SEED_ITEMS.length} Items`,
  );
  console.log('======================================================\n');

  await pool.end();
}

seed().catch((err) => {
  console.error('Seed error:', err);
  process.exit(1);
});
