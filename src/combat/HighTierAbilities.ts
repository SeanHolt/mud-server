import { AbilityDef } from "./Skills.js";
import { CombatManager } from "./CombatManager.js";
import { MAX_PLAYER_LEVEL } from "../world/Constants.js";
import { LiveMob, LivePlayer } from "../world/Entities.js";
import { ItemStats } from "../world/ItemStats.js";
import { AffectManager } from "./Affects.js";
import { CommandRegistry } from "../commands/CommandRegistry.js";
import { BoonManager } from "../world/BoonManager.js";

function calcScaledDamage(
  player: LivePlayer,
  stat: "str" | "dex" | "int" | "wis",
  mult: number,
  flatBonus: number,
  mob?: LiveMob,
): number {
  const statVal = ItemStats.getEffectiveStat(player, stat);
  const divineMult = BoonManager.hasBoon(player, "DOUBLE_DAMAGE") ? 2 : 1;
  const raw = Math.floor(
    (statVal * mult +
      player.level * 1.4 +
      flatBonus +
      CombatManager.rollDice("2d8")) *
      divineMult,
  );
  if (!mob) return Math.max(1, raw);
  const weak = mob.aiFlags.some((f) => f.startsWith("WEAK_"));
  return Math.max(1, Math.floor(raw * (weak ? 1.15 : 1.0)));
}

export const HIGH_TIER_ABILITIES: Record<string, AbilityDef> = {
  // =========================================================================
  // WARRIOR (Levels 25 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  whirlwind: {
    name: "whirlwind",
    classes: ["WARRIOR"],
    minLevel: 25,
    manaCost: 0,
    waitTicks: 6,
    targetType: "ROOM_AOE",
    element: "PHYSICAL",
    description: "Spin in a steel tempest, striking every enemy in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "str", 1.6, 18);
      player.session.sendLine(
        `{YYou unleash a devastating WHIRLWIND of steel across the room!{x`,
      );
      room.broadcast(
        `${player.name} spins in a deadly whirlwind of steel!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `  {GYour whirlwind slashes ${mob.shortDesc} for ${dmg} damage!{x`,
        );
      }
    },
  },
  sunder: {
    name: "sunder",
    classes: ["WARRIOR"],
    minLevel: 35,
    manaCost: 0,
    waitTicks: 5,
    targetType: "OFFENSIVE",
    element: "PHYSICAL",
    description:
      "Shatter an enemy’s armor, dealing heavy damage and weakening their defense.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "str", 1.9, 25, mob);
      mob.hp -= dmg;
      AffectManager.applyToMob(mob, {
        type: "CURSE",
        label: "Sundered Armor",
        isDebuff: true,
        durationSeconds: 18,
        acMod: -15,
      });
      player.session.sendLine(
        `{YYour crushing SUNDER cleaves ${mob.shortDesc} for ${dmg} damage and shatters their armor!{x`,
      );
      room.broadcast(
        `${player.name} sunders ${mob.shortDesc}'s armor!`,
        player.characterId,
      );
    },
  },
  "war cry": {
    name: "war cry",
    classes: ["WARRIOR"],
    minLevel: 45,
    manaCost: 0,
    waitTicks: 5,
    targetType: "SELF_OR_ALLY",
    description:
      "Let out a thunderous battle cry that boosts hitroll and damroll.",
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: "BLESS",
        label: "Thunderous War Cry",
        isDebuff: false,
        durationSeconds: 180,
        hitrollMod: 6,
        damrollMod: 8,
      });
      player.session.sendLine(
        "{RYou roar a thunderous WAR CRY, surging with battle fury (+6 Hit, +8 Dam)!{x",
      );
      room.broadcast(
        `${player.name} lets out an earth-shaking war cry!`,
        player.characterId,
      );
    },
  },
  juggernaut: {
    name: "juggernaut",
    classes: ["WARRIOR"],
    minLevel: 55,
    manaCost: 0,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description:
      "Harden your stance like an unstoppable fortress (+25 AC and Sanctuary).",
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: "SANCTUARY",
        label: "Juggernaut Bulwark",
        isDebuff: false,
        durationSeconds: 90,
        acMod: 25,
      });
      player.session.sendLine(
        "{WYou lock your shield into an impenetrable JUGGERNAUT stance!{x",
      );
      room.broadcast(
        `${player.name} assumes an immovable juggernaut stance!`,
        player.characterId,
      );
    },
  },
  "seismic slam": {
    name: "seismic slam",
    classes: ["WARRIOR"],
    minLevel: 65,
    manaCost: 0,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "PHYSICAL",
    description:
      "Slam the earth with titanic force, damaging and stunning foes.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "str", 2.2, 45);
      player.session.sendLine(
        "{YYou drive your weapon into the ground, unleashing a SEISMIC SLAM!{x",
      );
      room.broadcast(
        `${player.name} shatters the ground with a seismic shockwave!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        if (Math.random() < 0.45) {
          AffectManager.applyToMob(mob, {
            type: "STUN",
            label: "Earthquake Stun",
            isDebuff: true,
            durationSeconds: 4,
          });
        }
        player.session.sendLine(
          `  {GThe shockwave blasts ${mob.shortDesc} for ${dmg} earth damage!{x`,
        );
      }
    },
  },
  execute: {
    name: "execute",
    classes: ["WARRIOR"],
    minLevel: 75,
    manaCost: 0,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    element: "PHYSICAL",
    description:
      "Deliver a lethal finishing blow that deals double damage to wounded foes (<35% HP).",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const isWounded = mob.hp / Math.max(1, mob.maxHp) < 0.35;
      const dmg = calcScaledDamage(
        player,
        "str",
        isWounded ? 3.8 : 2.1,
        60,
        mob,
      );
      mob.hp -= dmg;
      player.session.sendLine(
        `{R*** EXECUTE! You cleave ${mob.shortDesc} for ${dmg} devastating damage${isWounded ? " (WOUNDED BONUS!)" : ""}! ***{x`,
      );
      room.broadcast(
        `${player.name} delivers a brutal executing strike to ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  bladestorm: {
    name: "bladestorm",
    classes: ["WARRIOR"],
    minLevel: 85,
    manaCost: 0,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "PHYSICAL",
    description:
      "Become a hurricane of steel, striking all room enemies twice.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "str", 1.85, 55);
      player.session.sendLine(
        "{R*** BLADESTORM! You erupt into a relentless hurricane of steel! ***{x",
      );
      room.broadcast(
        `${player.name} becomes an unstoppable bladestorm!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        const total = dmg * 2;
        mob.hp -= total;
        player.session.sendLine(
          `  {GYour twin steel arcs carve ${mob.shortDesc} for ${total} total damage!{x`,
        );
      }
    },
  },
  "titan avatar": {
    name: "titan avatar",
    classes: ["WARRIOR"],
    minLevel: 92,
    manaCost: 0,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description:
      "Channel the colossal might of the Elder Titans (+12 Hit/Dam, +30 AC).",
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: "HASTE",
        label: "Avatar of the Titans",
        isDebuff: false,
        durationSeconds: 180,
        hitrollMod: 12,
        damrollMod: 12,
        acMod: 30,
      });
      player.session.sendLine(
        "{Y*** TITAN AVATAR! Colossal golden strength surges through your frame! ***{x",
      );
      room.broadcast(
        `${player.name} grows radiant with the colossal might of a Titan!`,
        player.characterId,
      );
    },
  },
  worldbreaker: {
    name: "worldbreaker",
    classes: ["WARRIOR"],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 0,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    element: "PHYSICAL",
    description:
      "Apex Warrior Technique: Cataclysmic overhead strike that shatters heaven and earth.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "str", 4.4, 140, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{R*** WORLDBREAKER! You split the earth beneath ${mob.shortDesc} for ${dmg} catastrophic damage! ***{x`,
      );
      room.broadcast(
        `${player.name} unleashes WORLDBREAKER upon ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  // =========================================================================
  // MAGE (Levels 25 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  "chain lightning": {
    name: "chain lightning",
    classes: ["MAGE"],
    minLevel: 25,
    manaCost: 38,
    waitTicks: 6,
    targetType: "ROOM_AOE",
    element: "LIGHTNING",
    description:
      "Hurl an arc of lightning that leaps across every enemy in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "int", 1.8, 28);
      player.session.sendLine(
        "{CBolts of CHAIN LIGHTNING arc wildly from your fingertips!{x",
      );
      room.broadcast(
        `Forked lightning erupts from ${player.name}'s hands!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {CLightning sears ${mob.shortDesc} for ${dmg} shock damage!{x`,
        );
      }
    },
  },
  "ice lance": {
    name: "ice lance",
    classes: ["MAGE"],
    minLevel: 35,
    manaCost: 42,
    waitTicks: 5,
    targetType: "OFFENSIVE",
    element: "ICE",
    description: "Impale a target with a razor-sharp spear of glacial ice.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "int", 2.35, 38, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{CYour glacial ICE LANCE pierces ${mob.shortDesc} for ${dmg} frost damage!{x`,
      );
      room.broadcast(
        `${player.name} impales ${mob.shortDesc} with a jagged lance of ice!`,
        player.characterId,
      );
    },
  },
  "arcane barrier": {
    name: "arcane barrier",
    classes: ["MAGE"],
    minLevel: 45,
    manaCost: 50,
    waitTicks: 5,
    targetType: "SELF_OR_ALLY",
    description:
      "Surround yourself or an ally with a shimmering mana ward (+30 AC & Sanctuary).",
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      AffectManager.applyToPlayer(recipient, {
        type: "SANCTUARY",
        label: "Arcane Mana Barrier",
        isDebuff: false,
        durationSeconds: 180,
        acMod: 30,
      });
      recipient.session.sendLine(
        "{MA crystalline ARCANE BARRIER wraps around you (+30 AC & Sanctuary)!{x",
      );
      room.broadcast(
        `A shimmering violet ward surrounds ${recipient.name}.`,
        recipient.characterId,
      );
    },
  },
  "meteor swarm": {
    name: "meteor swarm",
    classes: ["MAGE"],
    minLevel: 55,
    manaCost: 75,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "FIRE",
    description:
      "Call down flaming meteors from the heavens to obliterate all enemies in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "int", 2.55, 65);
      player.session.sendLine(
        "{R*** METEOR SWARM! Blazing celestial boulders rain down upon the chamber! ***{x",
      );
      room.broadcast(
        `${player.name} calls down a cataclysmic meteor storm!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {RA flaming meteor crushes ${mob.shortDesc} for ${dmg} fire damage!{x`,
        );
      }
    },
  },
  disintegrate: {
    name: "disintegrate",
    classes: ["MAGE"],
    minLevel: 65,
    manaCost: 85,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    element: "LIGHTNING",
    description: "Fire a focused beam of pure unmaking energy at a single foe.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "int", 3.1, 85, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{MYour emerald DISINTEGRATE beam atomizes ${mob.shortDesc} for ${dmg} arcane damage!{x`,
      );
      room.broadcast(
        `${player.name} blasts ${mob.shortDesc} with a searing green ray!`,
        player.characterId,
      );
    },
  },
  "glacial nova": {
    name: "glacial nova",
    classes: ["MAGE"],
    minLevel: 75,
    manaCost: 95,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "ICE",
    description:
      "Flash-freeze the entire room, dealing massive frost damage and stunning enemies.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "int", 2.75, 90);
      player.session.sendLine(
        "{C*** GLACIAL NOVA! Absolute zero expands outward from your staff! ***{x",
      );
      room.broadcast(
        `${player.name} flash-freezes the entire room in glacial ice!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        if (Math.random() < 0.5) {
          AffectManager.applyToMob(mob, {
            type: "STUN",
            label: "Deep Freeze",
            isDebuff: true,
            durationSeconds: 5,
          });
        }
        player.session.sendLine(
          `  {CFrost shatters ${mob.shortDesc} for ${dmg} ice damage!{x`,
        );
      }
    },
  },
  "astral surge": {
    name: "astral surge",
    classes: ["MAGE"],
    minLevel: 85,
    manaCost: 20,
    waitTicks: 5,
    targetType: "SELF_OR_ALLY",
    description:
      "Channel raw astral ley-lines to restore a massive surge of Mana.",
    execute(player, _target, room) {
      const maxM = ItemStats.getEffectiveMaxMana(player);
      const restore = Math.floor(maxM * 0.45);
      player.mana = Math.min(maxM, player.mana + restore);
      player.session.sendLine(
        `{C*** ASTRAL SURGE! Pure starlight floods your mind (+${restore} Mana)! ***{x`,
      );
      room.broadcast(
        `${player.name} draws in a vortex of shimmering astral energy!`,
        player.characterId,
      );
    },
  },
  "arcane singularity": {
    name: "arcane singularity",
    classes: ["MAGE"],
    minLevel: 92,
    manaCost: 135,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "LIGHTNING",
    description:
      "Tear open a miniature black hole that crushes all enemies in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "int", 3.4, 130);
      player.session.sendLine(
        "{M*** ARCANE SINGULARITY! A collapsing void vortex implodes across the room! ***{x",
      );
      room.broadcast(
        `${player.name} opens a gravity-warping arcane singularity!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {MThe void implosion crushes ${mob.shortDesc} for ${dmg} arcane damage!{x`,
        );
      }
    },
  },
  supernova: {
    name: "supernova",
    classes: ["MAGE"],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 180,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    element: "FIRE",
    description:
      "Apex Mage Spell: Detonate the fury of a dying star directly upon a single enemy.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "int", 4.8, 180, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{Y*** SUPERNOVA! Blinding stellar fire annihilates ${mob.shortDesc} for ${dmg} catastrophic damage! ***{x`,
      );
      room.broadcast(
        `${player.name} unleashes a blinding SUPERNOVA upon ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  // =========================================================================
  // CLERIC (Levels 25 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  "holy smite": {
    name: "holy smite",
    classes: ["CLERIC"],
    minLevel: 25,
    manaCost: 35,
    waitTicks: 5,
    targetType: "OFFENSIVE",
    element: "HOLY",
    description: "Call down a pillar of sacred radiance to sear an enemy.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "wis", 2.0, 28, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{YA pillar of HOLY SMITE strikes ${mob.shortDesc} for ${dmg} radiant damage!{x`,
      );
      room.broadcast(
        `${player.name} calls down sacred fire upon ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  "mass heal": {
    name: "mass heal",
    classes: ["CLERIC"],
    minLevel: 35,
    manaCost: 65,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description: "Bathe all allies in the room in restorative golden light.",
    execute(player, _target, room) {
      const healAmt = Math.floor(
        ItemStats.getEffectiveStat(player, "wis") * 5 + player.level * 4 + 60,
      );
      player.session.sendLine(
        `{YYou channel a wave of MASS HEAL across every ally in the room!{x`,
      );
      room.broadcast(
        `Warm golden radiance washes over everyone in the room!`,
        player.characterId,
      );
      for (const ally of room.players.values()) {
        const maxH = ItemStats.getEffectiveMaxHp(ally);
        ally.hp = Math.min(maxH, ally.hp + healAmt);
        ally.session.sendLine(
          `  {G${player.name}'s Mass Heal restores ${healAmt} HP! (${ally.hp}/${maxH} HP){x`,
        );
      }
    },
  },
  "divine aegis": {
    name: "divine aegis",
    classes: ["CLERIC"],
    minLevel: 45,
    manaCost: 55,
    waitTicks: 5,
    targetType: "SELF_OR_ALLY",
    description:
      "Bless an ally with an angelic shield (+35 AC, +5 Hitroll, Sanctuary).",
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      AffectManager.applyToPlayer(recipient, {
        type: "SANCTUARY",
        label: "Divine Aegis",
        isDebuff: false,
        durationSeconds: 240,
        acMod: 35,
        hitrollMod: 5,
      });
      recipient.session.sendLine(
        "{WAn angelic DIVINE AEGIS surrounds you (+35 AC, +5 Hit, Sanctuary)!{x",
      );
      room.broadcast(
        `Golden wings of light shield ${recipient.name}.`,
        recipient.characterId,
      );
    },
  },
  "wrath of heaven": {
    name: "wrath of heaven",
    classes: ["CLERIC"],
    minLevel: 55,
    manaCost: 75,
    waitTicks: 7,
    targetType: "ROOM_AOE",
    element: "HOLY",
    description: "Rain searing celestial judgement upon all foes in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "wis", 2.45, 60);
      player.session.sendLine(
        "{Y*** WRATH OF HEAVEN! Blinding lances of holy judgement strike every foe! ***{x",
      );
      room.broadcast(
        `${player.name} calls down the Wrath of Heaven!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {YSacred fire sears ${mob.shortDesc} for ${dmg} holy damage!{x`,
        );
      }
    },
  },
  sunburst: {
    name: "sunburst",
    classes: ["CLERIC"],
    minLevel: 65,
    manaCost: 85,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    element: "HOLY",
    description:
      "Ignite a miniature sun that burns an enemy and heals you for half the damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "wis", 2.9, 80, mob);
      mob.hp -= dmg;
      const heal = Math.floor(dmg * 0.5);
      player.hp = Math.min(
        ItemStats.getEffectiveMaxHp(player),
        player.hp + heal,
      );
      player.session.sendLine(
        `{YYour SUNBURST sears ${mob.shortDesc} for ${dmg} holy damage and restores ${heal} HP!{x`,
      );
      room.broadcast(
        `${player.name} detonates a blazing sunburst upon ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  miracle: {
    name: "miracle",
    classes: ["CLERIC"],
    minLevel: 78,
    manaCost: 110,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description:
      "Invoke a divine miracle that restores 85% of a target’s Maximum HP.",
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      const maxH = ItemStats.getEffectiveMaxHp(recipient);
      const heal = Math.floor(maxH * 0.85);
      recipient.hp = Math.min(maxH, recipient.hp + heal);
      recipient.session.sendLine(
        `{Y*** MIRACLE! Blinding celestial grace restores ${heal} HP! ***{x`,
      );
      room.broadcast(
        `A radiant miracle restores ${recipient.name} to near-full vitality!`,
        recipient.characterId,
      );
    },
  },
  "seraphic benediction": {
    name: "seraphic benediction",
    classes: ["CLERIC"],
    minLevel: 90,
    manaCost: 120,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description:
      "Bestow Haste, Sanctuary, and +10 Hit/Dam onto yourself or an ally.",
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      AffectManager.applyToPlayer(recipient, {
        type: "HASTE",
        label: "Seraphic Benediction",
        isDebuff: false,
        durationSeconds: 240,
        hitrollMod: 10,
        damrollMod: 10,
        acMod: 25,
      });
      AffectManager.applyToPlayer(recipient, {
        type: "SANCTUARY",
        label: "Seraphic Sanctuary",
        isDebuff: false,
        durationSeconds: 240,
      });
      recipient.session.sendLine(
        "{Y*** SERAPHIC BENEDICTION! Angels empower you with Haste, Sanctuary, and +10 Hit/Dam! ***{x",
      );
      room.broadcast(
        `Choirs of golden light descend upon ${recipient.name}!`,
        recipient.characterId,
      );
    },
  },
  apotheosis: {
    name: "apotheosis",
    classes: ["CLERIC"],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 165,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    element: "HOLY",
    description:
      "Apex Cleric Spell: Unleash pure divine avatar wrath upon a foe and fully heal yourself.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "wis", 4.3, 150, mob);
      mob.hp -= dmg;
      player.hp = ItemStats.getEffectiveMaxHp(player);
      player.session.sendLine(
        `{Y*** APOTHEOSIS! Divine avatar wrath smites ${mob.shortDesc} for ${dmg} holy damage and restores you to 100% HP! ***{x`,
      );
      room.broadcast(
        `${player.name} ascends into radiant APOTHEOSIS, smiting ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  // =========================================================================
  // ROGUE (Levels 25 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  envenom: {
    name: "envenom",
    classes: ["ROGUE"],
    minLevel: 25,
    manaCost: 0,
    waitTicks: 4,
    targetType: "OFFENSIVE",
    element: "SHADOW",
    description:
      "Slash an enemy with a toxin-coated blade, dealing instant and periodic poison damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "dex", 1.75, 22, mob);
      mob.hp -= dmg;
      AffectManager.applyToMob(mob, {
        type: "POISON",
        label: "Deadly Nightshade",
        isDebuff: true,
        durationSeconds: 18,
        tickDamage: Math.max(12, Math.floor(player.level * 1.5)),
      });
      player.session.sendLine(
        `{GYour ENVENOM slash injects deadly toxin into ${mob.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} slashes ${mob.shortDesc} with a dripping poisoned blade!`,
        player.characterId,
      );
    },
  },
  "fan of knives": {
    name: "fan of knives",
    classes: ["ROGUE"],
    minLevel: 35,
    manaCost: 0,
    waitTicks: 5,
    targetType: "ROOM_AOE",
    element: "PHYSICAL",
    description: "Hurl a spray of razor daggers at every enemy in the room.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "dex", 1.7, 25);
      player.session.sendLine(
        "{CYou unleash a deadly FAN OF KNIVES across the room!{x",
      );
      room.broadcast(
        `${player.name} hurls a lethal storm of throwing daggers!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {GA dagger pierces ${mob.shortDesc} for ${dmg} damage!{x`,
        );
      }
    },
  },
  shadowstep: {
    name: "shadowstep",
    classes: ["ROGUE"],
    minLevel: 45,
    manaCost: 0,
    waitTicks: 4,
    targetType: "SELF_OR_ALLY",
    description:
      "Vanish into the shadows to gain Haste, +8 Hitroll, and +20 AC.",
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: "HASTE",
        label: "Shadowstep Blur",
        isDebuff: false,
        durationSeconds: 150,
        hitrollMod: 8,
        acMod: 20,
      });
      player.session.sendLine(
        "{MYou melt into the shadows with SHADOWSTEP (+8 Hit, +20 AC, Haste)!{x",
      );
      room.broadcast(
        `${player.name} blurs into a wisp of living shadow!`,
        player.characterId,
      );
    },
  },
  eviscerate: {
    name: "eviscerate",
    classes: ["ROGUE"],
    minLevel: 55,
    manaCost: 0,
    waitTicks: 5,
    targetType: "OFFENSIVE",
    element: "PHYSICAL",
    description: "Strike vital arteries for massive burst damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "dex", 2.75, 55, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{RYour ruthless EVISCERATE tears into ${mob.shortDesc} for ${dmg} critical damage!{x`,
      );
      room.broadcast(
        `${player.name} brutally eviscerates ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  "death blossom": {
    name: "death blossom",
    classes: ["ROGUE"],
    minLevel: 68,
    manaCost: 0,
    waitTicks: 6,
    targetType: "ROOM_AOE",
    element: "SHADOW",
    description:
      "Dash between every enemy in the room, striking each from the shadows.",
    execute(player, _target, room) {
      const dmg = calcScaledDamage(player, "dex", 2.35, 70);
      player.session.sendLine(
        "{M*** DEATH BLOSSOM! You blink through the shadows, striking every enemy! ***{x",
      );
      room.broadcast(
        `${player.name} flashes across the room in a blur of shadow strikes!`,
        player.characterId,
      );
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(
          `  {MShadow steel pierces ${mob.shortDesc} for ${dmg} shadow damage!{x`,
        );
      }
    },
  },
  assassinate: {
    name: "assassinate",
    classes: ["ROGUE"],
    minLevel: 82,
    manaCost: 0,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    element: "SHADOW",
    description: "Strike from pure darkness for lethal shadow-piercing damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "dex", 3.6, 110, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{R*** ASSASSINATE! You drive your blade straight through ${mob.shortDesc}'s heart for ${dmg} damage! ***{x`,
      );
      room.broadcast(
        `${player.name} emerges behind ${mob.shortDesc} with a lethal strike!`,
        player.characterId,
      );
    },
  },
  "phantom dance": {
    name: "phantom dance",
    classes: ["ROGUE"],
    minLevel: 92,
    manaCost: 0,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description:
      "Summon shadowy decoys that grant Sanctuary, Haste, and +12 Hit/Dam.",
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: "SANCTUARY",
        label: "Phantom Decoys",
        isDebuff: false,
        durationSeconds: 180,
        hitrollMod: 12,
        damrollMod: 12,
      });
      player.session.sendLine(
        "{M*** PHANTOM DANCE! Shadowy mirror clones weave around you! ***{x",
      );
      room.broadcast(
        `Phantom shadow clones flicker around ${player.name}!`,
        player.characterId,
      );
    },
  },
  nightfall: {
    name: "nightfall",
    classes: ["ROGUE"],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 0,
    waitTicks: 7,
    targetType: "OFFENSIVE",
    element: "SHADOW",
    description:
      "Apex Rogue Technique: Engulf a target in absolute void darkness for catastrophic damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = calcScaledDamage(player, "dex", 4.6, 165, mob);
      mob.hp -= dmg;
      player.session.sendLine(
        `{M*** NIGHTFALL! Absolute void darkness consumes ${mob.shortDesc} for ${dmg} catastrophic damage! ***{x`,
      );
      room.broadcast(
        `${player.name} engulfs ${mob.shortDesc} in the lethal embrace of NIGHTFALL!`,
        player.characterId,
      );
    },
  },
};
export function registerHighTierAbilityCommands(
  registry: CommandRegistry,
  invokeAbility: (
    player: LivePlayer,
    rawArgs: string,
    world: import("../world/World.js").World,
  ) => void,
): void {
  for (const [key, def] of Object.entries(HIGH_TIER_ABILITIES)) {
    if (def.manaCost === 0 && !def.passive) {
      const compactAlias = key.includes(" ") ? [key.replace(/\s+/g, "")] : [];
      registry.register(
        key,
        (player, args, world) =>
          invokeAbility(player, args ? `${key} ${args}` : key, world),
        compactAlias,
        { category: "Combat" },
      );
    }
  }
}
