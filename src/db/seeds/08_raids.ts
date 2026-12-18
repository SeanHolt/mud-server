import { RAID_WINGS } from '../../world/RaidManager.js';
import { db } from '../index.js';
import { raidWings } from '../schema.js';

export async function seedRaids(): Promise<void> {
  for (const wing of Object.values(RAID_WINGS)) {
    await db
      .insert(raidWings)
      .values({
        wingKey: wing.key,
        name: wing.name,
        minLevel: wing.minLevel,
        recommendedPlayers: wing.recommendedPlayers,
        description: wing.description,
        bosses: wing.bosses,
      })
      .onConflictDoNothing();
  }
  console.log(`  [08] Seeded ${Object.keys(RAID_WINGS).length} multi-boss endgame raid wings.`);
}
