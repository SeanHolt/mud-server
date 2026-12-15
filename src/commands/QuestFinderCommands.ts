import { CommandRegistry } from "./CommandRegistry.js";
import { sprintf } from "../utils/sprintf.js";

export function registerQuestFinderCommands(registry: CommandRegistry): void {
  registry.register(
    "questfinder",
    (player, args, world) => {
      const filter = args.trim().toLowerCase();
      const showAll = filter === "all";
      const keywordFilter = showAll ? "" : filter;

      // Map each mobTemplateId to its first active room & mob name in the live world
      const giverLocations = new Map<
        number,
        { mobName: string; roomTitle: string; zoneName: string }
      >();
      for (const room of world.rooms.values()) {
        if (room.id <= 0) continue;
        const zoneName =
          world.zones.get(room.zoneId)?.name ?? `Zone #${room.zoneId}`;
        for (const mob of room.mobs.values()) {
          if (!giverLocations.has(mob.templateId)) {
            giverLocations.set(mob.templateId, {
              mobName: mob.shortDesc,
              roomTitle: room.title,
              zoneName,
            });
          }
        }
      }

      const allQuests = Array.from(world.quests.values()).sort(
        (a, b) => a.minLevel - b.minLevel || a.id - b.id,
      );
      const lines: string[] = [
        "\r\n{Y=== Realm Quest Finder & Adventurer Noticeboard ==={x",
        sprintf(
          "  %-11s | %-26s | %-22s | %s",
          "Status",
          "Quest Title",
          "Quest Giver",
          "Zone / Location",
        ),
        "  " + "-".repeat(86),
      ];

      let shownCount = 0;

      for (const q of allQuests) {
        const state = player.flags[`quest_${q.id}`];
        const isCompleted = state === "COMPLETED";
        const isActive = state === "ACTIVE";

        if ((!showAll && (isCompleted || isActive)) || !q.giverMobId) continue;

        const giverId = q.giverMobId ?? 0;
        const giverProto = giverId
          ? world.mobPrototypes.get(giverId)
          : undefined;
        const liveLoc = giverId ? giverLocations.get(giverId) : undefined;
        const giverName =
          liveLoc?.mobName ?? giverProto?.shortDesc ?? `NPC #${giverId}`;
        const locationStr = liveLoc
          ? `${liveLoc.zoneName} (${liveLoc.roomTitle})`
          : "Roaming / Unspawned";

        if (keywordFilter) {
          const haystack = `${q.name} ${giverName} ${locationStr}`
            .replace(/\{[a-zA-Z0-9]/g, "")
            .toLowerCase();
          if (!haystack.includes(keywordFilter)) continue;
        }

        let statusTag: string;
        if (isCompleted) {
          statusTag = "{D[DONE]     {x";
        } else if (isActive) {
          statusTag = "{C[ACTIVE]   {x";
        } else if (player.level >= q.minLevel) {
          statusTag = sprintf("{G[Lvl %-3d]  {x", q.minLevel);
        } else {
          statusTag = sprintf("{Y[Lvl %-3d]  {x", q.minLevel);
        }

        lines.push(
          sprintf(
            "  %s | %-26.26s | %-22.22s | %s",
            statusTag,
            `{W${q.name}{x`,
            giverName,
            locationStr,
          ),
        );
        shownCount += 1;
      }

      if (shownCount === 0) {
        lines.push(
          keywordFilter
            ? `  No quests matched '${args.trim()}'.`
            : "  You have accepted or completed all currently available quests! (Type `questfinder all` to view all)",
        );
      } else {
        lines.push(
          `\r\n{DShowing ${shownCount} quest(s). Green = ready now | Yellow = higher level | Type \`questfinder all\` for full log.{x`,
        );
      }

      if (typeof player.session.sendPaged === "function") {
        player.session.sendPaged(lines);
      } else {
        for (const line of lines) player.session.sendLine(line);
      }
    },
    ["qfind", "findquests"],
    {
      category: "Quests",
      usage: "questfinder [all|<keyword>]",
      description:
        "Lists available quests across the world, showing required level, quest giver NPC, and zone location.",
    },
  );
}
