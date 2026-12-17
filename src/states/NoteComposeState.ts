import { db } from '../db/index.js';
import { notes, playerMail } from '../db/schema.js';
import type { ClientSession } from '../network/ClientSession.js';
import type { LivePlayer } from '../world/Entities.js';
import { PlayingState } from './CharacterStates.js';
import type { ConnectionState, SessionRouter } from './ConnectionState.js';

export type ComposeTarget =
  | { kind: 'NOTE'; boardName: string; subject: string }
  | { kind: 'MAIL'; recipientCharacterId: number; recipientName: string; subject: string };

export class NoteComposeState implements ConnectionState {
  private lines: string[] = [];

  constructor(
    private router: SessionRouter,
    private player: LivePlayer,
    private target: ComposeTarget,
  ) {}

  public enter(session: ClientSession): void {
    const header =
      this.target.kind === 'NOTE'
        ? `Composing Bulletin Board Note [${this.target.boardName}]`
        : `Composing Letter to ${this.target.recipientName}`;

    session.sendLine(`\r\n{Y=== ${header} ==={x`);
    session.sendLine(`  Subject: {W${this.target.subject}{x`);
    session.sendLine('{DCommands: .c (clear) | .d (delete last line) | .s (show) | @ (send) | ~q (cancel){x');
    session.send('1> ');
  }

  public async handleInput(session: ClientSession, input: string): Promise<void> {
    const trimmed = input.trim();

    if (trimmed === '~q' || trimmed === '.q') {
      session.sendLine('{YComposition cancelled.{x');
      this.router.setState(session, new PlayingState(this.player));
      return;
    }

    if (trimmed === '@') {
      const body = this.lines.join('\n').trim();
      if (!body) {
        session.sendLine('{RMessage body cannot be empty. Type text or ~q to cancel.{x');
        session.send(`${this.lines.length + 1}> `);
        return;
      }

      if (this.target.kind === 'NOTE') {
        await db.insert(notes).values({
          boardName: this.target.boardName,
          authorName: this.player.name,
          subject: this.target.subject,
          body,
        });
        session.sendLine(`{GPosted note "${this.target.subject}" to the ${this.target.boardName} board!{x`);
      } else {
        await db.insert(playerMail).values({
          recipientCharacterId: this.target.recipientCharacterId,
          senderName: this.player.name,
          subject: this.target.subject,
          body,
        });
        session.sendLine(`{G[Mail] Your letter to ${this.target.recipientName} has been dispatched!{x`);

        const onlineTarget = this.router.world.players.get(this.target.recipientCharacterId);
        if (onlineTarget) {
          onlineTarget.session.sendLine(
            `\r\n{Y[Mail] A courier delivers a new letter from ${this.player.name}! Type 'mail list' at an Inn or Town Square.{x`,
          );
        }
      }

      this.router.setState(session, new PlayingState(this.player));
      return;
    }

    if (trimmed === '.c') {
      this.lines = [];
      session.sendLine('{YBuffer cleared.{x');
    } else if (trimmed === '.d') {
      this.lines.pop();
      session.sendLine('{YRemoved last line.{x');
    } else if (trimmed === '.s') {
      session.sendLine('{C--- Current Draft ---{x');
      this.lines.forEach((l, i) => session.sendLine(`  ${i + 1}: ${l}`));
    } else {
      this.lines.push(input);
    }

    session.send(`${this.lines.length + 1}> `);
  }
}
