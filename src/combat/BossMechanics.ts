import { randomUUID } from 'node:crypto';
import type { LiveMob, LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';
import { AffectManager } from './Affects.js';

export const BOSS_ABILITY_OPTIONS = [
  'FIRE_BREATH',
  'LIFE_DRAIN',
  'SUMMON_ADDS',
  'ENRAGE_50',
  'FROST_NOVA',
] as const;

export type BossAbilityFlag = (typeof BOSS_ABILITY_OPTIONS)[number];

export class BossMechanicsManager {
  // Tracks runtime state per mob.instanceId
  private static enragedMobs = new Set<string>();
  private static cooldowns = new Map<string, number>(); // `${instanceId}:${flag}` -> epoch ms

  public static isEnraged(mob: LiveMob): boolean {
    return this.enragedMobs.has(mob.instanceId);
  }

  public static cleanupMob(instanceId: string): void {
    this.enragedMobs.delete(instanceId);
    for (const key of Array.from(this.cooldowns.keys())) {
      if (key.startsWith(`${instanceId}:`)) {
        this.cooldowns.delete(key);
      }
    }
  }

  private static isOffCooldown(mob: LiveMob, flag: BossAbilityFlag, cooldownSeconds: number): boolean {
    const key = `${mob.instanceId}:${flag}`;
    const readyAt = this.cooldowns.get(key) ?? 0;
    const now = Date.now();
    if (now < readyAt) return false;
    this.cooldowns.set(key, now + cooldownSeconds * 1000);
    return true;
  }

  public static processBossRound(
    mob: LiveMob,
    fighters: LivePlayer[],
    room: Room,
    _: World,
    onPlayerDeath: (victim: LivePlayer, killerMob: LiveMob, room: Room) => void,
  ): void {
    if (mob.hp <= 0 || fighters.length === 0) return;

    // 1. ENRAGE_50: Triggers permanently once boss drops below 50% HP (+35% melee damage)
    if (
      mob.aiFlags.includes('ENRAGE_50') &&
      !this.enragedMobs.has(mob.instanceId) &&
      mob.hp <= Math.floor(mob.maxHp * 0.5)
    ) {
      this.enragedMobs.add(mob.instanceId);
      room.broadcast(
        `\r\n{R*** ${mob.shortDesc} lets out an earth-shaking roar and ENRAGES! (+35% Damage) ***{x`,
      );
    }

    // 2. FIRE_BREATH: Room-wide AoE fire blast every ~10 seconds (25% chance per round)
    if (
      mob.aiFlags.includes('FIRE_BREATH') &&
      Math.random() < 0.25 &&
      this.isOffCooldown(mob, 'FIRE_BREATH', 10)
    ) {
      room.broadcast(
        `\r\n{R[BOSS] ${mob.shortDesc} inhales deeply and engulfs the room in a torrent of FIRE BREATH!{x`,
      );
      for (const target of [...fighters]) {
        if (target.hp <= 0) continue;
        const baseDmg = mob.level * 4 + Math.floor(Math.random() * (mob.level * 3 + 10));
        const hasSanc =
          ItemStats.hasAffect(target, 'SANCTUARY') || AffectManager.hasPlayerAffect(target, 'SANCTUARY');
        const dmg = Math.max(1, Math.floor(baseDmg * (hasSanc ? 0.5 : 1)));
        target.hp = Math.max(0, target.hp - dmg);
        target.session.sendLine(
          `{RThe searing flames scorch you for ${dmg} fire damage! (${target.hp}/${ItemStats.getEffectiveMaxHp(target)} HP){x`,
        );
        if (target.hp <= 0) {
          onPlayerDeath(target, mob, room);
        }
      }
      return;
    }

    // 3. FROST_NOVA: Room-wide AoE ice burst + CHILLED debuff every ~12 seconds
    if (
      mob.aiFlags.includes('FROST_NOVA') &&
      Math.random() < 0.25 &&
      this.isOffCooldown(mob, 'FROST_NOVA', 12)
    ) {
      room.broadcast(`\r\n{C[BOSS] ${mob.shortDesc} unleashes a shattering FROST NOVA across the chamber!{x`);
      for (const target of [...fighters]) {
        if (target.hp <= 0) continue;
        const baseDmg = mob.level * 3 + Math.floor(Math.random() * (mob.level * 2 + 8));
        const hasSanc =
          ItemStats.hasAffect(target, 'SANCTUARY') || AffectManager.hasPlayerAffect(target, 'SANCTUARY');
        const dmg = Math.max(1, Math.floor(baseDmg * (hasSanc ? 0.5 : 1)));
        target.hp = Math.max(0, target.hp - dmg);
        AffectManager.applyToPlayer(target, {
          type: 'CHILLED',
          label: 'Frostbite',
          isDebuff: true,
          durationSeconds: 8,
          hitrollMod: -2,
        });
        target.session.sendLine(`{CFreezing shards pierce you for ${dmg} ice damage and chill your limbs!{x`);
        if (target.hp <= 0) {
          onPlayerDeath(target, mob, room);
        }
      }
      return;
    }

    // 4. LIFE_DRAIN: Siphons HP from primary target and heals the boss every ~8 seconds
    if (
      mob.aiFlags.includes('LIFE_DRAIN') &&
      Math.random() < 0.3 &&
      this.isOffCooldown(mob, 'LIFE_DRAIN', 8)
    ) {
      const victim = fighters[Math.floor(Math.random() * fighters.length)];
      if (victim && victim.hp > 0) {
        const drain = Math.max(10, mob.level * 5 + Math.floor(Math.random() * 20));
        victim.hp = Math.max(0, victim.hp - drain);
        const healed = Math.min(mob.maxHp - mob.hp, Math.floor(drain * 1.5));
        mob.hp += healed;

        victim.session.sendLine(`{M[BOSS] ${mob.shortDesc} drains ${drain} life force from your soul!{x`);
        room.broadcast(
          `{M[BOSS] ${mob.shortDesc} siphons crimson vitality from ${victim.name}, healing for ${healed} HP!{x`,
          victim.characterId,
        );
        if (victim.hp <= 0) {
          onPlayerDeath(victim, mob, room);
        }
      }
      return;
    }

    // 5. SUMMON_ADDS: Summons 2 minions once below 65% HP (16s cooldown, max 4 adds in room)
    if (
      mob.aiFlags.includes('SUMMON_ADDS') &&
      mob.hp <= Math.floor(mob.maxHp * 0.65) &&
      room.mobs.size < 5 &&
      this.isOffCooldown(mob, 'SUMMON_ADDS', 16)
    ) {
      room.broadcast(`\r\n{Y[BOSS] ${mob.shortDesc} calls forth reinforcements into the fray!{x`);
      const addLevel = Math.max(1, mob.level - 4);
      const addHp = Math.max(35, Math.floor(mob.maxHp * 0.15));

      for (let i = 1; i <= 2; i++) {
        const add: LiveMob = {
          instanceId: randomUUID(),
          templateId: mob.templateId,
          keywords: `minion add guard ${mob.keywords}`,
          shortDesc: `a summoned minion of ${mob.shortDesc}`,
          longDesc: `A fierce minion summoned by ${mob.shortDesc} stands ready to strike.`,
          level: addLevel,
          hp: addHp,
          maxHp: addHp,
          damageDice: `${Math.max(1, Math.floor(addLevel / 5))}d6+${Math.max(2, Math.floor(addLevel / 2))}`,
          expReward: Math.max(15, Math.floor(mob.expReward * 0.1)),
          goldReward: 0,
          aiFlags: ['AGGRESSIVE'],
          roomId: room.id,
        };
        room.mobs.set(add.instanceId, add);
      }
    }
  }
}
