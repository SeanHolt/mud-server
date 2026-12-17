import { eq } from 'drizzle-orm';
import { db } from './index.js';
import { equipmentSets, itemTemplates, mobTemplates, roomSpawns, roomTemplates, zones } from './schema.js';

export async function seedLevel110MythicZone(
  nexusRoomId: number,
): Promise<{ zoneId: number; entranceRoomId: number; name: string }> {
  const zoneName = 'The Astral Throne of Eternity';
  const [zoneRow] = await db
    .insert(zones)
    .values({
      name: zoneName,
      resetIntervalMinutes: 20,
      minLevel: 108,
      maxLevel: 115,
    })
    .returning();

  // Register 6-piece Mythic Equipment Set bonus
  await db
    .insert(equipmentSets)
    .values({
      name: 'EternityAscendant',
      displayName: 'Regalia of the Eternal Astral Throne',
      tiers: [
        { piecesRequired: 2, ac: 15, maxHp: 350, maxMana: 350, hitroll: 5 },
        { piecesRequired: 4, str: 5, dex: 5, con: 5, int: 5, wis: 5, damroll: 10, affects: ['HASTE'] },
        {
          piecesRequired: 6,
          ac: 30,
          maxHp: 750,
          maxMana: 750,
          hitroll: 12,
          damroll: 15,
          affects: ['SANCTUARY', 'FIRESHIELD'],
        },
      ],
    })
    .onConflictDoNothing();

  // 18 Mythic Rare-Load Items covering EVERY single equipment slot + Sanctum Key
  const createdItems = await db
    .insert(itemTemplates)
    .values([
      // 0: LIGHT
      {
        zoneId: zoneRow.id,
        keywords: 'eternal starlight prism lantern light',
        shortDesc: '{YPrism of Eternal Starlight{x',
        longDesc: 'A suspended crystalline prism blazing with timeless astral radiance floats here.',
        itemType: 'ARMOR',
        wearSlot: 'LIGHT',
        properties: {
          ac: 8,
          wis: 4,
          int: 4,
          maxMana: 200,
          wearAffects: ['INFRAVISION', 'DETECT_INVIS'],
          minLevel: 105,
          bindOnEquip: true,
          value: 18000,
        },
      },
      // 1: HEAD (Set 1/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity diadem crown helm ascendant',
        shortDesc: '{MDiadem of the Eternal Sovereign{x',
        longDesc: 'A floating crown of star-forged platinum hums with cosmic authority.',
        itemType: 'ARMOR',
        wearSlot: 'HEAD',
        setName: 'EternityAscendant',
        properties: {
          ac: 22,
          int: 5,
          wis: 5,
          maxHp: 220,
          maxMana: 260,
          minLevel: 108,
          bindOnEquip: true,
          value: 24000,
        },
      },
      // 2: NECK
      {
        zoneId: zoneRow.id,
        keywords: 'chronarch gorget amulet neck',
        shortDesc: '{CChronarch’s Timeless Gorget{x',
        longDesc: 'An ornate astral-steel gorget etched with spinning hourglass runes lies here.',
        itemType: 'ARMOR',
        wearSlot: 'NECK',
        properties: {
          ac: 14,
          con: 4,
          wis: 4,
          maxHp: 200,
          wearSpell: 'bless',
          minLevel: 106,
          bindOnEquip: true,
          value: 19500,
        },
      },
      // 3: BODY (Set 2/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity worldplate breastplate armor ascendant',
        shortDesc: '{MWorldplate of the Astral Throne{x',
        longDesc: 'Colossal celestial-alloy plate armor shimmering with nebula veins rests here.',
        itemType: 'ARMOR',
        wearSlot: 'BODY',
        setName: 'EternityAscendant',
        properties: {
          ac: 42,
          str: 6,
          con: 6,
          maxHp: 450,
          maxMana: 200,
          minLevel: 110,
          bindOnEquip: true,
          value: 35000,
        },
      },
      // 4: BACK (Container + Stats)
      {
        zoneId: zoneRow.id,
        keywords: 'astral riftcloak mantle cloak back',
        shortDesc: '{CMantle of the Endless Void{x',
        longDesc: 'A flowing cloak woven from midnight starlight folds neatly on the ground.',
        itemType: 'CONTAINER',
        wearSlot: 'BACK',
        properties: {
          ac: 14,
          dex: 5,
          int: 4,
          capacity: 35,
          maxMana: 180,
          minLevel: 106,
          bindOnEquip: true,
          value: 21000,
        },
      },
      // 5: WAIST
      {
        zoneId: zoneRow.id,
        keywords: 'singularity girdle belt waist',
        shortDesc: '{RGirdle of the Collapsing Star{x',
        longDesc: 'A heavy belt bound by a miniature captive singularity pulses with gravity.',
        itemType: 'ARMOR',
        wearSlot: 'WAIST',
        properties: {
          ac: 15,
          str: 5,
          con: 5,
          damroll: 6,
          maxHp: 180,
          minLevel: 107,
          bindOnEquip: true,
          value: 20500,
        },
      },
      // 6: ARMS (Set 3/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity vambraces sleeves arms ascendant',
        shortDesc: '{MVambraces of Cosmic Bastion{x',
        longDesc: 'Articulated astral-alloy armguards engraved with celestial wards rest here.',
        itemType: 'ARMOR',
        wearSlot: 'ARMS',
        setName: 'EternityAscendant',
        properties: {
          ac: 18,
          str: 4,
          dex: 4,
          hitroll: 5,
          damroll: 5,
          minLevel: 108,
          bindOnEquip: true,
          value: 22000,
        },
      },
      // 7: HANDS (Set 4/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity gauntlets gloves hands ascendant',
        shortDesc: '{MGauntlets of the Starforged Fist{x',
        longDesc: 'Heavy star-metal gauntlets crackling with golden lightning lie here.',
        itemType: 'ARMOR',
        wearSlot: 'HANDS',
        setName: 'EternityAscendant',
        properties: {
          ac: 18,
          str: 5,
          dex: 3,
          hitroll: 7,
          damroll: 8,
          minLevel: 108,
          bindOnEquip: true,
          value: 23000,
        },
      },
      // 8: WRIST (Paired Slot 1 & 2)
      {
        zoneId: zoneRow.id,
        keywords: 'aeon cuff bracer wrist',
        shortDesc: '{CAeon-Forged Warp Bracer{x',
        longDesc: 'A sleek chrono-metal bracer humming with temporal acceleration rests here.',
        itemType: 'ARMOR',
        wearSlot: 'WRIST',
        properties: {
          ac: 12,
          dex: 4,
          hitroll: 5,
          damroll: 4,
          wearSpell: 'haste',
          minLevel: 106,
          bindOnEquip: true,
          value: 19000,
        },
      },
      // 9: FINGER (Paired Slot 1 & 2)
      {
        zoneId: zoneRow.id,
        keywords: 'infinity signet ring finger',
        shortDesc: '{YSignet Ring of Unbroken Eternity{x',
        longDesc: 'A seamless loop of pure astral gold radiates an impenetrable sanctuary aura.',
        itemType: 'ARMOR',
        wearSlot: 'FINGER',
        properties: {
          ac: 12,
          wis: 4,
          con: 4,
          maxHp: 180,
          maxMana: 180,
          wearSpell: 'sanctuary',
          minLevel: 107,
          bindOnEquip: true,
          value: 22500,
        },
      },
      // 10: LEGS (Set 5/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity greaves legplates legs ascendant',
        shortDesc: '{MGreaves of the Astral Vanguard{x',
        longDesc: 'Towering star-metal legplates etched with constellations lie here.',
        itemType: 'ARMOR',
        wearSlot: 'LEGS',
        setName: 'EternityAscendant',
        properties: { ac: 24, con: 5, dex: 4, maxHp: 280, minLevel: 108, bindOnEquip: true, value: 25000 },
      },
      // 11: FEET (Set 6/6)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity sabatons boots feet ascendant',
        shortDesc: '{MSabatons of the Voidwalker{x',
        longDesc: 'Winged celestial sabatons hover a fraction of an inch above the floor.',
        itemType: 'ARMOR',
        wearSlot: 'FEET',
        setName: 'EternityAscendant',
        properties: {
          ac: 18,
          dex: 6,
          wis: 3,
          hitroll: 6,
          maxMana: 160,
          minLevel: 108,
          bindOnEquip: true,
          value: 22500,
        },
      },
      // 12: WIELD (Primary Mythic Sword — SLASH)
      {
        zoneId: zoneRow.id,
        keywords: 'eternity worldbreaker greatsword blade sword weapon',
        shortDesc: '{RWorldbreaker, Blade of the First Dawn{x',
        longDesc: 'A colossal astral greatsword blazing with solar fire rests embedded in the stone.',
        itemType: 'WEAPON',
        wearSlot: 'WIELD',
        properties: {
          damageDice: '14d12+68',
          damageType: 'SLASH',
          hitroll: 14,
          damroll: 16,
          str: 6,
          procSpell: 'meteor swarm',
          procChance: 30,
          minLevel: 110,
          bindOnEquip: true,
          value: 45000,
        },
      },
      // 13: SECOND (Off-Hand Dual-Wield Dagger — PIERCE)
      {
        zoneId: zoneRow.id,
        keywords: 'voidfang stiletto dagger offhand weapon',
        shortDesc: '{MVoidfang, Stiletto of the Eclipse{x',
        longDesc: 'A razor-thin obsidian stiletto dripping with shadow essence lies here.',
        itemType: 'WEAPON',
        wearSlot: 'WIELD',
        properties: {
          damageDice: '10d10+45',
          damageType: 'PIERCE',
          hitroll: 12,
          damroll: 12,
          dex: 6,
          procSpell: 'life drain',
          procChance: 28,
          minLevel: 108,
          bindOnEquip: true,
          value: 34000,
        },
      },
      // 14: SHIELD
      {
        zoneId: zoneRow.id,
        keywords: 'bastion aegis tower shield',
        shortDesc: '{YAegis of the Unyielding Sun{x',
        longDesc: 'An immense golden tower shield engraved with a blazing sun rests here.',
        itemType: 'ARMOR',
        wearSlot: 'SHIELD',
        properties: { ac: 28, con: 6, str: 3, maxHp: 350, minLevel: 109, bindOnEquip: true, value: 32000 },
      },
      // 15: HOLD
      {
        zoneId: zoneRow.id,
        keywords: 'codex astral orb tome hold',
        shortDesc: '{CCodex of Infinite Realities{x',
        longDesc: 'An ancient floating grimoire bound in star-leather turns its own pages.',
        itemType: 'ARMOR',
        wearSlot: 'HOLD',
        properties: {
          ac: 10,
          int: 7,
          wis: 6,
          maxMana: 400,
          hitroll: 6,
          minLevel: 109,
          bindOnEquip: true,
          value: 31000,
        },
      },
      // 16: Mythic Staff for Monks / Mages (BLUDGEON)
      {
        zoneId: zoneRow.id,
        keywords: 'staff eternity pillar quarterstaff weapon',
        shortDesc: '{CPillar of the Astral Spire{x',
        longDesc: 'A flawless white-gold quarterstaff humming with resonant chi rests here.',
        itemType: 'WEAPON',
        wearSlot: 'WIELD',
        properties: {
          damageDice: '13d12+62',
          damageType: 'BLUDGEON',
          hitroll: 14,
          damroll: 14,
          dex: 5,
          wis: 6,
          int: 6,
          maxMana: 300,
          minLevel: 110,
          bindOnEquip: true,
          value: 42000,
        },
      },
      // 17: Inner Sanctum Key
      {
        zoneId: zoneRow.id,
        keywords: 'eternity chronarch sanctum key',
        shortDesc: '{YKey to the Throne of Eternity{x',
        longDesc: 'A crystalline key resonating with timeless frequencies lies here.',
        itemType: 'KEY',
        wearSlot: null,
        properties: { keyId: 9999, value: 500 },
      },
    ])
    .returning();
  const [
    lightPrism,
    headCrown,
    neckGorget,
    bodyPlate,
    backCloak,
    waistBelt,
    armsVamb,
    handsGaunt,
    wristBracer,
    fingerRing,
    legsGreaves,
    feetBoots,
    wieldSword,
    secondDagger,
    shieldAegis,
    holdCodex,
    staffSpire,
    sanctumKey,
  ] = createdItems;

  const ROOM_COUNT = 55;
  const roomInserts = [];
  for (let i = 0; i < ROOM_COUNT; i++) {
    const isEntrance = i === 0;
    const isBossRoom = i === ROOM_COUNT - 1;
    const isSafe = i === 0 || i === 25;
    roomInserts.push({
      zoneId: zoneRow.id,
      title: isEntrance
        ? '{MThe Astral Throne of Eternity — Starlight Bastion{x'
        : isBossRoom
          ? '{RThe Astral Throne — Sanctum of Chronarch Vael’thar{x'
          : `{CEternal Causeway of Stars (#${i + 1}){x`,
      description: isEntrance
        ? 'You stand upon a suspended bastion of star-forged marble overlooking the swirling cosmos (Levels 108-115). Only the mightiest legends survive beyond.'
        : isBossRoom
          ? 'Time itself fractures around a colossal throne of living starlight. Chronarch Vael’thar gazes down upon you!'
          : 'Bridges of solidified starlight span an endless celestial abyss lit by colliding nebulae.',
      exits: {},
      flags: isSafe ? ['SAFE', 'NO_MOB'] : [],
    });
  }

  const insertedRooms = await db.insert(roomTemplates).values(roomInserts).returning();
  const exitMaps: Array<Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }>> =
    insertedRooms.map(() => ({}));

  exitMaps[0]['up'] = { targetRoomId: nexusRoomId };
  for (let i = 0; i < 24; i++) {
    exitMaps[i]['north'] = { targetRoomId: insertedRooms[i + 1].id };
    exitMaps[i + 1]['south'] = { targetRoomId: insertedRooms[i].id };
  }
  exitMaps[10]['east'] = { targetRoomId: insertedRooms[25].id };
  exitMaps[25]['west'] = { targetRoomId: insertedRooms[10].id };
  for (let i = 25; i < 39; i++) {
    exitMaps[i]['east'] = { targetRoomId: insertedRooms[i + 1].id };
    exitMaps[i + 1]['west'] = { targetRoomId: insertedRooms[i].id };
  }
  exitMaps[18]['west'] = { targetRoomId: insertedRooms[40].id };
  exitMaps[40]['east'] = { targetRoomId: insertedRooms[18].id };
  for (let i = 40; i < 53; i++) {
    exitMaps[i]['west'] = { targetRoomId: insertedRooms[i + 1].id };
    exitMaps[i + 1]['east'] = { targetRoomId: insertedRooms[i].id };
  }
  exitMaps[24]['north'] = {
    targetRoomId: insertedRooms[54].id,
    doorFlags: ['DOOR', 'CLOSED', 'LOCKED'],
    keyItemId: 9999,
  };
  exitMaps[54]['south'] = {
    targetRoomId: insertedRooms[24].id,
    doorFlags: ['DOOR', 'CLOSED'],
  };

  for (let i = 0; i < insertedRooms.length; i++) {
    await db
      .update(roomTemplates)
      .set({ exits: exitMaps[i] })
      .where(eq(roomTemplates.id, insertedRooms[i].id));
  }

  const spawnRows: Array<{
    roomId: number;
    kind: 'MOB';
    templateId: number;
    maxRoom: number;
    maxWorld: number;
    loadChance: number;
    mobLoads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }>;
  }> = [];

  // 4 Trash Mob Archetypes (Levels 108-111) carrying rare-load minor & paired slots (6-8% chance)
  const trashDefs: Array<{
    name: string;
    kw: string;
    lvl: number;
    hp: number;
    dice: string;
    loads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }>;
  }> = [
    {
      name: 'an Astral Riftstalker',
      kw: 'astral riftstalker void',
      lvl: 108,
      hp: 4200,
      dice: '11d12+62',
      loads: [
        { itemTemplateId: lightPrism.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: wristBracer.id, location: 'EQUIP', loadChance: 100 },
      ],
    },
    {
      name: 'a Starforged Sentinel',
      kw: 'starforged sentinel construct',
      lvl: 109,
      hp: 4600,
      dice: '12d12+65',
      loads: [
        { itemTemplateId: neckGorget.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: waistBelt.id, location: 'EQUIP', loadChance: 100 },
      ],
    },
    {
      name: 'a Voidwoven Archon',
      kw: 'voidwoven archon mage',
      lvl: 110,
      hp: 4900,
      dice: '12d12+68',
      loads: [
        { itemTemplateId: backCloak.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: fingerRing.id, location: 'INVENTORY', loadChance: 100 },
      ],
    },
    {
      name: 'a Chrono-Bound Ravager',
      kw: 'chrono bound ravager warrior',
      lvl: 111,
      hp: 5300,
      dice: '13d12+72',
      loads: [
        { itemTemplateId: feetBoots.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: armsVamb.id, location: 'EQUIP', loadChance: 100 },
      ],
    },
  ];

  for (let t = 0; t < trashDefs.length; t++) {
    const td = trashDefs[t];
    const [mRow] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zoneRow.id,
        keywords: td.kw,
        shortDesc: td.name,
        longDesc: `${td.name} patrols the starlight causeway.`,
        level: td.lvl,
        maxHp: td.hp,
        damageDice: td.dice,
        expReward: td.lvl * 95,
        goldReward: td.lvl * 25,
        aiFlags: ['WANDER', 'FACTION_ABYSSAL', 'WEAK_FORCE'],
      })
      .returning();

    for (let copy = 0; copy < 9; copy++) {
      const roomIdx = 1 + ((t * 13 + copy * 5) % 52);
      spawnRows.push({
        roomId: insertedRooms[roomIdx].id,
        kind: 'MOB',
        templateId: mRow.id,
        maxRoom: 2,
        maxWorld: 9,
        loadChance: 100,
        mobLoads: td.loads,
      });
    }
  }

  // 2 Elite Guardians (Levels 112-113) carrying rare-load set pieces & off-hand/shield (14-18% chance)
  const eliteDefs: Array<{
    name: string;
    kw: string;
    lvl: number;
    hp: number;
    dice: string;
    loads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }>;
  }> = [
    {
      name: 'Solaris Grand Templar',
      kw: 'solaris grand templar elite',
      lvl: 112,
      hp: 7800,
      dice: '14d12+80',
      loads: [
        { itemTemplateId: handsGaunt.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: legsGreaves.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: shieldAegis.id, location: 'EQUIP', loadChance: 100 },
      ],
    },
    {
      name: 'Eclipse Shadowblade Executioner',
      kw: 'eclipse shadowblade executioner elite',
      lvl: 113,
      hp: 8200,
      dice: '15d12+84',
      loads: [
        { itemTemplateId: headCrown.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: secondDagger.id, location: 'EQUIP', loadChance: 100 },
        { itemTemplateId: holdCodex.id, location: 'EQUIP', loadChance: 100 },
      ],
    },
  ];

  for (let e = 0; e < eliteDefs.length; e++) {
    const ed = eliteDefs[e];
    const [eRow] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zoneRow.id,
        keywords: ed.kw,
        shortDesc: `{C${ed.name}{x`,
        longDesc: `{C${ed.name}{x stands vigil over the celestial bridge!`,
        level: ed.lvl,
        maxHp: ed.hp,
        damageDice: ed.dice,
        expReward: ed.lvl * 165,
        goldReward: ed.lvl * 45,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'FACTION_ABYSSAL', 'WEAK_PIERCE'],
      })
      .returning();

    for (let copy = 0; copy < 3; copy++) {
      const roomIdx = 16 + ((e * 19 + copy * 11) % 36);
      spawnRows.push({
        roomId: insertedRooms[roomIdx].id,
        kind: 'MOB',
        templateId: eRow.id,
        maxRoom: 1,
        maxWorld: 3,
        loadChance: 100,
        mobLoads: ed.loads,
      });
    }
  }

  // Mini-Boss (Level 114): carries Sanctum Key (100%) + rare set pieces
  const [miniRow] = await db
    .insert(mobTemplates)
    .values({
      zoneId: zoneRow.id,
      keywords: 'astrolabe warden hyperion miniboss',
      shortDesc: '{YHyperion, Warden of the Astrolabe{x',
      longDesc: '{YHyperion, Warden of the Astrolabe{x bars the approach to the Inner Sanctum!',
      level: 114,
      maxHp: 13500,
      damageDice: '16d12+95',
      expReward: 28000,
      goldReward: 8500,
      aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'FACTION_ABYSSAL', 'WEAK_BLUDGEON'],
    })
    .returning();
  spawnRows.push({
    roomId: insertedRooms[39].id,
    kind: 'MOB',
    templateId: miniRow.id,
    maxRoom: 1,
    maxWorld: 1,
    loadChance: 100,
    mobLoads: [
      { itemTemplateId: sanctumKey.id, location: 'INVENTORY', loadChance: 100 },
      { itemTemplateId: legsGreaves.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: armsVamb.id, location: 'EQUIP', loadChance: 100 },
    ],
  });

  // Mythic End-Boss (Level 115): rare-load Sovereign Body, Primary Sword, Monk Staff, Shield & Hold
  const [bossRow] = await db
    .insert(mobTemplates)
    .values({
      zoneId: zoneRow.id,
      keywords: 'chronarch vaelthar weaver eternity boss',
      shortDesc: '{RChronarch Vael’thar, Weaver of Eternity{x',
      longDesc:
        '{RChronarch Vael’thar, Weaver of Eternity{x towers above the Astral Throne, bending time itself!',
      level: 115,
      maxHp: 24000,
      damageDice: '18d12+115',
      expReward: 65000,
      goldReward: 20000,
      aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'BOSS_CLEAVE', 'FACTION_ABYSSAL', 'WEAK_FORCE'],
    })
    .returning();
  spawnRows.push({
    roomId: insertedRooms[54].id,
    kind: 'MOB',
    templateId: bossRow.id,
    maxRoom: 1,
    maxWorld: 1,
    loadChance: 100,
    mobLoads: [
      { itemTemplateId: bodyPlate.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: wieldSword.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: staffSpire.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: headCrown.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: shieldAegis.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: holdCodex.id, location: 'EQUIP', loadChance: 100 },
    ],
  });

  await db.insert(roomSpawns).values(spawnRows);
  console.log(
    `  [+] Seeded Mythic Zone #${zoneRow.id}: ${zoneName} (Lvl 108-115) — 55 rooms, ${spawnRows.length} spawns, 18 rare-load items (all 17 slots covered)`,
  );

  return { zoneId: zoneRow.id, entranceRoomId: insertedRooms[0].id, name: zoneName };
}
