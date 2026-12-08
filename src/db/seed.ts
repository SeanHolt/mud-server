import "dotenv/config";
import { scryptSync, randomBytes } from "node:crypto";
import { count, eq } from "drizzle-orm";
import { db, pool } from "./index.js";
import {
  accounts,
  characters,
  zones,
  roomTemplates,
  mobTemplates,
  itemTemplates,
  itemInstances,
  quests,
  recipes,
} from "./schema.js";

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

async function seed() {
  const isFresh = process.argv.includes("--fresh");

  if (isFresh) {
    console.log("Resetting database tables (--fresh)...");
    await pool.query(
      "TRUNCATE TABLE accounts, zones, quests, recipes RESTART IDENTITY CASCADE;",
    );
  } else {
    const [{ value }] = await db.select({ value: count() }).from(zones);
    if (value > 0) {
      console.log(
        'Database already contains zones. Run "npm run db:seed -- --fresh" to wipe and re-seed.',
      );
      await pool.end();
      return;
    }
  }

  // --- 1. DEFAULT ACCOUNTS & CHARACTERS ---
  const adminPass = "admin123";
  const playerPass = "player123";

  const [adminAcc, playerAcc] = await db
    .insert(accounts)
    .values([
      {
        username: "admin",
        passwordHash: hashPassword(adminPass),
        role: "ADMIN",
      },
      {
        username: "player",
        passwordHash: hashPassword(playerPass),
        role: "PLAYER",
      },
    ])
    .returning();

  const [adminChar, playerChar] = await db
    .insert(characters)
    .values([
      {
        accountId: adminAcc.id,
        name: "Aurelius",
        characterClass: "MAGE",
        level: 50,
        exp: 4900,
        gold: 10000,
        hp: 850,
        maxHp: 850,
        mana: 1200,
        maxMana: 1200,
        stats: { str: 14, dex: 16, con: 16, int: 22, wis: 20 },
        roomId: 1,
      },
      {
        accountId: playerAcc.id,
        name: "Roland",
        characterClass: "WARRIOR",
        level: 1,
        exp: 0,
        gold: 75,
        hp: 120,
        maxHp: 120,
        mana: 30,
        maxMana: 30,
        stats: { str: 16, dex: 13, con: 15, int: 9, wis: 10 },
        roomId: 1,
      },
    ])
    .returning();

  // --- 2. ZONES ---
  const [zMidgaard, zWoods, zCrypt] = await db
    .insert(zones)
    .values([
      {
        name: "City of Midgaard",
        resetIntervalMinutes: 15,
        minLevel: 1,
        maxLevel: 10,
      },
      {
        name: "Whispering Woods",
        resetIntervalMinutes: 15,
        minLevel: 2,
        maxLevel: 8,
      },
      {
        name: "Sunken Catacombs",
        resetIntervalMinutes: 20,
        minLevel: 5,
        maxLevel: 15,
      },
    ])
    .returning();

  // --- 3. ROOMS (14 rooms across 3 zones) ---
  const [
    rSquare,
    rTraining,
    rArmory,
    rInn,
    rForge,
    rGate,
    rTrail,
    rGlade,
    rMine,
    rCabin,
    rCryptGate,
    rHallBones,
    rAltar,
    rVault,
  ] = await db
    .insert(roomTemplates)
    .values([
      // Zone 1: Midgaard (IDs 1-6)
      {
        zoneId: zMidgaard.id,
        title: "{YTown Square{x",
        description:
          "A bustling cobblestone plaza anchored by a marble fountain. Roads branch in every direction.",
        flags: ["SAFE"],
      },
      {
        zoneId: zMidgaard.id,
        title: "{GTraining Yard{x",
        description:
          "Packed dirt scarred by wooden practice blades and straw dummies. The square is south.",
        flags: [],
      },
      {
        zoneId: zMidgaard.id,
        title: "{CGarrison Armory{x",
        description:
          "Racks of gleaming steel blades, shields, and leather jerkins line the stone walls.",
        flags: ["SAFE"],
      },
      {
        zoneId: zMidgaard.id,
        title: "{YThe Wayfarer Inn{x",
        description:
          "A warm hearth crackles beside rows of reinforced oak storage lockers. A cozy loft is upstairs.",
        flags: ["SAFE", "INN"],
      },
      {
        zoneId: zMidgaard.id,
        title: "{RBlazing Anvil Forge{x",
        description:
          "An open coal furnace roars beside a heavy iron anvil, ready for weaponsmithing.",
        flags: ["SAFE", "FORGE"],
      },
      {
        zoneId: zMidgaard.id,
        title: "{WWest City Gate{x",
        description:
          "Tall iron-bound gates guard the road leading west into the Whispering Woods.",
        flags: ["SAFE"],
      },
      // Zone 2: Whispering Woods (IDs 7-10)
      {
        zoneId: zWoods.id,
        title: "{gOvergrown Forest Trail{x",
        description:
          "Twisted oaks arch overhead, casting dappled shadows across the mossy dirt path.",
        flags: [],
      },
      {
        zoneId: zWoods.id,
        title: "{GSunlit Herb Glade{x",
        description:
          "Wild silverleaf herbs and bright wildflowers grow thickly in a peaceful forest clearing.",
        flags: ["GATHER_8"],
      },
      {
        zoneId: zWoods.id,
        title: "{DRusted Iron Outcrop{x",
        description:
          "Jagged veins of raw iron ore jut out from a rocky hillside.",
        flags: ["GATHER_7"],
      },
      {
        zoneId: zWoods.id,
        title: "{yRanger Watchpost{x",
        description:
          "A weathered timber cabin overlooking a dark stone staircase descending below ground.",
        flags: ["SAFE"],
      },
      // Zone 3: Sunken Catacombs (IDs 11-14)
      {
        zoneId: zCrypt.id,
        title: "{DCatacombs Entrance{x",
        description:
          "Damp stone steps descend into a chilling subterranean hall smelling of ancient dust.",
        flags: [],
      },
      {
        zoneId: zCrypt.id,
        title: "{rHall of Shattered Bones{x",
        description:
          "Cracked sarcophagi line the walls. A heavy iron gate blocks the northern passage.",
        flags: [],
      },
      {
        zoneId: zCrypt.id,
        title: "{MCursed Necropolis Altar{x",
        description:
          "A blood-stained obsidian altar pulses with eerie violet runes.",
        flags: [],
      },
      {
        zoneId: zCrypt.id,
        title: "{YSunken Reliquary Vault{x",
        description:
          "Ancient chests and gilded weapon stands rest untouched behind the locked gate.",
        flags: ["FOR_SALE", "PRICE_750"],
      },
    ])
    .returning();
  // --- 4. ITEMS ---
  const [
    iShortsword,
    iLeatherVest,
    iPotionHeal,
    iPotionMana,
    iFlamingBlade,
    iRingSanc,
    iIronOre,
    iSilverleaf,
    iCryptKey,
    iForgedBroadsword,
    iTravelPack,
  ] = await db
    .insert(itemTemplates)
    .values([
      {
        zoneId: zMidgaard.id,
        keywords: "rusty iron shortsword sword",
        shortDesc: "a rusty iron shortsword",
        longDesc: "A notched iron shortsword lies in the dust.",
        itemType: "WEAPON",
        wearSlot: "WIELD",
        properties: { damageDice: "1d6+1", hitroll: 1, value: 15 },
      },
      {
        zoneId: zMidgaard.id,
        keywords: "studded leather vest armor",
        shortDesc: "a studded leather vest",
        longDesc: "A sturdy studded leather vest lies folded here.",
        itemType: "ARMOR",
        wearSlot: "BODY",
        properties: { ac: 4, con: 1, value: 30 },
      },
      {
        zoneId: zMidgaard.id,
        keywords: "crimson healing potion",
        shortDesc: "a crimson healing potion",
        longDesc:
          "A small glass vial filled with glowing crimson liquid rests here.",
        itemType: "CONSUMABLE",
        wearSlot: null,
        properties: { healHp: 45, value: 25 },
      },
      {
        zoneId: zMidgaard.id,
        keywords: "sapphire mana potion",
        shortDesc: "a sapphire mana potion",
        longDesc: "A vial of shimmering blue liquid hums with arcane energy.",
        itemType: "CONSUMABLE",
        wearSlot: null,
        properties: { healMana: 45, value: 25 },
      },
      {
        zoneId: zCrypt.id,
        keywords: "inferno runeblade sword",
        shortDesc: "{Rthe Inferno Runeblade{x",
        longDesc:
          "A blackened greatsword etched with glowing fire runes pulses with heat.",
        itemType: "WEAPON",
        wearSlot: "WIELD",
        properties: {
          damageDice: "2d6+3",
          hitroll: 3,
          damroll: 3,
          str: 2,
          procSpell: "fireball",
          procChance: 22,
          value: 450,
        },
      },
      {
        zoneId: zCrypt.id,
        keywords: "ring radiant sanctuary",
        shortDesc: "{Wa Ring of Radiant Sanctuary{x",
        longDesc: "A platinum band radiating a soft white aura lies here.",
        itemType: "ARMOR",
        wearSlot: "FINGER",
        properties: {
          ac: 3,
          wis: 2,
          maxHp: 25,
          wearSpell: "sanctuary",
          value: 500,
        },
      },
      {
        zoneId: zWoods.id,
        keywords: "chunk raw iron ore",
        shortDesc: "a chunk of raw iron ore",
        longDesc: "A heavy chunk of unrefined iron ore sits on the ground.",
        itemType: "MISC",
        wearSlot: null,
        properties: { value: 12 },
      },
      {
        zoneId: zWoods.id,
        keywords: "sprig silverleaf herb",
        shortDesc: "a sprig of silverleaf herb",
        longDesc: "A fragrant silver-leafed herb lies here.",
        itemType: "MISC",
        wearSlot: null,
        properties: { value: 10 },
      },
      {
        zoneId: zCrypt.id,
        keywords: "tarnished skeleton key",
        shortDesc: "a tarnished skeleton key",
        longDesc: "An ornate iron key shaped like a skull lies here.",
        itemType: "KEY",
        wearSlot: null,
        properties: { keyId: 9, value: 50 },
      },
      {
        zoneId: zMidgaard.id,
        keywords: "masterwork steel broadsword sword",
        shortDesc: "{Ca masterwork steel broadsword{x",
        longDesc: "A razor-sharp steel broadsword gleams brightly.",
        itemType: "WEAPON",
        wearSlot: "WIELD",
        properties: { damageDice: "2d5+2", hitroll: 2, damroll: 2, value: 120 },
      },
      {
        zoneId: zMidgaard.id,
        keywords: "leather adventurer backpack pack",
        shortDesc: "a leather adventurer backpack",
        longDesc: "A roomy leather backpack with brass buckles lies here.",
        itemType: "CONTAINER",
        wearSlot: "BACK",
        properties: { capacity: 15, value: 40 },
      },
    ])
    .returning();

  // --- 5. LINK ROOM EXITS ---
  const exitUpdates: Array<
    [
      number,
      Record<
        string,
        { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }
      >,
    ]
  > = [
    [
      rSquare.id,
      {
        north: { targetRoomId: rTraining.id },
        east: { targetRoomId: rArmory.id },
        south: { targetRoomId: rInn.id },
        west: { targetRoomId: rGate.id },
      },
    ],
    [rTraining.id, { south: { targetRoomId: rSquare.id } }],
    [
      rArmory.id,
      {
        west: { targetRoomId: rSquare.id },
        south: { targetRoomId: rForge.id },
      },
    ],
    [rForge.id, { north: { targetRoomId: rArmory.id } }],
    [rInn.id, { north: { targetRoomId: rSquare.id } }],
    [
      rGate.id,
      { east: { targetRoomId: rSquare.id }, west: { targetRoomId: rTrail.id } },
    ],
    [
      rTrail.id,
      {
        east: { targetRoomId: rGate.id },
        north: { targetRoomId: rGlade.id },
        south: { targetRoomId: rMine.id },
        west: { targetRoomId: rCabin.id },
      },
    ],
    [rGlade.id, { south: { targetRoomId: rTrail.id } }],
    [rMine.id, { north: { targetRoomId: rTrail.id } }],
    [
      rCabin.id,
      {
        east: { targetRoomId: rTrail.id },
        down: { targetRoomId: rCryptGate.id },
      },
    ],
    [
      rCryptGate.id,
      {
        up: { targetRoomId: rCabin.id },
        north: { targetRoomId: rHallBones.id },
      },
    ],
    [
      rHallBones.id,
      {
        south: { targetRoomId: rCryptGate.id },
        east: { targetRoomId: rAltar.id },
        north: {
          targetRoomId: rVault.id,
          doorFlags: ["DOOR", "CLOSED", "LOCKED"],
          keyItemId: iCryptKey.id,
        },
      },
    ],
    [rAltar.id, { west: { targetRoomId: rHallBones.id } }],
    [
      rVault.id,
      {
        south: {
          targetRoomId: rHallBones.id,
          doorFlags: ["DOOR", "CLOSED", "LOCKED"],
          keyItemId: iCryptKey.id,
        },
      },
    ],
  ];

  for (const [roomId, exits] of exitUpdates) {
    await db
      .update(roomTemplates)
      .set({ exits })
      .where(eq(roomTemplates.id, roomId));
  }
  // --- 6. MOBS ---
  const [, , , mRanger, mWolf, , mLich] = await db
    .insert(mobTemplates)
    .values([
      {
        zoneId: zMidgaard.id,
        keywords: "straw training dummy",
        shortDesc: "a battered straw training dummy",
        longDesc:
          "A stuffed straw training dummy stands here, bristling with splinters.",
        level: 1,
        maxHp: 45,
        damageDice: "1d4+0",
        expReward: 25,
        goldReward: 3,
        aiFlags: ["SENTINEL"],
        spawnRoomId: rTraining.id,
      },
      {
        zoneId: zMidgaard.id,
        keywords: "quartermaster brom armorer shopkeeper",
        shortDesc: "Quartermaster Brom",
        longDesc:
          "Quartermaster Brom stands behind the counter polishing a steel blade.",
        level: 20,
        maxHp: 500,
        damageDice: "2d8+5",
        expReward: 100,
        goldReward: 50,
        aiFlags: [
          "SENTINEL",
          "SHOPKEEPER",
          `SHOP_${iShortsword.id}`,
          `SHOP_${iLeatherVest.id}`,
          `SHOP_${iPotionHeal.id}`,
          `SHOP_${iPotionMana.id}`,
          `SHOP_${iTravelPack.id}`,
        ],
        spawnRoomId: rArmory.id,
      },
      {
        zoneId: zMidgaard.id,
        keywords: "city watchman guard",
        shortDesc: "a Midgaard watchman",
        longDesc:
          "An armored watchman patrols the gate, keeping an eye on the woods.",
        level: 5,
        maxHp: 130,
        damageDice: "1d8+3",
        expReward: 60,
        goldReward: 15,
        aiFlags: ["SENTINEL", "ASSIST"],
        spawnRoomId: rGate.id,
      },
      {
        zoneId: zWoods.id,
        keywords: "ranger captain lyra",
        shortDesc: "Ranger Captain Lyra",
        longDesc:
          "Ranger Captain Lyra studies a weathered map of the catacombs.",
        level: 12,
        maxHp: 260,
        damageDice: "2d6+4",
        expReward: 150,
        goldReward: 40,
        aiFlags: ["SENTINEL"],
        spawnRoomId: rCabin.id,
      },
      {
        zoneId: zWoods.id,
        keywords: "snarling timber wolf",
        shortDesc: "a snarling timber wolf",
        longDesc:
          "A gaunt timber wolf prowls through the underbrush, baring its fangs.",
        level: 2,
        maxHp: 65,
        damageDice: "1d6+2",
        expReward: 45,
        goldReward: 8,
        aiFlags: ["WANDER", "AGGRESSIVE"],
        spawnRoomId: rTrail.id,
      },
      {
        zoneId: zWoods.id,
        keywords: "forest goblin bandit",
        shortDesc: "a sly forest bandit",
        longDesc:
          "A hooded bandit lurks behind a tree, clutching a jagged dagger.",
        level: 3,
        maxHp: 85,
        damageDice: "1d8+2",
        expReward: 65,
        goldReward: 18,
        aiFlags: ["WANDER", "ASSIST"],
        spawnRoomId: rGlade.id,
      },
      {
        zoneId: zCrypt.id,
        keywords: "malakor bone lich",
        shortDesc: "{MMalakor the Bone Lich{x",
        longDesc:
          "Malakor the Bone Lich hovers above the obsidian altar, wreathed in necromantic flame.",
        level: 10,
        maxHp: 320,
        damageDice: "2d8+6",
        expReward: 350,
        goldReward: 150,
        aiFlags: ["SENTINEL", "AGGRESSIVE"],
        spawnRoomId: rAltar.id,
      },
      {
        zoneId: zCrypt.id,
        keywords: "risen skeleton warrior",
        shortDesc: "a risen skeleton warrior",
        longDesc: "A rattling skeleton warrior clutches a notched broadsword.",
        level: 6,
        maxHp: 140,
        damageDice: "1d10+3",
        expReward: 120,
        goldReward: 28,
        aiFlags: ["WANDER", "AGGRESSIVE"],
        spawnRoomId: rHallBones.id,
      },
      {
        zoneId: zCrypt.id,
        keywords: "crypt ghoul",
        shortDesc: "a hunched crypt ghoul",
        longDesc:
          "A pale, clawed ghoul crouches beside an overturned sarcophagus.",
        level: 7,
        maxHp: 165,
        damageDice: "2d6+3",
        expReward: 145,
        goldReward: 32,
        aiFlags: ["AGGRESSIVE", "ASSIST"],
        spawnRoomId: rCryptGate.id,
      },
    ])
    .returning();

  // --- 7. QUESTS & CRAFTING RECIPES ---
  await db.insert(quests).values([
    {
      name: "Wolves at the Gate",
      giverMobId: mRanger.id,
      minLevel: 1,
      questType: "KILL_MOB",
      targetId: mWolf.id,
      targetCount: 2,
      introText:
        "Timber wolves have been ambushing travelers along the forest trail. Cull two of them for me!",
      progressText:
        "Have you tracked down those timber wolves on the forest trail yet?",
      completeText:
        "Fine work! Take this healing potion and gold for keeping the road safe.",
      expReward: 120,
      goldReward: 50,
      itemRewardId: iPotionHeal.id,
    },
    {
      name: "Purge the Sunken Altar",
      giverMobId: mRanger.id,
      minLevel: 5,
      questType: "KILL_MOB",
      targetId: mLich.id,
      targetCount: 1,
      introText:
        "An undead lich named Malakor has awakened beneath our watchpost. Descend into the catacombs and destroy him!",
      progressText:
        "Malakor still defiles the obsidian altar below. Be careful down there.",
      completeText:
        "The shadows in the woods are already lifting! Accept this Runeblade as a token of our gratitude.",
      expReward: 500,
      goldReward: 250,
      itemRewardId: iFlamingBlade.id,
    },
  ]);

  await db.insert(recipes).values([
    {
      name: "Steel Broadsword",
      stationFlag: "FORGE",
      minLevel: 1,
      ingredients: [{ itemTemplateId: iIronOre.id, count: 2 }],
      resultItemId: iForgedBroadsword.id,
      resultCount: 1,
    },
    {
      name: "Silverleaf Draught",
      stationFlag: null,
      minLevel: 1,
      ingredients: [{ itemTemplateId: iSilverleaf.id, count: 2 }],
      resultItemId: iPotionHeal.id,
      resultCount: 1,
    },
  ]);

  // --- 8. STARTER GEAR & CREDENTIALS OUTPUT ---
  await db.insert(itemInstances).values([
    {
      templateId: iShortsword.id,
      ownerCharacterId: playerChar.id,
      equippedSlot: "WIELD",
    },
    {
      templateId: iLeatherVest.id,
      ownerCharacterId: playerChar.id,
      equippedSlot: "BODY",
    },
    {
      templateId: iPotionHeal.id,
      ownerCharacterId: playerChar.id,
      equippedSlot: null,
    },
    {
      templateId: iFlamingBlade.id,
      ownerCharacterId: adminChar.id,
      equippedSlot: "WIELD",
    },
    {
      templateId: iRingSanc.id,
      ownerCharacterId: adminChar.id,
      equippedSlot: "FINGER_L",
    },
    {
      templateId: iCryptKey.id,
      ownerCharacterId: adminChar.id,
      equippedSlot: null,
    },
  ]);

  console.log("\n=========================================");
  console.log(" Database Seeded Successfully!");
  console.log("=========================================");
  console.log(
    ` Admin Account : username = "admin"  | password = "${adminPass}" | character = Aurelius (Lvl 50 Mage)`,
  );
  console.log(
    ` Player Account: username = "player" | password = "${playerPass}" | character = Roland (Lvl 1 Warrior)`,
  );
  console.log(
    " Zones Created : City of Midgaard, Whispering Woods, Sunken Catacombs",
  );
  console.log("=========================================\n");

  await pool.end();
}

seed().catch((err) => {
  console.error("Seed error:", err);
  process.exit(1);
});
