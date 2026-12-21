import { eq } from 'drizzle-orm';
import type { AuditTargetType } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { type RoomSpawnMobLoad, type RoomSpawnRecord, roomSpawns, roomTemplates } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import { DOOR_FLAG_KEYS, isScriptTag, normalizeScriptTag, ROOM_FLAG_KEYS } from '../world/FlagCatalog.js';
import { Room } from '../world/Room.js';
import type { ConnectionState, SessionRouter } from './ConnectionState.js';
import { type MenuEntry, MenuOlcState } from './MenuOlcBase.js';

const ROOM_FLAG_OPTIONS = [...ROOM_FLAG_KEYS];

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
        valuePreview: () => `[${this.room.flags.filter((f) => !isScriptTag(f)).join(', ')}]`,
        onSelect: () =>
          this.editFlags(
            this.player.session,
            'Room Flags',
            ROOM_FLAG_OPTIONS,
            () => this.room.flags.filter((f) => !isScriptTag(f)),
            (next) => {
              const preserved = this.room.flags.filter(
                (f) => f.startsWith('PRICE_') || f.startsWith('GATHER_') || isScriptTag(f),
              );
              this.room.flags = [...next, ...preserved];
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
            else
              this.room.exits[d] = {
                targetRoomId: Number.parseInt(target, 10),
              };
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
            `Enter "<dir> <${DOOR_FLAG_KEYS.join('|')}|none> [keyItemId]"`,
            (val) => {
              const [dir, flagArg, keyArg] = val.split(/\s+/);
              const exit = dir ? this.room.exits[dir.toLowerCase()] : undefined;
              if (!exit || !flagArg) return;
              if (flagArg.toLowerCase() === 'none') {
                delete exit.doorFlags;
                delete exit.keyItemId;
              } else {
                const upper = flagArg.toUpperCase();
                if (!DOOR_FLAG_KEYS.includes(upper)) {
                  this.player.session.sendLine(
                    `{RInvalid door flag '${upper}'. Valid: ${DOOR_FLAG_KEYS.join(', ')}{x`,
                  );
                  return;
                }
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
      {
        key: '9',
        label: 'Script Tags (TAG_*)',
        valuePreview: () => `[${this.room.flags.filter(isScriptTag).join(', ') || 'None'}]`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter dynamic script tag to toggle (e.g. ALTAR_LIT -> TAG_ALTAR_LIT, or "clear")',
            (v) => {
              if (v.trim().toLowerCase() === 'clear') {
                this.room.flags = this.room.flags.filter((f) => !isScriptTag(f));
                return;
              }
              const tag = normalizeScriptTag(v);
              if (!tag) return;
              if (this.room.flags.includes(tag)) {
                this.room.flags = this.room.flags.filter((f) => f !== tag);
              } else {
                this.room.flags.push(tag);
              }
            },
          ),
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
  protected override getParentState(): ConnectionState | null {
    return this.parentEditor;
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

  private getRoomSpawnList(): RoomSpawnRecord[] {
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
      const wText = sp.maxWorld != null ? `ZoneMax: ${sp.maxWorld}` : 'ZoneMax: Unlimited';
      const chanceText = `${sp.loadChance ?? 100}%`;
      const gearText =
        sp.kind === 'MOB' && (sp.mobLoads?.length ?? 0) > 0
          ? ` | Gear/Inv: ${sp.mobLoads.length} item(s)`
          : '';
      return {
        key: String(idx + 1),
        label: `[${sp.kind}] #${sp.templateId} ${name}`,
        valuePreview: () => `RoomMax: ${sp.maxRoom}, ${wText}, Load: ${chanceText}${gearText}`,
        onSelect: () => {
          if (sp.kind === 'MOB') {
            this.router.setState(
              this.player.session,
              new MobSpawnGearSubMenuState(this.router, this.player, this.room, sp, this),
            );
            return;
          }
          this.promptValue(
            this.player.session,
            `Edit Ground Item #${idx + 1} "<maxRoom> <maxZone|unlimited> [loadChance%]"`,
            async (val) => {
              const [rmRaw, wRaw, chRaw] = val.split(/\s+/);
              const maxRoom = Math.max(1, Number.parseInt(rmRaw ?? '1', 10) || 1);
              const maxWorld =
                !wRaw || wRaw.toLowerCase() === 'unlimited' || wRaw.toLowerCase() === 'none'
                  ? null
                  : Math.max(1, Number.parseInt(wRaw, 10) || 1);
              const loadChance = chRaw
                ? Math.min(100, Math.max(1, Number.parseInt(chRaw, 10) || 100))
                : (sp.loadChance ?? 100);
              await db
                .update(roomSpawns)
                .set({ maxRoom, maxWorld, loadChance })
                .where(eq(roomSpawns.id, sp.id));
              sp.maxRoom = maxRoom;
              sp.maxWorld = maxWorld;
              sp.loadChance = loadChance;
              this.router.world.rebuildSpawnIndex();
              this.player.session.sendLine(
                `{GUpdated ground item spawn #${idx + 1} (Load: ${loadChance}%).{x`,
              );
            },
          );
        },
      };
    });
    return [
      ...spawnRows,
      {
        key: 'A',
        label: 'Add Mob or Ground Item Spawn',
        valuePreview: () => 'Select a spawn # above to attach equipped/inv items to a mob',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<mob|item> <templateId> [maxRoom] [maxZone|unlimited] [loadChance%]" (e.g. mob 12 2 10 100)',
            async (val) => {
              const [kindRaw, idRaw, rmRaw, wRaw, chRaw] = val.split(/\s+/);
              const kind = (kindRaw || '').toUpperCase();
              const templateId = Number.parseInt(idRaw ?? '', 10);
              if ((kind !== 'MOB' && kind !== 'ITEM') || Number.isNaN(templateId)) {
                this.player.session.sendLine('{RInvalid format. Example: mob 12 2 10 100{x');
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
              const loadChance = chRaw ? Math.min(100, Math.max(1, Number.parseInt(chRaw, 10) || 100)) : 100;

              const [created] = await db
                .insert(roomSpawns)
                .values({
                  roomId: this.room.id,
                  kind,
                  templateId,
                  maxRoom,
                  maxWorld,
                  loadChance,
                  mobLoads: [],
                })
                .returning();
              this.router.world.roomSpawns.set(created.id, created);
              this.router.world.rebuildSpawnIndex();
              this.router.world.resetZone(this.room.zoneId);
              this.player.session.sendLine(
                `{GAdded ${kind} #${templateId} spawn point to Room #${this.room.id} (Load: ${loadChance}%).{x`,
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
class MobSpawnGearSubMenuState extends MenuOlcState {
  constructor(
    router: SessionRouter,
    player: LivePlayer,
    private room: Room,
    private spawn: RoomSpawnRecord,
    private parentSubMenu: RoomSpawnSubMenuState,
  ) {
    super(router, player);
  }

  protected getTitle(): string {
    const mobName =
      this.router.world.mobPrototypes.get(this.spawn.templateId)?.shortDesc ??
      `Mob #${this.spawn.templateId}`;
    return `Mob Spawn & Item Loads [Room #${this.room.id} -> ${mobName}]`;
  }
  protected override getParentState(): ConnectionState | null {
    return this.parentSubMenu;
  }

  protected getAuditTarget(): {
    targetType: AuditTargetType;
    targetId: number;
    snapshot: Record<string, unknown>;
  } {
    return {
      targetType: 'ROOM',
      targetId: this.room.id,
      snapshot: structuredClone(this.spawn),
    };
  }

  protected async saveToDatabase(): Promise<void> {
    await db
      .update(roomSpawns)
      .set({
        maxRoom: this.spawn.maxRoom,
        maxWorld: this.spawn.maxWorld,
        loadChance: this.spawn.loadChance,
        mobLoads: this.spawn.mobLoads,
      })
      .where(eq(roomSpawns.id, this.spawn.id));
    this.router.world.rebuildSpawnIndex();
  }

  protected getEntries(): MenuEntry[] {
    const loads = this.spawn.mobLoads ?? [];
    const loadEntries: MenuEntry[] = loads.map((entry, idx) => {
      const itemName =
        this.router.world.itemPrototypes.get(entry.itemTemplateId)?.shortDesc ??
        `Item #${entry.itemTemplateId}`;
      return {
        key: String(idx + 1),
        label: `[${entry.location}] #${entry.itemTemplateId} ${itemName}`,
        valuePreview: () => `Load Rate: ${entry.loadChance}% (Select to edit)`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            `Edit #${idx + 1} "<equip|inv> <loadChance 1-100>" (e.g. equip 15)`,
            async (val) => {
              const [locRaw, chRaw] = val.split(/\s+/);
              const loc = (locRaw || '').toUpperCase();
              if (loc === 'EQUIP' || loc === 'INV' || loc === 'INVENTORY') {
                entry.location = loc === 'EQUIP' ? 'EQUIP' : 'INVENTORY';
              }
              const pct = Number.parseInt(chRaw ?? '', 10);
              if (!Number.isNaN(pct)) {
                entry.loadChance = Math.min(100, Math.max(1, pct));
              }
              await this.saveToDatabase();
              this.player.session.sendLine(
                `{GUpdated item load #${idx + 1}: [${entry.location}] ${entry.loadChance}%.{x`,
              );
            },
          ),
      };
    });

    return [
      ...loadEntries,
      {
        key: 'L',
        label: 'Mob Spawn Counts & Rate',
        valuePreview: () =>
          `RoomMax: ${this.spawn.maxRoom}, ZoneMax: ${this.spawn.maxWorld ?? 'Unlimited'}, SpawnRate: ${this.spawn.loadChance ?? 100}%`,
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<maxRoom> <maxZone|unlimited> [spawnChance%]" (e.g. 2 10 100)',
            async (val) => {
              const [rmRaw, wRaw, chRaw] = val.split(/\s+/);
              this.spawn.maxRoom = Math.max(1, Number.parseInt(rmRaw ?? '1', 10) || 1);
              this.spawn.maxWorld =
                !wRaw || wRaw.toLowerCase() === 'unlimited' || wRaw.toLowerCase() === 'none'
                  ? null
                  : Math.max(1, Number.parseInt(wRaw, 10) || 1);
              if (chRaw) {
                this.spawn.loadChance = Math.min(100, Math.max(1, Number.parseInt(chRaw, 10) || 100));
              }
              await this.saveToDatabase();
              this.player.session.sendLine('{GUpdated mob spawn counts & rate.{x');
            },
          ),
      },
      {
        key: 'E',
        label: 'Load Equipped Item on Mob',
        valuePreview: () => 'Add equipped item with optional rare-load %',
        onSelect: () =>
          this.promptValue(
            this.player.session,
            'Enter "<itemId> [loadChance%]" (e.g. 357 15)',
            async (val) => {
              const [idRaw, chRaw] = val.split(/\s+/);
              const itemId = Number.parseInt(idRaw ?? '', 10);
              if (Number.isNaN(itemId) || !this.router.world.itemPrototypes.has(itemId)) {
                this.player.session.sendLine(`{RItem template #${itemId} does not exist.{x`);
                return;
              }
              const loadChance = chRaw ? Math.min(100, Math.max(1, Number.parseInt(chRaw, 10) || 100)) : 100;
              const next: RoomSpawnMobLoad = {
                itemTemplateId: itemId,
                location: 'EQUIP',
                loadChance,
              };
              this.spawn.mobLoads = [...(this.spawn.mobLoads ?? []), next];
              await this.saveToDatabase();
              this.player.session.sendLine(`{GAdded [EQUIP] Item #${itemId} (${loadChance}% load rate).{x`);
            },
          ),
      },
      {
        key: 'I',
        label: 'Load Inventory Item on Mob',
        valuePreview: () => 'Add inventory item with optional rare-load %',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter "<itemId> [loadChance%]" (e.g. 3 50)', async (val) => {
            const [idRaw, chRaw] = val.split(/\s+/);
            const itemId = Number.parseInt(idRaw ?? '', 10);
            if (Number.isNaN(itemId) || !this.router.world.itemPrototypes.has(itemId)) {
              this.player.session.sendLine(`{RItem template #${itemId} does not exist.{x`);
              return;
            }
            const loadChance = chRaw ? Math.min(100, Math.max(1, Number.parseInt(chRaw, 10) || 100)) : 100;
            const next: RoomSpawnMobLoad = {
              itemTemplateId: itemId,
              location: 'INVENTORY',
              loadChance,
            };
            this.spawn.mobLoads = [...(this.spawn.mobLoads ?? []), next];
            await this.saveToDatabase();
            this.player.session.sendLine(`{GAdded [INVENTORY] Item #${itemId} (${loadChance}% load rate).{x`);
          }),
      },
      {
        key: 'R',
        label: 'Remove Item Load from Mob',
        valuePreview: () => 'Remove a loaded item by number',
        onSelect: () =>
          this.promptValue(this.player.session, 'Enter item load number to remove (e.g. 1)', async (val) => {
            const idx = Number.parseInt(val, 10) - 1;
            const current = this.spawn.mobLoads ?? [];
            if (!current[idx]) {
              this.player.session.sendLine('{RInvalid item load number.{x');
              return;
            }
            this.spawn.mobLoads = current.filter((_, i) => i !== idx);
            await this.saveToDatabase();
            this.player.session.sendLine(`{YRemoved item load #${idx + 1}.{x`);
          }),
      },
      {
        key: 'B',
        label: 'Back to Room Spawns',
        valuePreview: () => `Return to Room #${this.room.id} spawn list`,
        onSelect: () => {
          this.router.setState(this.player.session, this.parentSubMenu);
        },
      },
    ];
  }
}
