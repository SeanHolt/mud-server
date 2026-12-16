export interface SeedZoneDef {
  key: string;
  name: string;
  minLevel: number;
  maxLevel: number;
  resetIntervalMinutes: number;
}

export interface SeedRoomDef {
  key: string;
  zoneKey: string;
  title: string;
  description: string;
  flags: string[];
  exits: Record<string, { targetKey: string; doorFlags?: string[]; keyItemKey?: string }>;
}

export const SEED_ZONES: SeedZoneDef[] = [
  { key: 'midgaard', name: 'Grand City of Midgaard', minLevel: 1, maxLevel: 10, resetIntervalMinutes: 15 },
  { key: 'woods', name: 'The Whispering Woods', minLevel: 2, maxLevel: 12, resetIntervalMinutes: 15 },
  {
    key: 'catacombs',
    name: 'Sunken Catacombs of Malakor',
    minLevel: 6,
    maxLevel: 20,
    resetIntervalMinutes: 20,
  },
  {
    key: 'peaks',
    name: 'Dragonspire Peaks & Obsidian Citadel',
    minLevel: 15,
    maxLevel: 35,
    resetIntervalMinutes: 25,
  },
];

export const SEED_ROOMS: SeedRoomDef[] = [
  // ZONE 1: GRAND CITY OF MIDGAARD (13 Rooms)
  {
    key: 'mid_square',
    zoneKey: 'midgaard',
    title: '{YTown Square of Midgaard{x',
    description:
      'A grand cobblestone plaza centered around a marble fountain. Bustling avenues branch in every direction.',
    flags: ['SAFE'],
    exits: {
      north: { targetKey: 'mid_north_ave' },
      east: { targetKey: 'mid_market' },
      south: { targetKey: 'mid_south_ave' },
      west: { targetKey: 'mid_west_ave' },
    },
  },
  {
    key: 'mid_north_ave',
    zoneKey: 'midgaard',
    title: '{WNorth Temple Avenue{x',
    description:
      'White marble pillars flank the avenue leading toward the High Temple. The training yard lies east.',
    flags: ['SAFE'],
    exits: {
      south: { targetKey: 'mid_square' },
      north: { targetKey: 'mid_temple' },
      east: { targetKey: 'mid_training' },
    },
  },
  {
    key: 'mid_temple',
    zoneKey: 'midgaard',
    title: '{WTemple of the Dawn{x',
    description:
      'Sunlight streams through stained-glass windows onto an alabaster altar. Incense hangs in the quiet air.',
    flags: ['SAFE', 'BANK'],
    exits: { south: { targetKey: 'mid_north_ave' } },
  },
  {
    key: 'mid_training',
    zoneKey: 'midgaard',
    title: '{GGrand Garrison Training Yard{x',
    description: 'Straw dummies, archery targets, and weapon racks fill this packed-dirt courtyard.',
    flags: [],
    exits: { west: { targetKey: 'mid_north_ave' } },
  },
  {
    key: 'mid_market',
    zoneKey: 'midgaard',
    title: '{YMerchant Square{x',
    description:
      'Colorful awnings shade busy stalls. An armory stands north, an apothecary east, and a smithy south.',
    flags: ['SAFE'],
    exits: {
      west: { targetKey: 'mid_square' },
      north: { targetKey: 'mid_armory' },
      east: { targetKey: 'mid_alchemy' },
      south: { targetKey: 'mid_forge' },
    },
  },
  {
    key: 'mid_armory',
    zoneKey: 'midgaard',
    title: '{CGarrison Armory & Outfitter{x',
    description: 'Racks of gleaming steel blades, shields, and studded leather armor line the walls.',
    flags: ['SAFE'],
    exits: { south: { targetKey: 'mid_market' } },
  },
  {
    key: 'mid_alchemy',
    zoneKey: 'midgaard',
    title: '{MArcane Apothecary{x',
    description:
      'Bubbling glass retorts and shelves of glowing crimson and sapphire vials fill this aromatic shop.',
    flags: ['SAFE', 'ALCHEMY'],
    exits: { west: { targetKey: 'mid_market' } },
  },
  {
    key: 'mid_forge',
    zoneKey: 'midgaard',
    title: '{RBlazing Anvil Smithy{x',
    description: 'A roaring coal furnace radiates intense heat beside a massive iron anvil.',
    flags: ['SAFE', 'FORGE'],
    exits: { north: { targetKey: 'mid_market' } },
  },
  {
    key: 'mid_south_ave',
    zoneKey: 'midgaard',
    title: '{yLantern Row{x',
    description:
      'Warm lantern light spills from the Wayfarer Inn to the east and a stone estate to the west.',
    flags: ['SAFE'],
    exits: {
      north: { targetKey: 'mid_square' },
      east: { targetKey: 'mid_inn' },
      west: { targetKey: 'mid_estate' },
      south: { targetKey: 'mid_wharf' },
    },
  },
  {
    key: 'mid_inn',
    zoneKey: 'midgaard',
    title: '{YThe Wayfarer Inn & Vaults{x',
    description: 'A crackling hearth warms weary adventurers beside reinforced oak storage lockers.',
    flags: ['SAFE', 'INN'],
    exits: { west: { targetKey: 'mid_south_ave' } },
  },
  {
    key: 'mid_estate',
    zoneKey: 'midgaard',
    title: '{CCobblehill Townhouse{x',
    description:
      'A cozy timber-beamed residence with a private fireplace and sturdy oak doors—currently for sale.',
    flags: ['SAFE', 'FOR_SALE', 'PRICE_500'],
    exits: { east: { targetKey: 'mid_south_ave' } },
  },
  {
    key: 'mid_wharf',
    zoneKey: 'midgaard',
    title: '{WSouth River Wharf{x',
    description: 'Wooden piers jut out into the slow-moving Midgaard River.',
    flags: ['SAFE'],
    exits: { north: { targetKey: 'mid_south_ave' } },
  },
  {
    key: 'mid_west_ave',
    zoneKey: 'midgaard',
    title: '{WWest City Gate{x',
    description: 'Iron-reinforced gates guard the western road leading into the Whispering Woods.',
    flags: ['SAFE'],
    exits: { east: { targetKey: 'mid_square' }, west: { targetKey: 'woods_entrance' } },
  },
  // ZONE 2: THE WHISPERING WOODS (11 Rooms)
  {
    key: 'woods_entrance',
    zoneKey: 'woods',
    title: '{gEdge of the Whispering Woods{x',
    description: 'Ancient oaks tower over a mossy dirt trail heading west into deeper forest.',
    flags: [],
    exits: { east: { targetKey: 'mid_west_ave' }, west: { targetKey: 'woods_crossroad' } },
  },
  {
    key: 'woods_crossroad',
    zoneKey: 'woods',
    title: '{gTangled Forest Crossroads{x',
    description:
      'Overgrown paths split north toward a sunlit glade, south toward rocky hills, and west toward an old watchpost.',
    flags: [],
    exits: {
      east: { targetKey: 'woods_entrance' },
      north: { targetKey: 'woods_glade' },
      south: { targetKey: 'woods_ridge' },
      west: { targetKey: 'woods_deep' },
    },
  },
  {
    key: 'woods_glade',
    zoneKey: 'woods',
    title: '{GSunlit Silverleaf Glade{x',
    description:
      'Beams of golden light pierce the canopy, illuminating wild patches of fragrant silverleaf herbs.',
    flags: ['GATHER_8'],
    exits: {
      south: { targetKey: 'woods_crossroad' },
      east: { targetKey: 'woods_brook' },
      north: { targetKey: 'woods_ruins' },
    },
  },
  {
    key: 'woods_brook',
    zoneKey: 'woods',
    title: '{CBabbling Forest Brook{x',
    description: 'Crystal-clear water tumbles over smooth river stones beneath weeping willows.',
    flags: [],
    exits: { west: { targetKey: 'woods_glade' } },
  },
  {
    key: 'woods_ruins',
    zoneKey: 'woods',
    title: '{DMoss-Covered Shrine{x',
    description: 'Crumbling stone pillars stand in a silent circle beneath choking ivy.',
    flags: [],
    exits: { south: { targetKey: 'woods_glade' } },
  },
  {
    key: 'woods_ridge',
    zoneKey: 'woods',
    title: '{DRusted Iron Outcrop{x',
    description: 'Jagged veins of raw iron ore jut out from a steep, wind-scoured hillside.',
    flags: ['GATHER_7'],
    exits: { north: { targetKey: 'woods_crossroad' }, south: { targetKey: 'woods_den' } },
  },
  {
    key: 'woods_den',
    zoneKey: 'woods',
    title: '{rShadowed Wolf Den{x',
    description: 'Gnawed bones litter the entrance to a shallow earthen cavern reeking of wet fur.',
    flags: [],
    exits: { north: { targetKey: 'woods_ridge' } },
  },
  {
    key: 'woods_deep',
    zoneKey: 'woods',
    title: '{gHollow Oak Thicket{x',
    description: 'Thorny briars and gnarled roots choke the trail between ancient trees.',
    flags: [],
    exits: {
      east: { targetKey: 'woods_crossroad' },
      north: { targetKey: 'woods_bandit_camp' },
      west: { targetKey: 'woods_watchpost' },
    },
  },
  {
    key: 'woods_bandit_camp',
    zoneKey: 'woods',
    title: '{yHidden Bandit Encampment{x',
    description: 'Tattered canvas tents surround a smoldering campfire piled with stolen crates.',
    flags: [],
    exits: { south: { targetKey: 'woods_deep' }, north: { targetKey: 'woods_hollow' } },
  },
  {
    key: 'woods_hollow',
    zoneKey: 'woods',
    title: '{gOld Lumberjack Clearing{x',
    description: 'Rotting tree stumps and a rusted saw sit abandoned in tall grass.',
    flags: [],
    exits: { south: { targetKey: 'woods_bandit_camp' } },
  },
  {
    key: 'woods_watchpost',
    zoneKey: 'woods',
    title: '{yRanger Watchpost{x',
    description:
      'A fortified timber cabin overlooking a dark stone stair descending underground and a mountain trail north.',
    flags: ['SAFE'],
    exits: {
      east: { targetKey: 'woods_deep' },
      down: { targetKey: 'crypt_stairs' },
      north: { targetKey: 'peaks_foothills' },
    },
  },

  // ZONE 3: SUNKEN CATACOMBS OF MALAKOR (9 Rooms)
  {
    key: 'crypt_stairs',
    zoneKey: 'catacombs',
    title: '{DCatacombs Descent{x',
    description: 'Slick, moss-covered stone steps spiral down into freezing subterranean darkness.',
    flags: [],
    exits: { up: { targetKey: 'woods_watchpost' }, north: { targetKey: 'crypt_vestibule' } },
  },
  {
    key: 'crypt_vestibule',
    zoneKey: 'catacombs',
    title: '{DVestibule of Restless Dead{x',
    description: 'Shattered urns and cobweb-draped alcoves line a low vaulted corridor.',
    flags: [],
    exits: {
      south: { targetKey: 'crypt_stairs' },
      west: { targetKey: 'crypt_ossuary' },
      east: { targetKey: 'crypt_alchemy_lab' },
      north: { targetKey: 'crypt_hall' },
    },
  },
  {
    key: 'crypt_ossuary',
    zoneKey: 'catacombs',
    title: '{wThe Bone Ossuary{x',
    description: 'Thousands of bleached skulls are mortared into the damp stone walls.',
    flags: [],
    exits: { east: { targetKey: 'crypt_vestibule' } },
  },
  {
    key: 'crypt_alchemy_lab',
    zoneKey: 'catacombs',
    title: '{MRuined Necromancer Lab{x',
    description: 'Shattered glass alembics and stained parchment notes cover a stone workbench.',
    flags: ['ALCHEMY'],
    exits: { west: { targetKey: 'crypt_vestibule' } },
  },
  {
    key: 'crypt_hall',
    zoneKey: 'catacombs',
    title: '{rHall of Shattered Sarcophagi{x',
    description:
      'Heavy stone coffin lids lie broken across the floor. A skull-engraved iron gate blocks the north.',
    flags: [],
    exits: {
      south: { targetKey: 'crypt_vestibule' },
      east: { targetKey: 'crypt_altar' },
      north: { targetKey: 'crypt_vault', doorFlags: ['DOOR', 'CLOSED', 'LOCKED'], keyItemKey: 'i_crypt_key' },
    },
  },
  {
    key: 'crypt_altar',
    zoneKey: 'catacombs',
    title: '{MCursed Obsidian Altar{x',
    description: 'Violet necromantic flames dance across a blood-stained altar at the heart of the crypt.',
    flags: [],
    exits: { west: { targetKey: 'crypt_hall' }, south: { targetKey: 'crypt_scriptorium' } },
  },
  {
    key: 'crypt_scriptorium',
    zoneKey: 'catacombs',
    title: '{DForbidden Scriptorium{x',
    description: 'Rotting grimoires and iron chains hang from corroded ceiling hooks.',
    flags: [],
    exits: { north: { targetKey: 'crypt_altar' } },
  },
  {
    key: 'crypt_vault',
    zoneKey: 'catacombs',
    title: '{YSunken Reliquary Vault{x',
    description: 'Gilded weapon racks and ancient chests gleam behind the heavy skull gate.',
    flags: [],
    exits: {
      south: { targetKey: 'crypt_hall', doorFlags: ['DOOR', 'CLOSED', 'LOCKED'], keyItemKey: 'i_crypt_key' },
      east: { targetKey: 'crypt_sanctum' },
    },
  },
  {
    key: 'crypt_sanctum',
    zoneKey: 'catacombs',
    title: '{WSealed Sunlit Sanctum{x',
    description: 'A quiet underground chapel warded against the undead, complete with a stone storage chest.',
    flags: ['SAFE', 'BANK'],
    exits: { west: { targetKey: 'crypt_vault' } },
  },

  // ZONE 4: DRAGONSPIRE PEAKS & OBSIDIAN CITADEL (9 Rooms)
  {
    key: 'peaks_foothills',
    zoneKey: 'peaks',
    title: '{yWind-Scoured Foothills{x',
    description: 'Loose scree and jagged boulders mark the steep climb toward Dragonspire Peaks.',
    flags: [],
    exits: { south: { targetKey: 'woods_watchpost' }, north: { targetKey: 'peaks_switchback' } },
  },
  {
    key: 'peaks_switchback',
    zoneKey: 'peaks',
    title: '{WGranite Switchback Trail{x',
    description: 'Howling mountain winds whip snow across a narrow ledge overlooking the forest far below.',
    flags: [],
    exits: { south: { targetKey: 'peaks_foothills' }, up: { targetKey: 'peaks_ridge' } },
  },
  {
    key: 'peaks_ridge',
    zoneKey: 'peaks',
    title: '{CIcy Razorback Ridge{x',
    description: 'Glittering frost coats every rock along this treacherous high-altitude crest.',
    flags: [],
    exits: {
      down: { targetKey: 'peaks_switchback' },
      east: { targetKey: 'peaks_cavern' },
      north: { targetKey: 'peaks_citadel_gate' },
    },
  },
  {
    key: 'peaks_cavern',
    zoneKey: 'peaks',
    title: '{CCrystalline Frost Cavern{x',
    description: 'Towering spires of translucent blue ice hum with elemental cold.',
    flags: [],
    exits: { west: { targetKey: 'peaks_ridge' } },
  },
  {
    key: 'peaks_citadel_gate',
    zoneKey: 'peaks',
    title: '{RObsidian Citadel Gates{x',
    description: 'Colossal black basalt gates flanked by burning braziers guard the volcanic fortress.',
    flags: [],
    exits: { south: { targetKey: 'peaks_ridge' }, north: { targetKey: 'peaks_courtyard' } },
  },
  {
    key: 'peaks_courtyard',
    zoneKey: 'peaks',
    title: '{rScorched Basalt Courtyard{x',
    description: 'Cracks of glowing magma split the black stone tiles of this ruined fortress yard.',
    flags: [],
    exits: {
      south: { targetKey: 'peaks_citadel_gate' },
      west: { targetKey: 'peaks_armory' },
      east: { targetKey: 'peaks_forge' },
      north: { targetKey: 'peaks_throne' },
    },
  },
  {
    key: 'peaks_armory',
    zoneKey: 'peaks',
    title: '{DDragonscale Arsenal{x',
    description: 'Charred weapon stands and obsidian shields line the soot-blackened walls.',
    flags: [],
    exits: { east: { targetKey: 'peaks_courtyard' } },
  },
  {
    key: 'peaks_forge',
    zoneKey: 'peaks',
    title: '{RMagma Heart Forge{x',
    description: 'A river of molten lava powers an ancient dwarven anvil capable of forging legendary steel.',
    flags: ['FORGE'],
    exits: { west: { targetKey: 'peaks_courtyard' } },
  },
  {
    key: 'peaks_throne',
    zoneKey: 'peaks',
    title: '{RThrone of the Cinder Wyrm{x',
    description:
      'A vast volcanic caldera open to the ash-choked sky, piled high with melted gold and dragon bones.',
    flags: [],
    exits: { south: { targetKey: 'peaks_courtyard' } },
  },
];
