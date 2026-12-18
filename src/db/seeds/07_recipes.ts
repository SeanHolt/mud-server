import { db } from '../index.js';
import { recipes } from '../schema.js';
import type { SeedContext } from './01_zones.js';

export async function seedRecipes(ctx: SeedContext): Promise<void> {
  await db.insert(recipes).values([
    {
      name: 'Steel Broadsword',
      stationFlag: 'FORGE',
      minLevel: 1,
      ingredients: [{ itemTemplateId: ctx.itemKeyToId.get('i_iron_ore')!, count: 2 }],
      resultItemId: ctx.itemKeyToId.get('i_steel_broadsword')!,
      resultCount: 1,
    },
    {
      name: 'Silverleaf Draught',
      stationFlag: null,
      minLevel: 1,
      ingredients: [{ itemTemplateId: ctx.itemKeyToId.get('i_silverleaf')!, count: 2 }],
      resultItemId: ctx.itemKeyToId.get('i_potion_heal')!,
      resultCount: 1,
    },
    {
      name: 'Reinforced Kite Shield',
      stationFlag: 'FORGE',
      minLevel: 2,
      ingredients: [{ itemTemplateId: ctx.itemKeyToId.get('i_iron_ore')!, count: 3 }],
      resultItemId: ctx.itemKeyToId.get('i_iron_shield')!,
      resultCount: 1,
    },
    {
      name: 'Sapphire Arcane Elixir',
      stationFlag: 'ALCHEMY',
      minLevel: 2,
      ingredients: [{ itemTemplateId: ctx.itemKeyToId.get('i_silverleaf')!, count: 3 }],
      resultItemId: ctx.itemKeyToId.get('i_potion_mana')!,
      resultCount: 1,
    },
  ]);

  console.log('  [07] Seeded crafting guild recipes.');
}
