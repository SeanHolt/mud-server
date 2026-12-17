import { MAX_PLAYER_LEVEL } from './Constants.js';
import type { LiveMercenary, LiveMob, LivePlayer, MercenaryRole } from './Entities.js';
import type { Room } from './Room.js';

export const MERC_HIRE_CONFIG = {
  baseCostPerLevel: 2500,
  priceMultiplier: 1.0,
  reviveCostPerLevel: 300,
};

export const MERC_ROLE_TEMPLATES: Record<
  MercenaryRole,
  {
    defaultName: string;
    label: string;
    baseHp: number;
    hpPerLevel: number;
    baseMana: number;
    manaPerLevel: number;
    baseStats: { str: number; dex: number; con: number; int: number; wis: number };
    statGrowthPer5Levels: { str: number; dex: number; con: number; int: number; wis: number };
  }
> = {
  TANK: {
    defaultName: 'Vanguard Thorne',
    label: 'Ironclad Vanguard (Tank)',
    baseHp: 150,
    hpPerLevel: 32,
    baseMana: 40,
    manaPerLevel: 6,
    baseStats: { str: 16, dex: 12, con: 17, int: 9, wis: 11 },
    statGrowthPer5Levels: { str: 2, dex: 1, con: 2, int: 0, wis: 1 },
  },
  HEALER: {
    defaultName: 'Sister Lyra',
    label: 'Dawnlight Cleric (Healer)',
    baseHp: 105,
    hpPerLevel: 20,
    baseMana: 110,
    manaPerLevel: 24,
    baseStats: { str: 10, dex: 11, con: 13, int: 13, wis: 17 },
    statGrowthPer5Levels: { str: 0, dex: 1, con: 1, int: 1, wis: 2 },
  },
  DPS: {
    defaultName: 'Kaelen Shadowblade',
    label: 'Crimson Striker (DPS)',
    baseHp: 115,
    hpPerLevel: 23,
    baseMana: 65,
    manaPerLevel: 12,
    baseStats: { str: 15, dex: 17, con: 13, int: 11, wis: 10 },
    statGrowthPer5Levels: { str: 2, dex: 2, con: 1, int: 1, wis: 0 },
  },
};

export class MercenaryManager {
  public static getHireCost(level: number): number {
    const safeLvl = Math.max(1, Math.min(MAX_PLAYER_LEVEL, level));
    return Math.max(
      1,
      Math.round(safeLvl * MERC_HIRE_CONFIG.baseCostPerLevel * MERC_HIRE_CONFIG.priceMultiplier),
    );
  }

  public static getReviveCost(level: number): number {
    return Math.max(50, Math.round(Math.max(1, level) * MERC_HIRE_CONFIG.reviveCostPerLevel));
  }

  public static getExpForNextLevel(level: number): number {
    return level * 150 + Math.floor(level ** 2.2 * 35);
  }

  public static getActiveMercenary(player: LivePlayer): LiveMercenary | undefined {
    for (const merc of player.mercenaries.values()) {
      if (merc.isSummoned && !merc.isIncapacitated) return merc;
    }
    return undefined;
  }

  public static buildScaledMercenary(role: MercenaryRole, level: number, customName?: string): LiveMercenary {
    const clampedLvl = Math.max(1, Math.min(MAX_PLAYER_LEVEL, level));
    const tpl = MERC_ROLE_TEMPLATES[role];
    const steps = Math.floor((clampedLvl - 1) / 5);
    const stats = {
      str: tpl.baseStats.str + steps * tpl.statGrowthPer5Levels.str,
      dex: tpl.baseStats.dex + steps * tpl.statGrowthPer5Levels.dex,
      con: tpl.baseStats.con + steps * tpl.statGrowthPer5Levels.con,
      int: tpl.baseStats.int + steps * tpl.statGrowthPer5Levels.int,
      wis: tpl.baseStats.wis + steps * tpl.statGrowthPer5Levels.wis,
    };
    const maxHp = tpl.baseHp + (clampedLvl - 1) * tpl.hpPerLevel;
    const maxMana = tpl.baseMana + (clampedLvl - 1) * tpl.manaPerLevel;

    return {
      role,
      name: customName?.trim() || tpl.defaultName,
      level: clampedLvl,
      exp: 0,
      hp: maxHp,
      maxHp,
      mana: maxMana,
      maxMana,
      stats,
      equipment: {},
      isSummoned: true,
      isIncapacitated: false,
    };
  }
  public static getMercGearBonuses(merc: LiveMercenary): {
    ac: number;
    hitroll: number;
    damroll: number;
    maxHp: number;
    maxMana: number;
    str: number;
    dex: number;
    con: number;
    int: number;
    wis: number;
    weaponDice: string;
  } {
    const totals = {
      ac: 0,
      hitroll: 0,
      damroll: 0,
      maxHp: 0,
      maxMana: 0,
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      weaponDice: `${1 + Math.floor(merc.level / 12)}d${Math.min(12, 6 + Math.floor(merc.level / 15))}+${Math.floor(merc.level * 0.4)}`,
    };
    for (const [slot, item] of Object.entries(merc.equipment)) {
      if (!item) continue;
      const p = item.properties ?? {};
      if (typeof p.ac === 'number') totals.ac += p.ac;
      if (typeof p.hitroll === 'number') totals.hitroll += p.hitroll;
      if (typeof p.damroll === 'number') totals.damroll += p.damroll;
      if (typeof p.maxHp === 'number') totals.maxHp += p.maxHp;
      if (typeof p.maxMana === 'number') totals.maxMana += p.maxMana;
      if (typeof p.str === 'number') totals.str += p.str;
      if (typeof p.dex === 'number') totals.dex += p.dex;
      if (typeof p.con === 'number') totals.con += p.con;
      if (typeof p.int === 'number') totals.int += p.int;
      if (typeof p.wis === 'number') totals.wis += p.wis;
      if (slot === 'WIELD' && typeof p.damageDice === 'string') {
        totals.weaponDice = p.damageDice;
      }
    }
    return totals;
  }

  public static getEffectiveMaxHp(merc: LiveMercenary): number {
    return merc.maxHp + this.getMercGearBonuses(merc).maxHp;
  }

  public static getEffectiveMaxMana(merc: LiveMercenary): number {
    return merc.maxMana + this.getMercGearBonuses(merc).maxMana;
  }

  public static awardMercenaryExp(player: LivePlayer, merc: LiveMercenary, amount: number): void {
    if (amount <= 0 || merc.level >= MAX_PLAYER_LEVEL) return;
    merc.exp += amount;

    while (merc.level < MAX_PLAYER_LEVEL && merc.exp >= this.getExpForNextLevel(merc.level)) {
      merc.exp -= this.getExpForNextLevel(merc.level);
      merc.level += 1;
      const rebuilt = this.buildScaledMercenary(merc.role, merc.level, merc.name);
      merc.maxHp = rebuilt.maxHp;
      merc.maxMana = rebuilt.maxMana;
      merc.stats = rebuilt.stats;
      merc.hp = this.getEffectiveMaxHp(merc);
      merc.mana = this.getEffectiveMaxMana(merc);
      player.session.sendLine(
        `\r\n{Y*** [Mercenary] ${merc.name} (${merc.role}) has reached LEVEL ${merc.level}! ***{x`,
      );
    }
  }

  public static handleMercenaryDefeat(player: LivePlayer, merc: LiveMercenary, room: Room): void {
    const oldLevel = merc.level;
    const newLevel = Math.max(1, oldLevel - 1);
    const rebuilt = this.buildScaledMercenary(merc.role, newLevel, merc.name);

    merc.level = newLevel;
    merc.exp = 0;
    merc.maxHp = rebuilt.maxHp;
    merc.maxMana = rebuilt.maxMana;
    merc.stats = rebuilt.stats;
    merc.hp = Math.max(1, Math.floor(this.getEffectiveMaxHp(merc) * 0.25));
    merc.mana = Math.max(0, Math.floor(this.getEffectiveMaxMana(merc) * 0.25));
    merc.isSummoned = false;
    merc.isIncapacitated = true;

    player.session.sendLine(
      `\r\n{R*** [Mercenary Fallen] ${merc.name} was defeated and recalled to the Barracks!${oldLevel > 1 ? ` (Lost 1 level: Lvl ${oldLevel} -> Lvl ${newLevel})` : ''} ***{x`,
    );
    player.session.sendLine(
      `{YUse \`merc summon ${merc.role.toLowerCase()}\` at a safe hub to pay the revival fee (${this.getReviveCost(newLevel)} gold).{x`,
    );
    room.broadcast(
      `${merc.name} collapses in a flash of recall light and retreats to the Barracks!`,
      player.characterId,
    );
  }

  public static executeMercenaryCombatTurn(
    player: LivePlayer,
    merc: LiveMercenary,
    targetMob: LiveMob,
    room: Room,
    rollDiceFn: (dice: string) => number,
  ): void {
    if (!merc.isSummoned || merc.isIncapacitated || merc.hp <= 0) return;

    const gear = this.getMercGearBonuses(merc);
    const effMaxHp = this.getEffectiveMaxHp(merc);
    const effMaxMana = this.getEffectiveMaxMana(merc);

    // 1. HEALER AI: Prioritize healing player or self when HP < 65% and Mana >= 18
    if (merc.role === 'HEALER' && merc.mana >= 18) {
      const playerMaxHp = Math.max(1, player.maxHp);
      const playerPct = player.hp / playerMaxHp;
      const mercPct = merc.hp / Math.max(1, effMaxHp);

      if (playerPct < 0.65 || mercPct < 0.55) {
        merc.mana -= 18;
        const healAmt = Math.floor((merc.stats.wis + gear.wis) * 4.5 + merc.level * 5 + 30);
        if (playerPct <= mercPct) {
          player.hp = Math.min(playerMaxHp, player.hp + healAmt);
          player.session.sendLine(`{Y[${merc.name}] channels Dawnlight Heal on you for +${healAmt} HP!{x`);
          room.broadcast(`${merc.name} surrounds ${player.name} in warm healing light!`, player.characterId);
        } else {
          merc.hp = Math.min(effMaxHp, merc.hp + healAmt);
          player.session.sendLine(
            `{Y[${merc.name}] heals themself for +${healAmt} HP! (${merc.hp}/${effMaxHp}){x`,
          );
        }
        return;
      }
    }

    // 2. TANK AI: Taunt enemy aggro onto the Tank if it is currently targeting the player
    if (merc.role === 'TANK' && targetMob.targetId === String(player.characterId)) {
      targetMob.targetId = `merc:${player.characterId}`;
      player.session.sendLine(
        `{C[${merc.name}] slams their shield and taunts ${targetMob.shortDesc}'s attention!{x`,
      );
    }

    // 3. Melee / Strike Attack (all roles)
    const swingCount =
      merc.role === 'DPS'
        ? Math.min(4, 1 + Math.floor(merc.level / 25))
        : Math.min(2, 1 + Math.floor(merc.level / 40));
    const statBonus =
      merc.role === 'DPS'
        ? Math.floor((merc.stats.dex + gear.dex - 10) / 2)
        : Math.floor((merc.stats.str + gear.str - 10) / 2);
    const roleMult = merc.role === 'DPS' ? 1.25 : merc.role === 'TANK' ? 0.9 : 0.75;

    for (let s = 0; s < swingCount; s++) {
      if (targetMob.hp <= 0) break;
      const raw = rollDiceFn(gear.weaponDice) + statBonus + gear.damroll;
      const dmg = Math.max(1, Math.floor(raw * roleMult));
      targetMob.hp -= dmg;
      player.session.sendLine(`{G[${merc.name}] strikes ${targetMob.shortDesc} for ${dmg} damage!{x`);
    }

    // Passive mana regen in combat for Healer
    merc.mana = Math.min(effMaxMana, merc.mana + Math.max(2, Math.floor(merc.level / 8)));
  }
}
