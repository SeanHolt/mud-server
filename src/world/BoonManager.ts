import type { LivePlayer } from './Entities.js';
import type { World } from './World.js';

export type BoonKey =
  | 'DOUBLE_EXP'
  | 'DOUBLE_GOLD'
  | 'DOUBLE_QUEST'
  | 'DOUBLE_DAMAGE'
  | 'DOUBLE_HEALTH'
  | 'DOUBLE_MANA'
  | 'DOUBLE_LOOT'
  | 'SWIFTNESS';

export interface BoonDefinition {
  key: BoonKey;
  label: string;
  description: string;
}

export interface ActiveBoon {
  key: BoonKey;
  expiresAt: number;
  grantedBy: string;
}

export const BOON_CATALOG: Record<BoonKey, BoonDefinition> = {
  DOUBLE_EXP: {
    key: 'DOUBLE_EXP',
    label: 'Double Experience',
    description: '2x Experience gained from monster kills and quests.',
  },
  DOUBLE_GOLD: {
    key: 'DOUBLE_GOLD',
    label: 'Double Gold',
    description: '2x Gold coins looted from slain creatures.',
  },
  DOUBLE_QUEST: {
    key: 'DOUBLE_QUEST',
    label: 'Double Quest Rewards',
    description: '2x Quest XP and Gold rewards upon completion.',
  },
  DOUBLE_DAMAGE: {
    key: 'DOUBLE_DAMAGE',
    label: 'Double Damage',
    description: '2x Outgoing physical and magical damage.',
  },
  DOUBLE_HEALTH: {
    key: 'DOUBLE_HEALTH',
    label: 'Double Health',
    description: '2x Effective Maximum Hit Points.',
  },
  DOUBLE_MANA: {
    key: 'DOUBLE_MANA',
    label: 'Double Mana',
    description: '2x Effective Maximum Mana.',
  },
  DOUBLE_LOOT: {
    key: 'DOUBLE_LOOT',
    label: 'Double Loot & Reagents',
    description: '2x Crafting material quantities and bonus loot rolls.',
  },
  SWIFTNESS: {
    key: 'SWIFTNESS',
    label: 'Divine Swiftness',
    description: '2x Vital regeneration and zero movement stamina cost.',
  },
};

export class BoonManager {
  private static globalBoons = new Map<BoonKey, ActiveBoon>();
  private static playerBoons = new Map<number, Map<BoonKey, ActiveBoon>>();

  public static grantGlobalBoon(
    key: BoonKey,
    durationMinutes: number,
    grantedBy: string,
    world?: World,
  ): ActiveBoon {
    const expiresAt = Date.now() + Math.max(1, durationMinutes) * 60_000;
    const entry: ActiveBoon = { key, expiresAt, grantedBy };
    this.globalBoons.set(key, entry);

    if (world) {
      const def = BOON_CATALOG[key];
      for (const p of world.players.values()) {
        p.session.sendLine(
          `\r\n{Y*** [DIVINE BESTOWAL] ${grantedBy} has blessed the entire realm with ${def.label.toUpperCase()} for ${durationMinutes} minute(s)! ***{x`,
        );
      }
    }
    return entry;
  }

  public static grantPlayerBoon(
    player: LivePlayer,
    key: BoonKey,
    durationMinutes: number,
    grantedBy: string,
  ): ActiveBoon {
    const expiresAt = Date.now() + Math.max(1, durationMinutes) * 60_000;
    const entry: ActiveBoon = { key, expiresAt, grantedBy };
    const map = this.playerBoons.get(player.characterId) ?? new Map<BoonKey, ActiveBoon>();
    map.set(key, entry);
    this.playerBoons.set(player.characterId, map);

    const def = BOON_CATALOG[key];
    player.session.sendLine(
      `\r\n{Y*** [DIVINE BESTOWAL] ${grantedBy} has blessed you with ${def.label.toUpperCase()} for ${durationMinutes} minute(s)! ***{x`,
    );
    return entry;
  }

  public static clearAllBoons(targetCharacterId?: number): void {
    if (targetCharacterId === undefined) {
      this.globalBoons.clear();
    } else {
      this.playerBoons.delete(targetCharacterId);
    }
  }

  public static hasBoon(player: LivePlayer, key: BoonKey): boolean {
    const now = Date.now();
    const g = this.globalBoons.get(key);
    if (g) {
      if (g.expiresAt > now) return true;
      this.globalBoons.delete(key);
    }

    const pMap = this.playerBoons.get(player.characterId);
    const p = pMap?.get(key);
    if (p) {
      if (p.expiresAt > now) return true;
      pMap!.delete(key);
    }

    return false;
  }

  public static getActiveBoonsForPlayer(
    player: LivePlayer,
  ): Array<ActiveBoon & { scope: 'REALM' | 'PERSONAL' }> {
    const now = Date.now();
    const results: Array<ActiveBoon & { scope: 'REALM' | 'PERSONAL' }> = [];

    for (const [k, b] of this.globalBoons.entries()) {
      if (b.expiresAt <= now) {
        this.globalBoons.delete(k);
      } else {
        results.push({ ...b, scope: 'REALM' });
      }
    }

    const pMap = this.playerBoons.get(player.characterId);
    if (pMap) {
      for (const [k, b] of pMap.entries()) {
        if (b.expiresAt <= now) {
          pMap.delete(k);
        } else {
          results.push({ ...b, scope: 'PERSONAL' });
        }
      }
    }

    return results;
  }
}
