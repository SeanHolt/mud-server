import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { clanEquipmentDesigns } from '../db/schema.js';
import type { LivePlayer } from './Entities.js';
import { Room } from './Room.js';
import type { World } from './World.js';

export const CLAN_FOUND_COST = 5000;
export const CLAN_DESIGN_COST = 1500;

export interface ClanStatBudget {
  maxStatPoints: number;
  maxAc: number;
  maxDiceCount: number;
  maxDiceSides: number;
  maxDiceBonus: number;
}

export class ClanManager {
  private static pendingInvites = new Map<
    number,
    { clanId: number; clanName: string; inviterName: string; expiresAt: number }
  >();

  public static getClanHallRoomId(clanId: number): number {
    return -50000 - clanId;
  }

  public static ensureClanHallRoom(
    clan: { id: number; name: string; tag: string; motd: string },
    world: World,
  ): Room {
    const hallId = this.getClanHallRoomId(clan.id);
    let room = world.rooms.get(hallId);
    if (!room) {
      room = new Room({
        id: hallId,
        zoneId: 1,
        title: `{Y[${clan.tag}] ${clan.name} — Grand Clan Hall{x`,
        description:
          `Banners bearing the crest of {Y${clan.name}{x hang from vaulted stone pillars. ` +
          `A roaring hearth warms the central hall, and a Master Clan Quartermaster tends the armory forge.\r\n` +
          `{CClan MOTD:{x ${clan.motd}\r\n` +
          `{DType 'clan shop' to browse custom clan gear, or 'clan leavehall' to return to Town Square.{x`,
        exits: {},
        flags: ['SAFE', 'INDOORS', 'INN', 'FORGE', 'ALCHEMY'],
      });
      world.rooms.set(hallId, room);
    }
    return room;
  }

  /**
   * Computes the maximum allowed stat points, AC, and weapon dice for a clan-designed item of `minLevel`.
   */
  public static getStatBudgetForLevel(minLevel: number): ClanStatBudget {
    const lvl = Math.max(1, Math.min(50, minLevel));
    return {
      maxStatPoints: 2 + Math.floor(lvl * 0.45), // Lvl 1 => 2 pts, Lvl 25 => 13 pts, Lvl 50 => 24 pts
      maxAc: 2 + Math.floor(lvl * 0.4), // Lvl 1 => 2 AC, Lvl 25 => 12 AC, Lvl 50 => 22 AC
      maxDiceCount: 1 + Math.floor(lvl / 12), // Lvl 1 => 1dX, Lvl 50 => 5dX
      maxDiceSides: Math.min(12, 6 + Math.floor(lvl / 8)),
      maxDiceBonus: Math.floor(lvl * 0.35),
    };
  }

  public static validateDesignStats(
    minLevel: number,
    itemType: 'WEAPON' | 'ARMOR',
    stats: {
      ac?: number;
      hitroll?: number;
      damroll?: number;
      str?: number;
      dex?: number;
      con?: number;
      int?: number;
      wis?: number;
      damageDice?: string;
    },
  ): { ok: boolean; message: string } {
    const budget = this.getStatBudgetForLevel(minLevel);

    const ac = Math.max(0, stats.ac ?? 0);
    if (ac > budget.maxAc) {
      return {
        ok: false,
        message: `AC (${ac}) exceeds max AC (${budget.maxAc}) for a Level ${minLevel} item.`,
      };
    }

    const totalPoints =
      Math.max(0, stats.hitroll ?? 0) +
      Math.max(0, stats.damroll ?? 0) +
      Math.max(0, stats.str ?? 0) +
      Math.max(0, stats.dex ?? 0) +
      Math.max(0, stats.con ?? 0) +
      Math.max(0, stats.int ?? 0) +
      Math.max(0, stats.wis ?? 0);

    if (totalPoints > budget.maxStatPoints) {
      return {
        ok: false,
        message: `Total stat points (${totalPoints}) exceeds budget (${budget.maxStatPoints}) for Level ${minLevel}.`,
      };
    }

    if (itemType === 'WEAPON') {
      const dice = (stats.damageDice ?? '1d6+0').trim();
      const m = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(dice);
      if (!m) {
        return { ok: false, message: 'Invalid damageDice format. Use XdY+Z (e.g. 3d8+6).' };
      }
      const c = Number(m[1]);
      const s = Number(m[2]);
      const b = Number(m[3] ?? 0);
      if (c > budget.maxDiceCount || s > budget.maxDiceSides || b > budget.maxDiceBonus) {
        return {
          ok: false,
          message: `Damage dice (${dice}) exceeds Level ${minLevel} cap (${budget.maxDiceCount}d${budget.maxDiceSides}+${budget.maxDiceBonus}).`,
        };
      }
    }

    return { ok: true, message: 'Valid design.' };
  }

  /**
   * Confiscates any clan-forged items that do not match the player's current clanId.
   */
  public static stripInvalidClanGear(player: LivePlayer): number {
    const activeClanId = player.clan?.clanId ?? null;
    let removed = 0;

    player.inventory = player.inventory.filter((item) => {
      const itemClanId = typeof item.properties.clanId === 'number' ? item.properties.clanId : null;
      if (itemClanId !== null && itemClanId !== activeClanId) {
        removed += 1;
        return false;
      }
      return true;
    });

    for (const [slot, item] of Object.entries(player.equipment)) {
      if (!item) continue;
      const itemClanId = typeof item.properties.clanId === 'number' ? item.properties.clanId : null;
      if (itemClanId !== null && itemClanId !== activeClanId) {
        delete player.equipment[slot];
        removed += 1;
      }
    }

    if (removed > 0) {
      player.session.sendLine(
        `{R[Clan Quartermaster] ${removed} piece(s) of Clan-forged equipment dissolved as you are no longer a member of that clan.{x`,
      );
    }
    return removed;
  }

  public static setInvite(
    targetCharacterId: number,
    clanId: number,
    clanName: string,
    inviterName: string,
  ): void {
    this.pendingInvites.set(targetCharacterId, {
      clanId,
      clanName,
      inviterName,
      expiresAt: Date.now() + 60_000,
    });
  }

  public static consumeInvite(targetCharacterId: number) {
    const inv = this.pendingInvites.get(targetCharacterId);
    if (!inv) return undefined;
    this.pendingInvites.delete(targetCharacterId);
    if (Date.now() > inv.expiresAt) return undefined;
    return inv;
  }

  public static async getClanDesigns(clanId: number) {
    return db.select().from(clanEquipmentDesigns).where(eq(clanEquipmentDesigns.clanId, clanId));
  }
}
