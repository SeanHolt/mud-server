import 'dotenv/config';
import { gt } from 'drizzle-orm';
import { db, pool } from './index.js';
import { itemTemplates, mobTemplates, quests, zones } from './schema.js';

function stripColorTags(str: string): string {
  return str.replace(/\{[a-zA-Z0-9]/g, '').trim();
}

async function seedExpansionQuests() {
  console.log('Scanning expansion zones for Quartermasters, Mobs & Bosses to generate quests...');

  const [expansionZones, allMobs, allItems, existingQuests] = await Promise.all([
    db.select().from(zones).where(gt(zones.id, 4)),
    db.select().from(mobTemplates),
    db.select().from(itemTemplates),
    db.select().from(quests),
  ]);

  const existingGiverIds = new Set(
    existingQuests.map((q) => q.giverMobId).filter((id): id is number => id !== null),
  );

  let createdCount = 0;

  for (const zone of expansionZones.sort((a, b) => a.id - b.id)) {
    const zoneMobs = allMobs.filter((m) => m.zoneId === zone.id);
    if (zoneMobs.length === 0) continue;

    // 1. Locate the Zone Quartermaster (SHOPKEEPER)
    const quartermaster = zoneMobs.find((m) => m.aiFlags.includes('SHOPKEEPER'));
    if (!quartermaster) continue;

    // Skip if this Quartermaster already assigns quests (idempotent re-runs)
    if (existingGiverIds.has(quartermaster.id)) {
      continue;
    }

    // 2. Find primary wandering trash mob template & Zone End-Boss template
    const trashMob = zoneMobs.find((m) => m.aiFlags.includes('WANDER') && !m.aiFlags.includes('SHOPKEEPER'));
    const bossMob =
      zoneMobs.find((m) => m.keywords.toLowerCase().includes('boss')) ??
      zoneMobs.filter((m) => !m.aiFlags.includes('SHOPKEEPER')).sort((a, b) => b.level - a.level)[0];

    // 3. Pick a level-appropriate armor/weapon reward from this zone
    const zoneGear = allItems.filter(
      (it) => it.zoneId === zone.id && (it.itemType === 'ARMOR' || it.itemType === 'WEAPON'),
    );
    const bountyRewardItem = zoneGear[Math.min(3, zoneGear.length - 1)] ?? zoneGear[0] ?? null;

    const questInserts = [];

    if (trashMob) {
      const cleanMobName = stripColorTags(trashMob.shortDesc);
      questInserts.push({
        name: `Clearing ${zone.name.slice(0, 48)}`,
        giverMobId: quartermaster.id,
        minLevel: zone.minLevel,
        questType: 'KILL_MOB' as const,
        targetId: trashMob.id,
        targetCount: 6,
        introText: `Our scouts in ${zone.name} are being overrun by ${cleanMobName}s. Thin their numbers by slaying 6 of them and report back!`,
        progressText: `Keep hunting those ${cleanMobName}s in ${zone.name} until 6 have fallen.`,
        completeText: `Well fought, adventurer! The paths of ${zone.name} are safer thanks to your blade.`,
        expReward: Math.max(250, zone.minLevel * 280),
        goldReward: Math.max(75, zone.minLevel * 45),
        itemRewardId: null,
      });
    }

    if (bossMob && bossMob.id !== trashMob?.id) {
      const cleanBossName = stripColorTags(bossMob.shortDesc);
      questInserts.push({
        name: `Bounty: ${cleanBossName.slice(0, 62)}`,
        giverMobId: quartermaster.id,
        minLevel: Math.max(zone.minLevel, zone.maxLevel - 2),
        questType: 'KILL_MOB' as const,
        targetId: bossMob.id,
        targetCount: 1,
        introText: `A high bounty has been placed on ${cleanBossName} inside the inner sanctum of ${zone.name}. Slay the tyrant and claim your reward!`,
        progressText: `${cleanBossName} still reigns in the depths of ${zone.name}. Bring proof of their defeat!`,
        completeText: `Incredible! With ${cleanBossName} vanquished, ${zone.name} owes you a debt of gratitude. Take this war-chest reward!`,
        expReward: Math.max(600, zone.maxLevel * 520),
        goldReward: Math.max(200, zone.maxLevel * 95),
        itemRewardId: bountyRewardItem ? bountyRewardItem.id : null,
      });
    }

    if (questInserts.length > 0) {
      await db.insert(quests).values(questInserts);
      createdCount += questInserts.length;
      console.log(
        `  [+] Added ${questInserts.length} quest(s) to Zone #${zone.id}: ${zone.name} (Lvl ${zone.minLevel}-${zone.maxLevel})`,
      );
    }
  }

  console.log(
    `\nQuest Expansion Complete! Created ${createdCount} new quests across ${expansionZones.length} zones.`,
  );
  await pool.end();
}

seedExpansionQuests().catch((err) => {
  console.error('Expansion quest seed failed:', err);
  process.exit(1);
});
