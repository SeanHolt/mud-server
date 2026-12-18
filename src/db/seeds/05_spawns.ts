import { eq } from 'drizzle-orm';
import { db } from '../index.js';
import { roomSpawns, roomTemplates } from '../schema.js';
import { SEED_ITEMS, SEED_MOBS } from '../seedCatalogData.js';
import { SEED_ROOMS } from '../seedWorldData.js';
import type { SeedContext } from './01_zones.js';

export async function seedSpawnsAndExits(ctx: SeedContext): Promise<void> {
  // 1. Remap & link core room exits + door/key flags
  for (const r of SEED_ROOMS) {
    const dbRoomId = ctx.roomKeyToId.get(r.key)!;
    const exits: Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }> = {};
    for (const [dir, ex] of Object.entries(r.exits)) {
      const targetRoomId = ctx.roomKeyToId.get(ex.targetKey);
      if (!targetRoomId) continue;
      exits[dir] = {
        targetRoomId,
        ...(ex.doorFlags ? { doorFlags: ex.doorFlags } : {}),
        ...(ex.keyItemKey ? { keyItemId: ctx.itemKeyToId.get(ex.keyItemKey) } : {}),
      };
    }
    await db.update(roomTemplates).set({ exits }).where(eq(roomTemplates.id, dbRoomId));
  }

  // 2. Insert core mob spawns with Equipped / Inventory rare-load items
  let coreSpawnCount = 0;
  for (const m of SEED_MOBS) {
    const mobId = ctx.mobKeyToId.get(m.key);
    const targetSpawnRoomId = ctx.roomKeyToId.get(m.spawnRoomKey);
    if (!mobId || !targetSpawnRoomId) continue;

    const mobLoads = (m.lootDrops ?? [])
      .map((drop) => {
        const itemId = ctx.itemKeyToId.get(drop.itemKey);
        const itemDef = SEED_ITEMS.find((it) => it.key === drop.itemKey);
        if (!itemId) return null;
        const location: 'EQUIP' | 'INVENTORY' = itemDef?.wearSlot ? 'EQUIP' : 'INVENTORY';
        return { itemTemplateId: itemId, location, loadChance: drop.chance };
      })
      .filter(
        (entry): entry is { itemTemplateId: number; location: 'EQUIP' | 'INVENTORY'; loadChance: number } =>
          Boolean(entry),
      );

    await db.insert(roomSpawns).values({
      roomId: targetSpawnRoomId,
      kind: 'MOB',
      templateId: mobId,
      maxRoom: 1,
      maxWorld: null,
      loadChance: 100,
      mobLoads,
    });
    coreSpawnCount++;
  }

  console.log(
    `  [05] Linked ${SEED_ROOMS.length} core room exit graphs & seeded ${coreSpawnCount} core mob spawns.`,
  );
}
