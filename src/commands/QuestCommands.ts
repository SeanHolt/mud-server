import { CommandRegistry } from "./CommandRegistry.js";
import { LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { BoonManager } from "../world/BoonManager.js";
import { MAX_PLAYER_LEVEL } from "../world/Constants.js";
import { TalentManager } from "../combat/Talents.js";

export class QuestTracker {
  public static onMobKilled(
    player: LivePlayer,
    mobTemplateId: number,
    world: World,
  ): void {
    for (const q of world.quests.values()) {
      if (q.questType !== "KILL_MOB" || q.targetId !== mobTemplateId) continue;
      if (player.flags[`quest_${q.id}`] !== "ACTIVE") continue;

      const current = Number(player.flags[`quest_${q.id}_count`] ?? 0) + 1;
      player.flags[`quest_${q.id}_count`] = current;

      if (current <= q.targetCount) {
        player.session.sendLine(
          `{Y[Quest: ${q.name}] Progress: ${current}/${q.targetCount}{x`,
        );
      }
      if (current === q.targetCount) {
        player.session.sendLine(
          `{G[Quest: ${q.name}] Objective complete! Return to the quest giver.{x`,
        );
      }
    }
  }

  public static onRoomEntered(
    player: LivePlayer,
    roomId: number,
    world: World,
  ): void {
    for (const q of world.quests.values()) {
      if (q.questType !== "VISIT_ROOM" || q.targetId !== roomId) continue;
      if (player.flags[`quest_${q.id}`] !== "ACTIVE") continue;

      if (!player.flags[`quest_${q.id}_count`]) {
        player.flags[`quest_${q.id}_count`] = 1;
        player.session.sendLine(
          `{G[Quest: ${q.name}] Location discovered! Return to the quest giver.{x`,
        );
      }
    }
  }
}

export function registerQuestCommands(registry: CommandRegistry): void {
  registry.register(
    "quests",
    (player, _args, world) => {
      player.session.sendLine("\r\n{Y=== Quest Journal ==={x");
      let count = 0;

      for (const q of world.quests.values()) {
        const status = player.flags[`quest_${q.id}`];
        if (!status) continue;
        count++;

        if (status === "COMPLETED") {
          player.session.sendLine(`  [{GDone{x]  ${q.name}`);
        } else {
          const progress =
            q.questType === "COLLECT_ITEM"
              ? player.inventory.filter((i) => i.templateId === q.targetId)
                  .length
              : Number(player.flags[`quest_${q.id}_count`] ?? 0);
          player.session.sendLine(
            `  [{YActive{x] ${q.name} (${Math.min(progress, q.targetCount)}/${q.targetCount})`,
          );
        }
      }

      if (count === 0) {
        player.session.sendLine(
          "  You have no active or completed quests. Try talking to NPCs!",
        );
      }
    },
    ["journal", "qlog"],
  );

  registry.register(
    "talk",
    (player, args, world) => {
      if (!args) {
        player.session.sendLine("Talk to whom? (Usage: talk <npc> [accept])");
        return;
      }

      const [npcKw, subCmd] = args.trim().split(/\s+/);
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const mob = Array.from(room.mobs.values()).find((m) =>
        m.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(npcKw.toLowerCase())),
      );
      if (!mob) {
        player.session.sendLine("They aren't here.");
        return;
      }

      const mobQuests = Array.from(world.quests.values()).filter(
        (q) => q.giverMobId === mob.templateId,
      );
      if (mobQuests.length === 0) {
        if (mob.aiFlags.includes("SHOPKEEPER")) {
          player.session.sendLine(
            `{C${mob.shortDesc} says, 'Welcome, ${player.name}! Type "list" to see my wares, or "sell <item>" if you have goods to trade.'{x`,
          );
        } else if (mob.aiFlags.includes("AGGRESSIVE")) {
          player.session.sendLine(
            `{R${mob.shortDesc} snarls menacingly and refuses to parley!{x`,
          );
        } else if (mob.aiFlags.includes("ASSIST")) {
          player.session.sendLine(
            `{C${mob.shortDesc} nods firmly. 'Stay safe out there, ${player.name}. Keep your blade sharp.'{x`,
          );
        } else {
          player.session.sendLine(
            `{C${mob.shortDesc} glances at you and offers a polite nod.{x`,
          );
        }
        return;
      }

      // Find first non-completed quest for this NPC
      const quest = mobQuests.find(
        (q) => player.flags[`quest_${q.id}`] !== "COMPLETED",
      );
      if (!quest) {
        player.session.sendLine(
          `{C${mob.shortDesc} says, 'Thank you again for all your help, ${player.name}!'{x`,
        );
        return;
      }

      const state = player.flags[`quest_${quest.id}`];

      // 1. Not yet accepted
      if (!state) {
        if (player.level < quest.minLevel) {
          player.session.sendLine(
            `{C${mob.shortDesc} says, 'Come back when you reach level ${quest.minLevel}.'{x`,
          );
          return;
        }
        if (subCmd?.toLowerCase() === "accept") {
          player.flags[`quest_${quest.id}`] = "ACTIVE";
          player.flags[`quest_${quest.id}_count`] = 0;
          player.session.sendLine(`{G[Quest Accepted: ${quest.name}]{x`);
          player.session.sendLine(
            `{C${mob.shortDesc} says, '${quest.progressText}'{x`,
          );
          return;
        }
        player.session.sendLine(`\r\n{Y[Quest Available: ${quest.name}]{x`);
        player.session.sendLine(
          `{C${mob.shortDesc} says, '${quest.introText}'{x`,
        );
        player.session.sendLine(
          `Type {Gtalk ${npcKw} accept{x to accept this quest.`,
        );
        return;
      }

      // 2. Active quest — check completion
      const currentProgress =
        quest.questType === "COLLECT_ITEM"
          ? player.inventory.filter((i) => i.templateId === quest.targetId)
              .length
          : Number(player.flags[`quest_${quest.id}_count`] ?? 0);

      if (currentProgress < quest.targetCount) {
        player.session.sendLine(
          `{C${mob.shortDesc} says, '${quest.progressText}' (${currentProgress}/${quest.targetCount}){x`,
        );
        return;
      }

      // Consume collected quest items on turn-in
      if (quest.questType === "COLLECT_ITEM") {
        let removed = 0;
        player.inventory = player.inventory.filter((item) => {
          if (
            item.templateId === quest.targetId &&
            removed < quest.targetCount
          ) {
            removed++;
            return false;
          }
          return true;
        });
      }

      player.flags[`quest_${quest.id}`] = "COMPLETED";
      delete player.flags[`quest_${quest.id}_count`];

      const questMult = BoonManager.hasBoon(player, "DOUBLE_QUEST") ? 2 : 1;
      const expMult = BoonManager.hasBoon(player, "DOUBLE_EXP") ? 2 : 1;
      const goldMult = BoonManager.hasBoon(player, "DOUBLE_GOLD") ? 2 : 1;

      const finalQuestExp = quest.expReward * questMult * expMult;
      const finalQuestGold = quest.goldReward * questMult * goldMult;

      if (player.level >= MAX_PLAYER_LEVEL) {
        TalentManager.awardMaxLevelExp(player, finalQuestExp);
      } else {
        player.exp += finalQuestExp;
      }
      player.gold += finalQuestGold;

      player.session.sendLine(
        `\r\n{C${mob.shortDesc} says, '${quest.completeText}'{x`,
      );
      player.session.sendLine(`{G[Quest Completed: ${quest.name}]{x`);
      player.session.sendLine(
        `{YYou receive ${finalQuestExp} XP and ${finalQuestGold} gold!{x`,
      );

      if (quest.itemRewardId) {
        const rewardProto = world.itemPrototypes.get(quest.itemRewardId);
        if (rewardProto) {
          player.inventory.push({
            templateId: rewardProto.id,
            keywords: rewardProto.keywords,
            shortDesc: rewardProto.shortDesc,
            longDesc: rewardProto.longDesc,
            itemType: rewardProto.itemType,
            wearSlot: rewardProto.wearSlot,
            properties: { ...rewardProto.properties },
          });
          player.session.sendLine(
            `{G${mob.shortDesc} gives you ${rewardProto.shortDesc}!{x`,
          );
        }
      }
    },
    ["speak"],
  );
}
