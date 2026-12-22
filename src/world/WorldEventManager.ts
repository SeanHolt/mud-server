import { randomUUID } from 'node:crypto';
import { AdminLogManager } from './AdminLogManager.js';
import type { LiveMob, LivePlayer } from './Entities.js';
import { FactionManager } from './FactionManager.js';
import type { Room } from './Room.js';
import type { World } from './World.js';

export interface WorldEventTemplate {
  key: string;
  name: string;
  kind: 'INVASION' | 'BLESSING' | 'SURGE';
  bannerColor: string;
  summary: string;
  xpMultiplier: number;
  goldBonusPct: number;
  durationMs: number;
  wave1Count: number;
  wave2Count: number;
  mobTitlePrefix: string;
  commanderTitle: string;
  factionRewardKey: string;
}

export const WORLD_EVENT_TEMPLATES: readonly WorldEventTemplate[] = [
  {
    key: 'abyssal_incursion',
    name: 'Abyssal Rift Incursion',
    kind: 'INVASION',
    bannerColor: '{R',
    summary: 'Void portals tear open! Slay invading Void Fiends and the Abyssal Commander (+25% Zone XP).',
    xpMultiplier: 1.25,
    goldBonusPct: 25,
    durationMs: 10 * 60 * 1000,
    wave1Count: 5,
    wave2Count: 4,
    mobTitlePrefix: 'an Abyssal Rift-Fiend',
    commanderTitle: "{R Malakor's Rift Commander{x",
    factionRewardKey: 'ASTRAL',
  },
  {
    key: 'celestial_starfall',
    name: 'Celestial Starfall',
    kind: 'BLESSING',
    bannerColor: '{C',
    summary:
      'Shooting stars bathe the region in astral light (+35% Zone XP, +25% Gold, periodic vital restore).',
    xpMultiplier: 1.35,
    goldBonusPct: 25,
    durationMs: 10 * 60 * 1000,
    wave1Count: 0,
    wave2Count: 0,
    mobTitlePrefix: '',
    commanderTitle: '',
    factionRewardKey: 'MIDGAARD',
  },
  {
    key: 'goblin_caravan',
    name: 'Goblin Raider Ambush',
    kind: 'INVASION',
    bannerColor: '{Y',
    summary: 'Goblin pillagers swarm the roads with stolen treasure chests (+25% Zone XP, +40% Gold).',
    xpMultiplier: 1.25,
    goldBonusPct: 40,
    durationMs: 10 * 60 * 1000,
    wave1Count: 6,
    wave2Count: 3,
    mobTitlePrefix: 'a Goblin Treasure-Raider',
    commanderTitle: '{Y Warboss Snagtooth the Hoarder{x',
    factionRewardKey: 'MIDGAARD',
  },
  {
    key: 'arcane_convergence',
    name: 'Arcane Leyline Surge',
    kind: 'SURGE',
    bannerColor: '{M',
    summary: 'Unbound leyline energy surges across the land (+50% Zone XP & unbound Elemental spawns).',
    xpMultiplier: 1.5,
    goldBonusPct: 15,
    durationMs: 10 * 60 * 1000,
    wave1Count: 4,
    wave2Count: 3,
    mobTitlePrefix: 'an Unbound Leyline Elemental',
    commanderTitle: '{M Archon of the Leyline{x',
    factionRewardKey: 'ASTRAL',
  },
] as const;

export interface ActiveWorldEvent {
  id: string;
  template: WorldEventTemplate;
  zoneId: number;
  zoneName: string;
  startedAt: number;
  expiresAt: number;
  currentWave: number;
  spawnedInstanceIds: Set<string>;
  contributions: Map<number, { name: string; kills: number; score: number }>;
}

const EVENT_COOLDOWN_MS = 18 * 60 * 1000;

export class WorldEventManager {
  private static activeEvent: ActiveWorldEvent | null = null;
  private static lastEventEndedAt = Date.now() - 10 * 60 * 1000;
  private static rotationIdx = 0;

  public static getActiveEvent(): ActiveWorldEvent | null {
    return this.activeEvent;
  }

  public static getActiveInvaderLocations(world: World): Array<{
    roomId: number;
    roomTitle: string;
    enemies: Array<{ shortDesc: string; level: number; isBoss: boolean }>;
  }> {
    const ev = this.activeEvent;
    if (!ev || ev.spawnedInstanceIds.size === 0) return [];

    const results: Array<{
      roomId: number;
      roomTitle: string;
      enemies: Array<{ shortDesc: string; level: number; isBoss: boolean }>;
    }> = [];

    for (const r of world.rooms.values()) {
      if (r.zoneId !== ev.zoneId || r.mobs.size === 0) continue;
      const enemies: Array<{
        shortDesc: string;
        level: number;
        isBoss: boolean;
      }> = [];
      for (const m of r.mobs.values()) {
        if (ev.spawnedInstanceIds.has(m.instanceId) || m.aiFlags.includes('WORLD_EVENT_MOB')) {
          enemies.push({
            shortDesc: m.shortDesc,
            level: m.level,
            isBoss: m.aiFlags.includes('WORLD_EVENT_BOSS'),
          });
        }
      }
      if (enemies.length > 0) {
        results.push({ roomId: r.id, roomTitle: r.title, enemies });
      }
    }

    return results.sort((a, b) => a.roomId - b.roomId);
  }

  public static getZoneXpMultiplier(zoneId: number): number {
    if (!this.activeEvent) return 1;
    if (this.activeEvent.zoneId !== zoneId) return 1;
    return this.activeEvent.template.xpMultiplier;
  }

  private static broadcastRealm(world: World, msg: string): void {
    for (const p of world.players.values()) {
      p.session.sendLine(`\r\n${msg}`);
    }
  }

  private static pickEligibleRooms(world: World, zoneId: number, allowSafeFallback = false): Room[] {
    const zoneRooms: Room[] = [];
    for (const r of world.rooms.values()) {
      if (r.id > 0 && r.zoneId === zoneId) zoneRooms.push(r);
    }
    if (zoneRooms.length === 0) return [];
    zoneRooms.sort((a, b) => a.id - b.id);

    // BFS from the zone's entrance room (lowest roomId) so invaders never spawn in disconnected rooms
    const startId = zoneRooms[0].id;
    const reachable = new Set<number>([startId]);
    const queue: number[] = [startId];

    while (queue.length > 0) {
      const curId = queue.shift()!;
      const curRoom = world.rooms.get(curId);
      if (!curRoom) continue;
      for (const ex of Object.values(curRoom.exits)) {
        if (reachable.has(ex.targetRoomId)) continue;
        const target = world.rooms.get(ex.targetRoomId);
        if (!target || target.zoneId !== zoneId) continue;
        if (ex.doorFlags?.includes('LOCKED')) continue;
        reachable.add(ex.targetRoomId);
        queue.push(ex.targetRoomId);
      }
    }

    const eligible: Room[] = [];
    for (const r of zoneRooms) {
      if (!reachable.has(r.id)) continue;
      if (r.flags.includes('SAFE') || r.flags.includes('NO_MOB') || r.flags.includes('FOR_SALE')) {
        continue;
      }
      eligible.push(r);
    }

    if (eligible.length > 0 || !allowSafeFallback) {
      return eligible;
    }

    // Fallback when an admin explicitly forces an invasion in an all-SAFE town zone (exclude Town Square #1)
    return zoneRooms.filter((r) => reachable.has(r.id) && r.id !== 1 && !r.flags.includes('FOR_SALE'));
  }

  private static spawnWave(world: World, ev: ActiveWorldEvent, waveNum: 1 | 2): number {
    const rooms = this.pickEligibleRooms(world, ev.zoneId, true);
    if (rooms.length === 0) return 0;

    const zoneInfo = world.zones.get(ev.zoneId);
    const baseLevel = Math.max(3, Math.round(((zoneInfo?.minLevel ?? 5) + (zoneInfo?.maxLevel ?? 15)) / 2));
    const count = waveNum === 1 ? ev.template.wave1Count : ev.template.wave2Count;
    let spawned = 0;

    for (let i = 0; i < count; i++) {
      const targetRoom = rooms[Math.floor(Math.random() * rooms.length)];
      const instanceId = `ev_${randomUUID()}`;
      const mobLevel = Math.max(1, baseLevel + (waveNum === 2 ? 2 : 0));
      const maxHp = 65 + mobLevel * 28;
      const diceCount = 1 + Math.floor(mobLevel / 10);
      const diceSides = 6 + Math.min(6, Math.floor(mobLevel / 8));
      const bonus = Math.floor(mobLevel * 0.7);

      const invader: LiveMob = {
        instanceId,
        templateId: 0,
        keywords: `invader event ${ev.template.key.replace(/_/g, ' ')}`,
        shortDesc: `${ev.template.bannerColor}${ev.template.mobTitlePrefix}{x`,
        longDesc: `${ev.template.mobTitlePrefix} prowls here, radiating unstable event energy!`,
        level: mobLevel,
        hp: maxHp,
        maxHp,
        damageDice: `${diceCount}d${diceSides}+${bonus}`,
        expReward: Math.round((45 + mobLevel * 22) * ev.template.xpMultiplier),
        goldReward: Math.round((15 + mobLevel * 6) * (1 + ev.template.goldBonusPct / 100)),
        aiFlags: ['AGGRESSIVE', 'STAY_ZONE', 'WORLD_EVENT_MOB'],
        roomId: targetRoom.id,
      };

      targetRoom.mobs.set(instanceId, invader);
      ev.spawnedInstanceIds.add(instanceId);
      targetRoom.broadcast(
        `\r\n${ev.template.bannerColor}${ev.template.mobTitlePrefix} materializes in the area!{x`,
      );
      spawned++;
    }

    if (waveNum === 2 && ev.template.commanderTitle) {
      const bossRoom = rooms[Math.floor(Math.random() * rooms.length)];
      const cmdId = `ev_cmd_${randomUUID()}`;
      const cmdLevel = baseLevel + 4;
      const cmdHp = 260 + cmdLevel * 55;

      const commander: LiveMob = {
        instanceId: cmdId,
        templateId: 0,
        keywords: `commander boss invader event ${ev.template.key.replace(/_/g, ' ')}`,
        shortDesc: ev.template.commanderTitle,
        longDesc: `${ev.template.commanderTitle} commands the invading host!`,
        level: cmdLevel,
        hp: cmdHp,
        maxHp: cmdHp,
        damageDice: `${2 + Math.floor(cmdLevel / 8)}d10+${Math.floor(cmdLevel * 1.1)}`,
        expReward: Math.round((180 + cmdLevel * 55) * ev.template.xpMultiplier),
        goldReward: Math.round((80 + cmdLevel * 20) * (1 + ev.template.goldBonusPct / 100)),
        aiFlags: ['AGGRESSIVE', 'SENTINEL', 'ENRAGE_50', 'WORLD_EVENT_MOB', 'WORLD_EVENT_BOSS'],
        roomId: bossRoom.id,
      };

      bossRoom.mobs.set(cmdId, commander);
      ev.spawnedInstanceIds.add(cmdId);
      bossRoom.broadcast(
        `\r\n${ev.template.bannerColor}*** ${ev.template.commanderTitle} descends upon the battlefield! ***{x`,
      );
      spawned++;
    }

    ev.currentWave = waveNum;
    return spawned;
  }

  public static startEvent(
    world: World,
    templateKey?: string,
    requestedZoneId?: number,
  ): ActiveWorldEvent | null {
    if (this.activeEvent) {
      this.stopActiveEvent(world, 'Superseded by a new world event.');
    }

    const template =
      (templateKey ? WORLD_EVENT_TEMPLATES.find((t) => t.key === templateKey.toLowerCase()) : undefined) ??
      WORLD_EVENT_TEMPLATES[this.rotationIdx++ % WORLD_EVENT_TEMPLATES.length];

    let chosenZoneId = requestedZoneId;
    if (!chosenZoneId || !world.zones.has(chosenZoneId)) {
      const combatZoneIds = Array.from(world.zones.keys()).filter(
        (zid) => this.pickEligibleRooms(world, zid, false).length >= 3,
      );
      const playerCombatZones = Array.from(world.players.values())
        .map((p) => world.rooms.get(p.roomId)?.zoneId)
        .filter((zid): zid is number => typeof zid === 'number' && combatZoneIds.includes(zid));

      if (playerCombatZones.length > 0) {
        chosenZoneId = playerCombatZones[Math.floor(Math.random() * playerCombatZones.length)];
      } else if (combatZoneIds.length > 0) {
        chosenZoneId = combatZoneIds[Math.floor(Math.random() * combatZoneIds.length)];
      } else {
        chosenZoneId = 1;
      }
    }

    const zoneName = world.zones.get(chosenZoneId)?.name ?? `Zone #${chosenZoneId}`;
    const now = Date.now();
    const ev: ActiveWorldEvent = {
      id: randomUUID(),
      template,
      zoneId: chosenZoneId,
      zoneName,
      startedAt: now,
      expiresAt: now + template.durationMs,
      currentWave: 0,
      spawnedInstanceIds: new Set(),
      contributions: new Map(),
    };

    this.activeEvent = ev;
    const wave1Spawned = template.wave1Count > 0 ? this.spawnWave(world, ev, 1) : 0;

    this.broadcastRealm(
      world,
      `${template.bannerColor}=================================================================={x\r\n` +
        `${template.bannerColor}[WORLD EVENT] ${template.name} has begun in {W${zoneName}{x ${template.bannerColor}(#${chosenZoneId})!{x\r\n` +
        `  {W${template.summary}{x\r\n` +
        (wave1Spawned > 0
          ? `  {YWave 1 deployed (${wave1Spawned} enemies)! Use \`runto ${zoneName.split(' ')[0].toLowerCase()}\` & \`events\` to join!{x\r\n`
          : `  {YUse \`runto ${zoneName.split(' ')[0].toLowerCase()}\` to travel there and claim the bonus!{x\r\n`) +
        `${template.bannerColor}=================================================================={x`,
    );

    AdminLogManager.log(
      world,
      'SYSTEM',
      `Started World Event '${template.name}' in Zone #${chosenZoneId} (${zoneName}).`,
    );
    return ev;
  }
  public static stopActiveEvent(world: World, reason = 'The world event has concluded.'): void {
    const ev = this.activeEvent;
    if (!ev) return;

    if (ev.spawnedInstanceIds.size > 0) {
      for (const r of world.rooms.values()) {
        for (const instId of ev.spawnedInstanceIds) {
          r.mobs.delete(instId);
        }
      }
    }

    if (ev.contributions.size > 0) {
      const sorted = Array.from(ev.contributions.entries()).sort((a, b) => b[1].score - a[1].score);
      for (let rank = 0; rank < sorted.length; rank++) {
        const [charId, stats] = sorted[rank];
        const p = world.players.get(charId);
        if (!p) continue;
        const rankBonus = rank === 0 ? 250 : rank === 1 ? 150 : 75;
        const goldPayout = stats.score * 25 + rankBonus;
        p.gold += goldPayout;
        p.session.sendLine(
          `\r\n${ev.template.bannerColor}[Event Reward] Rank #${rank + 1} Contributor (${stats.kills} kills): +${goldPayout} gold!{x`,
        );
        FactionManager.adjustReputation(p, ev.template.factionRewardKey, 25, true, world);
      }
    }

    this.broadcastRealm(
      world,
      `${ev.template.bannerColor}[WORLD EVENT ENDED] ${ev.template.name} in ${ev.zoneName}: ${reason}{x`,
    );

    this.activeEvent = null;
    this.lastEventEndedAt = Date.now();
  }

  public static onMobKilled(killer: LivePlayer, mob: LiveMob, room: Room, world: World): void {
    const ev = this.activeEvent;
    if (!ev) return;

    const isEventMob = ev.spawnedInstanceIds.has(mob.instanceId) || mob.aiFlags.includes('WORLD_EVENT_MOB');
    if (!isEventMob && room.zoneId !== ev.zoneId) return;

    if (isEventMob) {
      ev.spawnedInstanceIds.delete(mob.instanceId);
      const isBoss = mob.aiFlags.includes('WORLD_EVENT_BOSS');
      const cur = ev.contributions.get(killer.characterId) ?? {
        name: killer.name,
        kills: 0,
        score: 0,
      };
      cur.kills += 1;
      cur.score += isBoss ? 5 : 1;
      ev.contributions.set(killer.characterId, cur);

      if (ev.spawnedInstanceIds.size === 0) {
        if (ev.currentWave === 1 && ev.template.wave2Count > 0) {
          const w2 = this.spawnWave(world, ev, 2);
          this.broadcastRealm(
            world,
            `${ev.template.bannerColor}[WORLD EVENT] Wave 1 cleared in ${ev.zoneName}! Wave 2 (${w2} enemies + Commander) has arrived!{x`,
          );
        } else if (ev.currentWave >= 2) {
          this.stopActiveEvent(world, 'All invasion waves and the Commander have been vanquished!');
        }
      }
    }
  }

  public static onMinuteTick(world: World): void {
    const now = Date.now();
    const ev = this.activeEvent;

    if (ev) {
      if (now >= ev.expiresAt) {
        this.stopActiveEvent(world, 'Time expired.');
        return;
      }

      if (ev.template.kind === 'BLESSING') {
        for (const p of world.players.values()) {
          const r = world.rooms.get(p.roomId);
          if (r?.zoneId === ev.zoneId) {
            p.hp = Math.min(p.maxHp, p.hp + Math.max(15, Math.floor(p.maxHp * 0.1)));
            p.mana = Math.min(p.maxMana, p.mana + Math.max(15, Math.floor(p.maxMana * 0.1)));
            p.session.sendLine(
              `${ev.template.bannerColor}[${ev.template.name}] Starlight restores your vitality.{x`,
            );
          }
        }
      }

      if (ev.currentWave === 1 && ev.template.wave2Count > 0 && now - ev.startedAt >= 3.5 * 60 * 1000) {
        const w2 = this.spawnWave(world, ev, 2);
        this.broadcastRealm(
          world,
          `${ev.template.bannerColor}[WORLD EVENT] Reinforcements (${w2} enemies + Commander) have arrived in ${ev.zoneName}!{x`,
        );
      }
      return;
    }

    if (world.players.size > 0 && now - this.lastEventEndedAt >= EVENT_COOLDOWN_MS) {
      this.startEvent(world);
    }
  }
}
