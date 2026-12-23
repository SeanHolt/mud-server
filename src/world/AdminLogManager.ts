import { appendFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { LivePlayer } from './Entities.js';
import type { World } from './World.js';

export type AdminLogCategory = 'SYSTEM' | 'COMBAT' | 'BOSS' | 'ECONOMY' | 'PROGRESSION' | 'SECURITY' | 'AI';

export interface AdminLogEntry {
  id: number;
  timestamp: number;
  category: AdminLogCategory;
  message: string;
}

const MAX_ADMIN_LOG_HISTORY = 200;
const LOGS_DIR = join(process.cwd(), 'logs');

const ANSI_CATEGORY_COLORS: Record<AdminLogCategory, string> = {
  SYSTEM: '\x1b[36m', // Cyan
  COMBAT: '\x1b[31m', // Red
  BOSS: '\x1b[35m', // Magenta
  ECONOMY: '\x1b[33m', // Yellow
  PROGRESSION: '\x1b[32m', // Green
  SECURITY: '\x1b[94m', // Bright Blue
  AI: '\x1b[90m', // Gray
};
const ANSI_RESET = '\x1b[0m';

function stripMudColors(text: string): string {
  return text.replace(/\{[a-zA-Z]/g, '');
}

export class AdminLogManager {
  private static history: AdminLogEntry[] = [];
  private static nextId = 1;
  private static fileLoggingEnabled = process.env.NODE_ENV !== 'test' && !process.env.VITEST;

  public static setFileLoggingEnabled(enabled: boolean): void {
    this.fileLoggingEnabled = enabled;
  }

  private static writeToConsoleAndDisk(entry: AdminLogEntry): void {
    const iso = new Date(entry.timestamp).toISOString();
    const dateStamp = iso.slice(0, 10); // YYYY-MM-DD
    const timeStamp = iso.replace('T', ' ').slice(0, 19); // YYYY-MM-DD HH:MM:SS
    const cleanMsg = stripMudColors(entry.message);

    if (this.fileLoggingEnabled) {
      const color = ANSI_CATEGORY_COLORS[entry.category] ?? '';
      console.log(`${color}[${timeStamp}] [${entry.category}]${ANSI_RESET} ${cleanMsg}`);

      try {
        if (!existsSync(LOGS_DIR)) {
          mkdirSync(LOGS_DIR, { recursive: true });
        }
        const dailyLogPath = join(LOGS_DIR, `server-${dateStamp}.log`);
        appendFileSync(dailyLogPath, `[${timeStamp}] [${entry.category}] ${cleanMsg}\n`, 'utf8');
      } catch (err) {
        console.error('[AdminLogManager] Failed to write log file:', err);
      }
    }
  }

  /**
   * Records an event in the rolling admin log buffer, writes it to the server console
   * and daily log file (`logs/server-YYYY-MM-DD.log`), and broadcasts live to subscribed staff.
   */
  public static log(world: World | undefined, category: AdminLogCategory, message: string): AdminLogEntry {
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

    this.writeToConsoleAndDisk(entry);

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
    return player.role === 'ADMIN' || player.role === 'BUILDER';
  }

  public static isEnabled(player: LivePlayer): boolean {
    return player.flags['adminlog_enabled'] === true;
  }

  public static setEnabled(player: LivePlayer, enabled: boolean): void {
    player.flags['adminlog_enabled'] = enabled;
  }

  public static getMutedCategories(player: LivePlayer): Set<AdminLogCategory> {
    const raw = player.flags['adminlog_muted'];
    if (!Array.isArray(raw)) return new Set();
    return new Set(raw.filter((c): c is AdminLogCategory => typeof c === 'string'));
  }

  public static isSubscribed(player: LivePlayer, category: AdminLogCategory): boolean {
    if (!this.isEnabled(player)) return false;
    return !this.getMutedCategories(player).has(category);
  }

  public static toggleCategoryMute(player: LivePlayer, category: AdminLogCategory): boolean {
    const muted = this.getMutedCategories(player);
    let nowMuted: boolean;
    if (muted.has(category)) {
      muted.delete(category);
      nowMuted = false;
    } else {
      muted.add(category);
      nowMuted = true;
    }
    player.flags['adminlog_muted'] = Array.from(muted);
    return nowMuted;
  }

  public static getRecent(limit = 25, categoryFilter?: AdminLogCategory): AdminLogEntry[] {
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
