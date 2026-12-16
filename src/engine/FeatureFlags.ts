import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { serverFeatures } from '../db/schema.js';

export type FeatureKey =
  | 'SCRIPTS'
  | 'MARKET'
  | 'REMORT'
  | 'CRAFTING'
  | 'HOUSING'
  | 'BOARD_MAIL'
  | 'WEATHER_CLOCK'
  | 'WEB_BUILDER'
  | 'PLAYER_COMBAT'
  | 'NEW_ACCOUNTS';

interface FeatureMeta {
  defaultEnabled: boolean;
  description: string;
}

export const FEATURE_CATALOG: Record<FeatureKey, FeatureMeta> = {
  SCRIPTS: {
    defaultEnabled: true,
    description: 'Sandboxed QuickJS custom triggers (ON_ENTER, ON_SAY, ON_USE, etc.)',
  },
  MARKET: { defaultEnabled: true, description: 'Player-run Consignment Bazaar (market, consign, collect)' },
  REMORT: { defaultEnabled: true, description: 'Level 50 Prestige / Remort ascension (remort)' },
  CRAFTING: { defaultEnabled: true, description: 'Resource gathering & item crafting (gather, craft)' },
  HOUSING: {
    defaultEnabled: true,
    description: 'Player housing purchases & storage chests (buyhouse, chest)',
  },
  BOARD_MAIL: { defaultEnabled: true, description: 'Bulletin boards & offline player mail (note, mail)' },
  WEATHER_CLOCK: {
    defaultEnabled: true,
    description: 'In-game 24-hour Day/Night cycle & dynamic weather shifts',
  },
  WEB_BUILDER: { defaultEnabled: true, description: 'Web Visual World Builder REST API (/api/builder/*)' },
  PLAYER_COMBAT: {
    defaultEnabled: true,
    description: 'Player-initiated combat & offensive spells (kill, cast)',
  },
  NEW_ACCOUNTS: { defaultEnabled: true, description: 'New player account registration at login screen' },
};

export class FeatureFlags {
  private static state = new Map<FeatureKey, boolean>();

  public static async load(): Promise<void> {
    const existingRows = await db.select().from(serverFeatures);
    const dbMap = new Map(existingRows.map((r) => [r.key as FeatureKey, r.enabled]));

    for (const [key, meta] of Object.entries(FEATURE_CATALOG) as Array<[FeatureKey, FeatureMeta]>) {
      if (!dbMap.has(key)) {
        await db.insert(serverFeatures).values({
          key,
          enabled: meta.defaultEnabled,
          description: meta.description,
          updatedBy: 'SYSTEM',
        });
        this.state.set(key, meta.defaultEnabled);
      } else {
        this.state.set(key, dbMap.get(key)!);
      }
    }
  }

  public static isEnabled(key: FeatureKey): boolean {
    // Optional .env emergency override (e.g. DISABLE_SCRIPTS=true)
    if (process.env[`DISABLE_${key}`]?.toLowerCase() === 'true') {
      return false;
    }
    return this.state.get(key) ?? FEATURE_CATALOG[key].defaultEnabled;
  }

  public static async setEnabled(key: FeatureKey, enabled: boolean, actorName: string): Promise<void> {
    this.state.set(key, enabled);
    await db
      .update(serverFeatures)
      .set({ enabled, updatedBy: actorName, updatedAt: new Date() })
      .where(eq(serverFeatures.key, key));
  }

  public static getAll(): Array<{
    key: FeatureKey;
    enabled: boolean;
    envForcedOff: boolean;
    description: string;
  }> {
    return (Object.keys(FEATURE_CATALOG) as FeatureKey[]).map((key) => ({
      key,
      enabled: this.isEnabled(key),
      envForcedOff: process.env[`DISABLE_${key}`]?.toLowerCase() === 'true',
      description: FEATURE_CATALOG[key].description,
    }));
  }
}
