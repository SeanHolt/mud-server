import type { CommandRegistry } from '../commands/CommandRegistry.js';
import type { LiveMob, LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';

export type AffectType =
  | 'BLESS'
  | 'ARMOR'
  | 'SANCTUARY'
  | 'HASTE'
  | 'REGENERATION'
  | 'POISON'
  | 'STUN'
  | 'BLINDNESS'
  | 'CHILLED'
  | 'ICESHIELD'
  | 'FIRESHIELD'
  | 'CURSE';

export interface ActiveAffect {
  type: AffectType;
  label: string;
  isDebuff: boolean;
  expiresAt: number; // Epoch ms
  tickDamage?: number;
  tickHeal?: number;
  acMod?: number;
  hitrollMod?: number;
  damrollMod?: number;
}

export class AffectManager {
  // mob.instanceId -> ActiveAffect[]
  private static mobAffects = new Map<string, ActiveAffect[]>();

  public static getPlayerAffects(player: LivePlayer): ActiveAffect[] {
    const raw = player.flags['activeAffects'];
    if (typeof raw !== 'string' || !raw) return [];
    try {
      const parsed = JSON.parse(raw) as ActiveAffect[];
      const now = Date.now();
      const valid = parsed.filter((a) => a.expiresAt > now);
      if (valid.length !== parsed.length) {
        this.savePlayerAffects(player, valid);
      }
      return valid;
    } catch {
      return [];
    }
  }
  public static clearPlayerAffects(player: LivePlayer): void {
    this.savePlayerAffects(player, []);
  }

  private static savePlayerAffects(player: LivePlayer, list: ActiveAffect[]): void {
    if (list.length === 0) {
      delete player.flags['activeAffects'];
    } else {
      player.flags['activeAffects'] = JSON.stringify(list);
    }
  }

  public static hasPlayerAffect(player: LivePlayer, type: AffectType): boolean {
    return this.getPlayerAffects(player).some((a) => a.type === type);
  }

  public static applyToPlayer(
    player: LivePlayer,
    affect: Omit<ActiveAffect, 'expiresAt'> & { durationSeconds: number },
  ): void {
    const list = this.getPlayerAffects(player).filter((a) => a.type !== affect.type);
    const { durationSeconds, ...rest } = affect;
    list.push({
      ...rest,
      expiresAt: Date.now() + durationSeconds * 1000,
    });
    this.savePlayerAffects(player, list);
  }

  public static removePlayerAffect(player: LivePlayer, type: AffectType): boolean {
    const list = this.getPlayerAffects(player);
    const next = list.filter((a) => a.type !== type);
    if (next.length === list.length) return false;
    this.savePlayerAffects(player, next);
    return true;
  }

  public static getPlayerAffectBonuses(player: LivePlayer): { ac: number; hitroll: number; damroll: number } {
    let ac = 0;
    let hitroll = 0;
    let damroll = 0;
    for (const aff of this.getPlayerAffects(player)) {
      ac += aff.acMod ?? 0;
      hitroll += aff.hitrollMod ?? 0;
      damroll += aff.damrollMod ?? 0;
    }
    return { ac, hitroll, damroll };
  }

  // --- MOB AFFECTS ---
  public static getMobAffects(mob: LiveMob): ActiveAffect[] {
    const list = this.mobAffects.get(mob.instanceId) ?? [];
    const now = Date.now();
    const valid = list.filter((a) => a.expiresAt > now);
    if (valid.length === 0) this.mobAffects.delete(mob.instanceId);
    else if (valid.length !== list.length) this.mobAffects.set(mob.instanceId, valid);
    return valid;
  }

  public static hasMobAffect(mob: LiveMob, type: AffectType): boolean {
    return this.getMobAffects(mob).some((a) => a.type === type);
  }

  public static applyToMob(
    mob: LiveMob,
    affect: Omit<ActiveAffect, 'expiresAt'> & { durationSeconds: number },
  ): void {
    const list = this.getMobAffects(mob).filter((a) => a.type !== affect.type);
    const { durationSeconds, ...rest } = affect;
    list.push({
      ...rest,
      expiresAt: Date.now() + durationSeconds * 1000,
    });
    this.mobAffects.set(mob.instanceId, list);
  }

  public static clearMobAffects(mobInstanceId: string): void {
    this.mobAffects.delete(mobInstanceId);
  }

  // --- PERIODIC TICK PROCESSING (Called every 2s combat round) ---
  public static processCombatRoundAffects(
    world: World,
    onMobKilled: (killer: LivePlayer, mob: LiveMob, room: Room, w: World) => void,
  ): void {
    const now = Date.now();

    // 1. Tick player timed affects
    for (const player of world.players.values()) {
      const raw = player.flags['activeAffects'];
      if (typeof raw !== 'string' || !raw) continue;

      let list: ActiveAffect[];
      try {
        list = JSON.parse(raw) as ActiveAffect[];
      } catch {
        delete player.flags['activeAffects'];
        continue;
      }

      const remaining: ActiveAffect[] = [];
      for (const aff of list) {
        if (aff.expiresAt <= now) {
          player.session.sendLine(`\r\n{Y[Affect] The effects of ${aff.label} have worn off.{x`);
          continue;
        }

        if (aff.tickDamage && aff.tickDamage > 0) {
          player.hp = Math.max(1, player.hp - aff.tickDamage);
          player.session.sendLine(
            `\r\n{gYou wince as ${aff.label} courses through your veins for ${aff.tickDamage} damage!{x`,
          );
        }
        if (aff.tickHeal && aff.tickHeal > 0) {
          const maxHp = ItemStats.getEffectiveMaxHp(player);
          if (player.hp < maxHp) {
            player.hp = Math.min(maxHp, player.hp + aff.tickHeal);
            player.session.sendLine(`\r\n{G${aff.label} mends your wounds for +${aff.tickHeal} HP.{x`);
          }
        }
        remaining.push(aff);
      }

      this.savePlayerAffects(player, remaining);
    }

    // 2. Tick mob timed affects (e.g., Poison DOTs)
    for (const room of world.rooms.values()) {
      for (const mob of Array.from(room.mobs.values())) {
        const list = this.mobAffects.get(mob.instanceId);
        if (!list || list.length === 0) continue;

        const remaining: ActiveAffect[] = [];
        for (const aff of list) {
          if (aff.expiresAt <= now) {
            room.broadcast(`${aff.label} fades from ${mob.shortDesc}.`);
            continue;
          }

          if (aff.tickDamage && aff.tickDamage > 0 && mob.hp > 0) {
            mob.hp -= aff.tickDamage;
            room.broadcast(`{g${mob.shortDesc} suffers ${aff.tickDamage} damage from ${aff.label}!{x`);
          }
          remaining.push(aff);
        }

        if (remaining.length === 0) this.mobAffects.delete(mob.instanceId);
        else this.mobAffects.set(mob.instanceId, remaining);

        if (mob.hp <= 0) {
          const killer = mob.targetId
            ? room.players.get(Number(mob.targetId))
            : Array.from(room.players.values())[0];
          if (killer) {
            onMobKilled(killer, mob, room, world);
          } else {
            this.clearMobAffects(mob.instanceId);
            room.mobs.delete(mob.instanceId);
          }
        }
      }
    }
  }

  public static registerCommands(registry: CommandRegistry): void {
    registry.register(
      'affects',
      (player) => {
        const active = this.getPlayerAffects(player);
        const gearAffects = Array.from(ItemStats.getBonuses(player).activeAffects);

        player.session.sendLine('\r\n{Y=== Active Status Effects & Buffs ==={x');
        if (active.length === 0 && gearAffects.length === 0) {
          player.session.sendLine('  You are not affected by any spells or status effects.');
          return;
        }

        const now = Date.now();
        for (const aff of active) {
          const secsLeft = Math.max(1, Math.ceil((aff.expiresAt - now) / 1000));
          const mins = Math.floor(secsLeft / 60);
          const secs = secsLeft % 60;
          const timeStr = mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
          const tag = aff.isDebuff ? '{R[DEBUFF]{x' : '{G[BUFF]  {x';
          const mods: string[] = [];
          if (aff.acMod) mods.push(`${aff.acMod > 0 ? '+' : ''}${aff.acMod} AC`);
          if (aff.hitrollMod) mods.push(`${aff.hitrollMod > 0 ? '+' : ''}${aff.hitrollMod} Hit`);
          if (aff.damrollMod) mods.push(`${aff.damrollMod > 0 ? '+' : ''}${aff.damrollMod} Dam`);
          if (aff.tickDamage) mods.push(`${aff.tickDamage} dmg/round`);
          if (aff.tickHeal) mods.push(`+${aff.tickHeal} HP/round`);
          const modText = mods.length > 0 ? ` (${mods.join(', ')})` : '';
          player.session.sendLine(`  ${tag} {W${aff.label.padEnd(16)}{x - ${timeStr} remaining${modText}`);
        }

        for (const ga of gearAffects) {
          player.session.sendLine(`  {C[GEAR]  {x {W${ga.padEnd(16)}{x - Permanent while equipped`);
        }
      },
      ['aff'],
      { category: 'Combat' },
    );
  }
}

export function registerAffectCommands(registry: CommandRegistry): void {
  AffectManager.registerCommands(registry);
}
