import { AffectManager, type AffectType } from '../combat/Affects.js';
import { AscensionManager } from '../combat/AscensionSinks.js';
import { CombatManager } from '../combat/CombatManager.js';
import { getActiveMonkStance } from '../combat/MonkStances.js';
import { TalentManager } from '../combat/Talents.js';
import { BoonManager } from './BoonManager.js';
import type { LiveItem, LiveMob, LivePlayer } from './Entities.js';
import { getActiveSetTiers, getEquippedSetCounts } from './EquipmentSets.js';
import { getItemSockets } from './GemAndEnchantSystem.js';
import { getPlayerRace } from './Races.js';
import { RiftManager } from './RiftGenerator.js';
import type { Room } from './Room.js';

// Only spells (never physical skills) may be triggered via wear effects or weapon procs
const ITEM_SPELLS: Record<
  string,
  {
    name: string;
    onWear?: (player: LivePlayer) => string;
    onRemove?: (player: LivePlayer) => string;
    onProc?: (player: LivePlayer, target: LiveMob, room: Room) => void;
  }
> = {
  sanctuary: {
    name: 'sanctuary',
    onWear: () => '{WA shimmering white aura surrounds your body.{x',
    onRemove: () => '{WThe shimmering white aura around you fades.{x',
  },
  haste: {
    name: 'haste',
    onWear: () => '{CYour movements quicken with arcane speed!{x',
    onRemove: () => '{CYour movements return to normal speed.{x',
  },
  infravision: {
    name: 'infravision',
    onWear: () => '{RYour eyes glow briefly with a faint crimson light.{x',
    onRemove: () => '{RYour crimson night-vision fades.{x',
  },
  'detect invis': {
    name: 'detect invis',
    onWear: () => '{YYour vision sharpens to pierce unseen veils.{x',
    onRemove: () => '{YYour heightened awareness fades.{x',
  },
  fly: {
    name: 'fly',
    onWear: () => '{CYour feet lift slightly off the ground.{x',
    onRemove: () => '{CYou settle gently back onto the ground.{x',
  },
  'magic missile': {
    name: 'magic missile',
    onProc: (player, target, room) => {
      const dmg = CombatManager.rollDice('2d6') + Math.floor(player.stats.int / 2);
      target.hp -= dmg;
      player.session.sendLine(
        `{C[Proc] Bolts of arcane force erupt from your weapon into ${target.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `{CArcane missiles streak from ${player.name}'s weapon into ${target.shortDesc}!{x`,
        player.characterId,
      );
    },
  },
  fireball: {
    name: 'fireball',
    onProc: (player, target, room) => {
      const dmg = CombatManager.rollDice('3d6') + Math.floor(player.stats.int * 0.75);
      target.hp -= dmg;
      player.session.sendLine(
        `{R[Proc] Your weapon unleashes a roaring fireball at ${target.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `{RFlame erupts from ${player.name}'s weapon, engulfing ${target.shortDesc}!{x`,
        player.characterId,
      );
    },
  },
  'lightning bolt': {
    name: 'lightning bolt',
    onProc: (player, target, room) => {
      const dmg = CombatManager.rollDice('3d6') + Math.floor(player.stats.int * 0.75);
      target.hp -= dmg;
      player.session.sendLine(
        `{Y[Proc] Jagged lightning arcs from your weapon into ${target.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `{YA bolt of lightning cracks from ${player.name}'s weapon into ${target.shortDesc}!{x`,
        player.characterId,
      );
    },
  },
  'life drain': {
    name: 'life drain',
    onProc: (player, target, room) => {
      const dmg = CombatManager.rollDice('2d6') + 2;
      const heal = Math.max(1, Math.floor(dmg * 0.5));
      target.hp -= dmg;
      player.hp = Math.min(player.maxHp, player.hp + heal);
      player.session.sendLine(
        `{M[Proc] Dark tendrils siphon ${dmg} life from ${target.shortDesc}, healing you for ${heal} HP!{x`,
      );
      room.broadcast(
        `{MDark tendrils leap from ${player.name}'s weapon into ${target.shortDesc}!{x`,
        player.characterId,
      );
    },
  },
  smite: {
    name: 'smite',
    onProc: (player, target, room) => {
      const dmg = CombatManager.rollDice('2d6') + Math.floor(player.stats.wis * 0.75);
      target.hp -= dmg;
      player.session.sendLine(
        `{Y[Proc] Radiant wrath blazes from your weapon into ${target.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `{YRadiant light flares from ${player.name}'s weapon into ${target.shortDesc}!{x`,
        player.characterId,
      );
    },
  },
};

export interface ComputedEquipmentBonuses {
  ac: number;
  hitroll: number;
  damroll: number;
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  maxHp: number;
  maxMana: number;
  activeAffects: Set<string>;
}

const PROC_MIN_CHANCE = 1;
const PROC_MAX_CHANCE = 75;
const BONUS_CACHE_TTL_MS = 200;

export class ItemStats {
  private static bonusCache = new WeakMap<
    LivePlayer,
    { expiresAt: number; bonuses: ComputedEquipmentBonuses }
  >();

  public static invalidateCache(player: LivePlayer): void {
    this.bonusCache.delete(player);
  }

  public static getBonuses(player: LivePlayer): ComputedEquipmentBonuses {
    const now = Date.now();
    const cached = this.bonusCache.get(player);
    if (cached && cached.expiresAt > now) {
      return cached.bonuses;
    }

    const totals: ComputedEquipmentBonuses = {
      ac: 0,
      hitroll: 0,
      damroll: 0,
      str: 0,
      dex: 0,
      con: 0,
      int: 0,
      wis: 0,
      maxHp: 0,
      maxMana: 0,
      activeAffects: new Set<string>(),
    };

    for (const item of Object.values(player.equipment)) {
      const p = item.properties;
      if (typeof p.ac === 'number') totals.ac += p.ac;
      if (typeof p.hitroll === 'number') totals.hitroll += p.hitroll;
      if (typeof p.damroll === 'number') totals.damroll += p.damroll;
      if (typeof p.str === 'number') totals.str += p.str;
      if (typeof p.dex === 'number') totals.dex += p.dex;
      if (typeof p.con === 'number') totals.con += p.con;
      if (typeof p.int === 'number') totals.int += p.int;
      if (typeof p.wis === 'number') totals.wis += p.wis;
      if (typeof p.maxHp === 'number') totals.maxHp += p.maxHp;
      if (typeof p.maxMana === 'number') totals.maxMana += p.maxMana;

      if (Array.isArray(p.wearAffects)) {
        for (const flag of p.wearAffects) {
          if (typeof flag === 'string') totals.activeAffects.add(flag.toUpperCase());
        }
      }
      if (typeof p.wearSpell === 'string') {
        totals.activeAffects.add(p.wearSpell.toUpperCase());
      }

      // Apply socketed gem bonuses & wearAffects
      const { socketedGems } = getItemSockets(item);
      for (const gem of socketedGems) {
        const gb = gem.bonuses ?? {};
        totals.ac += gb.ac ?? 0;
        totals.hitroll += gb.hitroll ?? 0;
        totals.damroll += gb.damroll ?? 0;
        totals.str += gb.str ?? 0;
        totals.dex += gb.dex ?? 0;
        totals.con += gb.con ?? 0;
        totals.int += gb.int ?? 0;
        totals.wis += gb.wis ?? 0;
        totals.maxHp += gb.maxHp ?? 0;
        totals.maxMana += gb.maxMana ?? 0;
        if (gem.wearAffect) {
          totals.activeAffects.add(gem.wearAffect.toUpperCase());
        }
      }
    }
    for (const [normSet, { count }] of getEquippedSetCounts(player).entries()) {
      for (const tier of getActiveSetTiers(normSet, count)) {
        totals.ac += tier.ac ?? 0;
        totals.hitroll += tier.hitroll ?? 0;
        totals.damroll += tier.damroll ?? 0;
        totals.str += tier.str ?? 0;
        totals.dex += tier.dex ?? 0;
        totals.con += tier.con ?? 0;
        totals.int += tier.int ?? 0;
        totals.wis += tier.wis ?? 0;
        totals.maxHp += tier.maxHp ?? 0;
        totals.maxMana += tier.maxMana ?? 0;
        for (const aff of tier.affects ?? []) {
          totals.activeAffects.add(aff.toUpperCase());
        }
      }
    }
    const affBonuses = AffectManager.getPlayerAffectBonuses(player);
    totals.ac += affBonuses.ac;
    totals.hitroll += affBonuses.hitroll;
    totals.damroll += affBonuses.damroll;

    const tBonuses = TalentManager.getBonuses(player);
    totals.ac += tBonuses.ac;
    totals.hitroll += tBonuses.hitroll;
    totals.damroll += tBonuses.damroll;
    totals.str += tBonuses.str;
    totals.dex += tBonuses.dex;
    totals.con += tBonuses.con;
    totals.int += tBonuses.int;
    totals.wis += tBonuses.wis;
    totals.maxHp += tBonuses.maxHp;
    totals.maxMana += tBonuses.maxMana;

    const pBonuses = AscensionManager.getParagonBonuses(player);
    totals.maxHp += pBonuses.maxHp;
    totals.maxMana += pBonuses.maxMana;
    totals.damroll += pBonuses.damroll;
    totals.hitroll += pBonuses.hitroll;

    const monkStance = getActiveMonkStance(player);
    if (monkStance) {
      totals.ac += monkStance.acBonus;
      totals.hitroll += monkStance.hitrollBonus;
      totals.damroll += monkStance.damrollBonus;
    }

    this.bonusCache.set(player, { expiresAt: now + BONUS_CACHE_TTL_MS, bonuses: totals });
    return totals;
  }

  public static getEffectiveStat(player: LivePlayer, stat: 'str' | 'dex' | 'con' | 'int' | 'wis'): number {
    const bonuses = this.getBonuses(player);
    return player.stats[stat] + bonuses[stat];
  }

  public static getEffectiveMaxHp(player: LivePlayer): number {
    const base = player.maxHp + this.getBonuses(player).maxHp;
    return BoonManager.hasBoon(player, 'DOUBLE_HEALTH') ? base * 2 : base;
  }

  public static getEffectiveMaxMana(player: LivePlayer): number {
    const base = player.maxMana + this.getBonuses(player).maxMana;
    return BoonManager.hasBoon(player, 'DOUBLE_MANA') ? base * 2 : base;
  }

  public static hasAffect(player: LivePlayer, affect: string): boolean {
    const upper = affect.toUpperCase();
    if (getPlayerRace(player).innateAffects.includes(upper)) return true;
    if (this.getBonuses(player).activeAffects.has(upper)) return true;

    if (upper === 'HASTE' && RiftManager.hasBoon(player.characterId, 'swiftness')) return true;

    const expiry = player.flags[`affect_${upper}_until`];
    if (typeof expiry === 'number') {
      if (expiry > Date.now()) return true;
      delete player.flags[`affect_${upper}_until`];
    }
    if (AffectManager.hasPlayerAffect(player, upper as AffectType)) return true;

    return false;
  }
  public static applyWearEffects(player: LivePlayer, item: LiveItem): void {
    const spellKey =
      typeof item.properties.wearSpell === 'string' ? item.properties.wearSpell.toLowerCase() : null;
    if (spellKey && ITEM_SPELLS[spellKey]?.onWear) {
      player.session.sendLine(ITEM_SPELLS[spellKey].onWear!(player));
    }
    if (Array.isArray(item.properties.wearAffects)) {
      for (const aff of item.properties.wearAffects) {
        const key = String(aff).toLowerCase();
        if (ITEM_SPELLS[key]?.onWear) {
          player.session.sendLine(ITEM_SPELLS[key].onWear!(player));
        }
      }
    }
    // Clamp vitals if maxHp/maxMana changed
    player.hp = Math.min(player.hp, this.getEffectiveMaxHp(player));
    player.mana = Math.min(player.mana, this.getEffectiveMaxMana(player));
  }

  public static removeWearEffects(player: LivePlayer, item: LiveItem): void {
    const spellKey =
      typeof item.properties.wearSpell === 'string' ? item.properties.wearSpell.toLowerCase() : null;
    // Only send fade message if no other equipped item still grants the same spell/affect
    const remaining = this.getBonuses(player).activeAffects;
    if (spellKey && !remaining.has(spellKey.toUpperCase()) && ITEM_SPELLS[spellKey]?.onRemove) {
      player.session.sendLine(ITEM_SPELLS[spellKey].onRemove!(player));
    }
    if (Array.isArray(item.properties.wearAffects)) {
      for (const aff of item.properties.wearAffects) {
        const key = String(aff).toLowerCase();
        if (!remaining.has(key.toUpperCase()) && ITEM_SPELLS[key]?.onRemove) {
          player.session.sendLine(ITEM_SPELLS[key].onRemove!(player));
        }
      }
    }
    player.hp = Math.min(player.hp, this.getEffectiveMaxHp(player));
    player.mana = Math.min(player.mana, this.getEffectiveMaxMana(player));
  }

  public static tryTriggerWeaponProc(
    player: LivePlayer,
    weapon: LiveItem | undefined,
    target: LiveMob,
    room: Room,
  ): void {
    if (!weapon) return;
    const procSpell =
      typeof weapon.properties.procSpell === 'string' ? weapon.properties.procSpell.toLowerCase() : null;
    const rawChance = typeof weapon.properties.procChance === 'number' ? weapon.properties.procChance : 0;
    if (!procSpell || rawChance <= 0) return;

    const spellDef = ITEM_SPELLS[procSpell];
    if (!spellDef?.onProc) return;

    // Clamp builder frequency between base (1%) and max (75%)
    const clampedChance = Math.min(PROC_MAX_CHANCE, Math.max(PROC_MIN_CHANCE, rawChance));
    const roll = Math.random() * 100;
    if (roll < clampedChance) {
      spellDef.onProc(player, target, room);
    }
  }
}
