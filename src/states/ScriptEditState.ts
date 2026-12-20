import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { scripts } from '../db/schema.js';
import { ScriptRunner } from '../engine/ScriptRunner.js';
import type { LivePlayer } from '../world/Entities.js';
import type { ScriptRecord } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

const VALID_TRIGGERS = [
  'ON_ENTER',
  'ON_LEAVE',
  'ON_SAY',
  'ON_FIGHT_TICK',
  'ON_DEATH',
  'ON_USE',
  'ON_EQUIP',
  'ON_REMOVE',
  'ON_RANDOM',
  'ON_HOUR',
  'ON_COMMAND',
  'ON_GIVE',
  'ON_DROP',
] as const;
const VALID_TARGETS = ['ROOM', 'MOB', 'ITEM'] as const;

export class ScriptEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private script: ScriptRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Script Editor [Script #${this.script.id}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'SCRIPT',
      targetId: this.script.id,
      snapshot: structuredClone({ ...this.script }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(scripts).set(this.script).where(eq(scripts.id, this.script.id));
    const idx = this.router.world.activeScripts.findIndex((s) => s.id === this.script.id);
    if (this.script.isActive) {
      if (idx >= 0) this.router.world.activeScripts[idx] = this.script;
      else this.router.world.activeScripts.push(this.script);
    } else if (idx >= 0) {
      this.router.world.activeScripts.splice(idx, 1);
    }
    ScriptRunner.invalidateScriptIndex();
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Script Name',
        valuePreview: () => this.script.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Script Name', (v) => {
            this.script.name = v;
          }),
      },
      {
        key: '2',
        label: 'Active Status',
        valuePreview: () => (this.script.isActive ? '{GACTIVE{x' : '{RDISABLED{x'),
        onSelect: async () => {
          this.script.isActive = !this.script.isActive;
          await this.saveToDatabase();
          this.enter(this.player.session);
        },
      },
      {
        key: '3',
        label: 'Trigger Event',
        valuePreview: () => this.script.trigger,
        onSelect: () =>
          this.promptValue(this.player.session, `Trigger (${VALID_TRIGGERS.join(' | ')})`, (v) => {
            const up = v.toUpperCase() as (typeof VALID_TRIGGERS)[number];
            if (VALID_TRIGGERS.includes(up)) this.script.trigger = up;
          }),
      },
      {
        key: '4',
        label: 'Target Entity',
        valuePreview: () => `${this.script.targetType} #${this.script.targetTemplateId}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<ROOM|MOB|ITEM> <templateId>"', (v) => {
            const [t, idStr] = v.split(/\s+/);
            const up = t?.toUpperCase() as (typeof VALID_TARGETS)[number];
            const id = Number.parseInt(idStr ?? '', 10);
            if (VALID_TARGETS.includes(up) && !Number.isNaN(id)) {
              this.script.targetType = up;
              this.script.targetTemplateId = id;
            }
          }),
      },
      {
        key: '5',
        label: 'Trigger Condition',
        valuePreview: () => this.script.condition ?? 'None',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Condition (ON_SAY keyword, ON_COMMAND verb, ON_RANDOM %, ON_HOUR 0-23, ON_GIVE itemId, or "none")',
            (v) => {
              this.script.condition = v.toLowerCase() === 'none' ? null : v;
            },
          ),
      },
      {
        key: '6',
        label: 'JavaScript Code',
        valuePreview: () => `${this.script.code.split('\n').length} line(s) — ctx.* API`,
        onSelect: () =>
          this.editMultiline(this.player.session, 'Script JavaScript Code', this.script.code, (code) => {
            this.script.code = code;
          }),
      },
    ];
  }
}
