import { db } from '../index.js';
import { equipmentSets, itemTemplates } from '../schema.js';
import { SEED_ITEMS } from '../seedCatalogData.js';
import type { SeedContext } from './01_zones.js';
import { ASTRAL_SPIRE_SET_DEF } from '../../world/EndlessTowerManager.js';

export async function seedItems(ctx: SeedContext): Promise<void> {
  await db
    .insert(equipmentSets)
    .values({
      name: 'CelestialAscendant',
      displayName: 'Regalia of the Celestial Ascendant',
      tiers: [
        { piecesRequired: 2, ac: 15, maxHp: 200, maxMana: 200 },
        {
          piecesRequired: 4,
          ac: 30,
          hitroll: 8,
          damroll: 8,
          str: 3,
          dex: 3,
          con: 3,
          int: 3,
          wis: 3,
        },
        {
          piecesRequired: 5,
          ac: 55,
          hitroll: 16,
          damroll: 18,
          str: 6,
          dex: 6,
          con: 6,
          int: 6,
          wis: 6,
          maxHp: 650,
          maxMana: 650,
          affects: ['SANCTUARY', 'HASTE'],
        },
      ],
    })
    .onConflictDoNothing();
   await db
    .insert(equipmentSets)
    .values(ASTRAL_SPIRE_SET_DEF)
    .onConflictDoNothing();

  for (const it of SEED_ITEMS) {
    const [inserted] = await db
      .insert(itemTemplates)
      .values({
        zoneId: ctx.zoneKeyToId.get(it.zoneKey)!,
        keywords: it.keywords,
        shortDesc: it.shortDesc,
        longDesc: it.longDesc,
        itemType: it.itemType,
        wearSlot: it.wearSlot,
        setName: it.setName ?? null,
        properties: it.properties,
      })
      .returning();
    ctx.itemKeyToId.set(it.key, inserted.id);
  }
  console.log(`  [03] Seeded equipment sets & ${ctx.itemKeyToId.size} core item prototypes.`);
}
