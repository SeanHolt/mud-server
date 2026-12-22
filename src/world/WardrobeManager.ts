import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { accounts } from '../db/schema.js';
import type { LiveItem, LivePlayer } from './Entities.js';

export interface AppearanceStyleDef {
  key: string;
  slot: string;
  label: string;
  transmogShortDesc: string;
  isDefaultGeneric?: boolean;
}

export const LOOK_AND_FEEL_STYLES: Record<string, AppearanceStyleDef> = {
  // === GENERIC DEFAULT LOOKS (ONE PER MAJOR SLOT) ===
  generic_weapon: {
    key: 'generic_weapon',
    slot: 'WIELD',
    label: 'Forged Steel Blade (Default)',
    transmogShortDesc: 'a finely forged steel blade',
    isDefaultGeneric: true,
  },
  generic_shield: {
    key: 'generic_shield',
    slot: 'SHIELD',
    label: 'Iron-Bound Kite Shield (Default)',
    transmogShortDesc: 'an iron-bound kite shield',
    isDefaultGeneric: true,
  },
  generic_head: {
    key: 'generic_head',
    slot: 'HEAD',
    label: 'Adventurer Hood & Helm (Default)',
    transmogShortDesc: 'a sturdy adventurer helm',
    isDefaultGeneric: true,
  },
  generic_body: {
    key: 'generic_body',
    slot: 'BODY',
    label: 'Reinforced Hauberk (Default)',
    transmogShortDesc: 'a reinforced battle hauberk',
    isDefaultGeneric: true,
  },
  generic_arms: {
    key: 'generic_arms',
    slot: 'ARMS',
    label: 'Steel-Riveted Vambraces (Default)',
    transmogShortDesc: 'steel-riveted vambraces',
    isDefaultGeneric: true,
  },
  generic_hands: {
    key: 'generic_hands',
    slot: 'HANDS',
    label: 'Fitted War-Gauntlets (Default)',
    transmogShortDesc: 'fitted war-gauntlets',
    isDefaultGeneric: true,
  },
  generic_legs: {
    key: 'generic_legs',
    slot: 'LEGS',
    label: 'Greaves of the Vanguard (Default)',
    transmogShortDesc: 'greaves of the vanguard',
    isDefaultGeneric: true,
  },
  generic_feet: {
    key: 'generic_feet',
    slot: 'FEET',
    label: 'Traveler Stride-Boots (Default)',
    transmogShortDesc: 'traveler stride-boots',
    isDefaultGeneric: true,
  },
  generic_back: {
    key: 'generic_back',
    slot: 'BACK',
    label: 'Woven Traveler Cloak (Default)',
    transmogShortDesc: 'a woven traveler cloak',
    isDefaultGeneric: true,
  },
  generic_light: {
    key: 'generic_light',
    slot: 'LIGHT',
    label: 'Brass Lantern (Default)',
    transmogShortDesc: 'a glowing brass lantern',
    isDefaultGeneric: true,
  },

  // === BUILDER / UNLOCKABLE THEMED LOOK-AND-FEEL STYLES ===
  wyrmfire_greatsword: {
    key: 'wyrmfire_greatsword',
    slot: 'WIELD',
    label: 'Wyrmfire Flameblade',
    transmogShortDesc: '{Ra blazing Wyrmfire Flameblade{x',
  },
  astral_starblade: {
    key: 'astral_starblade',
    slot: 'WIELD',
    label: 'Celestial Starlight Runeblade',
    transmogShortDesc: '{Ca shimmering Celestial Starlight Runeblade{x',
  },
  void_reaper: {
    key: 'void_reaper',
    slot: 'WIELD',
    label: 'Abyssal Void-Reaper Scythe',
    transmogShortDesc: '{Man Abyssal Void-Reaper Scythe{x',
  },
  dawnbringer_mace: {
    key: 'dawnbringer_mace',
    slot: 'WIELD',
    label: 'Sunforged Dawnbringer',
    transmogShortDesc: '{Ya radiant Sunforged Dawnbringer{x',
  },

  dragoncrest_aegis: {
    key: 'dragoncrest_aegis',
    slot: 'SHIELD',
    label: 'Dragoncrest Bulwark',
    transmogShortDesc: '{Ra crimson Dragoncrest Bulwark{x',
  },
  astral_mirror_shield: {
    key: 'astral_mirror_shield',
    slot: 'SHIELD',
    label: 'Astral Mirror-Ward',
    transmogShortDesc: '{Can Astral Mirror-Ward{x',
  },

  dragonlord_plate: {
    key: 'dragonlord_plate',
    slot: 'BODY',
    label: 'Immortal Dragonlord Plate',
    transmogShortDesc: '{Rthe Immortal Dragonlord Plate{x',
  },
  archmage_starweave: {
    key: 'archmage_starweave',
    slot: 'BODY',
    label: 'Archmage Starweave Vestments',
    transmogShortDesc: '{Mthe Archmage Starweave Vestments{x',
  },
  shadowstalker_shroud: {
    key: 'shadowstalker_shroud',
    slot: 'BODY',
    label: 'Nightblade Shadow-Jerkin',
    transmogShortDesc: '{Dthe Nightblade Shadow-Jerkin{x',
  },
  seraphic_breastplate: {
    key: 'seraphic_breastplate',
    slot: 'BODY',
    label: 'Seraphic Sun-Plate',
    transmogShortDesc: '{Ythe Seraphic Sun-Plate{x',
  },

  crown_of_stars: {
    key: 'crown_of_stars',
    slot: 'HEAD',
    label: 'Diadem of Astral Stars',
    transmogShortDesc: '{Ca Diadem of Astral Stars{x',
  },
  dreadlord_helm: {
    key: 'dreadlord_helm',
    slot: 'HEAD',
    label: 'Horned Dreadlord Helm',
    transmogShortDesc: '{Ra Horned Dreadlord Helm{x',
  },

  wings_of_dawn: {
    key: 'wings_of_dawn',
    slot: 'BACK',
    label: 'Mantle of Seraphic Wings',
    transmogShortDesc: '{Ya Mantle of Seraphic Wings{x',
  },
  cloak_of_void: {
    key: 'cloak_of_void',
    slot: 'BACK',
    label: 'Shroud of Swirling Void',
    transmogShortDesc: '{Ma Shroud of Swirling Void{x',
  },

  titan_gauntlets: {
    key: 'titan_gauntlets',
    slot: 'HANDS',
    label: 'Titanforged Crushers',
    transmogShortDesc: '{YTitanforged Crushers{x',
  },
  astral_sabatons: {
    key: 'astral_sabatons',
    slot: 'FEET',
    label: 'Starwalker Sabatons',
    transmogShortDesc: '{CStarwalker Sabatons{x',
  },
  wyrm_greaves: {
    key: 'wyrm_greaves',
    slot: 'LEGS',
    label: 'Dragonscale Legplates',
    transmogShortDesc: '{RDragonscale Legplates{x',
  },
  sunstone_lantern: {
    key: 'sunstone_lantern',
    slot: 'LIGHT',
    label: 'Caged Starlight Phoenix',
    transmogShortDesc: '{Ya Caged Starlight Phoenix{x',
  },
};

const DEFAULT_SLOT_STYLE: Record<string, string> = {
  WIELD: 'generic_weapon',
  SHIELD: 'generic_shield',
  HEAD: 'generic_head',
  BODY: 'generic_body',
  ARMS: 'generic_arms',
  HANDS: 'generic_hands',
  LEGS: 'generic_legs',
  FEET: 'generic_feet',
  BACK: 'generic_back',
  LIGHT: 'generic_light',
};

const accountWardrobeCache = new Map<number, Set<string>>();

export class WardrobeManager {
  public static getItemAppearanceStyle(item: LiveItem): AppearanceStyleDef | null {
    const slot = item.wearSlot?.toUpperCase() ?? '';
    const customKey =
      typeof item.properties.appearanceKey === 'string' ? item.properties.appearanceKey.toLowerCase() : '';
    if (customKey && LOOK_AND_FEEL_STYLES[customKey]) {
      return LOOK_AND_FEEL_STYLES[customKey];
    }
    const defaultKey = DEFAULT_SLOT_STYLE[slot];
    return defaultKey ? (LOOK_AND_FEEL_STYLES[defaultKey] ?? null) : null;
  }

  public static async getUnlockedStyleKeys(accountId: number): Promise<Set<string>> {
    const cached = accountWardrobeCache.get(accountId);
    if (cached) return cached;

    const [acct] = await db
      .select({ unlockedAppearances: accounts.unlockedAppearances })
      .from(accounts)
      .where(eq(accounts.id, accountId))
      .limit(1);

    const set = new Set<string>(Array.isArray(acct?.unlockedAppearances) ? acct.unlockedAppearances : []);
    // All generic default styles are always available
    for (const st of Object.values(LOOK_AND_FEEL_STYLES)) {
      if (st.isDefaultGeneric) set.add(st.key);
    }
    accountWardrobeCache.set(accountId, set);
    return set;
  }

  public static async unlockItemAppearance(player: LivePlayer, item: LiveItem): Promise<void> {
    if (item.itemType !== 'WEAPON' && item.itemType !== 'ARMOR') return;
    const style = this.getItemAppearanceStyle(item);
    if (!style || style.isDefaultGeneric) return;

    const unlocked = await this.getUnlockedStyleKeys(player.accountId);
    if (unlocked.has(style.key)) return;

    unlocked.add(style.key);
    await db
      .update(accounts)
      .set({ unlockedAppearances: Array.from(unlocked) })
      .where(eq(accounts.id, player.accountId));

    player.session.sendLine(
      `{M[Wardrobe] Unlocked account-wide appearance: ${style.label} (${style.key})!{x`,
    );
  }

  public static applyTransmog(item: LiveItem, style: AppearanceStyleDef): void {
    const p = item.properties;
    if (typeof p.baseShortDesc !== 'string') {
      p.baseShortDesc = item.shortDesc;
    }
    const enchantSuffixMatch = item.shortDesc.match(/(\s*\{M\[\+\d+\]\{x)$/);
    const enchantSuffix = enchantSuffixMatch ? enchantSuffixMatch[1] : '';

    p.transmogKey = style.key;
    p.transmogLabel = style.label;
    item.shortDesc = `${style.transmogShortDesc}${enchantSuffix}`;
  }

  public static clearTransmog(item: LiveItem): boolean {
    const p = item.properties;
    if (typeof p.baseShortDesc !== 'string') return false;

    const enchantSuffixMatch = item.shortDesc.match(/(\s*\{M\[\+\d+\]\{x)$/);
    const enchantSuffix = enchantSuffixMatch ? enchantSuffixMatch[1] : '';
    const cleanBase = p.baseShortDesc.replace(/\s*\{M\[\+\d+\]\{x$/, '');

    item.shortDesc = `${cleanBase}${enchantSuffix}`;
    delete p.baseShortDesc;
    delete p.transmogKey;
    delete p.transmogLabel;
    return true;
  }
}
