import { db } from '../index.js';
import { quests } from '../schema.js';
import type { SeedContext } from './01_zones.js';

export async function seedQuests(ctx: SeedContext): Promise<void> {
  await db.insert(quests).values([
    {
      name: 'Wolves at the Gate',
      giverMobId: ctx.mobKeyToId.get('m_ranger')!,
      minLevel: 1,
      questType: 'KILL_MOB',
      targetId: ctx.mobKeyToId.get('m_wolf')!,
      targetCount: 2,
      introText: 'Timber wolves have been ambushing travelers on the forest trail. Cull two of them for me!',
      progressText: 'Have you tracked down those timber wolves yet?',
      completeText: 'Fine work! Take this healing potion and gold for keeping the road safe.',
      expReward: 120,
      goldReward: 50,
      itemRewardId: ctx.itemKeyToId.get('i_potion_heal')!,
    },
    {
      name: 'Bandit Menace',
      giverMobId: ctx.mobKeyToId.get('m_ranger')!,
      minLevel: 3,
      questType: 'KILL_MOB',
      targetId: ctx.mobKeyToId.get('m_bandit_chief')!,
      targetCount: 1,
      introText: 'Varek and his bandits have set up camp north of the thicket. Put an end to their raids!',
      progressText: 'Varek still hides in his camp north of the Hollow Oak Thicket.',
      completeText: 'Midgaard owes you a debt! Wear these ranger boots on your travels.',
      expReward: 250,
      goldReward: 120,
      itemRewardId: ctx.itemKeyToId.get('i_ranger_boots')!,
    },
    {
      name: 'Purge the Sunken Altar',
      giverMobId: ctx.mobKeyToId.get('m_ranger')!,
      minLevel: 6,
      questType: 'KILL_MOB',
      targetId: ctx.mobKeyToId.get('m_lich')!,
      targetCount: 1,
      introText:
        'Malakor the Bone Lich has awakened beneath our watchpost. Descend into the catacombs and destroy him!',
      progressText: 'Malakor still defiles the obsidian altar below. Bring holy magic if you can!',
      completeText: 'The shadows in the woods are lifting! Accept this Runeblade as our gratitude.',
      expReward: 650,
      goldReward: 350,
      itemRewardId: ctx.itemKeyToId.get('i_inferno_blade')!,
    },
    {
      name: 'Slayer of the Cinder Wyrm',
      giverMobId: ctx.mobKeyToId.get('m_guard')!,
      minLevel: 15,
      questType: 'KILL_MOB',
      targetId: ctx.mobKeyToId.get('m_wyrm')!,
      targetCount: 1,
      introText:
        'Scouts report the ancient dragon Ignis has claimed the Obsidian Citadel high in Dragonspire Peaks!',
      progressText: 'Ignis still reigns atop Dragonspire Peaks. Ice magic pierces his scales!',
      completeText: 'Songs of your triumph will echo through Midgaard forever! Claim Soulreaver!',
      expReward: 2500,
      goldReward: 1500,
      itemRewardId: ctx.itemKeyToId.get('i_soul_reaver')!,
    },
  ]);

  console.log('  [06] Seeded core quests.');
}
