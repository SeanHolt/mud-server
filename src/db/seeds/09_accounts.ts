import { randomBytes, scryptSync } from 'node:crypto';
import { db } from '../index.js';
import { restoreAllExportedCharacterGear } from '../restoreExportedCharacters.js';
import { accounts, characterSkills, characters, itemInstances } from '../schema.js';
import type { SeedContext } from './01_zones.js';

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export async function seedAccountsAndCharacters(ctx: SeedContext): Promise<void> {
  const adminPass = 'admin123';
  const playerPass = 'player123';
  const recallRoomId = ctx.roomKeyToId.get('mid_square') ?? 1;

  const [adminAcc, playerAcc] = await db
    .insert(accounts)
    .values([
      { username: 'admin', passwordHash: hashPassword(adminPass), role: 'ADMIN' },
      { username: 'player', passwordHash: hashPassword(playerPass), role: 'PLAYER' },
    ])
    .returning();

  const [adminChar, playerChar, mordist] = await db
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
        roomId: recallRoomId,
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
        roomId: recallRoomId,
      },
      {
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
        roomId: recallRoomId,
        flags: { race: 'DWARF', autoexit: true, autogold: true, autoloot: true },
      },
    ])
    .returning();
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

  const fallbackItemId = Array.from(ctx.itemKeyToId.values())[0];
  const getTpl = (key: string) => ctx.itemKeyToId.get(key) ?? fallbackItemId;

  await db.insert(itemInstances).values([
    { templateId: getTpl('i_shortsword'), ownerCharacterId: playerChar.id, equippedSlot: 'WIELD' },
    { templateId: getTpl('i_leather_vest'), ownerCharacterId: playerChar.id, equippedSlot: 'BODY' },
    { templateId: getTpl('i_potion_heal'), ownerCharacterId: playerChar.id, equippedSlot: null },
    { templateId: getTpl('i_soul_reaver'), ownerCharacterId: adminChar.id, equippedSlot: 'WIELD' },
    { templateId: getTpl('i_dragon_plate'), ownerCharacterId: adminChar.id, equippedSlot: 'BODY' },
    { templateId: getTpl('i_ring_sanc'), ownerCharacterId: adminChar.id, equippedSlot: 'FINGER_L' },
    { templateId: getTpl('i_bracer_haste'), ownerCharacterId: adminChar.id, equippedSlot: 'WRIST_L' },
    { templateId: getTpl('i_crypt_key'), ownerCharacterId: adminChar.id, equippedSlot: null },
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
      overrides: { ac: 18, con: 4, wis: 3, maxHp: 250, wearAffects: ['SANCTUARY'] },
    },
    {
      templateId: getTpl('i_ember_belt'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'WAIST',
      customName: '{YGirdle of Celestial Might{x',
      overrides: { ac: 8, str: 4, con: 4, maxHp: 200 },
    },
    {
      templateId: getTpl('i_bracer_haste'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'WRIST_L',
      customName: '{CBracer of Blinding Prayer{x',
      overrides: { ac: 6, dex: 3, hitroll: 4, wearAffects: ['HASTE'] },
    },
    {
      templateId: getTpl('i_wolf_cloak'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'BACK',
      customName: '{MMantle of the Starlit Sanctum{x',
      overrides: { ac: 9, wis: 4, int: 3, maxMana: 200 },
    },
    {
      templateId: getTpl('i_ring_sanc'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'FINGER_L',
      customName: '{YSignet of the High Hierophant{x',
      overrides: { ac: 5, wis: 4, maxHp: 150, maxMana: 150 },
    },
    {
      templateId: getTpl('i_lantern'),
      ownerCharacterId: mordist.id,
      equippedSlot: 'LIGHT',
      customName: '{WStarlight Beacon of Midgaard{x',
      overrides: { ac: 4, wis: 2, wearAffects: ['INFRAVISION', 'DETECT INVIS'] },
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
  ]);

  await restoreAllExportedCharacterGear();
  console.log(
    '  [09] Seeded default accounts (admin/admin123, player/player123), starter characters & exported character snapshots.',
  );
}
