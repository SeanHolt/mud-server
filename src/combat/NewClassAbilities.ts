import { AbilityDef } from './Skills.js';
import { CombatManager } from './CombatManager.js';
import { MAX_PLAYER_LEVEL } from '../world/Constants.js';
import { LiveMob, LivePlayer } from '../world/Entities.js';
import { Room } from '../world/Room.js';
import { ItemStats } from '../world/ItemStats.js';
import { AffectManager } from './Affects.js';
import { BoonManager } from '../world/BoonManager.js';
import { CommandRegistry } from '../commands/CommandRegistry.js';

function scaledClassDamage(
  player: LivePlayer,
  stat: 'str' | 'dex' | 'int' | 'wis',
  mult: number,
  flatBonus: number,
  mob?: LiveMob
): number {
  const statVal = ItemStats.getEffectiveStat(player, stat);
  const divineMult = BoonManager.hasBoon(player, 'DOUBLE_DAMAGE') ? 2 : 1;
  const raw = Math.floor((statVal * mult + player.level * 1.45 + flatBonus + CombatManager.rollDice('2d8')) * divineMult);
  if (!mob) return Math.max(1, raw);
  const weak = mob.aiFlags.some((f) => f.startsWith('WEAK_'));
  return Math.max(1, Math.floor(raw * (weak ? 1.15 : 1.0)));
}

export const NEW_CLASS_ABILITIES: Record<string, AbilityDef> = {
  // =========================================================================
  // PALADIN (Holy Crusader — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'crusader strike': {
    name: 'crusader strike',
    classes: ['PALADIN'],
    minLevel: 1,
    manaCost: 0,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'HOLY',
    description: 'Strike a foe with radiant steel, dealing holy-infused physical damage.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'str', 1.45, 8, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{YYour CRUSADER STRIKE smites ${mob.shortDesc} for ${dmg} radiant damage!{x`);
      room.broadcast(`${player.name} strikes ${mob.shortDesc} with radiant steel!`, player.characterId);
    },
  },
  'lay on hands': {
    name: 'lay on hands',
    classes: ['PALADIN'],
    minLevel: 12,
    manaCost: 25,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Channel sacred grace to rapidly restore a large burst of HP to yourself or an ally.',
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      const maxH = ItemStats.getEffectiveMaxHp(recipient);
      const heal = Math.floor(ItemStats.getEffectiveStat(player, 'wis') * 6 + player.level * 6 + 40);
      recipient.hp = Math.min(maxH, recipient.hp + heal);
      recipient.session.sendLine(`{YGolden light from LAY ON HANDS restores ${heal} HP! (${recipient.hp}/${maxH} HP){x`);
      if (recipient.characterId !== player.characterId) {
        player.session.sendLine(`{YYou lay sacred hands upon ${recipient.name}, restoring ${heal} HP!{x`);
      }
      room.broadcast(`Warm golden light envelops ${recipient.name}.`, recipient.characterId);
    },
  },
  'consecration': {
    name: 'consecration',
    classes: ['PALADIN'],
    minLevel: 28,
    manaCost: 35,
    waitTicks: 6,
    targetType: 'ROOM_AOE',
    element: 'HOLY',
    description: 'Sanctify the ground beneath your feet, searing all enemies in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'wis', 1.85, 28);
      player.session.sendLine('{YYou hallow the ground with CONSECRATION, searing all foes!{x');
      room.broadcast(`Sacred golden runes ignite across the floor beneath ${player.name}!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(`  {YSacred flames scorch ${mob.shortDesc} for ${dmg} holy damage!{x`);
      }
    },
  },
  'hammer of justice': {
    name: 'hammer of justice',
    classes: ['PALADIN'],
    minLevel: 48,
    manaCost: 40,
    waitTicks: 6,
    targetType: 'OFFENSIVE',
    element: 'HOLY',
    description: 'Hurl a blinding hammer of light that damages and stuns an enemy.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'str', 2.35, 50, mob);
      mob.hp -= dmg;
      AffectManager.applyToMob(mob, { type: 'STUN', label: 'Hammer of Justice', isDebuff: true, durationSeconds: 5 });
      player.session.sendLine(`{YYour HAMMER OF JUSTICE blasts ${mob.shortDesc} for ${dmg} damage and stuns them!{x`);
      room.broadcast(`${player.name} hurls a blazing hammer of light into ${mob.shortDesc}!`, player.characterId);
    },
  },
  'avenging wrath': {
    name: 'avenging wrath',
    classes: ['PALADIN'],
    minLevel: 72,
    manaCost: 65,
    waitTicks: 6,
    targetType: 'SELF_OR_ALLY',
    description: 'Ascend with wings of golden light (+12 Hit/Dam, +30 AC, Haste, Sanctuary).',
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: 'HASTE',
        label: 'Avenging Wrath',
        isDebuff: false,
        durationSeconds: 180,
        hitrollMod: 12,
        damrollMod: 12,
        acMod: 30,
      });
      AffectManager.applyToPlayer(player, {
        type: 'SANCTUARY',
        label: 'Avenging Aegis',
        isDebuff: false,
        durationSeconds: 180,
      });
      player.session.sendLine('{Y*** AVENGING WRATH! Radiant wings of light erupt from your shoulders! ***{x');
      room.broadcast(`Blinding golden wings unfurl behind ${player.name}!`, player.characterId);
    },
  },
  'judgement of dawn': {
    name: 'judgement of dawn',
    classes: ['PALADIN'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 90,
    waitTicks: 7,
    targetType: 'OFFENSIVE',
    element: 'HOLY',
    description: 'Apex Paladin Technique: Call down a solar verdict that obliterates an enemy and heals all allies.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'str', 4.3, 145, mob);
      mob.hp -= dmg;
      const partyHeal = Math.floor(dmg * 0.45);
      for (const ally of room.players.values()) {
        ally.hp = Math.min(ItemStats.getEffectiveMaxHp(ally), ally.hp + partyHeal);
      }
      player.session.sendLine(`{Y*** JUDGEMENT OF DAWN! Solar radiance smites ${mob.shortDesc} for ${dmg} damage and heals allies for ${partyHeal} HP! ***{x`);
      room.broadcast(`${player.name} calls down the JUDGEMENT OF DAWN upon ${mob.shortDesc}!`, player.characterId);
    },
  },
  // =========================================================================
  // NECROMANCER (Dark Siphoner — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'shadow bolt': {
    name: 'shadow bolt',
    classes: ['NECROMANCER'],
    minLevel: 1,
    manaCost: 10,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'SHADOW',
    description: 'Hurl a lance of necrotic shadow at an enemy.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'int', 1.5, 10, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{MYour SHADOW BOLT sears ${mob.shortDesc} for ${dmg} necrotic damage!{x`);
      room.broadcast(`${player.name} hurls a crackling bolt of shadow at ${mob.shortDesc}!`, player.characterId);
    },
  },
  'siphon life': {
    name: 'siphon life',
    classes: ['NECROMANCER'],
    minLevel: 14,
    manaCost: 26,
    waitTicks: 5,
    targetType: 'OFFENSIVE',
    element: 'SHADOW',
    description: 'Drain an enemy’s essence, dealing shadow damage and healing yourself for 65% of damage dealt.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'int', 1.85, 22, mob);
      mob.hp -= dmg;
      const heal = Math.max(1, Math.floor(dmg * 0.65));
      player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + heal);
      player.session.sendLine(`{MYou SIPHON LIFE from ${mob.shortDesc} for ${dmg} damage (+${heal} HP)!{x`);
      room.broadcast(`Crimson tendrils of life force stream from ${mob.shortDesc} into ${player.name}!`, player.characterId);
    },
  },
  'bone armor': {
    name: 'bone armor',
    classes: ['NECROMANCER'],
    minLevel: 26,
    manaCost: 35,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Surround yourself with orbiting spectral bones (+32 AC & Sanctuary).',
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: 'SANCTUARY',
        label: 'Spectral Bone Armor',
        isDebuff: false,
        durationSeconds: 240,
        acMod: 32,
      });
      player.session.sendLine('{WWhirling shields of BONE ARMOR orbit your body (+32 AC & Sanctuary)!{x');
      room.broadcast(`Orbiting shards of spectral bone surround ${player.name}.`, player.characterId);
    },
  },
  'necrotic plague': {
    name: 'necrotic plague',
    classes: ['NECROMANCER'],
    minLevel: 46,
    manaCost: 55,
    waitTicks: 6,
    targetType: 'ROOM_AOE',
    element: 'SHADOW',
    description: 'Unleash a virulent necrotic plague that ravages every enemy in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'int', 2.2, 48);
      player.session.sendLine('{MYou unleash a virulent NECROTIC PLAGUE across the room!{x');
      room.broadcast(`A choking cloud of necrotic miasma erupts from ${player.name}!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        AffectManager.applyToMob(mob, {
          type: 'POISON',
          label: 'Necrotic Rot',
          isDebuff: true,
          durationSeconds: 18,
          tickDamage: Math.max(15, Math.floor(player.level * 1.6)),
        });
        player.session.sendLine(`  {MNecrotic rot consumes ${mob.shortDesc} for ${dmg} shadow damage!{x`);
      }
    },
  },
  'lich form': {
    name: 'lich form',
    classes: ['NECROMANCER'],
    minLevel: 74,
    manaCost: 85,
    waitTicks: 6,
    targetType: 'SELF_OR_ALLY',
    description: 'Channel undead ascension, restoring 40% Mana and granting Haste and +12 Damroll.',
    execute(player, _target, room) {
      const maxM = ItemStats.getEffectiveMaxMana(player);
      const restore = Math.floor(maxM * 0.4);
      player.mana = Math.min(maxM, player.mana + restore);
      AffectManager.applyToPlayer(player, {
        type: 'HASTE',
        label: 'Phylactery Ascendance',
        isDebuff: false,
        durationSeconds: 180,
        damrollMod: 12,
        hitrollMod: 8,
      });
      player.session.sendLine(`{M*** LICH FORM! Dark phylactery power surges through you (+${restore} Mana, Haste, +12 Dam)! ***{x`);
      room.broadcast(`${player.name}'s eyes blaze with cold necromantic fire!`, player.characterId);
    },
  },
  'soul harvest': {
    name: 'soul harvest',
    classes: ['NECROMANCER'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 150,
    waitTicks: 8,
    targetType: 'OFFENSIVE',
    element: 'SHADOW',
    description: 'Apex Necromancer Spell: Rip the soul from an enemy for catastrophic damage, healing your HP & Mana.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'int', 4.6, 165, mob);
      mob.hp -= dmg;
      player.hp = Math.min(ItemStats.getEffectiveMaxHp(player), player.hp + Math.floor(dmg * 0.5));
      player.mana = Math.min(ItemStats.getEffectiveMaxMana(player), player.mana + 120);
      player.session.sendLine(`{M*** SOUL HARVEST! You tear ${mob.shortDesc}'s soul asunder for ${dmg} shadow damage! ***{x`);
      room.broadcast(`${player.name} rips a shrieking vortex of soul energy from ${mob.shortDesc}!`, player.characterId);
    },
  },
  // =========================================================================
  // RANGER (Wilderness Hunter — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'aimed shot': {
    name: 'aimed shot',
    classes: ['RANGER'],
    minLevel: 1,
    manaCost: 0,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'PHYSICAL',
    description: 'Line up a lethal precision strike against an enemy’s weak point.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'dex', 1.5, 9, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{GYour AIMED SHOT strikes ${mob.shortDesc}'s vital point for ${dmg} damage!{x`);
      room.broadcast(`${player.name} lands a pinpoint strike on ${mob.shortDesc}!`, player.characterId);
    },
  },
  'natures mend': {
    name: 'natures mend',
    classes: ['RANGER'],
    minLevel: 14,
    manaCost: 22,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Call upon wild herbs and forest spirits to heal yourself or an ally.',
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      const maxH = ItemStats.getEffectiveMaxHp(recipient);
      const heal = Math.floor(ItemStats.getEffectiveStat(player, 'wis') * 4.5 + player.level * 4 + 30);
      recipient.hp = Math.min(maxH, recipient.hp + heal);
      recipient.session.sendLine(`{GSoothing forest vitality from NATURE'S MEND restores ${heal} HP! (${recipient.hp}/${maxH} HP){x`);
      room.broadcast(`Emerald leaves swirl gently around ${recipient.name}.`, recipient.characterId);
    },
  },
  'volley': {
    name: 'volley',
    classes: ['RANGER'],
    minLevel: 30,
    manaCost: 0,
    waitTicks: 5,
    targetType: 'ROOM_AOE',
    element: 'PHYSICAL',
    description: 'Unleash a hail of razor-tipped projectiles across every enemy in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'dex', 1.85, 30);
      player.session.sendLine('{GYou unleash a blinding VOLLEY across every enemy in the room!{x');
      room.broadcast(`${player.name} rains a deadly volley of projectiles across the room!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(`  {GYour volley pierces ${mob.shortDesc} for ${dmg} damage!{x`);
      }
    },
  },
  'aspect of the hawk': {
    name: 'aspect of the hawk',
    classes: ['RANGER'],
    minLevel: 52,
    manaCost: 30,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Channel apex predator reflexes (+12 Hitroll, +8 Damroll, Haste).',
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: 'HASTE',
        label: 'Aspect of the Hawk',
        isDebuff: false,
        durationSeconds: 240,
        hitrollMod: 12,
        damrollMod: 8,
      });
      player.session.sendLine('{CYou awaken ASPECT OF THE HAWK (+12 Hit, +8 Dam, Haste)!{x');
      room.broadcast(`${player.name}'s eyes sharpen with predatory focus!`, player.characterId);
    },
  },
  'apex predator': {
    name: 'apex predator',
    classes: ['RANGER'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 0,
    waitTicks: 7,
    targetType: 'OFFENSIVE',
    element: 'PHYSICAL',
    description: 'Apex Ranger Technique: Unleash a blinding five-strike hunter’s barrage.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'dex', 4.45, 155, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{G*** APEX PREDATOR! Your lightning-fast barrage shreds ${mob.shortDesc} for ${dmg} damage! ***{x`);
      room.broadcast(`${player.name} unleashes a relentless APEX PREDATOR barrage upon ${mob.shortDesc}!`, player.characterId);
    },
  },

  // =========================================================================
  // MONK (Chi Martial Artist — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'palm strike': {
    name: 'palm strike',
    classes: ['MONK'],
    minLevel: 1,
    manaCost: 0,
    waitTicks: 3,
    targetType: 'OFFENSIVE',
    element: 'PHYSICAL',
    description: 'Deliver an explosive open-palm strike fueled by inner momentum.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'dex', 1.45, 9, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{CYour focused PALM STRIKE impacts ${mob.shortDesc} for ${dmg} damage!{x`);
      room.broadcast(`${player.name} strikes ${mob.shortDesc} with a thunderous open palm!`, player.characterId);
    },
  },
  'mend chi': {
    name: 'mend chi',
    classes: ['MONK'],
    minLevel: 12,
    manaCost: 20,
    waitTicks: 4,
    targetType: 'SELF_OR_ALLY',
    description: 'Align your meridians to restore HP and Stamina.',
    execute(player, _target, room) {
      const maxH = ItemStats.getEffectiveMaxHp(player);
      const heal = Math.floor(ItemStats.getEffectiveStat(player, 'wis') * 5 + player.level * 5 + 35);
      player.hp = Math.min(maxH, player.hp + heal);
      player.moves = Math.min(player.maxMoves, player.moves + 40);
      player.session.sendLine(`{CInner harmony from MEND CHI restores ${heal} HP and +40 Moves!{x`);
      room.broadcast(`Serene azure chi flows through ${player.name}.`, player.characterId);
    },
  },
  'spinning crane': {
    name: 'spinning crane',
    classes: ['MONK'],
    minLevel: 32,
    manaCost: 0,
    waitTicks: 5,
    targetType: 'ROOM_AOE',
    element: 'PHYSICAL',
    description: 'Whirl in an acrobatic kick that strikes every enemy in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'dex', 1.85, 32);
      player.session.sendLine('{CYou launch into a SPINNING CRANE KICK, striking all enemies!{x');
      room.broadcast(`${player.name} spins through the air in a whirlwind of kicks!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(`  {CYour crane kick slams ${mob.shortDesc} for ${dmg} damage!{x`);
      }
    },
  },
  'iron body': {
    name: 'iron body',
    classes: ['MONK'],
    minLevel: 54,
    manaCost: 25,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Harden your chi into diamond resilience (+35 AC, Sanctuary, Haste).',
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: 'SANCTUARY',
        label: 'Diamond Chi Body',
        isDebuff: false,
        durationSeconds: 180,
        acMod: 35,
      });
      AffectManager.applyToPlayer(player, {
        type: 'HASTE',
        label: 'Windwalker Flow',
        isDebuff: false,
        durationSeconds: 180,
      });
      player.session.sendLine('{WYour chi crystallizes into an impenetrable IRON BODY (+35 AC, Sanctuary, Haste)!{x');
      room.broadcast(`A crystalline aura of pure chi surrounds ${player.name}!`, player.characterId);
    },
  },
  'touch of death': {
    name: 'touch of death',
    classes: ['MONK'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 0,
    waitTicks: 7,
    targetType: 'OFFENSIVE',
    element: 'PHYSICAL',
    description: 'Apex Monk Technique: Strike an enemy’s vital meridian point for catastrophic chi rupture damage.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'dex', 4.55, 160, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{Y*** TOUCH OF DEATH! You shatter ${mob.shortDesc}'s vital meridian for ${dmg} catastrophic damage! ***{x`);
      room.broadcast(`${player.name} delivers the legendary TOUCH OF DEATH to ${mob.shortDesc}!`, player.characterId);
    },
  },

  // =========================================================================
  // WIZARD (Spellbook Arcanist — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'arcane bolt': {
    name: 'arcane bolt',
    classes: ['WIZARD'],
    minLevel: 1,
    manaCost: 10,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'LIGHTNING',
    description: 'Launch a focused bolt of pure arcane force scribed from your spellbook.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'int', 1.6, 12, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{CYour ARCANE BOLT blasts ${mob.shortDesc} for ${dmg} force damage!{x`);
      room.broadcast(`${player.name} fires a crackling arcane bolt at ${mob.shortDesc}!`, player.characterId);
    },
  },
  'prism spray': {
    name: 'prism spray',
    classes: ['WIZARD'],
    minLevel: 24,
    manaCost: 42,
    waitTicks: 6,
    targetType: 'ROOM_AOE',
    element: 'FIRE',
    description: 'Project a fan of seven-colored chromatic rays across every enemy in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'int', 2.05, 34);
      player.session.sendLine('{MYou unleash a blinding PRISM SPRAY of chromatic rays across the chamber!{x');
      room.broadcast(`Dazzling beams of multi-colored light erupt from ${player.name}'s hands!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(`  {CChromatic rays sear ${mob.shortDesc} for ${dmg} damage!{x`);
      }
    },
  },
  'time stop': {
    name: 'time stop',
    classes: ['WIZARD'],
    minLevel: 62,
    manaCost: 95,
    waitTicks: 7,
    targetType: 'ROOM_AOE',
    element: 'ICE',
    description: 'Freeze temporal flow for enemies in the room, stunning them and granting yourself Haste.',
    execute(player, _target, room) {
      AffectManager.applyToPlayer(player, {
        type: 'HASTE',
        label: 'Temporal Acceleration',
        isDebuff: false,
        durationSeconds: 180,
      });
      player.session.sendLine('{Y*** TIME STOP! Reality crystallizes around your enemies while you accelerate! ***{x');
      room.broadcast(`Time ripples violently around ${player.name}!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        AffectManager.applyToMob(mob, { type: 'STUN', label: 'Temporal Stasis', isDebuff: true, durationSeconds: 6 });
      }
    },
  },
  'wish of power': {
    name: 'wish of power',
    classes: ['WIZARD'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 190,
    waitTicks: 8,
    targetType: 'OFFENSIVE',
    element: 'LIGHTNING',
    description: 'Apex Wizard Spell: Bend reality itself to annihilate a foe and replenish half your Mana.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'int', 5.1, 195, mob);
      mob.hp -= dmg;
      const maxM = ItemStats.getEffectiveMaxMana(player);
      player.mana = Math.min(maxM, player.mana + Math.floor(maxM * 0.5));
      player.session.sendLine(`{M*** WISH OF POWER! Reality tears open, annihilating ${mob.shortDesc} for ${dmg} damage! ***{x`);
      room.broadcast(`${player.name} reshapes reality with a WISH OF POWER against ${mob.shortDesc}!`, player.characterId);
    },
  },

  // =========================================================================
  // SHAMAN (Totemic Spirit-Caller — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'earth shock': {
    name: 'earth shock',
    classes: ['SHAMAN'],
    minLevel: 1,
    manaCost: 12,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'LIGHTNING',
    description: 'Jolt an enemy with concussive earthen thunder.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'wis', 1.5, 10, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{YYour EARTH SHOCK jolts ${mob.shortDesc} for ${dmg} shock damage!{x`);
      room.broadcast(`${player.name} blasts ${mob.shortDesc} with a crack of earthen thunder!`, player.characterId);
    },
  },
  'healing rain': {
    name: 'healing rain',
    classes: ['SHAMAN'],
    minLevel: 22,
    manaCost: 45,
    waitTicks: 5,
    targetType: 'SELF_OR_ALLY',
    description: 'Summon warm ancestral rain that heals every ally in the room.',
    execute(player, _target, room) {
      const heal = Math.floor(ItemStats.getEffectiveStat(player, 'wis') * 4.8 + player.level * 4 + 45);
      player.session.sendLine('{CYou summon a soothing HEALING RAIN over all allies in the room!{x');
      room.broadcast(`Warm, glowing rain falls gently over everyone in the room.`, player.characterId);
      for (const ally of room.players.values()) {
        const maxH = ItemStats.getEffectiveMaxHp(ally);
        ally.hp = Math.min(maxH, ally.hp + heal);
        ally.session.sendLine(`  {G${player.name}'s Healing Rain restores ${heal} HP! (${ally.hp}/${maxH} HP){x`);
      }
    },
  },
  'bloodlust': {
    name: 'bloodlust',
    classes: ['SHAMAN'],
    minLevel: 50,
    manaCost: 65,
    waitTicks: 6,
    targetType: 'SELF_OR_ALLY',
    description: 'Unleash ancestral fury across all allies in the room (+10 Hit/Dam & Haste).',
    execute(player, _target, room) {
      player.session.sendLine('{R*** BLOODLUST! Ancestral war-drums echo, empowering your entire party! ***{x');
      room.broadcast(`${player.name} unleashes a primal roar of BLOODLUST!`, player.characterId);
      for (const ally of room.players.values()) {
        AffectManager.applyToPlayer(ally, {
          type: 'HASTE',
          label: 'Ancestral Bloodlust',
          isDebuff: false,
          durationSeconds: 180,
          hitrollMod: 10,
          damrollMod: 10,
        });
        ally.session.sendLine('  {RPrimal fury surges through your veins (+10 Hit, +10 Dam, Haste)!{x');
      }
    },
  },
  'stormstrike': {
    name: 'stormstrike',
    classes: ['SHAMAN'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 140,
    waitTicks: 7,
    targetType: 'OFFENSIVE',
    element: 'LIGHTNING',
    description: 'Apex Shaman Spell: Channel the fury of sky and earth to obliterate a foe.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'wis', 4.5, 160, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{C*** STORMSTRIKE! Twin bolts of sky-fire and thunder obliterate ${mob.shortDesc} for ${dmg} damage! ***{x`);
      room.broadcast(`${player.name} calls down a cataclysmic STORMSTRIKE upon ${mob.shortDesc}!`, player.characterId);
    },
  },

  // =========================================================================
  // DRUID (Arch-Keeper of Nature — Levels 1 -> MAX_PLAYER_LEVEL)
  // =========================================================================
  'wrath': {
    name: 'wrath',
    classes: ['DRUID'],
    minLevel: 1,
    manaCost: 11,
    waitTicks: 4,
    targetType: 'OFFENSIVE',
    element: 'HOLY',
    description: 'Hurl a lance of concentrated solar starlight at an enemy.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'wis', 1.5, 10, mob);
      mob.hp -= dmg;
      player.session.sendLine(`{YYour solar WRATH sears ${mob.shortDesc} for ${dmg} radiant damage!{x`);
      room.broadcast(`${player.name} hurls a blazing lance of starlight at ${mob.shortDesc}!`, player.characterId);
    },
  },
  'rejuvenation': {
    name: 'rejuvenation',
    classes: ['DRUID'],
    minLevel: 16,
    manaCost: 28,
    waitTicks: 4,
    targetType: 'SELF_OR_ALLY',
    description: 'Infuse an ally with living emerald sap, restoring HP and boosting AC.',
    execute(player, target, room) {
      const recipient = (target as LivePlayer) ?? player;
      const maxH = ItemStats.getEffectiveMaxHp(recipient);
      const heal = Math.floor(ItemStats.getEffectiveStat(player, 'wis') * 5 + player.level * 4 + 35);
      recipient.hp = Math.min(maxH, recipient.hp + heal);
      AffectManager.applyToPlayer(recipient, {
        type: 'BLESS',
        label: 'Barkskin Rejuvenation',
        isDebuff: false,
        durationSeconds: 180,
        acMod: 20,
      });
      recipient.session.sendLine(`{GVerdant REJUVENATION restores ${heal} HP and hardens your skin (+20 AC)!{x`);
      room.broadcast(`Swirling emerald blossoms restore ${recipient.name}.`, recipient.characterId);
    },
  },
  'starfall': {
    name: 'starfall',
    classes: ['DRUID'],
    minLevel: 50,
    manaCost: 72,
    waitTicks: 6,
    targetType: 'ROOM_AOE',
    element: 'HOLY',
    description: 'Call down a celestial shower of falling stars across every enemy in the room.',
    execute(player, _target, room) {
      const dmg = scaledClassDamage(player, 'wis', 2.4, 55);
      player.session.sendLine('{C*** STARFALL! Silver meteors rain from the heavens upon every enemy! ***{x');
      room.broadcast(`${player.name} calls down a dazzling shower of falling stars!`, player.characterId);
      for (const mob of Array.from(room.mobs.values())) {
        if (mob.hp <= 0) continue;
        mob.hp -= dmg;
        player.session.sendLine(`  {CA falling star blasts ${mob.shortDesc} for ${dmg} astral damage!{x`);
      }
    },
  },
  'celestial alignment': {
    name: 'celestial alignment',
    classes: ['DRUID'],
    minLevel: MAX_PLAYER_LEVEL,
    manaCost: 155,
    waitTicks: 8,
    targetType: 'OFFENSIVE',
    element: 'HOLY',
    description: 'Apex Druid Spell: Align sun and moon to scorch a foe and fully restore your HP & Mana.',
    execute(player, target, room) {
      const mob = target as LiveMob;
      const dmg = scaledClassDamage(player, 'wis', 4.45, 155, mob);
      mob.hp -= dmg;
      player.hp = ItemStats.getEffectiveMaxHp(player);
      player.mana = ItemStats.getEffectiveMaxMana(player);
      player.session.sendLine(`{Y*** CELESTIAL ALIGNMENT! Astral fire obliterates ${mob.shortDesc} for ${dmg} damage and restores 100% HP/Mana! ***{x`);
      room.broadcast(`${player.name} channels CELESTIAL ALIGNMENT upon ${mob.shortDesc}!`, player.characterId);
    },
  },
};

export function registerNewClassAbilityCommands(
  registry: CommandRegistry,
  invokeAbility: (player: LivePlayer, rawArgs: string, world: import('../world/World.js').World) => void
): void {
  for (const [key, def] of Object.entries(NEW_CLASS_ABILITIES)) {
    if (def.manaCost === 0 && !def.passive) {
      const compactAlias = key.includes(' ') ? [key.replace(/\s+/g, '')] : [];
      registry.register(
        key,
        (player, args, world) => invokeAbility(player, args ? `${key} ${args}` : key, world),
        compactAlias,
        { category: 'Combat' }
      );
    }
  }
}
