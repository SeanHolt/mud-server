import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { dungeonTemplates } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { DungeonTemplate } from '../world/World.js';
import type { SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

export class DungeonEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private dungeon: DungeonTemplate,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Dungeon & Raid Editor [#${this.dungeon.id}: ${this.dungeon.name}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'DUNGEON',
      targetId: this.dungeon.id,
      snapshot: structuredClone({ ...this.dungeon }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(dungeonTemplates)
      .set({
        name: this.dungeon.name,
        dungeonType: this.dungeon.dungeonType,
        minLevel: this.dungeon.minLevel,
        maxLevel: this.dungeon.maxLevel,
        maxPlayers: this.dungeon.maxPlayers,
        scaleToParty: this.dungeon.scaleToParty,
        generationMode: this.dungeon.generationMode,
        roomCount: this.dungeon.roomCount,
        startRoomId: this.dungeon.startRoomId,
        endRoomId: this.dungeon.endRoomId,
        trashMobIds: this.dungeon.trashMobIds,
        bossMobId: this.dungeon.bossMobId,
        cooldownMinutes: this.dungeon.cooldownMinutes,
      })
      .where(eq(dungeonTemplates.id, this.dungeon.id));

    this.router.world.dungeonPrototypes.set(this.dungeon.id, this.dungeon);
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Instance Name',
        valuePreview: () => this.dungeon.name,
        onSelect: () =>
          this.promptValue(this.player.session, 'Dungeon / Raid Name', (v) => {
            this.dungeon.name = v.trim();
          }),
      },
      {
        key: '2',
        label: 'Category Type',
        valuePreview: () => this.dungeon.dungeonType,
        onSelect: async () => {
          this.dungeon.dungeonType = this.dungeon.dungeonType === 'DUNGEON' ? 'RAID' : 'DUNGEON';
          await this.saveToDatabase();
          this.enter(this.player.session);
        },
      },
      {
        key: '3',
        label: 'Level Range',
        valuePreview: () => `Lvl ${this.dungeon.minLevel} - ${this.dungeon.maxLevel}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<minLevel> <maxLevel>" (e.g. 45 50)', (v) => {
            const [min, max] = v.split(/\s+/).map(Number);
            if (min >= 1) this.dungeon.minLevel = min;
            if (max >= this.dungeon.minLevel) this.dungeon.maxLevel = max;
          }),
      },
      {
        key: '4',
        label: 'Max Group Size',
        valuePreview: () => `${this.dungeon.maxPlayers} player(s)`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Max players allowed in group (1-25)', (v) => {
            const n = Number.parseInt(v, 10);
            if (n >= 1 && n <= 25) this.dungeon.maxPlayers = n;
          }),
      },
      {
        key: '5',
        label: 'Layout Mode',
        valuePreview: () => this.dungeon.generationMode,
        onSelect: async () => {
          this.dungeon.generationMode = this.dungeon.generationMode === 'DYNAMIC' ? 'HANDCRAFTED' : 'DYNAMIC';
          await this.saveToDatabase();
          this.enter(this.player.session);
        },
      },
      {
        key: '6',
        label: 'Dynamic Room Count',
        valuePreview: () =>
          `${this.dungeon.roomCount} rooms ${this.dungeon.generationMode === 'DYNAMIC' ? '{G(Active){x' : '{D(Unused in Handcrafted){x'}`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Number of rooms to generate (3-30)', (v) => {
            const n = Number.parseInt(v, 10);
            if (n >= 3 && n <= 30) this.dungeon.roomCount = n;
          }),
      },
      {
        key: '7',
        label: 'Start & End Rooms',
        valuePreview: () =>
          `Start: #${this.dungeon.startRoomId ?? 'None'} | End: #${this.dungeon.endRoomId ?? 'None'} ${this.dungeon.generationMode === 'HANDCRAFTED' ? '{G(Active){x' : '{D(Unused in Dynamic){x'}`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<startRoomId> <endRoomId>" (or "0 0" to clear)',
            (v) => {
              const [s, e] = v.split(/\s+/).map(Number);
              this.dungeon.startRoomId = s > 0 ? s : null;
              this.dungeon.endRoomId = e > 0 ? e : null;
            },
          ),
      },
      {
        key: '8',
        label: 'Trash Mob IDs',
        valuePreview: () => this.dungeon.trashMobIds.map((id) => `#${id}`).join(', ') || 'None',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter mob template IDs to toggle (e.g. 11 12 14) or "clear"',
            (v) => {
              if (v.toLowerCase() === 'clear') {
                this.dungeon.trashMobIds = [];
                return;
              }
              for (const token of v.split(/\s+/)) {
                const id = Number.parseInt(token, 10);
                if (Number.isNaN(id) || id <= 0) continue;
                if (this.dungeon.trashMobIds.includes(id)) {
                  this.dungeon.trashMobIds = this.dungeon.trashMobIds.filter((x) => x !== id);
                } else {
                  this.dungeon.trashMobIds.push(id);
                }
              }
            },
          ),
      },
      {
        key: '9',
        label: 'Final Boss Mob ID',
        valuePreview: () => {
          if (!this.dungeon.bossMobId) return 'None';
          const proto = this.router.world.mobPrototypes.get(this.dungeon.bossMobId);
          return `#${this.dungeon.bossMobId}${proto ? ` (${proto.shortDesc})` : ''}`;
        },
        onSelect: () =>
          this.promptValue(this.player.session, 'Final Boss Mob Template ID (0 for none)', (v) => {
            const id = Number.parseInt(v, 10);
            this.dungeon.bossMobId = id > 0 ? id : null;
          }),
      },
      {
        key: '10',
        label: 'Lockout Cooldown',
        valuePreview: () => `${this.dungeon.cooldownMinutes} minute(s)`,
        onSelect: () =>
          this.promptValue(this.player.session, 'Lockout cooldown in minutes (0 = none)', (v) => {
            const mins = Number.parseInt(v, 10);
            if (!Number.isNaN(mins) && mins >= 0) this.dungeon.cooldownMinutes = mins;
          }),
      },
      {
        key: '11',
        label: 'Party Level Scaling',
        valuePreview: () =>
          this.dungeon.scaleToParty ? '{GENABLED (70/30 Party Blend){x' : '{DFIXED (Template Stats){x',
        onSelect: async () => {
          this.dungeon.scaleToParty = !this.dungeon.scaleToParty;
          await this.saveToDatabase();
          this.enter(this.player.session);
        },
      },
    ];
  }
}
