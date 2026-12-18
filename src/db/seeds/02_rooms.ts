import { db } from '../index.js';
import { roomTemplates } from '../schema.js';
import { SEED_ROOMS } from '../seedWorldData.js';
import type { SeedContext } from './01_zones.js';

export async function seedRooms(ctx: SeedContext): Promise<void> {
  for (const r of SEED_ROOMS) {
    const [inserted] = await db
      .insert(roomTemplates)
      .values({
        zoneId: ctx.zoneKeyToId.get(r.zoneKey)!,
        title: r.title,
        description: r.description,
        flags: r.flags,
        exits: {},
      })
      .returning();
    ctx.roomKeyToId.set(r.key, inserted.id);
  }
  console.log(`  [02] Seeded ${ctx.roomKeyToId.size} core rooms.`);
}
