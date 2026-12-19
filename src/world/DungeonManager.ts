import { randomUUID } from 'node:crypto';
import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { characterDungeonLockouts } from '../db/schema.js';
import type { LiveMob, LivePlayer } from './Entities.js';
import { Room } from './Room.js';
import type { DungeonTemplate, MobTemplate, World } from './World.js';

export interface ActiveDungeonInstance {
  instanceId: string;
  template: DungeonTemplate;
  scaledLevel: number | null;
  leaderId: number;
  participantIds: Set<number>;
  roomIds: number[];
  entranceRoomId: number;
  bossRoomId: number;
  bossInstanceId: string | null;
  bossDefeated: boolean;
  startedAt: number;
  closingTimer?: NodeJS.Timeout;
}

export class DungeonManager {
  private static nextTempRoomId = -20000;
  private static activeInstances = new Map<string, ActiveDungeonInstance>();
  private static playerToInstance = new Map<number, string>();

  public static getInstanceForPlayer(characterId: number): ActiveDungeonInstance | undefined {
    const id = this.playerToInstance.get(characterId);
    return id ? this.activeInstances.get(id) : undefined;
  }

  public static async getRemainingLockoutMinutes(characterId: number, dungeonId: number): Promise<number> {
    const [row] = await db
      .select()
      .from(characterDungeonLockouts)
      .where(
        and(
          eq(characterDungeonLockouts.characterId, characterId),
          eq(characterDungeonLockouts.dungeonTemplateId, dungeonId),
        ),
      );
    if (!row) return 0;
    const msLeft = row.expiresAt.getTime() - Date.now();
    return msLeft > 0 ? Math.ceil(msLeft / 60000) : 0;
  }

  private static async setLockout(characterId: number, dungeonId: number, minutes: number): Promise<void> {
    if (minutes <= 0) return;
    const expiresAt = new Date(Date.now() + minutes * 60_000);
    await db
      .insert(characterDungeonLockouts)
      .values({ characterId, dungeonTemplateId: dungeonId, expiresAt })
      .onConflictDoUpdate({
        target: [characterDungeonLockouts.characterId, characterDungeonLockouts.dungeonTemplateId],
        set: { expiresAt },
      });
  }

  public static computeTargetLevel(members: LivePlayer[], template: DungeonTemplate): number | null {
    if (!template.scaleToParty || members.length === 0) return null;
    const sum = members.reduce((acc, m) => acc + m.level, 0);
    const avgLevel = sum / members.length;
    const maxLevel = Math.max(...members.map((m) => m.level));
    const blended = Math.round(avgLevel * 0.7 + maxLevel * 0.3);
    return Math.max(template.minLevel, Math.min(template.maxLevel, blended));
  }

  private static instantiateMob(proto: MobTemplate, roomId: number, scaledLevel: number | null): LiveMob {
    if (!scaledLevel || scaledLevel <= proto.level) {
      return {
        instanceId: randomUUID(),
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        level: proto.level,
        hp: proto.maxHp,
        maxHp: proto.maxHp,
        damageDice: proto.damageDice,
        expReward: proto.expReward,
        goldReward: proto.goldReward,
        aiFlags: [...proto.aiFlags],
        roomId,
      };
    }

    const ratio = scaledLevel / Math.max(1, proto.level);
    const scaledMaxHp = Math.round(proto.maxHp * ratio ** 1.15);
    const scaledExp = Math.round(proto.expReward * ratio);
    const scaledGold = Math.round(proto.goldReward * ratio);

    // Scale damage dice bonus & dice count proportionally
    let scaledDice = proto.damageDice;
    const diceMatch = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(proto.damageDice.trim());
    if (diceMatch) {
      const baseCount = Number(diceMatch[1]);
      const sides = Number(diceMatch[2]);
      const baseBonus = Number(diceMatch[3] ?? 0);
      const bonusLevels = scaledLevel - proto.level;
      const newCount = Math.min(12, baseCount + Math.floor(bonusLevels / 6));
      const newBonus = Math.round(baseBonus * ratio + bonusLevels * 0.75);
      scaledDice = `${newCount}d${sides}${newBonus >= 0 ? `+${newBonus}` : newBonus}`;
    }

    // Stamp SCALED_LVL_<level> into aiFlags so CombatManager scales any items dropped by this mob
    const nextFlags = proto.aiFlags.filter((f) => !f.startsWith('SCALED_LVL_'));
    nextFlags.push(`SCALED_LVL_${scaledLevel}`);

    return {
      instanceId: randomUUID(),
      templateId: proto.id,
      keywords: proto.keywords,
      shortDesc: `${proto.shortDesc} {Y[Lvl ${scaledLevel}]{x`,
      longDesc: proto.longDesc,
      level: scaledLevel,
      hp: scaledMaxHp,
      maxHp: scaledMaxHp,
      damageDice: scaledDice,
      expReward: scaledExp,
      goldReward: scaledGold,
      aiFlags: nextFlags,
      roomId,
    };
  }
  public static async startInstance(
    leader: LivePlayer,
    members: LivePlayer[],
    template: DungeonTemplate,
    world: World,
  ): Promise<{ ok: boolean; message: string; instance?: ActiveDungeonInstance }> {
    // 1. Validate group size against builder's maxPlayers setting
    if (members.length > template.maxPlayers) {
      return {
        ok: false,
        message: `${template.name} allows at most ${template.maxPlayers} player(s) (your group has ${members.length}).`,
      };
    }

    // 2. Validate levels & lockout cooldowns for every member
    for (const m of members) {
      if (this.getInstanceForPlayer(m.characterId)) {
        return { ok: false, message: `${m.name} is already inside an active dungeon or raid instance.` };
      }
      if (m.role === 'PLAYER' && (m.level < template.minLevel || m.level > template.maxLevel)) {
        return {
          ok: false,
          message: `${m.name} (Level ${m.level}) does not meet the Level ${template.minLevel}–${template.maxLevel} requirement for ${template.name}.`,
        };
      }
      if (m.role === 'PLAYER' && template.cooldownMinutes > 0) {
        const minsLeft = await this.getRemainingLockoutMinutes(m.characterId, template.id);
        if (minsLeft > 0) {
          return {
            ok: false,
            message: `${m.name} is locked out of ${template.name} for ${minsLeft} more minute(s).`,
          };
        }
      }
    }

    const instance: ActiveDungeonInstance = {
      instanceId: randomUUID(),
      template,
      leaderId: leader.characterId,
      participantIds: new Set(members.map((m) => m.characterId)),
      roomIds: [],
      entranceRoomId: 0,
      bossRoomId: 0,
      bossInstanceId: null,
      bossDefeated: false,
      startedAt: Date.now(),
      scaledLevel: this.computeTargetLevel(members, template),
    };

    const built =
      template.generationMode === 'HANDCRAFTED'
        ? this.buildHandcraftedLayout(instance, world)
        : this.buildDynamicLayout(instance, world);

    if (!built.ok) {
      // Clean up any partial rooms on failure
      for (const rId of instance.roomIds) world.rooms.delete(rId);
      return { ok: false, message: built.message };
    }

    this.activeInstances.set(instance.instanceId, instance);
    for (const m of members) {
      this.playerToInstance.set(m.characterId, instance.instanceId);
    }

    return { ok: true, message: 'Instance created.', instance };
  }

  private static buildHandcraftedLayout(
    instance: ActiveDungeonInstance,
    world: World,
  ): { ok: boolean; message: string } {
    const { startRoomId, endRoomId, name, dungeonType, trashMobIds, bossMobId } = instance.template;
    if (!startRoomId || !endRoomId) {
      return { ok: false, message: `${name} is set to HANDCRAFTED mode but lacks Start/End Room IDs.` };
    }

    const srcStart = world.rooms.get(startRoomId);
    const srcEnd = world.rooms.get(endRoomId);
    if (!srcStart || !srcEnd) {
      return { ok: false, message: `Start Room #${startRoomId} or End Room #${endRoomId} no longer exists.` };
    }

    // BFS traverse all rooms reachable from startRoomId within the same zone
    const visited = new Map<number, Room>();
    const queue: Room[] = [srcStart];
    visited.set(srcStart.id, srcStart);

    while (queue.length > 0 && visited.size < 60) {
      const cur = queue.shift()!;
      for (const ex of Object.values(cur.exits)) {
        const next = world.rooms.get(ex.targetRoomId);
        if (next && next.zoneId === srcStart.zoneId && !visited.has(next.id)) {
          visited.set(next.id, next);
          queue.push(next);
        }
      }
    }

    if (!visited.has(srcEnd.id)) {
      return {
        ok: false,
        message: `End Room #${endRoomId} is not reachable from Start Room #${startRoomId}.`,
      };
    }

    // Clone each room into an isolated negative room ID
    const oldToNewId = new Map<number, number>();
    for (const oldRoom of visited.values()) {
      const tempId = this.nextTempRoomId--;
      oldToNewId.set(oldRoom.id, tempId);

      const clonedRoom = new Room({
        id: tempId,
        zoneId: oldRoom.zoneId,
        title: `{M[${dungeonType}] ${oldRoom.title}{x`,
        description: oldRoom.description,
        exits: {},
        flags: Array.from(new Set(['NO_MOB', ...oldRoom.flags])),
      });

      world.rooms.set(tempId, clonedRoom);
      instance.roomIds.push(tempId);
    }

    // Remap internal exits only (preventing players from walking out into the open world)
    for (const oldRoom of visited.values()) {
      const newRoom = world.rooms.get(oldToNewId.get(oldRoom.id)!)!;
      for (const [dir, ex] of Object.entries(oldRoom.exits)) {
        const mappedTarget = oldToNewId.get(ex.targetRoomId);
        if (!mappedTarget) continue;
        newRoom.exits[dir] = {
          targetRoomId: mappedTarget,
          ...(ex.doorFlags ? { doorFlags: [...ex.doorFlags] } : {}),
          ...(ex.keyItemId ? { keyItemId: ex.keyItemId } : {}),
        };
      }

      // Clone template mobs native to this room (excluding the final boss so we spawn it cleanly in endRoom)
      for (const mob of oldRoom.mobs.values()) {
        if (mob.templateId > 0 && mob.templateId !== bossMobId) {
          const proto = world.mobPrototypes.get(mob.templateId);
          if (proto) {
            const live = this.instantiateMob(proto, newRoom.id, instance.scaledLevel);
            newRoom.mobs.set(live.instanceId, live);
          }
        }
      }
    }

    instance.entranceRoomId = oldToNewId.get(srcStart.id)!;
    instance.bossRoomId = oldToNewId.get(srcEnd.id)!;

    // If the handcrafted rooms had no native mobs, populate intermediate rooms from trashMobIds
    const entranceRoom = world.rooms.get(instance.entranceRoomId)!;
    const bossRoom = world.rooms.get(instance.bossRoomId)!;
    const validTrash = trashMobIds
      .map((id) => world.mobPrototypes.get(id))
      .filter((p): p is MobTemplate => Boolean(p));

    if (validTrash.length > 0) {
      for (const rId of instance.roomIds) {
        if (rId === instance.entranceRoomId || rId === instance.bossRoomId) continue;
        const r = world.rooms.get(rId)!;
        if (r.mobs.size === 0 && Math.random() < 0.7) {
          const proto = validTrash[Math.floor(Math.random() * validTrash.length)];
          const live = this.instantiateMob(proto, r.id, instance.scaledLevel);
          r.mobs.set(live.instanceId, live);
        }
      }
    }

    // Spawn Final Boss in bossRoom
    if (bossMobId) {
      const bossProto = world.mobPrototypes.get(bossMobId);
      if (bossProto) {
        const bossLive = this.instantiateMob(bossProto, bossRoom.id, instance.scaledLevel);
        instance.bossInstanceId = bossLive.instanceId;
        bossRoom.mobs.set(bossLive.instanceId, bossLive);
      }
    }

    entranceRoom.flags = Array.from(new Set(['SAFE', ...entranceRoom.flags]));
    return { ok: true, message: 'Handcrafted layout cloned.' };
  }
  public static generateProceduralBranchingGrid(opts: {
    world: World;
    roomCount: number;
    allocateRoomId: () => number;
    roomIdsOut: number[];
    formatTitle: (rawTitle: string) => string;
    entranceTitle: string;
    entranceDesc: string;
    bossTitle: string;
    bossDesc: string;
    hallTitles: readonly string[];
    hallDescriptions: readonly string[];
  }): { created: Room[]; entranceRoom: Room; bossRoom: Room } {
    const dirs = ['north', 'east', 'south', 'west'] as const;
    const opposite: Record<string, string> = { north: 'south', south: 'north', east: 'west', west: 'east' };
    const deltas: Record<string, { dx: number; dy: number }> = {
      north: { dx: 0, dy: -1 },
      south: { dx: 0, dy: 1 },
      east: { dx: 1, dy: 0 },
      west: { dx: -1, dy: 0 },
    };

    const grid = new Map<string, Room>();
    const created: Room[] = [];

    const makeRoom = (
      x: number,
      y: number,
      rawTitle: string,
      desc: string,
      extraFlags: string[] = [],
    ): Room => {
      const id = opts.allocateRoomId();
      const room = new Room({
        id,
        zoneId: 1,
        title: opts.formatTitle(rawTitle),
        description: desc,
        exits: {},
        flags: ['NO_MOB', ...extraFlags],
      });
      grid.set(`${x},${y}`, room);
      opts.world.rooms.set(id, room);
      opts.roomIdsOut.push(id);
      created.push(room);
      return room;
    };

    const entranceRoom = makeRoom(0, 0, opts.entranceTitle, opts.entranceDesc, ['SAFE']);
    const frontier: Array<{ x: number; y: number; room: Room }> = [{ x: 0, y: 0, room: entranceRoom }];
    let lastCoord = { x: 0, y: 0 };

    while (created.length < opts.roomCount && frontier.length > 0) {
      const idx = Math.floor(Math.random() * frontier.length);
      const current = frontier[idx];
      const shuffled = [...dirs].sort(() => Math.random() - 0.5);
      let branched = false;

      for (const d of shuffled) {
        if (created.length >= opts.roomCount) break;
        const nx = current.x + deltas[d].dx;
        const ny = current.y + deltas[d].dy;
        const key = `${nx},${ny}`;
        if (grid.has(key)) continue;

        const isLast = created.length === opts.roomCount - 1;
        const title = isLast
          ? opts.bossTitle
          : opts.hallTitles[Math.floor(Math.random() * opts.hallTitles.length)];
        const desc = isLast
          ? opts.bossDesc
          : opts.hallDescriptions[Math.floor(Math.random() * opts.hallDescriptions.length)];

        const nextRoom = makeRoom(nx, ny, title, desc);
        current.room.exits[d] = { targetRoomId: nextRoom.id };
        nextRoom.exits[opposite[d]] = { targetRoomId: current.room.id };

        frontier.push({ x: nx, y: ny, room: nextRoom });
        lastCoord = { x: nx, y: ny };
        branched = true;
      }

      if (!branched) frontier.splice(idx, 1);
    }

    const bossRoom = grid.get(`${lastCoord.x},${lastCoord.y}`) ?? created[created.length - 1];
    return { created, entranceRoom, bossRoom };
  }

  private static buildDynamicLayout(
    instance: ActiveDungeonInstance,
    world: World,
  ): { ok: boolean; message: string } {
    const { name, dungeonType, roomCount, trashMobIds, bossMobId } = instance.template;
    const count = Math.max(3, Math.min(30, roomCount));

    const {
      created,
      entranceRoom: entrance,
      bossRoom,
    } = this.generateProceduralBranchingGrid({
      world,
      roomCount: count,
      allocateRoomId: () => this.nextTempRoomId--,
      roomIdsOut: instance.roomIds,
      formatTitle: (t) => `{M[${dungeonType}: ${name}] ${t}{x`,
      entranceTitle: 'Sanctum Staging Threshold',
      entranceDesc: `An arcane portal anchors the entrance to ${name}. Deep stone corridors stretch ahead.`,
      bossTitle: 'Inner Sanctum Throne',
      bossDesc: `Massive obsidian doors stand behind a grand ritual dais at the heart of ${name}.`,
      hallTitles: [
        'Pillared Bastion Hall',
        'Shadowed Vault Corridor',
        'Sunken Relic Gallery',
        'Runed War Chamber',
        'Crumbling Catacomb Bridge',
        'Obsidian Guardpost',
      ],
      hallDescriptions: ['Ancient torches flicker in iron sconces along rough-hewn stone walls.'],
    });
    instance.entranceRoomId = entrance.id;
    instance.bossRoomId = bossRoom.id;

    // Populate intermediate rooms from builder's trashMobIds list (or auto-pick level-appropriate world mobs)
    let validTrash = trashMobIds
      .map((id) => world.mobPrototypes.get(id))
      .filter((p): p is MobTemplate => Boolean(p));

    if (validTrash.length === 0) {
      const combatMobs = Array.from(world.mobPrototypes.values()).filter(
        (m) => !m.aiFlags.includes('SHOPKEEPER') && !m.aiFlags.includes('GUILDMASTER'),
      );
      const inRange = combatMobs.filter(
        (m) => m.level >= instance.template.minLevel && m.level <= instance.template.maxLevel,
      );
      validTrash = inRange.length > 0 ? inRange : combatMobs;
    }

    if (validTrash.length > 0) {
      for (const r of created) {
        if (r.id === entrance.id || r.id === bossRoom.id) continue;
        const packSize = dungeonType === 'RAID' ? 2 : Math.random() < 0.55 ? 2 : 1;
        for (let i = 0; i < packSize; i++) {
          const proto = validTrash[Math.floor(Math.random() * validTrash.length)];
          const live = this.instantiateMob(proto, r.id, instance.scaledLevel);
          r.mobs.set(live.instanceId, live);
        }
      }
    }

    // Spawn 1-2 treasure chests / consumables in side chambers
    const lootableItems = Array.from(world.itemPrototypes.values()).filter(
      (it) => it.itemType === 'CONSUMABLE' || it.itemType === 'WEAPON' || it.itemType === 'ARMOR',
    );
    const sideRooms = created.filter((r) => r.id !== entrance.id && r.id !== bossRoom.id);
    if (lootableItems.length > 0 && sideRooms.length > 0) {
      const chestRoom = sideRooms[Math.floor(Math.random() * sideRooms.length)];
      const sampleItem = lootableItems[Math.floor(Math.random() * lootableItems.length)];
      chestRoom.items.push({
        templateId: 0,
        keywords: 'ironbound dungeon chest cache',
        shortDesc: 'an ironbound dungeon supply chest',
        longDesc: 'A heavy ironbound supply chest rests against the stone wall.',
        itemType: 'CONTAINER',
        wearSlot: null,
        gold: 45 + (instance.scaledLevel ?? instance.template.minLevel) * 12,
        contents: [
          {
            templateId: sampleItem.id,
            keywords: sampleItem.keywords,
            shortDesc: sampleItem.shortDesc,
            longDesc: sampleItem.longDesc,
            itemType: sampleItem.itemType,
            wearSlot: sampleItem.wearSlot,
            setName: sampleItem.setName ?? null,
            properties: { ...sampleItem.properties },
          },
        ],
        properties: { capacity: 10 },
      });
    }

    // Spawn Final Boss in bossRoom (fallback to strongest eligible world mob if bossMobId is unset)
    let bossProto = bossMobId ? world.mobPrototypes.get(bossMobId) : undefined;
    if (!bossProto && validTrash.length > 0) {
      bossProto = [...validTrash].sort((a, b) => b.level - a.level)[0];
    }

    if (bossProto) {
      const bossLive = this.instantiateMob(bossProto, bossRoom.id, instance.scaledLevel);
      instance.bossInstanceId = bossLive.instanceId;
      bossRoom.mobs.set(bossLive.instanceId, bossLive);
    }

    return { ok: true, message: 'Dynamic layout generated.' };
  }

  public static async onMobKilled(mob: LiveMob, world: World): Promise<void> {
    for (const instance of this.activeInstances.values()) {
      if (instance.bossInstanceId === mob.instanceId && !instance.bossDefeated) {
        instance.bossDefeated = true;
        const bonusGold = instance.template.dungeonType === 'RAID' ? 500 : 150;
        const bonusXp = instance.template.dungeonType === 'RAID' ? 1000 : 300;

        for (const charId of instance.participantIds) {
          await this.setLockout(charId, instance.template.id, instance.template.cooldownMinutes);
          const p = world.players.get(charId);
          if (!p) continue;
          p.gold += bonusGold;
          p.exp += bonusXp;
          p.session.sendLine(
            `\r\n{Y*** ${instance.template.dungeonType} CLEARED: ${instance.template.name.toUpperCase()}! ***{x`,
          );
          p.session.sendLine(
            `{GCompletion Bonus: +${bonusGold} Gold, +${bonusXp} XP! Instance closes in 30 seconds (or type \`dungeon leave\`).{x`,
          );
        }

        instance.closingTimer = setTimeout(() => {
          void this.closeInstance(instance, world, `${instance.template.name} has collapsed after victory!`);
        }, 30_000);
        return;
      }
    }
  }

  public static async removePlayerFromInstance(
    player: LivePlayer,
    world: World,
    reason?: string,
  ): Promise<void> {
    const instance = this.getInstanceForPlayer(player.characterId);
    if (!instance) return;

    this.playerToInstance.delete(player.characterId);
    instance.participantIds.delete(player.characterId);

    const recallRoom = world.rooms.get(1);
    if (instance.roomIds.includes(player.roomId) && recallRoom) {
      world.rooms.get(player.roomId)?.players.delete(player.characterId);
      player.targetId = undefined;
      player.roomId = recallRoom.id;
      recallRoom.players.set(player.characterId, player);
    }

    if (reason) {
      player.session.sendLine(`\r\n{Y[Instance] ${reason}{x`);
    }

    // If no participants remain inside, clean up the temporary rooms immediately
    if (instance.participantIds.size === 0) {
      await this.closeInstance(instance, world);
    }
  }

  public static async closeInstance(
    instance: ActiveDungeonInstance,
    world: World,
    broadcastMsg?: string,
  ): Promise<void> {
    if (!this.activeInstances.has(instance.instanceId)) return;
    this.activeInstances.delete(instance.instanceId);
    if (instance.closingTimer) clearTimeout(instance.closingTimer);

    const recallRoom = world.rooms.get(1);
    for (const charId of instance.participantIds) {
      this.playerToInstance.delete(charId);
      const p = world.players.get(charId);
      if (!p) continue;
      if (instance.roomIds.includes(p.roomId) && recallRoom) {
        world.rooms.get(p.roomId)?.players.delete(p.characterId);
        p.targetId = undefined;
        p.roomId = recallRoom.id;
        recallRoom.players.set(p.characterId, p);
      }
      if (broadcastMsg) {
        p.session.sendLine(`\r\n{Y[Instance] ${broadcastMsg}{x`);
      }
    }

    for (const rId of instance.roomIds) {
      world.rooms.delete(rId);
    }
  }
}
