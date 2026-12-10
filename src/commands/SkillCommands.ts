import { ABILITIES, CharacterClass } from "../combat/Skills.js";
import { CombatManager } from "../combat/CombatManager.js";
import { CommandRegistry } from "./CommandRegistry.js";
import { LiveMob, LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { BestiaryTracker } from "./BestiaryCommands.js";
import { getRetainedSkills } from "./RemortCommands.js";
import { GroupManager } from "./GroupCommands.js";
import { RiftManager } from '../world/RiftGenerator.js';
import { TalentManager } from '../combat/Talents.js';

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
    const trimmed = rawArgs.trim();
    if (!trimmed) {
      player.session.sendLine('Cast or use which ability?');
      return;
    }

    let abilityKey = '';
    let targetArg = '';

    // 1. Check for quoted multi-word spell name (e.g. 'magic missile' goblin)
    const quoteMatch = /^['"]([^'"]+)['"]\s*(.*)$/.exec(trimmed);
    if (quoteMatch) {
      abilityKey = quoteMatch[1].toLowerCase();
      targetArg = quoteMatch[2].trim();
    } else {
      // 2. Match longest known ability prefix (supports unquoted multi-word spells like `magic missile goblin`)
      const lower = trimmed.toLowerCase();
      const matchedName = Object.keys(ABILITIES)
        .sort((a, b) => b.length - a.length)
        .find((k) => lower === k || lower.startsWith(`${k} `));

      if (matchedName) {
        abilityKey = matchedName;
        targetArg = trimmed.slice(matchedName.length).trim();
      } else {
        const spaceIdx = trimmed.indexOf(' ');
        abilityKey = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
        targetArg = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();
      }
    }

    const ability = ABILITIES[abilityKey];
    const isRetained = getRetainedSkills(player).includes(ability?.name ?? '');

    if (!ability || (!ability.classes.includes(player.characterClass as CharacterClass) && !isRetained)) {
      player.session.sendLine("You don't know any spell or skill by that name.");
      return;
    }
    if (ability.passive) {
      player.session.sendLine('That is a passive combat skill and triggers automatically.');
      return;
    }
    if (!isRetained && player.level < ability.minLevel) {
      player.session.sendLine(`You must reach level ${ability.minLevel} to use ${ability.name}.`);
      return;
    }

    // Apply Rift Boon mana cost discount (Arcane Echo: 25% less mana)
    const manaMult = ability.manaCost > 0 && RiftManager.hasBoon(player.characterId, 'arcane_echo') ? 0.75 : 1.0;
    const effectiveManaCost = ability.manaCost > 0 ? Math.max(1, Math.floor(ability.manaCost * manaMult)) : 0;

    if (player.mana < effectiveManaCost) {
      player.session.sendLine(`You don't have enough mana (requires ${effectiveManaCost}).`);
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
        const partyHere = GroupManager.getPartyMembers(player.characterId, world).filter(
          (m) => m.roomId === room.id
        );
        if (partyHere.length > 1) {
          targetPlayer = partyHere.reduce((lowest, m) =>
            m.hp / m.maxHp < lowest.hp / lowest.maxHp ? m : lowest
          );
        }
      }

      player.mana -= effectiveManaCost;
      player.waitTicks = ability.waitTicks;
      ability.execute(player, targetPlayer, room);
      return;
    }

    if (ability.targetType === 'ROOM_AOE') {
      if (room.flags.includes('SAFE')) {
        player.session.sendLine('{YThis is a safe sanctuary. Violence is forbidden here.{x');
        return;
      }
      if (room.mobs.size === 0) {
        player.session.sendLine('There are no enemies here to strike.');
        return;
      }

      player.mana -= effectiveManaCost;
      player.waitTicks = ability.waitTicks;

      const targets = Array.from(room.mobs.values());
      const hpSnapshot = new Map(targets.map((m) => [m.instanceId, m.hp]));
      ability.execute(player, targets[0], room);

      const tBonuses = TalentManager.getBonuses(player);
      const spellPowerMult = ability.manaCost > 0 ? 1 + tBonuses.spellPowerPct / 100 : 1.0;
      const boons = RiftManager.getPlayerBoons(player.characterId);

      for (const mob of targets) {
        const before = hpSnapshot.get(mob.instanceId) ?? mob.hp;
        const rawDealt = Math.max(0, before - mob.hp);

        if (rawDealt > 0) {
          const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(player, mob.templateId);
          let elemMult = 1.0;
          if (ability.element) {
            if (mob.aiFlags.includes(`WEAK_${ability.element}`)) elemMult = 1.5;
            else if (mob.aiFlags.includes(`RES_${ability.element}`)) elemMult = 0.5;
          }

          let boonMult = 1.0;
          for (const b of boons) {
            if (b.damageMult) boonMult *= b.damageMult;
            if (b.executeBonus && mob.hp / mob.maxHp < 0.35) boonMult *= 1.3;
          }

          const isCrit = tBonuses.critChancePct > 0 && Math.random() * 100 < tBonuses.critChancePct;
          const critMult = isCrit ? 2.0 : 1.0;

          const finalDealt = Math.max(
            1,
            Math.floor(rawDealt * masteryMult * elemMult * boonMult * spellPowerMult * critMult)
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

    // SINGLE_ENEMY target resolution
    if (room.flags.includes('SAFE')) {
      player.session.sendLine('{YThis is a safe sanctuary. Violence is forbidden here.{x');
      return;
    }

    let mob: LiveMob | undefined;
    if (targetArg) {
      const kw = targetArg.toLowerCase();
      mob = Array.from(room.mobs.values()).find((m) =>
        m.keywords.toLowerCase().split(/\s+/).some((k) => k.startsWith(kw))
      );
    } else if (player.targetId) {
      mob = room.mobs.get(player.targetId);
    }

    if (!mob) {
      player.session.sendLine('Use that on whom?');
      return;
    }

    player.mana -= effectiveManaCost;
    player.waitTicks = ability.waitTicks;

    const hpBefore = mob.hp;
    ability.execute(player, mob, room);

    // Apply Bestiary mastery, elemental weakness/resistance, and Rift Boon multipliers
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

      const boons = RiftManager.getPlayerBoons(player.characterId);
      let boonMult = 1.0;
      for (const b of boons) {
        if (b.damageMult) boonMult *= b.damageMult;
        if (b.executeBonus && mob.hp / mob.maxHp < 0.35) boonMult *= 1.3;
      }

      const tBonuses = TalentManager.getBonuses(player);
      const spellPowerMult = ability.manaCost > 0 ? 1 + tBonuses.spellPowerPct / 100 : 1.0;
      const isSpellCrit = tBonuses.critChancePct > 0 && Math.random() * 100 < tBonuses.critChancePct;
      const critMult = isSpellCrit ? 2.0 : 1.0;

      const finalDealt = Math.max(
        1,
        Math.floor(rawDealt * masteryMult * elemMult * boonMult * spellPowerMult * critMult)
      );
      mob.hp = hpBefore - finalDealt;
      if (isSpellCrit) {
        player.session.sendLine(`{Y*** CRITICAL SPELL SURGE! (${finalDealt} total damage) ***{x`);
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
