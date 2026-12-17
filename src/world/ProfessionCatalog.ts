import type { LivePlayer, PlayerProfession } from './Entities.js';

export type ProfessionKey = PlayerProfession['profession'];

export interface MaterialDef {
  key: string;
  name: string;
  rarity: 'COMMON' | 'RARE' | 'EPIC';
  description: string;
}

export const MATERIALS: Record<string, MaterialDef> = {
  iron_ingot: {
    key: 'iron_ingot',
    name: 'Forged Iron Ingot',
    rarity: 'COMMON',
    description: 'Smelted metal bar salvaged from mundane weapons and armor.',
  },
  arcane_dust: {
    key: 'arcane_dust',
    name: 'Arcane Dust',
    rarity: 'COMMON',
    description: 'Shimmering residue extracted by disenchanting magical gear.',
  },
  wild_herb: {
    key: 'wild_herb',
    name: 'Moonpetal Herb',
    rarity: 'COMMON',
    description: 'Potent restorative flora gathered from slain beasts and woodland creatures.',
  },
  rough_gem: {
    key: 'rough_gem',
    name: 'Uncut Quartz Crystal',
    rarity: 'COMMON',
    description: 'Raw crystalline shard used for runic socket carving.',
  },

  wyrm_scale: {
    key: 'wyrm_scale',
    name: 'Hardened Wyrm Scale',
    rarity: 'RARE',
    description: 'Heat-forged scale dropped by drakes, bosses, and elite monsters.',
  },
  astral_shard: {
    key: 'astral_shard',
    name: 'Astral Essence Shard',
    rarity: 'RARE',
    description: 'Condensed planar energy salvaged from high-level equipment or bosses.',
  },
  shadow_ichor: {
    key: 'shadow_ichor',
    name: 'Abyssal Shadow Ichor',
    rarity: 'RARE',
    description: 'Dark alchemical catalyst harvested from undead and rift guardians.',
  },
  starlight_ruby: {
    key: 'starlight_ruby',
    name: 'Starlight Ruby',
    rarity: 'RARE',
    description: 'Flawless crimson gemstone prized by master artificers.',
  },

  void_core: {
    key: 'void_core',
    name: 'Heart of the Abyss',
    rarity: 'EPIC',
    description: 'Pulsing core dropped exclusively by Raid, Dungeon, and Rift bosses.',
  },
};

export type RecipeSource = 'AUTO' | 'VENDOR' | 'BOSS_DROP';

export interface GuildRecipeDef {
  key: string;
  name: string;
  profession: ProfessionKey;
  requiredProfLevel: number;
  source: RecipeSource;
  vendorGoldCost: number; // > 0 for VENDOR recipes, 0 for AUTO or BOSS_DROP
  expGain: number;
  materials: Record<string, number>; // materialKey -> count
  upgradeType: 'TEMPER' | 'ENCHANT' | 'SOCKET_GEM' | 'ELIXIR';
  description: string;
  bonus: {
    ac?: number;
    hitroll?: number;
    damroll?: number;
    str?: number;
    dex?: number;
    con?: number;
    int?: number;
    wis?: number;
    maxHp?: number;
    maxMana?: number;
    procSpell?: string;
    procChance?: number;
    wearAffect?: string;
    elixirHealHp?: number;
    elixirHealMana?: number;
  };
}

export const GUILD_INFO: Record<ProfessionKey, { title: string; stationFlag: string; summary: string }> = {
  BLACKSMITHING: {
    title: 'Ironbound Smiths Guild',
    stationFlag: 'FORGE',
    summary: 'Tempers weapons and armor (+Damage Dice, +AC, +STR/CON) using ingots and wyrm scales.',
  },
  ENCHANTING: {
    title: 'Arcane Enchanters Conclave',
    stationFlag: 'ALCHEMY',
    summary: 'Disenchants gear into Arcane Dust and infuses permanent Hitroll, Damroll, and Weapon Procs.',
  },
  ALCHEMY: {
    title: 'Royal Alchemists Society',
    stationFlag: 'ALCHEMY',
    summary: 'Distills potent restorative draughts and permanently infuses max vitals onto jewelry/cloaks.',
  },
  ARTIFICING: {
    title: 'Runic Artificers Syndicate',
    stationFlag: 'FORGE',
    summary:
      'Cuts Starlight Gems and binds permanent Wear Affects (Haste, Sanctuary, Infravision) onto gear.',
  },
};

export const GUILD_RECIPES: Record<string, GuildRecipeDef> = {
  // === BLACKSMITHING ===
  bs_hone_edge: {
    key: 'bs_hone_edge',
    name: 'Reinforced Iron Tempering',
    profession: 'BLACKSMITHING',
    requiredProfLevel: 1,
    source: 'AUTO',
    vendorGoldCost: 0,
    expGain: 35,
    materials: { iron_ingot: 3 },
    upgradeType: 'TEMPER',
    description: 'Temper a weapon or armor piece (+2 AC, +1 Damroll, +1 STR).',
    bonus: { ac: 2, damroll: 1, str: 1 },
  },
  bs_wyrm_plating: {
    key: 'bs_wyrm_plating',
    name: 'Wyrmscale Masterwork',
    profession: 'BLACKSMITHING',
    requiredProfLevel: 25,
    source: 'VENDOR',
    vendorGoldCost: 3500,
    expGain: 65,
    materials: { iron_ingot: 5, wyrm_scale: 2 },
    upgradeType: 'TEMPER',
    description: 'Reinforce gear with dragon scales (+5 AC, +2 CON, +35 MaxHP).',
    bonus: { ac: 5, con: 2, maxHp: 35 },
  },
  bs_void_forging: {
    key: 'bs_void_forging',
    name: 'Schematic: Abyssal Soul-Tempering',
    profession: 'BLACKSMITHING',
    requiredProfLevel: 50,
    source: 'BOSS_DROP',
    vendorGoldCost: 0,
    expGain: 120,
    materials: { iron_ingot: 12, wyrm_scale: 6, void_core: 2 },
    upgradeType: 'TEMPER',
    description: 'Legendary raid forging (+8 AC, +4 Damroll, +3 STR, +60 MaxHP).',
    bonus: { ac: 8, damroll: 4, str: 3, maxHp: 60 },
  },

  // === ENCHANTING ===
  ench_keen_strike: {
    key: 'ench_keen_strike',
    name: 'Enchantment: Keen Precision',
    profession: 'ENCHANTING',
    requiredProfLevel: 1,
    source: 'AUTO',
    vendorGoldCost: 0,
    expGain: 35,
    materials: { arcane_dust: 3 },
    upgradeType: 'ENCHANT',
    description: 'Infuse an item with arcane accuracy (+2 Hitroll, +1 DEX).',
    bonus: { hitroll: 2, dex: 1 },
  },
  ench_astral_power: {
    key: 'ench_astral_power',
    name: 'Enchantment: Astral Conduit',
    profession: 'ENCHANTING',
    requiredProfLevel: 25,
    source: 'VENDOR',
    vendorGoldCost: 3500,
    expGain: 65,
    materials: { arcane_dust: 6, astral_shard: 2 },
    upgradeType: 'ENCHANT',
    description: 'Channel planar magic into gear (+2 INT, +2 WIS, +45 MaxMana).',
    bonus: { int: 2, wis: 2, maxMana: 45 },
  },
  ench_lightning_brand: {
    key: 'ench_lightning_brand',
    name: 'Formula: Stormlord Weapon Brand',
    profession: 'ENCHANTING',
    requiredProfLevel: 50,
    source: 'BOSS_DROP',
    vendorGoldCost: 0,
    expGain: 120,
    materials: { arcane_dust: 15, astral_shard: 6, void_core: 2 },
    upgradeType: 'ENCHANT',
    description: 'Imbue a weapon with a 20% Lightning Bolt proc + 4 Hitroll/Damroll.',
    bonus: { hitroll: 4, damroll: 4, procSpell: 'lightning bolt', procChance: 20 },
  },

  // === ALCHEMY ===
  alch_vital_draught: {
    key: 'alch_vital_draught',
    name: 'Distill Grand Rejuvenation Draught',
    profession: 'ALCHEMY',
    requiredProfLevel: 1,
    source: 'AUTO',
    vendorGoldCost: 0,
    expGain: 35,
    materials: { wild_herb: 3 },
    upgradeType: 'ELIXIR',
    description: 'Brew a concentrated potion restoring 250 HP & 250 Mana.',
    bonus: { elixirHealHp: 250, elixirHealMana: 250 },
  },
  alch_ichor_infusion: {
    key: 'alch_ichor_infusion',
    name: 'Alchemical Vigor Varnish',
    profession: 'ALCHEMY',
    requiredProfLevel: 25,
    source: 'VENDOR',
    vendorGoldCost: 3500,
    expGain: 65,
    materials: { wild_herb: 6, shadow_ichor: 2 },
    upgradeType: 'ENCHANT',
    description: 'Coat armor or jewelry in alchemical resin (+50 MaxHP, +30 MaxMana, +1 CON).',
    bonus: { maxHp: 50, maxMana: 30, con: 1 },
  },
  alch_ambrosia_flask: {
    key: 'alch_ambrosia_flask',
    name: 'Codex: Mythic Titan Ambrosia',
    profession: 'ALCHEMY',
    requiredProfLevel: 50,
    source: 'BOSS_DROP',
    vendorGoldCost: 0,
    expGain: 120,
    materials: { wild_herb: 15, shadow_ichor: 6, void_core: 2 },
    upgradeType: 'ELIXIR',
    description: 'Distill a legendary elixir restoring 1,000 HP & 1,000 Mana.',
    bonus: { elixirHealHp: 1000, elixirHealMana: 1000 },
  },

  // === ARTIFICING ===
  art_quartz_socket: {
    key: 'art_quartz_socket',
    name: 'Carve Quartz Focus Socket',
    profession: 'ARTIFICING',
    requiredProfLevel: 1,
    source: 'AUTO',
    vendorGoldCost: 0,
    expGain: 35,
    materials: { rough_gem: 3 },
    upgradeType: 'SOCKET_GEM',
    description: 'Socket a cut quartz into gear (+1 All Stats, +1 AC).',
    bonus: { str: 1, dex: 1, con: 1, int: 1, wis: 1, ac: 1 },
  },
  art_ruby_haste: {
    key: 'art_ruby_haste',
    name: 'Starlight Ruby of Celerity',
    profession: 'ARTIFICING',
    requiredProfLevel: 25,
    source: 'VENDOR',
    vendorGoldCost: 4500,
    expGain: 75,
    materials: { rough_gem: 5, starlight_ruby: 2 },
    upgradeType: 'SOCKET_GEM',
    description: 'Socket a Starlight Ruby granting permanent Haste and +2 DEX.',
    bonus: { dex: 2, wearAffect: 'HASTE' },
  },
  art_aegis_prism: {
    key: 'art_aegis_prism',
    name: 'Blueprint: Prism of Eternal Sanctuary',
    profession: 'ARTIFICING',
    requiredProfLevel: 50,
    source: 'BOSS_DROP',
    vendorGoldCost: 0,
    expGain: 120,
    materials: { rough_gem: 14, starlight_ruby: 5, void_core: 2 },
    upgradeType: 'SOCKET_GEM',
    description: 'Bind an Abyssal Prism granting permanent Sanctuary and +4 AC.',
    bonus: { ac: 4, wearAffect: 'SANCTUARY' },
  },
};

export function getProfessionExpForNextLevel(level: number): number {
  return level * 50 + 50;
}

export function isRecipeKnownByPlayer(player: LivePlayer, recipe: GuildRecipeDef): boolean {
  if (!player.profession || player.profession.profession !== recipe.profession) return false;
  if (player.profession.level < recipe.requiredProfLevel) return false;
  if (recipe.source === 'AUTO') return true;
  return player.knownRecipes.has(recipe.key);
}

export function awardProfessionExp(player: LivePlayer, expAmount: number): void {
  if (!player.profession || player.profession.level >= 100) return;
  player.profession.exp += expAmount;

  while (
    player.profession.level < 100 &&
    player.profession.exp >= getProfessionExpForNextLevel(player.profession.level)
  ) {
    player.profession.exp -= getProfessionExpForNextLevel(player.profession.level);
    player.profession.level += 1;
    player.session.sendLine(
      `\r\n{G*** PROFESSION LEVEL UP! Your ${GUILD_INFO[player.profession.profession].title} rank is now Level ${player.profession.level}! ***{x`,
    );
  }
}
