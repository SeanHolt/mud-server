import { LiveItem, LivePlayer } from './Entities.js';

export const MAX_RELIC_LEVEL = 10;
export const SOULFORGE_GOLD_COST = 1000;

export interface RelicPerkDef {
  key: string;
  name: string;
  minRelicLevel: number;
  description: string;
}

export const RELIC_PERKS: Record<string, RelicPerkDef> = {
  cleaving_arc: {
    key: 'cleaving_arc',
    name: 'Cleaving Arc',
    minRelicLevel: 2,
    description: 'Melee strikes splash 35% of weapon damage to all other enemies in the room.',
  },
  mana_siphon: {
    key: 'mana_siphon',
    name: 'Soul Conduit',
    minRelicLevel: 3,
    description: 'Restores 8 Mana on every melee hit while wielding your Relic.',
  },
  vampiric_edge: {
    key: 'vampiric_edge',
    name: 'Crimson Drinker',
    minRelicLevel: 5,
    description: 'Drains 12% of melee weapon damage dealt back as HP.',
  },
  boss_bane: {
    key: 'boss_bane',
    name: 'Titanslayer Brand',
    minRelicLevel: 7,
    description: 'Deals +25% bonus weapon damage against Bosses and Level 13+ elites.',
  },
  storm_strike: {
    key: 'storm_strike',
    name: 'Awakened Tempest',
    minRelicLevel: 10,
    description: 'Grants a 25% chance on hit to unleash a free Lightning Bolt proc.',
  },
};

export class RelicManager {
  public static getExpForNextRelicLevel(level: number): number {
    return level * level * 250 + level * 150;
  }

  public static findEquippedRelicItem(player: LivePlayer): LiveItem | undefined {
    const wielded = player.equipment['WIELD'];
    if (wielded && wielded.properties.isRelic) return wielded;
    return undefined;
  }

  public static findAnyRelicItem(player: LivePlayer): LiveItem | undefined {
    const equipped = this.findEquippedRelicItem(player);
    if (equipped) return equipped;
    return player.inventory.find((i) => Boolean(i.properties.isRelic));
  }

  public static hasRelicPerk(player: LivePlayer, perkKey: string): boolean {
    if (!player.relic) return false;
    if (!this.findEquippedRelicItem(player)) return false;
    return player.relic.unlockedPerks.includes(perkKey);
  }

  public static syncWeaponStatsToRelic(item: LiveItem, level: number, weaponName: string): void {
    const p = item.properties;
    const baseDice =
      typeof p.relicBaseDice === 'string'
        ? p.relicBaseDice
        : typeof p.damageDice === 'string'
          ? p.damageDice
          : '2d6+4';
    p.relicBaseDice = baseDice;

    const match = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(baseDice.trim());
    if (match) {
      const baseCount = Number(match[1]);
      const sides = Number(match[2]);
      const baseBonus = Number(match[3] ?? 0);
      const extraDice = Math.floor((level - 1) / 3);
      const extraBonus = (level - 1) * 2;
      const totalBonus = baseBonus + extraBonus;
      p.damageDice = `${baseCount + extraDice}d${sides}${totalBonus >= 0 ? `+${totalBonus}` : totalBonus}`;
    }

    const baseHit =
      typeof p.relicBaseHitroll === 'number'
        ? p.relicBaseHitroll
        : typeof p.hitroll === 'number'
          ? p.hitroll
          : 0;
    const baseDam =
      typeof p.relicBaseDamroll === 'number'
        ? p.relicBaseDamroll
        : typeof p.damroll === 'number'
          ? p.damroll
          : 0;
    p.relicBaseHitroll = baseHit;
    p.relicBaseDamroll = baseDam;

    p.hitroll = baseHit + (level - 1);
    p.damroll = baseDam + (level - 1);
    p.minLevel = 1; // Relics remain usable immediately across Remorts!
    p.bound = true;
    p.isRelic = true;

    item.shortDesc = `${weaponName} {M[Relic Tier ${level}]{x`;
  }

  public static awardRelicExp(player: LivePlayer, expGained: number): void {
    if (!player.relic || player.relic.level >= MAX_RELIC_LEVEL) return;
    const wieldedRelic = this.findEquippedRelicItem(player);
    if (!wieldedRelic) return;

    player.relic.exp += Math.max(5, Math.floor(expGained * 0.5));

    while (
      player.relic.level < MAX_RELIC_LEVEL &&
      player.relic.exp >= this.getExpForNextRelicLevel(player.relic.level)
    ) {
      player.relic.exp -= this.getExpForNextRelicLevel(player.relic.level);
      player.relic.level += 1;
      player.relic.perkPoints += 1;

      this.syncWeaponStatsToRelic(wieldedRelic, player.relic.level, player.relic.weaponName);

      if (player.relic.unlockedPerks.includes('storm_strike')) {
        wieldedRelic.properties.procSpell = 'lightning bolt';
        wieldedRelic.properties.procChance = 25;
      }

      player.session.sendLine(
        `\r\n{M*** RELIC AWAKENING! ${player.relic.weaponName} has ascended to Tier ${player.relic.level}/${MAX_RELIC_LEVEL}! (+1 Relic Perk Point — type \`relic\`) ***{x`,
      );
    }
  }
}
