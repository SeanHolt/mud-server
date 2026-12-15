import "dotenv/config";
import { eq, like } from "drizzle-orm";
import { db, pool } from "./index.js";
import { itemTemplates, mobTemplates, roomTemplates, zones } from "./schema.js";
import { MAX_PLAYER_LEVEL } from "../combat/CombatManager.js";

interface EndgameZoneDef {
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

const ENDGAME_ZONES_PART1: EndgameZoneDef[] = [
  {
    name: "The Shattered Chronosphere",
    minLevel: 50,
    maxLevel: 55,
    isDark: false,
    weakness: "WEAK_ARCANE",
    resistance: "RES_LIGHTNING",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Timeless",
      "Fractured",
      "Clock-Wound",
      "Paradox",
      "Echoing",
    ],
    roomNouns: [
      "Hourglass Span",
      "Pendulum Hall",
      "Temporal Rift",
      "Epoch Spire",
      "Chrono Vault",
    ],
    trashNames: [
      "temporal anomaly",
      "chrono-stalker hound",
      "paradox shade",
      "sand-forged sentinel",
    ],
    eliteNames: ["rift-weaver chronomancer", "eternity warden"],
    miniBossName: "Vaelis, Keeper of Lost Hours",
    bossName: "Kronarch, Sovereign of Fractured Time",
    weaponPrefix: "Chronos",
    armorPrefix: "Epochal",
  },
  {
    name: "Abyssal Trench of Leviathan",
    minLevel: 54,
    maxLevel: 59,
    isDark: true,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_ICE",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Crushing",
      "Bioluminescent",
      "Abyssal",
      "Trench-Deep",
      "Sunken",
    ],
    roomNouns: [
      "Brine Chasm",
      "Leviathan Ribcage",
      "Thermal Vent",
      "Trench Floor",
      "Maelstrom Altar",
    ],
    trashNames: [
      "angler horror",
      "trench-spawned krakenling",
      "abyssal depth-crawler",
      "pressure wraith",
    ],
    eliteNames: ["colossal sea hydra", "tide-abyss dreadlord"],
    miniBossName: "Scylla of the Black Current",
    bossName: "Charybdis, World-Swallowing Leviathan",
    weaponPrefix: "Abyssal",
    armorPrefix: "Trenchplate",
  },
  {
    name: "Eternity Forge of the Primordials",
    minLevel: 58,
    maxLevel: 63,
    isDark: false,
    weakness: "WEAK_ICE",
    resistance: "RES_FIRE",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "White-Hot",
      "Titan-Forged",
      "Adamantine",
      "Anvil-Shaken",
      "Incandescent",
    ],
    roomNouns: [
      "Crucible Bay",
      "Star-Metal Foundry",
      "Bellows Hall",
      "Smelting Chasm",
      "Primordial Anvil",
    ],
    trashNames: [
      "slag colossus",
      "primordial fire-smith",
      "molten automat",
      "cinder-heart golem",
    ],
    eliteNames: ["adamantine war-titan", "elder flame-shaper"],
    miniBossName: "Hephaestus-7, Master Artificer",
    bossName: "Vulcanis, First-Born of the Forge",
    weaponPrefix: "Primordial",
    armorPrefix: "Adamantine",
  },
  {
    name: "Celestial Necropolis of Osirion",
    minLevel: 62,
    maxLevel: 67,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "LIFE_DRAIN",
    roomAdjectives: [
      "Soul-Lit",
      "Sepulchral",
      "Astral-Bound",
      "Ossuary",
      "Haunted",
    ],
    roomNouns: [
      "Catacomb Gallery",
      "Soul-Well",
      "Phylactery Vault",
      "Bone Colonnade",
      "Dread Mausoleum",
    ],
    trashNames: [
      "astral lich-acolyte",
      "soul-forged revenant",
      "grave-wyrm hatchling",
      "crypt arch-wraith",
    ],
    eliteNames: ["deathless bone-sovereign", "soul-harvester reaper"],
    miniBossName: "High Vizier Mordecai",
    bossName: "Osirion, Undying God-King of Souls",
    weaponPrefix: "Soulreaver",
    armorPrefix: "Sepulchral",
  },
  {
    name: "Emerald Dreamscape of Yggdrasil",
    minLevel: 65,
    maxLevel: 70,
    isDark: false,
    weakness: "WEAK_FIRE",
    resistance: "RES_POISON",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Verdant",
      "Dream-Woven",
      "Starleaf",
      "Ancient",
      "Overgrown",
    ],
    roomNouns: [
      "World-Root",
      "Canopy Terrace",
      "Dream-Spring",
      "Emerald Glade",
      "Heartwood Sanctum",
    ],
    trashNames: [
      "nightmare briar-fiend",
      "dream-stalker pantera",
      "ancient elder treant",
      "feywild wyrmling",
    ],
    eliteNames: ["corrupted arch-druid", "emerald dream-dragon"],
    miniBossName: "Sylvanus the Thorn-Weaver",
    bossName: "Nidhogg, Gnawer of the World-Root",
    weaponPrefix: "Worldroot",
    armorPrefix: "Dreamweave",
  },
  {
    name: "Rift of the Outer Gods",
    minLevel: 69,
    maxLevel: 74,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_ARCANE",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Eldritch",
      "Non-Euclidean",
      "Mind-Bending",
      "Star-Scarred",
      "Madness-Touched",
    ],
    roomNouns: [
      "Void Tentacle Bridge",
      "Whispering Obelisk",
      "Astral Tear",
      "Eye-Spire",
      "Outer Altar",
    ],
    trashNames: [
      "star-spawned horror",
      "mind-flayer oracle",
      "void-tentacle abomination",
      "rift-born beholder",
    ],
    eliteNames: ["eldritch harbinger", "dimensional devourer"],
    miniBossName: "Xoth, Herald of the Beyond",
    bossName: "Azathor, Dreamer at the Rim of Reality",
    weaponPrefix: "Eldritch",
    armorPrefix: "Voidcarapace",
  },
  {
    name: "Bastion of the Fallen Seraphim",
    minLevel: 73,
    maxLevel: 78,
    isDark: false,
    weakness: "WEAK_SHADOW",
    resistance: "RES_HOLY",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Shattered-Halo",
      "Gilded",
      "Radiant",
      "Scorched-Marble",
      "Heavenly",
    ],
    roomNouns: [
      "Cloud-Paved Atrium",
      "Choir Gallery",
      "Judgement Dais",
      "Broken Wing Spire",
      "Seraphic Throne",
    ],
    trashNames: [
      "fallen cherubim",
      "ash-winged valkyrie",
      "radiant inquisitor",
      "celestial war-hound",
    ],
    eliteNames: ["archangel of wrath", "seraphic executioner"],
    miniBossName: "Uriel the Oath-Broken",
    bossName: "Luciferon, Morningstar of the Fall",
    weaponPrefix: "Seraphic",
    armorPrefix: "Empyrean",
  },
];
const ENDGAME_ZONES_PART2: EndgameZoneDef[] = [
  {
    name: "Caverns of the Prism Wyrms",
    minLevel: 77,
    maxLevel: 82,
    isDark: false,
    weakness: "WEAK_PHYSICAL",
    resistance: "RES_ARCANE",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Prismatic",
      "Crystalline",
      "Refracting",
      "Iridescent",
      "Diamond-Walled",
    ],
    roomNouns: [
      "Crystal Cavern",
      "Spectrum Bridge",
      "Wyrm Nest",
      "Geode Vault",
      "Prismatic Heart",
    ],
    trashNames: [
      "ruby dragonkin",
      "sapphire scale-guard",
      "emerald wyrm-stalker",
      "diamond crystalline",
    ],
    eliteNames: ["elder prismatic drake", "chromatic dragon-knight"],
    miniBossName: "Aurelia, Matron of Gems",
    bossName: "Tiamathor, Five-Crowned Prism Wyrm",
    weaponPrefix: "Prismatic",
    armorPrefix: "Dragonscale",
  },
  {
    name: "The Iron Labyrinth of Tartarus",
    minLevel: 80,
    maxLevel: 85,
    isDark: true,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_PHYSICAL",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Iron-Walled",
      "Chain-Hung",
      "Forged",
      "Labyrinthine",
      "Grim",
    ],
    roomNouns: [
      "Chain Corridor",
      "Pit of Trials",
      "Iron Gatehouse",
      "Torture Rotunda",
      "Minotaur Arena",
    ],
    trashNames: [
      "iron-clad minotaur",
      "chain-devil jailer",
      "hell-forged juggernaut",
      "tartarus hound",
    ],
    eliteNames: ["abyssal war-bull", "iron-bound executioner"],
    miniBossName: "Asterion, Warden of the Maze",
    bossName: "Hades-Vael, Lord of Tartarus",
    weaponPrefix: "Tartarus",
    armorPrefix: "Hellforged",
  },
  {
    name: "Aetherium Sanctum of the Archmages",
    minLevel: 84,
    maxLevel: 89,
    isDark: false,
    weakness: "WEAK_PHYSICAL",
    resistance: "RES_ARCANE",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Mana-Saturated",
      "Levitation",
      "Runic",
      "Aether-Lit",
      "Arcane",
    ],
    roomNouns: [
      "Nexus Conduit",
      "Spell-Weave Hall",
      "Mana Wellspring",
      "Grand Observatory",
      "Archon Sanctum",
    ],
    trashNames: [
      "aether elemental",
      "spell-breaker golem",
      "rogue arch-sorcerer",
      "mana-wyrm",
    ],
    eliteNames: ["grand runelord", "aether-forged titan"],
    miniBossName: "Magister Solon",
    bossName: "Malygos-Prime, Weaver of the Aether",
    weaponPrefix: "Aetherium",
    armorPrefix: "Spellwoven",
  },
  {
    name: "Dread Citadel of the Deathlords",
    minLevel: 88,
    maxLevel: 92,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_ICE",
    bossAbility: "LIFE_DRAIN",
    roomAdjectives: [
      "Frost-Rimed",
      "Obsidian",
      "Skull-Crowned",
      "Necrotic",
      "Dread",
    ],
    roomNouns: [
      "Runeblade Armory",
      "Frost-Throne Hall",
      "Necrotic Spire",
      "Plague Foundry",
      "Frozen Citadel",
    ],
    trashNames: [
      "dread death-knight",
      "frost-wyrm skeleton",
      "plague-bringer cultist",
      "runeblade champion",
    ],
    eliteNames: ["grand lich-commander", "abyssal dread-wyrm"],
    miniBossName: "Baron Rivendare",
    bossName: "Arthax, Sovereign of the Frozen Throne",
    weaponPrefix: "Frostmourne",
    armorPrefix: "Dreadlord",
  },
  {
    name: "Crucible of Celestial Ascension",
    minLevel: 91,
    maxLevel: 95,
    isDark: false,
    weakness: "WEAK_SHADOW",
    resistance: "RES_FIRE",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Solar-Blazing",
      "Ascendant",
      "Golden",
      "Astral",
      "Radiant",
    ],
    roomNouns: [
      "Trial of Flame",
      "Trial of Stars",
      "Ascendant Bridge",
      "Solar Crucible",
      "Apex Sanctum",
    ],
    trashNames: [
      "solar valkyrie",
      "astral champion",
      "star-fire phoenix",
      "ascendant guardian",
    ],
    eliteNames: ["empyrean warlord", "solar archon"],
    miniBossName: "Helios, Champion of the Sun",
    bossName: "Hyperion, Incarnation of Apex Radiance",
    weaponPrefix: "Solaris",
    armorPrefix: "Ascendant",
  },
  {
    name: "The Void-Scarred Infinity Spire",
    minLevel: 94,
    maxLevel: 97,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Infinity-Warped",
      "Null-Space",
      "Gravity-Inverted",
      "Rift-Torn",
      "Abyssal",
    ],
    roomNouns: [
      "Null Walkway",
      "Entropy Chamber",
      "Void Rift",
      "Singularity Bridge",
      "Infinity Dais",
    ],
    trashNames: [
      "entropy stalker",
      "null-void knight",
      "singularity wraith",
      "oblivion colossus",
    ],
    eliteNames: ["void-crowned sovereign", "infinity devourer"],
    miniBossName: "Nihil, Hand of Oblivion",
    bossName: "Erebus, Architect of the Endless Void",
    weaponPrefix: "Infinity",
    armorPrefix: "Nullforged",
  },
  {
    name: "Pantheon of the Elder Titans",
    minLevel: 96,
    maxLevel: 99,
    isDark: false,
    weakness: "WEAK_ARCANE",
    resistance: "RES_PHYSICAL",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Colossal",
      "Mythic",
      "Thunder-Crowned",
      "World-Shaping",
      "Eternal",
    ],
    roomNouns: [
      "Titan Causeway",
      "Hall of Storms",
      "World-Pillar",
      "Olympian Court",
      "Pantheon Throne",
    ],
    trashNames: [
      "storm-forged titan",
      "world-shaper golem",
      "celestial gigant",
      "thunder-born colossus",
    ],
    eliteNames: ["elder sky-titan", "primordial earth-shaker"],
    miniBossName: "Atlas, Bearer of Realms",
    bossName: "Chronos-Rex, Father of the Elder Titans",
    weaponPrefix: "Titanic",
    armorPrefix: "Olympian",
  },
  {
    name: "The Omega Singularity (Re-Tier Apex)",
    minLevel: 98,
    maxLevel: MAX_PLAYER_LEVEL,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Omega",
      "Reality-Shattering",
      "Apotheosis",
      "Transcendent",
      "Cosmic",
    ],
    roomNouns: [
      "Event Horizon",
      "Omega Core",
      "Cosmic Nexus",
      "Throne of Apotheosis",
      "Singularity Heart",
    ],
    trashNames: [
      "omega annihilator",
      "cosmic god-slayer",
      "transcendent seraph-fiend",
      "apotheosis horror",
    ],
    eliteNames: ["omega world-ender", "eternal void-dragon"],
    miniBossName: "Metatron, Voice of the Omega",
    bossName: "The Omega Architect, End of All Cycles",
    weaponPrefix: "Omega",
    armorPrefix: "Apotheosis",
  },
];

const ALL_ENDGAME_ZONES = [...ENDGAME_ZONES_PART1, ...ENDGAME_ZONES_PART2];
async function seedHighTierWorld() {
  console.log(
    "Generating 15 Endgame & Re-Tier zones (Levels 50-100, 55 rooms each = 825 rooms)...",
  );

  const [townSquare] = await db
    .select()
    .from(roomTemplates)
    .where(eq(roomTemplates.id, 1));
  if (!townSquare) {
    console.error('Run "npm run db:seed" first so Town Square (#1) exists!');
    process.exit(1);
  }

  // Link High Astral Sanctum 'up' from existing Grand Astral Nexus (or 'north' from Town Square if not yet expanded)
  const [existingNexus] = await db
    .select()
    .from(roomTemplates)
    .where(like(roomTemplates.title, "%Grand Astral Nexus of Realms%"));

  const parentRoom = existingNexus ?? townSquare;
  const linkDirFromParent = existingNexus ? "up" : "north";
  const returnDirToParent = existingNexus ? "down" : "south";

  const [highNexusRoom] = await db
    .insert(roomTemplates)
    .values({
      zoneId: 1,
      title: "{MHigh Astral Sanctum — Endgame & Re-Tier Portals (Lvl 50-100){x",
      description:
        "Fifteen radiant cosmic archways hum with endgame power, leading to realms forged for Level 50-100 heroes and Re-Tiered legends.",
      exits: { [returnDirToParent]: { targetRoomId: parentRoom.id } },
      flags: ["SAFE", "NO_MOB", "INDOORS", "RECALL"],
    })
    .returning();

  const updatedParentExits = {
    ...(parentRoom.exits as Record<string, { targetRoomId: number }>),
    [linkDirFromParent]: { targetRoomId: highNexusRoom.id },
  };
  await db
    .update(roomTemplates)
    .set({ exits: updatedParentExits })
    .where(eq(roomTemplates.id, parentRoom.id));

  const highNexusExits: Record<string, { targetRoomId: number }> = {
    [returnDirToParent]: { targetRoomId: parentRoom.id },
  };

  for (let zIdx = 0; zIdx < ALL_ENDGAME_ZONES.length; zIdx++) {
    const theme = ALL_ENDGAME_ZONES[zIdx];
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
          shortDesc: `{C${theme.weaponPrefix} Runeblade{x`,
          longDesc: `A masterwork ${theme.weaponPrefix} runeblade hums with energy here.`,
          itemType: "WEAPON",
          wearSlot: "WIELD",
          properties: {
            damageDice: `${2 + Math.floor(avgLvl / 12)}d${Math.min(12, 8 + Math.floor(avgLvl / 15))}+${Math.floor(avgLvl * 0.6)}`,
            hitroll: 2 + Math.floor(avgLvl / 8),
            damroll: 2 + Math.floor(avgLvl / 8),
            minLevel: theme.minLevel,
            value: avgLvl * 65,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} shield aegis`,
          shortDesc: `${theme.armorPrefix} Aegis`,
          longDesc: `An impenetrable ${theme.armorPrefix} shield lies here.`,
          itemType: "ARMOR",
          wearSlot: "SHIELD",
          properties: {
            ac: 4 + Math.floor(avgLvl / 4),
            con: 2 + Math.floor(avgLvl / 18),
            minLevel: theme.minLevel,
            value: avgLvl * 50,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} helm crown`,
          shortDesc: `${theme.armorPrefix} Crown`,
          longDesc: `A gleaming ${theme.armorPrefix} crown rests here.`,
          itemType: "ARMOR",
          wearSlot: "HEAD",
          properties: {
            ac: 3 + Math.floor(avgLvl / 5),
            wis: 2 + Math.floor(avgLvl / 18),
            int: 1 + Math.floor(avgLvl / 20),
            minLevel: theme.minLevel,
            value: avgLvl * 50,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} breastplate armor`,
          shortDesc: `{W${theme.armorPrefix} Warplate{x`,
          longDesc: `Heavy ${theme.armorPrefix} warplate lies here.`,
          itemType: "ARMOR",
          wearSlot: "BODY",
          properties: {
            ac: 6 + Math.floor(avgLvl / 3),
            con: 2 + Math.floor(avgLvl / 15),
            maxHp: avgLvl * 6,
            minLevel: theme.minLevel,
            value: avgLvl * 85,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} gauntlets gloves`,
          shortDesc: `${theme.armorPrefix} Gauntlets`,
          longDesc: `A pair of ${theme.armorPrefix} gauntlets lies here.`,
          itemType: "ARMOR",
          wearSlot: "HANDS",
          properties: {
            ac: 2 + Math.floor(avgLvl / 6),
            str: 2 + Math.floor(avgLvl / 16),
            hitroll: 2 + Math.floor(avgLvl / 12),
            minLevel: theme.minLevel,
            value: avgLvl * 45,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} greaves leggings`,
          shortDesc: `${theme.armorPrefix} Legplates`,
          longDesc: `Articulated ${theme.armorPrefix} legplates rest here.`,
          itemType: "ARMOR",
          wearSlot: "LEGS",
          properties: {
            ac: 3 + Math.floor(avgLvl / 5),
            dex: 2 + Math.floor(avgLvl / 16),
            minLevel: theme.minLevel,
            value: avgLvl * 50,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} boots sabatons`,
          shortDesc: `${theme.armorPrefix} Sabatons`,
          longDesc: `Sturdy ${theme.armorPrefix} sabatons rest here.`,
          itemType: "ARMOR",
          wearSlot: "FEET",
          properties: {
            ac: 2 + Math.floor(avgLvl / 6),
            dex: 2 + Math.floor(avgLvl / 16),
            minLevel: theme.minLevel,
            value: avgLvl * 45,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} elixir potion`,
          shortDesc: `{C${theme.weaponPrefix} Ascendant Elixir{x`,
          longDesc: `A radiant flask of ${theme.weaponPrefix} elixir lies here.`,
          itemType: "CONSUMABLE",
          wearSlot: null,
          properties: {
            healHp: 120 + avgLvl * 20,
            healMana: 120 + avgLvl * 20,
            value: 50 + avgLvl * 8,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} sanctum key`,
          shortDesc: `{YKey to the ${theme.weaponPrefix} Apex Sanctum{x`,
          longDesc: `An astral key pulsing with power lies here.`,
          itemType: "KEY",
          wearSlot: null,
          properties: { keyId: 9000 + zoneRow.id, value: 250 },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} godslayer weapon`,
          shortDesc: `{M${theme.weaponPrefix} Godslayer Greatsword{x`,
          longDesc: `A mythic greatsword crackling with cosmic fury rests here.`,
          itemType: "WEAPON",
          wearSlot: "WIELD",
          properties: {
            damageDice: `${3 + Math.floor(theme.maxLevel / 12)}d${Math.min(12, 8 + Math.floor(theme.maxLevel / 12))}+${4 + Math.floor(theme.maxLevel * 0.65)}`,
            hitroll: 4 + Math.floor(theme.maxLevel / 7),
            damroll: 5 + Math.floor(theme.maxLevel / 7),
            str: 2 + Math.floor(theme.maxLevel / 18),
            con: 2 + Math.floor(theme.maxLevel / 20),
            minLevel: Math.max(1, theme.maxLevel - 2),
            bindOnEquip: true,
            value: theme.maxLevel * 180,
          },
        },
      ])
      .returning();

    const [
      sword,
      shield,
      helm,
      plate,
      gloves,
      legs,
      boots,
      potion,
      bossKey,
      bossWeapon,
    ] = createdItems;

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
          ? `{G${theme.name} — Astral Landing{x`
          : isBossRoom
            ? `{R${theme.name} — Throne of ${theme.bossName}{x`
            : `${adj} ${noun} (#${i + 1})`,
        description: isEntrance
          ? `You stand at the threshold of ${theme.name} (Levels ${theme.minLevel}-${theme.maxLevel}). Deadly guardians patrol every wing.`
          : isBossRoom
            ? `Reality trembles in this sanctum. Before you stands ${theme.bossName}!`
            : `You advance through the ${adj.toLowerCase()} ${noun.toLowerCase()} of ${theme.name}.`,
        exits: {},
        flags: isSafeOutpost
          ? ["SAFE", "NO_MOB"]
          : theme.isDark
            ? ["DARK"]
            : [],
      });
    }

    const insertedRooms = await db
      .insert(roomTemplates)
      .values(roomInserts)
      .returning();

    const exitMaps: Array<
      Record<
        string,
        { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }
      >
    > = insertedRooms.map(() => ({}));

    exitMaps[0]["up"] = { targetRoomId: highNexusRoom.id };
    highNexusExits[`apex${zIdx + 1}`] = { targetRoomId: insertedRooms[0].id };

    for (let i = 0; i < 24; i++) {
      exitMaps[i]["north"] = { targetRoomId: insertedRooms[i + 1].id };
      exitMaps[i + 1]["south"] = { targetRoomId: insertedRooms[i].id };
    }
    exitMaps[10]["east"] = { targetRoomId: insertedRooms[25].id };
    exitMaps[25]["west"] = { targetRoomId: insertedRooms[10].id };
    for (let i = 25; i < 39; i++) {
      exitMaps[i]["east"] = { targetRoomId: insertedRooms[i + 1].id };
      exitMaps[i + 1]["west"] = { targetRoomId: insertedRooms[i].id };
    }
    exitMaps[18]["west"] = { targetRoomId: insertedRooms[40].id };
    exitMaps[40]["east"] = { targetRoomId: insertedRooms[18].id };
    for (let i = 40; i < 53; i++) {
      exitMaps[i]["west"] = { targetRoomId: insertedRooms[i + 1].id };
      exitMaps[i + 1]["east"] = { targetRoomId: insertedRooms[i].id };
    }

    exitMaps[24]["north"] = {
      targetRoomId: insertedRooms[54].id,
      doorFlags: ["DOOR", "CLOSED", "LOCKED"],
      keyItemId: 9000 + zoneRow.id,
    };
    exitMaps[54]["south"] = {
      targetRoomId: insertedRooms[24].id,
      doorFlags: ["DOOR", "CLOSED"],
    };
    for (let i = 0; i < insertedRooms.length; i++) {
      await db
        .update(roomTemplates)
        .set({ exits: exitMaps[i] })
        .where(eq(roomTemplates.id, insertedRooms[i].id));
    }
    const mobBatch = [];

    mobBatch.push({
      zoneId: zoneRow.id,
      keywords: `${theme.weaponPrefix.toLowerCase()} quartermaster merchant`,
      shortDesc: `{YQuartermaster of ${theme.weaponPrefix}{x`,
      longDesc: `An astral quartermaster sells high-tier supplies here.`,
      level: theme.maxLevel,
      maxHp: 1500 + theme.maxLevel * 60,
      damageDice: "5d10+25",
      expReward: 0,
      goldReward: 0,
      aiFlags: [
        "SENTINEL",
        "SHOPKEEPER",
        `SHOP_${potion.id}`,
        `SHOP_${sword.id}`,
        `SHOP_${shield.id}`,
      ],
      spawnRoomId: insertedRooms[0].id,
    });

    for (let t = 0; t < theme.trashNames.length; t++) {
      const mLvl = Math.min(MAX_PLAYER_LEVEL, theme.minLevel + t);
      const dropItem = [sword, helm, gloves, boots][t % 4];
      for (let copy = 0; copy < 10; copy++) {
        const spawnIdx = 1 + ((t * 11 + copy * 5) % 52);
        mobBatch.push({
          zoneId: zoneRow.id,
          keywords: theme.trashNames[t]
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ""),
          shortDesc: theme.trashNames[t],
          longDesc: `${theme.trashNames[t]} patrols this domain.`,
          level: mLvl,
          maxHp: 120 + mLvl * 32,
          damageDice: `${2 + Math.floor(mLvl / 12)}d8+${Math.max(5, Math.floor(mLvl * 0.85))}`,
          expReward: mLvl * 65,
          goldReward: mLvl * 14,
          aiFlags: [
            "WANDER",
            theme.weakness,
            theme.resistance,
            `LOOT_${potion.id}_30`,
            `LOOT_${dropItem.id}_18`,
          ],
          spawnRoomId: insertedRooms[spawnIdx].id,
        });
      }
    }

    for (let e = 0; e < theme.eliteNames.length; e++) {
      const eLvl = Math.min(MAX_PLAYER_LEVEL, avgLvl + e + 1);
      const dropItem = e === 0 ? plate : legs;
      for (let copy = 0; copy < 3; copy++) {
        const spawnIdx = 15 + ((e * 17 + copy * 11) % 38);
        mobBatch.push({
          zoneId: zoneRow.id,
          keywords: theme.eliteNames[e]
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ""),
          shortDesc: `{C${theme.eliteNames[e]}{x`,
          longDesc: `A towering ${theme.eliteNames[e]} stands ready for battle.`,
          level: eLvl,
          maxHp: 280 + eLvl * 48,
          damageDice: `${2 + Math.floor(eLvl / 10)}d10+${Math.max(8, Math.floor(eLvl * 1.1))}`,
          expReward: eLvl * 110,
          goldReward: eLvl * 25,
          aiFlags: [
            "SENTINEL",
            "AGGRESSIVE",
            theme.weakness,
            theme.resistance,
            `LOOT_${dropItem.id}_32`,
          ],
          spawnRoomId: insertedRooms[spawnIdx].id,
        });
      }
    }

    const miniLvl = Math.min(MAX_PLAYER_LEVEL, theme.maxLevel - 1);
    mobBatch.push({
      zoneId: zoneRow.id,
      keywords: `${theme.miniBossName.toLowerCase().replace(/[^a-z0-9\s]/g, "")} miniboss`,
      shortDesc: `{Y${theme.miniBossName}{x`,
      longDesc: `${theme.miniBossName} guards the key to the inner sanctum!`,
      level: miniLvl,
      maxHp: 600 + miniLvl * 75,
      damageDice: `${3 + Math.floor(miniLvl / 10)}d10+${Math.floor(miniLvl * 1.25)}`,
      expReward: miniLvl * 190,
      goldReward: miniLvl * 50,
      aiFlags: [
        "SENTINEL",
        "AGGRESSIVE",
        "ENRAGE_50",
        theme.weakness,
        `LOOT_${bossKey.id}_100`,
        `LOOT_${plate.id}_45`,
      ],
      spawnRoomId: insertedRooms[39].id,
    });

    const bossLvl = Math.min(MAX_PLAYER_LEVEL, theme.maxLevel);
    mobBatch.push({
      zoneId: zoneRow.id,
      keywords: `${theme.bossName.toLowerCase().replace(/[^a-z0-9\s]/g, "")} boss`,
      shortDesc: `{R${theme.bossName}{x`,
      longDesc: `${theme.bossName} radiates apocalyptic power!`,
      level: bossLvl,
      maxHp: 1400 + bossLvl * 130,
      damageDice: `${4 + Math.floor(bossLvl / 10)}d12+${Math.floor(bossLvl * 1.6)}`,
      expReward: bossLvl * 360,
      goldReward: bossLvl * 120,
      aiFlags: [
        "SENTINEL",
        "AGGRESSIVE",
        "ENRAGE_50",
        theme.bossAbility,
        theme.weakness,
        theme.resistance,
        `LOOT_${bossWeapon.id}_75`,
        `LOOT_${plate.id}_50`,
      ],
      spawnRoomId: insertedRooms[54].id,
    });

    await db.insert(mobTemplates).values(mobBatch);
    console.log(
      `  [+] Seeded Endgame Zone #${zoneRow.id}: ${theme.name} (Lvl ${theme.minLevel}-${theme.maxLevel}) — 55 rooms, ${mobBatch.length} mobs, 10 items`,
    );
  }

  const portalLines = ALL_ENDGAME_ZONES.map(
    (t, idx) =>
      `  {Mapex${idx + 1}{x -> ${t.name} (Lvl ${t.minLevel}-${t.maxLevel})`,
  ).join("\r\n");
  await db
    .update(roomTemplates)
    .set({
      exits: highNexusExits,
      description: `Fifteen radiant cosmic archways lead to Level 50-${MAX_PLAYER_LEVEL} & Re-Tier domains (type 'apex1' through 'apex15' to enter, or '${returnDirToParent}' to return):\r\n${portalLines}`,
    })
    .where(eq(roomTemplates.id, highNexusRoom.id));

  console.log(
    "\nHigh-Tier World Expansion Complete! Added 15 Endgame zones (825 rooms) via High Astral Sanctum.",
  );
  await pool.end();
}

seedHighTierWorld().catch((err) => {
  console.error("High-tier expansion seed failed:", err);
  process.exit(1);
});
