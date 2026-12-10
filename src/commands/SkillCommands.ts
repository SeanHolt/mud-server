import { ABILITIES, CharacterClass } from "../combat/Skills.js";
import { CombatManager } from "../combat/CombatManager.js";
import { CommandRegistry } from "./CommandRegistry.js";
import { LiveMob, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { BestiaryTracker } from "./BestiaryCommands.js";
import { getRetainedSkills } from "./RemortCommands.js";
import { GroupManager } from "./GroupCommands.js";

export function registerSkillCommands(registry: CommandRegistry): void {
  registry.register(
    "skills",
    (player) => {
      const pClass = player.characterClass as CharacterClass;
      const retained = new Set(getRetainedSkills(player));
      const classAbilities = Object.values(ABILITIES).filter(
        (a) => a.classes.includes(player.characterClass as CharacterClass) || retained.has(a.name)
      ); player.session.sendLine(`\r\n{Y=== ${pClass} Abilities ==={x`);
      for (const ability of Object.values(classAbilities)) {
        const status =
          player.level >= ability.minLevel
            ? `{GReady{x`
            : `{RLvl ${ability.minLevel}{x`;
        player.session.sendLine(
          `  {C${ability.name.padEnd(15)}{x [${status}] (${ability.manaCost} mana) - ${ability.description}`,
        );
      }
    },
    ["spells"],
  );

  const invokeAbility = (player: LivePlayer, rawArgs: string, world: World) => {
    if (!rawArgs) {
      player.session.sendLine(
        "Use which skill or spell? Type 'skills' to view yours.",
      );
      return;
    }

    // Supports: cast 'magic missile' dummy OR cast fireball dummy OR bash dummy
    let abilityName = "";
    let targetArg = "";
    if (rawArgs.startsWith("'")) {
      const endQuote = rawArgs.indexOf("'", 1);
      if (endQuote === -1)
        return player.session.sendLine(
          "Close the single quote around the spell name.",
        );
      abilityName = rawArgs.slice(1, endQuote).toLowerCase();
      targetArg = rawArgs.slice(endQuote + 1).trim();
    } else {
      const parts = rawArgs.split(/\s+/);
      abilityName = parts[0].toLowerCase();
      targetArg = parts.slice(1).join(" ");
    }

    const ability = ABILITIES[abilityName];
    const isRetained = getRetainedSkills(player).includes(ability.name);
    if (!ability || (!ability.classes.includes(player.characterClass as CharacterClass) && !isRetained)) {
      player.session.sendLine("You don't know any spell or skill by that name.");
      return;
    }
    if (!isRetained && player.level < ability.minLevel) {
      player.session.sendLine(`You must reach level ${ability.minLevel} to use ${ability.name}.`);
      return;
    } if (ability.passive) { player.session.sendLine('That is a passive combat skill and triggers automatically.'); return; }
    if (player.level < ability.minLevel) {
      player.session.sendLine(
        `You must be level ${ability.minLevel} to use ${ability.name}.`,
      );
      return;
    }
    if (player.mana < ability.manaCost) {
      player.session.sendLine("{BYou do not have enough mana!{x");
      return;
    }

    const room = world.rooms.get(player.roomId);
    if (!room) return;

    if (ability.targetType === 'SELF_OR_ALLY') {
      let targetPlayer: LivePlayer | undefined = player;

      if (targetArg) {
        const kw = targetArg.toLowerCase();
        targetPlayer = Array.from(room.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(kw)
        );
        if (!targetPlayer) {
          player.session.sendLine("They aren't here.");
          return;
        }
      } else if (player.targetId) {
        // With no target specified during combat, auto-target the lowest-HP party member in the room
        const partyHere = GroupManager.getPartyMembers(player.characterId, world).filter(
          (m) => m.roomId === room.id
        );
        if (partyHere.length > 1) {
          targetPlayer = partyHere.reduce((lowest, m) =>
            m.hp / m.maxHp < lowest.hp / lowest.maxHp ? m : lowest
          );
        }
      }

      player.mana -= ability.manaCost;
      player.waitTicks = ability.waitTicks;
      ability.execute(player, targetPlayer, room);
      return;
    }

    if (room.flags.includes("SAFE")) {
      player.session.sendLine("{YFighting is forbidden in this sanctuary.{x");
      return;
    }

    const mob: LiveMob | undefined = targetArg
      ? Array.from(room.mobs.values()).find((m) =>
        m.keywords.toLowerCase().includes(targetArg.toLowerCase()),
      )
      : player.targetId
        ? room.mobs.get(player.targetId)
        : undefined;

    if (!mob) {
      player.session.sendLine("Target whom?");
      return;
    }

    player.mana -= ability.manaCost;
    player.waitTicks = ability.waitTicks;

    const hpBefore = mob.hp;
    ability.execute(player, mob, room);

    // Apply Bestiary mastery & elemental weakness/resistance multipliers to damage dealt
    const rawDealt = Math.max(0, hpBefore - mob.hp);
    if (rawDealt > 0) {
      const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(player, mob.templateId);
      let elemMult = 1.0;

      if (ability.element) {
        if (mob.aiFlags.includes(`WEAK_${ability.element}`)) {
          elemMult = 1.5;
          player.session.sendLine(`{Y[Exploited ${ability.element} Weakness!]{x`);
        } else if (mob.aiFlags.includes(`RES_${ability.element}`)) {
          elemMult = 0.5;
          player.session.sendLine(`{C[${mob.shortDesc} resists ${ability.element}!]{x`);
        }
      }

      const finalDealt = Math.max(1, Math.floor(rawDealt * masteryMult * elemMult));
      mob.hp = hpBefore - finalDealt;
    }

    // Engage combat or resolve lethal skill hit
    if (mob.hp <= 0) {
      CombatManager.handleMobDeath(player, mob, room, world);
    } else {
      player.targetId = mob.instanceId;
      if (!mob.targetId) mob.targetId = String(player.characterId);
    }
  };

  registry.register("cast", invokeAbility, ["c", "skill"]);
  registry.register("bash", (p, args, w) =>
    invokeAbility(p, `bash ${args}`.trim(), w),
  );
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
  registry.register(
    "whirlwind",
    (p, args, w) => invokeAbility(p, `whirlwind ${args}`.trim(), w),
    ["ww"],
  );
  registry.register(
    "execute",
    (p, args, w) => invokeAbility(p, `execute ${args}`.trim(), w),
    ["exec"],
  );
  registry.register("gouge", (p, args, w) =>
    invokeAbility(p, `gouge ${args}`.trim(), w),
  );
  registry.register("envenom", (p, args, w) =>
    invokeAbility(p, `envenom ${args}`.trim(), w),
  );
  registry.register("assassinate", (p, args, w) =>
    invokeAbility(p, `assassinate ${args}`.trim(), w),
  );
}
