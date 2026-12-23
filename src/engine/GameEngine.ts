import { CombatManager, getExpForNextLevel } from '../combat/CombatManager.js';
import { ABILITIES, type CharacterClass } from '../combat/Skills.js';
import { TALENT_NODES } from '../combat/Talents.js';
import type { CommandRegistry } from '../commands/CommandRegistry.js';
import { formatPlayerPrompt } from '../commands/PromptCommands.js';
import { getRetainedSkills } from '../commands/RemortCommands.js';
import { getSkillProficiency } from '../commands/TrainPracticeCommands.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { GmcpEmitter } from '../network/GmcpEmitter.js';
import { AdminLogManager } from '../world/AdminLogManager.js';
import { ClanManager } from '../world/ClanManager.js';
import type { LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import { ResourceNodeManager } from '../world/ResourceNodeManager.js';
import type { World } from '../world/World.js';
import { WorldEventManager } from '../world/WorldEventManager.js';
import { AtmosphereManager } from './AtmosphereManager.js';
import { NpcAiManager } from './NpcAiManager.js';
import { RegenManager } from './RegenManager.js';
import { ScriptRunner } from './ScriptRunner.js';

const FULL_UI_SKIP_VERBS = new Set([
  'n',
  'north',
  's',
  'south',
  'e',
  'east',
  'w',
  'west',
  'u',
  'up',
  'd',
  'down',
  'l',
  'look',
  'say',
  "'",
  'tell',
  'chat',
  'gossip',
  'who',
  'score',
  'sc',
  'time',
  'weather',
  'scan',
  'exits',
  'consider',
  'con',
]);

export class GameEngine {
  private tickCount = 0;
  private interval?: NodeJS.Timeout;
  private isPulsing = false;

  constructor(
    public readonly world: World,
    public readonly commands: CommandRegistry,
  ) {}

  public start(tickMs = 250): void {
    this.interval = setInterval(() => {
      void this.pulse();
    }, tickMs);
    console.log(`[Engine] Pulse loop running at ${tickMs}ms per tick.`);
  }

  public stop(): void {
    if (this.interval) clearInterval(this.interval);
  }

  public addPlayerToWorld(player: LivePlayer): void {
    const startRoom = this.world.rooms.get(player.roomId) ?? this.world.rooms.get(1);
    if (startRoom) {
      player.roomId = startRoom.id;
      startRoom.players.set(player.characterId, player);
      startRoom.broadcast(`${player.name} appears in a flash of light.`, player.characterId);
      AdminLogManager.log(
        this.world,
        'SECURITY',
        `Player LOGIN: ${player.name} (Lvl ${player.level} ${player.characterClass}, Role: ${player.role}) entered Room #${player.roomId} (${startRoom?.title ?? 'Unknown'}) via ${player.session.protocol}.`,
      );
    }
    this.world.players.set(player.characterId, player);
    this.commands.handleLook(player, this.world);
    void this.sendFullUiSync(player);
    this.sendPrompt(player);
  }

  public async sendFullUiSync(player: LivePlayer): Promise<void> {
    if (player.session.isQuietMode) return;
    const retained = new Set(getRetainedSkills(player));
    const unlockedAbilities = Object.values(ABILITIES)
      .filter(
        (a) =>
          (a.classes.includes(player.characterClass as CharacterClass) && player.level >= a.minLevel) ||
          retained.has(a.name),
      )
      .map((a) => ({
        name: a.name,
        manaCost: a.manaCost,
        targetType: a.targetType,
        passive: Boolean(a.passive),
        proficiency: getSkillProficiency(player, a.name),
        description: a.description,
      }));

    player.session.sendGmcp('Char.Abilities', {
      practices: player.practices,
      abilities: unlockedAbilities,
      aliases: Array.from(player.aliases.entries()).map(([name, expansion]) => ({ name, expansion })),
    });

    if (player.clan) {
      const designs = await ClanManager.getClanDesigns(player.clan.clanId);
      player.session.sendGmcp('Char.Clan', {
        inClan: true,
        clanId: player.clan.clanId,
        clanName: player.clan.clanName,
        clanTag: player.clan.clanTag,
        rank: player.clan.rank,
        inClanHall: player.roomId === ClanManager.getClanHallRoomId(player.clan.clanId),
        designs,
      });
    } else {
      player.session.sendGmcp('Char.Clan', { inClan: false });
    }

    GmcpEmitter.emitCharItemsList(player);
  }

  public sendPrompt(player: LivePlayer): void {
    if (player.session.isQuietMode) return;
    const effMaxHp = ItemStats.getEffectiveMaxHp(player);
    const effMaxMana = ItemStats.getEffectiveMaxMana(player);
    const currentRoom = this.world.rooms.get(player.roomId);
    const activeMob = player.targetId ? currentRoom?.mobs.get(player.targetId) : undefined;
    const nextExp = getExpForNextLevel(player.level);

    player.session.sendGmcp('Char.Vitals', {
      name: player.name,
      level: player.level,
      characterClass: player.characterClass,
      hp: player.hp,
      maxHp: effMaxHp,
      mana: player.mana,
      maxMana: effMaxMana,
      moves: player.moves,
      maxMoves: player.maxMoves,
      gold: player.gold,
      exp: player.exp,
      nextExp,
      nl: Math.max(0, nextExp - player.exp),
      target: activeMob
        ? {
            name: activeMob.shortDesc.replace(/\{[a-zA-Z]/g, ''),
            level: activeMob.level,
            hp: activeMob.hp,
            maxHp: activeMob.maxHp,
          }
        : null,
      mercenary: GmcpEmitter.getMercenaryGmcpSummary(player),
      talentPoints: player.talentPoints,
      talents: Object.values(TALENT_NODES).map((n) => ({
        key: n.key,
        name: n.name,
        branch: n.branch,
        tier: n.tier,
        rank: player.talents.get(n.key) ?? 0,
        maxRank: n.maxRank,
        requires: n.requires ?? null,
        x: n.x,
        y: n.y,
        description: n.description,
      })),
    });

    GmcpEmitter.emitCharStatusAndBase(player);
    player.session.send(formatPlayerPrompt(player, this.world));
  }

  private async pulse(): Promise<void> {
    if (this.isPulsing) return;
    this.isPulsing = true;
    try {
      await this.runPulseBody();
    } finally {
      this.isPulsing = false;
    }
  }

  private async runPulseBody(): Promise<void> {
    this.tickCount++;
    await ScriptRunner.processDelayedTimers();

    // Drain up to 1 command per player per pulse
    for (const player of this.world.players.values()) {
      if (player.waitTicks > 0) {
        player.waitTicks--;
        continue;
      }

      const nextCmd = player.session.commandQueue.shift();
      if (nextCmd !== undefined) {
        if (player.session.hasPendingPage()) {
          player.session.handlePagerInput(nextCmd);
          if (!player.session.hasPendingPage()) {
            this.sendPrompt(player);
          }
          continue;
        }
        if (!nextCmd.trim()) continue;
        const firstVerb = nextCmd.trim().split(/\s+/)[0].toLowerCase();
        await this.commands.execute(player, nextCmd, this.world);
        if (this.world.players.has(player.characterId) && !player.session.hasPendingPage()) {
          if (!FULL_UI_SKIP_VERBS.has(firstVerb)) {
            void this.sendFullUiSync(player);
          }
          this.sendPrompt(player);
        }
      }
    }

    // Combat round every 2 seconds (8 ticks @ 250ms)
    if (this.tickCount % 8 === 0) {
      await CombatManager.processCombatRound(this.world, (p) => this.sendPrompt(p));
    }

    // NPC AI behavior & ON_RANDOM scripts every 3 seconds (12 ticks @ 250ms)
    if (this.tickCount % 12 === 0) {
      NpcAiManager.processAiTick(this.world, (p) => this.sendPrompt(p));
      const randomScripts = ScriptRunner.getScriptsByTrigger(this.world.activeScripts, 'ON_RANDOM');
      if (randomScripts.length > 0) {
        const mobTemplateIds = new Set<number>();
        for (const s of randomScripts) {
          if (s.targetType === 'ROOM') {
            const r = this.world.rooms.get(s.targetTemplateId);
            if (r && r.players.size > 0) {
              void ScriptRunner.trigger('ON_RANDOM', 'ROOM', r.id, {
                world: this.world,
                room: r,
              });
            }
          } else if (s.targetType === 'MOB') {
            mobTemplateIds.add(s.targetTemplateId);
          }
        }
        if (mobTemplateIds.size > 0) {
          for (const r of this.world.rooms.values()) {
            if (r.mobs.size === 0 || r.players.size === 0) continue;
            for (const m of r.mobs.values()) {
              if (mobTemplateIds.has(m.templateId)) {
                void ScriptRunner.trigger('ON_RANDOM', 'MOB', m.templateId, {
                  world: this.world,
                  room: r,
                  mob: m,
                });
              }
            }
          }
        }
      }
    }

    // Vital regeneration every 10 seconds (40 ticks @ 250ms)
    if (this.tickCount % 40 === 0) {
      RegenManager.processRegenTick(this.world, (p) => this.sendPrompt(p));
    }

    // Decay expired corpses/ground items every 15 seconds (60 ticks @ 250ms)
    if (this.tickCount % 60 === 0) {
      const now = Date.now();
      for (const room of this.world.rooms.values()) {
        if (room.items.length === 0) continue;
        let decayedAny = false;
        for (let i = room.items.length - 1; i >= 0; i--) {
          const item = room.items[i];
          if (item.expiresAt && item.expiresAt <= now) {
            room.items.splice(i, 1);
            room.broadcast(`\r\n{D${item.shortDesc} crumbles into dust.{x`);
            decayedAny = true;
          }
        }
        if (decayedAny) {
          GmcpEmitter.broadcastRoomInfo(room, this.world);
        }
      }
    }

    // Zone respawn, atmosphere check & ON_HOUR scripts every 60 seconds (240 ticks @ 250ms)
    if (this.tickCount % 240 === 0) {
      const dueZones = this.world.resetDueZones();
      AtmosphereManager.advanceHour(this.world, (p) => this.sendPrompt(p));
      WorldEventManager.onMinuteTick(this.world);
      ResourceNodeManager.populateNodes(this.world, false);

      const hourScripts = ScriptRunner.getScriptsByTrigger(this.world.activeScripts, 'ON_HOUR');
      if (hourScripts.length > 0) {
        const hourMobIds = new Set<number>();
        for (const s of hourScripts) {
          if (s.targetType === 'ROOM') {
            const r = this.world.rooms.get(s.targetTemplateId);
            if (r) {
              void ScriptRunner.trigger('ON_HOUR', 'ROOM', r.id, {
                world: this.world,
                room: r,
                hour: AtmosphereManager.hour,
              });
            }
          } else if (s.targetType === 'MOB') {
            hourMobIds.add(s.targetTemplateId);
          }
        }
        if (hourMobIds.size > 0) {
          for (const r of this.world.rooms.values()) {
            if (r.mobs.size === 0) continue;
            for (const m of r.mobs.values()) {
              if (hourMobIds.has(m.templateId)) {
                void ScriptRunner.trigger('ON_HOUR', 'MOB', m.templateId, {
                  world: this.world,
                  room: r,
                  mob: m,
                  hour: AtmosphereManager.hour,
                });
              }
            }
          }
        }
      }
      if (dueZones.length > 0) {
        AdminLogManager.log(
          this.world,
          'SYSTEM',
          `Reset ${dueZones.length} due zone(s): [${dueZones.join(', ')}] (tick #${this.tickCount}).`,
        );
      }
    }

    // Autosave all connected players every 2 minutes (480 ticks @ 250ms)
    if (this.tickCount % 480 === 0) {
      const onlineCount = this.world.players.size;
      for (const player of this.world.players.values()) {
        void PlayerPersistence.savePlayer(player);
      }
      if (onlineCount > 0) {
        AdminLogManager.log(
          this.world,
          'SYSTEM',
          `Periodic autosave completed for ${onlineCount} online player(s).`,
        );
      }
    }
  }
}
