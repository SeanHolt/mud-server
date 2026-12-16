import { eq } from 'drizzle-orm';
import { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { roomSpawns, roomTemplates } from '../db/schema.js';
import { LivePlayer } from '../world/Entities.js';
import { Room } from '../world/Room.js';
import { SessionRouter } from './ConnectionState.js';
import { MenuEntry, MenuOlcState } from './MenuOlcBase.js';

const ROOM_FLAG_OPTIONS = [
  'SAFE',
  'NO_MOB',
  'DARK',
  'INDOORS',
  'INN',
  'BANK',
  'MARKET',
  'FORGE',
  'ALCHEMY',
  'FOR_SALE',
];

export class RoomEditState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private room: Room,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Room Editor [Room #${this.room.id} - Zone #${this.room.zoneId}]`;
  }
  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'ROOM',
      targetId: this.room.id,
      snapshot: structuredClone({
        zoneId: this.room.zoneId,
        title: this.room.title,
        description: this.room.description,
        exits: this.room.exits,
        flags: this.room.flags,
      }),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(roomTemplates)
      .set({
        title: this.room.title,
        description: this.room.description,
        exits: this.room.exits,
        flags: this.room.flags,
      })
      .where(eq(roomTemplates.id, this.room.id));
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Title',
        valuePreview: () => this.room.title,
        onSelect: () =>
          this.promptValue(this.player.session, 'New Room Title', (val) => {
            this.room.title = val;
          }),
      },
      {
        key: '2',
        label: 'Description',
        valuePreview: () =>
          this.room.description.slice(0, 48) + (this.room.description.length > 48 ? '...' : ''),
        onSelect: () =>
          this.editMultiline(this.player.session, 'Room Description', this.room.description, (txt) => {
            this.room.description = txt;
          }),
      },
      {
        key: '3',
        label: 'Room Flags',
        valuePreview: () => `[${this.room.flags.join(', ')}]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Room Flags',
            ROOM_FLAG_OPTIONS,
            () => this.room.flags,
            (next) => {
              // Preserve parameterized flags like PRICE_500 or GATHER_7
              const custom = this.room.flags.filter((f) => f.startsWith('PRICE_') || f.startsWith('GATHER_'));
              this.room.flags = [...next, ...custom];
            },
          ),
      },
      {
        key: '4',
        label: 'Link/Unlink Exit',
        valuePreview: () =>
          Object.entries(this.room.exits)
            .map(([d, e]) => `${d}->#${e.targetRoomId}`)
            .join(', ') || 'None',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<dir> <roomId|none>" (e.g. north 5)', (val) => {
            const [dir, target] = val.split(/\s+/);
            if (!dir || !target) return;
            const d = dir.toLowerCase();
            if (target.toLowerCase() === 'none') delete this.room.exits[d];
            else this.room.exits[d] = { targetRoomId: Number.parseInt(target, 10) };
          }),
      },
      {
        key: '5',
        label: 'Dig New Room',
        valuePreview: () => 'Create & link two-way room',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Direction to dig (north/south/east/west/up/down)',
            async (dirInput) => {
              const dir = dirInput.toLowerCase();
              const opposite: Record<string, string> = {
                north: 'south',
                south: 'north',
                east: 'west',
                west: 'east',
                up: 'down',
                down: 'up',
              };
              const [created] = await db
                .insert(roomTemplates)
                .values({
                  zoneId: this.room.zoneId,
                  title: '{WAn Unfinished Room{x',
                  description: "Bare stone walls await a builder's touch.",
                  exits: opposite[dir] ? { [opposite[dir]]: { targetRoomId: this.room.id } } : {},
                  flags: [],
                })
                .returning();
              const newRoom = new Room(created);
              this.router.world.rooms.set(newRoom.id, newRoom);
              this.room.exits[dir] = { targetRoomId: newRoom.id };
              this.player.session.sendLine(`{GDug Room #${newRoom.id} to the ${dir}!{x`);
            },
          ),
      },
      {
        key: '6',
        label: 'Door / Key Flags',
        valuePreview: () => 'Configure door locks & keys',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<dir> <DOOR|CLOSED|LOCKED|none> [keyItemId]"',
            (val) => {
              const [dir, flagArg, keyArg] = val.split(/\s+/);
              const exit = dir ? this.room.exits[dir.toLowerCase()] : undefined;
              if (!exit || !flagArg) return;
              if (flagArg.toLowerCase() === 'none') {
                delete exit.doorFlags;
                delete exit.keyItemId;
              } else {
                const upper = flagArg.toUpperCase();
                const cur = exit.doorFlags ?? [];
                exit.doorFlags = cur.includes(upper) ? cur.filter((f) => f !== upper) : [...cur, upper];
                if (!exit.doorFlags.includes('DOOR')) exit.doorFlags.push('DOOR');
                if (keyArg) exit.keyItemId = Number.parseInt(keyArg, 10);
              }
            },
          ),
      },
      {
        key: '7',
        label: 'Gather / Price Tag',
        valuePreview: () =>
          this.room.flags.filter((f) => f.startsWith('GATHER_') || f.startsWith('PRICE_')).join(', ') ||
          'None',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "GATHER_<itemId>" or "PRICE_<gold>" (or "none")',
            (val) => {
              const base = this.room.flags.filter((f) => !f.startsWith('GATHER_') && !f.startsWith('PRICE_'));
              this.room.flags = val.toLowerCase() === 'none' ? base : [...base, val.toUpperCase()];
            },
          ),
      },
      {
        key: '8',
        label: 'Room Spawns',
        valuePreview: () => {
          const count = Array.from(this.router.world.roomSpawns.values()).filter(
            (s) => s.roomId === this.room.id,
          ).length;
          return `${count} custom spawn point(s) — Open Sub-Menu`;
        },
        onSelect: () => {
          this.router.setState(
            this.player.session,
            new RoomSpawnSubMenuState(this.router, this.player, this.room, this),
          );
        },
      },
    ];
  }
}

class RoomSpawnSubMenuState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private room: Room,
    private parentEditor: RoomEditState,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Room Spawns [Room #${this.room.id} - ${this.room.title}]`;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'ROOM',
      targetId: this.room.id,
      snapshot: { roomId: this.room.id, spawns: this.getRoomSpawnList() },
    };
  }

  private getRoomSpawnList() {
    return Array.from(this.router.world.roomSpawns.values())
      .filter((s) => s.roomId === this.room.id)
      .sort((a, b) => a.id - b.id);
  }

  protected async saveToDatabase(): Promise<void> {
    this.router.world.rebuildSpawnIndex();
    this.router.world.resetZone(this.room.zoneId);
  }

  protected getEntries(): MenuEntry[] {
    const spawns = this.getRoomSpawnList();
    const spawnRows: MenuEntry[] = spawns.map((sp, idx) => {
      const name =
        sp.kind === 'MOB'
          ? (this.router.world.mobPrototypes.get(sp.templateId)?.shortDesc ?? `Unknown Mob #${sp.templateId}`)
          : (this.router.world.itemPrototypes.get(sp.templateId)?.shortDesc ??
            `Unknown Item #${sp.templateId}`);
      const wText = sp.maxWorld != null ? `WorldMax: ${sp.maxWorld}` : 'WorldMax: Unlimited';
      return {
        key: String(idx + 1),
        label: `[${sp.kind}] #${sp.templateId} ${name}`,
        valuePreview: () => `RoomMax: ${sp.maxRoom}, ${wText} (Select to edit limits)`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            `Edit #${idx + 1} limits "<maxRoom> <maxWorld|unlimited>" (e.g. 2 10)`,
            async (val) => {
              const [rmRaw, wRaw] = val.split(/\s+/);
              const maxRoom = Math.max(1, Number.parseInt(rmRaw ?? '1', 10) || 1);
              const maxWorld =
                !wRaw || wRaw.toLowerCase() === 'unlimited' || wRaw.toLowerCase() === 'none'
                  ? null
                  : Math.max(1, Number.parseInt(wRaw, 10) || 1);
              await db.update(roomSpawns).set({ maxRoom, maxWorld }).where(eq(roomSpawns.id, sp.id));
              sp.maxRoom = maxRoom;
              sp.maxWorld = maxWorld;
              this.router.world.rebuildSpawnIndex();
              this.player.session.sendLine(`{GUpdated spawn #${idx + 1} limits.{x`);
            },
          ),
      };
    });

    return [
      ...spawnRows,
      {
        key: 'A',
        label: 'Add Spawn Point',
        valuePreview: () => 'Add a mob or item spawn to this room',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<mob|item> <templateId> [maxRoom] [maxWorld|unlimited]" (e.g. mob 12 2 10)',
            async (val) => {
              const [kindRaw, idRaw, rmRaw, wRaw] = val.split(/\s+/);
              const kind = (kindRaw || '').toUpperCase();
              const templateId = Number.parseInt(idRaw ?? '', 10);
              if ((kind !== 'MOB' && kind !== 'ITEM') || Number.isNaN(templateId)) {
                this.player.session.sendLine('{RInvalid format. Example: mob 12 2 10{x');
                return;
              }
              const exists =
                kind === 'MOB'
                  ? this.router.world.mobPrototypes.has(templateId)
                  : this.router.world.itemPrototypes.has(templateId);
              if (!exists) {
                this.player.session.sendLine(`{R${kind} template #${templateId} does not exist.{x`);
                return;
              }
              const maxRoom = Math.max(1, Number.parseInt(rmRaw ?? '1', 10) || 1);
              const maxWorld =
                !wRaw || wRaw.toLowerCase() === 'unlimited' || wRaw.toLowerCase() === 'none'
                  ? null
                  : Math.max(1, Number.parseInt(wRaw, 10) || 1);

              const [created] = await db
                .insert(roomSpawns)
                .values({ roomId: this.room.id, kind, templateId, maxRoom, maxWorld })
                .returning();
              this.router.world.roomSpawns.set(created.id, created);
              this.router.world.rebuildSpawnIndex();
              this.router.world.resetZone(this.room.zoneId);
              this.player.session.sendLine(
                `{GAdded ${kind} #${templateId} spawn point to Room #${this.room.id}.{x`,
              );
            },
          ),
      },
      {
        key: 'D',
        label: 'Delete Spawn Point',
        valuePreview: () => 'Remove a spawn point by number',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter spawn number to delete (e.g. 1)', async (val) => {
            const idx = Number.parseInt(val, 10) - 1;
            const target = this.getRoomSpawnList()[idx];
            if (!target) {
              this.player.session.sendLine('{RInvalid spawn number.{x');
              return;
            }
            await db.delete(roomSpawns).where(eq(roomSpawns.id, target.id));
            this.router.world.roomSpawns.delete(target.id);
            this.router.world.rebuildSpawnIndex();
            this.player.session.sendLine(`{YDeleted spawn #${idx + 1} from Room #${this.room.id}.{x`);
          }),
      },
      {
        key: 'B',
        label: 'Back to Room Menu',
        valuePreview: () => `Return to Room #${this.room.id} editor`,
        onSelect: () => {
          this.router.world.rebuildSpawnIndex();
          this.router.setState(this.player.session, this.parentEditor);
        },
      },
    ];
  }
}
