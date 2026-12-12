import { describe, expect, it } from 'vitest';
import { createTestPlayer, createTestWorld } from './helpers/testFixtures.js';
import { ArenaManager } from '../src/combat/ArenaManager.js';
import { addKeyToKeyring, hasKeyForDoor } from '../src/commands/KeyringCommands.js';

describe('Arena Duels & Player Keyring', () => {
  it('handles challenge, acceptance, stake escrow, and spectator wagers', () => {
    const { world, room } = createTestWorld();
    const p1 = createTestPlayer({ characterId: 101, name: 'Aldric', gold: 500 });
    const p2 = createTestPlayer({ characterId: 102, name: 'Vesper', gold: 500 });
    const spec = createTestPlayer({ characterId: 103, name: 'Bettor', gold: 300 });

    room.players.set(p1.characterId, p1);
    room.players.set(p2.characterId, p2);
    room.players.set(spec.characterId, spec);
    world.players.set(p1.characterId, p1);
    world.players.set(p2.characterId, p2);
    world.players.set(spec.characterId, spec);

    const ch = ArenaManager.issueChallenge(p1, p2, 100);
    expect(ch.ok).toBe(true);

    const acc = ArenaManager.acceptChallenge(p2, world);
    expect(acc.ok).toBe(true);
    expect(p1.gold).toBe(400);
    expect(p2.gold).toBe(400);
    expect(p1.pvpTargetId).toBe(p2.characterId);

    const bet = ArenaManager.placeWager(spec, p1, 50);
    expect(bet.ok).toBe(true);
    expect(spec.gold).toBe(250);
  });

  it('adds looted keys to permanent keyring and unlocks matching doors', () => {
    const { world } = createTestWorld();
    const player = createTestPlayer();
    const cryptKey = {
      templateId: 42,
      keywords: 'skeleton crypt key',
      shortDesc: 'a tarnished skeleton key',
      longDesc: 'An old key.',
      itemType: 'KEY' as const,
      wearSlot: null,
      properties: { keyId: 42 },
    };

    expect(hasKeyForDoor(player, 42, world)).toBe(false);
    expect(addKeyToKeyring(player, cryptKey)).toBe(true);
    expect(player.keyring.has(42)).toBe(true);
    expect(hasKeyForDoor(player, 42, world)).toBe(true);
  });
});
