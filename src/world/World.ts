import { randomUUID } from 'node:crypto';
import { db } from '../db/index.js';
import {
  type BountyRecord,
  bounties,
  dungeonTemplates,
  equipmentSets,
  type FactionRecord,
  factions,
  type HelpEntryRecord,
  helpEntries,
  itemTemplates,
  mobTemplates,
  quests,
  type RaidWingRecord,
  type RoomSpawnMobLoad,
  type RoomSpawnRecord,
  raidWings,
  recipes,
  roomSpawns,
  roomTemplates,
  type SetTierConfig,
  type SocialRecord,
  scripts,
  socials,
  zones,
} from '../db/schema.js';
import { ASTRAL_SPIRE_SET_DEF } from './EndlessTowerManager.js';
import type { LiveItem, LiveMob, LivePlayer } from './Entities.js';
import { syncEquipmentSetsFromWorld } from './EquipmentSets.js';
import { createLiveItemFromPrototype } from './PlayerUtils.js';
import { ResourceNodeManager } from './ResourceNodeManager.js';
import { Room } from './Room.js';

export type MobTemplate = typeof mobTemplates.$inferSelect;
export type ItemTemplate = typeof itemTemplates.$inferSelect;
export type ScriptRecord = typeof scripts.$inferSelect;
export type ZoneRecord = typeof zones.$inferSelect;
export type QuestRecord = typeof quests.$inferSelect;
export type RecipeRecord = typeof recipes.$inferSelect;
export type DungeonTemplate = typeof dungeonTemplates.$inferSelect;

export interface ZoneSpawnEntry {
  kind: 'MOB' | 'ITEM';
  templateId: number;
  roomId: number;
  maxRoom?: number | null;
  maxWorld?: number | null;
  loadChance?: number;
  mobLoads?: RoomSpawnMobLoad[];
}

export class World {
  public rooms: Map<number, Room> = new Map();
  public mobPrototypes: Map<number, MobTemplate> = new Map();
  public itemPrototypes: Map<number, ItemTemplate> = new Map();
  public activeScripts: ScriptRecord[] = [];
  public zones: Map<number, ZoneRecord> = new Map();
  public players: Map<number, LivePlayer> = new Map();
  public quests: Map<number, QuestRecord> = new Map();
  public recipes: Map<number, RecipeRecord> = new Map();
  public equipmentSets: Map<
    string,
    { id: number; name: string; displayName: string; tiers: SetTierConfig[] }
  > = new Map();
  public dungeonPrototypes: Map<number, DungeonTemplate> = new Map();
  public raidWings: Map<string, RaidWingRecord> = new Map();
  public spawnsByZone: Map<number, ZoneSpawnEntry[]> = new Map();
  public roomSpawns: Map<number, RoomSpawnRecord> = new Map();
  public zoneLastResetAt: Map<number, number> = new Map();
  private defaultRoomDoorFlags: Map<number, Record<string, string[]>> = new Map();
  public helpEntries: Map<string, HelpEntryRecord> = new Map();
  public socials: Map<string, SocialRecord> = new Map();
  public factions: Map<string, FactionRecord> = new Map();
  public bounties: Map<number, BountyRecord> = new Map();

  public rebuildSpawnIndex(): void {
    this.spawnsByZone.clear();
    for (const sp of this.roomSpawns.values()) {
      const room = this.rooms.get(sp.roomId);
      if (!room) continue;
      const kind = sp.kind === 'ITEM' ? 'ITEM' : 'MOB';
      const list = this.spawnsByZone.get(room.zoneId) ?? [];
      list.push({
        kind,
        templateId: sp.templateId,
        roomId: room.id,
        maxRoom: sp.maxRoom,
        maxWorld: sp.maxWorld,
        loadChance: sp.loadChance ?? 100,
        mobLoads: sp.mobLoads ?? [],
      });
      this.spawnsByZone.set(room.zoneId, list);
    }
  }

  public onMobPrototypeUpdated(proto: MobTemplate): void {
    this.mobPrototypes.set(proto.id, proto);
    this.rebuildSpawnIndex();
    for (const room of this.rooms.values()) {
      for (const mob of room.mobs.values()) {
        if (mob.templateId !== proto.id) continue;
        const hpRatio = mob.maxHp > 0 ? mob.hp / mob.maxHp : 1;
        mob.keywords = proto.keywords;
        mob.shortDesc = proto.shortDesc;
        mob.longDesc = proto.longDesc;
        mob.level = proto.level;
        mob.maxHp = proto.maxHp;
        mob.hp = Math.max(1, Math.min(proto.maxHp, Math.round(proto.maxHp * hpRatio)));
        mob.damageDice = proto.damageDice;
        mob.expReward = proto.expReward;
        mob.goldReward = proto.goldReward;
        mob.aiFlags = [...proto.aiFlags];
      }
    }
  }

  public onItemPrototypeUpdated(proto: ItemTemplate): void {
    this.itemPrototypes.set(proto.id, proto);
    this.rebuildSpawnIndex();
    const syncItem = (it: LiveItem) => {
      if (it.templateId !== proto.id) return;
      it.keywords = proto.keywords;
      it.shortDesc = proto.shortDesc;
      it.longDesc = proto.longDesc;
      it.itemType = proto.itemType;
      it.wearSlot = proto.wearSlot;
      it.setName = proto.setName;
      it.properties = {
        ...proto.properties,
        ...(it.properties.bound ? { bound: true } : {}),
      };
    };
    for (const room of this.rooms.values()) {
      for (const it of room.items) {
        syncItem(it);
        if (it.contents) it.contents.forEach(syncItem);
      }
    }
    for (const player of this.players.values()) {
      for (const it of player.inventory) {
        syncItem(it);
        if (it.contents) it.contents.forEach(syncItem);
      }
      for (const it of Object.values(player.equipment)) {
        if (it) syncItem(it);
      }
    }
  }

  public async loadFromDatabase(): Promise<void> {
    this.rooms.clear();
    this.mobPrototypes.clear();
    this.itemPrototypes.clear();
    this.zones.clear();
    this.quests.clear();
    this.recipes.clear();
    this.equipmentSets.clear();
    this.dungeonPrototypes.clear();
    this.raidWings.clear();
    this.spawnsByZone.clear();
    this.roomSpawns.clear();
    this.zoneLastResetAt.clear();
    this.defaultRoomDoorFlags.clear();
    this.helpEntries.clear();
    this.socials.clear();
    this.factions.clear();
    this.bounties.clear();

    const [
      allZones,
      allRooms,
      allMobs,
      allItems,
      allScripts,
      allQuests,
      allRecipes,
      allSets,
      allDungeons,
      allRoomSpawns,
      allRaidWings,
      allHelpEntries,
      allSocials,
      allFactions,
      allBounties,
    ] = await Promise.all([
      db.select().from(zones),
      db.select().from(roomTemplates),
      db.select().from(mobTemplates),
      db.select().from(itemTemplates),
      db.select().from(scripts),
      db.select().from(quests),
      db.select().from(recipes),
      db.select().from(equipmentSets),
      db.select().from(dungeonTemplates),
      db.select().from(roomSpawns),
      db.select().from(raidWings),
      db.select().from(helpEntries),
      db.select().from(socials),
      db.select().from(factions),
      db.select().from(bounties),
    ]);

    for (const f of allFactions) {
      this.factions.set(f.factionKey.toUpperCase(), f);
    }
    for (const b of allBounties) {
      if (b.status === 'ACTIVE') {
        this.bounties.set(b.id, b);
      }
    }
    for (const s of allSocials) {
      this.socials.set(s.verb.toLowerCase(), s);
    }

    for (const h of allHelpEntries) {
      this.helpEntries.set(h.topic.toLowerCase(), h);
    }
    this.raidWings.clear();
    for (const rw of allRaidWings) {
      this.raidWings.set(rw.wingKey, rw);
    }

    for (const z of allZones) {
      this.zones.set(z.id, z);
    }
    for (const eqsets of allSets) {
      this.equipmentSets.set(eqsets.name.trim().toLowerCase(), eqsets);
    }
    syncEquipmentSetsFromWorld(this);
    if (!this.equipmentSets.has('astralspire')) {
      this.equipmentSets.set('astralspire', {
        id: 0,
        ...ASTRAL_SPIRE_SET_DEF,
      });
      syncEquipmentSetsFromWorld(this);
    }

    for (const d of allDungeons) {
      this.dungeonPrototypes.set(d.id, d);
    }
    for (const r of allRooms) {
      this.rooms.set(r.id, new Room(r));
      const snap: Record<string, string[]> = {};
      for (const [dir, ex] of Object.entries(r.exits ?? {})) {
        if (Array.isArray(ex.doorFlags)) {
          snap[dir] = [...ex.doorFlags];
        }
      }
      this.defaultRoomDoorFlags.set(r.id, snap);
    }
    for (const m of allMobs) {
      this.mobPrototypes.set(m.id, m);
    }
    for (const i of allItems) {
      this.itemPrototypes.set(i.id, i);
    }
    this.activeScripts = allScripts.filter((s) => s.isActive);

    for (const q of allQuests) {
      this.quests.set(q.id, q);
    }
    for (const r of allRecipes) {
      this.recipes.set(r.id, r);
    }
    for (const sp of allRoomSpawns) {
      this.roomSpawns.set(sp.id, sp);
    }
    this.rebuildSpawnIndex();
    this.resetWorld();
    console.log(
      `[World] Loaded ${this.rooms.size} rooms, ${this.mobPrototypes.size} mob templates, ${this.itemPrototypes.size} item templates, ${this.equipmentSets.size} equipment sets.`,
    );
  }

  private computeLiveWorldCounts(): {
    worldMobCounts: Map<number, number>;
    worldItemCounts: Map<number, number>;
  } {
    const worldMobCounts = new Map<number, number>();
    const worldItemCounts = new Map<number, number>();

    for (const r of this.rooms.values()) {
      for (const m of r.mobs.values()) {
        worldMobCounts.set(m.templateId, (worldMobCounts.get(m.templateId) ?? 0) + 1);
      }
      for (const it of r.items) {
        if (it.templateId > 0) {
          worldItemCounts.set(it.templateId, (worldItemCounts.get(it.templateId) ?? 0) + 1);
        }
        if (it.contents) {
          for (const inner of it.contents) {
            if (inner.templateId > 0) {
              worldItemCounts.set(inner.templateId, (worldItemCounts.get(inner.templateId) ?? 0) + 1);
            }
          }
        }
      }
    }
    return { worldMobCounts, worldItemCounts };
  }

  public resetZone(
    zoneId: number,
    sharedCounts?: {
      worldMobCounts: Map<number, number>;
      worldItemCounts: Map<number, number>;
    },
  ): number {
    if (this.spawnsByZone.size === 0 && (this.mobPrototypes.size > 0 || this.itemPrototypes.size > 0)) {
      this.rebuildSpawnIndex();
    }
    const entries = this.spawnsByZone.get(zoneId) ?? [];
    const { worldMobCounts, worldItemCounts } = sharedCounts ?? this.computeLiveWorldCounts();
    let spawnedCount = 0;

    // Restore all doors in this zone to their default closed/locked state
    for (const room of this.rooms.values()) {
      if (room.zoneId !== zoneId) continue;
      let defaults = this.defaultRoomDoorFlags.get(room.id);
      if (!defaults) {
        // Fallback for dynamically constructed rooms (e.g., unit tests): infer from doorFlags/keyItemId
        defaults = {};
        for (const [dir, ex] of Object.entries(room.exits)) {
          if (ex.doorFlags?.includes('DOOR')) {
            const restored = ['DOOR', 'CLOSED'];
            if (ex.keyItemId || ex.doorFlags.includes('LOCKED')) restored.push('LOCKED');
            defaults[dir] = restored;
          }
        }
        this.defaultRoomDoorFlags.set(room.id, defaults);
      }

      for (const [dir, ex] of Object.entries(room.exits)) {
        const origFlags = defaults[dir];
        if (!origFlags) continue;
        const curFlags = ex.doorFlags ?? [];
        const changed = origFlags.length !== curFlags.length || origFlags.some((f) => !curFlags.includes(f));
        if (changed) {
          ex.doorFlags = [...origFlags];
          if (origFlags.includes('CLOSED')) {
            const lockNote = origFlags.includes('LOCKED') ? ' and locks' : '';
            room.broadcast(`{YWith a heavy mechanical click, the ${dir} door swings shut${lockNote}.{x`);
          }
        }
      }
    }

    for (const entry of entries) {
      const room = this.rooms.get(entry.roomId);
      if (!room) continue;

      const spawnChance = entry.loadChance ?? 100;
      if (spawnChance < 100 && Math.random() * 100 >= spawnChance) continue;

      if (entry.kind === 'MOB') {
        const proto = this.mobPrototypes.get(entry.templateId);
        if (!proto) continue;

        const worldLimit = entry.maxWorld ?? null;
        const roomLimit = entry.maxRoom ?? 1;
        const curWorldCount = worldMobCounts.get(proto.id) ?? 0;
        if (worldLimit !== null && curWorldCount >= worldLimit) continue;

        const curRoomCount = Array.from(room.mobs.values()).filter((m) => m.templateId === proto.id).length;
        if (curRoomCount >= roomLimit) continue;

        const equippedItems = [];
        const inventoryItems = [];
        for (const loadRule of entry.mobLoads ?? []) {
          const itemProto = this.itemPrototypes.get(loadRule.itemTemplateId);
          if (!itemProto) continue;
          if (loadRule.loadChance < 100 && Math.random() * 100 >= loadRule.loadChance) continue;
          const builtItem = createLiveItemFromPrototype(itemProto);
          if (loadRule.location === 'EQUIP') equippedItems.push(builtItem);
          else inventoryItems.push(builtItem);
        }

        const mob: LiveMob = {
          instanceId: randomUUID(),
          templateId: proto.id,
          keywords: proto.keywords,
          shortDesc: proto.shortDesc,
          longDesc: proto.longDesc,
          level: proto.level,
          hp: proto.maxHp,
          maxHp: proto.maxHp,
          damageDice: proto.damageDice,
          expReward: proto.expReward,
          goldReward: proto.goldReward,
          aiFlags: [...proto.aiFlags],
          roomId: room.id,
          ...(equippedItems.length > 0 ? { equippedItems } : {}),
          ...(inventoryItems.length > 0 ? { inventoryItems } : {}),
        };
        room.mobs.set(mob.instanceId, mob);
        worldMobCounts.set(proto.id, curWorldCount + 1);
        spawnedCount++;
      } else {
        const proto = this.itemPrototypes.get(entry.templateId);
        if (!proto) continue;

        const worldLimit = entry.maxWorld ?? null;
        const roomLimit = entry.maxRoom ?? 1;
        const curWorldCount = worldItemCounts.get(proto.id) ?? 0;
        if (worldLimit !== null && curWorldCount >= worldLimit) continue;

        const curRoomCount = room.items.filter((it) => it.templateId === proto.id).length;
        if (curRoomCount >= roomLimit) continue;

        room.items.push(createLiveItemFromPrototype(proto));
        worldItemCounts.set(proto.id, curWorldCount + 1);
        spawnedCount++;
      }
    }

    this.zoneLastResetAt.set(zoneId, Date.now());
    return spawnedCount;
  }

  public resetDueZones(): number[] {
    if (this.spawnsByZone.size === 0 && (this.mobPrototypes.size > 0 || this.itemPrototypes.size > 0)) {
      this.rebuildSpawnIndex();
    }
    const now = Date.now();
    const sharedCounts = this.computeLiveWorldCounts();
    const resetZoneIds: number[] = [];

    const allZoneIds = new Set<number>([...this.zones.keys(), ...this.spawnsByZone.keys()]);
    for (const zoneId of allZoneIds) {
      const zoneMeta = this.zones.get(zoneId);
      const intervalMs = Math.max(1, zoneMeta?.resetIntervalMinutes ?? 15) * 60_000;
      const lastReset = this.zoneLastResetAt.get(zoneId) ?? 0;
      if (now - lastReset >= intervalMs) {
        this.resetZone(zoneId, sharedCounts);
        resetZoneIds.push(zoneId);
      }
    }
    return resetZoneIds;
  }

  public resetWorld(): void {
    this.rebuildSpawnIndex();
    const sharedCounts = this.computeLiveWorldCounts();
    const allZoneIds = new Set<number>([...this.zones.keys(), ...this.spawnsByZone.keys()]);
    for (const zoneId of allZoneIds) {
      this.resetZone(zoneId, sharedCounts);
    }
    ResourceNodeManager.populateNodes(this, true);
  }
}
