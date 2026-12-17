import { randomUUID } from 'node:crypto';
import type { LiveMob, LivePlayer } from './Entities.js';
import { movePlayerToRoom } from './PlayerUtils.js';
import { Room } from './Room.js';
import type { World } from './World.js';

export interface RaidBossDef {
  bossKey: string;
  name: string;
  keywords: string;
  level: number;
  maxHp: number;
  damageDice: string;
  expReward: number;
  goldReward: number;
  tokenReward: number;
  telegraphSpell: string;
  telegraphDamage: number;
  aiFlags: string[];
}

export interface RaidWingDef {
  key: string;
  name: string;
  minLevel: number;
  recommendedPlayers: string;
  description: string;
  bosses: [RaidBossDef, RaidBossDef, RaidBossDef];
}

export const RAID_WINGS: Record<string, RaidWingDef> = {
  void_vault: {
    key: 'void_vault',
    name: 'Sunken Vault of the Void-Forged',
    minLevel: 100,
    recommendedPlayers: '2-6 Players (or Solo + Mercenary)',
    description: 'An ancient subterranean vault sealed beneath the Abyssal Rift.',
    bosses: [
      {
        bossKey: 'void_herald',
        name: '{MVoid-Herald Kaelis{x',
        keywords: 'void herald kaelis boss',
        level: 102,
        maxHp: 18000,
        damageDice: '14d12+75',
        expReward: 45000,
        goldReward: 12000,
        tokenReward: 3,
        telegraphSpell: 'Void Nova',
        telegraphDamage: 650,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'FACTION_ABYSSAL', 'WEAK_FORCE'],
      },
      {
        bossKey: 'abyssal_engine',
        name: '{RThe Abyssal Engine{x',
        keywords: 'abyssal engine construct boss',
        level: 104,
        maxHp: 22000,
        damageDice: '15d12+85',
        expReward: 55000,
        goldReward: 15000,
        tokenReward: 4,
        telegraphSpell: 'Core Meltdown',
        telegraphDamage: 800,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'FACTION_ABYSSAL', 'WEAK_BLUDGEON'],
      },
      {
        bossKey: 'prelate_xarvok',
        name: '{MHigh Prelate Xar’vok{x',
        keywords: 'high prelate xarvok boss',
        level: 106,
        maxHp: 28000,
        damageDice: '16d12+95',
        expReward: 75000,
        goldReward: 22000,
        tokenReward: 6,
        telegraphSpell: 'Oblivion Singularity',
        telegraphDamage: 980,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'BOSS_CLEAVE', 'FACTION_ABYSSAL', 'WEAK_PIERCE'],
      },
    ],
  },
  shattered_sun: {
    key: 'shattered_sun',
    name: 'Citadel of the Shattered Sun',
    minLevel: 105,
    recommendedPlayers: '3-6 Players',
    description: 'A blinding sky-citadel suspended above the Dragonspire Peaks.',
    bosses: [
      {
        bossKey: 'solaris_inquisitor',
        name: '{YSolaris Grand Inquisitor{x',
        keywords: 'solaris grand inquisitor boss',
        level: 107,
        maxHp: 26000,
        damageDice: '16d12+92',
        expReward: 68000,
        goldReward: 18000,
        tokenReward: 4,
        telegraphSpell: 'Blinding Judgment',
        telegraphDamage: 850,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'FACTION_DRAGONKIN', 'WEAK_SLASH'],
      },
      {
        bossKey: 'pyrelord_ignivar',
        name: '{RPyre-Lord Ignivar{x',
        keywords: 'pyrelord ignivar dragon boss',
        level: 109,
        maxHp: 32000,
        damageDice: '17d12+102',
        expReward: 82000,
        goldReward: 24000,
        tokenReward: 5,
        telegraphSpell: 'Supernova Breath',
        telegraphDamage: 1050,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'FACTION_DRAGONKIN', 'RES_FIRE'],
      },
      {
        bossKey: 'seraphina_dawn',
        name: '{YSeraphina, Fallen Dawn{x',
        keywords: 'seraphina fallen dawn boss',
        level: 111,
        maxHp: 38000,
        damageDice: '18d12+112',
        expReward: 105000,
        goldReward: 32000,
        tokenReward: 8,
        telegraphSpell: 'Apocalypse Flare',
        telegraphDamage: 1250,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'BOSS_CLEAVE', 'FACTION_DRAGONKIN'],
      },
    ],
  },
  astral_core: {
    key: 'astral_core',
    name: 'The Astral Nexus Core',
    minLevel: 110,
    recommendedPlayers: '4-6 Players',
    description: 'The beating heart of eternity where time and reality converge.',
    bosses: [
      {
        bossKey: 'chrono_zero',
        name: '{CChrono-Sentinel Zero{x',
        keywords: 'chrono sentinel zero boss',
        level: 112,
        maxHp: 36000,
        damageDice: '18d12+110',
        expReward: 95000,
        goldReward: 28000,
        tokenReward: 6,
        telegraphSpell: 'Temporal Collapse',
        telegraphDamage: 1150,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'FACTION_ASTRAL', 'WEAK_BLUDGEON'],
      },
      {
        bossKey: 'astral_nyx',
        name: '{MAstral Weaver Nyx{x',
        keywords: 'astral weaver nyx boss',
        level: 114,
        maxHp: 44000,
        damageDice: '19d12+122',
        expReward: 120000,
        goldReward: 36000,
        tokenReward: 8,
        telegraphSpell: 'Starfall Cataclysm',
        telegraphDamage: 1380,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'FACTION_ASTRAL', 'WEAK_FORCE'],
      },
      {
        bossKey: 'architect_vaelthar',
        name: '{RVael’thar, Architect of Eternity{x',
        keywords: 'vaelthar architect eternity boss',
        level: 115,
        maxHp: 55000,
        damageDice: '20d12+140',
        expReward: 160000,
        goldReward: 50000,
        tokenReward: 12,
        telegraphSpell: 'Unmaking of Worlds',
        telegraphDamage: 1650,
        aiFlags: ['SENTINEL', 'AGGRESSIVE', 'ENRAGE_50', 'BOSS_CLEAVE', 'FACTION_ASTRAL', 'WEAK_FORCE'],
      },
    ],
  },
};
export interface ActiveRaidInstance {
  instanceId: string;
  wingKey: string;
  roomIds: number[];
  returnRoomId: number;
  bossMobToMeta: Map<string, { wingKey: string; boss: RaidBossDef }>;
}

export const RAID_TOKEN_SHOP: Array<{
  key: string;
  slot: string;
  name: string;
  cost: number;
  itemType: 'WEAPON' | 'ARMOR';
  wearSlot: string;
  properties: Record<string, unknown>;
}> = [
  {
    key: 'weapon',
    slot: 'WIELD',
    name: '{M[Raid] Infinity Edge, Blade of the Nexus{x',
    cost: 25,
    itemType: 'WEAPON',
    wearSlot: 'WIELD',
    properties: {
      damageDice: '15d12+75',
      damageType: 'SLASH',
      hitroll: 16,
      damroll: 18,
      str: 7,
      procSpell: 'meteor swarm',
      procChance: 32,
      minLevel: 105,
      bindOnEquip: true,
      value: 50000,
    },
  },
  {
    key: 'staff',
    slot: 'WIELD',
    name: '{C[Raid] Eternity’s Pillar Quarterstaff{x',
    cost: 25,
    itemType: 'WEAPON',
    wearSlot: 'WIELD',
    properties: {
      damageDice: '14d12+70',
      damageType: 'BLUDGEON',
      hitroll: 16,
      damroll: 16,
      dex: 6,
      wis: 7,
      int: 7,
      maxMana: 350,
      minLevel: 105,
      bindOnEquip: true,
      value: 48000,
    },
  },
  {
    key: 'chest',
    slot: 'BODY',
    name: '{M[Raid] Astral Nexus Worldplate{x',
    cost: 20,
    itemType: 'ARMOR',
    wearSlot: 'BODY',
    properties: {
      ac: 48,
      str: 7,
      con: 7,
      maxHp: 550,
      maxMana: 250,
      minLevel: 105,
      bindOnEquip: true,
      value: 40000,
    },
  },
  {
    key: 'helm',
    slot: 'HEAD',
    name: '{M[Raid] Crown of the Timeless Sovereign{x',
    cost: 15,
    itemType: 'ARMOR',
    wearSlot: 'HEAD',
    properties: {
      ac: 26,
      int: 6,
      wis: 6,
      maxHp: 260,
      maxMana: 320,
      minLevel: 105,
      bindOnEquip: true,
      value: 30000,
    },
  },
  {
    key: 'trinket',
    slot: 'HOLD',
    name: '{Y[Raid] Heart of the Astral Nexus{x',
    cost: 18,
    itemType: 'ARMOR',
    wearSlot: 'HOLD',
    properties: {
      ac: 14,
      str: 5,
      dex: 5,
      con: 5,
      int: 5,
      wis: 5,
      hitroll: 8,
      damroll: 8,
      maxHp: 300,
      maxMana: 300,
      wearSpell: 'sanctuary',
      minLevel: 105,
      bindOnEquip: true,
      value: 35000,
    },
  },
];

export class RaidManager {
  private static activeRaids = new Map<string, ActiveRaidInstance>();
  private static nextVirtualRoomId = 900_000;
  private static activeBossTelegraphs = new Map<
    string,
    { spellName: string; damage: number; expiresAt: number }
  >();

  public static getCurrentWeekKey(): string {
    const now = new Date();
    const yearStart = new Date(Date.UTC(now.getUTCFullYear(), 0, 1));
    const weekNum = Math.ceil(
      ((now.getTime() - yearStart.getTime()) / 86_400_000 + yearStart.getUTCDay() + 1) / 7,
    );
    return `${now.getUTCFullYear()}-W${String(weekNum).padStart(2, '0')}`;
  }

  public static isBossLockedOut(player: LivePlayer, bossKey: string): boolean {
    const week = this.getCurrentWeekKey();
    return Boolean(player.flags[`raid_lock_${week}_${bossKey}`]);
  }

  public static getRaidTokens(player: LivePlayer): number {
    return Number(player.flags['raid_tokens'] ?? 0);
  }

  public static getAvailableWings(world?: World): RaidWingDef[] {
    if (world && world.raidWings.size > 0) {
      return Array.from(world.raidWings.values()).map((rw) => ({
        key: rw.wingKey,
        name: rw.name,
        minLevel: rw.minLevel,
        recommendedPlayers: rw.recommendedPlayers,
        description: rw.description,
        bosses: rw.bosses as [RaidBossDef, RaidBossDef, RaidBossDef],
      }));
    }
    return Object.values(RAID_WINGS);
  }

  public static getWing(wingKey: string, world?: World): RaidWingDef | undefined {
    return this.getAvailableWings(world).find((w) => w.key === wingKey);
  }

  public static createRaidInstance(
    wingKey: string,
    members: LivePlayer[],
    world: World,
  ): ActiveRaidInstance | null {
    const wing = this.getWing(wingKey, world);
    if (!wing || members.length === 0) return null;

    const instanceId = randomUUID();
    const returnRoomId = members[0].roomId;
    const baseId = this.nextVirtualRoomId;
    this.nextVirtualRoomId += 10;

    // 4-room linear raid wing: Entrance Staging -> Boss 1 -> Boss 2 -> Boss 3
    const roomIds = [baseId, baseId + 1, baseId + 2, baseId + 3];
    const bossMobToMeta = new Map<string, { wingKey: string; boss: RaidBossDef }>();

    const titles = [
      `{M[${wing.name}] — Astral Staging Hall{x`,
      `{M[${wing.name}] — Chamber I: ${wing.bosses[0].name.replace(/\{[a-zA-Z]/g, '')}{x`,
      `{M[${wing.name}] — Chamber II: ${wing.bosses[1].name.replace(/\{[a-zA-Z]/g, '')}{x`,
      `{M[${wing.name}] — Inner Sanctum: ${wing.bosses[2].name.replace(/\{[a-zA-Z]/g, '')}{x`,
    ];

    for (let i = 0; i < 4; i++) {
      const exits: Record<string, { targetRoomId: number }> = {};
      if (i > 0) exits['south'] = { targetRoomId: roomIds[i - 1] };
      if (i < 3) exits['north'] = { targetRoomId: roomIds[i + 1] };
      if (i === 0) exits['leave'] = { targetRoomId: returnRoomId };

      const room = new Room({
        id: roomIds[i],
        zoneId: 1,
        title: titles[i],
        description:
          i === 0
            ? `${wing.description} Type 'north' to engage Boss 1, or 'leave' / 'raid leave' to exit.`
            : `Cosmic energy crackles across the raid chamber. Defeat the guardian to advance!`,
        exits,
        flags: i === 0 ? ['SAFE', 'NO_MOB'] : [],
      });

      if (i >= 1) {
        const bDef = wing.bosses[i - 1];
        const mobInstId = randomUUID();
        const mob: LiveMob = {
          instanceId: mobInstId,
          templateId: 0,
          keywords: bDef.keywords,
          shortDesc: bDef.name,
          longDesc: `${bDef.name} towers over the raid chamber, radiating overwhelming power!`,
          level: bDef.level,
          hp: bDef.maxHp,
          maxHp: bDef.maxHp,
          damageDice: bDef.damageDice,
          expReward: bDef.expReward,
          goldReward: bDef.goldReward,
          aiFlags: [...bDef.aiFlags],
          roomId: room.id,
        };
        room.mobs.set(mobInstId, mob);
        bossMobToMeta.set(mobInstId, { wingKey: wing.key, boss: bDef });
      }

      world.rooms.set(room.id, room);
    }

    const inst: ActiveRaidInstance = {
      instanceId,
      wingKey: wing.key,
      roomIds,
      returnRoomId,
      bossMobToMeta,
    };
    this.activeRaids.set(instanceId, inst);

    const entrance = world.rooms.get(roomIds[0])!;
    for (const member of members) {
      movePlayerToRoom(member, entrance, world, {
        departMsg: `${member.name} enters the raid portal to ${wing.name}!`,
        arriveMsg: `${member.name} steps into the raid staging hall.`,
      });
    }

    return inst;
  }

  public static processRaidBossRound(mob: LiveMob, fighters: LivePlayer[], room: Room): void {
    const existing = this.activeBossTelegraphs.get(mob.instanceId);
    const now = Date.now();

    if (existing) {
      if (now >= existing.expiresAt) {
        this.activeBossTelegraphs.delete(mob.instanceId);
        room.broadcast(
          `\r\n{R*** [RAID WIPE MECHANIC] ${mob.shortDesc} unleashes ${existing.spellName} for ${existing.damage} arcane damage to the entire raid! ***{x`,
        );
        for (const p of fighters) {
          p.hp = Math.max(1, p.hp - existing.damage);
          p.session.sendLine(`{R${existing.spellName} sears you for ${existing.damage} damage!{x`);
        }
      }
      return;
    }

    // 28% chance each combat round for a raid boss to begin an interruptible cast
    for (const inst of this.activeRaids.values()) {
      const meta = inst.bossMobToMeta.get(mob.instanceId);
      if (!meta) continue;
      if (Math.random() < 0.28) {
        this.activeBossTelegraphs.set(mob.instanceId, {
          spellName: meta.boss.telegraphSpell,
          damage: meta.boss.telegraphDamage,
          expiresAt: now + 3200,
        });
        room.broadcast(
          `\r\n{Y*** [INTERRUPTIBLE CAST] ${mob.shortDesc} begins channeling ${meta.boss.telegraphSpell}! Type 'interrupt' immediately! ***{x`,
        );
      }
      break;
    }
  }

  public static tryInterruptBoss(player: LivePlayer, mob: LiveMob, room: Room): boolean {
    const telegraph = this.activeBossTelegraphs.get(mob.instanceId);
    if (!telegraph) return false;

    this.activeBossTelegraphs.delete(mob.instanceId);
    const staggerDmg = Math.max(150, player.level * 8);
    mob.hp = Math.max(1, mob.hp - staggerDmg);
    room.broadcast(
      `\r\n{G*** [INTERRUPTED!] ${player.name} shatters ${mob.shortDesc}'s ${telegraph.spellName} and staggers them for ${staggerDmg} damage! ***{x`,
    );
    return true;
  }

  public static onRaidBossKilled(mob: LiveMob, room: Room): void {
    this.activeBossTelegraphs.delete(mob.instanceId);
    for (const inst of this.activeRaids.values()) {
      const meta = inst.bossMobToMeta.get(mob.instanceId);
      if (!meta) continue;

      const week = this.getCurrentWeekKey();
      const lockKey = `raid_lock_${week}_${meta.boss.bossKey}`;
      for (const member of room.players.values()) {
        if (member.flags[lockKey]) {
          member.session.sendLine(
            `{Y[Raid Lockout] You have already claimed weekly Astral Raid Tokens from ${meta.boss.name} this week (${week}).{x`,
          );
          continue;
        }
        member.flags[lockKey] = true;
        const curTokens = this.getRaidTokens(member);
        member.flags['raid_tokens'] = curTokens + meta.boss.tokenReward;
        member.session.sendLine(
          `\r\n{M*** [RAID VICTORY] You earned +${meta.boss.tokenReward} Astral Raid Tokens! (Total: ${curTokens + meta.boss.tokenReward} — use 'raid redeem') ***{x`,
        );
      }
      break;
    }
  }

  public static leaveRaid(player: LivePlayer, world: World): boolean {
    for (const inst of this.activeRaids.values()) {
      if (!inst.roomIds.includes(player.roomId)) continue;
      const dest = world.rooms.get(inst.returnRoomId) ?? world.rooms.get(1)!;
      movePlayerToRoom(player, dest, world, {
        departMsg: `${player.name} steps out of the raid instance.`,
        arriveMsg: `${player.name} emerges from a shimmering raid portal.`,
      });
      return true;
    }
    return false;
  }
}
export const DEFAULT_RAID_WINGS = Object.values(RAID_WINGS);
