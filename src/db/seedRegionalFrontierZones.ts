import 'dotenv/config';
import { eq } from 'drizzle-orm';
import { db, pool } from './index.js';
import { roomTemplates, zones } from './schema.js';
import { type ProceduralZoneTheme, seedProceduralZone } from './ZoneSeederBuilder.js';

const FRONTIER_THEMES: ProceduralZoneTheme[] = [
  {
    name: 'Whispering Fen & Boglands',
    minLevel: 8,
    maxLevel: 16,
    isDark: false,
    weakness: 'WEAK_FIRE',
    resistance: 'RESIST_POISON',
    bossAbility: 'AI_POISON_SPIT',
    roomAdjectives: ['Misty', 'Sunken', 'Reed-Choked', 'Murky', 'Moss-Draped'],
    roomNouns: ['Boardwalk', 'Mire', 'Cypress Hollow', 'Bog Crossing', 'Silt Bank'],
    trashNames: ['Bog Lurker', 'Mire Toad', 'Fen Viper', 'Swamp Leech'],
    eliteNames: ['Rotbark Shambler', 'Bog Witch Covenist'],
    miniBossName: 'Gorgoroth the Mire-Tusk',
    bossName: 'Vespera, Matriarch of the Sunken Fen',
    weaponPrefix: 'Fen-Venom',
    armorPrefix: 'Mire-Woven',
  },
  {
    name: 'Sunscorch Badlands & Canyon',
    minLevel: 18,
    maxLevel: 28,
    isDark: false,
    weakness: 'WEAK_COLD',
    resistance: 'RESIST_FIRE',
    bossAbility: 'AI_FIRE_BREATH',
    roomAdjectives: ['Blistering', 'Red-Stone', 'Wind-Scoured', 'Sun-Bleached', 'Canyon'],
    roomNouns: ['Mesa', 'Ravine', 'Sandstone Arch', 'Dry Wash', 'Basalt Overlook'],
    trashNames: ['Dune Stalker', 'Canyon Wyvern', 'Dust Devil', 'Scorpion Ravager'],
    eliteNames: ['Sunblade Marauder', 'Obsidian Basilisk'],
    miniBossName: 'Kaelen the Scorched Warlord',
    bossName: 'Ignis-Rath, Emperor of the Red Wastes',
    weaponPrefix: 'Sunforged',
    armorPrefix: 'Sandstone',
  },
  {
    name: 'Frostfang Glacier & Ice Caverns',
    minLevel: 30,
    maxLevel: 42,
    isDark: true,
    weakness: 'WEAK_FIRE',
    resistance: 'RESIST_COLD',
    bossAbility: 'AI_FROST_NOVA',
    roomAdjectives: ['Glacial', 'Rime-Crusted', 'Howling', 'Crystalline', 'Permafrost'],
    roomNouns: ['Crevasse', 'Ice Cavern', 'Frozen Spire', 'Snowdrift Pass', 'Frost Vault'],
    trashNames: ['Frost Wolf', 'Ice Elemental', 'Glacier Yeti', 'Rime Wraith'],
    eliteNames: ['Frostbound Valkyrie', 'Cryo-Drake'],
    miniBossName: 'Jotun Jarl Skadi',
    bossName: 'Niflheim, Heart of the Eternal Winter',
    weaponPrefix: 'Glacier-Bite',
    armorPrefix: 'Permafrost',
  },
  {
    name: 'Thunderpeak Cloud Citadel',
    minLevel: 44,
    maxLevel: 58,
    isDark: false,
    weakness: 'WEAK_EARTH',
    resistance: 'RESIST_LIGHTNING',
    bossAbility: 'AI_CHAIN_LIGHTNING',
    roomAdjectives: ['Storm-Lashed', 'Cloud-Veiled', 'Tempest', 'Skyward', 'Crackling'],
    roomNouns: ['Promontory', 'Bridge of Winds', 'Nimbus Terrace', 'Thunder Spire', 'Aerie'],
    trashNames: ['Storm Harpy', 'Cloud Roc', 'Tempest Djinn', 'Sky Sentinel'],
    eliteNames: ['Thunderlord Knight', 'Lightning Wyrm'],
    miniBossName: 'Aetherius the Stormcaller',
    bossName: 'Stratos, Sovereign of the Tempest',
    weaponPrefix: 'Stormcaller',
    armorPrefix: 'Cloudsteel',
  },
  {
    name: 'Sunken Abyssal Trench',
    minLevel: 60,
    maxLevel: 76,
    isDark: true,
    weakness: 'WEAK_LIGHTNING',
    resistance: 'RESIST_COLD',
    bossAbility: 'AI_TIDAL_CRUSH',
    roomAdjectives: ['Abyssal', 'Bioluminescent', 'Crushing', 'Coral-Encrusted', 'Tidal'],
    roomNouns: ['Trench', 'Grotto', 'Sunken Galleon', 'Kelp Forest', 'Abyssal Altar'],
    trashNames: ['Deep Leviathan Spawn', 'Abyssal Angler', 'Tidal Naga', 'Coral Golem'],
    eliteNames: ['Kraken Tentacle Horror', 'Depths Oracle'],
    miniBossName: 'Charybdis the Maw',
    bossName: 'Thalassor, Leviathan of the Deep',
    weaponPrefix: 'Abyssal-Tide',
    armorPrefix: 'Leviathan-Scale',
  },
  {
    name: 'Cinderforge Obsidian Caldera',
    minLevel: 78,
    maxLevel: 95,
    isDark: true,
    weakness: 'WEAK_COLD',
    resistance: 'RESIST_FIRE',
    bossAbility: 'AI_METEOR_STRIKE',
    roomAdjectives: ['Molten', 'Ashen', 'Magma-Lit', 'Sulfurous', 'Obsidian'],
    roomNouns: ['Caldera', 'Lava Bridge', 'Slag Foundry', 'Basalt Core', 'Cinder Throne'],
    trashNames: ['Magma Hound', 'Cinder Imp', 'Obsidian Construct', 'Flame Revenant'],
    eliteNames: ['Pyre Dreadlord', 'Molten Behemoth'],
    miniBossName: 'Vulcanus the Forgemaster',
    bossName: 'Pyrothar, World-Burner of the Caldera',
    weaponPrefix: 'Cinderforge',
    armorPrefix: 'Obsidian-Plate',
  },
];

const CARDINAL_PAIRS: Array<{ dir: string; opposite: string }> = [
  { dir: 'north', opposite: 'south' },
  { dir: 'east', opposite: 'west' },
  { dir: 'south', opposite: 'north' },
  { dir: 'west', opposite: 'east' },
  { dir: 'up', opposite: 'down' },
  { dir: 'down', opposite: 'up' },
];

export async function seedRegionalFrontierZones(): Promise<void> {
  const existingZones = await db.select().from(zones);
  const existingNames = new Set(existingZones.map((z) => z.name.toLowerCase()));
  const allRooms = await db.select().from(roomTemplates);

  // Pick candidate frontier rooms across distinct base zones (excluding Town Square #1 and Astral Nexus)
  const usedZoneIds = new Set<number>();
  const usedRoomIds = new Set<number>([1]);
  const candidateAnchors: Array<{
    room: (typeof allRooms)[number];
    dir: string;
    opposite: string;
  }> = [];

  for (const room of allRooms) {
    if (room.id === 1) continue;
    if (room.title.includes('Astral Nexus')) {
      usedRoomIds.add(room.id);
      continue;
    }
    if (usedZoneIds.has(room.zoneId)) continue;
    const exits = (room.exits as Record<string, { targetRoomId: number }>) ?? {};
    const exitKeys = Object.keys(exits);
    // Prefer outer/edge rooms with 1-3 exits and at least one open cardinal direction
    if (exitKeys.length === 0 || exitKeys.length > 3) continue;

    const openPair = CARDINAL_PAIRS.find((p) => !(p.dir in exits));
    if (!openPair) continue;

    usedZoneIds.add(room.zoneId);
    usedRoomIds.add(room.id);
    candidateAnchors.push({ room, dir: openPair.dir, opposite: openPair.opposite });
    if (candidateAnchors.length >= FRONTIER_THEMES.length) break;
  }

  // Fallback if fewer distinct zones had open cardinal exits: pick any non-nexus room with an open cardinal exit
  if (candidateAnchors.length < FRONTIER_THEMES.length) {
    for (const room of allRooms) {
      if (usedRoomIds.has(room.id)) continue;
      const exits = (room.exits as Record<string, { targetRoomId: number }>) ?? {};
      const openPair = CARDINAL_PAIRS.find((p) => !(p.dir in exits));
      if (!openPair) continue;
      usedRoomIds.add(room.id);
      candidateAnchors.push({ room, dir: openPair.dir, opposite: openPair.opposite });
      if (candidateAnchors.length >= FRONTIER_THEMES.length) break;
    }
  }

  console.log('\nSeeding 6 Spread-Out Regional Frontier Zones across the World Map...');
  let seededCount = 0;

  for (let i = 0; i < FRONTIER_THEMES.length; i++) {
    const theme = FRONTIER_THEMES[i];
    if (existingNames.has(theme.name.toLowerCase())) continue;

    const anchor = candidateAnchors[i];
    if (!anchor) break;

    const result = await seedProceduralZone(theme, {
      nexusRoomId: anchor.room.id,
      portalExitName: anchor.opposite,
      keyIdOffset: 9000 + i * 100,
      statScaleMult: 1.0,
      tagLabel: `Frontier-${i + 1}`,
    });

    // Link the anchor room's open cardinal direction directly to the new zone's entrance room
    const latestAnchor = (
      await db.select().from(roomTemplates).where(eq(roomTemplates.id, anchor.room.id))
    )[0];
    const updatedExits = {
      ...((latestAnchor?.exits as Record<string, { targetRoomId: number }>) ?? {}),
      [anchor.dir]: { targetRoomId: result.entranceRoomId },
    };
    await db.update(roomTemplates).set({ exits: updatedExits }).where(eq(roomTemplates.id, anchor.room.id));

    console.log(
      `    -> Linked ${anchor.dir.toUpperCase()} from Room #${anchor.room.id} (${anchor.room.title.replace(/\{[a-zA-Z]/g, '')}) to Zone #${result.zoneId} Entrance #${result.entranceRoomId}`,
    );
    seededCount++;
  }

  console.log(
    `Regional Frontier Seeding Complete! Added ${seededCount} spread-out zones (${seededCount * 55} rooms).\n`,
  );
}

if (process.argv[1]?.endsWith('seedRegionalFrontierZones.ts')) {
  seedRegionalFrontierZones()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Regional frontier seed failed:', err);
      process.exit(1);
    });
}
