import { describe, expect, it } from 'vitest';
import { AtmosphereManager } from '../src/engine/AtmosphereManager.js';
import { DikuRomParser } from '../src/importers/DikuRomParser.js';
import { AnsiFormatter } from '../src/network/AnsiFormatter.js';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('ANSI Formatting, Vision Rules & Legacy Area Importers', () => {
  it('formats ROM color codes when enabled and strips them when disabled', () => {
    const colored = AnsiFormatter.format('{RDragon{x', true);
    expect(colored).toContain('\x1b[');
    expect(colored).toContain('Dragon');

    const plain = AnsiFormatter.format('{RDragon{x', false);
    expect(plain).toBe('Dragon');
  });

  it('enforces DARK room visibility rules with LIGHT items and INFRAVISION', () => {
    const { room } = createTestWorld();
    room.flags = ['DARK'];

    const blindHero = createTestPlayer({ flags: { race: 'HUMAN' } });
    expect(AtmosphereManager.canSeeInRoom(blindHero, room)).toBe(false);

    const elfHero = createTestPlayer({ flags: { race: 'ELF' } });
    expect(AtmosphereManager.canSeeInRoom(elfHero, room)).toBe(true);

    const lanternHero = createTestPlayer({
      flags: { race: 'HUMAN' },
      equipment: {
        LIGHT: {
          templateId: 6,
          keywords: 'lantern',
          shortDesc: 'a brass lantern',
          longDesc: 'A lantern.',
          itemType: 'MISC',
          wearSlot: 'LIGHT',
          properties: {},
        },
      },
    });
    expect(AtmosphereManager.canSeeInRoom(lanternHero, room)).toBe(true);
  });

  it('parses Diku/ROM .are sections into rooms, mobs, and items', () => {
    const sampleAre = `
#AREA
Test Vale~
#ROOMS
#1001
Emerald Clearing~
Sunlight filters through ancient oaks.~
0 0 0
D0
~
~
0 0 1002
S
#0
#MOBILES
#2001
forest sprite~
a mischievous forest sprite~
A tiny winged sprite hovers here.~
~
fairy~ 1 0 0 S
5 0 10d10+50 1d1+1 2d4+2
0 0 0 0
0 0 0 0
stand stand none 150
#0
#OBJECTS
#3001
oak wand~
a carved oak wand~
A slender oak wand lies in the grass.~
~
3 0 16385
10 5 5 'fireball' 0
1 120 0
#0
#$
`;
    const parsed = new DikuRomParser().parse(sampleAre);
    expect(parsed.zoneName).toBe('Test Vale');
    expect(parsed.rooms.length).toBe(1);
    expect(parsed.rooms[0].vnum).toBe(1001);
    expect(parsed.mobs.length).toBe(1);
    expect(parsed.mobs[0].level).toBe(5);
    expect(parsed.items.length).toBe(1);
  });
});
