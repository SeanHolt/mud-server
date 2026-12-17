import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { quests } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { QuestRecord } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class QuestEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private quest: QuestRecord,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Quest Editor [Quest #${this.quest.id}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'QUEST',
      targetId: this.quest.id,
      snapshot: structuredClone({ ...this.quest }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db.update(quests).set(this.quest).where(eq(quests.id, this.quest.id));
    this.router.world.quests.set(this.quest.id, this.quest);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Quest Name',
        valuePreview: () => this.quest.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Quest Name', (v) => {
            this.quest.name = v;
          }),
      },
      {
        key: '2',
        label: 'Giver Mob ID',
        valuePreview: () => `#${this.quest.giverMobId}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Giver Mob Template ID', (v) => {
            const id = Number.parseInt(v, 10);
            if (id > 0) this.quest.giverMobId = id;
          }),
      },
      {
        key: '3',
        label: 'Min Level',
        valuePreview: () => `Level ${this.quest.minLevel}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Minimum Level', (v) => {
            const lvl = Number.parseInt(v, 10);
            if (lvl >= 1) this.quest.minLevel = lvl;
          }),
      },
      {
        key: '4',
        label: 'Type & Objective',
        valuePreview: () =>
          `${this.quest.questType} -> Target #${this.quest.targetId} (x${this.quest.targetCount})`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<KILL_MOB|COLLECT_ITEM|VISIT_ROOM> <targetId> <count>"',
            (v) => {
              const [t, idStr, cntStr] = v.split(/\s+/);
              const upper = t?.toUpperCase() as QuestRecord['questType'];
              if (['KILL_MOB', 'COLLECT_ITEM', 'VISIT_ROOM'].includes(upper)) this.quest.questType = upper;
              const tid = Number.parseInt(idStr ?? '', 10);
              const cnt = Number.parseInt(cntStr ?? '', 10);
              if (!Number.isNaN(tid)) this.quest.targetId = tid;
              if (cnt >= 1) this.quest.targetCount = cnt;
            },
          ),
      },
      {
        key: '5',
        label: 'Intro Text',
        valuePreview: () => this.quest.introText.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Quest Intro Text', this.quest.introText, (t) => {
            this.quest.introText = t;
          }),
      },
      {
        key: '6',
        label: 'Progress Text',
        valuePreview: () => this.quest.progressText.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Quest Progress Text', this.quest.progressText, (t) => {
            this.quest.progressText = t;
          }),
      },
      {
        key: '7',
        label: 'Complete Text',
        valuePreview: () => this.quest.completeText.slice(0, 44),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Quest Completion Text', this.quest.completeText, (t) => {
            this.quest.completeText = t;
          }),
      },
      {
        key: '8',
        label: 'Rewards',
        valuePreview: () =>
          `${this.quest.expReward} XP, ${this.quest.goldReward}g, Item #${this.quest.itemRewardId ?? 'None'}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<exp> <gold> [itemTemplateId|0]"', (v) => {
            const [xp, gp, it] = v.split(/\s+/).map(Number);
            if (!Number.isNaN(xp)) this.quest.expReward = Math.max(0, xp);
            if (!Number.isNaN(gp)) this.quest.goldReward = Math.max(0, gp);
            if (!Number.isNaN(it)) this.quest.itemRewardId = it > 0 ? it : null;
          }),
      },
    ];
  }
}
