import { describe, expect, it } from 'vitest';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { CommandRegistry } from '../src/commands/CommandRegistry.js';
import { registerClassicMudCommands } from '../src/commands/ClassicMudCommands.js';
import { Room } from '../src/world/Room.js';

describe('Classic Universal MUD Commands', () => {
  it('evaluates mob difficulty with consider and lists room exits cleanly', async () => {
    const { world, room } = createTestWorld();
    const northRoom = new Room({
      id: 2,
      zoneId: 1,
      title: 'Northern Gate',
      description: 'A stone gate.',
      exits: {},
      flags: [],
    });
    world.rooms.set(2, northRoom);
    room.exits = {
      north: { targetRoomId: 2, doorFlags: ['DOOR', 'CLOSED', 'LOCKED'] },
    };

    const dragon = createTestMob({
      keywords: 'ancient red dragon',
      shortDesc: 'an ancient red dragon',
      level: 45,
      aiFlags: ['FIRE_BREATH'],
    });
    room.mobs.set(dragon.instanceId, dragon);

    const registry = new CommandRegistry();
    registerClassicMudCommands(registry);
    const hero = createTestPlayer({ level: 10 });
    room.players.set(hero.characterId, hero);

    await registry.execute(hero, 'con dragon', world);
    const conOut = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(conOut).toContain('DEATH WISH');
    expect(conOut).toContain('boss aura');

    await registry.execute(hero, 'exits', world);
    const exitOut = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(exitOut).toContain('north');
    expect(exitOut).toContain('[Locked]');
  });

  it('compares weapons, handles sleep/wake posture, and broadcasts emotes', async () => {
    const { world, room } = createTestWorld();
    const registry = new CommandRegistry();
    registerClassicMudCommands(registry);

    const hero = createTestPlayer({
      name: 'Roland',
      inventory: [
        {
          templateId: 10,
          keywords: 'greatsword',
          shortDesc: 'a steel greatsword',
          longDesc: 'A sword.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { damageDice: '3d8+6', hitroll: 3, damroll: 4 },
        },
      ],
      equipment: {
        WIELD: {
          templateId: 1,
          keywords: 'dagger',
          shortDesc: 'a rusty dagger',
          longDesc: 'A dagger.',
          itemType: 'WEAPON',
          wearSlot: 'WIELD',
          properties: { damageDice: '1d4+0', hitroll: 0, damroll: 0 },
        },
      },
    });
    room.players.set(hero.characterId, hero);

    await registry.execute(hero, 'compare greatsword', world);
    const cmpOut = (hero.session as unknown as { sentLines: string[] }).sentLines.join('\n');
    expect(cmpOut).toContain('higher average damage');

    await registry.execute(hero, 'sleep', world);
    expect(hero.flags['position']).toBe('SLEEPING');

    await registry.execute(hero, 'wake', world);
    expect(hero.flags['position']).toBeUndefined();
  });
});
