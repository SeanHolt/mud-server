import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { mobTemplates } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { MobTemplate } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export function parseShopConfigFromFlags(aiFlags: string[]): {
  isShopkeeper: boolean;
  stockItemIds: number[];
  buyPct: number;
  sellPct: number;
  openHour: number | null;
  closeHour: number | null;
} {
  let buyPct = 100;
  let sellPct = 50;
  let openHour: number | null = null;
  let closeHour: number | null = null;
  const stockItemIds: number[] = [];

  for (const flag of aiFlags) {
    if (flag.startsWith('SHOP_BUY_')) {
      const n = Number.parseInt(flag.slice(9), 10);
      if (!Number.isNaN(n) && n >= 10) buyPct = n;
    } else if (flag.startsWith('SHOP_SELL_')) {
      const n = Number.parseInt(flag.slice(10), 10);
      if (!Number.isNaN(n) && n >= 5) sellPct = n;
    } else if (flag.startsWith('SHOP_HOURS_')) {
      const [, oStr, cStr] = flag.split('_');
      const o = Number.parseInt(oStr ?? '', 10);
      const c = Number.parseInt(cStr ?? '', 10);
      if (!Number.isNaN(o) && !Number.isNaN(c)) {
        openHour = Math.max(0, Math.min(23, o));
        closeHour = Math.max(0, Math.min(23, c));
      }
    } else if (flag.startsWith('SHOP_')) {
      const id = Number.parseInt(flag.slice(5), 10);
      if (!Number.isNaN(id)) stockItemIds.push(id);
    }
  }

  return {
    isShopkeeper: aiFlags.includes('SHOPKEEPER'),
    stockItemIds,
    buyPct,
    sellPct,
    openHour,
    closeHour,
  };
}

export class ShopEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private mob: MobTemplate,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Shopkeeper Editor [Mob #${this.mob.id} - ${this.mob.shortDesc}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'MOB',
      targetId: this.mob.id,
      snapshot: structuredClone({ ...this.mob }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(mobTemplates).set({ aiFlags: this.mob.aiFlags }).where(eq(mobTemplates.id, this.mob.id));
    this.router.world.onMobPrototypeUpdated(this.mob);
  }

  protected getEntries(): MenuEntry[] {
    const cfg = parseShopConfigFromFlags(this.mob.aiFlags);
    const stockSummary =
      cfg.stockItemIds.length > 0
        ? cfg.stockItemIds
            .map((id) => {
              const it = this.router.world.itemPrototypes.get(id);
              const val = typeof it?.properties.value === 'number' ? it.properties.value : 10;
              const effPrice = Math.max(1, Math.round(val * (cfg.buyPct / 100)));
              return `#${id} ${it?.shortDesc ?? 'Unknown'} (${effPrice}g)`;
            })
            .join(', ')
        : 'Empty';

    return [
      {
        key: '1',
        label: 'Shopkeeper Active',
        valuePreview: () => (cfg.isShopkeeper ? '{GENABLED{x' : '{RDISABLED{x'),
        onSelect: () => {
          if (this.mob.aiFlags.includes('SHOPKEEPER')) {
            this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== 'SHOPKEEPER');
          } else {
            this.mob.aiFlags.push('SHOPKEEPER');
          }
          return this.saveToDatabase().then(() => this.enter(this.player.session));
        },
      },
      {
        key: '2',
        label: 'Buy Price Rate %',
        valuePreview: () => `${cfg.buyPct}% of base item value`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter player buy rate % (e.g. 100 = normal, 125 = +25% markup)',
            (v) => {
              const pct = Number.parseInt(v, 10);
              if (Number.isNaN(pct) || pct < 10 || pct > 500) return;
              this.mob.aiFlags = this.mob.aiFlags.filter((f) => !f.startsWith('SHOP_BUY_'));
              if (pct !== 100) this.mob.aiFlags.push(`SHOP_BUY_${pct}`);
            },
          ),
      },
      {
        key: '3',
        label: 'Sell Payout Rate %',
        valuePreview: () => `${cfg.sellPct}% of base item value`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter merchant sell payout % (e.g. 50 = standard half value)',
            (v) => {
              const pct = Number.parseInt(v, 10);
              if (Number.isNaN(pct) || pct < 5 || pct > 100) return;
              this.mob.aiFlags = this.mob.aiFlags.filter((f) => !f.startsWith('SHOP_SELL_'));
              if (pct !== 50) this.mob.aiFlags.push(`SHOP_SELL_${pct}`);
            },
          ),
      },
      {
        key: '4',
        label: 'Operating Hours',
        valuePreview: () =>
          cfg.openHour !== null && cfg.closeHour !== null
            ? `${String(cfg.openHour).padStart(2, '0')}:00 - ${String(cfg.closeHour).padStart(2, '0')}:00`
            : '24/7 (Always Open)',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<openHour 0-23> <closeHour 0-23>" or "always" (e.g. 6 22)',
            (v) => {
              this.mob.aiFlags = this.mob.aiFlags.filter((f) => !f.startsWith('SHOP_HOURS_'));
              if (v.trim().toLowerCase() === 'always') return;
              const [oRaw, cRaw] = v.split(/\s+/);
              const o = Number.parseInt(oRaw ?? '', 10);
              const c = Number.parseInt(cRaw ?? '', 10);
              if (!Number.isNaN(o) && !Number.isNaN(c) && o >= 0 && o <= 23 && c >= 0 && c <= 23) {
                this.mob.aiFlags.push(`SHOP_HOURS_${o}_${c}`);
              }
            },
          ),
      },
      {
        key: '5',
        label: 'Add Item to Stock',
        valuePreview: () => stockSummary,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter item template ID(s) to add (e.g. 1 2 5)', (v) => {
            for (const token of v.split(/\s+/)) {
              const id = Number.parseInt(token, 10);
              if (Number.isNaN(id) || !this.router.world.itemPrototypes.has(id)) {
                this.player.session.sendLine(`{RItem #${token} does not exist.{x`);
                continue;
              }
              const tag = `SHOP_${id}`;
              if (!this.mob.aiFlags.includes(tag)) this.mob.aiFlags.push(tag);
            }
            if (!this.mob.aiFlags.includes('SHOPKEEPER')) this.mob.aiFlags.push('SHOPKEEPER');
          }),
      },
      {
        key: '6',
        label: 'Remove Item from Stock',
        valuePreview: () => 'Remove item ID(s) from shop',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter item template ID(s) to remove', (v) => {
            for (const token of v.split(/\s+/)) {
              const id = Number.parseInt(token, 10);
              if (!Number.isNaN(id)) {
                this.mob.aiFlags = this.mob.aiFlags.filter((f) => f !== `SHOP_${id}`);
              }
            }
          }),
      },
    ];
  }
}
