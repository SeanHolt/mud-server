import "dotenv/config";
import { eq, like } from "drizzle-orm";
import { db, pool } from "./index.js";
import { itemTemplates, mobTemplates, roomTemplates, zones } from "./schema.js";
import { MAX_PLAYER_LEVEL } from "../combat/CombatManager.js";
import { seedProceduralZone } from "./ZoneSeederBuilder.js";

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
    const portalKey = `apex${zIdx + 1}`;
    const res = await seedProceduralZone(theme, {
      nexusRoomId: highNexusRoom.id,
      portalExitName: portalKey,
      keyIdOffset: 9000,
      statScaleMult: 1.35,
      tagLabel: "Endgame",
    });
    highNexusExits[portalKey] = { targetRoomId: res.entranceRoomId };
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
