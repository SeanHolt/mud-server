import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { roomTemplates } from '../db/schema.js';
import { SessionRouter } from './ConnectionState.js';
import { MenuEntry, MenuOlcState } from './MenuOlcBase.js';
import { LivePlayer } from '../world/Entities.js';
import { Room } from '../world/Room.js';
import { AuditTargetType } from '../db/AuditLogger.js';

const ROOM_FLAG_OPTIONS = ['SAFE', 'NO_MOB', 'DARK', 'INDOORS', 'INN', 'BANK', 'MARKET', 'FORGE', 'ALCHEMY', 'FOR_SALE'];

export class RoomEditState extends MenuOlcState {
  constructor(router: SessionRouter, player: LivePlayer, private room: Room) {
    super(router, player);
  }

  protected getTitle(): string {
    return `OLC Room Editor [Room #${this.room.id} - Zone #${this.room.zoneId}]`;
  }
  protected getAuditTarget(): { targetType: AuditTargetType; targetId: number; snapshot: Record<string, unknown> } {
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
    await db.update(roomTemplates).set({
      title: this.room.title,
      description: this.room.description,
      exits: this.room.exits,
      flags: this.room.flags,
    }).where(eq(roomTemplates.id, this.room.id));
  }

  protected getEntries(): MenuEntry[] {
    return [
      {
        key: '1',
        label: 'Title',
        valuePreview: () => this.room.title,
        onSelect: () => this.promptValue(this.player.session, 'New Room Title', (val) => { this.room.title = val; }),
      },
      {
        key: '2',
        label: 'Description',
        valuePreview: () => this.room.description.slice(0, 48) + (this.room.description.length > 48 ? '...' : ''),
        onSelect: () => this.editMultiline(this.player.session, 'Room Description', this.room.description, (txt) => { this.room.description = txt; }),
      },
      {
        key: '3',
        label: 'Room Flags',
        valuePreview: () => `[${this.room.flags.join(', ')}]`,
        onSelect: () => this.editFlags(
          this.player.session,
          'Room Flags',
          ROOM_FLAG_OPTIONS,
          () => this.room.flags,
          (next) => {
            // Preserve parameterized flags like PRICE_500 or GATHER_7
            const custom = this.room.flags.filter((f) => f.startsWith('PRICE_') || f.startsWith('GATHER_'));
            this.room.flags = [...next, ...custom];
          }
        ),
      },
      {
        key: '4',
        label: 'Link/Unlink Exit',
        valuePreview: () => Object.entries(this.room.exits).map(([d, e]) => `${d}->#${e.targetRoomId}`).join(', ') || 'None',
        onSelect: () => this.promptValue(this.player.session, 'Enter "<dir> <roomId|none>" (e.g. north 5)', (val) => {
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
        onSelect: () => this.promptValue(this.player.session, 'Direction to dig (north/south/east/west/up/down)', async (dirInput) => {
          const dir = dirInput.toLowerCase();
          const opposite: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east', up: 'down', down: 'up' };
          const [created] = await db.insert(roomTemplates).values({
            zoneId: this.room.zoneId,
            title: '{WAn Unfinished Room{x',
            description: 'Bare stone walls await a builder\'s touch.',
            exits: opposite[dir] ? { [opposite[dir]]: { targetRoomId: this.room.id } } : {},
            flags: [],
          }).returning();
          const newRoom = new Room(created);
          this.router.world.rooms.set(newRoom.id, newRoom);
          this.room.exits[dir] = { targetRoomId: newRoom.id };
          this.player.session.sendLine(`{GDug Room #${newRoom.id} to the ${dir}!{x`);
        }),
      },
      {
        key: '6',
        label: 'Door / Key Flags',
        valuePreview: () => 'Configure door locks & keys',
        onSelect: () => this.promptValue(this.player.session, 'Enter "<dir> <DOOR|CLOSED|LOCKED|none> [keyItemId]"', (val) => {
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
        }),
      },
      {
        key: '7',
        label: 'Gather / Price Tag',
        valuePreview: () => this.room.flags.filter((f) => f.startsWith('GATHER_') || f.startsWith('PRICE_')).join(', ') || 'None',
        onSelect: () => this.promptValue(this.player.session, 'Enter "GATHER_<itemId>" or "PRICE_<gold>" (or "none")', (val) => {
          const base = this.room.flags.filter((f) => !f.startsWith('GATHER_') && !f.startsWith('PRICE_'));
          this.room.flags = val.toLowerCase() === 'none' ? base : [...base, val.toUpperCase()];
        }),
      },
    ];
  }
}
