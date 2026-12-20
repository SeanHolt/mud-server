import 'dotenv/config';
import { execFileSync } from 'node:child_process';
import { count } from 'drizzle-orm';
import { db, pool } from './index.js';
import { zones } from './schema.js';
import { seedRegionalFrontierZones } from './seedRegionalFrontierZones.js';
import { type SeedContext, seedZones } from './seeds/01_zones.js';
import { seedRooms } from './seeds/02_rooms.js';
import { seedItems } from './seeds/03_items.js';
import { seedMobs } from './seeds/04_mobs.js';
import { seedSpawnsAndExits } from './seeds/05_spawns.js';
import { seedQuests } from './seeds/06_quests.js';
import { seedRecipes } from './seeds/07_recipes.js';
import { seedRaids } from './seeds/08_raids.js';
import { seedAccountsAndCharacters } from './seeds/09_accounts.js';

async function seedAll(): Promise<void> {
  const isFresh = process.argv.includes('--fresh');
  const start = Date.now();

  if (isFresh) {
    console.log('Resetting database tables (--fresh)...');
    await pool.query('TRUNCATE TABLE accounts, zones, quests, recipes, raid_wings RESTART IDENTITY CASCADE;');
  } else {
    const [{ value }] = await db.select({ value: count() }).from(zones);
    if (value > 0) {
      console.log(
        'Database already contains zones. Run "npm run db:seed:all -- --fresh" to wipe and re-seed.',
      );
      await pool.end();
      return;
    }
  }

  console.log('\n======================================================');
  console.log(' OLC Modular World Seeder (`src/db/seeds/01..09`)');
  console.log('======================================================');

  const ctx: SeedContext = {
    zoneKeyToId: new Map(),
    roomKeyToId: new Map(),
    itemKeyToId: new Map(),
    mobKeyToId: new Map(),
  };

  await seedZones(ctx);
  await seedRooms(ctx);
  await seedItems(ctx);
  await seedMobs(ctx);
  await seedSpawnsAndExits(ctx);
  await seedQuests(ctx);
  await seedRecipes(ctx);
  await seedRaids();

  // Run procedural expansion, endgame + Level 110 Mythic zone, and procedural quests first
  const postSteps = ['src/db/seedExpandedWorld.ts', 'src/db/seedHighTierWorld.ts'];
  for (const script of postSteps) {
    execFileSync('npx', ['tsx', script], {
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
  }

  await seedRegionalFrontierZones();

  execFileSync('npx', ['tsx', 'src/db/seedExpansionQuests.ts'], {
    stdio: 'inherit',
    shell: process.platform === 'win32',
  });

  // Seed default accounts + restore all exported character snapshots after all world rooms & items exist
  await seedAccountsAndCharacters(ctx);

  await pool.end();

  const elapsedSec = ((Date.now() - start) / 1000).toFixed(1);
  console.log('\n======================================================');
  console.log(` Complete OLC World & Raid Suite Seeded in ${elapsedSec}s!`);
  console.log('======================================================\n');
}

seedAll().catch((err) => {
  console.error('OLC seeder failed:', err);
  process.exit(1);
});
