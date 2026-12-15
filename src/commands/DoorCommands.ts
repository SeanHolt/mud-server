import { CommandRegistry } from "./CommandRegistry.js";
import { LivePlayer, RoomExit } from "../world/Entities.js";
import { World } from "../world/World.js";
import { hasKeyForDoor } from "./KeyringCommands.js";

const OPPOSITE_DIR: Record<string, string> = {
  north: "south",
  south: "north",
  east: "west",
  west: "east",
  up: "down",
  down: "up",
};

function syncReverseExit(
  world: World,
  targetRoomId: number,
  dir: string,
  exit: RoomExit,
): void {
  const revDir = OPPOSITE_DIR[dir];
  const destRoom = world.rooms.get(targetRoomId);
  const revExit = revDir ? destRoom?.exits[revDir] : undefined;
  if (revExit && revExit.doorFlags) {
    revExit.doorFlags = [...(exit.doorFlags ?? [])];
  }
}

function playerHasKey(player: LivePlayer, keyItemId?: number): boolean {
  if (!keyItemId) return false;
  const carried = [...player.inventory, ...Object.values(player.equipment)];
  return carried.some(
    (item) =>
      item.templateId === keyItemId || item.properties.keyId === keyItemId,
  );
}

export function registerDoorCommands(registry: CommandRegistry): void {
  registry.register("open", (player, args, world) => {
    const dir = args.trim().toLowerCase();
    const room = world.rooms.get(player.roomId);
    const exit = room?.exits[dir];
    if (
      !room ||
      !exit ||
      !exit.doorFlags?.some(
        (f) => f === "DOOR" || f === "CLOSED" || f === "LOCKED",
      )
    ) {
      return player.session.sendLine("There is no door in that direction.");
    }
    if (exit.doorFlags.includes("LOCKED")) {
      return player.session.sendLine("It is locked.");
    }
    if (!exit.doorFlags.includes("CLOSED")) {
      return player.session.sendLine("It is already open.");
    }

    exit.doorFlags = exit.doorFlags.filter((f) => f !== "CLOSED");
    syncReverseExit(world, exit.targetRoomId, dir, exit);
    player.session.sendLine(`You open the door to the ${dir}.`);
    room.broadcast(
      `${player.name} opens the door to the ${dir}.`,
      player.characterId,
    );
  });

  registry.register("close", (player, args, world) => {
    const dir = args.trim().toLowerCase();
    const room = world.rooms.get(player.roomId);
    const exit = room?.exits[dir];
    if (
      !room ||
      !exit ||
      !exit.doorFlags?.some(
        (f) => f === "DOOR" || f === "CLOSED" || f === "LOCKED",
      )
    ) {
      return player.session.sendLine("There is no door in that direction.");
    }
    if (exit.doorFlags.includes("CLOSED")) {
      return player.session.sendLine("It is already closed.");
    }

    exit.doorFlags.push("CLOSED");
    syncReverseExit(world, exit.targetRoomId, dir, exit);
    player.session.sendLine(`You close the door to the ${dir}.`);
    room.broadcast(
      `${player.name} closes the door to the ${dir}.`,
      player.characterId,
    );
  });

  registry.register("unlock", (player, args, world) => {
    const dir = args.trim().toLowerCase();
    const room = world.rooms.get(player.roomId);
    const exit = room?.exits[dir];
    if (
      !room ||
      !exit ||
      !exit.doorFlags?.some(
        (f) => f === "DOOR" || f === "CLOSED" || f === "LOCKED",
      )
    ) {
      return player.session.sendLine("There is no door in that direction.");
    }
    if (!exit.doorFlags.includes("LOCKED")) {
      return player.session.sendLine("It isn't locked.");
    }
    if (!hasKeyForDoor(player, exit.keyItemId, world)) {
      player.session.sendLine(
        "You lack the proper key for that lock (checked inventory and keyring).",
      );
      return;
    }

    exit.doorFlags = exit.doorFlags.filter((f) => f !== "LOCKED");
    syncReverseExit(world, exit.targetRoomId, dir, exit);
    player.session.sendLine(`*Click* You unlock the door to the ${dir}.`);
    room.broadcast(
      `${player.name} unlocks the door to the ${dir}.`,
      player.characterId,
    );
  });

  registry.register("lock", (player, args, world) => {
    const dir = args.trim().toLowerCase();
    const room = world.rooms.get(player.roomId);
    const exit = room?.exits[dir];
    if (
      !room ||
      !exit ||
      !exit.doorFlags?.some(
        (f) => f === "DOOR" || f === "CLOSED" || f === "LOCKED",
      )
    ) {
      return player.session.sendLine("There is no door in that direction.");
    }
    if (!exit.doorFlags.includes("CLOSED")) {
      return player.session.sendLine("You must close it first.");
    }
    if (exit.doorFlags.includes("LOCKED")) {
      return player.session.sendLine("It is already locked.");
    }
    if (!hasKeyForDoor(player, exit.keyItemId, world)) {
      player.session.sendLine(
        "You lack the proper key for that lock (checked inventory and keyring).",
      );
      return;
    }

    exit.doorFlags.push("LOCKED");
    syncReverseExit(world, exit.targetRoomId, dir, exit);
    player.session.sendLine(`*Click* You lock the door to the ${dir}.`);
    room.broadcast(
      `${player.name} locks the door to the ${dir}.`,
      player.characterId,
    );
  });
}
