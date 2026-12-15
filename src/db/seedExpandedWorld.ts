import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "./index.js";
import { itemTemplates, mobTemplates, roomTemplates, zones } from "./schema.js";
import { seedProceduralZone } from "./ZoneSeederBuilder.js";

interface ZoneThemeDef {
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

const EXPANSION_ZONES: ZoneThemeDef[] = [
  {
    name: "Sunlit Meadows of Oakhaven",
    minLevel: 1,
    maxLevel: 6,
    isDark: false,
    weakness: "WEAK_FIRE",
    resistance: "RES_EARTH",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Sun-Dappled",
      "Clover-Strewn",
      "Windy",
      "Wildflower",
      "Rolling",
    ],
    roomNouns: [
      "Pasture",
      "Orchard Path",
      "Creek Bank",
      "Hayfield",
      "Briar Patch",
    ],
    trashNames: [
      "marauding field bandit",
      "giant meadow wasp",
      "rabid timber wolf",
      "rogue scarecrow",
    ],
    eliteNames: ["bandit highwayman", "thornback elder boar"],
    miniBossName: "Vance the Brigand Lieutenant",
    bossName: "Bramblesnout, King of the Briars",
    weaponPrefix: "Oakhaven",
    armorPrefix: "Briarwoven",
  },
  {
    name: "Saltspray Harbor & Smuggler's Cove",
    minLevel: 4,
    maxLevel: 10,
    isDark: false,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_ICE",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Barnacle-Encrusted",
      "Misty",
      "Salt-Stained",
      "Tide-Washed",
      "Creaking",
    ],
    roomNouns: [
      "Pier",
      "Smuggler Den",
      "Sea Cavern",
      "Shipwreck Deck",
      "Tidepool",
    ],
    trashNames: [
      "cutthroat deckhand",
      "giant snapping crab",
      "skeletal buccaneer",
      "sea-cave smuggler",
    ],
    eliteNames: ["cursed first mate", "tidewater siren"],
    miniBossName: "Quartermaster Barnaby",
    bossName: "Captain Blacktide the Drowned",
    weaponPrefix: "Corsair",
    armorPrefix: "Tideforged",
  },
  {
    name: "Glimmervein Copper Mines",
    minLevel: 7,
    maxLevel: 13,
    isDark: true,
    weakness: "WEAK_ICE",
    resistance: "RES_FIRE",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Lantern-Lit",
      "Dusty",
      "Echoing",
      "Ore-Veined",
      "Subterranean",
    ],
    roomNouns: [
      "Mine Shaft",
      "Excavation Pit",
      "Cart Track",
      "Crystal Gallery",
      "Smelting Cavern",
    ],
    trashNames: [
      "kobold tunneler",
      "deep-rock bat",
      "copper-scale basilisk",
      "cave crawler",
    ],
    eliteNames: ["kobold geomancer", "granite earth elemental"],
    miniBossName: "Snarltooth the Tunnel Overseer",
    bossName: "Foreman Krag, Molten Juggernaut",
    weaponPrefix: "Glimmervein",
    armorPrefix: "Deepstone",
  },
  {
    name: "Fenwick Mire & Witch's Hollow",
    minLevel: 10,
    maxLevel: 16,
    isDark: false,
    weakness: "WEAK_FIRE",
    resistance: "RES_POISON",
    bossAbility: "LIFE_DRAIN",
    roomAdjectives: [
      "Fog-Shrouded",
      "Fetid",
      "Moss-Draped",
      "Sinking",
      "Murky",
    ],
    roomNouns: [
      "Bog Trail",
      "Cypress Marsh",
      "Swamp Island",
      "Alchemical Hut",
      "Sunken Causeway",
    ],
    trashNames: [
      "mire leech",
      "swamp shambler",
      "bog wisp",
      "venomous marsh viper",
    ],
    eliteNames: ["hexed mire hag", "three-headed bog hydra"],
    miniBossName: "Griselda of the Cauldron",
    bossName: "Morwenna, Arch-Witch of Fenwick",
    weaponPrefix: "Hexwood",
    armorPrefix: "Mirehide",
  },
  {
    name: "Shattered Watchtower of Highridge",
    minLevel: 13,
    maxLevel: 19,
    isDark: false,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_PHYSICAL",
    bossAbility: "ENRAGE_50",
    roomAdjectives: ["Wind-Swept", "Crumbling", "Craggy", "Highland", "Ruined"],
    roomNouns: [
      "Battlement",
      "Garrison Hall",
      "Spiral Stair",
      "Signal Beacon",
      "Ridge Overlook",
    ],
    trashNames: [
      "razor-talon harpy",
      "fallen watchman",
      "cliffside gargoyle",
      "highland wyvern",
    ],
    eliteNames: ["harpy matriarch", "cursed tower sentinel"],
    miniBossName: "Captain Garrick the Oathbreaker",
    bossName: "Vaelen, Fallen Warden of Highridge",
    weaponPrefix: "Highridge",
    armorPrefix: "Garrison",
  },
  {
    name: "Clockwork Foundry of Ironhold",
    minLevel: 16,
    maxLevel: 22,
    isDark: false,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_POISON",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Steam-Filled",
      "Gear-Driven",
      "Bronze-Plated",
      "Hissing",
      "Mechanical",
    ],
    roomNouns: [
      "Assembly Floor",
      "Piston Chamber",
      "Boiler Room",
      "Foundry Catwalk",
      "Dynamo Vault",
    ],
    trashNames: [
      "rogue clockwork drone",
      "steam-vent gremlin",
      "brass patrol spider",
      "scrap golem",
    ],
    eliteNames: ["heavy steam automaton", "arc-welder construct"],
    miniBossName: "Foreman Brassgear",
    bossName: "Arch-Machinist Cogsworth",
    weaponPrefix: "Clockwork",
    armorPrefix: "Steamforged",
  },
  {
    name: "Ashen Wastes of Cinderfall",
    minLevel: 19,
    maxLevel: 25,
    isDark: false,
    weakness: "WEAK_ICE",
    resistance: "RES_FIRE",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Scorched",
      "Smoldering",
      "Basalt",
      "Sulfurous",
      "Charred",
    ],
    roomNouns: [
      "Lava Flats",
      "Obsidian Ridge",
      "Ash Crater",
      "Magma Fissure",
      "Cinder Spire",
    ],
    trashNames: [
      "ashland salamander",
      "cinder imp",
      "magma hound",
      "charred skeleton",
    ],
    eliteNames: ["flame-forged drake", "obsidian fire elemental"],
    miniBossName: "Ignis Flamecaller",
    bossName: "Pyreclaw, the Magma Wyrm",
    weaponPrefix: "Cinderfall",
    armorPrefix: "Magmascale",
  },
  {
    name: "Frostbite Glacier & Yeti Caverns",
    minLevel: 22,
    maxLevel: 28,
    isDark: false,
    weakness: "WEAK_FIRE",
    resistance: "RES_ICE",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Glacial",
      "Snow-Blind",
      "Permafrost",
      "Icicle-Hung",
      "Bitter",
    ],
    roomNouns: [
      "Ice Crevasse",
      "Frozen Cavern",
      "Blizzard Pass",
      "Crystal Shelf",
      "Jotunn Hall",
    ],
    trashNames: [
      "snowstalker wolf",
      "frostbite yeti",
      "ice wraith",
      "glacial mammoth",
    ],
    eliteNames: ["frost giant berserker", "rime-heart elemental"],
    miniBossName: "Skadi the Iceweaver",
    bossName: "Jotunn King Thrym",
    weaponPrefix: "Frostbite",
    armorPrefix: "Glacierplate",
  },
  {
    name: "Sunken Temple of Pelagia",
    minLevel: 25,
    maxLevel: 31,
    isDark: true,
    weakness: "WEAK_LIGHTNING",
    resistance: "RES_FIRE",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Coral-Grown",
      "Submerged",
      "Pearl-Lit",
      "Ancient",
      "Tidal",
    ],
    roomNouns: [
      "Sunken Nave",
      "Trident Shrine",
      "Kelp Courtyard",
      "Abyssal Altar",
      "Pearl Sanctuary",
    ],
    trashNames: [
      "naga myrmidon",
      "razorfin leviathan",
      "coral guardian",
      "deep-sea siren",
    ],
    eliteNames: ["naga tidecaller", "abyssal sea dragon"],
    miniBossName: "Vashj the Trident Bearer",
    bossName: "High Priestess Thalassa",
    weaponPrefix: "Pelagian",
    armorPrefix: "Leviathan",
  },
];
const EXPANSION_ZONES_PART2: ZoneThemeDef[] = [
  {
    name: "Whispering Library of Solitude",
    minLevel: 28,
    maxLevel: 34,
    isDark: false,
    weakness: "WEAK_FIRE",
    resistance: "RES_ARCANE",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Floating",
      "Ink-Stained",
      "Arcane",
      "Candle-Lit",
      "Runic",
    ],
    roomNouns: [
      "Archive Wing",
      "Scroll Rotunda",
      "Forbidden Vault",
      "Astrolabe Terrace",
      "Scriptorium",
    ],
    trashNames: [
      "animated grimoire",
      "ink-shadow familiar",
      "spellbound quill construct",
      "arcane wisp",
    ],
    eliteNames: ["runic tome guardian", "ether-bound spellweaver"],
    miniBossName: "Curator Vesper",
    bossName: "Archivist Velkan, Keeper of Secrets",
    weaponPrefix: "Runescribed",
    armorPrefix: "Archivist",
  },
  {
    name: "Blightwood Canopy & Spider Nest",
    minLevel: 30,
    maxLevel: 36,
    isDark: true,
    weakness: "WEAK_FIRE",
    resistance: "RES_POISON",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Web-Shrouded",
      "Venomous",
      "Treetop",
      "Twisted",
      "Shadowed",
    ],
    roomNouns: [
      "Canopy Bridge",
      "Cocoon Hollow",
      "Blighted Bough",
      "Silk Nest",
      "Venom Pit",
    ],
    trashNames: [
      "giant webspinner",
      "blightwood dryad",
      "venom-fang lurker",
      "shadow-bark treant",
    ],
    eliteNames: ["crimson broodmother", "corrupted forest guardian"],
    miniBossName: "Skitterfang the Widower",
    bossName: "Arachne Queen Silkweaver",
    weaponPrefix: "Venomfang",
    armorPrefix: "Chitinweave",
  },
  {
    name: "Crimson Bastion of the Blood Knight",
    minLevel: 32,
    maxLevel: 38,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "LIFE_DRAIN",
    roomAdjectives: [
      "Blood-Stained",
      "Gothic",
      "Torch-Lit",
      "Dread",
      "Obsidian",
    ],
    roomNouns: [
      "Crimson Courtyard",
      "Throne Gallery",
      "Sanguine Chapel",
      "Torture Vault",
      "Parapet",
    ],
    trashNames: [
      "vampiric thrall",
      "blood-bound gargoyle",
      "crimson death knight",
      "sanguine ghoul",
    ],
    eliteNames: ["dread bloodlord", "nosferatu inquisitor"],
    miniBossName: "Countess Carmilla",
    bossName: "Lord Malakor’s Grand Seneschal",
    weaponPrefix: "Sanguine",
    armorPrefix: "Dreadplate",
  },
  {
    name: "Sands of Khar-Dum & Forgotten Pyramid",
    minLevel: 34,
    maxLevel: 40,
    isDark: false,
    weakness: "WEAK_ICE",
    resistance: "RES_FIRE",
    bossAbility: "SUMMON_ADDS",
    roomAdjectives: [
      "Sun-Baked",
      "Sand-Swept",
      "Hieroglyphic",
      "Golden",
      "Gilded",
    ],
    roomNouns: [
      "Dune Sea",
      "Pyramid Stair",
      "Scarab Chamber",
      "Sarcophagus Hall",
      "Obelisk Plaza",
    ],
    trashNames: [
      "tomb scarab swarm",
      "embalmed guardian",
      "sandstorm djinn",
      "anubis jackal-warrior",
    ],
    eliteNames: ["cursed high mummy", "sunstone sphinx"],
    miniBossName: "Vizier Imhotep",
    bossName: "Pharaoh Khafre the Undying",
    weaponPrefix: "Sunforged",
    armorPrefix: "Pharaoh",
  },
  {
    name: "Stormspire Citadel",
    minLevel: 36,
    maxLevel: 42,
    isDark: false,
    weakness: "WEAK_EARTH",
    resistance: "RES_LIGHTNING",
    bossAbility: "FROST_NOVA",
    roomAdjectives: [
      "Thunderous",
      "Lightning-Lashed",
      "Cloud-Piercing",
      "Tempest",
      "Galvanized",
    ],
    roomNouns: [
      "Sky Bridge",
      "Conductor Spire",
      "Cyclone Court",
      "Thunder Altar",
      "Cloud Bastion",
    ],
    trashNames: [
      "stormbird falcon",
      "spark elemental",
      "sky-knight dragoon",
      "cloud giant",
    ],
    eliteNames: ["tempest archon", "lightning wyvern"],
    miniBossName: "Stormcaller Voltar",
    bossName: "Tempest Lord Zephyr",
    weaponPrefix: "Stormcaller",
    armorPrefix: "Thunderplate",
  },
  {
    name: "Abyssal Chasm of Shadowfen",
    minLevel: 38,
    maxLevel: 44,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "LIFE_DRAIN",
    roomAdjectives: [
      "Void-Touched",
      "Pitch-Black",
      "Whispering",
      "Abyssal",
      "Rift-Scarred",
    ],
    roomNouns: [
      "Chasm Edge",
      "Shadow Bridge",
      "Void Nexus",
      "Obsidian Abyss",
      "Umbral Sanctum",
    ],
    trashNames: [
      "void stalker",
      "shadow fiend",
      "abyssal horror",
      "umbral wraith",
    ],
    eliteNames: ["dread voidweaver", "abyssal annihilator"],
    miniBossName: "Malphas the Rift-Hound",
    bossName: "Nyxara, Weaver of Dusk",
    weaponPrefix: "Voidtouched",
    armorPrefix: "Shadowweave",
  },
  {
    name: "Celestial Observatory",
    minLevel: 40,
    maxLevel: 46,
    isDark: false,
    weakness: "WEAK_SHADOW",
    resistance: "RES_HOLY",
    bossAbility: "ENRAGE_50",
    roomAdjectives: [
      "Starlit",
      "Astral",
      "Crystalline",
      "Radiant",
      "Celestial",
    ],
    roomNouns: [
      "Starlight Promenade",
      "Orrery Dome",
      "Comet Terrace",
      "Nebula Vault",
      "Astral Spire",
    ],
    trashNames: [
      "starlight construct",
      "astral sentinel",
      "comet wisp",
      "celestial guardian",
    ],
    eliteNames: ["solar seraph", "nebula titan"],
    miniBossName: "Orion the Star-Warden",
    bossName: "Aetherius the Star-Seer",
    weaponPrefix: "Starforged",
    armorPrefix: "Astral",
  },
  {
    name: "Molten Core of Mount Ignis",
    minLevel: 43,
    maxLevel: 48,
    isDark: false,
    weakness: "WEAK_ICE",
    resistance: "RES_FIRE",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Incandescent",
      "Molten",
      "Volcanic",
      "Pyroclastic",
      "Blazing",
    ],
    roomNouns: [
      "Magma Conduit",
      "Caldera Bridge",
      "Sulfur Throne",
      "Forge of Titans",
      "Core Sanctum",
    ],
    trashNames: [
      "molten destroyer",
      "core hound",
      "pyroclast elemental",
      "hellfire drake",
    ],
    eliteNames: ["obsidian magma titan", "infernal dragonspawn"],
    miniBossName: "Garr, Lord of Magma",
    bossName: "Surtr, Sovereign of Cinders",
    weaponPrefix: "Hellfire",
    armorPrefix: "Molten",
  },
  {
    name: "Throne of the Void Emperor",
    minLevel: 46,
    maxLevel: 50,
    isDark: true,
    weakness: "WEAK_HOLY",
    resistance: "RES_SHADOW",
    bossAbility: "FIRE_BREATH",
    roomAdjectives: [
      "Cosmic",
      "Reality-Warped",
      "Eternal",
      "Shattered",
      "Apocalyptic",
    ],
    roomNouns: [
      "Astral Causeway",
      "Void Citadel",
      "Oblivion Gate",
      "Eternity Dais",
      "Imperial Throne",
    ],
    trashNames: [
      "void-forged legionnaire",
      "cosmic abomination",
      "oblivion knight",
      "entropy wraith",
    ],
    eliteNames: ["abyssal dreadlord", "void-dragon warmaster"],
    miniBossName: "Grand Inquisitor Vaelor",
    bossName: "Emperor Xylaroth, Scourge of Realms",
    weaponPrefix: "Worldbreaker",
    armorPrefix: "Imperium",
  },
];

const ALL_THEMES = [...EXPANSION_ZONES, ...EXPANSION_ZONES_PART2];
async function seedExpandedWorld() {
  console.log(
    "Generating 18 original expansion zones (55 rooms each = 990 rooms)...",
  );

  const [townSquare] = await db
    .select()
    .from(roomTemplates)
    .where(eq(roomTemplates.id, 1));
  if (!townSquare) {
    console.error('Run "npm run db:seed" first so Town Square (#1) exists!');
    process.exit(1);
  }

  const [nexusRoom] = await db
    .insert(roomTemplates)
    .values({
      zoneId: 1,
      title: "{CGrand Astral Nexus of Realms{x",
      description:
        "Eighteen shimmering planar portals arranged in a vast marble amphitheater lead to distant lands across the realm. " +
        "Glowing runes above each archway indicate the recommended adventurer level. South leads back to Town Square.",
      exits: { south: { targetRoomId: 1 } },
      flags: ["SAFE", "NO_MOB", "INDOORS", "RECALL"],
    })
    .returning();

  const updatedTownExits = {
    ...(townSquare.exits as Record<string, { targetRoomId: number }>),
    north: { targetRoomId: nexusRoom.id },
  };
  await db
    .update(roomTemplates)
    .set({ exits: updatedTownExits })
    .where(eq(roomTemplates.id, 1));

  const nexusExits: Record<string, { targetRoomId: number }> = {
    south: { targetRoomId: 1 },
  };

    for (let zIdx = 0; zIdx < ALL_THEMES.length; zIdx++) {
    const theme = ALL_THEMES[zIdx];
    const portalKey = `zone${zIdx + 1}`;
    const res = await seedProceduralZone(theme, {
      nexusRoomId: nexusRoom.id,
      portalExitName: portalKey,
      keyIdOffset: 8000,
      statScaleMult: 1.0,
      tagLabel: 'Endgame',
    });
    nexusExits[portalKey] = { targetRoomId: res.entranceRoomId };
  }


  const portalLines = ALL_THEMES.map(
    (t, idx) =>
      `  {Czone${idx + 1}{x -> ${t.name} (Lvl ${t.minLevel}-${t.maxLevel})`,
  ).join("\r\n");
  await db
    .update(roomTemplates)
    .set({
      exits: nexusExits,
      description: `Eighteen shimmering planar portals lead to realms across the world (type 'zone1' through 'zone18' to step through, or 'south' for Town Square):\r\n${portalLines}`,
    })
    .where(eq(roomTemplates.id, nexusRoom.id));

  console.log(
    "\nWorld Expansion Complete! Added 18 zones (990 rooms) linked north of Town Square (#1).",
  );
  await pool.end();
}

seedExpandedWorld().catch((err) => {
  console.error("Expansion seed failed:", err);
  process.exit(1);
});
