import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { ExportedCharacterSeed } from '../commands/CharExportCommands.js';
import { db, pool } from './index.js';
import {
  characterFactions,
  characterMercenaries,
  characters,
  itemInstances,
  itemTemplates,
  mercenaryEquipment,
} from './schema.js';

export async function restoreAllExportedCharacterGear(): Promise<void> {
  const exportDir = path.resolve(process.cwd(), 'src', 'db', 'exports');
  if (!fs.existsSync(exportDir)) return;

  const files = fs.readdirSync(exportDir).filter((f) => f.endsWith('_seed.ts'));
  if (files.length === 0) return;

  const validItemIds = new Set(
    (await db.select({ id: itemTemplates.id }).from(itemTemplates)).map((r) => r.id),
  );

  for (const file of files) {
    try {
      const raw = fs.readFileSync(path.join(exportDir, file), 'utf8');
      const jsonMatch = raw.match(/=\s*(\{[\s\S]*\})\s*as const;/);
      if (!jsonMatch) continue;

      const snap = JSON.parse(jsonMatch[1]) as ExportedCharacterSeed;
      const [charRow] = await db.select().from(characters).where(eq(characters.name, snap.name));
      if (!charRow) continue;

      await db.delete(itemInstances).where(eq(itemInstances.ownerCharacterId, charRow.id));

      const rowsToInsert = [
        ...snap.equipment
          .filter((e) => validItemIds.has(e.templateId))
          .map((e) => ({
            templateId: e.templateId,
            ownerCharacterId: charRow.id,
            equippedSlot: e.slot,
            customName: e.shortDesc,
            overrides: e.overrides,
          })),
        ...snap.inventory
          .filter((i) => validItemIds.has(i.templateId))
          .map((i) => ({
            templateId: i.templateId,
            ownerCharacterId: charRow.id,
            equippedSlot: null,
            customName: i.shortDesc,
            overrides: i.overrides,
          })),
      ];

      if (rowsToInsert.length > 0) {
        await db.insert(itemInstances).values(rowsToInsert);
      }
      if (Array.isArray(snap.mercenaries)) {
        await db.delete(characterMercenaries).where(eq(characterMercenaries.characterId, charRow.id));

        for (const m of snap.mercenaries) {
          const [insertedMerc] = await db
            .insert(characterMercenaries)
            .values({
              characterId: charRow.id,
              role: m.role,
              name: m.name,
              level: m.level,
              exp: m.exp,
              hp: m.hp,
              maxHp: m.maxHp,
              mana: m.mana,
              maxMana: m.maxMana,
              stats: m.stats,
              isSummoned: m.isSummoned,
              isIncapacitated: m.isIncapacitated,
              updatedAt: new Date(),
            })
            .returning();

          const mercEq = (m.equipment ?? [])
            .filter((e) => validItemIds.has(e.templateId))
            .map((e) => ({
              mercenaryId: insertedMerc.id,
              slot: e.slot,
              templateId: e.templateId,
              customName: e.shortDesc,
              overrides: e.overrides,
            }));

          if (mercEq.length > 0) {
            await db.insert(mercenaryEquipment).values(mercEq);
          }
        }
      }

      if (snap.reputation && typeof snap.reputation === 'object') {
        await db.delete(characterFactions).where(eq(characterFactions.characterId, charRow.id));

        const repEntries = Object.entries(snap.reputation);
        if (repEntries.length > 0) {
          await db.insert(characterFactions).values(
            repEntries.map(([factionKey, standing]) => ({
              characterId: charRow.id,
              factionKey,
              standing,
            })),
          );
        }
      }

      console.log(
        `  [Restore] Restored ${snap.equipment.length} equipped & ${snap.inventory.length} inventory item(s) for ${snap.name}.`,
      );
    } catch (err) {
      console.warn(`  [Restore] Failed processing ${file}:`, err);
    }
  }
}

// Allow running directly via `npm run db:restore:exports`
if (process.argv[1]?.includes('restoreExportedCharacters')) {
  restoreAllExportedCharacterGear()
    .then(() => pool.end())
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
