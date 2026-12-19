import { randomUUID } from 'node:crypto';
import type { LiveItem, LiveMob, LivePlayer } from './Entities.js';
import { movePlayerToRoom } from './PlayerUtils.js';
import { Room } from './Room.js';
import type { World } from './World.js';

export const ASTRAL_SPIRE_SET_DEF = {
  name: 'AstralSpire',
  displayName: 'Regalia of the Endless Astral Spire',
  tiers: [
    { piecesRequired: 2, ac: 20, maxHp: 300, maxMana: 300, hitroll: 5, damroll: 5 },
    {
      piecesRequired: 4,
      ac: 40,
      str: 4,
      dex: 4,
      con: 4,
      int: 4,
      wis: 4,
      maxHp: 600,
      maxMana: 600,
      hitroll: 10,
      damroll: 10,
    },
    {
      piecesRequired: 8,
      ac: 75,
      str: 8,
      dex: 8,
      con: 8,
      int: 8,
      wis: 8,
      maxHp: 1200,
      maxMana: 1200,
      hitroll: 18,
      damroll: 18,
      affects: ['HASTE'],
    },
    {
      piecesRequired: 12,
      ac: 110,
      str: 12,
      dex: 12,
      con: 12,
      int: 12,
      wis: 12,
      maxHp: 2000,
      maxMana: 2000,
      hitroll: 26,
      damroll: 26,
      affects: ['HASTE', 'SANCTUARY'],
    },
    {
      piecesRequired: 16,
      ac: 160,
      str: 18,
      dex: 18,
      con: 18,
      int: 18,
      wis: 18,
      maxHp: 3500,
      maxMana: 3500,
      hitroll: 40,
      damroll: 40,
      affects: ['HASTE', 'SANCTUARY', 'FIRESHIELD'],
    },
  ],
};

interface TowerLootEntry {
  id: number;
  floor: number;
  item: LiveItem;
  rolls: Map<number, number>; // characterId -> roll (0 = passed, 1-100 = rolled)
  awardedTo?: string;
}

export interface ActiveTowerRun {
  runId: string;
  floor: number;
  currentRoomId: number;
  returnRoomId: number;
  participantIds: Set<number>;
  lootQueue: TowerLootEntry[];
  nextLootId: number;
  completed: boolean;
}

export const TOWER_SET_SHOP: Array<{
  key: string;
  name: string;
  cost: number;
  itemType: 'WEAPON' | 'ARMOR' | 'CONTAINER';
  wearSlot: string;
  baseProps: Record<string, unknown>;
}> = [
  {
    key: 'light',
    name: '{Y[Spire] Beacon of the Infinite Apex{x',
    cost: 14,
    itemType: 'ARMOR',
    wearSlot: 'LIGHT',
    baseProps: {
      ac: 10,
      wis: 4,
      int: 4,
      maxMana: 220,
      wearAffects: ['INFRAVISION', 'DETECT_INVIS'],
      minLevel: 100,
      bindOnEquip: true,
      value: 22000,
    },
  },
  {
    key: 'helm',
    name: '{M[Spire] Crown of the Endless Ascent{x',
    cost: 18,
    itemType: 'ARMOR',
    wearSlot: 'HEAD',
    baseProps: {
      ac: 24,
      int: 5,
      wis: 5,
      maxHp: 240,
      maxMana: 300,
      minLevel: 100,
      bindOnEquip: true,
      value: 28000,
    },
  },
  {
    key: 'neck',
    name: '{C[Spire] Starlight Ascendant Gorget{x',
    cost: 15,
    itemType: 'ARMOR',
    wearSlot: 'NECK',
    baseProps: {
      ac: 15,
      con: 4,
      wis: 4,
      maxHp: 220,
      wearSpell: 'bless',
      minLevel: 100,
      bindOnEquip: true,
      value: 24000,
    },
  },
  {
    key: 'chest',
    name: '{M[Spire] Sovereign Astral Aegis-Plate{x',
    cost: 25,
    itemType: 'ARMOR',
    wearSlot: 'BODY',
    baseProps: {
      ac: 44,
      str: 6,
      con: 6,
      maxHp: 480,
      maxMana: 240,
      minLevel: 100,
      bindOnEquip: true,
      value: 38000,
    },
  },
  {
    key: 'cloak',
    name: '{C[Spire] Mantle of the Astral Void{x',
    cost: 16,
    itemType: 'CONTAINER',
    wearSlot: 'BACK',
    baseProps: {
      ac: 16,
      dex: 5,
      int: 4,
      capacity: 40,
      maxMana: 200,
      minLevel: 100,
      bindOnEquip: true,
      value: 25000,
    },
  },
  {
    key: 'belt',
    name: '{R[Spire] Girdle of the Collapsing Spire{x',
    cost: 15,
    itemType: 'ARMOR',
    wearSlot: 'WAIST',
    baseProps: {
      ac: 16,
      str: 5,
      con: 5,
      damroll: 6,
      maxHp: 200,
      minLevel: 100,
      bindOnEquip: true,
      value: 24000,
    },
  },
  {
    key: 'arms',
    name: '{M[Spire] Vambraces of Celestial Might{x',
    cost: 16,
    itemType: 'ARMOR',
    wearSlot: 'ARMS',
    baseProps: {
      ac: 20,
      str: 4,
      dex: 4,
      hitroll: 6,
      damroll: 6,
      minLevel: 100,
      bindOnEquip: true,
      value: 25000,
    },
  },
  {
    key: 'hands',
    name: '{M[Spire] Gauntlets of the Celestial Spire{x',
    cost: 16,
    itemType: 'ARMOR',
    wearSlot: 'HANDS',
    baseProps: {
      ac: 20,
      str: 5,
      dex: 5,
      hitroll: 8,
      damroll: 9,
      minLevel: 100,
      bindOnEquip: true,
      value: 25000,
    },
  },
  {
    key: 'bracer',
    name: '{C[Spire] Chrono-Warp Spire Bracer{x',
    cost: 15,
    itemType: 'ARMOR',
    wearSlot: 'WRIST',
    baseProps: {
      ac: 14,
      dex: 4,
      hitroll: 5,
      damroll: 5,
      wearSpell: 'haste',
      minLevel: 100,
      bindOnEquip: true,
      value: 23000,
    },
  },
  {
    key: 'ring',
    name: '{Y[Spire] Loop of Infinite Floors{x',
    cost: 18,
    itemType: 'ARMOR',
    wearSlot: 'FINGER',
    baseProps: {
      ac: 14,
      str: 4,
      dex: 4,
      con: 4,
      int: 4,
      wis: 4,
      maxHp: 220,
      maxMana: 220,
      wearSpell: 'sanctuary',
      minLevel: 100,
      bindOnEquip: true,
      value: 30000,
    },
  },
  {
    key: 'legs',
    name: '{M[Spire] Legplates of the Astral Vanguard{x',
    cost: 20,
    itemType: 'ARMOR',
    wearSlot: 'LEGS',
    baseProps: { ac: 26, con: 5, dex: 4, maxHp: 300, minLevel: 100, bindOnEquip: true, value: 29000 },
  },
  {
    key: 'boots',
    name: '{M[Spire] Greaves of the Void-Climber{x',
    cost: 16,
    itemType: 'ARMOR',
    wearSlot: 'FEET',
    baseProps: {
      ac: 20,
      dex: 6,
      con: 4,
      hitroll: 7,
      maxHp: 200,
      minLevel: 100,
      bindOnEquip: true,
      value: 25000,
    },
  },
  {
    key: 'weapon',
    name: '{M[Spire] Starfall Infinity Blade{x',
    cost: 30,
    itemType: 'WEAPON',
    wearSlot: 'WIELD',
    baseProps: {
      damageDice: '14d12+70',
      damageType: 'SLASH',
      hitroll: 14,
      damroll: 16,
      str: 6,
      procSpell: 'meteor swarm',
      procChance: 28,
      minLevel: 100,
      bindOnEquip: true,
      value: 45000,
    },
  },
  {
    key: 'offhand',
    name: '{M[Spire] Eclipse Fang Stiletto{x',
    cost: 24,
    itemType: 'WEAPON',
    wearSlot: 'WIELD',
    baseProps: {
      damageDice: '11d10+48',
      damageType: 'PIERCE',
      hitroll: 12,
      damroll: 12,
      dex: 6,
      procSpell: 'life drain',
      procChance: 28,
      minLevel: 100,
      bindOnEquip: true,
      value: 36000,
    },
  },
  {
    key: 'shield',
    name: '{Y[Spire] Bulwark of the Eternal Spire{x',
    cost: 24,
    itemType: 'ARMOR',
    wearSlot: 'SHIELD',
    baseProps: { ac: 30, con: 6, str: 4, maxHp: 380, minLevel: 100, bindOnEquip: true, value: 35000 },
  },
  {
    key: 'hold',
    name: '{C[Spire] Orb of Infinite Ascension{x',
    cost: 24,
    itemType: 'ARMOR',
    wearSlot: 'HOLD',
    baseProps: {
      ac: 12,
      int: 7,
      wis: 7,
      maxMana: 420,
      hitroll: 6,
      minLevel: 100,
      bindOnEquip: true,
      value: 34000,
    },
  },
];

const TOWER_TRASH_NAMES = [
  'Spire Rift-Warden',
  'Astral Clockwork Myrmidon',
  'Void-Touched Inquisitor',
  'Starforged Executioner',
  'Chrono-Shifted Arcanist',
];

const TOWER_BOSS_TITLES = [
  'Archon of the Fifth Spire',
  'Colossus of the Astral Vault',
  'Sovereign of Shattered Time',
  'Harbinger of the Endless Abyss',
  'Celestial Apex Overlord',
];

export class EndlessTowerManager {
  private static runsById = new Map<string, ActiveTowerRun>();
  private static playerToRunId = new Map<number, string>();
  private static roomIdToRunId = new Map<number, string>();
  private static nextVirtualRoomId = 950_000;

  public static getTokens(player: LivePlayer): number {
    return Number(player.flags['tower_tokens'] ?? 0);
  }

  public static getHighestFloor(player: LivePlayer): number {
    return Number(player.flags['tower_best_floor'] ?? 0);
  }

  public static getRunForPlayer(player: LivePlayer): ActiveTowerRun | undefined {
    const runId = this.playerToRunId.get(player.characterId);
    return runId ? this.runsById.get(runId) : undefined;
  }

  public static buildScaledTowerItem(
    entry: (typeof TOWER_SET_SHOP)[number],
    highestFloor: number,
    _?: World,
  ): LiveItem {
    const tierBonus = Math.max(0, Math.floor(highestFloor / 5));
    const props: Record<string, unknown> = {
      ...entry.baseProps,
      spireFloorScale: highestFloor,
      setName: 'AstralSpire',
    };

    if (typeof props.ac === 'number') props.ac += tierBonus * 2;
    if (typeof props.hitroll === 'number') props.hitroll += tierBonus;
    if (typeof props.damroll === 'number') props.damroll += tierBonus;
    if (typeof props.maxHp === 'number') props.maxHp += tierBonus * 25;
    if (typeof props.maxMana === 'number') props.maxMana += tierBonus * 25;

    const floorSuffix = highestFloor > 0 ? ` {C[Floor ${highestFloor}]{x` : '';
    return {
      templateId: 0,
      keywords: `${entry.name
        .replace(/\{[a-zA-Z]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, '')} spire tower`,
      shortDesc: `${entry.name}${floorSuffix}`,
      longDesc: `${entry.name}${floorSuffix} gleams with ascended tower energy.`,
      itemType: entry.itemType,
      wearSlot: entry.wearSlot,
      setName: 'AstralSpire',
      properties: props,
    };
  }
  public static startRun(members: LivePlayer[], world: World): ActiveTowerRun {
    const runId = randomUUID();
    const returnRoomId = members[0].roomId;
    const participantIds = new Set(members.map((m) => m.characterId));

    const run: ActiveTowerRun = {
      runId,
      floor: 0,
      currentRoomId: 0,
      returnRoomId,
      participantIds,
      lootQueue: [],
      nextLootId: 1,
      completed: false,
    };

    this.runsById.set(runId, run);
    for (const m of members) {
      this.playerToRunId.set(m.characterId, runId);
    }

    this.advanceToNextFloor(run, world);
    return run;
  }

  public static advanceToNextFloor(run: ActiveTowerRun, world: World): void {
    const oldRoomId = run.currentRoomId;
    run.floor += 1;
    const isBossFloor = run.floor % 5 === 0;
    const newRoomId = this.nextVirtualRoomId++;
    run.currentRoomId = newRoomId;
    this.roomIdToRunId.set(newRoomId, run.runId);

    const activeMembers = Array.from(run.participantIds)
      .map((id) => world.players.get(id))
      .filter((p): p is LivePlayer => Boolean(p));

    const baseLevel = Math.max(50, ...activeMembers.map((p) => p.level));
    const mobLevel = baseLevel + Math.floor(run.floor * 1.5);

    const floorRoom = new Room({
      id: newRoomId,
      zoneId: 1,
      title: isBossFloor
        ? `{R[Endless Spire — Floor ${run.floor}: BOSS CHAMBER]{x`
        : `{M[Endless Spire — Floor ${run.floor}]{x`,
      description: isBossFloor
        ? `A colossal astral guardian bars the ascent on Floor ${run.floor}! Defeat the boss to claim bonus tokens & advance.`
        : `Shimmering starlight walls enclose Floor ${run.floor} of the Endless Spire. Defeat all guardians to ascend automatically!`,
      exits: { leave: { targetRoomId: run.returnRoomId } },
      flags: [],
    });

    if (isBossFloor) {
      const bossTitle = TOWER_BOSS_TITLES[(Math.floor(run.floor / 5) - 1) % TOWER_BOSS_TITLES.length];
      const bossHp = Math.round((9000 + mobLevel * 140) * (1 + run.floor * 0.06));
      const bossMob: LiveMob = {
        instanceId: randomUUID(),
        templateId: 0,
        keywords: `spire boss floor${run.floor} guardian`,
        shortDesc: `{R${bossTitle} (Floor ${run.floor} Boss){x`,
        longDesc: `{R${bossTitle}{x towers over Floor ${run.floor}, radiating lethal cosmic energy!`,
        level: mobLevel + 2,
        hp: bossHp,
        maxHp: bossHp,
        damageDice: `${Math.max(8, Math.floor(mobLevel / 7))}d12+${Math.round(mobLevel * 1.1)}`,
        expReward: mobLevel * 220,
        goldReward: mobLevel * 60,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'BOSS_CLEAVE'],
        roomId: newRoomId,
      };
      floorRoom.mobs.set(bossMob.instanceId, bossMob);
    } else {
      const count = Math.min(4, 2 + Math.floor(run.floor / 6));
      for (let i = 0; i < count; i++) {
        const name = TOWER_TRASH_NAMES[(run.floor + i) % TOWER_TRASH_NAMES.length];
        const hp = Math.round((2400 + mobLevel * 55) * (1 + run.floor * 0.05));
        const mob: LiveMob = {
          instanceId: randomUUID(),
          templateId: 0,
          keywords: `${name.toLowerCase().replace(/[^a-z0-9\s]/g, '')} spire guardian`,
          shortDesc: `{C${name} [F${run.floor}]{x`,
          longDesc: `{C${name}{x stands guard on Floor ${run.floor} of the Endless Spire.`,
          level: mobLevel,
          hp,
          maxHp: hp,
          damageDice: `${Math.max(5, Math.floor(mobLevel / 9))}d10+${Math.round(mobLevel * 0.75)}`,
          expReward: mobLevel * 85,
          goldReward: mobLevel * 22,
          aiFlags: ['SENTINEL', 'AGGRESSIVE'],
          roomId: newRoomId,
        };
        floorRoom.mobs.set(mob.instanceId, mob);
      }
    }

    world.rooms.set(newRoomId, floorRoom);

    for (const member of activeMembers) {
      movePlayerToRoom(member, floorRoom, world, {
        departMsg: `${member.name} ascends to Floor ${run.floor}!`,
        arriveMsg: `${member.name} materializes on Floor ${run.floor} of the Endless Spire!`,
      });
      member.session.sendLine(
        `\r\n{M*** ENDLESS SPIRE — FLOOR ${run.floor}${isBossFloor ? ' (BOSS FLOOR!)' : ''} ***{x`,
      );
    }

    if (oldRoomId > 0) {
      this.roomIdToRunId.delete(oldRoomId);
      world.rooms.delete(oldRoomId);
    }
  }

  public static onMobKilledInTower(_: LiveMob, room: Room, world: World): void {
    const runId = this.roomIdToRunId.get(room.id);
    if (!runId) return;
    const run = this.runsById.get(runId);
    if (!run || run.completed) return;

    const isBoss = run.floor % 5 === 0;
    const dropChance = isBoss ? 1.0 : 0.35;

    // Queue floor-scaled rare equipment drop for post-run group rolling
    if (Math.random() < dropChance) {
      const template = TOWER_SET_SHOP[(run.floor + run.nextLootId) % TOWER_SET_SHOP.length];
      const item = this.buildScaledTowerItem(template, run.floor, world);
      const lootEntry: TowerLootEntry = {
        id: run.nextLootId++,
        floor: run.floor,
        item,
        rolls: new Map(),
      };
      run.lootQueue.push(lootEntry);
      room.broadcast(
        `{Y[Tower Loot Queued #${lootEntry.id}] ${item.shortDesc} added to the run's post-climb roll chest!{x`,
      );
    }

    // Check if floor is completely cleared -> award Tower Tokens & auto-advance!
    if (room.mobs.size === 0) {
      const tokenGain = isBoss ? 3 : 1;
      for (const p of room.players.values()) {
        const curTokens = this.getTokens(p);
        p.flags['tower_tokens'] = curTokens + tokenGain;
        const best = this.getHighestFloor(p);
        if (run.floor > best) {
          p.flags['tower_best_floor'] = run.floor;
        }
        p.session.sendLine(
          `{G[Floor ${run.floor} Cleared!] You earned +${tokenGain} Tower Token(s) (Total: ${curTokens + tokenGain} | Best Floor: ${Math.max(best, run.floor)}).{x`,
        );
      }
      this.advanceToNextFloor(run, world);
    }
  }

  public static finishRun(player: LivePlayer, world: World): ActiveTowerRun | undefined {
    const run = this.getRunForPlayer(player);
    if (!run) return undefined;

    if (!run.completed) {
      run.completed = true;
      const dest = world.rooms.get(run.returnRoomId) ?? world.rooms.get(1)!;
      for (const id of run.participantIds) {
        const m = world.players.get(id);
        if (m && m.roomId === run.currentRoomId) {
          movePlayerToRoom(m, dest, world, {
            departMsg: `${m.name} exits the Endless Spire.`,
            arriveMsg: `${m.name} steps out of the Endless Spire portal (Cleared Floor ${run.floor - 1}).`,
          });
        }
      }
      this.roomIdToRunId.delete(run.currentRoomId);
      world.rooms.delete(run.currentRoomId);

      // If solo run, auto-award all queued items straight to the solo player!
      if (run.participantIds.size === 1) {
        for (const entry of run.lootQueue) {
          if (!entry.awardedTo) {
            entry.awardedTo = player.name;
            player.inventory.push(entry.item);
            player.session.sendLine(`{G[Solo Tower Chest] Received ${entry.item.shortDesc}!{x`);
          }
        }
        this.cleanupRun(run);
      } else if (run.lootQueue.length === 0) {
        this.cleanupRun(run);
      } else {
        for (const id of run.participantIds) {
          world.players
            .get(id)
            ?.session.sendLine(
              `\r\n{Y*** [TOWER COMPLETE] ${run.lootQueue.length} item(s) await group rolls! Type 'tower loot' and 'tower roll <#>' or 'tower pass <#>'. ***{x`,
            );
        }
      }
    }
    return run;
  }

  public static rollOnLoot(player: LivePlayer, lootId: number, pass: boolean, world: World): boolean {
    const run = this.getRunForPlayer(player);
    if (!run?.completed) return false;
    const entry = run.lootQueue.find((e) => e.id === lootId);
    if (!entry || entry.awardedTo) return false;
    if (entry.rolls.has(player.characterId)) {
      player.session.sendLine(`You have already rolled/passed on item #${lootId}.`);
      return true;
    }

    const rollVal = pass ? 0 : 1 + Math.floor(Math.random() * 100);
    entry.rolls.set(player.characterId, rollVal);

    for (const id of run.participantIds) {
      const m = world.players.get(id);
      if (!m) continue;
      m.session.sendLine(
        pass
          ? `{D[Tower Loot #${lootId}] ${player.name} passes on ${entry.item.shortDesc}.{x`
          : `{C[Tower Loot #${lootId}] ${player.name} rolls ${rollVal} (1-100) for ${entry.item.shortDesc}!{x`,
      );
    }

    // Check if all online participants have rolled or passed
    const onlineMembers = Array.from(run.participantIds)
      .map((id) => world.players.get(id))
      .filter((p): p is LivePlayer => Boolean(p));

    if (onlineMembers.every((m) => entry.rolls.has(m.characterId))) {
      let winner: LivePlayer | null = null;
      let highest = 0;
      for (const m of onlineMembers) {
        const r = entry.rolls.get(m.characterId) ?? 0;
        if (r > highest) {
          highest = r;
          winner = m;
        }
      }
      if (winner) {
        entry.awardedTo = winner.name;
        winner.inventory.push(entry.item);
        for (const m of onlineMembers) {
          m.session.sendLine(
            `{G*** [TOWER LOOT WON] ${winner.name} wins ${entry.item.shortDesc} with a roll of ${highest}! ***{x`,
          );
        }
      } else {
        entry.awardedTo = 'Passed by all';
      }

      if (run.lootQueue.every((e) => Boolean(e.awardedTo))) {
        this.cleanupRun(run);
      }
    }
    return true;
  }

  private static cleanupRun(run: ActiveTowerRun): void {
    for (const id of run.participantIds) {
      if (this.playerToRunId.get(id) === run.runId) {
        this.playerToRunId.delete(id);
      }
    }
    this.runsById.delete(run.runId);
  }
}
