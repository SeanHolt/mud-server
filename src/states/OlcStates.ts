import { eq } from "drizzle-orm";
import { db } from "../db/index.js";
import { roomTemplates, mobTemplates, itemTemplates } from "../db/schema.js";
import { ClientSession } from "../network/ClientSession.js";
import { ConnectionState, SessionRouter } from "./ConnectionState.js";
import { PlayingState } from "./CharacterStates.js";
import { LivePlayer } from "../world/Entities.js";
import { Room } from "../world/Room.js";

export class RoomEditState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private player: LivePlayer,
    private room: Room,
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Room Editor [Room #${this.room.id}] ==={x`);
    session.sendLine(`  1) Title: ${this.room.title}`);
    session.sendLine(`  2) Desc:  ${this.room.description}`);
    session.sendLine(`  3) Exits: ${JSON.stringify(this.room.exits)}`);
    session.sendLine(`  4) Flags: [${this.room.flags.join(", ")}]`);
    session.sendLine(
      `{CCommands: title <text> | desc <text> | exit <dir> <roomId|none> | dig <dir> | door <dir> <DOOR|CLOSED|LOCKED|none> | key <dir> <itemId|none> | flag <name> | done{x`,
    );
    session.send("[redit]> ");
  }

  public async handleInput(
    session: ClientSession,
    input: string,
  ): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(" ");

    if (!cmd || cmd === "show") {
      this.enter(session);
      return;
    }

    if (cmd === "done") {
      this.router.setState(session, new PlayingState(this.player));
      return;
    }

    if (cmd === "title" && arg) {
      this.room.title = arg;
    } else if (cmd === "desc" && arg) {
      this.room.description = arg;
    } else if (cmd === "flag" && arg) {
      const upper = arg.toUpperCase();
      this.room.flags = this.room.flags.includes(upper)
        ? this.room.flags.filter((f) => f !== upper)
        : [...this.room.flags, upper];
    } else if (cmd === "exit" && rest.length >= 2) {
      const dir = rest[0].toLowerCase();
      if (rest[1] === "none") {
        delete this.room.exits[dir];
      } else {
        this.room.exits[dir] = { targetRoomId: Number.parseInt(rest[1], 10) };
      }
    } else if (cmd === "dig" && rest[0]) {
      const dir = rest[0].toLowerCase();
      const opposite: Record<string, string> = {
        north: "south",
        south: "north",
        east: "west",
        west: "east",
        up: "down",
        down: "up",
      };
      const [created] = await db
        .insert(roomTemplates)
        .values({
          zoneId: this.room.zoneId,
          title: "{WAn Unfinished Room{x",
          description: "Bare stone walls await a builder's touch.",
          exits: opposite[dir]
            ? { [opposite[dir]]: { targetRoomId: this.room.id } }
            : {},
          flags: [],
        })
        .returning();

      const newRoom = new Room(created);
      this.router.world.rooms.set(newRoom.id, newRoom);
      this.room.exits[dir] = { targetRoomId: newRoom.id };
      session.sendLine(`{GDug room #${newRoom.id} to the ${dir}!{x`);
    } else if (cmd === "door" && rest.length >= 2) {
      const dir = rest[0].toLowerCase();
      const exit = this.room.exits[dir];
      if (!exit) {
        session.sendLine(`{RNo exit exists to the ${dir}.{x`);
        session.send("[redit]> ");
        return;
      }
      if (rest[1].toLowerCase() === "none") {
        delete exit.doorFlags;
      } else {
        const flag = rest[1].toUpperCase();
        const current = exit.doorFlags ?? [];
        exit.doorFlags = current.includes(flag)
          ? current.filter((f) => f !== flag)
          : [...current, flag];
        if (!exit.doorFlags.includes("DOOR")) exit.doorFlags.push("DOOR");
      }
    } else if (cmd === "key" && rest.length >= 2) {
      const dir = rest[0].toLowerCase();
      const exit = this.room.exits[dir];
      if (!exit) {
        session.sendLine(`{RNo exit exists to the ${dir}.{x`);
        session.send("[redit]> ");
        return;
      }
      if (rest[1].toLowerCase() === "none") {
        delete exit.keyItemId;
      } else {
        exit.keyItemId = Number.parseInt(rest[1], 10);
      }
    } else {
      session.sendLine("{RUnknown redit command.{x");
      session.send("[redit]> ");
      return;
    }

    await db
      .update(roomTemplates)
      .set({
        title: this.room.title,
        description: this.room.description,
        exits: this.room.exits,
        flags: this.room.flags,
      })
      .where(eq(roomTemplates.id, this.room.id));

    session.sendLine("{GSaved.{x");
    this.enter(session);
  }
}
