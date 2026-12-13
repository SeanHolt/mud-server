export interface SeedItemDef {
  key: string;
  zoneKey: string;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  itemType: 'WEAPON' | 'ARMOR' | 'CONSUMABLE' | 'CONTAINER' | 'KEY' | 'MISC';
  wearSlot: string | null;
  setName?: string | null;
  properties: Record<string, unknown>;
}

export interface SeedMobDef {
  key: string;
  zoneKey: string;
  keywords: string;
  shortDesc: string;
  longDesc: string;
  level: number;
  maxHp: number;
  damageDice: string;
  expReward: number;
  goldReward: number;
  aiFlags: string[];
  shopItemKeys?: string[];
  lootDrops?: Array<{ itemKey: string; chance: number }>;
  spawnRoomKey: string;
}

export const SEED_ITEMS: SeedItemDef[] = [
  { key: 'i_shortsword', zoneKey: 'midgaard', keywords: 'rusty iron shortsword sword', shortDesc: 'a rusty iron shortsword', longDesc: 'A notched iron shortsword lies in the dust.', itemType: 'WEAPON', wearSlot: 'WIELD', properties: { damageDice: '1d6+1', hitroll: 1, value: 15 } },
  { key: 'i_leather_vest', zoneKey: 'midgaard', keywords: 'studded leather vest armor', shortDesc: 'a studded leather vest', longDesc: 'A sturdy studded leather vest lies folded here.', itemType: 'ARMOR', wearSlot: 'BODY', properties: { ac: 4, con: 1, value: 30 } },
  { key: 'i_potion_heal', zoneKey: 'midgaard', keywords: 'crimson healing potion', shortDesc: 'a crimson healing potion', longDesc: 'A glass vial filled with glowing crimson liquid rests here.', itemType: 'CONSUMABLE', wearSlot: null, properties: { healHp: 55, value: 25 } },
  { key: 'i_potion_mana', zoneKey: 'midgaard', keywords: 'sapphire mana potion', shortDesc: 'a sapphire mana potion', longDesc: 'A vial of shimmering blue liquid hums with arcane energy.', itemType: 'CONSUMABLE', wearSlot: null, properties: { healMana: 55, value: 25 } },
  { key: 'i_backpack', zoneKey: 'midgaard', keywords: 'leather adventurer backpack pack', shortDesc: 'a leather adventurer backpack', longDesc: 'A roomy leather backpack with brass buckles lies here.', itemType: 'CONTAINER', wearSlot: 'BACK', properties: { capacity: 15, value: 40 } },
  { key: 'i_lantern', zoneKey: 'midgaard', keywords: 'brass hooded lantern light', shortDesc: 'a brass hooded lantern', longDesc: 'A polished brass lantern casts a warm steady glow.', itemType: 'ARMOR', wearSlot: 'LIGHT', properties: { ac: 1, wis: 1, wearAffects: ['INFRAVISION'], value: 35 } },
  { key: 'i_iron_ore', zoneKey: 'woods', keywords: 'chunk raw iron ore', shortDesc: 'a chunk of raw iron ore', longDesc: 'A heavy chunk of unrefined iron ore sits on the ground.', itemType: 'MISC', wearSlot: null, properties: { value: 12 } },
  { key: 'i_silverleaf', zoneKey: 'woods', keywords: 'sprig silverleaf herb', shortDesc: 'a sprig of silverleaf herb', longDesc: 'A fragrant silver-leafed herb lies here.', itemType: 'MISC', wearSlot: null, properties: { value: 10 } },
  { key: 'i_steel_broadsword', zoneKey: 'midgaard', keywords: 'masterwork steel broadsword sword', shortDesc: '{Ca masterwork steel broadsword{x', longDesc: 'A razor-sharp steel broadsword gleams brightly.', itemType: 'WEAPON', wearSlot: 'WIELD', properties: { damageDice: '2d5+2', hitroll: 2, damroll: 2, value: 120 } },
  { key: 'i_iron_shield', zoneKey: 'midgaard', keywords: 'reinforced kite shield', shortDesc: 'a reinforced kite shield', longDesc: 'A heavy steel-rimmed kite shield rests here.', itemType: 'ARMOR', wearSlot: 'SHIELD', properties: { ac: 5, con: 1, value: 65 } },
  { key: 'i_iron_helm', zoneKey: 'midgaard', keywords: 'crested steel helm helmet', shortDesc: 'a crested steel helm', longDesc: 'A polished steel helm with a crimson plume lies here.', itemType: 'ARMOR', wearSlot: 'HEAD', properties: { ac: 3, str: 1, value: 55 } },
  { key: 'i_ranger_boots', zoneKey: 'woods', keywords: 'supple ranger boots feet', shortDesc: 'a pair of supple ranger boots', longDesc: 'Soft dark-leather boots stitched for silent travel lie here.', itemType: 'ARMOR', wearSlot: 'FEET', properties: { ac: 2, dex: 2, value: 75 } },
  { key: 'i_wolf_cloak', zoneKey: 'woods', keywords: 'dire wolfskin cloak', shortDesc: 'a heavy dire-wolfskin cloak', longDesc: 'A thick silver-gray pelt fashioned into a warm cloak lies here.', itemType: 'ARMOR', wearSlot: 'NECK', properties: { ac: 3, str: 1, con: 1, value: 90 } },
  { key: 'i_crypt_key', zoneKey: 'catacombs', keywords: 'tarnished skeleton key', shortDesc: 'a tarnished skeleton key', longDesc: 'An ornate iron key shaped like a skull lies here.', itemType: 'KEY', wearSlot: null, properties: { keyId: 14, value: 50 } },
  { key: 'i_inferno_blade', zoneKey: 'catacombs', keywords: 'inferno runeblade sword', shortDesc: '{Rthe Inferno Runeblade{x', longDesc: 'A blackened greatsword etched with glowing fire runes pulses with heat.', itemType: 'WEAPON', wearSlot: 'WIELD', properties: { damageDice: '2d6+4', hitroll: 3, damroll: 3, str: 2, procSpell: 'fireball', procChance: 22, value: 450 } },
  { key: 'i_ring_sanc', zoneKey: 'catacombs', keywords: 'ring radiant sanctuary', shortDesc: '{Wa Ring of Radiant Sanctuary{x', longDesc: 'A platinum band radiating a soft white aura lies here.', itemType: 'ARMOR', wearSlot: 'FINGER', properties: { ac: 3, wis: 2, maxHp: 30, wearSpell: 'sanctuary', value: 500 } },
  { key: 'i_bracer_haste', zoneKey: 'catacombs', keywords: 'quicksilver bracer wrist', shortDesc: '{Ca Quicksilver Bracer of Speed{x', longDesc: 'A slender silver bracer humming with kinetic energy lies here.', itemType: 'ARMOR', wearSlot: 'WRIST', properties: { ac: 2, dex: 2, hitroll: 2, wearSpell: 'haste', value: 480 } },
  { key: 'i_frost_staff', zoneKey: 'peaks', keywords: 'glacial archmage staff', shortDesc: '{CStaff of the Glacial Spire{x', longDesc: 'A crystalline staff radiating bitter frost lies here.', itemType: 'WEAPON', wearSlot: 'WIELD', properties: { damageDice: '2d6+3', hitroll: 3, int: 4, wis: 2, maxMana: 60, procSpell: 'lightning bolt', procChance: 25, value: 850 } },
  { key: 'i_dragon_plate', zoneKey: 'peaks', keywords: 'obsidian dragonscale breastplate armor', shortDesc: '{RObsidian Dragonscale Breastplate{x', longDesc: 'Impenetrable black dragon scales forged into heavy plate armor rest here.', itemType: 'ARMOR', wearSlot: 'BODY', properties: { ac: 12, str: 2, con: 3, maxHp: 60, value: 1200 } },
  { key: 'i_wyrm_gauntlets', zoneKey: 'peaks', keywords: 'cinder wyrm gauntlets hands', shortDesc: '{YCinder-Forged Gauntlets{x', longDesc: 'Heavy black-iron gauntlets glowing faintly at the knuckles lie here.', itemType: 'ARMOR', wearSlot: 'HANDS', properties: { ac: 4, str: 2, hitroll: 3, damroll: 4, value: 750 } },
  { key: 'i_ember_belt', zoneKey: 'peaks', keywords: 'girdle molten ember waist', shortDesc: '{RGirdle of the Molten Core{x', longDesc: 'A thick iron belt inlaid with glowing magma rubies lies here.', itemType: 'ARMOR', wearSlot: 'WAIST', properties: { ac: 4, str: 3, con: 2, maxHp: 40, value: 800 } },
  { key: 'i_soul_reaver', zoneKey: 'peaks', keywords: 'soulreaver abyssal greatsword sword', shortDesc: '{MSoulreaver, Bane of Wyrms{x', longDesc: 'A terrifying obsidian greatsword swirling with violet shadow energy rests here.', itemType: 'WEAPON', wearSlot: 'WIELD', properties: { damageDice: '3d6+5', hitroll: 5, damroll: 5, str: 3, procSpell: 'life drain', procChance: 28, value: 1800 } },
  // === 5-Piece Endgame Set: CelestialAscendant ===
  {
    key: 'i_celestial_helm',
    zoneKey: 'peaks',
    keywords: 'celestial crown helm ascendant',
    shortDesc: '{YCrown of the Celestial Ascendant{x',
    longDesc: 'A radiant crown forged from fallen starlight rests here.',
    itemType: 'ARMOR',
    wearSlot: 'HEAD',
    setName: 'CelestialAscendant',
    properties: {
      ac: 14,
      int: 3,
      wis: 3,
      maxMana: 150,
      minLevel: 40,
      bindOnEquip: true,
      value: 3500,
    },
  },
  {
    key: 'i_celestial_plate',
    zoneKey: 'peaks',
    keywords: 'celestial breastplate armor ascendant',
    shortDesc: '{YStarforged Breastplate of the Ascendant{x',
    longDesc: 'A gleaming breastplate etched with astral constellations lies here.',
    itemType: 'ARMOR',
    wearSlot: 'BODY',
    setName: 'CelestialAscendant',
    properties: {
      ac: 26,
      str: 3,
      con: 4,
      maxHp: 250,
      minLevel: 40,
      bindOnEquip: true,
      value: 5000,
    },
  },
  {
    key: 'i_celestial_gauntlets',
    zoneKey: 'peaks',
    keywords: 'celestial gauntlets gloves ascendant',
    shortDesc: '{YGauntlets of Astral Dominion{x',
    longDesc: 'Pair of star-metal gauntlets crackling with golden energy.',
    itemType: 'ARMOR',
    wearSlot: 'HANDS',
    setName: 'CelestialAscendant',
    properties: {
      ac: 12,
      str: 3,
      dex: 2,
      hitroll: 5,
      damroll: 5,
      minLevel: 40,
      bindOnEquip: true,
      value: 3200,
    },
  },
  {
    key: 'i_celestial_leggings',
    zoneKey: 'peaks',
    keywords: 'celestial greaves leggings ascendant',
    shortDesc: '{YLegplates of the Eternal Firmament{x',
    longDesc: 'Heavy articulated star-metal legplates rest here.',
    itemType: 'ARMOR',
    wearSlot: 'LEGS',
    setName: 'CelestialAscendant',
    properties: {
      ac: 16,
      con: 3,
      dex: 3,
      maxHp: 175,
      minLevel: 40,
      bindOnEquip: true,
      value: 3800,
    },
  },
  {
    key: 'i_celestial_boots',
    zoneKey: 'peaks',
    keywords: 'celestial sabatons boots ascendant',
    shortDesc: '{YSabatons of the Starwalker{x',
    longDesc: 'Winged star-metal boots that hum with planar velocity.',
    itemType: 'ARMOR',
    wearSlot: 'FEET',
    setName: 'CelestialAscendant',
    properties: {
      ac: 12,
      dex: 4,
      wis: 2,
      hitroll: 4,
      maxMana: 100,
      minLevel: 40,
      bindOnEquip: true,
      value: 3200,
    },
  },

];
export const SEED_MOBS: SeedMobDef[] = [
  // Midgaard
  { key: 'm_dummy', zoneKey: 'midgaard', keywords: 'straw training dummy', shortDesc: 'a battered straw training dummy', longDesc: 'A stuffed straw training dummy stands here, bristling with splinters.', level: 1, maxHp: 45, damageDice: '1d4+0', expReward: 25, goldReward: 3, aiFlags: ['SENTINEL', 'WEAK_FIRE'], spawnRoomKey: 'mid_training' },
  { key: 'm_armorer', zoneKey: 'midgaard', keywords: 'quartermaster brom armorer shopkeeper', shortDesc: 'Quartermaster Brom', longDesc: 'Quartermaster Brom stands behind the counter polishing a steel blade.', level: 25, maxHp: 600, damageDice: '2d8+6', expReward: 100, goldReward: 50, aiFlags: ['SENTINEL', 'SHOPKEEPER'], shopItemKeys: ['i_shortsword', 'i_leather_vest', 'i_iron_shield', 'i_iron_helm', 'i_backpack', 'i_lantern'], spawnRoomKey: 'mid_armory' },
  { key: 'm_alchemist', zoneKey: 'midgaard', keywords: 'miranda alchemist shopkeeper', shortDesc: 'Alchemist Miranda', longDesc: 'Alchemist Miranda carefully measures glowing reagents behind a glass counter.', level: 25, maxHp: 500, damageDice: '2d6+4', expReward: 100, goldReward: 50, aiFlags: ['SENTINEL', 'SHOPKEEPER'], shopItemKeys: ['i_potion_heal', 'i_potion_mana'], spawnRoomKey: 'mid_alchemy' },
  { key: 'm_guard', zoneKey: 'midgaard', keywords: 'city watchman guard', shortDesc: 'a Midgaard city watchman', longDesc: 'An armored watchman stands alert by the gate, watching the western woods.', level: 6, maxHp: 150, damageDice: '1d8+4', expReward: 75, goldReward: 18, aiFlags: ['SENTINEL', 'ASSIST'], lootDrops: [{ itemKey: 'i_iron_shield', chance: 25 }, { itemKey: 'i_iron_helm', chance: 25 }], spawnRoomKey: 'mid_west_ave' },

  // Whispering Woods
  { key: 'm_ranger', zoneKey: 'woods', keywords: 'ranger captain lyra', shortDesc: 'Ranger Captain Lyra', longDesc: 'Ranger Captain Lyra studies a weathered map of the woods and catacombs.', level: 15, maxHp: 320, damageDice: '2d6+5', expReward: 150, goldReward: 40, aiFlags: ['SENTINEL'], spawnRoomKey: 'woods_watchpost' },
  { key: 'm_wolf', zoneKey: 'woods', keywords: 'snarling timber wolf', shortDesc: 'a snarling timber wolf', longDesc: 'A gaunt timber wolf prowls through the underbrush, baring its fangs.', level: 2, maxHp: 65, damageDice: '1d6+2', expReward: 45, goldReward: 8, aiFlags: ['WANDER', 'AGGRESSIVE', 'WEAK_FIRE'], lootDrops: [{ itemKey: 'i_wolf_cloak', chance: 15 }], spawnRoomKey: 'woods_crossroad' },
  { key: 'm_alpha_wolf', zoneKey: 'woods', keywords: 'alpha dire wolf', shortDesc: '{Ya scarred alpha dire wolf{x', longDesc: 'A massive silver-furred dire wolf stands guard over a pile of bones.', level: 4, maxHp: 130, damageDice: '1d8+3', expReward: 110, goldReward: 25, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_FIRE'], lootDrops: [{ itemKey: 'i_wolf_cloak', chance: 65 }, { itemKey: 'i_potion_heal', chance: 40 }], spawnRoomKey: 'woods_den' },
  { key: 'm_bandit', zoneKey: 'woods', keywords: 'forest goblin bandit', shortDesc: 'a sly forest bandit', longDesc: 'A hooded bandit lurks near the trees, clutching a jagged dagger.', level: 3, maxHp: 85, damageDice: '1d8+2', expReward: 65, goldReward: 18, aiFlags: ['WANDER', 'ASSIST'], lootDrops: [{ itemKey: 'i_potion_heal', chance: 25 }, { itemKey: 'i_shortsword', chance: 20 }], spawnRoomKey: 'woods_deep' },
  { key: 'm_bandit_chief', zoneKey: 'woods', keywords: 'bandit leader varek', shortDesc: '{RVarek the Bandit Chief{x', longDesc: 'Varek the Bandit Chief counts stolen silver beside the roaring campfire.', level: 5, maxHp: 155, damageDice: '2d5+3', expReward: 140, goldReward: 45, aiFlags: ['SENTINEL', 'AGGRESSIVE'], lootDrops: [{ itemKey: 'i_ranger_boots', chance: 55 }, { itemKey: 'i_steel_broadsword', chance: 30 }, { itemKey: 'i_potion_heal', chance: 50 }], spawnRoomKey: 'woods_bandit_camp' },
  { key: 'm_treant', zoneKey: 'woods', keywords: 'mossy elder treant', shortDesc: '{Ga mossy elder treant{x', longDesc: 'An ancient walking oak towers beside the brook, creaking softly.', level: 6, maxHp: 190, damageDice: '2d6+3', expReward: 160, goldReward: 30, aiFlags: ['SENTINEL', 'WEAK_FIRE', 'RES_ICE'], lootDrops: [{ itemKey: 'i_silverleaf', chance: 80 }, { itemKey: 'i_potion_mana', chance: 45 }], spawnRoomKey: 'woods_brook' },

  // Sunken Catacombs
  { key: 'm_ghoul', zoneKey: 'catacombs', keywords: 'hunched crypt ghoul', shortDesc: 'a hunched crypt ghoul', longDesc: 'A pale, clawed ghoul crouches in the shadows, gnawing on an old femur.', level: 7, maxHp: 170, damageDice: '2d6+3', expReward: 150, goldReward: 32, aiFlags: ['WANDER', 'AGGRESSIVE', 'ASSIST', 'WEAK_HOLY'], lootDrops: [{ itemKey: 'i_potion_heal', chance: 30 }], spawnRoomKey: 'crypt_vestibule' },
  { key: 'm_skeleton', zoneKey: 'catacombs', keywords: 'risen skeleton warrior', shortDesc: 'a risen skeleton warrior', longDesc: 'A rattling skeleton warrior clutches a notched broadsword and rusted shield.', level: 8, maxHp: 195, damageDice: '1d10+4', expReward: 175, goldReward: 36, aiFlags: ['WANDER', 'AGGRESSIVE', 'WEAK_HOLY', 'WEAK_PHYSICAL'], lootDrops: [{ itemKey: 'i_steel_broadsword', chance: 25 }, { itemKey: 'i_iron_shield', chance: 25 }], spawnRoomKey: 'crypt_hall' },
  { key: 'm_bone_golem', zoneKey: 'catacombs', keywords: 'colossal bone construct golem', shortDesc: '{Wa colossal bone construct{x', longDesc: 'A towering monstrosity fused from hundreds of skulls guards the ossuary.', level: 10, maxHp: 280, damageDice: '2d7+5', expReward: 240, goldReward: 55, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_HOLY', 'RES_SHADOW'], lootDrops: [{ itemKey: 'i_crypt_key', chance: 50 }, { itemKey: 'i_iron_helm', chance: 35 }], spawnRoomKey: 'crypt_ossuary' },
  { key: 'm_wraith', zoneKey: 'catacombs', keywords: 'howling tomb wraith', shortDesc: '{Ca howling tomb wraith{x', longDesc: 'A translucent spectral wraith drifts silently above the flagstones.', level: 11, maxHp: 240, damageDice: '2d8+4', expReward: 260, goldReward: 60, aiFlags: ['WANDER', 'AGGRESSIVE', 'WEAK_HOLY', 'RES_PHYSICAL'], lootDrops: [{ itemKey: 'i_bracer_haste', chance: 25 }, { itemKey: 'i_potion_mana', chance: 45 }], spawnRoomKey: 'crypt_scriptorium' },
  { key: 'm_lich', zoneKey: 'catacombs', keywords: 'malakor bone lich', shortDesc: '{MMalakor the Bone Lich{x', longDesc: 'Malakor the Bone Lich hovers above the obsidian altar, wreathed in necromantic flame.', level: 13, maxHp: 420, damageDice: '2d9+7', expReward: 480, goldReward: 200, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_HOLY', 'WEAK_FIRE', 'FIRE_BREATH', 'ENRAGE_50', 'LIFE_DRAIN', 'FROST_NOVA', 'SUMMON_ADDS', 'RES_SHADOW'], lootDrops: [{ itemKey: 'i_crypt_key', chance: 100 }, { itemKey: 'i_inferno_blade', chance: 35 }, { itemKey: 'i_ring_sanc', chance: 35 }], spawnRoomKey: 'crypt_altar' },
  { key: 'm_hermit', zoneKey: 'catacombs', keywords: 'brother cedric monk', shortDesc: 'Brother Cedric', longDesc: 'Brother Cedric tends an eternal flame inside the warded underground chapel.', level: 20, maxHp: 450, damageDice: '2d8+4', expReward: 200, goldReward: 50, aiFlags: ['SENTINEL', 'SHOPKEEPER'], shopItemKeys: ['i_potion_heal', 'i_potion_mana', 'i_crypt_key'], spawnRoomKey: 'crypt_sanctum' },

  // Dragonspire Peaks & Obsidian Citadel
  { key: 'm_harpy', zoneKey: 'peaks', keywords: 'crag harpy screecher', shortDesc: 'a razor-taloned crag harpy', longDesc: 'A feathered crag harpy perches atop a jagged boulder, shrieking at intruders.', level: 15, maxHp: 340, damageDice: '2d8+6', expReward: 380, goldReward: 75, aiFlags: ['WANDER', 'AGGRESSIVE', 'WEAK_LIGHTNING'], lootDrops: [{ itemKey: 'i_bracer_haste', chance: 20 }, { itemKey: 'i_potion_heal', chance: 35 }], spawnRoomKey: 'peaks_switchback' },
  { key: 'm_frost_elem', zoneKey: 'peaks', keywords: 'glacial frost elemental', shortDesc: '{Ca towering frost elemental{x', longDesc: 'A hulking pillar of living glacier ice radiates numbing cold.', level: 18, maxHp: 480, damageDice: '2d10+8', expReward: 520, goldReward: 110, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_FIRE', 'RES_ICE'], lootDrops: [{ itemKey: 'i_frost_staff', chance: 40 }, { itemKey: 'i_potion_mana', chance: 60 }], spawnRoomKey: 'peaks_cavern' },
  { key: 'm_drake', zoneKey: 'peaks', keywords: 'obsidian flame drake', shortDesc: '{Ran obsidian flame drake{x', longDesc: 'Smoke curls from the nostrils of a fierce winged drake prowling the courtyard.', level: 20, maxHp: 560, damageDice: '3d8+8', expReward: 620, goldReward: 140, aiFlags: ['WANDER', 'AGGRESSIVE', 'ASSIST', 'WEAK_ICE', 'RES_FIRE'], lootDrops: [{ itemKey: 'i_wyrm_gauntlets', chance: 22 }, { itemKey: 'i_ember_belt', chance: 20 }], spawnRoomKey: 'peaks_courtyard' },
  { key: 'm_dragonkin', zoneKey: 'peaks', keywords: 'cinderblade dragonkin captain', shortDesc: '{Ya Cinderblade Dragonkin Captain{x', longDesc: 'A seven-foot reptilian warrior clad in blackened plate armor stands guard.', level: 22, maxHp: 640, damageDice: '3d9+10', expReward: 750, goldReward: 180, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_ICE', 'RES_FIRE'], lootDrops: [{ itemKey: 'i_wyrm_gauntlets', chance: 40 }, { itemKey: 'i_dragon_plate', chance: 20 }], spawnRoomKey: 'peaks_armory' },
  { key: 'm_magma_golem', zoneKey: 'peaks', keywords: 'molten slag golem', shortDesc: '{Ra molten slag golem{x', longDesc: 'A hulking construct of cooling obsidian and liquid magma lumbers near the lava channel.', level: 23, maxHp: 700, damageDice: '3d8+11', expReward: 800, goldReward: 190, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_ICE', 'RES_FIRE'], lootDrops: [{ itemKey: 'i_ember_belt', chance: 40 }, { itemKey: 'i_iron_ore', chance: 80 }], spawnRoomKey: 'peaks_forge' },
  { key: 'm_wyrm', zoneKey: 'peaks', keywords: 'ignis cinder wyrm dragon', shortDesc: '{RIgnis, the Ancient Cinder Wyrm{x', longDesc: 'Coiled atop a mountain of melted gold, Ignis fixes burning amber eyes upon you!', level: 28, maxHp: 1250, damageDice: '4d10+14', expReward: 2000, goldReward: 1000, aiFlags: ['SENTINEL', 'AGGRESSIVE', 'WEAK_ICE', 'WEAK_LIGHTNING', 'RES_FIRE'], lootDrops: [{ itemKey: 'i_soul_reaver', chance: 35 }, { itemKey: 'i_dragon_plate', chance: 45 }, { itemKey: 'i_ring_sanc', chance: 30 }], spawnRoomKey: 'peaks_throne' },
];