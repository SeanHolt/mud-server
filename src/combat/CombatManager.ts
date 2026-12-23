import { BestiaryTracker } from '../commands/BestiaryCommands.js';
import { CommandRegistry } from '../commands/CommandRegistry.js';
import { getPlayerPref } from '../commands/ConfigCommands.js';
import { GroupManager } from '../commands/GroupCommands.js';
import { getMentorXpMultiplier } from '../commands/MentorCommands.js';
import { QuestTracker } from '../commands/QuestCommands.js';
import { getSkillProficiency, tryImproveSkillPassive } from '../commands/TrainPracticeCommands.js';
import { ScriptRunner } from '../engine/ScriptRunner.js';
import { GmcpEmitter } from '../network/GmcpEmitter.js';
import { AdminLogManager } from '../world/AdminLogManager.js';
import { BoonManager } from '../world/BoonManager.js';
import { BountyManager } from '../world/BountyManager.js';
import { MAX_PLAYER_LEVEL } from '../world/Constants.js';
import { DungeonManager } from '../world/DungeonManager.js';
import { EndlessTowerManager } from '../world/EndlessTowerManager.js';
import type { LiveItem, LiveMob, LivePlayer } from '../world/Entities.js';
import { FactionManager } from '../world/FactionManager.js';
import { ItemStats } from '../world/ItemStats.js';
import { MercenaryManager } from '../world/MercenaryManager.js';
import { teleportPlayerToRoom } from '../world/PlayerUtils.js';
import { getPlayerRace } from '../world/Races.js';
import { RaidManager } from '../world/RaidManager.js';
import { RelicManager } from '../world/RelicManager.js';
import { RiftManager } from '../world/RiftGenerator.js';
import type { Room } from '../world/Room.js';
import type { World } from '../world/World.js';
import { WorldEventManager } from '../world/WorldEventManager.js';
import { AffectManager } from './Affects.js';
import { ArenaManager } from './ArenaManager.js';
import { BossMechanicsManager } from './BossMechanics.js';
import { LootGenerator } from './LootGenerator.js';
import { getDamageTypeMultiplier, getWeaponDamageType } from './MonkStances.js';
import { TalentManager } from './Talents.js';

export { MAX_PLAYER_LEVEL };

const ATTACK_LABELS = [
  '',
  'second ',
  'third ',
  'fourth ',
  'fifth ',
  'sixth ',
  'seventh ',
  'eighth ',
  'ninth ',
  'tenth ',
] as const;

export function getExpForNextLevel(level: number, cycleRemortIndex = 0, prestigeTier = 0): number {
  if (level >= MAX_PLAYER_LEVEL) return 0;
  const baseExp = level * level * 75 + level * 25;
  const remortMult = 1.35 ** Math.max(0, cycleRemortIndex);
  const tierMult = 2.0 ** Math.max(0, prestigeTier);
  return Math.round(baseExp * remortMult * tierMult);
}

export class CombatManager {
  public static isImmortal(player: LivePlayer): boolean {
    if (player.role !== 'ADMIN' && player.role !== 'BUILDER') return false;
    // Staff are immortal by default unless they explicitly turned godmode off
    return player.flags['godmode'] !== false;
  }
  public static rollDice(diceExpr: string): number {
    const match = /^(\d+)d(\d+)([+-]\d+)?$/.exec(diceExpr.trim());
    if (!match) return 1;

    const count = Number.parseInt(match[1], 10);
    const sides = Number.parseInt(match[2], 10);
    const mod = match[3] ? Number.parseInt(match[3], 10) : 0;

    let total = mod;
    for (let i = 0; i < count; i++) {
      total += Math.floor(Math.random() * sides) + 1;
    }
    return Math.max(1, total);
  }

  public static async processCombatRound(world: World, sendPrompt: (p: LivePlayer) => void): Promise<void> {
    const affectedPlayers = new Set<LivePlayer>();

    const startRoundOutput = (player: LivePlayer) => {
      if (!affectedPlayers.has(player)) {
        affectedPlayers.add(player);
        player.session.send('\r\n');
      }
    };
    AffectManager.processCombatRoundAffects(world, (killer, mob, room, w) => {
      this.handleMobDeath(killer, mob, room, w);
    });
    // 0. Party Auto-Assist: idle standing groupmates in the same room join combat automatically
    for (const player of world.players.values()) {
      if (!player.targetId) continue;
      const room = world.rooms.get(player.roomId);
      const mob = room?.mobs.get(player.targetId);
      if (!room || !mob || mob.hp <= 0) continue;

      const partyMembers = GroupManager.getPartyMembers(player.characterId, world);
      for (const ally of partyMembers) {
        if (
          !getPlayerPref(ally, 'autoassist') ||
          ally.characterId === player.characterId ||
          ally.roomId !== room.id ||
          ally.targetId ||
          ally.flags['position'] === 'RESTING' ||
          ally.session.isQuietMode
        )
          continue;
        ally.targetId = mob.instanceId;
        ally.session.sendLine(
          `\r\n{Y[Auto-Assist] You leap in to assist ${player.name} against ${mob.shortDesc}!{x`,
        );
        room.broadcast(`${ally.name} assists ${player.name} against ${mob.shortDesc}!`, ally.characterId);
      }
    }

    const activeCombatRooms = new Set<Room>();

    // 1. Players execute 1-10 attacks against their engaged mob target
    for (const player of world.players.values()) {
      const room = world.rooms.get(player.roomId);
      if (room && (player.targetId || MercenaryManager.getActiveMercenary(player))) {
        activeCombatRooms.add(room);
      }

      if (!player.targetId) continue;
      if (AffectManager.hasPlayerAffect(player, 'STUN')) {
        startRoundOutput(player);
        player.session.sendLine('{YYou are stunned and cannot act this round!{x');
        continue;
      }

      const mob = room?.mobs.get(player.targetId);
      if (!room || !mob) {
        player.targetId = undefined;
        continue;
      }

      const bonuses = ItemStats.getBonuses(player);
      const talentBonuses = TalentManager.getBonuses(player);
      const effMaxHp = ItemStats.getEffectiveMaxHp(player);
      const effMaxMana = ItemStats.getEffectiveMaxMana(player);
      const weapon = player.equipment['WIELD'];
      const isMonk = player.characterClass === 'MONK';
      const validMonkStance = !isMonk || this.isValidMonkWeapon(weapon);
      const weaponDice =
        isMonk && !weapon
          ? this.getMonkUnarmedDice(player.level)
          : ((weapon?.properties?.damageDice as string) ?? '1d4+0');
      const strBonus = Math.floor((ItemStats.getEffectiveStat(player, 'str') - 10) / 2);
      const dexBonus = Math.floor((ItemStats.getEffectiveStat(player, 'dex') - 10) / 2);
      const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(player, mob.templateId);
      const attackDamageType = getWeaponDamageType(weapon, player);
      const physElemMult = getDamageTypeMultiplier(mob, attackDamageType);

      // Hoist per-round rift boons & relic perks out of the swing loop
      const boons = RiftManager.getPlayerBoons(player.characterId);
      let baseBoonMult = 1.0;
      let hasExecuteBoon = false;
      let boonLifesteal = 0;
      for (const b of boons) {
        if (b.damageMult) baseBoonMult *= b.damageMult;
        if (b.executeBonus) hasExecuteBoon = true;
        if (b.lifestealPct) boonLifesteal += b.lifestealPct;
      }
      const totalLifesteal = boonLifesteal + talentBonuses.lifestealPct / 100;
      const divineDmgMult = BoonManager.hasBoon(player, 'DOUBLE_DAMAGE') ? 2 : 1;
      const monkStanceMult = isMonk && !validMonkStance ? 0.5 : 1.0;
      const hasBossBane =
        RelicManager.hasRelicPerk(player, 'boss_bane') &&
        (mob.level >= 13 || mob.keywords.toLowerCase().includes('boss'));
      const hasManaSiphon = RelicManager.hasRelicPerk(player, 'mana_siphon');
      const hasVampiricEdge = RelicManager.hasRelicPerk(player, 'vampiric_edge');
      const hasCleavingArc = RelicManager.hasRelicPerk(player, 'cleaving_arc');

      if (!mob.targetId) mob.targetId = String(player.characterId);
      startRoundOutput(player);

      const totalAttacks = this.getAttackCount(player);
      if (isMonk && !validMonkStance) {
        player.session.sendLine(
          '{Y[Monk Stance] Wielding a non-staff weapon disrupts your chi flow (1 attack, -50% damage)!{x',
        );
      }

      for (let swing = 0; swing < totalAttacks; swing++) {
        if (mob.hp <= 0) break;

        const label = ATTACK_LABELS[swing] ?? '';
        const hitRoll = Math.floor(Math.random() * 20) + 1 + bonuses.hitroll + dexBonus - swing;

        if (hitRoll < 5) {
          player.session.sendLine(`Your ${label}attack misses ${mob.shortDesc}!`);
        } else {
          const baseDmg = this.rollDice(weaponDice) + strBonus + bonuses.damroll;
          const boonMult = hasExecuteBoon && mob.hp / mob.maxHp < 0.35 ? baseBoonMult * 1.3 : baseBoonMult;
          const isCrit = talentBonuses.critChancePct > 0 && Math.random() * 100 < talentBonuses.critChancePct;
          const critMult = isCrit ? 2.0 : 1.0;
          const damage = Math.max(
            1,
            Math.floor(
              baseDmg * masteryMult * physElemMult * boonMult * critMult * divineDmgMult * monkStanceMult,
            ),
          );

          mob.hp -= damage;

          if (isCrit) {
            player.session.sendLine(`{Y*** CRITICAL STRIKE! ***{x`);
          }

          if (totalLifesteal > 0) {
            const healed = Math.max(1, Math.floor(damage * totalLifesteal));
            player.hp = Math.min(effMaxHp, player.hp + healed);
          }
          player.session.sendLine(`{GYour ${label}strike hits ${mob.shortDesc} for ${damage} damage!{x`);
          for (const observer of room.players.values()) {
            if (observer.characterId !== player.characterId) {
              startRoundOutput(observer);
              observer.session.sendLine(`${player.name}'s ${label}strike hits ${mob.shortDesc}!`);
            }
          }
          if (hasBossBane) {
            const extra = Math.max(1, Math.floor(damage * 0.25));
            mob.hp -= extra;
            player.session.sendLine(`{M[Titanslayer Brand] +${extra} bonus boss damage!{x`);
          }

          if (hasManaSiphon) {
            player.mana = Math.min(effMaxMana, player.mana + 8);
          }

          if (hasVampiricEdge) {
            const drain = Math.max(1, Math.floor(damage * 0.12));
            player.hp = Math.min(effMaxHp, player.hp + drain);
          }

          if (hasCleavingArc) {
            const arcDmg = Math.max(1, Math.floor(damage * 0.35));
            for (const other of room.mobs.values()) {
              if (other.instanceId === mob.instanceId || other.hp <= 0) continue;
              other.hp -= arcDmg;
              player.session.sendLine(`{C[Cleaving Arc] ${other.shortDesc} takes ${arcDmg} splash damage!{x`);
              if (other.hp <= 0) {
                this.handleMobDeath(player, other, room, world);
              }
            }
          }
        }
        const offHand = player.equipment['SECOND'];
        if (offHand && mob.hp > 0 && !isMonk) {
          const offDice = (offHand.properties?.damageDice as string) ?? '1d4+0';
          const offType = getWeaponDamageType(offHand);
          const offMult = getDamageTypeMultiplier(mob, offType);
          const offHit = Math.floor(Math.random() * 20) + 1 + bonuses.hitroll + dexBonus - 2;
          if (offHit >= 5) {
            const offBase = this.rollDice(offDice) + Math.floor(strBonus * 0.75) + bonuses.damroll;
            const offDmg = Math.max(1, Math.floor(offBase * masteryMult * offMult));
            mob.hp -= offDmg;
            player.session.sendLine(`{GYour off-hand strike hits ${mob.shortDesc} for ${offDmg} damage!{x`);
          } else {
            player.session.sendLine(`Your off-hand attack misses ${mob.shortDesc}!`);
          }
        }

        if (mob.hp > 0) {
          ItemStats.tryTriggerWeaponProc(player, weapon, mob, room);
        }
      }

      if (mob.hp > 0) {
        const activeMerc = MercenaryManager.getActiveMercenary(player);
        if (activeMerc) {
          MercenaryManager.executeMercenaryCombatTurn(player, activeMerc, mob, room, (dice) =>
            this.rollDice(dice),
          );
          if (mob.hp <= 0) {
            this.handleMobDeath(player, mob, room, world);
          }
        }
      }

      if (mob.hp <= 0) {
        this.handleMobDeath(player, mob, room, world);
      }
    }

    // 2. Mobs retaliate in active combat rooms only (O(active rooms) instead of O(all world rooms))
    for (const room of activeCombatRooms) {
      if (room.mobs.size === 0) continue;
      for (const mob of room.mobs.values()) {
        if (!mob.targetId) continue;

        if (mob.targetId.startsWith('merc:')) {
          const ownerId = Number(mob.targetId.slice(5));
          const ownerPlayer = room.players.get(ownerId);
          const activeMerc = ownerPlayer ? MercenaryManager.getActiveMercenary(ownerPlayer) : undefined;

          if (!ownerPlayer || !activeMerc) {
            mob.targetId = ownerPlayer ? String(ownerPlayer.characterId) : undefined;
            continue;
          }

          if (AffectManager.hasMobAffect(mob, 'STUN')) {
            room.broadcast(`{Y${mob.shortDesc} is stunned and recovers its balance!{x`);
            continue;
          }

          let rawDmg = this.rollDice(mob.damageDice);
          if (BossMechanicsManager.isEnraged(mob)) {
            rawDmg = Math.floor(rawDmg * 1.35);
          }
          const mercGear = MercenaryManager.getMercGearBonuses(activeMerc);
          const mercMitigation = Math.floor(mercGear.ac / 3);
          const mercDamage = Math.max(1, rawDmg - mercMitigation);

          activeMerc.hp -= mercDamage;
          startRoundOutput(ownerPlayer);
          ownerPlayer.session.sendLine(
            `{R${mob.shortDesc} strikes ${activeMerc.name} for ${mercDamage} damage! (${Math.max(0, activeMerc.hp)}/${MercenaryManager.getEffectiveMaxHp(activeMerc)} HP){x`,
          );

          if (activeMerc.hp <= 0) {
            MercenaryManager.handleMercenaryDefeat(ownerPlayer, activeMerc, room);
            mob.targetId = String(ownerPlayer.characterId);
          }
          continue;
        }

        const targetPlayer = room.players.get(Number(mob.targetId));
        if (!targetPlayer) {
          mob.targetId = undefined;
          continue;
        }

        if (!targetPlayer.targetId) {
          targetPlayer.targetId = mob.instanceId;
        }
        if (AffectManager.hasMobAffect(mob, 'STUN')) {
          room.broadcast(`{Y${mob.shortDesc} is stunned and recovers its balance!{x`);
          continue;
        }

        if (targetPlayer.flags['position'] === 'RESTING') {
          delete targetPlayer.flags['position'];
        }

        startRoundOutput(targetPlayer);

        if (this.tryDodgeOrParry(targetPlayer, mob)) {
          continue;
        }

        let rawDamage = this.rollDice(mob.damageDice);
        if (BossMechanicsManager.isEnraged(mob)) {
          rawDamage = Math.floor(rawDamage * 1.35);
        }
        const mitigation = Math.floor(this.getPlayerArmorClass(targetPlayer) / 3);
        let damage = Math.max(1, rawDamage - mitigation);

        if (getPlayerRace(targetPlayer).key === 'DWARF') {
          damage = Math.max(1, Math.floor(damage * 0.85));
        }
        if (ItemStats.hasAffect(targetPlayer, 'SANCTUARY')) {
          damage = Math.max(1, Math.floor(damage * 0.65));
        }
        if (ItemStats.hasAffect(targetPlayer, 'ICESHIELD')) {
          damage = Math.max(1, Math.floor(damage * 0.9));
        }
        const targetTalents = TalentManager.getBonuses(targetPlayer);
        if (targetTalents.damageMitigationPct > 0) {
          const mitMult = Math.max(0.25, 1 - targetTalents.damageMitigationPct / 100);
          damage = Math.max(1, Math.floor(damage * mitMult));
        }
        const roomFighters = Array.from(room.players.values()).filter(
          (p) => p.targetId === mob.instanceId && p.hp > 0,
        );
        BossMechanicsManager.processBossRound(mob, roomFighters, room, world, (victim, killerMob, r) =>
          this.handlePlayerDeath(victim, killerMob, r, world),
        );
        RaidManager.processRaidBossRound(mob, roomFighters, room);

        targetPlayer.hp -= damage;
        targetPlayer.session.sendLine(`{R${mob.shortDesc} hits you for ${damage} damage!{x`);

        for (const observer of room.players.values()) {
          if (observer.characterId !== targetPlayer.characterId) {
            startRoundOutput(observer);
            observer.session.sendLine(`${mob.shortDesc} hits ${targetPlayer.name}!`);
          }
        }
        const thornsDmg = RiftManager.getPlayerBoons(targetPlayer.characterId).reduce(
          (sum, b) => sum + (b.thornsDamage ?? 0),
          0,
        );
        if (thornsDmg > 0 && mob.hp > 0) {
          mob.hp -= thornsDmg;
          targetPlayer.session.sendLine(
            `{MYour Thorns Aura reflects ${thornsDmg} damage back at ${mob.shortDesc}!{x`,
          );
          if (mob.hp <= 0) {
            this.handleMobDeath(targetPlayer, mob, room, world);
            continue;
          }
        }
        if (mob.hp > 0 && ItemStats.hasAffect(targetPlayer, 'FIRESHIELD')) {
          let fireReflect = Math.max(12 + targetPlayer.level, Math.floor(damage * 0.25));
          if (mob.aiFlags.includes('WEAK_FIRE')) fireReflect = Math.floor(fireReflect * 1.4);
          if (mob.aiFlags.includes('RES_FIRE')) fireReflect = Math.max(1, Math.floor(fireReflect * 0.5));
          mob.hp -= fireReflect;
          targetPlayer.session.sendLine(
            `{RYour Fireshield sears ${mob.shortDesc} for ${fireReflect} fire damage!{x`,
          );
          if (mob.hp <= 0) {
            this.handleMobDeath(targetPlayer, mob, room, world);
            continue;
          }
        }
        if (mob.hp > 0 && ItemStats.hasAffect(targetPlayer, 'ICESHIELD')) {
          let iceReflect = Math.max(10 + targetPlayer.level, Math.floor(damage * 0.2));
          if (mob.aiFlags.includes('WEAK_ICE')) iceReflect = Math.floor(iceReflect * 1.4);
          if (mob.aiFlags.includes('RES_ICE')) iceReflect = Math.max(1, Math.floor(iceReflect * 0.5));
          mob.hp -= iceReflect;
          targetPlayer.session.sendLine(
            `{CYour Iceshield pierces ${mob.shortDesc} for ${iceReflect} frost damage!{x`,
          );
          if (mob.hp <= 0) {
            this.handleMobDeath(targetPlayer, mob, room, world);
            continue;
          }
        }
        if (targetPlayer.hp > 0 && ItemStats.hasAffect(targetPlayer, 'REGENERATION')) {
          const maxHp = ItemStats.getEffectiveMaxHp(targetPlayer);
          if (targetPlayer.hp < maxHp) {
            const regenAmt = Math.min(maxHp - targetPlayer.hp, 25 + targetPlayer.level);
            targetPlayer.hp += regenAmt;
            targetPlayer.session.sendLine(`{GYour Regeneration aura restores ${regenAmt} health!{x`);
          }
        }
        void ScriptRunner.trigger('ON_FIGHT_TICK', 'MOB', mob.templateId, {
          world,
          room,
          player: targetPlayer,
          mob,
        });
        const wimpyHp = Number(targetPlayer.flags['wimpy'] ?? 0);
        if (targetPlayer.hp > 0 && wimpyHp > 0 && targetPlayer.hp <= wimpyHp) {
          targetPlayer.session.sendLine('{Y[Wimpy] Your health is critical — you attempt to flee!{x');
          if (CommandRegistry.attemptFlee(targetPlayer, world)) {
            const newRoom = world.rooms.get(targetPlayer.roomId);
            if (newRoom) {
              targetPlayer.session.sendLine(`\r\n${newRoom.title}`);
            }
            continue;
          }
        }
        if (targetPlayer.hp <= 0) {
          if (this.isImmortal(targetPlayer)) {
            targetPlayer.hp = ItemStats.getEffectiveMaxHp(targetPlayer);
            targetPlayer.session.sendLine(
              '{W[Immortal] Your divine essence prevents death and restores your health!{x',
            );
          } else {
            this.handlePlayerDeath(targetPlayer, mob, room, world);
          }
        }
      }
    }

    // 3. Process active Safe PvP Arena Duels
    ArenaManager.processDuelCombatRound(world, (expr) => this.rollDice(expr));

    // 4. Send a single prompt at the end of the round
    for (const player of affectedPlayers) {
      if (world.players.has(player.characterId)) {
        sendPrompt(player);
      }
    }
  }

  public static getPlayerArmorClass(player: LivePlayer): number {
    const bonuses = ItemStats.getBonuses(player);
    const dexMod = Math.floor((ItemStats.getEffectiveStat(player, 'dex') - 10) / 2);
    return bonuses.ac + dexMod;
  }
  public static handleMobDeath(killer: LivePlayer, mob: LiveMob, room: Room, world: World): void {
    void ScriptRunner.trigger('ON_DEATH', 'MOB', mob.templateId, {
      world,
      room,
      player: killer,
      mob,
    });

    AffectManager.clearMobAffects(mob.instanceId);
    BossMechanicsManager.cleanupMob(mob.instanceId);
    room.mobs.delete(mob.instanceId);
    killer.targetId = undefined;

    killer.session.sendLine(`{Y${mob.shortDesc} is DEAD! R.I.P.{x`);
    room.broadcast(`${mob.shortDesc} is DEAD! R.I.P.`, killer.characterId);

    const mobFaction = FactionManager.getMobFaction(mob, world);
    const factionTier = mobFaction ? FactionManager.getPlayerTierForFaction(killer, mobFaction) : null;
    const factionXpMult = factionTier ? 1 + factionTier.rivalXpBonusPct / 100 : 1;

    const divineExpMult = BoonManager.hasBoon(killer, 'DOUBLE_EXP') ? 2 : 1;
    const eventXpMult = WorldEventManager.getZoneXpMultiplier(room.zoneId);
    const adjustedExp =
      Math.round(mob.expReward * getPlayerRace(killer).xpMultiplier * factionXpMult * eventXpMult) *
      getMentorXpMultiplier(killer, world) *
      divineExpMult;

    const activeMerc = MercenaryManager.getActiveMercenary(killer);
    const mercExpShare = activeMerc ? Math.floor(adjustedExp * 0.3) : 0;
    const playerExpShare = activeMerc ? adjustedExp - mercExpShare : adjustedExp;

    if (!GroupManager.distributeMobExp(killer, playerExpShare, room.id, world)) {
      if (killer.level >= MAX_PLAYER_LEVEL) {
        TalentManager.awardMaxLevelExp(killer, playerExpShare);
        killer.session.sendLine(
          `{M[Ascension XP] +${playerExpShare} XP (Total: ${killer.ascensionExp} XP — use 'paragon' or 'evolve'){x`,
        );
      } else {
        killer.exp += playerExpShare;
        killer.session.sendLine(`{YYou gain ${playerExpShare} experience!{x`);
      }
      RelicManager.awardRelicExp(killer, playerExpShare);
    }

    if (activeMerc && mercExpShare > 0) {
      killer.session.sendLine(
        `{C[${activeMerc.name}] gains ${mercExpShare} experience (30% mercenary share).{x`,
      );
      MercenaryManager.awardMercenaryExp(killer, activeMerc, mercExpShare);
    }

    FactionManager.onMobKilled(killer, mob, world);
    BountyManager.onMobKilled(killer, mob, world);
    WorldEventManager.onMobKilled(killer, mob, room, world);

    RaidManager.onRaidBossKilled(mob, room);
    EndlessTowerManager.onMobKilledInTower(mob, room, world);

    BestiaryTracker.recordKill(killer, mob);
    RiftManager.onMobKilled(mob, world);
    void DungeonManager.onMobKilled(mob, world);

    const isBossMob =
      mob.level >= 13 ||
      mob.keywords.toLowerCase().includes('boss') ||
      mob.keywords.toLowerCase().includes('guardian');

    LootGenerator.rollKillMaterials(killer, mob, isBossMob, world);
    const corpseContents = [
      ...(mob.equippedItems ?? []),
      ...(mob.inventoryItems ?? []),
      ...LootGenerator.rollMobCorpseLoot(mob, world),
    ];

    LootGenerator.createAndProcessCorpse(killer, mob, room, corpseContents);
    GmcpEmitter.broadcastRoomInfo(room, world);
    QuestTracker.onMobKilled(killer, mob.templateId, world);

    // Check immediate level-up for solo or party recipients under Level 50
    const partyInRoom = GroupManager.getPartyMembers(killer.characterId, world).filter(
      (m) => m.roomId === room.id,
    );
    const recipients = partyInRoom.length > 0 ? partyInRoom : [killer];

    for (const member of recipients) {
      const cycleIdx = Array.isArray(member.flags['remortHistory'])
        ? member.flags['remortHistory'].length
        : 0;
      const tier = typeof member.flags['prestigeTier'] === 'number' ? member.flags['prestigeTier'] : 0;
      const nextLevelExp = getExpForNextLevel(member.level, cycleIdx, tier);
      if (member.level < MAX_PLAYER_LEVEL && member.exp >= nextLevelExp) {
        member.level += 1;
        member.trains += 1;
        member.practices += 3;
        member.maxHp += 15;
        member.hp = member.maxHp;
        member.maxMana += 10;
        member.mana = member.maxMana;
        member.session.sendLine(
          `{G*** YOU HAVE REACHED LEVEL ${member.level}! (+1 Train, +3 Practices) ***{x`,
        );
        AdminLogManager.log(
          world,
          'PROGRESSION',
          `Player LEVEL-UP: ${member.name} reached Level ${member.level} (${member.characterClass})!`,
        );

        AdminLogManager.log(
          world,
          'PROGRESSION',
          `${member.name} (${member.characterClass}) reached Level ${member.level}!`,
        );
      }
    }
  }

  public static handlePlayerDeath(player: LivePlayer, killerMob: LiveMob, room: Room, world: World): void {
    if (this.isImmortal(player)) {
      player.hp = ItemStats.getEffectiveMaxHp(player);
      player.session.sendLine('{W[Immortal] Death cannot claim you.{x');
      return;
    }

    player.targetId = undefined;
    if (killerMob.targetId === String(player.characterId)) {
      killerMob.targetId = undefined;
    }
    AdminLogManager.log(
      world,
      'COMBAT',
      `Player DEATH: ${player.name} (Lvl ${player.level} ${player.characterClass}) was slain by ${killerMob ? killerMob.shortDesc : 'environmental hazards'} in ${room.title} (#${room.id}).`,
    );

    room.broadcast(`{R${player.name} has been slain by ${killerMob.shortDesc}!{x`, player.characterId);
    player.session.sendLine(`\r\n{R*** YOU HAVE BEEN SLAIN BY ${killerMob.shortDesc.toUpperCase()}! ***{x`);

    // Restore minimal vitals so the player isn't stuck at 0 HP
    player.hp = Math.max(1, Math.floor(ItemStats.getEffectiveMaxHp(player) * 0.25));
    player.mana = Math.max(1, Math.floor(ItemStats.getEffectiveMaxMana(player) * 0.25));
    player.moves = Math.max(10, Math.floor(player.maxMoves * 0.5));

    // If slain inside an Endless Rift, end the run and record deepest cleared floor
    const activeRift = RiftManager.getRunForPlayer(player.characterId);
    if (activeRift) {
      void RiftManager.endRun(
        activeRift,
        world,
        `${player.name} fell in battle on Floor ${activeRift.floor}!`,
      );
      return;
    }
    const activeDungeon = DungeonManager.getInstanceForPlayer(player.characterId);
    if (activeDungeon) {
      void DungeonManager.removePlayerFromInstance(
        player,
        world,
        `You were defeated inside ${activeDungeon.template.name} and returned to Town Square.`,
      );
      return;
    }

    // Standard open-world death: respawn at Town Square (#1)
    const recallRoom = world.rooms.get(1);
    if (recallRoom && room.id !== recallRoom.id) {
      teleportPlayerToRoom(
        player,
        recallRoom,
        world,
        undefined,
        `${player.name} appears in a flash of restorative light.`,
      );
    }

    player.session.sendLine('{YYou awaken bruised and exhausted back at Town Square.{x');
  }
  public static isValidMonkWeapon(weapon: LiveItem | undefined): boolean {
    if (!weapon) return true; // Unarmed fists
    const text = `${weapon.keywords} ${weapon.shortDesc}`.toLowerCase();
    return /\b(staff|staves|quarterstaff|bo)\b/.test(text);
  }

  public static getMonkUnarmedDice(level: number): string {
    const clampedLvl = Math.max(1, Math.min(MAX_PLAYER_LEVEL, level));
    if (clampedLvl < 10) return '1d6+2';
    const diceCount = 2 + Math.floor(clampedLvl / 11);
    const diceSides = Math.min(12, 6 + Math.floor(clampedLvl / 14));
    const flatBonus = 2 + Math.floor(clampedLvl * 0.67);
    return `${diceCount}d${diceSides}+${flatBonus}`;
  }

  public static getAttackCount(player: LivePlayer): number {
    if (player.characterClass === 'MONK') {
      const weapon = player.equipment['WIELD'];
      if (!this.isValidMonkWeapon(weapon)) {
        return 1; // Non-fist / non-staff weapons severely disrupt Monk martial arts
      }
      const isHasted = ItemStats.hasAffect(player, 'HASTE');
      const baseMonkAttacks = 1 + Math.floor(player.level / 10); // 1 at Lvl 1 -> 10 at Lvl 90-100
      return Math.min(10, baseMonkAttacks + (isHasted ? 1 : 0));
    }

    const isWarrior = player.characterClass === 'WARRIOR';

    const effDex = ItemStats.getEffectiveStat(player, 'dex');
    const effStr = ItemStats.getEffectiveStat(player, 'str');
    const effInt = ItemStats.getEffectiveStat(player, 'int');
    const effWis = ItemStats.getEffectiveStat(player, 'wis');
    const isHasted = ItemStats.hasAffect(player, 'HASTE');

    if (isWarrior) {
      // Warriors scale naturally from 1 up to 5 attacks via level, DEX, STR, and Haste
      let attacks = 1;
      if (player.level >= 8) attacks++;
      if (player.level >= 18) attacks++;
      if (player.level >= 30 && effDex >= 16) attacks++;
      if (player.level >= 42 && (effStr >= 18 || isHasted)) attacks++;
      if (isHasted && attacks < 5) attacks++;
      return Math.min(5, attacks);
    }

    // Non-warrior classes cap at 2 base attacks, but Haste unlocks up to 5 based on stats
    const baseAttacks = player.level >= 12 || effDex >= 16 ? 2 : 1;
    if (!isHasted) {
      return Math.min(2, baseAttacks);
    }

    const primaryStat = Math.max(effDex, effInt, effWis);
    let hastedAttacks = baseAttacks + 1; // At least 2-3 attacks when hasted
    if (primaryStat >= 16) hastedAttacks++;
    if (primaryStat >= 20 && player.level >= 15) hastedAttacks++;
    return Math.min(5, hastedAttacks);
  }

  public static tryDodgeOrParry(player: LivePlayer, mob: LiveMob): boolean {
    const effDex = ItemStats.getEffectiveStat(player, 'dex');
    const effStr = ItemStats.getEffectiveStat(player, 'str');
    const hasWeapon = Boolean(player.equipment['WIELD']);
    const hasShield = Boolean(player.equipment['SHIELD']);

    // 1. Passive Dodge check (scaled by 'dodge' skill proficiency)
    const dodgeProfMult = 0.5 + (getSkillProficiency(player, 'dodge') / 100) * 0.5;
    const classDodgeBonus = player.characterClass === 'ROGUE' ? 10 : 0;
    const raceDodge = getPlayerRace(player).dodgeBonus;
    const rawDodge = classDodgeBonus + raceDodge + (effDex - 10) * 1.5 + player.level * 0.25;
    const dodgeChance = Math.min(40, Math.max(3, rawDodge * dodgeProfMult));

    if (Math.random() * 100 < dodgeChance) {
      player.session.sendLine(`{CYou deftly dodge ${mob.shortDesc}'s attack!{x`);
      tryImproveSkillPassive(player, 'dodge');
      return true;
    }

    // 2. Passive Parry check (requires a wielded weapon or shield; scaled by 'parry' proficiency)
    if (hasWeapon || hasShield) {
      const parryProfMult = 0.5 + (getSkillProficiency(player, 'parry') / 100) * 0.5;
      const classParryBonus = player.characterClass === 'WARRIOR' ? 10 : hasShield ? 5 : 0;
      const rawParry = classParryBonus + (effStr - 10) * 1.2 + (effDex - 10) * 0.5 + player.level * 0.25;
      const parryChance = Math.min(35, Math.max(2, rawParry * parryProfMult));

      if (Math.random() * 100 < parryChance) {
        player.session.sendLine(
          `{YYou parry ${mob.shortDesc}'s blow with your ${hasShield ? 'shield' : 'weapon'}!{x`,
        );
        tryImproveSkillPassive(player, 'parry');
        return true;
      }
    }

    return false;
  }
}
