import { CommandRegistry } from "./CommandRegistry.js";
import {
  AscensionManager,
  PARAGON_XP_COST,
  ParagonBranch,
  SKILL_EVOLUTION_XP_COST,
  SKILL_EVOLUTIONS,
} from "../combat/AscensionSinks.js";
import { ABILITIES, CharacterClass } from "../combat/Skills.js";
import { MAX_PLAYER_LEVEL } from "../combat/CombatManager.js";
import { MAX_TOTAL_TALENT_POINTS, TalentManager } from "../combat/Talents.js";
import { getRetainedSkills } from "./RemortCommands.js";
import { getSkillProficiency } from "./TrainPracticeCommands.js";
import { PlayerPersistence } from "../db/PlayerPersistence.js";
import { parseRepeatCount } from "../world/PlayerUtils.js";

export function registerAscensionCommands(registry: CommandRegistry): void {
  registry.register(
    "paragon",
    async (player, args) => {
      const [branchRaw, countRaw] = args.trim().split(/\s+/);
      const branch = (branchRaw || "").toLowerCase() as ParagonBranch;

      if (!branch) {
        const b = AscensionManager.getParagonBonuses(player);
        const totalRanks = AscensionManager.getTotalParagonRanks(player);
        player.session.sendLine(
          "\r\n{Y=== Infinite Paragon Ascension Ranks ==={x",
        );
        player.session.sendLine(
          `  Total Paragon Ranks : {G${totalRanks}{x  |  Available Ascension XP: {C${player.ascensionExp}{x (Cost: ${PARAGON_XP_COST} XP/rank)`,
        );
        player.session.sendLine(
          `  {RMight   [{W${player.paragon.might}{R]{x : +5 Max HP, +1 Damroll per rank (Total: +${b.maxHp} HP, +${b.damroll} Damroll)`,
        );
        player.session.sendLine(
          `  {MArcana  [{W${player.paragon.arcana}{M]{x : +5 Max Mana, +1% Spell Power per rank (Total: +${b.maxMana} Mana, +${b.spellPowerPct}% Spell Power)`,
        );
        player.session.sendLine(
          `  {YFortune [{W${player.paragon.fortune}{Y]{x : +1 Hitroll, +2% Gold Find per rank (Total: +${b.hitroll} Hitroll, +${b.goldFindPct}% Gold Find)`,
        );
        player.session.sendLine(
          "\r\nUsage: `paragon <might|arcana|fortune> [count|max]`",
        );
        return;
      }

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(
          `{RParagon Ranks unlock at Level ${MAX_PLAYER_LEVEL}.{x`,
        );
        return;
      }

      if (
        TalentManager.getTotalEarnedPoints(player) < MAX_TOTAL_TALENT_POINTS
      ) {
        player.session.sendLine(
          `{YUnlock all ${MAX_TOTAL_TALENT_POINTS} Endgame Talent Points first (${TalentManager.getTotalEarnedPoints(player)}/${MAX_TOTAL_TALENT_POINTS}).{x`,
        );
        return;
      }

      if (branch !== "might" && branch !== "arcana" && branch !== "fortune") {
        player.session.sendLine(
          "Valid Paragon branches: `might`, `arcana`, or `fortune`.",
        );
        return;
      }

      const maxAffordable = Math.floor(player.ascensionExp / PARAGON_XP_COST);
      if (maxAffordable < 1) {
        player.session.sendLine(
          `{RYou need ${PARAGON_XP_COST} Ascension XP to advance a Paragon Rank (Current: ${player.ascensionExp} XP).{x`,
        );
        return;
      }

      const requested = parseRepeatCount(countRaw, maxAffordable);
      const ranksToBuy = Math.min(requested, maxAffordable);
      const totalXpSpent = ranksToBuy * PARAGON_XP_COST;

      player.ascensionExp -= totalXpSpent;
      player.paragon[branch] += ranksToBuy;
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{G*** PARAGON ASCENSION (+${ranksToBuy})! Your ${branch.toUpperCase()} rank is now ${player.paragon[branch]}! (Spent ${totalXpSpent} XP, ${player.ascensionExp} XP remaining) ***{x`,
      );
    },
    [],
    { category: "General" },
  );

  registry.register(
    "evolve",
    async (player, args) => {
      const query = args.trim().toLowerCase();
      const retained = new Set(getRetainedSkills(player));

      const eligibleAbilities = Object.values(ABILITIES).filter(
        (a) =>
          !a.passive &&
          a.name in SKILL_EVOLUTIONS &&
          ((a.classes.includes(player.characterClass as CharacterClass) &&
            player.level >= a.minLevel) ||
            retained.has(a.name)),
      );

      if (!query) {
        player.session.sendLine("\r\n{M=== Apex Skill & Spell Evolution ==={x");
        player.session.sendLine(
          `  Available Ascension XP: {C${player.ascensionExp}{x  |  Evolution Cost: {Y${SKILL_EVOLUTION_XP_COST} XP{x (Requires 100% Proficiency)`,
        );
        if (eligibleAbilities.length === 0) {
          player.session.sendLine(
            "  No evolvable class or legacy abilities unlocked yet.",
          );
          return;
        }

        for (const ab of eligibleAbilities) {
          const evo = SKILL_EVOLUTIONS[ab.name];
          const evolved = AscensionManager.isSkillEvolved(player, ab.name);
          const prof = getSkillProficiency(player, ab.name);
          const badge = evolved
            ? "{G[EVOLVED]{x"
            : prof >= 100
              ? "{Y[READY]  {x"
              : `{D[${prof}%]   {x`;
          player.session.sendLine(
            `  ${badge} {W${ab.name.padEnd(16)}{x -> {M${evo.apexTitle}{x: ${evo.description}`,
          );
        }
        player.session.sendLine("\r\nUsage: `evolve <skillOrSpellName>`");
        return;
      }

      if (player.level < MAX_PLAYER_LEVEL) {
        player.session.sendLine(
          `{RSkill Evolution unlocks at Level ${MAX_PLAYER_LEVEL}.{x`,
        );
        return;
      }

      const ability = eligibleAbilities.find((a) =>
        a.name.toLowerCase().startsWith(query),
      );
      if (!ability) {
        player.session.sendLine(
          `No evolvable ability matching '${args.trim()}' found among your unlocked skills.`,
        );
        return;
      }

      if (AscensionManager.isSkillEvolved(player, ability.name)) {
        player.session.sendLine(
          `{Y${ability.name} has already evolved into ${SKILL_EVOLUTIONS[ability.name].apexTitle}!{x`,
        );
        return;
      }

      const prof = getSkillProficiency(player, ability.name);
      if (prof < 100) {
        player.session.sendLine(
          `{RYou must master ${ability.name} to 100% proficiency before evolving it (Current: ${prof}%). Use \`practice ${ability.name}\`.{x`,
        );
        return;
      }

      if (player.ascensionExp < SKILL_EVOLUTION_XP_COST) {
        player.session.sendLine(
          `{RYou need ${SKILL_EVOLUTION_XP_COST} Ascension XP to evolve ${ability.name} (Current: ${player.ascensionExp} XP).{x`,
        );
        return;
      }

      player.ascensionExp -= SKILL_EVOLUTION_XP_COST;
      player.evolvedSkills.add(ability.name.toLowerCase());
      await PlayerPersistence.savePlayer(player);

      const evo = SKILL_EVOLUTIONS[ability.name];
      player.session.sendLine(
        `\r\n{M*** APEX EVOLUTION COMPLETE! '${ability.name}' has transcended into [${evo.apexTitle}]! ***{x`,
      );
      player.session.sendLine(`{G${evo.description}{x`);
    },
    [],
    { category: "General" },
  );
}
