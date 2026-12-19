import { randomUUID } from "node:crypto";
import type http from "node:http";
import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import {
  itemTemplates,
  mobTemplates,
  roomSpawns,
  roomTemplates,
  scripts,
  zones,
} from "../db/schema.js";
import type { ScriptTriggerType } from "../engine/ScriptRunner.js";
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
            templateId: m.templateId,
            shortDesc: m.shortDesc,
            level: m.level,
          })),
          liveItems: r.items.map((i) => ({
            templateId: i.templateId,
            shortDesc: i.shortDesc,
          })),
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
        sendJson(res, 200, updated);
        return true;
      }

      if (req.method === "DELETE") {
        await db.delete(scripts).where(eq(scripts.id, scriptId));
        this.world.activeScripts = this.world.activeScripts.filter(
          (s) => s.id !== scriptId,
        );
        sendJson(res, 200, { ok: true });
        return true;
      }
    }

    sendJson(res, 404, { error: "Unknown builder endpoint" });
    return true;
  }
}
