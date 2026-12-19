import type { ClientSession } from '../../src/network/ClientSession.js';
import { AdminLogManager } from '../../src/world/AdminLogManager.js';
import type { LiveMob, LivePlayer } from '../../src/world/Entities.js';
import { Room } from '../../src/world/Room.js';
import { World } from '../../src/world/World.js';

export function createWorldAndUsers() {
  AdminLogManager.clearHistory();
  const { world } = createTestWorld();
  const admin = createTestPlayer({ characterId: 1, name: 'Aurelius', role: 'ADMIN' });
  const mortal = createTestPlayer({ characterId: 2, name: 'Roland', role: 'PLAYER' });
  world.players.set(admin.characterId, admin);
  world.players.set(mortal.characterId, mortal);
  return { world, admin, mortal };
}

function createMockSession(): ClientSession & { sentLines: string[] } {
  const sentLines: string[] = [];
  const mock = {
    id: 'test-session',
    protocol: 'WEBSOCKET',
    commandQueue: [],
    terminalWidth: 80,
    terminalHeight: 24,
    clientName: 'Vitest',
    gmcpEnabled: false,
    isQuietMode: false,
    missedMessages: [],
    colorEnabled: false,
    sentLines,
    send(text: string) {
      sentLines.push(text);
    },
    sendLine(text: string) {
      sentLines.push(text);
    },
    readAndClearMissed() {
      return [];
    },
    setEcho() {},
    sendGmcp() {},
    disconnect() {},
  };
  return mock as unknown as ClientSession & { sentLines: string[] };
}

export function createTestPlayer(overrides: Partial<LivePlayer> = {}): LivePlayer {
  const session = createMockSession();
  return {
    characterId: 1,
    accountId: 1,
    name: 'TestHero',
    characterClass: 'WARRIOR',
    role: 'PLAYER',
    level: 10,
    exp: 0,
    talentPoints: 0,
    ascensionExp: 0,
    trains: 2,
    practices: 5,
    gold: 100,
    bankGold: 0,
    hp: 200,
    apprenticeIds: new Set(),
    maxHp: 200,
    mana: 100,
    maxMana: 100,
    moves: 100,
    maxMoves: 100,
    stats: { str: 14, dex: 12, con: 14, int: 10, wis: 10 },
    roomId: 1,
    waitTicks: 0,
    mentorId: null,
    inventory: [],
    equipment: {},
    bestiary: new Map(),
    aliases: new Map(),
    talents: new Map(),
    keyring: new Set(),
    skillProficiency: new Map(),
    paragon: { might: 0, arcana: 0, fortune: 0 },
    evolvedSkills: new Set(),
    profession: null,
    materials: new Map(),
    knownRecipes: new Set(),
    relic: null,
    flags: { race: 'HUMAN' },
    session,
    mounts: new Map(),
    activeMountKey: null,
    clan: null,
    spellbook: { scribedSpells: new Set(), memorizedSpells: new Set() },
    mercenaries: new Map(),
    reputation: new Map(),
    ...overrides,
  };
}

export function createTestMob(overrides: Partial<LiveMob> = {}): LiveMob {
  return {
    instanceId: 'mob-1',
    templateId: 1,
    keywords: 'training dummy',
    shortDesc: 'a training dummy',
    longDesc: 'A training dummy stands here.',
    level: 5,
    hp: 100,
    maxHp: 100,
    damageDice: '1d6+2',
    expReward: 50,
    goldReward: 10,
    aiFlags: ['SENTINEL'],
    roomId: 1,
    ...overrides,
  };
}

export function createTestWorld(): { world: World; room: Room } {
  const world = new World();
  const room = new Room({
    id: 1,
    zoneId: 1,
    title: 'Test Arena',
    description: 'An empty testing chamber.',
    exits: {},
    flags: [],
  });
  world.rooms.set(1, room);
  return { world, room };
}
