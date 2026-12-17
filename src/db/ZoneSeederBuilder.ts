import { eq } from 'drizzle-orm';
import { MAX_PLAYER_LEVEL } from '../world/Constants.js';
import { db } from './index.js';
import { itemTemplates, mobTemplates, roomSpawns, roomTemplates, zones } from './schema.js';

export interface ProceduralZoneTheme {
  name: string;
  minLevel: number;
  maxLevel: number;
  isDark: boolean;
  weakness: string;
  resistance: string;
  bossAbility: string;
  roomAdjectives: string[];
  roomNouns: string[];
  trashNames: string[];
  eliteNames: string[];
  miniBossName: string;
  bossName: string;
  weaponPrefix: string;
  armorPrefix: string;
}

export interface ZoneBuilderOptions {
  nexusRoomId: number;
  portalExitName: string;
  keyIdOffset: number;
  statScaleMult?: number;
  tagLabel?: string;
}

export async function seedProceduralZone(
  theme: ProceduralZoneTheme,
  opts: ZoneBuilderOptions,
): Promise<{ zoneId: number; entranceRoomId: number; mobCount: number }> {
  const scale = opts.statScaleMult ?? 1.0;

  const [zoneRow] = await db
    .insert(zones)
    .values({
      name: theme.name,
      resetIntervalMinutes: 15,
      minLevel: theme.minLevel,
      maxLevel: theme.maxLevel,
    })
    .returning();

  const avgLvl = Math.floor((theme.minLevel + theme.maxLevel) / 2);

  const createdItems = await db
    .insert(itemTemplates)
    .values([
      {
        zoneId: zoneRow.id,
        keywords: `${theme.weaponPrefix.toLowerCase()} blade sword weapon`,
        shortDesc: `{C${theme.weaponPrefix} Longsword{x`,
        longDesc: `A finely balanced ${theme.weaponPrefix} blade rests here.`,
        itemType: 'WEAPON',
        wearSlot: 'WIELD',
        properties: {
          damageDice: `${1 + Math.floor(avgLvl / 10)}d${Math.min(12, 6 + Math.floor(avgLvl / 8))}+${Math.floor(avgLvl * 0.55)}`,
          hitroll: 1 + Math.floor(avgLvl / 8),
          damroll: 1 + Math.floor(avgLvl / 8),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 45 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} shield buckler`,
        shortDesc: `${theme.armorPrefix} Shield`,
        longDesc: `A sturdy ${theme.armorPrefix} shield lies here.`,
        itemType: 'ARMOR',
        wearSlot: 'SHIELD',
        properties: {
          ac: 2 + Math.floor(avgLvl / 4),
          con: 1 + Math.floor(avgLvl / 15),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 35 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} helm crown`,
        shortDesc: `${theme.armorPrefix} Helm`,
        longDesc: `A reinforced ${theme.armorPrefix} helm rests here.`,
        itemType: 'ARMOR',
        wearSlot: 'HEAD',
        properties: {
          ac: 2 + Math.floor(avgLvl / 5),
          wis: 1 + Math.floor(avgLvl / 15),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 35 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} breastplate armor`,
        shortDesc: `{W${theme.armorPrefix} Breastplate{x`,
        longDesc: `Heavy ${theme.armorPrefix} chest armor lies here.`,
        itemType: 'ARMOR',
        wearSlot: 'BODY',
        properties: {
          ac: 4 + Math.floor(avgLvl / 3),
          con: 1 + Math.floor(avgLvl / 12),
          maxHp: Math.round(avgLvl * 4 * scale),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 60 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} gauntlets gloves`,
        shortDesc: `${theme.armorPrefix} Gauntlets`,
        longDesc: `A pair of ${theme.armorPrefix} gauntlets lies here.`,
        itemType: 'ARMOR',
        wearSlot: 'HANDS',
        properties: {
          ac: 1 + Math.floor(avgLvl / 6),
          str: 1 + Math.floor(avgLvl / 14),
          hitroll: 1 + Math.floor(avgLvl / 10),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 30 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} greaves leggings`,
        shortDesc: `${theme.armorPrefix} Greaves`,
        longDesc: `Articulated ${theme.armorPrefix} legplates rest here.`,
        itemType: 'ARMOR',
        wearSlot: 'LEGS',
        properties: {
          ac: 2 + Math.floor(avgLvl / 5),
          dex: 1 + Math.floor(avgLvl / 14),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 35 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.armorPrefix.toLowerCase()} boots sabatons`,
        shortDesc: `${theme.armorPrefix} Sabatons`,
        longDesc: `Sturdy ${theme.armorPrefix} boots rest here.`,
        itemType: 'ARMOR',
        wearSlot: 'FEET',
        properties: {
          ac: 1 + Math.floor(avgLvl / 6),
          dex: 1 + Math.floor(avgLvl / 14),
          minLevel: theme.minLevel,
          value: Math.round(avgLvl * 30 * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.weaponPrefix.toLowerCase()} draught potion`,
        shortDesc: `{C${theme.weaponPrefix} Vital Draught{x`,
        longDesc: `A glowing vial of ${theme.weaponPrefix} draught lies here.`,
        itemType: 'CONSUMABLE',
        wearSlot: null,
        properties: {
          healHp: Math.round((40 + avgLvl * 14) * scale),
          healMana: Math.round((40 + avgLvl * 14) * scale),
          value: Math.round((20 + avgLvl * 5) * scale),
        },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.weaponPrefix.toLowerCase()} sanctum key`,
        shortDesc: `{YKey to the ${theme.weaponPrefix} Inner Sanctum{x`,
        longDesc: `An ornate key humming with power lies here.`,
        itemType: 'KEY',
        wearSlot: null,
        properties: { keyId: opts.keyIdOffset + zoneRow.id, value: 100 },
      },
      {
        zoneId: zoneRow.id,
        keywords: `${theme.weaponPrefix.toLowerCase()} sovereign warblade weapon`,
        shortDesc: `{M${theme.weaponPrefix} Sovereign Warblade{x`,
        longDesc: `A legendary warblade radiating immense power rests here.`,
        itemType: 'WEAPON',
        wearSlot: 'WIELD',
        properties: {
          damageDice: `${2 + Math.floor(theme.maxLevel / 10)}d${Math.min(12, 7 + Math.floor(theme.maxLevel / 8))}+${2 + Math.floor(theme.maxLevel * 0.55)}`,
          hitroll: 2 + Math.floor(theme.maxLevel / 6),
          damroll: 3 + Math.floor(theme.maxLevel / 6),
          str: 1 + Math.floor(theme.maxLevel / 15),
          minLevel: Math.max(1, theme.maxLevel - 2),
          bindOnEquip: true,
          value: Math.round(theme.maxLevel * 120 * scale),
        },
      },
    ])
    .returning();
  const [sword, shield, helm, plate, gloves, legs, boots, potion, bossKey, bossWeapon] = createdItems;

  const ROOM_COUNT = 55;
  const roomInserts = [];
  for (let i = 0; i < ROOM_COUNT; i++) {
    const adj = theme.roomAdjectives[i % theme.roomAdjectives.length];
    const noun = theme.roomNouns[Math.floor(i / 5) % theme.roomNouns.length];
    const isEntrance = i === 0;
    const isBossRoom = i === ROOM_COUNT - 1;
    const isSafeOutpost = i === 0 || i === 25;

    roomInserts.push({
      zoneId: zoneRow.id,
      title: isEntrance
        ? `{G${theme.name} — Outpost Landing{x`
        : isBossRoom
          ? `{R${theme.name} — Sanctum of ${theme.bossName}{x`
          : `${adj} ${noun} (#${i + 1})`,
      description: isEntrance
        ? `You stand at the threshold of ${theme.name} (Levels ${theme.minLevel}-${theme.maxLevel}). Deadly foes roam beyond.`
        : isBossRoom
          ? `A suffocating aura fills this inner sanctum. Before you stands ${theme.bossName}!`
          : `You traverse the ${adj.toLowerCase()} ${noun.toLowerCase()} of ${theme.name}.`,
      exits: {},
      flags: isSafeOutpost ? ['SAFE', 'NO_MOB'] : theme.isDark ? ['DARK'] : [],
    });
  }

  const insertedRooms = await db.insert(roomTemplates).values(roomInserts).returning();

  const exitMaps: Array<Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }>> =
    insertedRooms.map(() => ({}));

  exitMaps[0]['up'] = { targetRoomId: opts.nexusRoomId };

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
    keyItemId: opts.keyIdOffset + zoneRow.id,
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

  const spawnInserts: Array<{
    roomId: number;
    kind: 'MOB' | 'ITEM';
    templateId: number;
    maxRoom: number;
    maxWorld: number | null;
    loadChance: number;
    mobLoads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }>;
  }> = [];

  // 1. Quartermaster
  const [qmRow] = await db
    .insert(mobTemplates)
    .values({
      zoneId: zoneRow.id,
      keywords: `${theme.weaponPrefix.toLowerCase()} quartermaster merchant`,
      shortDesc: `{YQuartermaster of ${theme.weaponPrefix}{x`,
      longDesc: `An expedition quartermaster sells regional supplies here.`,
      level: theme.maxLevel,
      maxHp: Math.round((800 + theme.maxLevel * 50) * scale),
      damageDice: '4d8+15',
      expReward: 0,
      goldReward: 0,
      aiFlags: ['SENTINEL', 'SHOPKEEPER', `SHOP_${potion.id}`, `SHOP_${sword.id}`, `SHOP_${shield.id}`],
    })
    .returning();
  spawnInserts.push({
    roomId: insertedRooms[0].id,
    kind: 'MOB',
    templateId: qmRow.id,
    maxRoom: 1,
    maxWorld: 1,
    loadChance: 100,
    mobLoads: [],
  });

  // 2. Wandering Trash Mobs (1 template per trash type, 10 roomSpawns each)
  for (let t = 0; t < theme.trashNames.length; t++) {
    const mLvl = Math.min(MAX_PLAYER_LEVEL, theme.minLevel + t);
    const dropItem = [sword, helm, gloves, boots][t % 4];
    const [trashRow] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zoneRow.id,
        keywords: theme.trashNames[t].toLowerCase().replace(/[^a-z0-9\s]/g, ''),
        shortDesc: theme.trashNames[t],
        longDesc: `${theme.trashNames[t]} prowls this area.`,
        level: mLvl,
        maxHp: Math.round((45 + mLvl * 26) * scale),
        damageDice: `${1 + Math.floor(mLvl / 10)}d8+${Math.max(2, Math.floor(mLvl * 0.7))}`,
        expReward: Math.round(mLvl * 45 * scale),
        goldReward: Math.round(mLvl * 10 * scale),
        aiFlags: ['WANDER', theme.weakness, theme.resistance],
      })
      .returning();

    const trashLoads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }> =
      [
        { itemTemplateId: potion.id, location: 'INVENTORY', loadChance: 100 },
        { itemTemplateId: dropItem.id, location: 'EQUIP', loadChance: 100 },
      ];

    for (let copy = 0; copy < 10; copy++) {
      const spawnIdx = 1 + ((t * 11 + copy * 5) % 52);
      spawnInserts.push({
        roomId: insertedRooms[spawnIdx].id,
        kind: 'MOB',
        templateId: trashRow.id,
        maxRoom: 2,
        maxWorld: 10,
        loadChance: 100,
        mobLoads: trashLoads,
      });
    }
  }

  // 3. Elite Guards (1 template per elite type, 3 roomSpawns each)
  for (let e = 0; e < theme.eliteNames.length; e++) {
    const eLvl = Math.min(MAX_PLAYER_LEVEL, avgLvl + e + 1);
    const dropItem = e === 0 ? plate : legs;
    const [eliteRow] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zoneRow.id,
        keywords: theme.eliteNames[e].toLowerCase().replace(/[^a-z0-9\s]/g, ''),
        shortDesc: `{C${theme.eliteNames[e]}{x`,
        longDesc: `A formidable ${theme.eliteNames[e]} stands guard here.`,
        level: eLvl,
        maxHp: Math.round((120 + eLvl * 38) * scale),
        damageDice: `${2 + Math.floor(eLvl / 9)}d8+${Math.max(4, Math.floor(eLvl * 0.9))}`,
        expReward: Math.round(eLvl * 80 * scale),
        goldReward: Math.round(eLvl * 18 * scale),
        aiFlags: ['SENTINEL', 'AGGRESSIVE', theme.weakness, theme.resistance],
      })
      .returning();

    const eliteLoads: Array<{ itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number }> =
      [{ itemTemplateId: dropItem.id, location: 'EQUIP', loadChance: 100 }];

    for (let copy = 0; copy < 3; copy++) {
      const spawnIdx = 15 + ((e * 17 + copy * 11) % 38);
      spawnInserts.push({
        roomId: insertedRooms[spawnIdx].id,
        kind: 'MOB',
        templateId: eliteRow.id,
        maxRoom: 1,
        maxWorld: 3,
        loadChance: 100,
        mobLoads: eliteLoads,
      });
    }
  }

  // 4. Mini-Boss & Zone End-Boss
  const miniLvl = Math.min(MAX_PLAYER_LEVEL, theme.maxLevel - 1);
  const [miniRow] = await db
    .insert(mobTemplates)
    .values({
      zoneId: zoneRow.id,
      keywords: `${theme.miniBossName.toLowerCase().replace(/[^a-z0-9\s]/g, '')} miniboss`,
      shortDesc: `{Y${theme.miniBossName}{x`,
      longDesc: `${theme.miniBossName} guards the key to the inner sanctum!`,
      level: miniLvl,
      maxHp: Math.round((300 + miniLvl * 60) * scale),
      damageDice: `${2 + Math.floor(miniLvl / 8)}d10+${Math.floor(miniLvl * 1.1)}`,
      expReward: Math.round(miniLvl * 140 * scale),
      goldReward: Math.round(miniLvl * 38 * scale),
      aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', theme.weakness],
    })
    .returning();
  spawnInserts.push({
    roomId: insertedRooms[39].id,
    kind: 'MOB',
    templateId: miniRow.id,
    maxRoom: 1,
    maxWorld: 1,
    loadChance: 100,
    mobLoads: [
      { itemTemplateId: bossKey.id, location: 'INVENTORY', loadChance: 100 },
      { itemTemplateId: plate.id, location: 'EQUIP', loadChance: 100 },
    ],
  });

  const bossLvl = Math.min(MAX_PLAYER_LEVEL, theme.maxLevel);
  const [bossRow] = await db
    .insert(mobTemplates)
    .values({
      zoneId: zoneRow.id,
      keywords: `${theme.bossName.toLowerCase().replace(/[^a-z0-9\s]/g, '')} boss`,
      shortDesc: `{R${theme.bossName}{x`,
      longDesc: `${theme.bossName} towers over this sanctum, radiating lethal power!`,
      level: bossLvl,
      maxHp: Math.round((700 + bossLvl * 105) * scale),
      damageDice: `${3 + Math.floor(bossLvl / 8)}d12+${Math.floor(bossLvl * 1.4)}`,
      expReward: Math.round(bossLvl * 260 * scale),
      goldReward: Math.round(bossLvl * 90 * scale),
      aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', theme.bossAbility, theme.weakness, theme.resistance],
    })
    .returning();
  spawnInserts.push({
    roomId: insertedRooms[54].id,
    kind: 'MOB',
    templateId: bossRow.id,
    maxRoom: 1,
    maxWorld: 1,
    loadChance: 100,
    mobLoads: [
      { itemTemplateId: bossWeapon.id, location: 'EQUIP', loadChance: 100 },
      { itemTemplateId: plate.id, location: 'EQUIP', loadChance: 100 },
    ],
  });

  await db.insert(roomSpawns).values(spawnInserts);
  const tag = opts.tagLabel ? `${opts.tagLabel} ` : '';
  console.log(
    `  [+] Seeded ${tag}Zone #${zoneRow.id}: ${theme.name} (Lvl ${theme.minLevel}-${theme.maxLevel}) — 55 rooms, ${spawnInserts.length} spawns, 10 items`,
  );

  return {
    zoneId: zoneRow.id,
    entranceRoomId: insertedRooms[0].id,
    mobCount: spawnInserts.length,
  };
}
