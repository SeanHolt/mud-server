import { LivePlayer } from "./Entities.js";
import { World } from "./World.js";

export type AdminLogCategory =
  | "SYSTEM"
  | "COMBAT"
  | "BOSS"
  | "ECONOMY"
  | "PROGRESSION"
  | "SECURITY"
  | "AI";

export interface AdminLogEntry {
  id: number;
  timestamp: number;
  category: AdminLogCategory;
  message: string;
}

const MAX_ADMIN_LOG_HISTORY = 200;

export class AdminLogManager {
  private static history: AdminLogEntry[] = [];
  private static nextId = 1;

  /**
   * Records an event in the rolling admin log buffer and broadcasts it live
   * to any logged-in ADMIN/BUILDER who has the `[AdminLog]` channel enabled.
   */
  public static log(
    world: World | undefined,
    category: AdminLogCategory,
    message: string,
  ): AdminLogEntry {
    const entry: AdminLogEntry = {
      id: this.nextId++,
      timestamp: Date.now(),
      category,
      message,
    };

    this.history.push(entry);
    if (this.history.length > MAX_ADMIN_LOG_HISTORY) {
      this.history.shift();
    }

    if (world) {
      const timeStr = new Date(entry.timestamp).toISOString().slice(11, 19);
      const formatted = `\r\n{M[AdminLog:${category}]{x {D(${timeStr}){x ${message}`;
      for (const player of world.players.values()) {
        if (!this.canReceiveLogs(player)) continue;
        if (!this.isSubscribed(player, category)) continue;
        player.session.sendLine(formatted);
      }
    }

    return entry;
  }

  public static canReceiveLogs(player: LivePlayer): boolean {
    return player.role === "ADMIN" || player.role === "BUILDER";
  }

  public static isEnabled(player: LivePlayer): boolean {
    return player.flags["adminlog_enabled"] === true;
  }

  public static setEnabled(player: LivePlayer, enabled: boolean): void {
    player.flags["adminlog_enabled"] = enabled;
  }

  public static getMutedCategories(player: LivePlayer): Set<AdminLogCategory> {
    const raw = player.flags["adminlog_muted"];
    if (!Array.isArray(raw)) return new Set();
    return new Set(
      raw.filter((c): c is AdminLogCategory => typeof c === "string"),
    );
  }

  public static isSubscribed(
    player: LivePlayer,
    category: AdminLogCategory,
  ): boolean {
    if (!this.isEnabled(player)) return false;
    return !this.getMutedCategories(player).has(category);
  }

  public static toggleCategoryMute(
    player: LivePlayer,
    category: AdminLogCategory,
  ): boolean {
    const muted = this.getMutedCategories(player);
    let nowMuted: boolean;
    if (muted.has(category)) {
      muted.delete(category);
      nowMuted = false;
    } else {
      muted.add(category);
      nowMuted = true;
    }
    player.flags["adminlog_muted"] = Array.from(muted);
    return nowMuted;
  }

  public static getRecent(
    limit = 25,
    categoryFilter?: AdminLogCategory,
  ): AdminLogEntry[] {
    const filtered = categoryFilter
      ? this.history.filter((e) => e.category === categoryFilter)
      : this.history;
    return filtered.slice(-Math.max(1, limit));
  }

  public static clearHistory(): void {
    this.history = [];
    this.nextId = 1;
  }
}
