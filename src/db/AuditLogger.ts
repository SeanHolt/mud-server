import { desc, eq } from 'drizzle-orm';
import { Room } from '../world/Room.js';
import type { ItemTemplate, MobTemplate, World } from '../world/World.js';
import { db } from './index.js';
import {
  auditLogs,
  dungeonTemplates,
  itemTemplates,
  mobTemplates,
  quests,
  recipes,
  roomTemplates,
  scripts,
  zones,
} from './schema.js';

export type AuditTargetType =
  'ROOM' | 'MOB' | 'ITEM' | 'ZONE' | 'QUEST' | 'RECIPE' | 'SCRIPT' | 'ACCOUNT' | 'PLAYER' | 'DUNGEON';

export interface AuditEntryInput {
  actorName: string;
  actorRole: string;
  category: 'ADMIN' | 'OLC' | 'WEB_API';
  action: string;
  targetType?: AuditTargetType;
  targetId?: number;
  summary: string;
  beforeSnapshot?: Record<string, unknown> | null;
  afterSnapshot?: Record<string, unknown> | null;
}

export class AuditLogger {
  public static async log(entry: AuditEntryInput): Promise<void> {
    await db.insert(auditLogs).values({
      actorName: entry.actorName,
      actorRole: entry.actorRole,
      category: entry.category,
      action: entry.action,
      targetType: entry.targetType ?? null,
      targetId: entry.targetId ?? null,
      summary: entry.summary,
      beforeSnapshot: entry.beforeSnapshot ?? null,
      afterSnapshot: entry.afterSnapshot ?? null,
    });
  }

  public static async getRecent(limit = 20) {
    return db.select().from(auditLogs).orderBy(desc(auditLogs.id)).limit(limit);
  }

  public static async revert(
    auditId: number,
    revertedBy: string,
    world: World,
  ): Promise<{ ok: boolean; message: string }> {
    const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.id, auditId));
    if (!entry) return { ok: false, message: `Audit entry #${auditId} does not exist.` };
    if (entry.revertedAt) return { ok: false, message: `Audit entry #${auditId} was already reverted.` };
    if (!entry.beforeSnapshot || !entry.targetType || !entry.targetId) {
      return { ok: false, message: `Audit entry #${auditId} (${entry.action}) has no revertible snapshot.` };
    }

    const snap = entry.beforeSnapshot;
    const id = entry.targetId;

    if (entry.targetType === 'ROOM') {
      const payload = {
        zoneId: Number(snap.zoneId),
        title: String(snap.title),
        description: String(snap.description),
        exits: snap.exits as Room['exits'],
        flags: snap.flags as string[],
      };
      await db
        .insert(roomTemplates)
        .values({ id, ...payload })
        .onConflictDoUpdate({
          target: roomTemplates.id,
          set: payload,
        });
      const existing = world.rooms.get(id);
      if (existing) {
        existing.title = payload.title;
        existing.description = payload.description;
        existing.exits = payload.exits;
        existing.flags = payload.flags;
      } else {
        world.rooms.set(id, new Room({ id, ...payload }));
      }
    } else if (entry.targetType === 'DUNGEON') {
      const payload = snap as typeof dungeonTemplates.$inferInsert;
      await db
        .insert(dungeonTemplates)
        .values({ ...payload, id })
        .onConflictDoUpdate({
          target: dungeonTemplates.id,
          set: payload,
        });
      world.dungeonPrototypes.set(id, { ...(snap as typeof dungeonTemplates.$inferSelect), id });
    } else if (entry.targetType === 'MOB') {
      const payload: MobTemplate = {
        id,
        zoneId: Number(snap.zoneId),
        keywords: String(snap.keywords),
        shortDesc: String(snap.shortDesc),
        longDesc: String(snap.longDesc),
        level: Number(snap.level),
        maxHp: Number(snap.maxHp),
        damageDice: String(snap.damageDice),
        expReward: Number(snap.expReward),
        goldReward: Number(snap.goldReward),
        aiFlags: snap.aiFlags as string[],
      };
      await db
        .insert(mobTemplates)
        .values({ ...payload })
        .onConflictDoUpdate({
          target: mobTemplates.id,
          set: payload,
        });
      world.onMobPrototypeUpdated({ ...payload });
    } else if (entry.targetType === 'ITEM') {
      const payload: ItemTemplate = {
        id,
        zoneId: Number(snap.zoneId),
        keywords: String(snap.keywords),
        shortDesc: String(snap.shortDesc),
        longDesc: String(snap.longDesc),
        itemType: snap.itemType as (typeof itemTemplates.$inferSelect)['itemType'],
        wearSlot: snap.wearSlot ? String(snap.wearSlot) : null,
        setName: snap.setName ? String(snap.setName) : null,
        properties: snap.properties as Record<string, unknown>,
      };
      await db
        .insert(itemTemplates)
        .values({ ...payload })
        .onConflictDoUpdate({
          target: itemTemplates.id,
          set: payload,
        });
      world.onItemPrototypeUpdated({ ...payload });
    } else if (entry.targetType === 'ZONE') {
      const payload = {
        name: String(snap.name),
        minLevel: Number(snap.minLevel),
        maxLevel: Number(snap.maxLevel),
        resetIntervalMinutes: Number(snap.resetIntervalMinutes),
      };
      await db
        .insert(zones)
        .values({ id, ...payload })
        .onConflictDoUpdate({
          target: zones.id,
          set: payload,
        });
      world.zones.set(id, { id, ...payload });
    } else if (entry.targetType === 'QUEST') {
      const payload = snap as typeof quests.$inferInsert;
      await db
        .insert(quests)
        .values({ ...payload, id })
        .onConflictDoUpdate({
          target: quests.id,
          set: payload,
        });
      world.quests.set(id, { ...(snap as typeof quests.$inferSelect), id });
    } else if (entry.targetType === 'RECIPE') {
      const payload = snap as typeof recipes.$inferInsert;
      await db
        .insert(recipes)
        .values({ ...payload, id })
        .onConflictDoUpdate({
          target: recipes.id,
          set: payload,
        });
      world.recipes.set(id, { ...(snap as typeof recipes.$inferSelect), id });
    } else if (entry.targetType === 'SCRIPT') {
      const payload = snap as typeof scripts.$inferInsert;
      await db
        .insert(scripts)
        .values({ ...payload, id })
        .onConflictDoUpdate({
          target: scripts.id,
          set: payload,
        });
      await world.loadFromDatabase();
    } else {
      return { ok: false, message: `Revert not supported for target type ${entry.targetType}.` };
    }

    await db.update(auditLogs).set({ revertedAt: new Date() }).where(eq(auditLogs.id, auditId));
    await this.log({
      actorName: revertedBy,
      actorRole: 'ADMIN',
      category: 'ADMIN',
      action: 'REVERT',
      targetType: entry.targetType,
      targetId: id,
      summary: `Reverted Audit #${auditId} (${entry.action} on ${entry.targetType} #${id})`,
    });

    return { ok: true, message: `Reverted Audit #${auditId} (${entry.targetType} #${id}) successfully!` };
  }
}
