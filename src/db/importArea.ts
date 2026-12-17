import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { AreaParser } from '../importers/AreaImporterTypes.js';
import { CircleMudParser } from '../importers/CircleMudParser.js';
import { DikuRomParser } from '../importers/DikuRomParser.js';
import { db, pool } from './index.js';
import { itemTemplates, mobTemplates, roomSpawns, roomTemplates, zones } from './schema.js';

const PARSERS: AreaParser[] = [
  new DikuRomParser(),
  // Future parsers (CircleMUD, Smaug, etc.) register here
  new CircleMudParser(),
];

async function runImport() {
  const fileArg = process.argv[2];
  if (!fileArg) {
    console.error('Usage: npm run db:import -- <path/to/area-file>');
    process.exit(1);
  }

  const fullPath = path.resolve(process.cwd(), fileArg);
  const content = fs.readFileSync(fullPath, 'utf8');
  const parser = PARSERS.find((p) => p.canParse(content, path.basename(fullPath)));

  if (!parser) {
    console.error('Unsupported area file format.');
    process.exit(1);
  }

  console.log(`Parsing "${path.basename(fullPath)}" using ${parser.formatName}...`);
  const parsed = parser.parse(content, fullPath);

  const [zone] = await db
    .insert(zones)
    .values({
      name: parsed.zoneName,
      minLevel: parsed.minLevel,
      maxLevel: parsed.maxLevel,
      resetIntervalMinutes: parsed.resetIntervalMinutes,
    })
    .returning();

  const roomVnumToId = new Map<number, number>();
  const itemVnumToId = new Map<number, number>();

  // 1. Insert Rooms
  for (const r of parsed.rooms) {
    const [inserted] = await db
      .insert(roomTemplates)
      .values({
        zoneId: zone.id,
        title: r.title,
        description: r.description,
        flags: r.flags,
        exits: {},
      })
      .returning();
    roomVnumToId.set(r.vnum, inserted.id);
  }

  // 2. Insert Items
  for (const it of parsed.items) {
    const [inserted] = await db
      .insert(itemTemplates)
      .values({
        zoneId: zone.id,
        keywords: it.keywords,
        shortDesc: it.shortDesc,
        longDesc: it.longDesc,
        itemType: it.itemType,
        wearSlot: it.wearSlot,
        properties: it.properties,
      })
      .returning();
    itemVnumToId.set(it.vnum, inserted.id);
  }

  // 3. Remap Room Exits & Door Keys
  for (const r of parsed.rooms) {
    const dbRoomId = roomVnumToId.get(r.vnum);
    if (!dbRoomId) continue;

    const remappedExits: Record<string, { targetRoomId: number; doorFlags?: string[]; keyItemId?: number }> =
      {};
    for (const [dir, ex] of Object.entries(r.exits)) {
      const targetRoomId = roomVnumToId.get(ex.targetVnum);
      if (!targetRoomId) continue;
      remappedExits[dir] = {
        targetRoomId,
        ...(ex.doorFlags ? { doorFlags: ex.doorFlags } : {}),
        ...(ex.keyVnum && itemVnumToId.has(ex.keyVnum) ? { keyItemId: itemVnumToId.get(ex.keyVnum) } : {}),
      };
    }

    await db.update(roomTemplates).set({ exits: remappedExits }).where(eq(roomTemplates.id, dbRoomId));
  }

  // 4. Insert Mobs with remapped spawn rooms
  // 4. Insert Mobs & register roomSpawns
  for (const m of parsed.mobs) {
    const [insertedMob] = await db
      .insert(mobTemplates)
      .values({
        zoneId: zone.id,
        keywords: m.keywords,
        shortDesc: m.shortDesc,
        longDesc: m.longDesc,
        level: m.level,
        maxHp: m.maxHp,
        damageDice: m.damageDice,
        expReward: m.expReward,
        goldReward: m.goldReward,
        aiFlags: m.aiFlags,
      })
      .returning();

    const targetRoomId = m.spawnRoomVnum ? roomVnumToId.get(m.spawnRoomVnum) : undefined;
    if (targetRoomId) {
      await db.insert(roomSpawns).values({
        roomId: targetRoomId,
        kind: 'MOB',
        templateId: insertedMob.id,
        maxRoom: 1,
        maxWorld: null,
      });
    }
  }

  console.log(
    `Imported Zone #${zone.id} "${zone.name}": ${parsed.rooms.length} rooms, ${parsed.mobs.length} mobs, ${parsed.items.length} items.`,
  );
  const firstRoomId = roomVnumToId.values().next().value;
  if (firstRoomId) {
    console.log(`Tip: Link an exit to Room #${firstRoomId} in 'redit' to connect this zone to your world!`);
  }

  await pool.end();
}

runImport().catch((err) => {
  console.error('Import failed:', err);
  process.exit(1);
});
