import { scryptSync, timingSafeEqual } from 'node:crypto';
import type http from 'node:http';
import { desc, eq } from 'drizzle-orm';
import { AuditLogger } from '../db/AuditLogger.js';
import { db } from '../db/index.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { accounts } from '../db/schema.js';
import { FeatureFlags } from '../engine/FeatureFlags.js';
import { ItemStats } from '../world/ItemStats.js';
import type { World } from '../world/World.js';

function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = scryptSync(password, salt, 64);
  return timingSafeEqual(Buffer.from(key, 'hex'), derived);
}

export async function authenticateStaffAccount(
  req: http.IncomingMessage,
  allowedRoles: ReadonlyArray<'BUILDER' | 'ADMIN'>,
): Promise<string | null> {
  const authHeader = req.headers['authorization'] ?? '';
  if (!authHeader.startsWith('Basic ')) return null;
  const decoded = Buffer.from(authHeader.slice(6), 'base64').toString('utf8');
  const sep = decoded.indexOf(':');
  if (sep === -1) return null;

  const username = decoded.slice(0, sep).toLowerCase();
  const password = decoded.slice(sep + 1);
  const [acc] = await db.select().from(accounts).where(eq(accounts.username, username));
  if (!acc || acc.isBanned || !allowedRoles.includes(acc.role as 'BUILDER' | 'ADMIN')) return null;
  return verifyPassword(password, acc.passwordHash) ? acc.username : null;
}

export function readJsonBody(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    let raw = '';
    req.on('data', (chunk) => {
      raw += chunk;
    });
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

export function sendJson(res: http.ServerResponse, status: number, payload: unknown): void {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(payload));
}

export class AdminApiHandler {
  constructor(private world: World) {}

  public async handle(req: http.IncomingMessage, res: http.ServerResponse): Promise<boolean> {
    const url = req.url ?? '';
    if (!url.startsWith('/api/admin')) return false;
    if (!FeatureFlags.isEnabled('WEB_BUILDER')) {
      sendJson(res, 503, { error: 'Web Visual Builder is temporarily disabled by an administrator.' });
      return true;
    }

    const adminName = await authenticateStaffAccount(req, ['ADMIN']);
    if (!adminName) {
      sendJson(res, 401, { error: 'Unauthorized: ADMIN credentials required.' });
      return true;
    }

    if (req.method === 'GET' && url === '/api/admin/status') {
      const activeCombats: Array<{ roomId: number; roomTitle: string; participants: string[] }> = [];
      let totalLiveMobs = 0;

      for (const room of this.world.rooms.values()) {
        totalLiveMobs += room.mobs.size;
        const fighters = [
          ...Array.from(room.players.values())
            .filter((p) => p.targetId)
            .map((p) => `${p.name} (Player)`),
          ...Array.from(room.mobs.values())
            .filter((m) => m.targetId)
            .map((m) => `${m.shortDesc} (Mob)`),
        ];
        if (fighters.length > 0) {
          activeCombats.push({ roomId: room.id, roomTitle: room.title, participants: fighters });
        }
      }

      const onlinePlayers = Array.from(this.world.players.values()).map((p) => ({
        characterId: p.characterId,
        accountId: p.accountId,
        name: p.name,
        characterClass: p.characterClass,
        level: p.level,
        role: p.role,
        hp: p.hp,
        maxHp: ItemStats.getEffectiveMaxHp(p),
        mana: p.mana,
        maxMana: ItemStats.getEffectiveMaxMana(p),
        gold: p.gold,
        roomId: p.roomId,
        roomTitle: this.world.rooms.get(p.roomId)?.title ?? 'Unknown',
        protocol: p.session.protocol,
        inCombat: Boolean(p.targetId),
      }));

      const allAccounts = await db
        .select({
          id: accounts.id,
          username: accounts.username,
          role: accounts.role,
          isBanned: accounts.isBanned,
          createdAt: accounts.createdAt,
        })
        .from(accounts)
        .orderBy(desc(accounts.id));

      const memMb = Math.round(process.memoryUsage().rss / 1024 / 1024);

      sendJson(res, 200, {
        uptimeSeconds: Math.floor(process.uptime()),
        memoryMb: memMb,
        counts: {
          onlinePlayers: onlinePlayers.length,
          zones: this.world.zones.size,
          rooms: this.world.rooms.size,
          liveMobs: totalLiveMobs,
          activeCombats: activeCombats.length,
        },
        onlinePlayers,
        activeCombats,
        accounts: allAccounts,
        recentAudits: await AuditLogger.getRecent(20),
      });
      return true;
    }

    if (req.method === 'POST' && url === '/api/admin/announce') {
      const body = await readJsonBody(req);
      const msg = String(body.message ?? '').trim();
      if (!msg) {
        sendJson(res, 400, { error: 'Message required.' });
        return true;
      }
      for (const p of this.world.players.values()) {
        p.session.sendLine(`\r\n{Y[ANNOUNCEMENT] ${msg}{x`, true);
      }
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'POST' && url === '/api/admin/reload') {
      await this.world.loadFromDatabase();
      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'POST' && url === '/api/admin/player-action') {
      const body = await readJsonBody(req);
      const action = String(body.action ?? '');
      const charId = Number(body.characterId);
      const player = this.world.players.get(charId);

      if (!player) {
        sendJson(res, 404, { error: 'Player is no longer online.' });
        return true;
      }

      if (action === 'restore') {
        player.hp = ItemStats.getEffectiveMaxHp(player);
        player.mana = ItemStats.getEffectiveMaxMana(player);
        player.moves = player.maxMoves;
        player.session.sendLine('\r\n{WWarm divine energy washes over you, restoring all vitals!{x');
      } else if (action === 'transfer') {
        const destId = Number(body.roomId) || 1;
        const destRoom = this.world.rooms.get(destId);
        if (!destRoom) {
          sendJson(res, 404, { error: `Room #${destId} not found.` });
          return true;
        }
        const oldRoom = this.world.rooms.get(player.roomId);
        oldRoom?.players.delete(player.characterId);
        player.targetId = undefined;
        player.roomId = destRoom.id;
        destRoom.players.set(player.characterId, player);
        player.session.sendLine(
          `\r\n{YYou have been transferred to ${destRoom.title} by an administrator.{x`,
        );
      } else if (action === 'kick') {
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine('\r\n{RYou have been disconnected by an administrator.{x');
        player.session.disconnect();
      }

      sendJson(res, 200, { ok: true });
      return true;
    }

    if (req.method === 'POST' && url === '/api/admin/account-action') {
      const body = await readJsonBody(req);
      const accountId = Number(body.accountId);
      const [acc] = await db.select().from(accounts).where(eq(accounts.id, accountId));
      if (!acc) {
        sendJson(res, 404, { error: 'Account not found.' });
        return true;
      }

      if (body.role && ['PLAYER', 'BUILDER', 'ADMIN'].includes(String(body.role))) {
        const newRole = String(body.role) as 'PLAYER' | 'BUILDER' | 'ADMIN';
        await db.update(accounts).set({ role: newRole }).where(eq(accounts.id, accountId));
        for (const p of this.world.players.values()) {
          if (p.accountId === accountId) p.role = newRole;
        }
      }

      if (typeof body.isBanned === 'boolean') {
        await db.update(accounts).set({ isBanned: body.isBanned }).where(eq(accounts.id, accountId));
        if (body.isBanned) {
          for (const p of this.world.players.values()) {
            if (p.accountId === accountId) {
              await PlayerPersistence.savePlayer(p);
              p.session.sendLine('\r\n{RYour account has been banned by an administrator.{x');
              p.session.disconnect();
            }
          }
        }
      }

      sendJson(res, 200, { ok: true });
      return true;
    }
    if (req.method === 'POST' && url === '/api/admin/revert') {
      const body = await readJsonBody(req);
      const auditId = Number(body.auditId);
      const result = await AuditLogger.revert(auditId, adminName, this.world);
      sendJson(res, result.ok ? 200 : 400, result);
      return true;
    }
    sendJson(res, 404, { error: 'Unknown admin endpoint' });
    return true;
  }
}
