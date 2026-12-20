import type { LivePlayer } from '../world/Entities.js';
import { movePlayerToRoom } from '../world/PlayerUtils.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

interface PathStep {
  dir: string;
  openFirst: boolean;
}

/**
 * Finds the shortest walkable path between `startRoomId` and `targetRoomId`
 * using Breadth-First Search (BFS) across `world.rooms` exits.
 */
function findShortestPath(
  world: World,
  startRoomId: number,
  targetRoomId: number,
  heldKeyIds: Set<number>,
): PathStep[] | null {
  if (startRoomId === targetRoomId) return [];

  const visited = new Set<number>([startRoomId]);
  const queue: Array<{ roomId: number; path: PathStep[] }> = [{ roomId: startRoomId, path: [] }];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const room = world.rooms.get(current.roomId);
    if (!room) continue;

    for (const [dir, exit] of Object.entries(room.exits)) {
      const nextId = exit.targetRoomId;
      if (visited.has(nextId)) continue;
      if (!world.rooms.has(nextId)) continue;

      const flags = exit.doorFlags ?? [];
      const isLocked = flags.includes('LOCKED');
      const isClosed = flags.includes('CLOSED');

      if (isLocked && (exit.keyItemId === undefined || !heldKeyIds.has(exit.keyItemId))) {
        continue;
      }

      const nextPath: PathStep[] = [...current.path, { dir, openFirst: isClosed || isLocked }];

      if (nextId === targetRoomId) {
        return nextPath;
      }

      visited.add(nextId);
      queue.push({ roomId: nextId, path: nextPath });
    }
  }

  return null;
}

/**
 * Resolves the canonical entry room for every zone in `world`
 * (lowest room ID belonging to that zone, preferring rooms reachable from Town Square #1).
 */
function getZoneEntranceRooms(world: World): Array<{
  zoneId: number;
  name: string;
  minLevel: number;
  maxLevel: number;
  entranceRoomId: number;
}> {
  const roomsByZone = new Map<number, number[]>();
  for (const room of world.rooms.values()) {
    if (room.id <= 0) continue; // Exclude virtual rift/dungeon/raid rooms
    const arr = roomsByZone.get(room.zoneId);
    if (arr) arr.push(room.id);
    else roomsByZone.set(room.zoneId, [room.id]);
  }

  const results: Array<{
    zoneId: number;
    name: string;
    minLevel: number;
    maxLevel: number;
    entranceRoomId: number;
  }> = [];

  for (const [zoneId, zoneInfo] of world.zones.entries()) {
    const ids = roomsByZone.get(zoneId);
    if (!ids || ids.length === 0) continue;
    ids.sort((a, b) => a - b);
    results.push({
      zoneId,
      name: zoneInfo.name,
      minLevel: zoneInfo.minLevel,
      maxLevel: zoneInfo.maxLevel,
      entranceRoomId: ids[0],
    });
  }

  return results.sort((a, b) => a.minLevel - b.minLevel || a.zoneId - b.zoneId);
}

function getPlayerKeySet(player: LivePlayer): Set<number> {
  const keys = new Set<number>(player.keyring);
  for (const item of player.inventory) {
    if (item.itemType === 'KEY') keys.add(item.templateId);
  }
  return keys;
}

export function registerRunToCommands(registry: CommandRegistry): void {
  registry.register(
    'runto',
    (player, args, world) => {
      const query = args.trim().toLowerCase();
      const entrances = getZoneEntranceRooms(world);
      const heldKeys = getPlayerKeySet(player);

      if (!query || query === 'list' || query === 'areas') {
        player.session.sendLine('\r\n{Y=== Realm Areas & Auto-Run Destinations (`runto <area>`) ==={x');
        for (const z of entrances) {
          const path = findShortestPath(world, 1, z.entranceRoomId, heldKeys);
          const distTag = path ? `{G${String(path.length).padStart(2, ' ')} steps{x` : '{RUnreachable{x';
          player.session.sendLine(
            `  [{C#${String(z.zoneId).padStart(2, ' ')}{x] {W${z.name.padEnd(34)}{x (Lvl ${String(z.minLevel).padStart(3, ' ')}-${String(z.maxLevel).padStart(3, ' ')}) | ${distTag}`,
          );
        }
        player.session.sendLine(
          '\r\n{DUsage: `runto <area name>` (recalls to #1 & auto-runs) | `runto stop` (cancels){x',
        );
        return;
      }

      if (query === 'stop' || query === 'cancel' || query === 'halt') {
        const cleared = player.session.commandQueue.length;
        player.session.commandQueue.length = 0;
        player.session.sendLine(
          cleared > 0
            ? `{YAuto-run cancelled (${cleared} queued command(s) cleared).{x`
            : '{DYou are not currently auto-running.{x',
        );
        return;
      }

      if (player.targetId) {
        player.session.sendLine('{RYou cannot use `runto` while in combat!{x');
        return;
      }

      const idNum = Number.parseInt(query.replace(/^#/, ''), 10);
      const targetZone =
        (!Number.isNaN(idNum) ? entrances.find((z) => z.zoneId === idNum) : undefined) ??
        entrances.find((z) => z.name.toLowerCase().startsWith(query)) ??
        entrances.find((z) => z.name.toLowerCase().includes(query));

      if (!targetZone) {
        player.session.sendLine(`{RNo area matching '${args.trim()}'. Type \`runto\` to list all areas.{x`);
        return;
      }

      // Recall to Town Square (#1) first if not already there
      const townSquare = world.rooms.get(1);
      if (!townSquare) {
        player.session.sendLine('{RTown Square (#1) is unavailable.{x');
        return;
      }

      if (player.roomId !== 1) {
        const currentRoom = world.rooms.get(player.roomId);
        if (currentRoom?.flags.includes('NO_RECALL')) {
          player.session.sendLine('{RAn anti-magic ward prevents recalling from this room!{x');
          return;
        }
        delete player.flags['position'];
        movePlayerToRoom(player, townSquare, world, {
          departMsg: `${player.name} vanishes in a swirl of recall light!`,
          arriveMsg: `${player.name} arrives at Town Square in a flash of light.`,
        });
        registry.handleLook(player, world, true);
      }

      if (targetZone.entranceRoomId === 1) {
        player.session.sendLine(`{GYou are already at the entrance to ${targetZone.name}!{x`);
        return;
      }

      const steps = findShortestPath(world, 1, targetZone.entranceRoomId, heldKeys);
      if (!steps) {
        player.session.sendLine(
          `{RNo open path from Town Square (#1) to ${targetZone.name} (a locked gate may require a key).{x`,
        );
        return;
      }

      // Queue the commands into commandQueue so the 250ms GameEngine loop runs them step-by-step
      player.session.commandQueue.length = 0;
      for (const step of steps) {
        if (step.openFirst) {
          player.session.commandQueue.push(`unlock ${step.dir}`);
          player.session.commandQueue.push(`open ${step.dir}`);
        }
        player.session.commandQueue.push(step.dir);
      }

      const routePreview = steps.map((s) => s.dir).join(' -> ');
      player.session.sendLine(
        `\r\n{G[Auto-Run] Running to ${targetZone.name} (${steps.length} step(s): ${routePreview}). Type \`runto stop\` to halt.{x`,
      );
    },
    ['gotoarea', 'speedwalk'],
    {
      category: 'Navigation',
      usage: 'runto [area name | stop]',
      description:
        'Recalls to Town Square (#1) and queues movement commands to auto-run along the shortest path to any area entrance.',
    },
  );
}
