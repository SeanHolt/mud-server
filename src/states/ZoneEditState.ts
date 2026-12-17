import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { zones } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { ZoneRecord } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class ZoneEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private zone: ZoneRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Zone Editor [Zone #${this.zone.id}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'ZONE',
      targetId: this.zone.id,
      snapshot: structuredClone({ ...this.zone }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(zones).set(this.zone).where(eq(zones.id, this.zone.id));
    this.router.world.zones.set(this.zone.id, this.zone);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Zone Name',
        valuePreview: () => this.zone.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Zone Name', (v) => {
            this.zone.name = v;
          }),
      },
      {
        key: '2',
        label: 'Level Range',
        valuePreview: () => `${this.zone.minLevel} - ${this.zone.maxLevel}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<minLevel> <maxLevel>" (e.g. 1 15)', (v) => {
            const [min, max] = v.split(/\s+/).map(Number);
            if (min > 0) this.zone.minLevel = min;
            if (max >= this.zone.minLevel) this.zone.maxLevel = max;
          }),
      },
      {
        key: '3',
        label: 'Reset Interval',
        valuePreview: () => `${this.zone.resetIntervalMinutes} minutes`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Reset interval in minutes (1-120)', (v) => {
            const mins = Number.parseInt(v, 10);
            if (mins >= 1 && mins <= 120) this.zone.resetIntervalMinutes = mins;
          }),
      },
    ];
  }
}
