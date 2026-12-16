import { describe, expect, it } from 'vitest';
import { ABILITIES, CLASS_CONFIG } from '../src/combat/Skills.js';
import {
  canWizardCastSpell,
  getMaxMemorizedSpells,
  getMaxScribedSpells,
} from '../src/commands/SpellbookCommands.js';
import { MAX_PLAYER_LEVEL } from '../src/world/Constants.js';
import { createTestMob, createTestPlayer, createTestWorld } from './helpers/testFixtures.js';

describe('7 New Classes & Wizard Vancian Spellbook', () => {
  it('registers all 7 new classes and their Level 1 -> MAX_PLAYER_LEVEL abilities', () => {
    for (const cls of ['PALADIN', 'NECROMANCER', 'RANGER', 'MONK', 'WIZARD', 'SHAMAN', 'DRUID'] as const) {
      expect(CLASS_CONFIG[cls]).toBeDefined();
    }
    expect(ABILITIES['judgement of dawn']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['soul harvest']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['apex predator']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['touch of death']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['wish of power']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['stormstrike']?.minLevel).toBe(MAX_PLAYER_LEVEL);
    expect(ABILITIES['celestial alignment']?.minLevel).toBe(MAX_PLAYER_LEVEL);
  });

  it('enforces Wizard spellbook scribing and memorization slot limits', () => {
    const { room } = createTestWorld();
    const wiz = createTestPlayer({
      characterClass: 'WIZARD',
      level: 30,
      mana: 400,
      maxMana: 400,
      spellbook: {
        scribedSpells: new Set(['arcane bolt', 'prism spray']),
        memorizedSpells: new Set(['arcane bolt']),
      },
    });

    expect(getMaxScribedSpells(wiz)).toBe(18);
    expect(getMaxMemorizedSpells(wiz)).toBe(7);
    expect(canWizardCastSpell(wiz, 'arcane bolt')).toBe(true);
    expect(canWizardCastSpell(wiz, 'prism spray')).toBe(false);

    const mob = createTestMob({ hp: 500, maxHp: 500 });
    room.mobs.set(mob.instanceId, mob);
    ABILITIES['arcane bolt'].execute(wiz, mob, room);
    expect(mob.hp).toBeLessThan(500);
  });
});
