import 'dotenv/config';
import { RAID_WINGS } from '../world/RaidManager.js';
import { db, pool } from './index.js';
import { raidWings } from './schema.js';

export async function seedRaidWings(): Promise<void> {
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
  console.log(`  [+] Seeded ${Object.keys(RAID_WINGS).length} Endgame Raid Wings into PostgreSQL.`);
}

if (process.argv[1]?.includes('seedRaids')) {
  seedRaidWings()
    .then(() => pool.end())
    .catch((err) => {
      console.error('Raid wing seed failed:', err);
      process.exit(1);
    });
}
