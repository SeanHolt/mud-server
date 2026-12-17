import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { equipmentSets, type SetTierConfig } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import { formatTierSummary, syncEquipmentSetsFromWorld } from '../world/EquipmentSets.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export type EquipmentSetRow = typeof equipmentSets.$inferSelect;

export class SetEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private setRow: EquipmentSetRow,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Equipment Set Editor [Set #${this.setRow.id}: ${this.setRow.name}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'ITEM',
      targetId: this.setRow.id,
      snapshot: structuredClone({ ...this.setRow }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    this.setRow.tiers.sort((a, b) => a.piecesRequired - b.piecesRequired);
    await db
      .update(equipmentSets)
      .set({
        name: this.setRow.name,
        displayName: this.setRow.displayName,
        tiers: this.setRow.tiers,
      })
      .where(eq(equipmentSets.id, this.setRow.id));

    this.router.world.equipmentSets.set(this.setRow.name.toLowerCase(), this.setRow);
    syncEquipmentSetsFromWorld(this.router.world);
  }

  protected getEntries(): MenuEntry[] {
    const tierEntries: MenuEntry[] = this.setRow.tiers.map((tier, idx) => ({
      key: String(idx + 3),
      label: `${tier.piecesRequired}-Piece Bonus`,
      valuePreview: () => formatTierSummary(tier),
      onSelect: () =>
        this.promptValue(
          this.player.session,
          `Edit ${tier.piecesRequired}pc: "<stat> <val>" (ac, hitroll, damroll, str, dex, con, int, wis, maxHp, maxMana) or "affect <NAME>" or "delete"`,
          (v) => {
            const [k, raw] = v.split(/\s+/);
            if (!k) return;
            if (k.toLowerCase() === 'delete') {
              this.setRow.tiers.splice(idx, 1);
              return;
            }
            if (k.toLowerCase() === 'affect' && raw) {
              const aff = raw.toUpperCase();
              const list = tier.affects ?? [];
              tier.affects = list.includes(aff) ? list.filter((a) => a !== aff) : [...list, aff];
              return;
            }
            const num = Number.parseInt(raw ?? '', 10);
            const validKeys = [
              'ac',
              'hitroll',
              'damroll',
              'str',
              'dex',
              'con',
              'int',
              'wis',
              'maxHp',
              'maxMana',
            ] as const;
            type StatKey = (typeof validKeys)[number];
            if (validKeys.includes(k as StatKey) && !Number.isNaN(num)) {
              if (num === 0) delete tier[k as StatKey];
              else tier[k as StatKey] = num;
            }
          },
        ),
    }));

    return [
      {
        key: '1',
        label: 'Internal Key',
        valuePreview: () => this.setRow.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Set Key Name (e.g. DragonPower)', (v) => {
            this.router.world.equipmentSets.delete(this.setRow.name.toLowerCase());
            this.setRow.name = v.trim();
          }),
      },
      {
        key: '2',
        label: 'Display Title',
        valuePreview: () => this.setRow.displayName,
        onSelect: () =>
          this.promptValue(this.player.session, 'Colored Display Name (e.g. {RDragonPower{x)', (v) => {
            this.setRow.displayName = v.trim();
          }),
      },
      ...tierEntries,
      {
        key: 'A',
        label: 'Add Piece Tier',
        valuePreview: () => 'Add a new 2/3/4/5-piece bonus tier',
        onSelect: () =>
          this.promptValue(this.player.session, 'Pieces required for this tier (e.g. 2)', (v) => {
            const pcs = Number.parseInt(v, 10);
            if (pcs >= 2 && pcs <= 16 && !this.setRow.tiers.some((t) => t.piecesRequired === pcs)) {
              const newTier: SetTierConfig = { piecesRequired: pcs, ac: 2 };
              this.setRow.tiers.push(newTier);
            }
          }),
      },
    ];
  }
}
