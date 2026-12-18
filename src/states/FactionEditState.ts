import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { type FactionRecord, factions } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class FactionEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private faction: FactionRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Faction Editor [${this.faction.factionKey}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'SCRIPT',
      targetId: this.faction.id,
      snapshot: structuredClone(this.faction),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(factions)
      .set({
        factionKey: this.faction.factionKey,
        name: this.faction.name,
        description: this.faction.description,
        rivals: this.faction.rivals,
        allies: this.faction.allies,
        defaultStanding: this.faction.defaultStanding,
      })
      .where(eq(factions.id, this.faction.id));

    for (const [k, v] of this.router.world.factions.entries()) {
      if (v.id === this.faction.id) this.router.world.factions.delete(k);
    }
    this.router.world.factions.set(this.faction.factionKey.toUpperCase(), this.faction);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Faction Key',
        valuePreview: () => this.faction.factionKey,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Faction Key (uppercase identifier, e.g. IRON_GUARD)',
            (v) => {
              const clean = v
                .trim()
                .toUpperCase()
                .replace(/[^A-Z0-9_]/g, '');
              if (clean) this.faction.factionKey = clean;
            },
          ),
      },
      {
        key: '2',
        label: 'Display Name',
        valuePreview: () => this.faction.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Faction Display Name', (v) => {
            if (v.trim()) this.faction.name = v.trim();
          }),
      },
      {
        key: '3',
        label: 'Lore Description',
        valuePreview: () => this.faction.description.slice(0, 48),
        onSelect: () =>
          this.editMultiline(
            this.player.session,
            `Faction Lore (${this.faction.name})`,
            this.faction.description,
            (t) => {
              this.faction.description = t;
            },
          ),
      },
      {
        key: '4',
        label: 'Default Standing',
        valuePreview: () => `${this.faction.defaultStanding} (-3000 Hated to +3000 Exalted)`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Default starting standing (-3000 to 3000)', (v) => {
            const num = Number.parseInt(v.trim(), 10);
            if (!Number.isNaN(num)) {
              this.faction.defaultStanding = Math.max(-3000, Math.min(3000, num));
            }
          }),
      },
      {
        key: '5',
        label: 'Rival Factions (-50%)',
        valuePreview: () => (this.faction.rivals.length > 0 ? this.faction.rivals.join(', ') : 'None'),
        onSelect: () =>
          this.promptValue(this.player.session, 'Space-separated rival faction keys (or "none")', (v) => {
            if (v.trim().toLowerCase() === 'none') {
              this.faction.rivals = [];
            } else {
              this.faction.rivals = v
                .split(/\s+/)
                .map((k) =>
                  k
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]/g, ''),
                )
                .filter((k) => Boolean(k) && k !== this.faction.factionKey);
            }
          }),
      },
      {
        key: '6',
        label: 'Allied Factions (+25%)',
        valuePreview: () => (this.faction.allies.length > 0 ? this.faction.allies.join(', ') : 'None'),
        onSelect: () =>
          this.promptValue(this.player.session, 'Space-separated allied faction keys (or "none")', (v) => {
            if (v.trim().toLowerCase() === 'none') {
              this.faction.allies = [];
            } else {
              this.faction.allies = v
                .split(/\s+/)
                .map((k) =>
                  k
                    .trim()
                    .toUpperCase()
                    .replace(/[^A-Z0-9_]/g, ''),
                )
                .filter((k) => Boolean(k) && k !== this.faction.factionKey);
            }
          }),
      },
    ];
  }
}
