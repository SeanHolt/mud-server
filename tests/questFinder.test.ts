import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerQuestFinderCommands } from '../src/commands/QuestFinderCommands.js';

describe('Quest Finder Command (questfinder / qfind)', () => {
  it('lists uncompleted quests with giver locations and hides completed quests unless "all" is passed', async () => {
    const { world, room } = createTestWorld();
    const captain = createTestMob({
      templateId: 5,
      keywords: 'guard captain',
      shortDesc: 'Captain Vane',
    });
    room.mobs.set(captain.instanceId, captain);

        world.quests.set(1, {
      id: 1,
      giverMobId: 5,
      name: 'Clear the Cellar',
      minLevel: 1,
      questType: 'KILL_MOB',
      targetId: 2,
      targetCount: 3,
      introText: 'Go slay the cellar rats.',
      progressText: 'Keep hunting those rats.',
      completeText: 'Thanks.',
      expReward: 150,
      goldReward: 50,
      itemRewardId: null,
    });

    world.quests.set(2, {
      id: 2,
      giverMobId: 5,
      name: 'Slay the Wyrm',
      minLevel: 25,
      questType: 'KILL_MOB',
      targetId: 9,
      targetCount: 1,
      introText: 'Defeat the dragon.',
      progressText: 'The wyrm still lives.',
      completeText: 'Heroic!',
      expReward: 2500,
      goldReward: 500,
      itemRewardId: null,
    });


    const registry = new CommandRegistry();
    registerQuestFinderCommands(registry);

    const hero = createTestPlayer({
      level: 5,
      flags: { quest_1: 'COMPLETED' },
    });

    await registry.execute(hero, 'qfind', world);
    const lines1 = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(lines1).not.toContain('Clear the Cellar');
    expect(lines1).toContain('Slay the Wyrm');
    expect(lines1).toContain('Captain Vane');

    (hero.session as unknown as { sentLines: string[] }).sentLines.length = 0;
    await registry.execute(hero, 'qfind all', world);
    const lines2 = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(lines2).toContain('Clear the Cellar');
    expect(lines2).toContain('[DONE]');
  });
});
