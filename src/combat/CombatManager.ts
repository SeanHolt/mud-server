import { BestiaryTracker } from "../commands/BestiaryCommands.js";
import { CommandRegistry } from "../commands/CommandRegistry.js";
import { getPlayerPref } from "../commands/ConfigCommands.js";
import { GroupManager } from "../commands/GroupCommands.js";
import { QuestTracker } from "../commands/QuestCommands.js";
import { ScriptRunner } from "../engine/ScriptRunner.js";
import { LiveItem, LiveMob, LivePlayer } from "../world/Entities.js";
import { ItemStats } from "../world/ItemStats.js";
import { getPlayerRace } from "../world/Races.js";
import { Room } from "../world/Room.js";
import { World } from "../world/World.js";
import { AffectManager } from './Affects.js';
import { RiftManager } from '../world/RiftGenerator.js';
import { getMentorXpMultiplier } from '../commands/MentorCommands.js';
import { TalentManager } from './Talents.js';
import { addKeyToKeyring } from '../commands/KeyringCommands.js';
import { DungeonManager } from '../world/DungeonManager.js';
import { getSkillProficiency, tryImproveSkillPassive } from '../commands/TrainPracticeCommands.js';
import { grantMaterial } from '../commands/ProfessionCommands.js';
import { GUILD_RECIPES } from '../world/ProfessionCatalog.js';
import { AscensionManager } from './AscensionSinks.js';
import { ArenaManager } from './ArenaManager.js';
import { RelicManager } from '../world/RelicManager.js';
import { BossMechanicsManager } from './BossMechanics.js';

export const MAX_PLAYER_LEVEL = 50;

export function getExpForNextLevel(level: number): number {
  if (level >= MAX_PLAYER_LEVEL) return 0;
  // Smooth RPG curve: Lvl 1 = 100 XP, Lvl 10 = 7,750 XP, Lvl 25 = 47,500 XP, Lvl 49 = 181,300 XP
  return level * level * 75 + level * 25;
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
        ) continue;
        ally.targetId = mob.instanceId;
        ally.session.sendLine(`\r\n{Y[Auto-Assist] You leap in to assist ${player.name} against ${mob.shortDesc}!{x`);
        room.broadcast(`${ally.name} assists ${player.name} against ${mob.shortDesc}!`, ally.characterId);
      }
    }

    // 1. Players execute 1-5 attacks against their engaged mob target
    for (const player of world.players.values()) {
      if (!player.targetId) continue;
      if (AffectManager.hasPlayerAffect(player, 'STUN')) {
        startRoundOutput(player);
        player.session.sendLine('{YYou are stunned and cannot act this round!{x');
        continue;
      }

      const room = world.rooms.get(player.roomId);
      const mob = room?.mobs.get(player.targetId);
      if (!room || !mob) {
        player.targetId = undefined;
        continue;
      }

      const bonuses = ItemStats.getBonuses(player);
      const talentBonuses = TalentManager.getBonuses(player);
      const weapon = player.equipment['WIELD'];
      const weaponDice = (weapon?.properties?.damageDice as string) ?? '1d4+0';
      const strBonus = Math.floor((ItemStats.getEffectiveStat(player, 'str') - 10) / 2);
      const dexBonus = Math.floor((ItemStats.getEffectiveStat(player, 'dex') - 10) / 2);
      const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(player, mob.templateId);
      const physElemMult = mob.aiFlags.includes('WEAK_PHYSICAL') ? 1.35 : mob.aiFlags.includes('RES_PHYSICAL') ? 0.65 : 1.0;

      if (!mob.targetId) mob.targetId = String(player.characterId);
      startRoundOutput(player);

      const totalAttacks = this.getAttackCount(player);
      const attackLabels = ['', 'second ', 'third ', 'fourth ', 'fifth '];

      for (let swing = 0; swing < totalAttacks; swing++) {
        if (mob.hp <= 0) break;

        const label = attackLabels[swing] ?? '';
        const hitRoll = Math.floor(Math.random() * 20) + 1 + bonuses.hitroll + dexBonus - swing;

        if (hitRoll < 5) {
          player.session.sendLine(`Your ${label}attack misses ${mob.shortDesc}!`);
        } else {
          const baseDmg = this.rollDice(weaponDice) + strBonus + bonuses.damroll;
          const boons = RiftManager.getPlayerBoons(player.characterId);
          let boonMult = 1.0;
          for (const b of boons) {
            if (b.damageMult) boonMult *= b.damageMult;
            if (b.executeBonus && mob.hp / mob.maxHp < 0.35) boonMult *= 1.3;
          }
          const isCrit = talentBonuses.critChancePct > 0 && Math.random() * 100 < talentBonuses.critChancePct;
          const critMult = isCrit ? 2.0 : 1.0;
          let damage = Math.max(1, Math.floor(baseDmg * masteryMult * physElemMult * boonMult * critMult));
          if (BossMechanicsManager.isEnraged(mob)) {
            damage = Math.floor(damage * 1.35);
          }

          mob.hp -= damage;

          if (isCrit) {
            player.session.sendLine(`{Y*** CRITICAL STRIKE! ***{x`);
          }

          const lifesteal = boons.reduce((sum, b) => sum + (b.lifestealPct ?? 0), 0);
          const totalLifesteal = lifesteal + talentBonuses.lifestealPct / 100;
          if (totalLifesteal > 0) {
            const healed = Math.max(1, Math.floor(damage * totalLifesteal));
            player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + healed);
          }
          player.session.sendLine(`{GYour ${label}strike hits ${mob.shortDesc} for ${damage} damage!{x`);
          for (const observer of room.players.values()) {
            if (observer.characterId !== player.characterId) {
              startRoundOutput(observer);
              observer.session.sendLine(`${player.name}'s ${label}strike hits ${mob.shortDesc}!`);
            }
          }
          if (RelicManager.hasRelicPerk(player, 'boss_bane') && (mob.level >= 13 || mob.keywords.toLowerCase().includes('boss'))) {
            const extra = Math.max(1, Math.floor(damage * 0.25));
            mob.hp -= extra;
            player.session.sendLine(`{M[Titanslayer Brand] +${extra} bonus boss damage!{x`);
          }

          if (RelicManager.hasRelicPerk(player, 'mana_siphon')) {
            const effMaxMana = ItemStats.getEffectiveMaxMana(player);
            player.mana = Math.min(effMaxMana, player.mana + 8);
          }

          if (RelicManager.hasRelicPerk(player, 'vampiric_edge')) {
            const drain = Math.max(1, Math.floor(damage * 0.12));
            player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + drain);
          }

          if (RelicManager.hasRelicPerk(player, 'cleaving_arc')) {
            const arcDmg = Math.max(1, Math.floor(damage * 0.35));
            for (const other of Array.from(room.mobs.values())) {
              if (other.instanceId === mob.instanceId || other.hp <= 0) continue;
              other.hp -= arcDmg;
              player.session.sendLine(`{C[Cleaving Arc] ${other.shortDesc} takes ${arcDmg} splash damage!{x`);
              if (other.hp <= 0) {
                this.handleMobDeath(player, other, room, world);
              }
            }
          }

        }

        if (mob.hp > 0) {
          ItemStats.tryTriggerWeaponProc(player, weapon, mob, room);
        }
      }

      if (mob.hp <= 0) {
        this.handleMobDeath(player, mob, room, world);
      }
    }

    // 2. Mobs retaliate (checked against Dodge & Parry)
    for (const room of world.rooms.values()) {
      for (const mob of room.mobs.values()) {
        if (!mob.targetId) continue;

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

        const rawDamage = this.rollDice(mob.damageDice);
        const mitigation = Math.floor(this.getPlayerArmorClass(targetPlayer) / 3);
        let damage = Math.max(1, rawDamage - mitigation);

        if (getPlayerRace(targetPlayer).key === 'DWARF') {
          damage = Math.max(1, Math.floor(damage * 0.85));
        }
        if (ItemStats.hasAffect(targetPlayer, 'SANCTUARY')) {
          damage = Math.max(1, Math.floor(damage * 0.65));
        }
        const targetTalents = TalentManager.getBonuses(targetPlayer);
        if (targetTalents.damageMitigationPct > 0) {
          const mitMult = Math.max(0.25, 1 - targetTalents.damageMitigationPct / 100);
          damage = Math.max(1, Math.floor(damage * mitMult));
        }
        const roomFighters = Array.from(room.players.values()).filter(
          (p) => p.targetId === mob.instanceId && p.hp > 0
        );
        BossMechanicsManager.processBossRound(
          mob,
          roomFighters,
          room,
          world,
          (victim, killerMob, r) => this.handlePlayerDeath(victim, killerMob, r, world)
        );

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
          0
        );
        if (thornsDmg > 0 && mob.hp > 0) {
          mob.hp -= thornsDmg;
          targetPlayer.session.sendLine(`{MYour Thorns Aura reflects ${thornsDmg} damage back at ${mob.shortDesc}!{x`);
          if (mob.hp <= 0) {
            this.handleMobDeath(targetPlayer, mob, room, world);
            continue;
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
            targetPlayer.session.sendLine('{W[Immortal] Your divine essence prevents death and restores your health!{x');
          } else {
            this.handlePlayerDeath(targetPlayer, mob, room, world);
          }
        }
      }
    }

    // Process active Safe PvP Arena Duels
    const processedDuels = new Set<string>();
    for (const player of world.players.values()) {
      if (!player.pvpTargetId) continue;
      const duel = ArenaManager.getActiveDuelForPlayer(player.characterId);
      if (!duel || processedDuels.has(duel.id)) continue;
      processedDuels.add(duel.id);

      const fighterA = world.players.get(duel.fighterAId);
      const fighterB = world.players.get(duel.fighterBId);
      if (!fighterA || !fighterB || fighterA.roomId !== duel.roomId || fighterB.roomId !== duel.roomId) {
        if (fighterA && fighterB) {
          const victor = fighterA.roomId === duel.roomId ? fighterA : fighterB;
          const forfeiter = victor === fighterA ? fighterB : fighterA;
          void ArenaManager.concludeDuel(victor, forfeiter, world, 'won by forfeit against');
        }
        continue;
      }

      const executePvpSwing = (attacker: LivePlayer, defender: LivePlayer): boolean => {
        const atkBonus = ItemStats.getBonuses(attacker);
        const defBonus = ItemStats.getBonuses(defender);
        const wielded = attacker.equipment['WIELD'];
        const dice = typeof wielded?.properties.damageDice === 'string' ? wielded.properties.damageDice : '1d6+2';

        const hitRoll = Math.floor(Math.random() * 20) + 1 + atkBonus.hitroll + Math.floor(attacker.level / 3);
        const targetAc = 10 + Math.floor(defBonus.ac / 2);
        if (hitRoll < targetAc) {
          attacker.session.sendLine(`{DYour duel strike misses ${defender.name}.{x`);
          defender.session.sendLine(`{C${attacker.name}'s strike misses you!{x`);
          return false;
        }

        const rawDmg = Math.max(1, this.rollDice(dice) + atkBonus.damroll + Math.floor((ItemStats.getEffectiveStat(attacker, 'str') - 10) / 2));
        const finalDmg = Math.max(1, Math.floor(rawDmg * 0.65)); // Balanced PvP dampening
        defender.hp = Math.max(0, defender.hp - finalDmg);

        attacker.session.sendLine(`{Y[Duel] You strike ${defender.name} for ${finalDmg} damage! (${defender.hp}/${ItemStats.getEffectiveMaxHp(defender)} HP){x`);
        defender.session.sendLine(`{R[Duel] ${attacker.name} strikes you for ${finalDmg} damage! (${defender.hp}/${ItemStats.getEffectiveMaxHp(defender)} HP){x`);

        return defender.hp <= 0;
      };

      if (executePvpSwing(fighterA, fighterB)) {
        void ArenaManager.concludeDuel(fighterA, fighterB, world);
        continue;
      }
      if (executePvpSwing(fighterB, fighterA)) {
        void ArenaManager.concludeDuel(fighterB, fighterA, world);
      }
    }

    // 3. Send a single prompt at the end of the round
    for (const player of affectedPlayers) {
      if (world.players.has(player.characterId)) {
        sendPrompt(player);
      }
    }
  }

  public static getPlayerArmorClass(player: LivePlayer): number {
    const bonuses = ItemStats.getBonuses(player);
    const dexMod = Math.floor(
      (ItemStats.getEffectiveStat(player, "dex") - 10) / 2,
    );
    return bonuses.ac + dexMod;
  }
  public static handleMobDeath(
    killer: LivePlayer,
    mob: LiveMob,
    room: Room,
    world: World,
  ): void {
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

    const adjustedExp = Math.round(mob.expReward * getPlayerRace(killer).xpMultiplier) * getMentorXpMultiplier(killer, world);
    if (!GroupManager.distributeMobExp(killer, adjustedExp, room.id, world)) {
      killer.exp += adjustedExp;
    }
    killer.session.sendLine(`{YYou gain ${adjustedExp} experience!{x`);

    BestiaryTracker.recordKill(killer, mob);
    RiftManager.onMobKilled(mob, world);
    void DungeonManager.onMobKilled(mob, world);

    // Roll stackable crafting reagents directly into the killer's reagent pouch
    if (Math.random() < 0.45) {
      const matPool =
        mob.level >= 20
          ? ['wyrm_scale', 'astral_shard', 'shadow_ichor', 'starlight_ruby']
          : mob.level >= 10
            ? ['iron_ingot', 'arcane_dust', 'shadow_ichor', 'rough_gem']
            : ['iron_ingot', 'arcane_dust', 'wild_herb', 'rough_gem'];
      const chosenMat = matPool[Math.floor(Math.random() * matPool.length)];
      grantMaterial(killer, chosenMat, mob.level >= 18 ? 2 : 1);
    }

    const isBossMob =
      mob.level >= 13 ||
      mob.keywords.toLowerCase().includes('boss') ||
      mob.keywords.toLowerCase().includes('guardian');

    if (isBossMob && Math.random() < 0.35) {
      grantMaterial(killer, 'void_core', 1);
    }

    const corpseContents: LiveItem[] = [];
    const lootRules = mob.aiFlags.filter((f) => f.startsWith('LOOT_'));

    for (const rule of lootRules) {
      const [, idStr, chanceStr] = rule.split('_');
      const itemId = Number.parseInt(idStr ?? '', 10);
      const chance = Number.parseInt(chanceStr ?? '0', 10);
      const proto = world.itemPrototypes.get(itemId);
      if (!proto) continue;

      if (Math.random() * 100 < chance) {
        const scaledTag = mob.aiFlags.find((f) => f.startsWith('SCALED_LVL_'));
        const scaledLvl = scaledTag ? Number.parseInt(scaledTag.replace('SCALED_LVL_', ''), 10) : 0;
        const baseItemLvl = typeof proto.properties.minLevel === 'number' ? proto.properties.minLevel : 1;

        const props: Record<string, unknown> = { ...proto.properties };
        let shortDesc = proto.shortDesc;

        if (scaledLvl > baseItemLvl && (proto.itemType === 'WEAPON' || proto.itemType === 'ARMOR')) {
          const itemRatio = scaledLvl / Math.max(1, baseItemLvl);
          const statMult = Math.min(3.5, 1 + (itemRatio - 1) * 0.65);

          const scaleNumericProp = (key: string) => {
            if (typeof props[key] === 'number' && (props[key] as number) > 0) {
              props[key] = Math.max(1, Math.round((props[key] as number) * statMult));
            }
          };

          scaleNumericProp('ac');
          scaleNumericProp('hitroll');
          scaleNumericProp('damroll');
          scaleNumericProp('str');
          scaleNumericProp('dex');
          scaleNumericProp('con');
          scaleNumericProp('int');
          scaleNumericProp('wis');
          scaleNumericProp('maxHp');
          scaleNumericProp('maxMana');
          scaleNumericProp('value');

          if (typeof props.damageDice === 'string') {
            const dm = /^(\d+)d(\d+)([+-]\d+)?$/i.exec(props.damageDice.trim());
            if (dm) {
              const c = Number(dm[1]);
              const s = Number(dm[2]);
              const b = Number(dm[3] ?? 0);
              const lvlDiff = scaledLvl - baseItemLvl;
              const newC = Math.min(10, c + Math.floor(lvlDiff / 8));
              const newB = Math.round(b * statMult + lvlDiff * 0.4);
              props.damageDice = `${newC}d${s}${newB >= 0 ? `+${newB}` : newB}`;
            }
          }

          props.minLevel = scaledLvl;
          shortDesc = `${proto.shortDesc} {C[Ascended Lvl ${scaledLvl}]{x`;
        }

        corpseContents.push({
          templateId: proto.id,
          keywords: proto.keywords,
          shortDesc,
          longDesc: proto.longDesc,
          itemType: proto.itemType,
          wearSlot: proto.wearSlot,
          setName: proto.setName ?? null,
          properties: props,
        });
      }

    }
    if (isBossMob && Math.random() < 0.20) {
      const bossRecipes = Object.values(GUILD_RECIPES).filter((r) => r.source === 'BOSS_DROP');
      const baseProto = Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')
        ?? Array.from(world.itemPrototypes.values())[0];

      if (bossRecipes.length > 0 && baseProto) {
        const dropRecipe = bossRecipes[Math.floor(Math.random() * bossRecipes.length)];
        corpseContents.push({
          templateId: baseProto.id,
          keywords: `schematic scroll ${dropRecipe.key} recipe`,
          shortDesc: `{M[${dropRecipe.name}]{x`,
          longDesc: `A rare masterwork schematic scroll. Type 'learn schematic' to study it.`,
          itemType: 'MISC',
          wearSlot: null,
          properties: {
            recipeKey: dropRecipe.key,
            value: 500,
          },
        });
      }
    }

    // Remove keys from the corpse if the killer already holds them on their keyring
    for (let i = corpseContents.length - 1; i >= 0; i--) {
      const drop = corpseContents[i];
      if (drop.itemType === 'KEY' && killer.keyring.has(drop.templateId)) {
        corpseContents.splice(i, 1);
      }
    }

    const goldFindMult = 1 + AscensionManager.getParagonBonuses(killer).goldFindPct / 100;
    const finalMobGold = Math.round(mob.goldReward * goldFindMult);

    const corpse: LiveItem = {
      templateId: 0,
      keywords: `corpse ${mob.keywords}`,
      shortDesc: `the corpse of ${mob.shortDesc}`,
      longDesc: `The slain corpse of ${mob.shortDesc} lies here.`,
      itemType: 'CONTAINER',
      wearSlot: null,
      gold: finalMobGold,
      contents: corpseContents,
      properties: {
        capacity: 20,
        expiresAt: Date.now() + 3 * 60 * 1000,
        mobLevel: mob.level,
        mobMaxHp: mob.maxHp,
        mobDamageDice: mob.damageDice,
        mobAiFlags: [...mob.aiFlags],
      },
    };
    room.items.push(corpse);

    if (getPlayerPref(killer, 'autogold') && (corpse.gold ?? 0) > 0) {
      const coins = corpse.gold!;
      corpse.gold = 0;
      killer.gold += coins;
      killer.session.sendLine(`{YYou loot ${coins} gold coins from ${corpse.shortDesc}.{x`);
    }

    if (getPlayerPref(killer, 'autoloot') && corpse.contents && corpse.contents.length > 0) {
      while (corpse.contents.length > 0) {
        const item = corpse.contents.shift()!;
        if (!addKeyToKeyring(killer, item)) {
          killer.inventory.push(item);
          killer.session.sendLine(`{GYou loot ${item.shortDesc} from ${corpse.shortDesc}.{x`);
        }
      }
    }

    if (getPlayerPref(killer, 'autosac')) {
      const hasGoldLeft = (corpse.gold ?? 0) > 0;
      const hasItemsLeft = (corpse.contents?.length ?? 0) > 0;
      if (!hasGoldLeft && !hasItemsLeft) {
        const idx = room.items.indexOf(corpse);
        if (idx !== -1) room.items.splice(idx, 1);
        killer.gold += 1;
        killer.session.sendLine(`{YYou sacrifice ${corpse.shortDesc} to the gods for 1 gold coin.{x`);
      }
    }

    QuestTracker.onMobKilled(killer, mob.templateId, world);

    const partyInRoom = GroupManager.getPartyMembers(killer.characterId, world).filter(
      (m) => m.roomId === room.id
    );
    const recipients = partyInRoom.length > 0 ? partyInRoom : [killer];

    for (const member of recipients) {
      const nextLevelExp = getExpForNextLevel(member.level);
      if (member.level < MAX_PLAYER_LEVEL && member.exp >= nextLevelExp) {
        member.level += 1;
        member.trains += 1;
        member.practices += 3;
        member.maxHp += 15;
        member.hp = member.maxHp;
        member.maxMana += 10;
        member.mana = member.maxMana;
        member.session.sendLine(`{G*** YOU HAVE REACHED LEVEL ${member.level}! (+1 Train, +3 Practices) ***{x`);
      } else if (member.level >= MAX_PLAYER_LEVEL) {
        TalentManager.awardMaxLevelExp(member, Math.max(10, Math.floor(adjustedExp / recipients.length)));
        RelicManager.awardRelicExp(member, adjustedExp);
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

    room.broadcast(`{R${player.name} has been slain by ${killerMob.shortDesc}!{x`, player.characterId);
    player.session.sendLine(`\r\n{R*** YOU HAVE BEEN SLAIN BY ${killerMob.shortDesc.toUpperCase()}! ***{x`);

    // Restore minimal vitals so the player isn't stuck at 0 HP
    player.hp = Math.max(1, Math.floor(ItemStats.getEffectiveMaxHp(player) * 0.25));
    player.mana = Math.max(1, Math.floor(ItemStats.getEffectiveMaxMana(player) * 0.25));
    player.moves = Math.max(10, Math.floor(player.maxMoves * 0.5));

    // If slain inside an Endless Rift, end the run and record deepest cleared floor
    const activeRift = RiftManager.getRunForPlayer(player.characterId);
    if (activeRift) {
      void RiftManager.endRun(activeRift, world, `${player.name} fell in battle on Floor ${activeRift.floor}!`);
      return;
    }
    const activeDungeon = DungeonManager.getInstanceForPlayer(player.characterId);
    if (activeDungeon) {
      void DungeonManager.removePlayerFromInstance(
        player,
        world,
        `You were defeated inside ${activeDungeon.template.name} and returned to Town Square.`
      );
      return;
    }

    // Standard open-world death: respawn at Town Square (#1)
    const recallRoom = world.rooms.get(1);
    if (recallRoom && room.id !== recallRoom.id) {
      room.players.delete(player.characterId);
      player.roomId = recallRoom.id;
      recallRoom.players.set(player.characterId, player);
      recallRoom.broadcast(`${player.name} appears in a flash of restorative light.`, player.characterId);
    }

    player.session.sendLine('{YYou awaken bruised and exhausted back at Town Square.{x');
  }
  public static getAttackCount(player: LivePlayer): number {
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
    let baseAttacks = player.level >= 12 || effDex >= 16 ? 2 : 1;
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
        player.session.sendLine(`{YYou parry ${mob.shortDesc}'s blow with your ${hasShield ? 'shield' : 'weapon'}!{x`);
        tryImproveSkillPassive(player, 'parry');
        return true;
      }
    }

    return false;
  }
}
