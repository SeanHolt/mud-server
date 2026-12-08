import { CommandRegistry } from "./CommandRegistry.js";
import { LivePlayer } from "../world/Entities.js";
import { Room } from "../world/Room.js";
import { World } from "../world/World.js";

const DIR_OFFSETS: Record<string, { dx: number; dy: number }> = {
  north: { dx: 0, dy: -1 },
  south: { dx: 0, dy: 1 },
  east: { dx: 1, dy: 0 },
  west: { dx: -1, dy: 0 },
};

function renderAsciiMap(startRoom: Room, world: World, radius = 3): string[] {
  const placed = new Map<string, Room>();
  const roomCoords = new Map<number, { x: number; y: number }>();
  const queue: Array<{ room: Room; x: number; y: number; depth: number }> = [
    { room: startRoom, x: 0, y: 0, depth: 0 },
  ];

  placed.set("0,0", startRoom);
  roomCoords.set(startRoom.id, { x: 0, y: 0 });

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.depth >= radius) continue;

    for (const [dir, exit] of Object.entries(curr.room.exits)) {
      const offset = DIR_OFFSETS[dir];
      if (!offset) continue;

      const nx = curr.x + offset.dx;
      const ny = curr.y + offset.dy;
      const key = `${nx},${ny}`;
      const target = world.rooms.get(exit.targetRoomId);

      if (!target || target.zoneId !== startRoom.zoneId) continue;
      if (placed.has(key) || roomCoords.has(target.id)) continue;

      placed.set(key, target);
      roomCoords.set(target.id, { x: nx, y: ny });
      queue.push({ room: target, x: nx, y: ny, depth: curr.depth + 1 });
    }
  }

  const lines: string[] = [];
  for (let y = -radius; y <= radius; y++) {
    let roomRow = "";
    let vertRow = "";

    for (let x = -radius; x <= radius; x++) {
      const room = placed.get(`${x},${y}`);
      if (!room) {
        roomRow += "    ";
        vertRow += "    ";
        continue;
      }

      let symbol = "{w[#]{x";
      if (room.id === startRoom.id) symbol = "{Y[@]{x";
      else if (room.flags.includes("SAFE")) symbol = "{G[+]{x";
      else if (room.flags.includes("INN") || room.flags.includes("BANK"))
        symbol = "{C[$]{x";
      else if (room.flags.includes("FORGE") || room.flags.includes("ALCHEMY"))
        symbol = "{R[*]{x";

      const eastExit = room.exits["east"];
      const eastNeighbor = placed.get(`${x + 1},${y}`);
      const hasEastLink =
        eastExit && eastNeighbor && eastExit.targetRoomId === eastNeighbor.id;
      const eastChar = hasEastLink
        ? eastExit.doorFlags?.includes("CLOSED")
          ? "+"
          : "-"
        : " ";

      const southExit = room.exits["south"];
      const southNeighbor = placed.get(`${x},${y + 1}`);
      const hasSouthLink =
        southExit &&
        southNeighbor &&
        southExit.targetRoomId === southNeighbor.id;
      const southChar = hasSouthLink
        ? southExit.doorFlags?.includes("CLOSED")
          ? "+"
          : "|"
        : " ";

      roomRow += `${symbol}${eastChar}`;
      vertRow += ` ${southChar}  `;
    }

    if (roomRow.trim().length > 0) lines.push(roomRow);
    if (vertRow.trim().length > 0 && y < radius) lines.push(vertRow);
  }
  return lines;
}
export function registerMapCommands(registry: CommandRegistry): void {
  registry.register("map", (player, _args, world) => {
    const room = world.rooms.get(player.roomId);
    if (!room) return;

    const zone = world.zones.get(room.zoneId);
    const grid = renderAsciiMap(room, world, 3);

    player.session.sendLine(
      `\r\n{Y=== Map: ${zone?.name ?? `Zone #${room.zoneId}`} ==={x`,
    );
    for (const line of grid) {
      player.session.sendLine(`  ${line}`);
    }
    player.session.sendLine(
      `  {Y[@]{x You  {G[+]{x Safe  {C[$]{x Inn/Bank  {R[*]{x Craft  {w[#]{x Room  (+ = closed door)\r\n`,
    );
  });

  registry.register("scan", (player, _args, world) => {
    const room = world.rooms.get(player.roomId);
    if (!room) return;

    player.session.sendLine("\r\n{Y=== Scanning Nearby ==={x");
    let foundAnything = false;

    for (const [dir, exit] of Object.entries(room.exits)) {
      if (exit.doorFlags?.includes("CLOSED")) {
        player.session.sendLine(`  {C${dir.padEnd(6)}{x: [Closed Door]`);
        foundAnything = true;
        continue;
      }

      const adj = world.rooms.get(exit.targetRoomId);
      if (!adj) continue;

      for (const mob of adj.mobs.values()) {
        player.session.sendLine(
          `  {C${dir.padEnd(6)}{x: {R${mob.shortDesc}{x (in ${adj.title})`,
        );
        foundAnything = true;
      }
      for (const other of adj.players.values()) {
        player.session.sendLine(
          `  {C${dir.padEnd(6)}{x: {W${other.name}{x (in ${adj.title})`,
        );
        foundAnything = true;
      }
    }

    if (!foundAnything) {
      player.session.sendLine(
        "  No creatures or adventurers spotted in adjacent rooms.",
      );
    }
  });

  registry.register("where", (player, _args, world) => {
    const currentRoom = world.rooms.get(player.roomId);
    if (!currentRoom) return;

    const zone = world.zones.get(currentRoom.zoneId);
    player.session.sendLine(
      `\r\n{Y=== Adventurers in ${zone?.name ?? `Zone #${currentRoom.zoneId}`} ==={x`,
    );

    for (const p of world.players.values()) {
      const pRoom = world.rooms.get(p.roomId);
      if (pRoom && pRoom.zoneId === currentRoom.zoneId) {
        player.session.sendLine(`  {W${p.name.padEnd(16)}{x - ${pRoom.title}`);
      }
    }
  });
}
