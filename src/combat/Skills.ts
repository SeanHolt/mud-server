import { CombatManager } from "./CombatManager.js";
import { LiveMob, LivePlayer } from "../world/Entities.js";
import { Room } from "../world/Room.js";
import { World } from "../world/World.js";
import { ItemStats } from "../world/ItemStats.js";
import { ElementType } from "../commands/BestiaryCommands.js";
import { AffectManager } from './Affects.js';

export type CharacterClass = "WARRIOR" | "MAGE" | "CLERIC" | "ROGUE";

export const CLASS_CONFIG: Record<
  CharacterClass,
  {
    label: string;
    stats: { str: number; dex: number; con: number; int: number; wis: number };
    baseHp: number;
    baseMana: number;
  }
> = {
  WARRIOR: {
    label: "Warrior",
    stats: { str: 16, dex: 13, con: 15, int: 9, wis: 10 },
    baseHp: 120,
    baseMana: 30,
  },
  MAGE: {
    label: "Mage",
    stats: { str: 9, dex: 13, con: 11, int: 17, wis: 14 },
    baseHp: 85,
    baseMana: 100,
  },
  CLERIC: {
    label: "Cleric",
    stats: { str: 12, dex: 11, con: 14, int: 12, wis: 16 },
    baseHp: 105,
    baseMana: 85,
  },
  ROGUE: {
    label: "Rogue",
    stats: { str: 13, dex: 17, con: 12, int: 12, wis: 10 },
    baseHp: 95,
    baseMana: 50,
  },
};

export interface AbilityDef {
  name: string;
  classes: CharacterClass[];
  minLevel: number;
  manaCost: number;
  waitTicks: number;
  targetType: "OFFENSIVE" | "SELF_OR_ALLY" | "ROOM_AOE";
  description: string;
  element?: ElementType;
  passive?: boolean;
  execute(player: LivePlayer, target: LiveMob | LivePlayer, room: Room): void;
}

export const ABILITIES: Record<string, AbilityDef> = {
  bless: {
    name: 'bless',
    classes: ['CLERIC'],
    minLevel: 2,
    manaCost: 18,
    waitTicks: 4,
    targetType: 'SELF_OR_ALLY',
    description: 'Bestow divine favor (+2 Hitroll, +2 AC) for 3 minutes.',
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      AffectManager.applyToPlayer(recipient, {
        type: 'BLESS',
        label: 'Divine Blessing',
        isDebuff: false,
        durationSeconds: 180,
        hitrollMod: 2,
        acMod: 2,
      });
      recipient.session.sendLine('{WYou feel righteous divine favor fill your soul!{x');
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(`{WYou invoke a divine blessing upon ${recipient.name}.{x`);
      }
      room.broadcast(`${recipient.name} glows with a soft golden aura.`, recipient.characterId);
    },
  },
  armor: {
    name: 'armor',
    classes: ['CLERIC', 'MAGE'],
    minLevel: 3,
    manaCost: 20,
    waitTicks: 4,
    targetType: 'SELF_OR_ALLY',
    description: 'Surround an ally with a shimmering ward (+5 AC) for 4 minutes.',
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      AffectManager.applyToPlayer(recipient, {
        type: 'ARMOR',
        label: 'Mystic Armor',
        isDebuff: false,
        durationSeconds: 240,
        acMod: 5,
      });
      recipient.session.sendLine('{CYou feel surrounded by a shimmering ward of protection!{x');
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(`{CYou conjure a shimmering ward around ${recipient.name}.{x`);
      }
    },
  },

  bash: {
    name: "bash",
    classes: ["WARRIOR"],
    minLevel: 1,
    manaCost: 5,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description: "Slam into an enemy for heavy physical damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = Math.max(
        3,
        Math.floor(player.stats.str * 0.85) + CombatManager.rollDice("1d4"),
      );
      mob.hp -= dmg;
      player.session.sendLine(
        `{YYou slam into ${mob.shortDesc} with a heavy bash for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} slams into ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  cleave: {
    name: "cleave",
    classes: ["WARRIOR"],
    minLevel: 3,
    manaCost: 12,
    waitTicks: 10,
    targetType: "OFFENSIVE",
    description: "Strike all hostile mobs in the room.",
    execute(player, _target, room) {
      const dmg = Math.max(4, Math.floor(player.stats.str * 0.75));
      player.session.sendLine(
        `{RYou swing your weapon in a wide, devastating arc!{x`,
      );
      room.broadcast(
        `${player.name} cleaves wildly across the room!`,
        player.characterId,
      );
      for (const mob of room.mobs.values()) {
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `{YYour cleave hits ${mob.shortDesc} for ${dmg} damage!{x`,
        );
      }
    },
  },
  "magic missile": {
    name: "magic missile",
    classes: ["MAGE"],
    minLevel: 1,
    manaCost: 12,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    description: "Launch bolts of arcane force at a target.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg =
        CombatManager.rollDice("2d6") + Math.floor(player.stats.int / 2);
      mob.hp -= dmg;
      player.session.sendLine(
        `{CYour bolts of arcane force blast ${mob.shortDesc} for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} blasts ${mob.shortDesc} with glowing arcane missiles!`,
        player.characterId,
      );
    },
  },
  fireball: {
    name: "fireball",
    classes: ["MAGE"],
    minLevel: 3,
    manaCost: 25,
    waitTicks: 10,
    targetType: "OFFENSIVE",
    description: "Hurl a roaring sphere of flame at a foe.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = CombatManager.rollDice("4d6") + player.stats.int;
      mob.hp -= dmg;
      player.session.sendLine(
        `{RYour roaring fireball engulfs ${mob.shortDesc} for ${dmg} fire damage!{x`,
      );
      room.broadcast(
        `${player.name} hurls a blazing fireball at ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  heal: {
    name: "heal",
    classes: ["CLERIC"],
    minLevel: 1,
    manaCost: 15,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description: "Channel divine light to restore HP.",
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      const effWis = ItemStats.getEffectiveStat(player, "wis");
      const amount = CombatManager.rollDice("2d8") + effWis;
      recipient.hp = Math.min(
        ItemStats.getEffectiveMaxHp(recipient),
        recipient.hp + amount,
      );
      recipient.session.sendLine(
        `{GWarm divine light restores ${amount} HP!{x`,
      );
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(
          `{GYou channel divine healing into ${recipient.name} for ${amount} HP.{x`,
        );
      }
      room.broadcast(
        `${player.name} calls down a soft golden glow upon ${recipient.name}.`,
        player.characterId,
      );
    },
  },
  smite: {
    name: "smite",
    classes: ["CLERIC"],
    minLevel: 2,
    manaCost: 14,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description: "Strike an enemy with radiant wrath.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg =
        CombatManager.rollDice("2d6") + Math.floor(player.stats.wis * 0.75);
      mob.hp -= dmg;
      player.session.sendLine(
        `{YRadiant wrath sears ${mob.shortDesc} for ${dmg} holy damage!{x`,
      );
      room.broadcast(
        `${player.name} smites ${mob.shortDesc} with radiant light!`,
        player.characterId,
      );
    },
  },
  backstab: {
    name: "backstab",
    classes: ["ROGUE"],
    minLevel: 1,
    manaCost: 10,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description:
      "Strike from the shadows for massive opening damage (requires not currently fighting).",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const multiplier = player.targetId ? 1.2 : 2.5;
      const base =
        CombatManager.rollDice("2d6") + Math.floor(player.stats.dex * 0.8);
      const dmg = Math.floor(base * multiplier);
      mob.hp -= dmg;
      player.session.sendLine(
        `{MYou slip behind ${mob.shortDesc} and drive your blade deep for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} strikes ${mob.shortDesc} viciously from behind!`,
        player.characterId,
      );
    },
  },
  // --- ADDITIONAL WARRIOR SKILLS ---
  shieldslam: {
    name: "shieldslam",
    classes: ["WARRIOR"],
    minLevel: 6,
    manaCost: 10,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description:
      "Smash your foe with your shield, dealing damage and delaying their next swing.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      AffectManager.applyToMob(mob, {
        type: 'STUN',
        label: 'Concussive Stun',
        isDebuff: true,
        durationSeconds: 4,
      });
      const effStr = ItemStats.getEffectiveStat(player, "str");
      const dmg = CombatManager.rollDice("2d6") + Math.floor(effStr * 0.7);
      mob.hp -= dmg;
      player.session.sendLine(
        `{YYou crash into ${mob.shortDesc} with a bone-rattling shield slam for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} slams ${mob.shortDesc} forcefully!`,
        player.characterId,
      );
    },
  },
  whirlwind: {
    name: "whirlwind",
    classes: ["WARRIOR"],
    minLevel: 14,
    manaCost: 22,
    waitTicks: 10,
    targetType: "OFFENSIVE",
    description:
      "Unleash a spinning vortex of steel that strikes every enemy in the room twice.",
    execute(player, _target, room) {
      const effStr = ItemStats.getEffectiveStat(player, "str");
      const dmg = Math.max(
        6,
        Math.floor(effStr * 0.9) + CombatManager.rollDice("2d6"),
      );
      player.session.sendLine(`{RYou become a blur of whirling steel!{x`);
      room.broadcast(
        `${player.name} spins into a deadly whirlwind of steel!`,
        player.characterId,
      );
      for (const mob of room.mobs.values()) {
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `{YYour whirlwind slices ${mob.shortDesc} for ${dmg} damage!{x`,
        );
      }
    },
  },
  execute: {
    name: "execute",
    classes: ["WARRIOR"],
    minLevel: 25,
    manaCost: 28,
    waitTicks: 12,
    targetType: "OFFENSIVE",
    description:
      "Deliver a massive finishing blow (deals double damage if target is below 30% HP).",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const effStr = ItemStats.getEffectiveStat(player, "str");
      const isLowHp = mob.hp <= mob.maxHp * 0.3;
      const base = CombatManager.rollDice("3d8") + effStr;
      const dmg = isLowHp ? base * 2 : base;
      mob.hp -= dmg;
      player.session.sendLine(
        `{RYou bring your weapon down in a brutal execution strike for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} delivers a devastating execution blow to ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },

  // --- ADDITIONAL MAGE SPELLS ---
  "frost nova": {
    name: "frost nova",
    classes: ["MAGE"],
    minLevel: 6,
    manaCost: 22,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description: "Blast all enemies in the room with shards of freezing ice.",
    execute(player, _target, room) {
      const effInt = ItemStats.getEffectiveStat(player, "int");
      const dmg = CombatManager.rollDice("2d6") + Math.floor(effInt * 0.7);
      player.session.sendLine(
        `{CAn explosion of razor-sharp frost radiates outward from you!{x`,
      );
      room.broadcast(
        `${player.name} unleashes a freezing nova of ice!`,
        player.characterId,
      );
      for (const mob of room.mobs.values()) {
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `{CYour frost nova chills ${mob.shortDesc} for ${dmg} cold damage!{x`,
        );
      }
    },
  },
  "lightning bolt": {
    name: "lightning bolt",
    classes: ["MAGE"],
    minLevel: 12,
    manaCost: 30,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description:
      "Call down a jagged bolt of high-voltage lightning onto a single target.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const effInt = ItemStats.getEffectiveStat(player, "int");
      const dmg = CombatManager.rollDice("5d6") + effInt;
      mob.hp -= dmg;
      player.session.sendLine(
        `{YA blinding bolt of lightning strikes ${mob.shortDesc} for ${dmg} shock damage!{x`,
      );
      room.broadcast(
        `A thunderous bolt of lightning from ${player.name} blasts ${mob.shortDesc}!`,
        player.characterId,
      );
    },
  },
  meteor: {
    name: "meteor",
    classes: ["MAGE"],
    minLevel: 25,
    manaCost: 55,
    waitTicks: 12,
    targetType: "OFFENSIVE",
    description:
      "Call down a cataclysmic meteor strike that obliterates all foes in the room.",
    execute(player, _target, room) {
      const effInt = ItemStats.getEffectiveStat(player, "int");
      const dmg = CombatManager.rollDice("6d8") + effInt * 2;
      player.session.sendLine(
        `{RThe sky tears open as a flaming meteor crashes into the area!{x`,
      );
      room.broadcast(
        `{RA blazing meteor summoned by ${player.name} slams into the ground!{x`,
        player.characterId,
      );
      for (const mob of room.mobs.values()) {
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `{RYour meteor scorches ${mob.shortDesc} for ${dmg} catastrophic damage!{x`,
        );
      }
    },
  },

  // --- ADDITIONAL CLERIC SPELLS ---
  "cure serious": {
    name: "cure serious",
    classes: ["CLERIC"],
    minLevel: 7,
    manaCost: 26,
    waitTicks: 6,
    targetType: "SELF_OR_ALLY",
    description: "Pour potent restorative grace into yourself or an ally.",
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      const effWis = ItemStats.getEffectiveStat(player, "wis");
      const amount = CombatManager.rollDice("4d8") + effWis * 2;
      recipient.hp = Math.min(
        ItemStats.getEffectiveMaxHp(recipient),
        recipient.hp + amount,
      );
      recipient.session.sendLine(
        `{GRadiant healing surges through you, restoring ${amount} HP!{x`,
      );
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(
          `{GYou restore ${amount} HP to ${recipient.name}.{x`,
        );
      }
      room.broadcast(
        `${player.name} bathes ${recipient.name} in brilliant healing light.`,
        player.characterId,
      );
    },
  },
  "holy word": {
    name: "holy word",
    classes: ["CLERIC"],
    minLevel: 15,
    manaCost: 35,
    waitTicks: 10,
    targetType: "OFFENSIVE",
    description:
      "Speak a sacred word of power that sears all enemies in the room.",
    execute(player, _target, room) {
      const effWis = ItemStats.getEffectiveStat(player, "wis");
      const dmg = CombatManager.rollDice("3d8") + effWis;
      player.session.sendLine(
        `{YYou speak a booming word of divine judgment!{x`,
      );
      room.broadcast(
        `${player.name} utters a deafening Holy Word!`,
        player.characterId,
      );
      for (const mob of room.mobs.values()) {
        mob.hp -= dmg;
        if (!mob.targetId) mob.targetId = String(player.characterId);
        player.session.sendLine(
          `{YDivine judgment burns ${mob.shortDesc} for ${dmg} holy damage!{x`,
        );
      }
    },
  },
  "divine restoration": {
    name: "divine restoration",
    classes: ["CLERIC"],
    minLevel: 26,
    manaCost: 50,
    waitTicks: 10,
    targetType: "SELF_OR_ALLY",
    description:
      "Fully restore an ally’s HP and replenish their movement points.",
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      recipient.hp = ItemStats.getEffectiveMaxHp(recipient);
      recipient.moves = recipient.maxMoves;
      recipient.session.sendLine(
        `{WHeavenly light washes over you, completely restoring your health and vigor!{x`,
      );
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(
          `{WYou call down a miracle, fully restoring ${recipient.name}!{x`,
        );
      }
      room.broadcast(
        `{WA pillar of heavenly light fully restores ${recipient.name}!{x`,
        player.characterId,
      );
    },
  },

  // --- ADDITIONAL ROGUE SKILLS ---
  gouge: {
    name: "gouge",
    classes: ["ROGUE"],
    minLevel: 5,
    manaCost: 12,
    waitTicks: 8,
    targetType: "OFFENSIVE",
    description: "Strike at a foe’s eyes for quick DEX-scaled damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      AffectManager.applyToMob(mob, {
        type: 'BLINDNESS',
        label: 'Blinded',
        isDebuff: true,
        durationSeconds: 10,
        hitrollMod: -5,
      });
      const effDex = ItemStats.getEffectiveStat(player, "dex");
      const dmg = CombatManager.rollDice("2d6") + Math.floor(effDex * 0.85);
      mob.hp -= dmg;
      player.session.sendLine(
        `{MYou rake your blade across ${mob.shortDesc}'s face for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} gouges ${mob.shortDesc} viciously!`,
        player.characterId,
      );
    },
  },
  envenom: {
    name: "envenom",
    classes: ["ROGUE"],
    minLevel: 11,
    manaCost: 18,
    waitTicks: 6,
    targetType: "OFFENSIVE",
    description: "Slash with a venom-coated blade for immediate toxic damage.",
    execute(player, target, room) {
      const mob = target as LiveMob;
      AffectManager.applyToMob(mob, {
        type: 'POISON',
        label: 'Deadly Venom',
        isDebuff: true,
        durationSeconds: 16,
        tickDamage: 6 + Math.floor(player.level * 1.5),
      });
      const effDex = ItemStats.getEffectiveStat(player, "dex");
      const dmg = CombatManager.rollDice("4d6") + effDex;
      mob.hp -= dmg;
      player.session.sendLine(
        `{GYour poisoned blade sinks into ${mob.shortDesc} for ${dmg} toxic damage!{x`,
      );
      room.broadcast(
        `${player.name} strikes ${mob.shortDesc} with a dripping poisoned blade!`,
        player.characterId,
      );
    },
  },
  assassinate: {
    name: "assassinate",
    classes: ["ROGUE"],
    minLevel: 24,
    manaCost: 30,
    waitTicks: 10,
    targetType: "OFFENSIVE",
    description:
      "Attempt a lethal strike from the shadows (massive damage out of combat).",
    execute(player, target, room) {
      const mob = target as LiveMob;
      const effDex = ItemStats.getEffectiveStat(player, "dex");
      const mult = player.targetId ? 1.5 : 3.5;
      const dmg = Math.floor((CombatManager.rollDice("3d8") + effDex) * mult);
      mob.hp -= dmg;
      player.session.sendLine(
        `{RYou emerge from the shadows and plunge your weapon into ${mob.shortDesc}'s vitals for ${dmg} damage!{x`,
      );
      room.broadcast(
        `{R${player.name} strikes ${mob.shortDesc} with lethal precision!{x`,
        player.characterId,
      );
    },
  },
  // --- PASSIVE COMBAT DEFENSES ---
  dodge: {
    name: 'dodge',
    classes: ['WARRIOR', 'ROGUE', 'CLERIC', 'MAGE'],
    minLevel: 2,
    manaCost: 0,
    waitTicks: 0,
    targetType: 'SELF_OR_ALLY',
    passive: true,
    description: 'Passive: Sidestep incoming attacks based on DEX and level.',
    execute() { },
  },
  parry: {
    name: 'parry',
    classes: ['WARRIOR', 'ROGUE', 'CLERIC'],
    minLevel: 4,
    manaCost: 0,
    waitTicks: 0,
    targetType: 'SELF_OR_ALLY',
    passive: true,
    description: 'Passive: Deflect incoming blows with an equipped weapon based on STR/DEX.',
    execute() { },
  },

  // --- CASTABLE HASTE SPELL (Boosts attacks up to 5 based on INT/WIS/DEX) ---
  haste: {
    name: 'haste',
    classes: ['MAGE', 'CLERIC'],
    minLevel: 8,
    manaCost: 28,
    waitTicks: 6,
    targetType: 'SELF_OR_ALLY',
    description: 'Accelerate an ally for 3 minutes, granting bonus attacks up to 5 per round.',
    execute(player, target, room) {
      const recipient = target as LivePlayer;
      AffectManager.applyToPlayer(recipient, {
        type: 'HASTE',
        label: 'Arcane Haste',
        isDebuff: false,
        durationSeconds: 180,
      });
      recipient.session.sendLine('{CYour muscles surge with blinding arcane speed!{x');
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(`{CYou weave a spell of haste around ${recipient.name}!{x`);
      }
      room.broadcast(`${recipient.name} begins moving with blinding speed!`, recipient.characterId);
    },
  },
};
