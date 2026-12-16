import { LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { registerInventoryCommands } from "./InventoryCommands.js";
import { PlayerPersistence } from "../db/PlayerPersistence.js";
import { registerShopCommands } from "./ShopCommands.js";
import {
  CombatManager,
  getExpForNextLevel,
  MAX_PLAYER_LEVEL,
} from "../combat/CombatManager.js";
import { registerContainerCommands } from "./ContainerCommands.js";
import { registerDoorCommands } from "./DoorCommands.js";
import { QuestTracker, registerQuestCommands } from "./QuestCommands.js";
import { registerCraftingCommands } from "./CraftingCommands.js";
import { registerHousingCommands } from "./HousingCommands.js";
import { db } from "../db/index.js";
import { playerHouses } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { ItemStats } from "../world/ItemStats.js";
import { registerMapCommands } from "./MapCommands.js";
import { registerSkillCommands } from "./SkillCommands.js";
import { ScriptRunner } from "../engine/ScriptRunner.js";
import { registerSocialCommands } from "./SocialCommands.js";
import { registerBestiaryCommands } from "./BestiaryCommands.js";
import { getPlayerPref, registerConfigCommands } from "./ConfigCommands.js";
import { registerMarketCommands } from "./MarketCommands.js";
import {
  getCompletedClasses,
  getRemortCount,
  getRetainedSkills,
  registerRemortCommands,
} from "./RemortCommands.js";
import { registerBoardMailCommands } from "./BoardMailCommands.js";
import { AuditLogger } from "../db/AuditLogger.js";
import { SessionRouter } from "../states/ConnectionState.js";
import { Room } from "../world/Room.js";
import { AtmosphereManager } from "../engine/AtmosphereManager.js";
import { GroupManager, registerGroupCommands } from "./GroupCommands.js";
import { getPlayerRace } from "../world/Races.js";
import { FeatureFlags } from "../engine/FeatureFlags.js";
import { registerPromptCommands } from "./PromptCommands.js";
import { registerAffectCommands } from "../combat/Affects.js";
import { registerRiftCommands } from "./RiftCommands.js";
import { RiftManager } from "../world/RiftGenerator.js";
import { registerAliasCommands, tryExecuteAlias } from "./AliasCommands.js";
import { registerMentorCommands } from "./MentorCommands.js";
import { registerTalentCommands } from "./TalentCommands.js";
import { registerKeyringCommands } from "./KeyringCommands.js";
import { ASCENSION_EXP_PER_POINT } from "../combat/Talents.js";
import { registerDungeonCommands } from "./DungeonCommands.js";
import { DungeonManager } from "../world/DungeonManager.js";
import { registerTrainPracticeCommands } from "./TrainPracticeCommands.js";
import { registerBankCommands } from "./BankCommands.js";
import { registerAdminCommands } from "./AdminCommands.js";
import { registerProfessionCommands } from "./ProfessionCommands.js";
import { registerWorkOrderCommands } from "./WorkOrderCommands.js";
import { registerAscensionCommands } from "./AscensionCommands.js";
import { registerArenaCommands } from "./ArenaCommands.js";
import { ArenaManager } from "../combat/ArenaManager.js";
import { registerRelicCommands } from "./RelicCommands.js";
import { groupItemsForDisplay } from "../world/ItemStacker.js";
import { registerMountCommands } from "./MountCommands.js";
import { getEffectiveMoveCost } from "../world/MountCatalog.js";
import { COMMAND_HELP } from "./CommandHelpCatalog.js";
import { ABILITIES } from "../combat/Skills.js";
import { registerClanCommands } from "./ClanCommands.js";
import { sprintf } from "../utils/sprintf.js";
import { registerClassicMudCommands } from "./ClassicMudCommands.js";
import { registerSetCommands } from "./SetCommands.js";
import { registerBoonCommands } from "./BoonCommands.js";
import { registerQuestFinderCommands } from "./QuestFinderCommands.js";
import { registerSpellbookCommands } from "./SpellbookCommands.js";
import { registerAdminLogCommands } from "./AdminLogCommands.js";
import { sendLinesPaged } from "../world/PlayerUtils.js";
import { registerMobCountsCommands } from "./MobCountsCommands.js";
import { registerCharExportCommands } from "./CharExportCommands.js";

export type CommandHandler = (
  player: LivePlayer,
  args: string,
  world: World,
) => void | Promise<void>;
export interface CommandMeta {
  name: string;
  aliases: string[];
  category: string;
  builderOnly: boolean;
  usage?: string;
  description?: string;
}
export class CommandRegistry {
  private commands: Map<string, CommandHandler> = new Map();
  private registryMeta: CommandMeta[] = [];

  constructor() {
    this.registerDefaults();
    registerInventoryCommands(this);
    registerKeyringCommands(this);
    registerSkillCommands(this);
    registerShopCommands(this);
    registerBankCommands(this);
    registerContainerCommands(this);
    registerDoorCommands(this);
    registerQuestCommands(this);
    registerCraftingCommands(this);
    registerProfessionCommands(this);
    registerRelicCommands(this);
    registerWorkOrderCommands(this);
    registerHousingCommands(this);
    registerMapCommands(this);
    registerSocialCommands(this);
    registerBestiaryCommands(this);
    registerConfigCommands(this);
    registerPromptCommands(this);
    registerMarketCommands(this);
    registerRemortCommands(this);
    registerTalentCommands(this);
    registerAscensionCommands(this);
    registerArenaCommands(this);
    registerGroupCommands(this);
    registerMentorCommands(this);
    registerAffectCommands(this);
    registerRiftCommands(this);
    registerDungeonCommands(this);
    registerMountCommands(this);
    registerAliasCommands(this);
    registerTrainPracticeCommands(this);
    registerAdminCommands(this);
    registerClanCommands(this);
    registerClassicMudCommands(this);
    registerSetCommands(this);
    registerBoonCommands(this);
    registerQuestFinderCommands(this);
    registerSpellbookCommands(this);
    registerAdminLogCommands(this);
    registerMobCountsCommands(this);
    registerCharExportCommands(this);
  }
  private buildMinimapSnapshot(startRoom: Room, world: World) {
    const offsets: Record<string, { dx: number; dy: number }> = {
      north: { dx: 0, dy: -1 },
      south: { dx: 0, dy: 1 },
      east: { dx: 1, dy: 0 },
      west: { dx: -1, dy: 0 },
    };
    const nodes: Array<{
      id: number;
      x: number;
      y: number;
      title: string;
      flags: string[];
      exits: Record<string, { targetId: number; closed: boolean }>;
    }> = [];
    const visited = new Set<number>([startRoom.id]);
    const queue: Array<{ room: Room; x: number; y: number; depth: number }> = [
      { room: startRoom, x: 0, y: 0, depth: 0 },
    ];

    while (queue.length > 0) {
      const { room, x, y, depth } = queue.shift()!;
      const exitMap: Record<string, { targetId: number; closed: boolean }> = {};

      for (const [dir, ex] of Object.entries(room.exits)) {
        exitMap[dir] = {
          targetId: ex.targetRoomId,
          closed: Boolean(ex.doorFlags?.includes("CLOSED")),
        };
        const step = offsets[dir];
        const target = world.rooms.get(ex.targetRoomId);
        if (
          step &&
          target &&
          target.zoneId === startRoom.zoneId &&
          depth < 2 &&
          !visited.has(target.id)
        ) {
          visited.add(target.id);
          queue.push({
            room: target,
            x: x + step.dx,
            y: y + step.dy,
            depth: depth + 1,
          });
        }
      }

      nodes.push({
        id: room.id,
        x,
        y,
        title: room.title.replace(/\{[a-zA-Z]/g, ""),
        flags: room.flags,
        exits: exitMap,
      });
    }
    return nodes;
  }

  public setRouter(router: SessionRouter): void {
    registerBoardMailCommands(this, router);
  }
  public register(
    name: string,
    handler: CommandHandler,
    aliases: string[] = [],
    options: {
      category?: string;
      builderOnly?: boolean;
      usage?: string;
      description?: string;
    } = {},
  ): void {
    const primary = name.toLowerCase();
    if (this.commands.has(primary)) {
      console.error("Command already exists... " + primary);
      return;
    }
    this.commands.set(primary, handler);
    for (const alias of aliases) {
      this.commands.set(alias.toLowerCase(), handler);
    }

    // Track primary command metadata once for dynamic `help`
    if (!this.registryMeta.some((m) => m.name === primary)) {
      this.registryMeta.push({
        name: primary,
        aliases: aliases.map((a) => a.toLowerCase()),
        category: options.category ?? "General",
        builderOnly: options.builderOnly ?? false,
        usage: options.usage,
        description: options.description,
      });
    }
  }

  public async execute(
    player: LivePlayer,
    rawInput: string,
    world: World,
    skipAlias = false,
  ): Promise<void> {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    if (!skipAlias && (await tryExecuteAlias(player, trimmed, world, this))) {
      return;
    }

    const spaceIdx = trimmed.indexOf(" ");
    const verb = (
      spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)
    ).toLowerCase();
    const args = spaceIdx === -1 ? "" : trimmed.slice(spaceIdx + 1).trim();

    const handler = this.commands.get(verb);
    if (!handler) {
      const currentRoom = world.rooms.get(player.roomId);
      if (currentRoom && !args && verb in currentRoom.exits) {
        this.handleMove(player, verb, world);
        return;
      }
      player.session.sendLine("Huh? Type 'help' for a list of commands.");
      return;
    }
    const meta = this.registryMeta.find(
      (m) => m.name === verb || m.aliases.includes(verb),
    );
    if (
      meta?.builderOnly &&
      !["audit", "wiznet", "stat", "goto"].includes(meta.name)
    ) {
      void AuditLogger.log({
        actorName: player.name,
        actorRole: player.role,
        category: "ADMIN",
        action: meta.name.toUpperCase(),
        summary: `${player.name} ran: ${rawInput.trim()}`,
      });
    }

    await handler(player, args, world);
  }

  private registerDefaults(): void {
    this.register(
      "time",
      (player) => {
        const h = AtmosphereManager.hour;
        const ampm = h >= 12 ? "PM" : "AM";
        const displayHour = h % 12 === 0 ? 12 : h % 12;
        player.session.sendLine(
          `{YIt is ${displayHour}:00 ${ampm} (${AtmosphereManager.getTimePeriod()}).{x`,
        );
      },
      ["clock"],
      { category: "General" },
    );

    this.register(
      "weather",
      (player, _args, world) => {
        const room = world.rooms.get(player.roomId);
        if (room?.flags.includes("INDOORS")) {
          player.session.sendLine("You can't see the sky from indoors.");
          return;
        }
        player.session.sendLine(
          `{C${AtmosphereManager.getWeatherDescription()}{x`,
        );
      },
      ["sky"],
      { category: "General" },
    );

    this.register(
      "missed",
      (player) => {
        const messages = player.session.readAndClearMissed();
        if (messages.length === 0) {
          player.session.sendLine("You have no unread buffered messages.");
          return;
        }

        player.session.sendLine(
          `\r\n{Y=== Buffered Messages (${messages.length}) ==={x`,
        );
        for (const msg of messages) {
          player.session.sendLine(`  ${msg}`);
        }
        player.session.sendLine("{D--- Buffer cleared ---{x\r\n");
      },
      ["replay", "buffer"],
      { category: "General" },
    );

    this.register(
      "flee",
      (player, _args, world) => {
        if (CommandRegistry.attemptFlee(player, world)) {
          this.handleLook(player, world, true);
        }
      },
      ["escape"],
      { category: "Combat" },
    );

    this.register(
      "wimpy",
      (player, args) => {
        const current = Number(player.flags["wimpy"] ?? 0);
        if (!args) {
          player.session.sendLine(
            current > 0
              ? `{YWimpy is currently set to ${current} HP.{x`
              : "{YWimpy is currently disabled (0 HP). Usage: wimpy <hp>{x",
          );
          return;
        }

        const val = Number.parseInt(args.trim(), 10);
        if (Number.isNaN(val) || val < 0) {
          player.session.sendLine("Usage: wimpy <hp> (set to 0 to disable)");
          return;
        }

        player.flags["wimpy"] = val;
        player.session.sendLine(
          val === 0
            ? "{YWimpy disabled.{x"
            : `{GWimpy set to ${val} HP — you will automatically try to flee if your HP drops below ${val}.{x`,
        );
      },
      [],
      { category: "Combat" },
    );

    this.register(
      "recall",
      (player, _args, world) => {
        if (player.targetId) {
          player.session.sendLine(
            "{RYou cannot recall while in combat! Use `flee` first.{x",
          );
          return;
        }
        if (player.pvpTargetId) {
          player.session.sendLine(
            "{RYou cannot leave the arena during an active duel! Use `duel forfeit` to surrender.{x",
          );
          return;
        }

        if (RiftManager.getRunForPlayer(player.characterId)) {
          player.session.sendLine(
            "{YYou cannot recall inside an Endless Rift! Use `rift leave` to exit and record your score.{x",
          );
          return;
        }
        if (DungeonManager.getInstanceForPlayer(player.characterId)) {
          player.session.sendLine(
            "{YYou cannot recall inside an instanced Dungeon/Raid! Use `dungeon leave` to exit.{x",
          );
          return;
        }
        if (player.flags["position"] === "RESTING") {
          player.session.sendLine("You must stand up first.");
          return;
        }
        const recallRoom = world.rooms.get(1);
        if (!recallRoom) return;
        if (player.roomId === recallRoom.id) {
          player.session.sendLine("You are already at the Town Square.");
          return;
        }

        const moveCost = 15;
        if (player.moves < moveCost) {
          player.session.sendLine(
            "{YYou are too exhausted to recall! Rest to recover movement points.{x",
          );
          return;
        }

        player.moves -= moveCost;
        const oldRoom = world.rooms.get(player.roomId);
        oldRoom?.players.delete(player.characterId);
        oldRoom?.broadcast(
          `${player.name} prays for transport and vanishes in a flash of light!`,
          player.characterId,
        );

        player.roomId = recallRoom.id;
        recallRoom.players.set(player.characterId, player);
        recallRoom.broadcast(
          `${player.name} appears in a flash of light.`,
          player.characterId,
        );

        player.session.sendLine(
          "{CYou pray to the heavens and are whisked back to Town Square!{x",
        );
        this.handleLook(player, world);
      },
      ["rec"],
      { category: "General" },
    );

    this.register(
      "look",
      async (player, args, world) => {
        if (!args) {
          this.handleLook(player, world);
          return;
        }

        const room = world.rooms.get(player.roomId);
        if (!room) return;

        const kw = args.trim().toLowerCase();

        // 1. Look in a direction (e.g., "look north" or "l n")
        const dirMap: Record<string, string> = {
          n: "north",
          north: "north",
          s: "south",
          south: "south",
          e: "east",
          east: "east",
          w: "west",
          west: "west",
          u: "up",
          up: "up",
          d: "down",
          down: "down",
        };
        const dir = dirMap[kw];
        if (dir) {
          const exit = room.exits[dir];
          if (!exit) {
            player.session.sendLine(
              "You see nothing special in that direction.",
            );
            return;
          }
          if (exit.doorFlags?.includes("CLOSED")) {
            player.session.sendLine(`The door to the ${dir} is closed.`);
            return;
          }
          const adj = world.rooms.get(exit.targetRoomId);
          if (!adj) {
            player.session.sendLine("You peer into an endless void.");
            return;
          }
          player.session.sendLine(`Looking ${dir}, you see ${adj.title}:`);
          for (const m of adj.mobs.values())
            player.session.sendLine(`  {R${m.longDesc}{x`);
          for (const p of adj.players.values())
            player.session.sendLine(`  {W${p.name} is standing there.{x`);
          return;
        }

        // 2. Look at another player in the room (shows their equipped gear)
        const targetPlayer = Array.from(room.players.values()).find((p) =>
          p.name.toLowerCase().startsWith(kw),
        );
        if (targetPlayer) {
          player.session.sendLine(
            `\r\n{W${targetPlayer.name}{x (Level ${targetPlayer.level} Class: ${getPlayerRace(targetPlayer).name} ${targetPlayer.characterClass})`,
          );
          const eqEntries = Object.entries(targetPlayer.equipment);
          if (eqEntries.length === 0) {
            player.session.sendLine("  They are not wearing any equipment.");
          } else {
            player.session.sendLine("  {CEquipped:{x");
            for (const [slot, item] of eqEntries) {
              player.session.sendLine(
                `    <${slot.padEnd(8)}> ${item.shortDesc}`,
              );
            }
          }
          return;
        }

        // 3. Look at a mob in the room (shows description, condition & hints)
        const targetMob = Array.from(room.mobs.values()).find((m) =>
          m.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(kw)),
        );
        if (targetMob) {
          const hpPct = Math.ceil((targetMob.hp / targetMob.maxHp) * 100);
          const condition =
            hpPct >= 100
              ? "{Gis in full health.{x"
              : hpPct >= 75
                ? "{Ghas a few scratches.{x"
                : hpPct >= 45
                  ? "{Yhas some nasty wounds.{x"
                  : hpPct >= 15
                    ? "{Ris bleeding heavily.{x"
                    : "{Ris in awful condition!{x";

          player.session.sendLine(
            `\r\n{Y${targetMob.shortDesc}{x (Level ${targetMob.level})`,
          );
          player.session.sendLine(`  ${targetMob.longDesc}`);
          player.session.sendLine(`  ${targetMob.shortDesc} ${condition}`);
          if (targetMob.aiFlags.includes("SHOPKEEPER")) {
            player.session.sendLine(
              `  {C(Shopkeeper — type 'list' to view wares){x`,
            );
          }
          return;
        }

        // 4. Fall back to examining an item (inventory, equipment, ground, or container)
        await this.execute(player, `examine ${args}`, world);
      },
      ["l"],
      { category: "General" },
    );
    this.register("north", (p, _, w) => this.handleMove(p, "north", w), ["n"]);
    this.register("south", (p, _, w) => this.handleMove(p, "south", w), ["s"]);
    this.register("east", (p, _, w) => this.handleMove(p, "east", w), ["e"]);
    this.register("west", (p, _, w) => this.handleMove(p, "west", w), ["w"]);
    this.register("up", (p, _, w) => this.handleMove(p, "up", w), ["u"]);
    this.register("down", (p, _, w) => this.handleMove(p, "down", w), ["d"]);

    this.register(
      "say",
      async (player, args, world) => {
        if (!args) {
          player.session.sendLine("Say what?");
          return;
        }
        const room = world.rooms.get(player.roomId);
        if (!room) return;
        player.session.sendLine(`{CYou say, '${args}'{x`);
        room.broadcast(
          `{C${player.name} says, '${args}'{x`,
          player.characterId,
        );
        await ScriptRunner.trigger("ON_SAY", "ROOM", room.id, {
          world,
          room,
          player,
          speech: args,
        });
        for (const mob of room.mobs.values()) {
          await ScriptRunner.trigger("ON_SAY", "MOB", mob.templateId, {
            world,
            room,
            player,
            mob,
            speech: args,
          });
        }
      },
      ["'"],
    );

    this.register("who", (player, _args, world) => {
      player.session.sendLine("\r\n{Y=== Players Online ==={x");
      for (const p of world.players.values()) {
        const rTitle = world.rooms.get(p.roomId)?.title ?? "Unknown";
        const rCount = getRemortCount(p);
        const rBadge = rCount > 0 ? `{M[R${rCount}]{x ` : "";
        player.session.sendLine(
          `  ${rBadge}[Lvl ${String(p.level).padStart(2)} ${p.characterClass.padEnd(7)}] {W${p.name}{x - ${rTitle}`,
        );
      }
      player.session.sendLine(`Total online: ${world.players.size}\r\n`);
    });
    this.register(
      "wizhelp",
      (player, args) => {
        if (player.role !== "ADMIN" && player.role !== "BUILDER") {
          player.session.sendLine(
            "You do not have permission to view Immortal commands.",
          );
          return;
        }

        const filter = args.trim().toLowerCase();
        const adminEntries = this.registryMeta
          .filter((m) => m.builderOnly)
          .filter((m) => {
            if (!filter) return true;
            const cat = COMMAND_HELP[m.name];
            const haystack =
              `${m.name} ${m.category} ${m.description ?? cat?.description ?? ""}`.toLowerCase();
            return haystack.includes(filter);
          })
          .sort((a, b) => a.name.localeCompare(b.name));

        const lines: string[] = [
          `\r\n{M=== Immortal & Builder Command Reference (${adminEntries.length}) ==={x`,
        ];

        if (adminEntries.length === 0) {
          lines.push(`  No Immortal commands matched '${args.trim()}'.`);
        } else {
          for (const meta of adminEntries) {
            const cat = COMMAND_HELP[meta.name];
            const desc =
              meta.description ??
              cat?.description ??
              meta.usage ??
              cat?.usage ??
              "";
            lines.push(sprintf("  {Y%-16.16s{x %s", meta.name, desc));
          }
          lines.push(
            "\r\n{DPrimary commands only (aliases excluded). Use `help <command>` for full syntax.{x",
          );
        }

        sendLinesPaged(player, lines);
      },
      [],
      {
        category: "OLC / Admin",
        builderOnly: true,
        usage: "wizhelp [filter]",
        description:
          "Lists all primary Immortal/Builder commands (excluding aliases), optionally filtered by keyword.",
      },
    );

    this.register(
      "help",
      (player, args) => {
        const isStaff = player.role === "BUILDER" || player.role === "ADMIN";
        const query = args.trim().toLowerCase();

        if (query) {
          const meta =
            this.registryMeta.find(
              (m) => m.name === query || m.aliases.includes(query),
            ) ?? this.registryMeta.find((m) => m.name.startsWith(query));

          if (meta && (!meta.builderOnly || isStaff)) {
            const catalogEntry = COMMAND_HELP[meta.name];
            const usage = meta.usage ?? catalogEntry?.usage ?? meta.name;
            const desc =
              meta.description ??
              catalogEntry?.description ??
              `Executes the '${meta.name}' command.`;
            const aliasText =
              meta.aliases.length > 0 ? meta.aliases.join(", ") : "None";

            player.session.sendLine(
              `\r\n{Y=== Help: ${meta.name.toUpperCase()} ==={x`,
            );
            player.session.sendLine(
              `  {WCategory   :{x {C${meta.category}{x${meta.builderOnly ? " {R(Staff Only){x" : ""}`,
            );
            player.session.sendLine(`  {WAliases    :{x {c${aliasText}{x`);
            player.session.sendLine(`  {WUsage      :{x ${usage}`);
            player.session.sendLine(`  {WDescription:{x ${desc}`);
            return;
          }

          const ability =
            ABILITIES[query] ??
            Object.values(ABILITIES).find((a) =>
              a.name.toLowerCase().startsWith(query),
            );

          if (ability) {
            const typeLabel = ability.passive
              ? "Passive Skill"
              : ability.manaCost > 0
                ? `Active Spell (${ability.manaCost} Mana)`
                : "Active Combat Skill";
            player.session.sendLine(
              `\r\n{M=== Ability Help: ${ability.name.toUpperCase()} ==={x`,
            );
            player.session.sendLine(`  {WType       :{x {C${typeLabel}{x`);
            player.session.sendLine(
              `  {WClasses    :{x ${ability.classes.join(", ")} (Unlocks at Level ${ability.minLevel})`,
            );
            player.session.sendLine(
              `  {WUsage      :{x ${ability.passive ? "Automatic in combat" : ability.manaCost > 0 ? `cast '${ability.name}'` : ability.name}`,
            );
            player.session.sendLine(
              `  {WDescription:{x ${ability.description}`,
            );
            return;
          }

          player.session.sendLine(
            `No help entry found for '${args.trim()}'. Type \`help\` to browse all commands.`,
          );
          return;
        }

        const grouped = new Map<string, CommandMeta[]>();

        for (const meta of this.registryMeta) {
          if (meta.builderOnly && !isStaff) continue;
          const list = grouped.get(meta.category) ?? [];
          list.push(meta);
          grouped.set(meta.category, list);
        }

        const cmdColWidth = 15;
        const aliasColWidth = 22;
        const cmdCols = Math.max(
          3,
          Math.floor((player.session.terminalWidth - 4) / cmdColWidth),
        );
        const aliasCols = Math.max(
          2,
          Math.floor((player.session.terminalWidth - 4) / aliasColWidth),
        );

        const lines: string[] = [
          "\r\n{Y=== Available Commands ==={x",
          "  {WWhite{x = Command   {cCyan{x = Alias {D(Command){x   |   Type {Whelp <command>{x for details",
        ];

        for (const [category, metas] of grouped.entries()) {
          const sorted = [...metas].sort((a, b) =>
            a.name.localeCompare(b.name),
          );
          const primaryNames = sorted.map((m) => m.name);
          const aliasPairs = sorted
            .flatMap((m) =>
              m.aliases.map((alias) => ({ alias, target: m.name })),
            )
            .sort((a, b) => a.alias.localeCompare(b.alias));

          lines.push(`\r\n  {Y[ ${category} ]{x`);

          for (let i = 0; i < primaryNames.length; i += cmdCols) {
            const row = primaryNames
              .slice(i, i + cmdCols)
              .map((name) =>
                sprintf(`%-${cmdColWidth}.${cmdColWidth - 1}s`, `{W${name}{x`),
              )
              .join("");
            lines.push(`    ${row.trimEnd()}`);
          }

          if (aliasPairs.length > 0) {
            lines.push(`    {D--- Aliases ---{x`);
            for (let i = 0; i < aliasPairs.length; i += aliasCols) {
              const row = aliasPairs
                .slice(i, i + aliasCols)
                .map(({ alias, target }) =>
                  sprintf(
                    `%-${aliasColWidth}.${aliasColWidth - 1}s`,
                    `{c${alias}{x {D(${target}){x`,
                  ),
                )
                .join("");
              lines.push(`    ${row.trimEnd()}`);
            }
          }
        }

        lines.push("");
        player.session.sendPaged(lines);
      },
      ["?", "commands"],
      {
        category: "General",
        usage: "help [command|spell|skill]",
        description:
          "Lists all available commands by category or displays detailed syntax and descriptions for any command, spell, or skill.",
      },
    );

    this.register(
      "kill",
      (player, args, world) => {
        if (!FeatureFlags.isEnabled("PLAYER_COMBAT")) {
          player.session.sendLine(
            "{YCombat is temporarily suspended by an administrator.{x",
          );
          return;
        }

        if (!args) {
          player.session.sendLine("Kill whom?");
          return;
        }
        const room = world.rooms.get(player.roomId);
        if (!room) return;
        if (room.flags.includes("SAFE")) {
          player.session.sendLine(
            "{YFighting is forbidden in this peaceful sanctuary.{x",
          );
          return;
        }

        const keyword = args.toLowerCase();
        const target = Array.from(room.mobs.values()).find((m) =>
          m.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(keyword)),
        );

        if (!target) {
          player.session.sendLine("They aren't here.");
          return;
        }

        player.targetId = target.instanceId;
        if (!target.targetId) target.targetId = String(player.characterId);
        player.session.sendLine(
          `{RYou engage ${target.shortDesc} in combat!{x`,
        );
      },
      ["k", "attack"],
    );

    this.register("bash", (player, args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const target = player.targetId
        ? room.mobs.get(player.targetId)
        : Array.from(room.mobs.values()).find(
            (m) =>
              args && m.keywords.toLowerCase().includes(args.toLowerCase()),
          );

      if (!target) {
        player.session.sendLine("Bash whom?");
        return;
      }
      if (room.flags.includes("SAFE")) {
        player.session.sendLine("{YFighting is forbidden here.{x");
        return;
      }

      player.targetId = target.instanceId;
      if (!target.targetId) target.targetId = String(player.characterId);

      const dmg = Math.max(2, Math.floor(player.stats.str * 0.75));
      target.hp -= dmg;
      player.waitTicks = 8; // 2-second wait-state cooldown (8 ticks @ 250ms)

      player.session.sendLine(
        `{YYou slam into ${target.shortDesc} with a heavy bash for ${dmg} damage!{x`,
      );
      room.broadcast(
        `${player.name} slams into ${target.shortDesc}!`,
        player.characterId,
      );
    });

    this.register(
      "score",
      (player) => {
        const bonuses = ItemStats.getBonuses(player);
        const effMaxHp = ItemStats.getEffectiveMaxHp(player);
        const effMaxMana = ItemStats.getEffectiveMaxMana(player);
        const ac = CombatManager.getPlayerArmorClass(player);
        const affectsList =
          bonuses.activeAffects.size > 0
            ? Array.from(bonuses.activeAffects).join(", ")
            : "None";

        player.session.sendLine(
          `\r\n{Y=== ${player.name} - Level ${player.level} ${player.characterClass} ${getRemortCount(player) > 0 ? `[R${getRemortCount(player)}]` : ""} ==={x`,
        );
        const completed = getCompletedClasses(player);
        const legacy = getRetainedSkills(player);
        if (completed.length > 0 || getRemortCount(player) > 0) {
          player.session.sendLine(
            `  Remort Tier: R${getRemortCount(player)} | Completed Classes: ${completed.join(" -> ") || "None"}`,
          );
        }
        if (legacy.length > 0) {
          player.session.sendLine(`  Legacy Skills: {G${legacy.join(", ")}{x`);
        }
        player.session.sendLine(
          `  HP:   {G${player.hp}/${effMaxHp}{x   Mana: {C${player.mana}/${effMaxMana}{x   Moves: {Y${player.moves}/${player.maxMoves}{x`,
        );
        player.session.sendLine(
          `  STR: ${player.stats.str}(+${bonuses.str})  DEX: ${player.stats.dex}(+${bonuses.dex})  CON: ${player.stats.con}(+${bonuses.con})  INT: ${player.stats.int}(+${bonuses.int})  WIS: ${player.stats.wis}(+${bonuses.wis})`,
        );
        player.session.sendLine(
          `  Trains: ${player.trains} | Practices: ${player.practices}`,
        );
        player.session.sendLine(
          `  Hitroll: {G+${bonuses.hitroll}{x   Damroll: {R+${bonuses.damroll}{x   Armor Class: {C${ac}{x`,
        );
        const reqExp = getExpForNextLevel(player.level);
        const expLine =
          player.level >= MAX_PLAYER_LEVEL
            ? `  Level: ${player.level} (MAX) | Ascension XP: ${player.ascensionExp}/${ASCENSION_EXP_PER_POINT} (${player.talentPoints} TP available)`
            : `  Level: ${player.level} | XP: ${player.exp} / ${reqExp} (${Math.max(0, reqExp - player.exp)} to next level)`;
        player.session.sendLine(
          `  ${expLine}   Gold: {Y${player.gold}{x | Bank Gold: {Y${player.bankGold}{x`,
        );
        player.session.sendLine(`  Affects: {M${affectsList}{x\r\n`);
        if (player.activeMountKey) {
          const m = player.mounts.get(player.activeMountKey);
          player.session.sendLine(
            `  Mount      : {G${m?.customName ?? player.activeMountKey}{x (50% outdoor move cost)`,
          );
        }
      },
      ["sc"],
    );
    this.register("quit", async (player, _args, world) => {
      const room = world.rooms.get(player.roomId);
      room?.players.delete(player.characterId);
      room?.broadcast(`${player.name} has left the realm.`, player.characterId);
      world.players.delete(player.characterId);

      const activeRift = RiftManager.getRunForPlayer(player.characterId);
      if (activeRift) {
        await RiftManager.endRun(
          activeRift,
          world,
          `${player.name} disconnected from the Rift.`,
        );
      }
      if (player.pvpTargetId) {
        const opp = world.players.get(player.pvpTargetId);
        if (opp)
          await ArenaManager.concludeDuel(
            opp,
            player,
            world,
            "won by forfeit against",
          );
      }

      await DungeonManager.removePlayerFromInstance(player, world);

      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        "{YGoodbye, adventurer. Your progress has been saved.{x",
      );
      GroupManager.removePlayer(player, world);
      player.session.disconnect();
    });
    this.register("rest", (player, _args, world) => {
      if (player.targetId) {
        player.session.sendLine("You cannot rest while fighting!");
        return;
      }
      player.flags["position"] = "RESTING";
      player.session.sendLine("{GYou sit down and rest your weary bones.{x");
      world.rooms
        .get(player.roomId)
        ?.broadcast(`${player.name} sits down and rests.`, player.characterId);
    });

    this.register(
      "stand",
      (player, _args, world) => {
        if (player.flags["position"] !== "RESTING") {
          player.session.sendLine("You are already standing.");
          return;
        }
        delete player.flags["position"];
        player.session.sendLine("You stand up.");
        world.rooms
          .get(player.roomId)
          ?.broadcast(`${player.name} stands up.`, player.characterId);
      },
      [],
    );
  }

  public handleLook(player: LivePlayer, world: World, isMoving = false): void {
    const room = world.rooms.get(player.roomId);
    if (!room) {
      player.session.sendLine("{RYou are floating in an empty void.{x");
      return;
    }
    if (!AtmosphereManager.canSeeInRoom(player, room)) {
      player.session.sendLine(
        "\r\n{DIt is pitch black... You cannot see a thing without a light source or infravision!{x",
      );
      if (getPlayerPref(player, "autoexit")) {
        const exitNames = Object.keys(room.exits);
        player.session.sendLine(
          `{G[Exits: ${exitNames.length > 0 ? exitNames.join(" ") : "none"}]{x`,
        );
      }
      return;
    }
    player.session.sendLine(`\r\n${room.title}`);
    if (!isMoving || !getPlayerPref(player, "brief")) {
      player.session.sendLine(`  ${room.description}`);
    }

    if (getPlayerPref(player, "autoexit")) {
      const exitNames = Object.entries(room.exits).map(([dir, ex]) =>
        ex.doorFlags?.includes("CLOSED") ? `[${dir}]` : dir,
      );
      const exitsText = exitNames.length > 0 ? exitNames.join(" ") : "none";
      player.session.sendLine(`{G[Exits: ${exitsText}]{x`);
    }
    for (const entry of groupItemsForDisplay(room.items)) {
      player.session.sendLine(`  {g${entry.floorText}{x`);
    }
    for (const mob of room.mobs.values()) {
      player.session.sendLine(`  {R${mob.longDesc}{x`);
    }
    for (const other of room.players.values()) {
      if (other.characterId !== player.characterId) {
        player.session.sendLine(`  {W${other.name} is standing here.{x`);
      }
    }

    player.session.sendGmcp("Room.Info", {
      id: room.id,
      zoneId: room.zoneId,
      zoneName: world.zones.get(room.zoneId)?.name ?? `Zone #${room.zoneId}`,
      title: room.title.replace(/\{[a-zA-Z]/g, ""),
      exits: Object.keys(room.exits),
      mobs: Array.from(room.mobs.values()).map((m) => ({
        keyword: m.keywords.split(/\s+/)[0] ?? "mob",
        name: m.shortDesc.replace(/\{[a-zA-Z]/g, ""),
        level: m.level,
        hp: m.hp,
        maxHp: m.maxHp,
        isShop: m.aiFlags.includes("SHOPKEEPER"),
      })),
      items: room.items.map((i) => ({
        keyword: i.keywords.split(/\s+/)[0] ?? "item",
        name: i.shortDesc.replace(/\{[a-zA-Z]/g, ""),
        isCorpse: i.templateId === 0 && i.itemType === "CONTAINER",
      })),
      players: Array.from(room.players.values())
        .filter((p) => p.characterId !== player.characterId)
        .map((p) => ({
          name: p.name,
          level: p.level,
          characterClass: p.characterClass,
        })),
      minimap: this.buildMinimapSnapshot(room, world),
    });
  }

  private async handleMove(
    player: LivePlayer,
    direction: string,
    world: World,
  ): Promise<void> {
    const currentRoom = world.rooms.get(player.roomId);
    if (!currentRoom) return;
    if (player.targetId) return; // Cannot move while in combat
    if (player.pvpTargetId) {
      player.session.sendLine(
        "{RYou cannot leave the arena during an active duel! Use `duel forfeit` to surrender.{x",
      );
      return;
    }
    if (player.flags["position"] === "RESTING") {
      player.session.sendLine("You must stand up first.");
      return;
    }
    const exit = currentRoom.exits[direction];
    if (!exit) {
      player.session.sendLine("Alas, you cannot go that way.");
      return;
    }
    if (exit.doorFlags?.includes("CLOSED")) {
      player.session.sendLine(`The door to the ${direction} is closed.`);
      return;
    }
    const nextRoom = world.rooms.get(exit.targetRoomId);
    if (!nextRoom) {
      player.session.sendLine("{RThat path leads nowhere.{x");
      return;
    }
    const moveCost = getEffectiveMoveCost(player, nextRoom, 2);
    if (player.moves < moveCost) {
      player.session.sendLine(
        "{YYou are too exhausted to move! Use `rest` to recover your stamina.{x",
      );
      return;
    }
    player.moves -= moveCost;

    const [house] = await db
      .select()
      .from(playerHouses)
      .where(eq(playerHouses.roomId, nextRoom.id));
    if (
      house &&
      house.ownerCharacterId !== player.characterId &&
      !house.guests.includes(player.name) &&
      player.role === "PLAYER"
    ) {
      player.session.sendLine(
        "{RThat is a private residence and you are not on the guest list.{x",
      );
      return;
    }
    currentRoom.players.delete(player.characterId);
    currentRoom.broadcast(
      `${player.name} leaves ${direction}.`,
      player.characterId,
    );

    const prevRoomId = player.roomId;
    player.roomId = nextRoom.id;
    nextRoom.players.set(player.characterId, player);
    nextRoom.broadcast(`${player.name} has arrived.`, player.characterId);

    this.handleLook(player, world, true);
    QuestTracker.onRoomEntered(player, nextRoom.id, world);
    await ScriptRunner.trigger("ON_ENTER", "ROOM", nextRoom.id, {
      world,
      room: nextRoom,
      player,
    });
    for (const mob of nextRoom.mobs.values()) {
      await ScriptRunner.trigger("ON_ENTER", "MOB", mob.templateId, {
        world,
        room: nextRoom,
        player,
        mob,
      });
    }
    await GroupManager.onLeaderMoved(
      player,
      direction,
      prevRoomId,
      world,
      (f, d, w) => this.handleMove(f, d, w),
    );
  }
  public static attemptFlee(player: LivePlayer, world: World): boolean {
    if (!player.targetId) {
      player.session.sendLine("You aren't fighting anyone!");
      return false;
    }

    const room = world.rooms.get(player.roomId);
    if (!room) return false;

    const openExits = Object.entries(room.exits).filter(
      ([, ex]) =>
        !ex.doorFlags?.includes("CLOSED") && world.rooms.has(ex.targetRoomId),
    );

    if (openExits.length === 0) {
      player.session.sendLine("{RPANIC! You couldn't find anywhere to flee!{x");
      return false;
    }

    // 70% base flee success chance
    if (Math.random() > 0.7) {
      player.session.sendLine(
        "{YPANIC! You tried to flee, but couldn't escape!{x",
      );
      return false;
    }

    const [dir, exit] = openExits[Math.floor(Math.random() * openExits.length)];
    const destRoom = world.rooms.get(exit.targetRoomId)!;

    // Clear combat targets on both sides
    const mob = room.mobs.get(player.targetId);
    if (mob && mob.targetId === String(player.characterId)) {
      mob.targetId = undefined;
    }
    player.targetId = undefined;

    room.players.delete(player.characterId);
    room.broadcast(
      `${player.name} flees head over heels to the ${dir}!`,
      player.characterId,
    );

    player.roomId = destRoom.id;
    destRoom.players.set(player.characterId, player);
    destRoom.broadcast(
      `${player.name} arrives panting heavily.`,
      player.characterId,
    );

    const xpLoss = Math.min(player.exp, 10);
    if (xpLoss > 0) player.exp -= xpLoss;
    player.session.sendLine(
      `{YYou flee ${dir} from combat!${xpLoss > 0 ? ` (Lost ${xpLoss} XP)` : ""}{x`,
    );
    return true;
  }
}
