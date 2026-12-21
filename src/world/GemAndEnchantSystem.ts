import type { LiveItem, LivePlayer } from './Entities.js';

type GemQuality = 'CHIPPED' | 'FLAWED' | 'STANDARD' | 'FLAWLESS' | 'MYTHIC';

export interface SocketedGemEntry {
  name: string;
  quality: GemQuality;
  requiredItemLevel: number;
  bonuses: Partial<
    Record<'ac' | 'hitroll' | 'damroll' | 'str' | 'dex' | 'con' | 'int' | 'wis' | 'maxHp' | 'maxMana', number>
  >;
  wearAffect?: string;
}

export interface GemCatalogDef {
  key: string;
  name: string;
  quality: GemQuality;
  requiredItemLevel: number;
  minMobLevel: number;
  bonuses: SocketedGemEntry['bonuses'];
  wearAffect?: string;
  summary: string;
}

const GEM_QUALITY_MIN_ITEM_LEVEL: Record<GemQuality, number> = {
  CHIPPED: 1,
  FLAWED: 15,
  STANDARD: 30,
  FLAWLESS: 55,
  MYTHIC: 80,
};

export const GEM_CATALOG: readonly GemCatalogDef[] = [
  // Chipped (Item Lvl 1+)
  {
    key: 'chipped_ruby',
    name: '{rChipped Ruby{x',
    quality: 'CHIPPED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.CHIPPED,
    minMobLevel: 1,
    bonuses: { str: 1 },
    summary: '+1 STR',
  },
  {
    key: 'chipped_sapphire',
    name: '{bChipped Sapphire{x',
    quality: 'CHIPPED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.CHIPPED,
    minMobLevel: 1,
    bonuses: { int: 1 },
    summary: '+1 INT',
  },
  {
    key: 'chipped_emerald',
    name: '{gChipped Emerald{x',
    quality: 'CHIPPED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.CHIPPED,
    minMobLevel: 1,
    bonuses: { dex: 1 },
    summary: '+1 DEX',
  },
  {
    key: 'chipped_topaz',
    name: '{yChipped Topaz{x',
    quality: 'CHIPPED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.CHIPPED,
    minMobLevel: 1,
    bonuses: { maxHp: 12 },
    summary: '+12 MaxHP',
  },

  // Flawed (Item Lvl 15+)
  {
    key: 'flawed_ruby',
    name: '{RFlawed Ruby{x',
    quality: 'FLAWED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWED,
    minMobLevel: 12,
    bonuses: { str: 2, damroll: 1 },
    summary: '+2 STR, +1 Damroll',
  },
  {
    key: 'flawed_sapphire',
    name: '{BFlawed Sapphire{x',
    quality: 'FLAWED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWED,
    minMobLevel: 12,
    bonuses: { int: 2, maxMana: 20 },
    summary: '+2 INT, +20 MaxMana',
  },
  {
    key: 'flawed_emerald',
    name: '{GFlawed Emerald{x',
    quality: 'FLAWED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWED,
    minMobLevel: 12,
    bonuses: { dex: 2, hitroll: 1 },
    summary: '+2 DEX, +1 Hitroll',
  },
  {
    key: 'flawed_diamond',
    name: '{WFlawed Diamond{x',
    quality: 'FLAWED',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWED,
    minMobLevel: 12,
    bonuses: { ac: 2, con: 1 },
    summary: '+2 AC, +1 CON',
  },

  // Standard (Item Lvl 30+)
  {
    key: 'standard_ruby',
    name: '{RRadiant Ruby{x',
    quality: 'STANDARD',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.STANDARD,
    minMobLevel: 26,
    bonuses: { str: 3, damroll: 2 },
    summary: '+3 STR, +2 Damroll',
  },
  {
    key: 'standard_sapphire',
    name: '{BRadiant Sapphire{x',
    quality: 'STANDARD',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.STANDARD,
    minMobLevel: 26,
    bonuses: { int: 3, wis: 2, maxMana: 40 },
    summary: '+3 INT, +2 WIS, +40 MaxMana',
  },
  {
    key: 'standard_emerald',
    name: '{GRadiant Emerald{x',
    quality: 'STANDARD',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.STANDARD,
    minMobLevel: 26,
    bonuses: { dex: 3, hitroll: 2 },
    summary: '+3 DEX, +2 Hitroll',
  },
  {
    key: 'standard_diamond',
    name: '{WRadiant Diamond{x',
    quality: 'STANDARD',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.STANDARD,
    minMobLevel: 26,
    bonuses: { ac: 4, maxHp: 45 },
    summary: '+4 AC, +45 MaxHP',
  },

  // Flawless (Item Lvl 55+)
  {
    key: 'flawless_ruby',
    name: '{RFlawless Star Ruby{x',
    quality: 'FLAWLESS',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWLESS,
    minMobLevel: 48,
    bonuses: { str: 5, damroll: 4 },
    summary: '+5 STR, +4 Damroll',
  },
  {
    key: 'flawless_sapphire',
    name: '{BFlawless Star Sapphire{x',
    quality: 'FLAWLESS',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWLESS,
    minMobLevel: 48,
    bonuses: { int: 5, wis: 4, maxMana: 80 },
    summary: '+5 INT, +4 WIS, +80 MaxMana',
  },
  {
    key: 'flawless_emerald',
    name: '{GFlawless Star Emerald{x',
    quality: 'FLAWLESS',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWLESS,
    minMobLevel: 48,
    bonuses: { dex: 5, hitroll: 4 },
    summary: '+5 DEX, +4 Hitroll',
  },
  {
    key: 'flawless_diamond',
    name: '{WFlawless Star Diamond{x',
    quality: 'FLAWLESS',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.FLAWLESS,
    minMobLevel: 48,
    bonuses: { ac: 7, con: 4, maxHp: 90 },
    summary: '+7 AC, +4 CON, +90 MaxHP',
  },

  // Mythic (Item Lvl 80+)
  {
    key: 'mythic_sunstone',
    name: '{YMythic Astral Sunstone{x',
    quality: 'MYTHIC',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.MYTHIC,
    minMobLevel: 72,
    bonuses: { str: 8, dex: 6, damroll: 6, hitroll: 6 },
    wearAffect: 'HASTE',
    summary: '+8 STR, +6 DEX, +6 Hit/Dam, Haste',
  },
  {
    key: 'mythic_voidheart',
    name: '{MMythic Voidheart Rune{x',
    quality: 'MYTHIC',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.MYTHIC,
    minMobLevel: 72,
    bonuses: { int: 8, wis: 6, maxMana: 150, ac: 8 },
    wearAffect: 'SANCTUARY',
    summary: '+8 INT, +6 WIS, +150 MaxMana, +8 AC, Sanctuary',
  },
  {
    key: 'mythic_aegis',
    name: '{CMythic Aegis Soulstone{x',
    quality: 'MYTHIC',
    requiredItemLevel: GEM_QUALITY_MIN_ITEM_LEVEL.MYTHIC,
    minMobLevel: 72,
    bonuses: { con: 8, ac: 12, maxHp: 180 },
    wearAffect: 'SANCTUARY',
    summary: '+8 CON, +12 AC, +180 MaxHP, Sanctuary',
  },
] as const;

export function getItemMinLevel(item: LiveItem): number {
  return typeof item.properties.minLevel === 'number' && item.properties.minLevel >= 1
    ? Math.floor(item.properties.minLevel)
    : 1;
}

export function getMaxEnchantsForItem(item: LiveItem): number {
  return Math.max(1, Math.floor(getItemMinLevel(item) / 10));
}

export function getSafeEnchantsForItem(item: LiveItem): number {
  const maxEnch = getMaxEnchantsForItem(item);
  return Math.ceil(maxEnch * 0.25);
}

export function getMaxSocketsForItem(item: LiveItem): number {
  const lvl = getItemMinLevel(item);
  if (lvl >= 70) return 3;
  if (lvl >= 35) return 2;
  return 1;
}

export function getItemSockets(item: LiveItem): {
  socketCount: number;
  socketedGems: SocketedGemEntry[];
} {
  const socketCount =
    typeof item.properties.socketCount === 'number'
      ? Math.max(0, Math.floor(item.properties.socketCount))
      : 0;
  const socketedGems = Array.isArray(item.properties.socketedGems)
    ? (item.properties.socketedGems as SocketedGemEntry[])
    : [];
  return { socketCount, socketedGems };
}

const ENCHANTABLE_STAT_STEPS: Array<{
  key: string;
  label: string;
  step: number;
}> = [
  { key: 'ac', label: 'AC', step: 1 },
  { key: 'hitroll', label: 'Hitroll', step: 1 },
  { key: 'damroll', label: 'Damroll', step: 1 },
  { key: 'str', label: 'STR', step: 1 },
  { key: 'dex', label: 'DEX', step: 1 },
  { key: 'con', label: 'CON', step: 1 },
  { key: 'int', label: 'INT', step: 1 },
  { key: 'wis', label: 'WIS', step: 1 },
  { key: 'maxHp', label: 'MaxHP', step: 15 },
  { key: 'maxMana', label: 'MaxMana', step: 15 },
];

export interface EnchantAttemptResult {
  success: boolean;
  destroyed: boolean;
  roll: number;
  successChance: number;
  newEnchantLevel: number;
  upgradedStats: string[];
}

export function attemptItemEnchant(
  item: LiveItem,
  profLevel: number,
  forcedRoll?: number,
): EnchantAttemptResult {
  const p = item.properties;
  const curEnchant = typeof p.enchantLevel === 'number' ? p.enchantLevel : 0;
  const maxEnchants = getMaxEnchantsForItem(item);
  const safeEnchants = getSafeEnchantsForItem(item);
  const nextEnchant = curEnchant + 1;

  if (nextEnchant > maxEnchants) {
    return {
      success: false,
      destroyed: false,
      roll: 0,
      successChance: 0,
      newEnchantLevel: curEnchant,
      upgradedStats: [],
    };
  }

  // Safe tiers (first 25% of maxEnchants) succeed reliably; higher tiers scale with Enchanting skill
  const isSafeTier = nextEnchant <= safeEnchants;
  const overSafeSteps = Math.max(0, nextEnchant - safeEnchants);
  const rawChance = isSafeTier
    ? 95
    : Math.max(15, Math.min(92, 65 + Math.floor(profLevel * 0.35) - overSafeSteps * 10));
  const roll = forcedRoll ?? Math.floor(Math.random() * 100) + 1;

  if (roll > rawChance) {
    if (isSafeTier) {
      return {
        success: false,
        destroyed: false,
        roll,
        successChance: rawChance,
        newEnchantLevel: curEnchant,
        upgradedStats: [],
      };
    }
    return {
      success: false,
      destroyed: true,
      roll,
      successChance: rawChance,
      newEnchantLevel: curEnchant,
      upgradedStats: [],
    };
  }

  // Determine how many existing stats get boosted based on roll margin (higher roll margin -> more stats!)
  const margin = rawChance - roll;
  const statsToBoostCount = margin >= 40 ? 3 : margin >= 20 ? 2 : 1;

  // Gather ONLY stats that already exist (> 0) on the item
  const existingStats = ENCHANTABLE_STAT_STEPS.filter(
    (s) => typeof p[s.key] === 'number' && (p[s.key] as number) > 0,
  );

  // Shuffle existingStats so distinct stats are chosen up to available count
  const pool = [...existingStats];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  const chosen = pool.slice(0, Math.min(statsToBoostCount, pool.length));
  const upgradedStats: string[] = [];

  for (const st of chosen) {
    p[st.key] = (p[st.key] as number) + st.step;
    upgradedStats.push(`${st.label} +${st.step}`);
  }

  // Fallback for plain weapons with damageDice if no numeric stat fields exist
  if (upgradedStats.length === 0 && typeof p.damageDice === 'string') {
    const dm = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(p.damageDice.trim());
    if (dm) {
      const c = Number(dm[1]);
      const s = Number(dm[2]);
      const b = Number(dm[3] ?? 0) + 1;
      p.damageDice = `${c}d${s}${b >= 0 ? `+${b}` : b}`;
      upgradedStats.push('Weapon Damage +1');
    } else {
      p.damroll = 1;
      upgradedStats.push('Damroll +1');
    }
  } else if (upgradedStats.length === 0) {
    p.ac = 1;
    upgradedStats.push('AC +1');
  }

  p.enchantLevel = nextEnchant;
  const cleanBase = item.shortDesc.replace(/\s*\{M\[\+\d+\]\{x$/, '');
  item.shortDesc = `${cleanBase} {M[+${nextEnchant}]{x`;

  return {
    success: true,
    destroyed: false,
    roll,
    successChance: rawChance,
    newEnchantLevel: nextEnchant,
    upgradedStats,
  };
}

export function createGemItemFromDef(gem: GemCatalogDef, baseTemplateId: number): LiveItem {
  return {
    templateId: baseTemplateId,
    keywords: `${gem.key.replace(/_/g, ' ')} gem rune ${gem.quality.toLowerCase()}`,
    shortDesc: gem.name,
    longDesc: `A gleaming socketable gem (${gem.quality}: ${gem.summary}). Requires Item Level ${gem.requiredItemLevel}+.`,
    itemType: 'MISC',
    wearSlot: null,
    properties: {
      isSocketGem: true,
      gemKey: gem.key,
      gemQuality: gem.quality,
      requiredItemLevel: gem.requiredItemLevel,
      gemBonuses: { ...gem.bonuses },
      ...(gem.wearAffect ? { gemWearAffect: gem.wearAffect } : {}),
      value: gem.requiredItemLevel * 25 + 50,
    },
  };
}
export function grantGemDropToPlayer(player: LivePlayer, mobLevel: number, baseTemplateId: number): LiveItem {
  const eligible = GEM_CATALOG.filter((g) => g.minMobLevel <= mobLevel);
  const pool = eligible.length > 0 ? eligible : GEM_CATALOG.slice(0, 4);
  const chosen = pool[Math.floor(Math.random() * pool.length)];
  const gemItem = createGemItemFromDef(chosen, baseTemplateId);
  player.inventory.push(gemItem);
  return gemItem;
}
