import { db } from '../index.js';
import { mobTemplates } from '../schema.js';
import { SEED_MOBS } from '../seedCatalogData.js';
import type { SeedContext } from './01_zones.js';

export async function seedMobs(ctx: SeedContext): Promise<void> {
  for (const m of SEED_MOBS) {
    const shopFlags = (m.shopItemKeys ?? [])
      .map((k) => ctx.itemKeyToId.get(k))
      .filter((id): id is number => Boolean(id))
      .map((id) => `SHOP_${id}`);

    const [inserted] = await db
      .insert(mobTemplates)
      .values({
        zoneId: ctx.zoneKeyToId.get(m.zoneKey)!,
        keywords: m.keywords,
        shortDesc: m.shortDesc,
        longDesc: m.longDesc,
        level: m.level,
        maxHp: m.maxHp,
        damageDice: m.damageDice,
        expReward: m.expReward,
        goldReward: m.goldReward,
        aiFlags: [...m.aiFlags, ...shopFlags],
      })
      .returning();
    ctx.mobKeyToId.set(m.key, inserted.id);
  }
  console.log(`  [04] Seeded ${ctx.mobKeyToId.size} core mob prototypes.`);
}
