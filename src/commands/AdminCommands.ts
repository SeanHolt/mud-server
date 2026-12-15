import { eq } from "drizzle-orm";
import { db, pool } from "../db/index.js";
import { accounts, characters } from "../db/schema.js";
import { PlayerPersistence } from "../db/PlayerPersistence.js";
import { CombatManager } from "../combat/CombatManager.js";
import { ItemStats } from "../world/ItemStats.js";
import { LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { CommandRegistry } from "./CommandRegistry.js";
import { AuditLogger } from "../db/AuditLogger.js";
import {
  FEATURE_CATALOG,
  FeatureFlags,
  FeatureKey,
} from "../engine/FeatureFlags.js";
import { AffectManager } from "../combat/Affects.js";

function isAdmin(player: LivePlayer): boolean {
  if (player.role === "ADMIN") return true;
  player.session.sendLine("{RThis command requires ADMIN privileges.{x");
  return false;
}

function isStaff(player: LivePlayer): boolean {
  if (player.role === "BUILDER" || player.role === "ADMIN") return true;
  player.session.sendLine(
    "{RThis command requires BUILDER or ADMIN privileges.{x",
  );
  return false;
}

function findOnlinePlayer(world: World, query: string): LivePlayer | undefined {
  const q = query.toLowerCase();
  return Array.from(world.players.values()).find((p) =>
    p.name.toLowerCase().startsWith(q),
  );
}

export function registerAdminCommands(registry: CommandRegistry): void {
  // --- 1. ROLE & ACCOUNT MODERATION ---
  registry.register(
    "audit",
    async (player, args) => {
      if (!isStaff(player)) return;
      const limit = Math.min(
        50,
        Math.max(5, Number.parseInt(args.trim(), 10) || 15),
      );
      const rows = await AuditLogger.getRecent(limit);

      player.session.sendLine(
        `\r\n{Y=== Recent Audit Trail (Last ${rows.length}) ==={x`,
      );
      for (const r of rows) {
        const revTag = r.revertedAt
          ? "{D[REVERTED]{x"
          : r.beforeSnapshot
            ? "{G[REVERTIBLE]{x"
            : "{D[LOG]{x";
        const time = r.createdAt.toISOString().slice(11, 19);
        player.session.sendLine(
          `  [{W#${String(r.id).padStart(3)}{x] ${time} ${revTag} {C${r.actorName.padEnd(10)}{x} ${r.summary}`,
        );
      }
      player.session.sendLine(
        "\r\nAdmins can roll back any [REVERTIBLE] entry with: `revert <auditId>`",
      );
    },
    ["auditlog"],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "revert",
    async (player, args, world) => {
      if (!isAdmin(player)) return;
      const auditId = Number.parseInt(args.trim(), 10);
      if (Number.isNaN(auditId)) {
        player.session.sendLine("Usage: revert <auditId>");
        return;
      }

      const res = await AuditLogger.revert(auditId, player.name, world);
      player.session.sendLine(
        res.ok ? `{G${res.message}{x` : `{R${res.message}{x`,
      );
    },
    ["rollback"],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "setrole",
    async (player, args, world) => {
      if (!isAdmin(player)) return;
      const [targetArg, roleArg] = args.trim().split(/\s+/);
      const upperRole = roleArg?.toUpperCase() as
        | "PLAYER"
        | "BUILDER"
        | "ADMIN";

      if (!targetArg || !["PLAYER", "BUILDER", "ADMIN"].includes(upperRole)) {
        player.session.sendLine(
          "Usage: setrole <playerOrUsername> <PLAYER|BUILDER|ADMIN>",
        );
        return;
      }

      const online = findOnlinePlayer(world, targetArg);
      const accountId = online?.accountId;

      const [acc] = accountId
        ? await db.select().from(accounts).where(eq(accounts.id, accountId))
        : await db
            .select()
            .from(accounts)
            .where(eq(accounts.username, targetArg.toLowerCase()));

      if (!acc) {
        player.session.sendLine(
          `No account or online player found matching '${targetArg}'.`,
        );
        return;
      }

      await db
        .update(accounts)
        .set({ role: upperRole })
        .where(eq(accounts.id, acc.id));
      if (online) {
        online.role = upperRole;
        online.session.sendLine(
          `{YYour account role has been updated to ${upperRole}.{x`,
        );
      }
      player.session.sendLine(
        `{GUpdated account '${acc.username}' role to ${upperRole}.{x`,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "ban",
    async (player, args, world) => {
      if (!isAdmin(player)) return;
      const targetArg = args.trim();
      if (!targetArg)
        return player.session.sendLine("Usage: ban <playerOrUsername>");

      const online = findOnlinePlayer(world, targetArg);
      const [acc] = online
        ? await db
            .select()
            .from(accounts)
            .where(eq(accounts.id, online.accountId))
        : await db
            .select()
            .from(accounts)
            .where(eq(accounts.username, targetArg.toLowerCase()));

      if (!acc)
        return player.session.sendLine(
          `No account found matching '${targetArg}'.`,
        );
      if (acc.id === player.accountId)
        return player.session.sendLine("{RYou cannot ban yourself.{x");

      await db
        .update(accounts)
        .set({ isBanned: true })
        .where(eq(accounts.id, acc.id));
      player.session.sendLine(`{RAccount '${acc.username}' has been BANNED.{x`);

      if (online) {
        await PlayerPersistence.savePlayer(online);
        online.session.sendLine(
          "\r\n{RYour account has been banned by an administrator.{x",
        );
        online.session.disconnect();
      }
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "unban",
    async (player, args) => {
      if (!isAdmin(player)) return;
      const username = args.trim().toLowerCase();
      if (!username) return player.session.sendLine("Usage: unban <username>");

      const [acc] = await db
        .select()
        .from(accounts)
        .where(eq(accounts.username, username));
      if (!acc)
        return player.session.sendLine(`Account '${username}' not found.`);

      await db
        .update(accounts)
        .set({ isBanned: false })
        .where(eq(accounts.id, acc.id));
      player.session.sendLine(
        `{GAccount '${acc.username}' has been unbanned.{x`,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "kick",
    async (player, args, world) => {
      if (!isAdmin(player)) return;
      const [targetArg, ...reasonParts] = args.trim().split(/\s+/);
      if (!targetArg)
        return player.session.sendLine("Usage: kick <player> [reason]");

      const target = findOnlinePlayer(world, targetArg);
      if (!target) return player.session.sendLine("Player not found online.");
      if (target.characterId === player.characterId)
        return player.session.sendLine("Use quit instead.");

      const reason =
        reasonParts.join(" ") || "Disconnected by an administrator.";
      await PlayerPersistence.savePlayer(target);
      target.session.sendLine(
        `\r\n{RYou have been kicked from the server: ${reason}{x`,
      );
      target.session.disconnect();
      player.session.sendLine(`{YKicked ${target.name} (${reason}).{x`);
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  // --- 2. PLAYER & ROOM MANIPULATION ---
  registry.register(
    "transfer",
    (player, args, world) => {
      if (!isStaff(player)) return;
      const [targetArg, roomArg] = args.trim().split(/\s+/);
      if (!targetArg)
        return player.session.sendLine("Usage: transfer <player> [roomId]");

      const target = findOnlinePlayer(world, targetArg);
      if (!target) return player.session.sendLine("Player not found online.");

      const destId = roomArg ? Number.parseInt(roomArg, 10) : player.roomId;
      const destRoom = world.rooms.get(destId);
      if (!destRoom)
        return player.session.sendLine(`Room #${destId} does not exist.`);

      const oldRoom = world.rooms.get(target.roomId);
      oldRoom?.players.delete(target.characterId);
      oldRoom?.broadcast(
        `${target.name} disappears in a flash of divine light!`,
        target.characterId,
      );

      target.targetId = undefined;
      target.roomId = destRoom.id;
      destRoom.players.set(target.characterId, target);
      destRoom.broadcast(
        `${target.name} arrives in a flash of divine light!`,
        target.characterId,
      );

      target.session.sendLine("\r\n{YYou have been summoned by the gods!{x");
      registry.handleLook(target, world);
      player.session.sendLine(
        `{GTransferred ${target.name} to Room #${destRoom.id}.${"{x"}`,
      );
    },
    ["trans"],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "restore",
    (player, args, world) => {
      if (!isStaff(player)) return;
      const targetArg = args.trim().toLowerCase();
      if (!targetArg)
        return player.session.sendLine("Usage: restore <player|all>");

      const targets =
        targetArg === "all"
          ? Array.from(world.players.values())
          : [findOnlinePlayer(world, targetArg)].filter((p): p is LivePlayer =>
              Boolean(p),
            );

      if (targets.length === 0)
        return player.session.sendLine("Player not found online.");

      for (const t of targets) {
        t.hp = ItemStats.getEffectiveMaxHp(t);
        t.mana = ItemStats.getEffectiveMaxMana(t);
        t.moves = t.maxMoves;
        t.session.sendLine(
          "\r\n{WWarm divine energy washes over you, restoring all vitals!{x",
        );
      }
      player.session.sendLine(
        `{GRestored ${targets.length === 1 ? targets[0].name : "all online players"}.{x`,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );
  registry.register(
    "slay",
    (player, args, world) => {
      if (!isAdmin(player)) return;
      if (!args) return player.session.sendLine("Slay whom?");

      const room = world.rooms.get(player.roomId);
      if (!room) return;
      const kw = args.trim().toLowerCase();

      const targetMob = Array.from(room.mobs.values()).find((m) =>
        m.keywords
          .toLowerCase()
          .split(/\s+/)
          .some((k) => k.startsWith(kw)),
      );
      if (targetMob) {
        player.session.sendLine(
          `{RYou obliterate ${targetMob.shortDesc} with a gesture!{x`,
        );
        CombatManager.handleMobDeath(player, targetMob, room, world);
        return;
      }

      const targetPlayer = Array.from(room.players.values()).find(
        (p) =>
          p.name.toLowerCase().startsWith(kw) &&
          p.characterId !== player.characterId,
      );
      if (targetPlayer) {
        targetPlayer.targetId = undefined;
        targetPlayer.hp = 1;
        room.players.delete(targetPlayer.characterId);
        const recall = world.rooms.get(1) ?? room;
        targetPlayer.roomId = recall.id;
        recall.players.set(targetPlayer.characterId, targetPlayer);
        targetPlayer.session.sendLine(
          `\r\n{R${player.name} strikes you down with a bolt of divine wrath!{x`,
        );
        player.session.sendLine(
          `{RYou slay ${targetPlayer.name} in cold blood.{x`,
        );
        return;
      }

      player.session.sendLine("They aren't here.");
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "purge",
    (player, args, world) => {
      if (!isStaff(player)) return;
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const kw = args.trim().toLowerCase();

      // 1. Targeted purge: `purge <keyword>` removes the first matching mob or floor item
      if (kw) {
        const targetMob = Array.from(room.mobs.values()).find((m) =>
          m.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(kw)),
        );

        if (targetMob) {
          for (const p of room.players.values()) {
            if (p.targetId === targetMob.instanceId) p.targetId = undefined;
          }
          AffectManager.clearMobAffects(targetMob.instanceId);
          room.mobs.delete(targetMob.instanceId);
          player.session.sendLine(
            `{YYou disintegrate ${targetMob.shortDesc} into nothingness.{x`,
          );
          room.broadcast(
            `${player.name} gestures sharply, and ${targetMob.shortDesc} vanishes in a puff of smoke!`,
            player.characterId,
          );
          return;
        }

        const itemIdx = room.items.findIndex((i) =>
          i.keywords
            .toLowerCase()
            .split(/\s+/)
            .some((k) => k.startsWith(kw)),
        );

        if (itemIdx !== -1) {
          const [removedItem] = room.items.splice(itemIdx, 1);
          player.session.sendLine(
            `{YYou disintegrate ${removedItem.shortDesc} into nothingness.{x`,
          );
          room.broadcast(
            `${player.name} gestures sharply, and ${removedItem.shortDesc} vanishes in a puff of smoke!`,
            player.characterId,
          );
          return;
        }

        player.session.sendLine(
          `No mob or floor item matching '${args.trim()}' found in this room.`,
        );
        return;
      }

      // 2. Room-wide purge: `purge` with no arguments removes all mobs and floor items
      const mobCount = room.mobs.size;
      const itemCount = room.items.length;

      for (const mob of room.mobs.values()) {
        AffectManager.clearMobAffects(mob.instanceId);
      }
      for (const p of room.players.values()) {
        p.targetId = undefined;
      }

      room.mobs.clear();
      room.items.length = 0;

      player.session.sendLine(
        `{YPurged ${mobCount} mob(s) and ${itemCount} item(s) from the room.{x`,
      );
      room.broadcast(
        `${player.name} waves a hand, purging all creatures and objects from the area!`,
        player.characterId,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );
  registry.register(
    "peace",
    (player, _args, world) => {
      if (!isStaff(player)) return;
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      for (const p of room.players.values()) p.targetId = undefined;
      for (const m of room.mobs.values()) m.targetId = undefined;

      player.session.sendLine(
        "{GPeace washes over the room. All fighting stops.{x",
      );
      room.broadcast(
        `${player.name} raises a hand, bringing all combat to an immediate halt.`,
        player.characterId,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "givegold",
    (player, args, world) => {
      if (!isAdmin(player)) return;
      const [targetArg, amtArg] = args.trim().split(/\s+/);
      const amount = Number.parseInt(amtArg, 10);
      if (!targetArg || Number.isNaN(amount)) {
        return player.session.sendLine("Usage: givegold <player> <amount>");
      }

      const target = findOnlinePlayer(world, targetArg);
      if (!target) return player.session.sendLine("Player not found online.");

      target.gold = Math.max(0, target.gold + amount);
      player.session.sendLine(
        `{GAdjusted ${target.name}'s gold by ${amount} (Total: ${target.gold}).{x`,
      );
      target.session.sendLine(
        `{YAn administrator granted you ${amount} gold.{x`,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "setstat",
    async (player, args, world) => {
      if (!isAdmin(player)) return;
      const [targetArg, statArg, valArg] = args.trim().split(/\s+/);
      const val = Number.parseInt(valArg, 10);
      const stat = statArg?.toLowerCase();

      if (!targetArg || !stat || Number.isNaN(val)) {
        return player.session.sendLine(
          "Usage: setstat <player> <str|dex|con|int|wis|hp|mana|moves> <value>",
        );
      }

      const target = findOnlinePlayer(world, targetArg);
      if (!target) return player.session.sendLine("Player not found online.");

      if (
        stat === "str" ||
        stat === "dex" ||
        stat === "con" ||
        stat === "int" ||
        stat === "wis"
      ) {
        target.stats[stat] = Math.max(1, val);
        await db
          .update(characters)
          .set({ stats: target.stats })
          .where(eq(characters.id, target.characterId));
      } else if (stat === "hp") {
        target.maxHp = Math.max(1, val);
        target.hp = target.maxHp;
      } else if (stat === "mana") {
        target.maxMana = Math.max(0, val);
        target.mana = target.maxMana;
      } else if (stat === "moves") {
        target.maxMoves = Math.max(10, val);
        target.moves = target.maxMoves;
      } else {
        return player.session.sendLine(
          "Valid stats: str, dex, con, int, wis, hp, mana, moves",
        );
      }

      player.session.sendLine(
        `{GSet ${target.name}'s ${stat.toUpperCase()} to ${val}.{x`,
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  // --- 3. SERVER OPS & STAFF CHAT ---
  registry.register(
    "wiznet",
    (player, args, world) => {
      if (!isStaff(player)) return;
      if (!args) return player.session.sendLine("Say what on Wiznet?");

      for (const p of world.players.values()) {
        if (p.role === "BUILDER" || p.role === "ADMIN") {
          p.session.sendLine(`\r\n{M[Wiznet] ${player.name}: ${args}{x`);
        }
      }
    },
    ["wiz", ":"],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "announce",
    (player, args, world) => {
      if (!isAdmin(player)) return;
      if (!args) return player.session.sendLine("Announce what?");

      for (const p of world.players.values()) {
        p.session.sendLine(`\r\n{Y[ANNOUNCEMENT] ${args}{x`, true);
      }
    },
    ["echoall"],
    { category: "OLC / Admin", builderOnly: true },
  );
  registry.register(
    "reloadworld",
    async (player, _args, world) => {
      if (!isAdmin(player)) return;
      await world.loadFromDatabase();
      player.session.sendLine(
        "{GAll zones, rooms, prototypes, quests, and recipes reloaded from PostgreSQL.{x",
      );
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );
  registry.register(
    "godmode",
    (player) => {
      if (!isStaff(player)) return;
      const currentlyImmortal = player.flags["godmode"] !== false;
      const nextState = !currentlyImmortal;
      player.flags["godmode"] = nextState;

      player.session.sendLine(
        nextState
          ? "{G[Godmode] Immortality ENABLED — you cannot be slain.{x"
          : "{Y[Godmode] Immortality DISABLED — you can now take fatal damage for testing.{x",
      );
    },
    ["immortal", "nohassle"],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "feature",
    async (player, args) => {
      if (!isAdmin(player)) return;
      const [keyArg, stateArg] = args.trim().split(/\s+/);

      if (!keyArg) {
        player.session.sendLine(
          "\r\n{Y=== Server Feature Flags (Emergency Kill-Switches) ==={x",
        );
        for (const f of FeatureFlags.getAll()) {
          const badge = f.envForcedOff
            ? "{R[ENV OFF]{x"
            : f.enabled
              ? "{G[ON ]{x"
              : "{R[OFF]{x";
          player.session.sendLine(
            `  ${badge} {W${f.key.padEnd(15)}{x - ${f.description}`,
          );
        }
        player.session.sendLine(
          "\r\nUsage: `feature <KEY> <on|off>` (or set `DISABLE_<KEY>=true` in .env)",
        );
        return;
      }

      const key = keyArg.toUpperCase() as FeatureKey;
      if (!(key in FEATURE_CATALOG)) {
        player.session.sendLine(
          `{RUnknown feature '${keyArg}'. Type 'feature' to list all keys.{x`,
        );
        return;
      }

      const mode = stateArg?.toLowerCase();
      const nextState =
        mode === "on" || mode === "true" || mode === "1"
          ? true
          : mode === "off" || mode === "false" || mode === "0"
            ? false
            : !FeatureFlags.isEnabled(key);

      await FeatureFlags.setEnabled(key, nextState, player.name);
      player.session.sendLine(
        nextState
          ? `{G[Feature] ${key} is now ENABLED.{x`
          : `{R[Feature] ${key} is now DISABLED (Emergency Kill-Switch Active).{x`,
      );
    },
    ["features", "killswitch"],
    { category: "OLC / Admin", builderOnly: true },
  );
  const saveAllAndClosePool = async (
    world: import("../world/World.js").World,
    banner: string,
  ) => {
    for (const p of world.players.values()) {
      p.session.sendLine(banner);
      await PlayerPersistence.savePlayer(p);
      p.session.disconnect();
    }
    await pool.end();
  };

  registry.register(
    "shutdown",
    async (player, _args, world) => {
      if (!isAdmin(player)) return;
      player.session.sendLine(
        "{RSaving all players and shutting down the server...{x",
      );

      await saveAllAndClosePool(
        world,
        "\r\n{R[SERVER] The realm is shutting down for maintenance. Your progress has been saved.{x",
      );

      // If launched under a watcher (e.g. `npm run dev:watch`), signal parent watcher to exit too
      if (process.ppid && process.ppid > 1) {
        try {
          process.kill(process.ppid, "SIGINT");
        } catch {
          // Ignore if parent process is a shell/terminal that ignores SIGINT
        }
      }
      process.exit(0);
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );

  registry.register(
    "reboot",
    async (player, _args, world) => {
      if (!isAdmin(player)) return;
      player.session.sendLine(
        "{YSaving all players and rebooting the server...{x",
      );

      await saveAllAndClosePool(
        world,
        "\r\n{Y[SERVER] The realm is rebooting! Reconnect in a few seconds. Your progress has been saved.{x",
      );
      process.exit(0);
    },
    [],
    { category: "OLC / Admin", builderOnly: true },
  );
}
