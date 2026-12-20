import { randomUUID } from "node:crypto";
import type http from "node:http";
import { and, eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  itemTemplates,
  mobTemplates,
  roomSpawns,
  roomTemplates,
  scripts,
  zones,
} from "../db/schema.js";
import {
  ScriptRunner,
  type ScriptTriggerType,
} from "../engine/ScriptRunner.js";
import { Room } from "../world/Room.js";
import type { World } from "../world/World.js";
import {
  authenticateStaffAccount,
  readJsonBody,
  sendJson,
} from "./AdminApiHandler.js";

async function authenticateStaff(req: http.IncomingMessage): Promise<boolean> {
  return (await authenticateStaffAccount(req, ["BUILDER", "ADMIN"])) !== null;
}

export class BuilderApiHandler {
  constructor(private world: World) {}

  public async handle(
    req: http.IncomingMessage,
    res: http.ServerResponse,
  ): Promise<boolean> {
    const url = req.url ?? "";
    if (!url.startsWith("/api/builder")) return false;

    const authorized = await authenticateStaff(req);
    if (!authorized) {
      sendJson(res, 401, {
        error: "Unauthorized: BUILDER or ADMIN credentials required.",
      });
      return true;
    }

    if (req.method === "GET" && url === "/api/builder/world") {
      sendJson(res, 200, {
        zones: Array.from(this.world.zones.values()),
        rooms: Array.from(this.world.rooms.values()).map((r) => ({
          id: r.id,
          zoneId: r.zoneId,
          title: r.title,
          description: r.description,
          exits: r.exits,
          flags: r.flags,
          liveMobs: Array.from(r.mobs.values()).map((m) => ({
            instanceId: m.instanceId,
            templateId: m.templateId,
            shortDesc: m.shortDesc,
            level: m.level,
          })),
          liveItems: r.items.map((i) => ({
            templateId: i.templateId,
            shortDesc: i.shortDesc,
          })),
          spawns: Array.from(this.world.roomSpawns.values()).filter(
            (sp) => sp.roomId === r.id,
          ),
        })),
        mobs: Array.from(this.world.mobPrototypes.values()),
        items: Array.from(this.world.itemPrototypes.values()),
      });
      return true;
    }

    if (req.method === "POST" && url === "/api/builder/rooms") {
      const body = await readJsonBody(req);
      const zoneId = Number(body.zoneId) || 1;
      const [created] = await db
        .insert(roomTemplates)
        .values({
          zoneId,
          title: String(body.title ?? "{WNew Room{x"),
          description: String(body.description ?? "A newly sculpted chamber."),
          exits: (body.exits as Room["exits"]) ?? {},
          flags: Array.isArray(body.flags) ? (body.flags as string[]) : [],
        })
        .returning();

      const liveRoom = new Room(created);
      this.world.rooms.set(liveRoom.id, liveRoom);
      sendJson(res, 201, created);
      return true;
    }

    const roomMatch = /^\/api\/builder\/rooms\/(\d+)$/.exec(url);
    if (roomMatch && req.method === "PUT") {
      const roomId = Number.parseInt(roomMatch[1], 10);
      const liveRoom = this.world.rooms.get(roomId);
      if (!liveRoom) {
        sendJson(res, 404, { error: "Room not found" });
        return true;
      }

      const body = await readJsonBody(req);
      if (typeof body.title === "string") liveRoom.title = body.title;
      if (typeof body.description === "string")
        liveRoom.description = body.description;
      if (Array.isArray(body.flags)) liveRoom.flags = body.flags as string[];
      if (body.exits && typeof body.exits === "object") {
        liveRoom.exits = body.exits as Room["exits"];
      }

      await db
        .update(roomTemplates)
        .set({
          title: liveRoom.title,
          description: liveRoom.description,
          exits: liveRoom.exits,
          flags: liveRoom.flags,
        })
        .where(eq(roomTemplates.id, roomId));

      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === "POST" && url === "/api/builder/zones") {
      const body = await readJsonBody(req);
      const [created] = await db
        .insert(zones)
        .values({
          name: String(body.name ?? "New Visual Zone"),
          minLevel: Number(body.minLevel) || 1,
          maxLevel: Number(body.maxLevel) || 50,
          resetIntervalMinutes: Number(body.resetIntervalMinutes) || 15,
        })
        .returning();
      this.world.zones.set(created.id, created);
      sendJson(res, 201, created);
      return true;
    }

    // Create a new mob template (optionally assigned to spawnRoomId)
    if (req.method === "POST" && url === "/api/builder/mobs") {
      const body = await readJsonBody(req);
      const targetSpawnRoomId = body.spawnRoomId
        ? Number(body.spawnRoomId)
        : null;
      const [created] = await db
        .insert(mobTemplates)
        .values({
          zoneId: Number(body.zoneId) || 1,
          keywords: String(body.keywords || "new mob"),
          shortDesc: String(body.shortDesc || "a newly created mob"),
          longDesc: String(body.longDesc || "A newly created mob stands here."),
          level: Math.max(1, Number(body.level) || 1),
          maxHp: Math.max(10, Number(body.maxHp) || 50),
          damageDice: String(body.damageDice || "1d6+1"),
          expReward: Math.max(0, Number(body.expReward) || 25),
          goldReward: Math.max(0, Number(body.goldReward) || 5),
          aiFlags: Array.isArray(body.aiFlags)
            ? (body.aiFlags as string[])
            : ["SENTINEL"],
        })
        .returning();

      this.world.mobPrototypes.set(created.id, created);
      if (targetSpawnRoomId && this.world.rooms.has(targetSpawnRoomId)) {
        const [spawnRow] = await db
          .insert(roomSpawns)
          .values({
            roomId: targetSpawnRoomId,
            kind: "MOB",
            templateId: created.id,
            maxRoom: 1,
            maxWorld: null,
          })
          .returning();
        this.world.roomSpawns.set(spawnRow.id, spawnRow);
        this.world.rebuildSpawnIndex();
        this.world.resetZone(created.zoneId);
      }
      sendJson(res, 201, created);
      return true;
    }

    // Assign an existing mob prototype's spawnRoomId & spawn a live instance in that room
    const roomMobMatch = /^\/api\/builder\/rooms\/(\d+)\/mobs$/.exec(url);
    if (roomMobMatch && req.method === "POST") {
      const roomId = Number.parseInt(roomMobMatch[1], 10);
      const room = this.world.rooms.get(roomId);
      const body = await readJsonBody(req);
      const mobId = Number(body.mobTemplateId);
      const proto = this.world.mobPrototypes.get(mobId);

      if (!room || !proto) {
        sendJson(res, 404, { error: "Room or Mob prototype not found" });
        return true;
      }

      if (body.setSpawn !== false) {
        const [spawnRow] = await db
          .insert(roomSpawns)
          .values({
            roomId,
            kind: "MOB",
            templateId: mobId,
            maxRoom: 1,
            maxWorld: null,
          })
          .returning();
        this.world.roomSpawns.set(spawnRow.id, spawnRow);
        this.world.rebuildSpawnIndex();
      }

      const instanceId = randomUUID();
      room.mobs.set(instanceId, {
        instanceId,
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        level: proto.level,
        hp: proto.maxHp,
        maxHp: proto.maxHp,
        damageDice: proto.damageDice,
        expReward: proto.expReward,
        goldReward: proto.goldReward,
        aiFlags: [...proto.aiFlags],
        roomId: room.id,
      });

      sendJson(res, 200, { ok: true, mob: proto });
      return true;
    }

    // Create a new item template
    if (req.method === "POST" && url === "/api/builder/items") {
      const body = await readJsonBody(req);
      const [created] = await db
        .insert(itemTemplates)
        .values({
          zoneId: Number(body.zoneId) || 1,
          keywords: String(body.keywords || "new item"),
          shortDesc: String(body.shortDesc || "a newly forged item"),
          longDesc: String(body.longDesc || "A newly forged item lies here."),
          itemType:
            (body.itemType as
              | "WEAPON"
              | "ARMOR"
              | "CONSUMABLE"
              | "CONTAINER"
              | "KEY"
              | "MISC") || "MISC",
          wearSlot: body.wearSlot ? String(body.wearSlot) : null,
          properties: (body.properties as Record<string, unknown>) ?? {
            value: 10,
          },
        })
        .returning();

      this.world.itemPrototypes.set(created.id, created);
      sendJson(res, 201, created);
      return true;
    }

    // Place a live item instance onto a room's floor
    const roomItemMatch = /^\/api\/builder\/rooms\/(\d+)\/items$/.exec(url);
    if (roomItemMatch && req.method === "POST") {
      const roomId = Number.parseInt(roomItemMatch[1], 10);
      const room = this.world.rooms.get(roomId);
      const body = await readJsonBody(req);
      const itemId = Number(body.itemTemplateId);
      const proto = this.world.itemPrototypes.get(itemId);

      if (!room || !proto) {
        sendJson(res, 404, { error: "Room or Item prototype not found" });
        return true;
      }

      room.items.push({
        templateId: proto.id,
        keywords: proto.keywords,
        shortDesc: proto.shortDesc,
        longDesc: proto.longDesc,
        itemType: proto.itemType,
        wearSlot: proto.wearSlot,
        properties: { ...proto.properties },
      });

      sendJson(res, 200, { ok: true });
      return true;
    }
    // List all scripts
    if (req.method === "GET" && url === "/api/builder/scripts") {
      const allScripts = await db.select().from(scripts);
      sendJson(res, 200, allScripts);
      return true;
    }

    // Create a new script
    if (req.method === "POST" && url === "/api/builder/scripts") {
      const body = await readJsonBody(req);
      const [created] = await db
        .insert(scripts)
        .values({
          name: String(body.name || "New Builder Script"),
          trigger: ((body.trigger as string) ||
            "ON_COMMAND") as ScriptTriggerType,
          targetType: ((body.targetType as string) || "MOB") as
            | "ROOM"
            | "MOB"
            | "ITEM",
          targetTemplateId: Number(body.targetTemplateId) || 1,
          condition: body.condition ? String(body.condition) : null,
          code: String(
            body.code || 'ctx.say("Hello, " + ctx.playerName + "!");',
          ),
          isActive: body.isActive !== false,
        })
        .returning();

      if (created.isActive) {
        this.world.activeScripts.push(created);
      }
      ScriptRunner.invalidateScriptIndex();
      sendJson(res, 201, created);
      return true;
    }

    // Update or delete an existing script
    const scriptIdMatch = /^\/api\/builder\/scripts\/(\d+)$/.exec(url);
    if (scriptIdMatch) {
      const scriptId = Number.parseInt(scriptIdMatch[1], 10);
      if (req.method === "PUT") {
        const body = await readJsonBody(req);
        const [updated] = await db
          .update(scripts)
          .set({
            name: String(body.name || "Untitled Script"),
            trigger: ((body.trigger as string) ||
              "ON_COMMAND") as ScriptTriggerType,
            targetType: ((body.targetType as string) || "MOB") as
              | "ROOM"
              | "MOB"
              | "ITEM",
            targetTemplateId: Number(body.targetTemplateId) || 1,
            condition: body.condition ? String(body.condition) : null,
            code: String(body.code ?? ""),
            isActive: Boolean(body.isActive),
          })
          .where(eq(scripts.id, scriptId))
          .returning();

        if (!updated) {
          sendJson(res, 404, { error: "Script not found" });
          return true;
        }
        const idx = this.world.activeScripts.findIndex(
          (s) => s.id === scriptId,
        );
        if (updated.isActive) {
          if (idx >= 0) this.world.activeScripts[idx] = updated;
          else this.world.activeScripts.push(updated);
        } else if (idx >= 0) {
          this.world.activeScripts.splice(idx, 1);
        }
        ScriptRunner.invalidateScriptIndex();
        sendJson(res, 200, updated);
        return true;
      }

      if (req.method === "DELETE") {
        await db.delete(scripts).where(eq(scripts.id, scriptId));
        this.world.activeScripts = this.world.activeScripts.filter(
          (s) => s.id !== scriptId,
        );
        ScriptRunner.invalidateScriptIndex();
        sendJson(res, 200, { ok: true });
        return true;
      }
    }
    // Update an existing mob prototype & sync live instances in world
    const mobIdMatch = /^\/api\/builder\/mobs\/(\d+)$/.exec(url);
    if (mobIdMatch && req.method === "PUT") {
      const mobId = Number.parseInt(mobIdMatch[1], 10);
      const existing = this.world.mobPrototypes.get(mobId);
      if (!existing) {
        sendJson(res, 404, { error: "Mob prototype not found" });
        return true;
      }
      const body = await readJsonBody(req);
      const [updated] = await db
        .update(mobTemplates)
        .set({
          keywords:
            typeof body.keywords === "string"
              ? body.keywords
              : existing.keywords,
          shortDesc:
            typeof body.shortDesc === "string"
              ? body.shortDesc
              : existing.shortDesc,
          longDesc:
            typeof body.longDesc === "string"
              ? body.longDesc
              : existing.longDesc,
          level:
            body.level !== undefined
              ? Math.max(1, Number(body.level) || 1)
              : existing.level,
          maxHp:
            body.maxHp !== undefined
              ? Math.max(10, Number(body.maxHp) || 50)
              : existing.maxHp,
          damageDice:
            typeof body.damageDice === "string"
              ? body.damageDice
              : existing.damageDice,
          aiFlags: Array.isArray(body.aiFlags)
            ? (body.aiFlags as string[])
            : existing.aiFlags,
        })
        .where(eq(mobTemplates.id, mobId))
        .returning();

      this.world.mobPrototypes.set(mobId, updated);
      for (const r of this.world.rooms.values()) {
        for (const m of r.mobs.values()) {
          if (m.templateId === mobId) {
            m.keywords = updated.keywords;
            m.shortDesc = updated.shortDesc;
            m.longDesc = updated.longDesc;
            m.level = updated.level;
            m.maxHp = updated.maxHp;
            m.hp = Math.min(m.hp, updated.maxHp);
            m.damageDice = updated.damageDice;
            m.aiFlags = [...updated.aiFlags];
          }
        }
      }
      sendJson(res, 200, updated);
      return true;
    }

    // Remove a live mob instance & its matching roomSpawn entry
    const delRoomMobMatch =
      /^\/api\/builder\/rooms\/(\d+)\/mobs\/([^/]+)$/.exec(url);
    if (delRoomMobMatch && req.method === "DELETE") {
      const roomId = Number.parseInt(delRoomMobMatch[1], 10);
      const instanceId = decodeURIComponent(delRoomMobMatch[2]);
      const room = this.world.rooms.get(roomId);
      if (!room) {
        sendJson(res, 404, { error: "Room not found" });
        return true;
      }
      const targetMob = room.mobs.get(instanceId);
      room.mobs.delete(instanceId);

      if (targetMob) {
        const matchingSpawn = Array.from(this.world.roomSpawns.values()).find(
          (sp) =>
            sp.roomId === roomId &&
            sp.kind === "MOB" &&
            sp.templateId === targetMob.templateId,
        );
        if (matchingSpawn) {
          await db
            .delete(roomSpawns)
            .where(
              and(
                eq(roomSpawns.id, matchingSpawn.id),
                eq(roomSpawns.roomId, roomId),
              ),
            );
          this.world.roomSpawns.delete(matchingSpawn.id);
          this.world.rebuildSpawnIndex();
        }
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    // Update an existing item prototype & sync live ground items
    const itemIdMatch = /^\/api\/builder\/items\/(\d+)$/.exec(url);
    if (itemIdMatch && req.method === "PUT") {
      const itemId = Number.parseInt(itemIdMatch[1], 10);
      const existing = this.world.itemPrototypes.get(itemId);
      if (!existing) {
        sendJson(res, 404, { error: "Item prototype not found" });
        return true;
      }
      const body = await readJsonBody(req);
      const [updated] = await db
        .update(itemTemplates)
        .set({
          keywords:
            typeof body.keywords === "string"
              ? body.keywords
              : existing.keywords,
          shortDesc:
            typeof body.shortDesc === "string"
              ? body.shortDesc
              : existing.shortDesc,
          longDesc:
            typeof body.longDesc === "string"
              ? body.longDesc
              : existing.longDesc,
          itemType:
            (body.itemType as
              | "WEAPON"
              | "ARMOR"
              | "CONSUMABLE"
              | "CONTAINER"
              | "KEY"
              | "MISC") || existing.itemType,
          wearSlot:
            body.wearSlot !== undefined
              ? body.wearSlot
                ? String(body.wearSlot)
                : null
              : existing.wearSlot,
          properties:
            body.properties && typeof body.properties === "object"
              ? (body.properties as Record<string, unknown>)
              : existing.properties,
        })
        .where(eq(itemTemplates.id, itemId))
        .returning();

      this.world.itemPrototypes.set(itemId, updated);
      for (const r of this.world.rooms.values()) {
        for (const it of r.items) {
          if (it.templateId === itemId) {
            it.keywords = updated.keywords;
            it.shortDesc = updated.shortDesc;
            it.longDesc = updated.longDesc;
            it.itemType = updated.itemType;
            it.wearSlot = updated.wearSlot;
            it.properties = { ...updated.properties };
          }
        }
      }
      sendJson(res, 200, updated);
      return true;
    }

    // Remove a ground item from a room by index
    const delRoomItemMatch =
      /^\/api\/builder\/rooms\/(\d+)\/items\/(\d+)$/.exec(url);
    if (delRoomItemMatch && req.method === "DELETE") {
      const roomId = Number.parseInt(delRoomItemMatch[1], 10);
      const idx = Number.parseInt(delRoomItemMatch[2], 10);
      const room = this.world.rooms.get(roomId);
      if (!room || idx < 0 || idx >= room.items.length) {
        sendJson(res, 404, { error: "Room or ground item not found" });
        return true;
      }
      room.items.splice(idx, 1);
      sendJson(res, 200, { ok: true });
      return true;
    }
    // Update or delete a roomSpawn rule (`maxRoom`, `maxWorld`, `loadChance`, `mobLoads`)
    const spawnIdMatch = /^\/api\/builder\/spawns\/(\d+)$/.exec(url);
    if (spawnIdMatch) {
      const spawnId = Number.parseInt(spawnIdMatch[1], 10);
      const existing = this.world.roomSpawns.get(spawnId);
      if (!existing) {
        sendJson(res, 404, { error: "Room spawn record not found" });
        return true;
      }

      if (req.method === "PUT") {
        const body = await readJsonBody(req);
        const maxRoom = Math.max(1, Number(body.maxRoom) || 1);
        const maxWorld =
          body.maxWorld === null ||
          body.maxWorld === "" ||
          body.maxWorld === undefined
            ? null
            : Math.max(1, Number(body.maxWorld) || 1);
        const loadChance = Math.max(
          1,
          Math.min(100, Number(body.loadChance) || 100),
        );
        const mobLoads = Array.isArray(body.mobLoads)
          ? (body.mobLoads as Array<{
              itemTemplateId: number;
              location: "EQUIP" | "INVENTORY";
              loadChance: number;
            }>)
          : existing.mobLoads;

        const [updated] = await db
          .update(roomSpawns)
          .set({ maxRoom, maxWorld, loadChance, mobLoads })
          .where(eq(roomSpawns.id, spawnId))
          .returning();

        this.world.roomSpawns.set(spawnId, updated);
        this.world.rebuildSpawnIndex();
        if (body.respawnNow) {
          const room = this.world.rooms.get(updated.roomId);
          if (room) {
            for (const [instId, m] of room.mobs.entries()) {
              if (m.templateId === updated.templateId) room.mobs.delete(instId);
            }
            this.world.resetZone(room.zoneId);
          }
        }
        sendJson(res, 200, updated);
        return true;
      }

      if (req.method === "DELETE") {
        await db.delete(roomSpawns).where(eq(roomSpawns.id, spawnId));
        this.world.roomSpawns.delete(spawnId);
        this.world.rebuildSpawnIndex();
        const room = this.world.rooms.get(existing.roomId);
        if (room && existing.kind === "MOB") {
          for (const [instId, m] of room.mobs.entries()) {
            if (m.templateId === existing.templateId) {
              room.mobs.delete(instId);
              break;
            }
          }
        }
        sendJson(res, 200, { ok: true });
        return true;
      }
    }

    sendJson(res, 404, { error: "Unknown builder endpoint" });
    return true;
  }
}
