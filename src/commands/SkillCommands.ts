import { ABILITIES, CharacterClass } from "../combat/Skills.js";
import { CombatManager } from "../combat/CombatManager.js";
import { CommandRegistry } from "./CommandRegistry.js";
import { LiveMob, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { BestiaryTracker } from "./BestiaryCommands.js";
import { GroupManager } from "./GroupCommands.js";
import { RiftManager } from "../world/RiftGenerator.js";
import { TalentManager } from "../combat/Talents.js";
import {
  getProficiencyMultiplier,
  tryImproveSkillPassive,
} from "./TrainPracticeCommands.js";
import { AscensionManager } from "../combat/AscensionSinks.js";
import { AffectManager } from "../combat/Affects.js";
import { ItemStats } from "../world/ItemStats.js";
import { ArenaManager } from "../combat/ArenaManager.js";
import {
  getCompletedClassesInCycle,
  getPlayerTier,
  getRetainedSkills,
} from "./RemortCommands.js";
import { registerHighTierAbilityCommands } from "../combat/HighTierAbilities.js";
import { registerNewClassAbilityCommands } from "../combat/NewClassAbilities.js";
import { canWizardCastSpell, isWizardSpellbookEligible } from "./SpellbookCommands.js";
import { MAX_PLAYER_LEVEL } from '../world/Constants.js';

export function registerSkillCommands(registry: CommandRegistry): void {
  registry.register(
    "skills",
    (player) => {
            const pClass = player.characterClass as CharacterClass;
      const completedCycle = new Set<CharacterClass>(getCompletedClassesInCycle(player));
      const unlockedClasses = new Set<CharacterClass>([pClass, ...completedCycle]);
      const retained = new Set(getRetainedSkills(player));
      const classAbilities = Object.values(ABILITIES).filter(
        (a) => a.classes.some((c) => unlockedClasses.has(c)) || retained.has(a.name)
      );
      player.session.sendLine(`\r\n{Y=== ${Array.from(unlockedClasses).join(' / ')} Abilities ==={x`);
      const tier = getPlayerTier(player);
      for (const ability of Object.values(classAbilities)) {
        const fromPreviousClass = ability.classes.some((c) => completedCycle.has(c));
        const isApex = ability.minLevel >= MAX_PLAYER_LEVEL;
        const reqLvl = fromPreviousClass && !isApex ? 1 : Math.max(1, ability.minLevel - tier * 5);
        const status =
          player.level >= reqLvl
            ? `{GReady{x`
            : `{RLvl ${reqLvl}{x`;
        player.session.sendLine(
          `  {C${ability.name.padEnd(15)}{x [${status}] (${ability.manaCost} mana) - ${ability.description}`,
        );
      }

    },
    ["spells"],
  );

  const invokeAbility = (player: LivePlayer, rawArgs: string, world: World) => {
    const trimmed = rawArgs.trim();
    if (!trimmed) {
      player.session.sendLine("Cast or use which ability?");
      return;
    }

    let abilityKey = "";
    let targetArg = "";

    const quoteMatch = /^['"]([^'"]+)['"]\s*(.*)$/.exec(trimmed);
    if (quoteMatch) {
      abilityKey = quoteMatch[1].toLowerCase();
      targetArg = quoteMatch[2].trim();
    } else {
      const lower = trimmed.toLowerCase();
      const matchedName = Object.keys(ABILITIES)
        .sort((a, b) => b.length - a.length)
        .find((k) => lower === k || lower.startsWith(`${k} `));

      if (matchedName) {
        abilityKey = matchedName;
        targetArg = trimmed.slice(matchedName.length).trim();
      } else {
        const spaceIdx = trimmed.indexOf(" ");
        abilityKey = (
          spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)
        ).toLowerCase();
        targetArg = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();
      }
    }

        const ability = ABILITIES[abilityKey];
    const completedCycle = new Set<CharacterClass>(getCompletedClassesInCycle(player));
    const unlockedClasses = new Set<CharacterClass>([
      player.characterClass as CharacterClass,
      ...completedCycle,
    ]);
    const isRetained = getRetainedSkills(player).includes(ability?.name ?? "");
    const hasUnlockedClass = Boolean(
      ability && ability.classes.some((c) => unlockedClasses.has(c)),
    );
    const wizardEligible =
      Boolean(ability) &&
      unlockedClasses.has("WIZARD") &&
      isWizardSpellbookEligible(ability);

    if (!ability || (!hasUnlockedClass && !wizardEligible && !isRetained)) {
      player.session.sendLine(
        "You don't know any spell or skill by that name.",
      );
      return;
    }
    if (
      player.characterClass === "WIZARD" &&
      ability.manaCost > 0 &&
      !canWizardCastSpell(player, ability.name)
    ) {
      player.session.sendLine(
        `{RYou do not have '${ability.name}' memorized! Use \`scribe ${ability.name}\` and \`memorize ${ability.name}\` first.{x`,
      );
      return;
    }
    if (ability.passive) {
      player.session.sendLine(
        "That is a passive combat skill and triggers automatically.",
      );
      return;
    }
    const tier = getPlayerTier(player);
    const fromPreviousClass = ability.classes.some((c) => completedCycle.has(c));
    const isApex = ability.minLevel >= MAX_PLAYER_LEVEL;
    const effectiveAbilityMinLevel =
      fromPreviousClass && !isApex ? 1 : Math.max(1, ability.minLevel - tier * 5);
    if (player.level < effectiveAbilityMinLevel) {
      player.session.sendLine(
        `You must reach level ${effectiveAbilityMinLevel} to use ${ability.name}.`,
      );
      return;
    }


    const manaMult =
      ability.manaCost > 0 &&
      RiftManager.hasBoon(player.characterId, "arcane_echo")
        ? 0.75
        : 1.0;
    const effectiveManaCost =
      ability.manaCost > 0
        ? Math.max(1, Math.floor(ability.manaCost * manaMult))
        : 0;

    if (player.mana < effectiveManaCost) {
      player.session.sendLine(
        `You don't have enough mana (requires ${effectiveManaCost}).`,
      );
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room) return;

    const profMult = getProficiencyMultiplier(player, ability.name);

    if (ability.targetType === "SELF_OR_ALLY") {
      let targetPlayer: LivePlayer | undefined = player;

      if (targetArg) {
        const kw = targetArg.toLowerCase();
        targetPlayer = Array.from(room.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(kw),
        );
        if (!targetPlayer) {
          player.session.sendLine("They aren't here.");
          return;
        }
      } else if (player.targetId) {
        const partyHere = GroupManager.getPartyMembers(
          player.characterId,
          world,
        ).filter((m) => m.roomId === room.id);
        if (partyHere.length > 1) {
          targetPlayer = partyHere.reduce((lowest, m) =>
            m.hp / m.maxHp < lowest.hp / lowest.maxHp ? m : lowest,
          );
        }
      }

      const targetHpBefore = targetPlayer.hp;
      player.mana -= effectiveManaCost;
      player.waitTicks = ability.waitTicks;
      ability.execute(player, targetPlayer, room);
      tryImproveSkillPassive(player, ability.name);

      const healedRaw = Math.max(0, targetPlayer.hp - targetHpBefore);
      if (
        healedRaw > 0 &&
        AscensionManager.isSkillEvolved(player, ability.name)
      ) {
        const evo = AscensionManager.getEvolutionDef(ability.name);
        if (evo) {
          const bonusHeal = Math.max(
            1,
            Math.floor(healedRaw * (evo.damageOrHealMult - 1)),
          );
          targetPlayer.hp = Math.min(
            ItemStats.getEffectiveMaxHp(targetPlayer),
            targetPlayer.hp + bonusHeal,
          );
          player.session.sendLine(
            `{M[Apex: ${evo.apexTitle}] Restores an extra +${bonusHeal} HP!{x`,
          );
        }
      }
      return;
    }

    if (ability.targetType === "ROOM_AOE") {
      if (room.flags.includes("SAFE")) {
        player.session.sendLine(
          "{YThis is a safe sanctuary. Violence is forbidden here.{x",
        );
        return;
      }
      if (room.mobs.size === 0) {
        player.session.sendLine("There are no enemies here to strike.");
        return;
      }

      player.mana -= effectiveManaCost;
      player.waitTicks = ability.waitTicks;

      const targets = Array.from(room.mobs.values());
      const hpSnapshot = new Map(targets.map((m) => [m.instanceId, m.hp]));
      ability.execute(player, undefined, room);
      tryImproveSkillPassive(player, ability.name);

      const tBonuses = TalentManager.getBonuses(player);
      const spellPowerMult =
        ability.manaCost > 0 ? 1 + tBonuses.spellPowerPct / 100 : 1.0;
      const boons = RiftManager.getPlayerBoons(player.characterId);

      for (const mob of targets) {
        const before = hpSnapshot.get(mob.instanceId) ?? mob.hp;
        const rawDealt = Math.max(0, before - mob.hp);

        if (rawDealt > 0) {
          const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(
            player,
            mob.templateId,
          );
          let elemMult = 1.0;
          if (ability.element) {
            if (mob.aiFlags.includes(`WEAK_${ability.element}`)) elemMult = 1.5;
            else if (mob.aiFlags.includes(`RES_${ability.element}`))
              elemMult = 0.5;
          }

          let boonMult = 1.0;
          for (const b of boons) {
            if (b.damageMult) boonMult *= b.damageMult;
            if (b.executeBonus && mob.hp / mob.maxHp < 0.35) boonMult *= 1.3;
          }

          const isCrit =
            tBonuses.critChancePct > 0 &&
            Math.random() * 100 < tBonuses.critChancePct;
          const critMult = isCrit ? 2.0 : 1.0;

          const finalDealt = Math.max(
            1,
            Math.floor(
              rawDealt *
                profMult *
                masteryMult *
                elemMult *
                boonMult *
                spellPowerMult *
                critMult,
            ),
          );
          mob.hp = before - finalDealt;
        }

        if (mob.hp <= 0) {
          CombatManager.handleMobDeath(player, mob, room, world);
        } else {
          if (!player.targetId) player.targetId = mob.instanceId;
          if (!mob.targetId) mob.targetId = String(player.characterId);
        }
      }
      return;
    }

    if (room.flags.includes("SAFE")) {
      player.session.sendLine(
        "{YThis is a safe sanctuary. Violence is forbidden here.{x",
      );
      return;
    }

    let mob: LiveMob | undefined;
    if (targetArg) {
      const kw = targetArg.toLowerCase();
      mob = Array.from(room.mobs.values()).find((m) =>
        m.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
    } else if (player.targetId) {
      mob = room.mobs.get(player.targetId);
    }

    // Check if the player is targeting their active PvP Duel opponent
    if (!mob && player.pvpTargetId) {
      const duelOpp = room.players.get(player.pvpTargetId);
      if (
        duelOpp &&
        (!targetArg ||
          duelOpp.name.toLowerCase().startsWith(targetArg.toLowerCase()))
      ) {
        player.mana -= effectiveManaCost;
        player.waitTicks = ability.waitTicks;

        const oppHpBefore = duelOpp.hp;
        ability.execute(player, duelOpp, room);
        tryImproveSkillPassive(player, ability.name);

        const rawPvpDmg = Math.max(0, oppHpBefore - duelOpp.hp);
        if (rawPvpDmg > 0) {
          const pvpDmg = Math.max(1, Math.floor(rawPvpDmg * profMult * 0.65));
          duelOpp.hp = Math.max(0, oppHpBefore - pvpDmg);
          player.session.sendLine(
            `{Y[Duel] Your ${ability.name} hits ${duelOpp.name} for ${pvpDmg} damage! (${duelOpp.hp}/${ItemStats.getEffectiveMaxHp(duelOpp)} HP){x`,
          );
          duelOpp.session.sendLine(
            `{R[Duel] ${player.name}'s ${ability.name} hits you for ${pvpDmg} damage! (${duelOpp.hp}/${ItemStats.getEffectiveMaxHp(duelOpp)} HP){x`,
          );
        }

        if (duelOpp.hp <= 0) {
          void ArenaManager.concludeDuel(player, duelOpp, world);
        }
        return;
      }
    }

    if (!mob) {
      player.session.sendLine("Use that on whom?");
      return;
    }

    player.mana -= effectiveManaCost;
    player.waitTicks = ability.waitTicks;

    const hpBefore = mob.hp;
    ability.execute(player, mob, room);
    tryImproveSkillPassive(player, ability.name);

    const rawDealt = Math.max(0, hpBefore - mob.hp);
    if (rawDealt > 0) {
      const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(
        player,
        mob.templateId,
      );
      let elemMult = 1.0;

      if (ability.element) {
        if (mob.aiFlags.includes(`WEAK_${ability.element}`)) {
          elemMult = 1.5;
          player.session.sendLine(
            `{Y[Exploited ${ability.element} Weakness!]{x`,
          );
        } else if (mob.aiFlags.includes(`RES_${ability.element}`)) {
          elemMult = 0.5;
          player.session.sendLine(
            `{C[${mob.shortDesc} resists ${ability.element}!]{x`,
          );
        }
      }

      const boons = RiftManager.getPlayerBoons(player.characterId);
      let boonMult = 1.0;
      for (const b of boons) {
        if (b.damageMult) boonMult *= b.damageMult;
        if (b.executeBonus && mob.hp / mob.maxHp < 0.35) boonMult *= 1.3;
      }

      const tBonuses = TalentManager.getBonuses(player);
      const pBonuses = AscensionManager.getParagonBonuses(player);
      const isEvolved = AscensionManager.isSkillEvolved(player, ability.name);
      const evoDef = isEvolved
        ? AscensionManager.getEvolutionDef(ability.name)
        : undefined;

      const evoMult = evoDef ? evoDef.damageOrHealMult : 1.0;
      const spellPowerMult =
        ability.manaCost > 0
          ? 1 + (tBonuses.spellPowerPct + pBonuses.spellPowerPct) / 100
          : 1.0;
      const isSpellCrit =
        tBonuses.critChancePct > 0 &&
        Math.random() * 100 < tBonuses.critChancePct;
      const critMult = isSpellCrit ? 2.0 : 1.0;

      const finalDealt = Math.max(
        1,
        Math.floor(
          rawDealt *
            profMult *
            masteryMult *
            elemMult *
            boonMult *
            spellPowerMult *
            evoMult *
            critMult,
        ),
      );
      mob.hp = hpBefore - finalDealt;

      if (evoDef) {
        player.session.sendLine(
          `{M[Apex: ${evoDef.apexTitle}] (${finalDealt} total damage){x`,
        );
        if (evoDef.bonusEffect === "STUN_1_ROUND") {
          AffectManager.applyToMob(mob, {
            type: "STUN",
            label: evoDef.apexTitle,
            isDebuff: true,
            durationSeconds: 3,
          });
        } else if (
          evoDef.bonusEffect === "BURN_DOT" ||
          evoDef.bonusEffect === "BLEED_DOT"
        ) {
          AffectManager.applyToMob(mob, {
            type: "POISON",
            label: evoDef.apexTitle,
            isDebuff: true,
            durationSeconds: 6,
            tickDamage: Math.max(4, Math.floor(finalDealt * 0.2)),
          });
        } else if (evoDef.bonusEffect === "VAMPIRIC_25") {
          const healAmt = Math.max(1, Math.floor(finalDealt * 0.25));
          player.hp = Math.min(
            ItemStats.getEffectiveMaxHp(player),
            player.hp + healAmt,
          );
          player.session.sendLine(
            `{G[${evoDef.apexTitle}] You siphon ${healAmt} HP!{x`,
          );
        } else if (evoDef.bonusEffect === "SPLASH_50") {
          const splashDmg = Math.max(1, Math.floor(finalDealt * 0.5));
          for (const otherMob of Array.from(room.mobs.values())) {
            if (otherMob.instanceId === mob.instanceId || otherMob.hp <= 0)
              continue;
            otherMob.hp -= splashDmg;
            player.session.sendLine(
              `{C[${evoDef.apexTitle}] Arcs to ${otherMob.shortDesc} for ${splashDmg} splash damage!{x`,
            );
            if (otherMob.hp <= 0) {
              CombatManager.handleMobDeath(player, otherMob, room, world);
            }
          }
        }
      } else if (isSpellCrit) {
        player.session.sendLine(
          `{Y*** CRITICAL SPELL SURGE! (${finalDealt} total damage) ***{x`,
        );
      }
    }

    if (mob.hp <= 0) {
      CombatManager.handleMobDeath(player, mob, room, world);
    } else {
      player.targetId = mob.instanceId;
      if (!mob.targetId) mob.targetId = String(player.characterId);
    }
  };

  registry.register("cast", invokeAbility, ["c", "skill"]);
  registry.register(
    "backstab",
    (p, args, w) => invokeAbility(p, `backstab ${args}`.trim(), w),
    ["bs"],
  );
  registry.register("cleave", (p, args, w) =>
    invokeAbility(p, `cleave ${args}`.trim(), w),
  );
  registry.register(
    "shieldslam",
    (p, args, w) => invokeAbility(p, `shieldslam ${args}`.trim(), w),
    ["slam"],
  );
  registry.register("gouge", (p, args, w) =>
    invokeAbility(p, `gouge ${args}`.trim(), w),
  );
  registerHighTierAbilityCommands(registry, invokeAbility);
  registerNewClassAbilityCommands(registry, invokeAbility);
}
