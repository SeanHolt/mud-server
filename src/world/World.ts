import { randomUUID } from "node:crypto";
import { db } from "../db/index.js";
import {
  zones,
  roomTemplates,
  mobTemplates,
  itemTemplates,
  scripts,
  quests,
  recipes,
  SetTierConfig,
  equipmentSets,
  dungeonTemplates,
} from "../db/schema.js";
import { Room } from "./Room.js";
import { LiveMob, LivePlayer } from "./Entities.js";
import { syncEquipmentSetsFromWorld } from "./EquipmentSets.js";

export type MobTemplate = typeof mobTemplates.$inferSelect;
export type ItemTemplate = typeof itemTemplates.$inferSelect;
export type ScriptRecord = typeof scripts.$inferSelect;
export type ZoneRecord = typeof zones.$inferSelect;
export type QuestRecord = typeof quests.$inferSelect;
export type RecipeRecord = typeof recipes.$inferSelect;
export type DungeonTemplate = typeof dungeonTemplates.$inferSelect;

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

  public async loadFromDatabase(): Promise<void> {
    this.rooms.clear();
    this.mobPrototypes.clear();
    this.itemPrototypes.clear();
    this.zones.clear();
    this.quests.clear();
    this.recipes.clear();
    this.equipmentSets.clear();
    this.dungeonPrototypes.clear();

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
    ]);

    for (const z of allZones) {
      this.zones.set(z.id, z);
    }
    for (const eqsets of allSets) {
      this.equipmentSets.set(eqsets.name.trim().toLowerCase(), eqsets);
    }
    syncEquipmentSetsFromWorld(this);

    for (const d of allDungeons) {
      this.dungeonPrototypes.set(d.id, d);
    }
    for (const r of allRooms) {
      this.rooms.set(r.id, new Room(r));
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
    this.resetWorld();
    console.log(
      `[World] Loaded ${this.rooms.size} rooms, ${this.mobPrototypes.size} mob templates, ${this.itemPrototypes.size} item templates, ${this.equipmentSets.size} equipment sets.`,
    );
  }

  public resetWorld(): void {
    // Pre-compute current live mob and floor-item counts across the entire world
    const worldMobCounts = new Map<number, number>();
    const worldItemCounts = new Map<number, number>();

    for (const r of this.rooms.values()) {
      for (const m of r.mobs.values()) {
        worldMobCounts.set(
          m.templateId,
          (worldMobCounts.get(m.templateId) ?? 0) + 1,
        );
      }
      for (const it of r.items) {
        if (it.templateId > 0) {
          worldItemCounts.set(
            it.templateId,
            (worldItemCounts.get(it.templateId) ?? 0) + 1,
          );
        }
        if (it.contents) {
          for (const inner of it.contents) {
            if (inner.templateId > 0) {
              worldItemCounts.set(
                inner.templateId,
                (worldItemCounts.get(inner.templateId) ?? 0) + 1,
              );
            }
          }
        }
      }
    }

    // 1. Spawn mobs subject to maxWorld and maxRoom limits
    for (const proto of this.mobPrototypes.values()) {
      if (!proto.spawnRoomId) continue;
      const room = this.rooms.get(proto.spawnRoomId);
      if (!room) continue;

      const worldLimit = proto.maxWorld ?? null;
      const roomLimit = proto.maxRoom ?? 1;

      const curWorldCount = worldMobCounts.get(proto.id) ?? 0;
      if (worldLimit !== null && curWorldCount >= worldLimit) continue;

      const curRoomCount = Array.from(room.mobs.values()).filter(
        (m) => m.templateId === proto.id,
      ).length;
      if (curRoomCount >= roomLimit) continue;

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
      };
      room.mobs.set(mob.instanceId, mob);
      worldMobCounts.set(proto.id, curWorldCount + 1);
    }

    // 2. Spawn floor items subject to maxWorld and maxRoom limits
    for (const proto of this.itemPrototypes.values()) {
      if (!proto.spawnRoomId) continue;
      const room = this.rooms.get(proto.spawnRoomId);
      if (!room) continue;

      const worldLimit = proto.maxWorld ?? null;
      const roomLimit = proto.maxRoom ?? 1;

      const curWorldCount = worldItemCounts.get(proto.id) ?? 0;
      if (worldLimit !== null && curWorldCount >= worldLimit) continue;

      const curRoomCount = room.items.filter(
        (it) => it.templateId === proto.id,
      ).length;
      if (curRoomCount >= roomLimit) continue;

      room.items.push({
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        itemType: proto.itemType,
        wearSlot: proto.wearSlot,
        setName: proto.setName,
        properties: { ...proto.properties },
      });
      worldItemCounts.set(proto.id, curWorldCount + 1);
    }
  }
}
