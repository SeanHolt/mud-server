import { eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { zones, roomTemplates } from '../db/schema.js';
import { ClientSession } from '../network/ClientSession.js';
import { ConnectionState, SessionRouter } from './ConnectionState.js';
import { PlayingState } from './CharacterStates.js';
import { LivePlayer } from '../world/Entities.js';
import { ZoneRecord } from '../world/World.js';

export class ZoneEditState implements ConnectionState {
  constructor(
    private router: SessionRouter,
    private player: LivePlayer,
    private zone: ZoneRecord
  ) {}

  public enter(session: ClientSession): void {
    session.sendLine(`\r\n{Y=== OLC Zone Editor [Zone #${this.zone.id}] ==={x`);
    session.sendLine(`  Name:     ${this.zone.name}`);
    session.sendLine(`  Reset:    ${this.zone.resetIntervalMinutes} min`);
    session.sendLine(`  Levels:   ${this.zone.minLevel} - ${this.zone.maxLevel}`);
    session.sendLine(`{CCommands: name <text> | reset <minutes> | min <lvl> | max <lvl> | setroom | done{x`);
    session.send('[zedit]> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const [cmd, ...rest] = input.trim().split(/\s+/);
    const arg = rest.join(' ');

    if (!cmd || cmd === 'show') return this.enter(session);
    if (cmd === 'done') return this.router.setState(session, new PlayingState(this.player));

    if (cmd === 'name' && arg) {
      this.zone.name = arg;
    } else if (cmd === 'reset' && arg) {
      this.zone.resetIntervalMinutes = Math.max(1, Number.parseInt(arg, 10));
    } else if (cmd === 'min' && arg) {
      this.zone.minLevel = Math.max(1, Number.parseInt(arg, 10));
    } else if (cmd === 'max' && arg) {
      this.zone.maxLevel = Math.max(1, Number.parseInt(arg, 10));
    } else if (cmd === 'setroom') {
      const room = this.router.world.rooms.get(this.player.roomId);
      if (room) {
        room.zoneId = this.zone.id;
        await db.update(roomTemplates).set({ zoneId: this.zone.id }).where(eq(roomTemplates.id, room.id));
        session.sendLine(`{GRoom #${room.id} assigned to Zone #${this.zone.id}.${'{x'}`);
      }
      this.enter(session);
      return;
    } else {
      session.sendLine('{RUnknown zedit command.{x');
      session.send('[zedit]> ');
      return;
    }

    await db.update(zones).set(this.zone).where(eq(zones.id, this.zone.id));
    this.router.world.zones.set(this.zone.id, this.zone);
    session.sendLine('{GSaved zone.{x');
    this.enter(session);
  }
}
