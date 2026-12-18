import { db } from '../index.js';
import { zones } from '../schema.js';
import { SEED_ZONES } from '../seedWorldData.js';

export interface SeedContext {
  zoneKeyToId: Map<string, number>;
  roomKeyToId: Map<string, number>;
  itemKeyToId: Map<string, number>;
  mobKeyToId: Map<string, number>;
}

export async function seedZones(ctx: SeedContext): Promise<void> {
  for (const z of SEED_ZONES) {
    const [inserted] = await db
      .insert(zones)
      .values({
        name: z.name,
        minLevel: z.minLevel,
        maxLevel: z.maxLevel,
        resetIntervalMinutes: z.resetIntervalMinutes,
      })
      .returning();
    ctx.zoneKeyToId.set(z.key, inserted.id);
  }
  console.log(`  [01] Seeded ${ctx.zoneKeyToId.size} core zones.`);
}
