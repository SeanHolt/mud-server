import { BestiaryTracker } from "../commands/BestiaryCommands.js";
import { getPlayerPref } from "../commands/ConfigCommands.js";
import { QuestTracker } from "../commands/QuestCommands.js";
import { ScriptRunner } from "../engine/ScriptRunner.js";
import { LiveItem, LiveMob, LivePlayer } from "../world/Entities.js";
import { ItemStats } from "../world/ItemStats.js";
import { Room } from "../world/Room.js";
import { World } from "../world/World.js";

export const MAX_PLAYER_LEVEL = 50;

export class CombatManager {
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

  public static async processCombatRound(
    world: World,
    sendPrompt: (p: LivePlayer) => void,
  ): Promise<void> {
    const affectedPlayers = new Set<LivePlayer>();

    const startRoundOutput = (player: LivePlayer) => {
      if (!affectedPlayers.has(player)) {
        affectedPlayers.add(player);
        player.session.send("\r\n");
      }
    };

    // 1. Players attack their engaged mob targets
    for (const player of world.players.values()) {
      if (!player.targetId) continue;

      const room = world.rooms.get(player.roomId);
      const mob = room?.mobs.get(player.targetId);
      if (!room || !mob) {
        player.targetId = undefined;
        continue;
      }

      const bonuses = ItemStats.getBonuses(player);
      const weapon = player.equipment["WIELD"];
      const weaponDice = (weapon?.properties?.damageDice as string) ?? "1d4+0";
      const strBonus = Math.floor(
        (ItemStats.getEffectiveStat(player, "str") - 10) / 2,
      );
      const dexBonus = Math.floor(
        (ItemStats.getEffectiveStat(player, "dex") - 10) / 2,
      );

      if (!mob.targetId) mob.targetId = String(player.characterId);
      startRoundOutput(player);

      const hitRoll =
        Math.floor(Math.random() * 20) + 1 + bonuses.hitroll + dexBonus;
      if (hitRoll < 5) {
        player.session.sendLine(`You swing at ${mob.shortDesc} and miss!`);
      } else {
        const masteryMult = BestiaryTracker.getMasteryBonusMultiplier(player, mob.templateId);
        const physElemMult = mob.aiFlags.includes('WEAK_PHYSICAL') ? 1.35 : mob.aiFlags.includes('RES_PHYSICAL') ? 0.65 : 1.0;
        const baseDmg = this.rollDice(weaponDice) + strBonus + bonuses.damroll;
        const damage = Math.max(1, Math.floor(baseDmg * masteryMult * physElemMult));
        mob.hp -= damage;
        player.session.sendLine(
          `{GYou strike ${mob.shortDesc} for ${damage} damage!{x`,
        );
        for (const observer of room.players.values()) {
          if (observer.characterId !== player.characterId) {
            startRoundOutput(observer);
            observer.session.sendLine(
              `${player.name} strikes ${mob.shortDesc}!`,
            );
          }
        }
      }

      if (mob.hp > 0) {
        ItemStats.tryTriggerWeaponProc(player, weapon, mob, room);
      }

      // Haste extra attack check
      if (
        mob.hp > 0 &&
        ItemStats.hasAffect(player, "HASTE") &&
        Math.random() < 0.4
      ) {
        const extraDmg = Math.max(
          1,
          this.rollDice(weaponDice) + strBonus + bonuses.damroll,
        );
        mob.hp -= extraDmg;
        player.session.sendLine(
          `{C[Haste] You blur forward and strike ${mob.shortDesc} again for ${extraDmg} damage!{x`,
        );
      }

      if (mob.hp <= 0) {
        this.handleMobDeath(player, mob, room, world);
      }
    }

    // 2. Mobs retaliate against their engaged player targets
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
          delete targetPlayer.flags['position'];
        }
        const rawDamage = this.rollDice(mob.damageDice);
        const mitigation = Math.floor(
          this.getPlayerArmorClass(targetPlayer) / 3,
        );
        let damage = Math.max(1, rawDamage - mitigation);

        if (ItemStats.hasAffect(targetPlayer, "SANCTUARY")) {
          damage = Math.max(1, Math.floor(damage * 0.65));
        }

        targetPlayer.hp -= damage;
        startRoundOutput(targetPlayer);
        targetPlayer.session.sendLine(
          `{R${mob.shortDesc} hits you for ${damage} damage!{x`,
        );

        for (const observer of room.players.values()) {
          if (observer.characterId !== targetPlayer.characterId) {
            startRoundOutput(observer);
            observer.session.sendLine(
              `${mob.shortDesc} hits ${targetPlayer.name}!`,
            );
          }
        }
        void ScriptRunner.trigger('ON_FIGHT_TICK', 'MOB', mob.templateId, {
          world,
          room,
          player: targetPlayer,
          mob,
        });
        if (targetPlayer.hp <= 0) {
          this.handlePlayerDeath(targetPlayer, mob, room, world);
        }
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

    room.mobs.delete(mob.instanceId);
    killer.targetId = undefined;

    killer.session.sendLine(`{Y${mob.shortDesc} is DEAD! R.I.P.{x`);
    room.broadcast(`${mob.shortDesc} is DEAD! R.I.P.`, killer.characterId);

    killer.exp += mob.expReward;
    killer.session.sendLine(`{YYou gain ${mob.expReward} experience!{x`);
    BestiaryTracker.recordKill(killer, mob);

    const corpseContents: LiveItem[] = [];
    const zoneItems = Array.from(world.itemPrototypes.values());
    if (zoneItems.length > 0 && Math.random() < 0.35) {
      const proto = zoneItems[Math.floor(Math.random() * zoneItems.length)];
      corpseContents.push({
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        itemType: proto.itemType,
        wearSlot: proto.wearSlot,
        properties: { ...proto.properties },
      });
    }

    room.items.push({
      templateId: 0,
      keywords: `corpse ${mob.keywords}`,
      shortDesc: `the corpse of ${mob.shortDesc}`,
      longDesc: `The slain corpse of ${mob.shortDesc} lies here.`,
      itemType: "CONTAINER",
      wearSlot: null,
      properties: {},
      contents: corpseContents,
      gold: mob.goldReward,
      expiresAt: Date.now() + 3 * 60 * 1000,
    });
    const corpse = room.items[room.items.length - 1];

    if (getPlayerPref(killer, 'autogold') && (corpse.gold ?? 0) > 0) {
      const coins = corpse.gold!;
      killer.gold += coins;
      corpse.gold = 0;
      killer.session.sendLine(`{YYou loot ${coins} gold coins from ${corpse.shortDesc}.{x`);
    }

    if (getPlayerPref(killer, 'autoloot') && corpse.contents && corpse.contents.length > 0) {
      while (corpse.contents.length > 0) {
        const item = corpse.contents.shift()!;
        killer.inventory.push(item);
        killer.session.sendLine(`{GYou loot ${item.shortDesc} from ${corpse.shortDesc}.{x`);
      }
    }

    if (
      getPlayerPref(killer, 'autosac') &&
      (corpse.gold ?? 0) === 0 &&
      (!corpse.contents || corpse.contents.length === 0)
    ) {
      room.items = room.items.filter((i) => i !== corpse);
      killer.exp += 1;
      killer.session.sendLine(`{DYou sacrifice ${corpse.shortDesc} to the gods (+1 XP).{x`);
    }

    QuestTracker.onMobKilled(killer, mob.templateId, world);

    const nextLevelExp = killer.level * 100;
    if (killer.level < MAX_PLAYER_LEVEL && killer.exp >= nextLevelExp) {
      killer.level += 1;
      killer.maxHp += 15;
      killer.hp = killer.maxHp;
      killer.maxMana += 10;
      killer.mana = killer.maxMana;
      killer.session.sendLine(
        `{G*** YOU HAVE REACHED LEVEL ${killer.level}! ***{x`,
      );
    }
  }

  private static handlePlayerDeath(
    player: LivePlayer,
    killer: LiveMob,
    room: Room,
    world: World,
  ): void {
    killer.targetId = undefined;
    player.targetId = undefined;
    player.hp = Math.max(1, Math.floor(player.maxHp * 0.25));

    room.players.delete(player.characterId);
    room.broadcast(`{R${player.name} has been slain!{x`, player.characterId);

    const recallRoom = world.rooms.get(1) ?? room;
    player.roomId = recallRoom.id;
    recallRoom.players.set(player.characterId, player);
    player.session.sendLine(
      "{RYou have been defeated and awaken back at the Town Square!{x",
    );
  }
}
