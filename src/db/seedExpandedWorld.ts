import "dotenv/config";
import { eq } from "drizzle-orm";
import { db, pool } from "./index.js";
import { itemTemplates, mobTemplates, roomTemplates, zones } from "./schema.js";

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
          itemType: "WEAPON",
          wearSlot: "WIELD",
          properties: {
            damageDice: `${1 + Math.floor(avgLvl / 10)}d${Math.min(12, 6 + Math.floor(avgLvl / 8))}+${Math.floor(avgLvl / 2)}`,
            hitroll: 1 + Math.floor(avgLvl / 8),
            damroll: 1 + Math.floor(avgLvl / 8),
            minLevel: theme.minLevel,
            value: avgLvl * 45,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} shield buckler`,
          shortDesc: `${theme.armorPrefix} Shield`,
          longDesc: `A sturdy ${theme.armorPrefix} shield lies here.`,
          itemType: "ARMOR",
          wearSlot: "SHIELD",
          properties: {
            ac: 2 + Math.floor(avgLvl / 4),
            con: 1 + Math.floor(avgLvl / 15),
            minLevel: theme.minLevel,
            value: avgLvl * 35,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} helm crown`,
          shortDesc: `${theme.armorPrefix} Helm`,
          longDesc: `A reinforced ${theme.armorPrefix} helm rests here.`,
          itemType: "ARMOR",
          wearSlot: "HEAD",
          properties: {
            ac: 2 + Math.floor(avgLvl / 5),
            wis: 1 + Math.floor(avgLvl / 15),
            minLevel: theme.minLevel,
            value: avgLvl * 35,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} breastplate armor`,
          shortDesc: `{W${theme.armorPrefix} Breastplate{x`,
          longDesc: `Heavy ${theme.armorPrefix} chest armor lies here.`,
          itemType: "ARMOR",
          wearSlot: "BODY",
          properties: {
            ac: 4 + Math.floor(avgLvl / 3),
            con: 1 + Math.floor(avgLvl / 12),
            maxHp: avgLvl * 4,
            minLevel: theme.minLevel,
            value: avgLvl * 60,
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
            ac: 1 + Math.floor(avgLvl / 6),
            str: 1 + Math.floor(avgLvl / 14),
            hitroll: 1 + Math.floor(avgLvl / 10),
            minLevel: theme.minLevel,
            value: avgLvl * 30,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} greaves leggings`,
          shortDesc: `${theme.armorPrefix} Greaves`,
          longDesc: `Articulated ${theme.armorPrefix} legplates rest here.`,
          itemType: "ARMOR",
          wearSlot: "LEGS",
          properties: {
            ac: 2 + Math.floor(avgLvl / 5),
            dex: 1 + Math.floor(avgLvl / 14),
            minLevel: theme.minLevel,
            value: avgLvl * 35,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.armorPrefix.toLowerCase()} boots sabatons`,
          shortDesc: `${theme.armorPrefix} Sabatons`,
          longDesc: `Sturdy ${theme.armorPrefix} boots rest here.`,
          itemType: "ARMOR",
          wearSlot: "FEET",
          properties: {
            ac: 1 + Math.floor(avgLvl / 6),
            dex: 1 + Math.floor(avgLvl / 14),
            minLevel: theme.minLevel,
            value: avgLvl * 30,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} draught potion`,
          shortDesc: `{C${theme.weaponPrefix} Vital Draught{x`,
          longDesc: `A glowing vial of ${theme.weaponPrefix} draught lies here.`,
          itemType: "CONSUMABLE",
          wearSlot: null,
          properties: {
            healHp: 40 + avgLvl * 14,
            healMana: 40 + avgLvl * 14,
            value: 20 + avgLvl * 5,
          },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} sanctum key`,
          shortDesc: `{YKey to the ${theme.weaponPrefix} Inner Sanctum{x`,
          longDesc: `An ornate key humming with power lies here.`,
          itemType: "KEY",
          wearSlot: null,
          properties: { keyId: 8000 + zoneRow.id, value: 100 },
        },
        {
          zoneId: zoneRow.id,
          keywords: `${theme.weaponPrefix.toLowerCase()} sovereign warblade weapon`,
          shortDesc: `{M${theme.weaponPrefix} Sovereign Warblade{x`,
          longDesc: `A legendary warblade radiating immense power rests here.`,
          itemType: "WEAPON",
          wearSlot: "WIELD",
          properties: {
            damageDice: `${2 + Math.floor(theme.maxLevel / 10)}d${Math.min(12, 7 + Math.floor(theme.maxLevel / 8))}+${2 + Math.floor(theme.maxLevel / 2)}`,
            hitroll: 2 + Math.floor(theme.maxLevel / 6),
            damroll: 3 + Math.floor(theme.maxLevel / 6),
            str: 1 + Math.floor(theme.maxLevel / 15),
            minLevel: theme.maxLevel - 2,
            bindOnEquip: true,
            value: theme.maxLevel * 120,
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
          ? `{G${theme.name} — Entrance Outpost{x`
          : isBossRoom
            ? `{R${theme.name} — Throne of ${theme.bossName}{x`
            : `${adj} ${noun} (#${i + 1})`,
        description: isEntrance
          ? `You stand at the threshold of ${theme.name} (Levels ${theme.minLevel}-${theme.maxLevel}). Winding paths branch deeper into the territory.`
          : isBossRoom
            ? `An ominous chamber pulsing with deadly power. Here reigns ${theme.bossName}!`
            : `You traverse the ${adj.toLowerCase()} ${noun.toLowerCase()} of ${theme.name}. Shadows shift along the edges of your vision.`,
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

    exitMaps[0]["up"] = { targetRoomId: nexusRoom.id };
    nexusExits[`zone${zIdx + 1}`] = { targetRoomId: insertedRooms[0].id };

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
      keyItemId: 8000 + zoneRow.id,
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
      longDesc: `An armored expedition quartermaster sells supplies here.`,
      level: theme.maxLevel,
      maxHp: 500 + theme.maxLevel * 40,
      damageDice: "3d8+10",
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
      const mLvl = Math.min(50, theme.minLevel + t);
      const dropItem = [sword, helm, gloves, boots][t % 4];
      for (let copy = 0; copy < 10; copy++) {
        const spawnIdx = 1 + ((t * 11 + copy * 5) % 52);
        mobBatch.push({
          zoneId: zoneRow.id,
          keywords: theme.trashNames[t]
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ""),
          shortDesc: theme.trashNames[t],
          longDesc: `${theme.trashNames[t]} prowls through the area.`,
          level: mLvl,
          maxHp: 35 + mLvl * 24,
          damageDice: `${1 + Math.floor(mLvl / 10)}d6+${Math.max(2, Math.floor(mLvl * 0.7))}`,
          expReward: mLvl * 45,
          goldReward: mLvl * 8,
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
      const eLvl = Math.min(50, avgLvl + e + 1);
      const dropItem = e === 0 ? plate : legs;
      for (let copy = 0; copy < 3; copy++) {
        const spawnIdx = 15 + ((e * 17 + copy * 11) % 38);
        mobBatch.push({
          zoneId: zoneRow.id,
          keywords: theme.eliteNames[e]
            .toLowerCase()
            .replace(/[^a-z0-9\s]/g, ""),
          shortDesc: `{C${theme.eliteNames[e]}{x`,
          longDesc: `A formidable ${theme.eliteNames[e]} stands guard here.`,
          level: eLvl,
          maxHp: 80 + eLvl * 35,
          damageDice: `${1 + Math.floor(eLvl / 8)}d8+${Math.max(4, Math.floor(eLvl * 0.9))}`,
          expReward: eLvl * 75,
          goldReward: eLvl * 16,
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

    const miniLvl = Math.min(50, theme.maxLevel - 1);
    mobBatch.push({
      zoneId: zoneRow.id,
      keywords: `${theme.miniBossName.toLowerCase().replace(/[^a-z0-9\s]/g, "")} miniboss`,
      shortDesc: `{Y${theme.miniBossName}{x`,
      longDesc: `${theme.miniBossName} clutches a gleaming sanctum key!`,
      level: miniLvl,
      maxHp: 200 + miniLvl * 55,
      damageDice: `${2 + Math.floor(miniLvl / 8)}d8+${miniLvl}`,
      expReward: miniLvl * 140,
      goldReward: miniLvl * 35,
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

    const bossLvl = theme.maxLevel;
    mobBatch.push({
      zoneId: zoneRow.id,
      keywords: `${theme.bossName.toLowerCase().replace(/[^a-z0-9\s]/g, "")} boss`,
      shortDesc: `{R${theme.bossName}{x`,
      longDesc: `${theme.bossName} towers over the sanctum, radiating lethal fury!`,
      level: bossLvl,
      maxHp: 450 + bossLvl * 95,
      damageDice: `${2 + Math.floor(bossLvl / 7)}d10+${Math.floor(bossLvl * 1.3)}`,
      expReward: bossLvl * 260,
      goldReward: bossLvl * 80,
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
      `  [+] Seeded Zone #${zoneRow.id}: ${theme.name} (Lvl ${theme.minLevel}-${theme.maxLevel}) — 55 rooms, ${mobBatch.length} mobs, 10 items`,
    );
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
