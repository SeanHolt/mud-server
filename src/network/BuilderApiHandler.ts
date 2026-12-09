import http from 'node:http';
import { scryptSync, timingSafeEqual } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { accounts, zones, roomTemplates, mobTemplates, itemTemplates } from '../db/schema.js';
import { Room } from '../world/Room.js';
import { World } from '../world/World.js';

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = scryptSync(password, salt, 64);
  return timingSafeEqual(Buffer.from(key, 'hex'), derived);
}

async function authenticateStaff(req: http.IncomingMessage): Promise<boolean> {
  const authHeader = req.headers['authorization'] ?? '';
  if (!authHeader.startsWith('Basic ')) return false;
  const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
  const sep = decoded.indexOf(':');
  if (sep === -1) return false;

  const username = decoded.slice(0, sep).toLowerCase();
  const password = decoded.slice(sep + 1);
  const [acc] = await db.select().from(accounts).where(eq(accounts.username, username));
  if (!acc || acc.isBanned) return false;
  if (acc.role !== 'BUILDER' && acc.role !== 'ADMIN') return false;
  return verifyPassword(password, acc.passwordHash);
}

function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      try {
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

export class BuilderApiHandler {
  constructor(private world: World) {}

  public async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
    const url = req.url ?? '';
    if (!url.startsWith('/api/builder')) return false;

    const authorized = await authenticateStaff(req);
    if (!authorized) {
      sendJson(res, 401, { error: 'Unauthorized: BUILDER or ADMIN credentials required.' });
      return true;
    }

    if (req.method === 'GET' && url === '/api/builder/world') {
      sendJson(res, 200, {
        zones: Array.from(this.world.zones.values()),
        rooms: Array.from(this.world.rooms.values()).map((r) => ({
          id: r.id,
          zoneId: r.zoneId,
          title: r.title,
          description: r.description,
          exits: r.exits,
          flags: r.flags,
        })),
        mobs: Array.from(this.world.mobPrototypes.values()),
        items: Array.from(this.world.itemPrototypes.values()),
      });
      return true;
    }

    if (req.method === 'POST' && url === '/api/builder/rooms') {
      const body = await readJsonBody(req);
      const zoneId = Number(body.zoneId) || 1;
      const [created] = await db.insert(roomTemplates).values({
        zoneId,
        title: String(body.title ?? '{WNew Room{x'),
        description: String(body.description ?? 'A newly sculpted chamber.'),
        exits: (body.exits as Room['exits']) ?? {},
        flags: Array.isArray(body.flags) ? (body.flags as string[]) : [],
      }).returning();

      const liveRoom = new Room(created);
      this.world.rooms.set(liveRoom.id, liveRoom);
      sendJson(res, 201, created);
      return true;
    }

    const roomMatch = /^\/api\/builder\/rooms\/(\d+)$/.exec(url);
    if (roomMatch && req.method === 'PUT') {
      const roomId = Number.parseInt(roomMatch[1], 10);
      const liveRoom = this.world.rooms.get(roomId);
      if (!liveRoom) {
        sendJson(res, 404, { error: 'Room not found' });
        return true;
      }

      const body = await readJsonBody(req);
      if (typeof body.title === 'string') liveRoom.title = body.title;
      if (typeof body.description === 'string') liveRoom.description = body.description;
      if (Array.isArray(body.flags)) liveRoom.flags = body.flags as string[];
      if (body.exits && typeof body.exits === 'object') {
        liveRoom.exits = body.exits as Room['exits'];
      }

      await db.update(roomTemplates).set({
        title: liveRoom.title,
        description: liveRoom.description,
        exits: liveRoom.exits,
        flags: liveRoom.flags,
      }).where(eq(roomTemplates.id, roomId));

      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'POST' && url === '/api/builder/zones') {
      const body = await readJsonBody(req);
      const [created] = await db.insert(zones).values({
        name: String(body.name ?? 'New Visual Zone'),
        minLevel: Number(body.minLevel) || 1,
        maxLevel: Number(body.maxLevel) || 50,
        resetIntervalMinutes: Number(body.resetIntervalMinutes) || 15,
      }).returning();
      this.world.zones.set(created.id, created);
      sendJson(res, 201, created);
      return true;
    }

    sendJson(res, 404, { error: 'Unknown builder endpoint' });
    return true;
  }
}
