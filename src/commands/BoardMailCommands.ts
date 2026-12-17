import { and, asc, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { characters, notes, playerMail } from '../db/schema.js';
import type { SessionRouter } from '../states/ConnectionState.js';
import { NoteComposeState } from '../states/NoteComposeState.js';
import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function getRoomBoard(player: LivePlayer, world: World): string | null {
  const room = world.rooms.get(player.roomId);
  if (!room) return null;
  if (room.flags.includes('STAFF_BOARD')) return 'STAFF';
  if (
    room.id === 1 ||
    room.flags.includes('INN') ||
    room.flags.includes('BANK') ||
    room.flags.includes('BOARD')
  ) {
    return 'GENERAL';
  }
  return null;
}

export async function notifyUnreadMail(player: LivePlayer): Promise<void> {
  const unread = await db
    .select()
    .from(playerMail)
    .where(and(eq(playerMail.recipientCharacterId, player.characterId), eq(playerMail.isRead, false)));

  if (unread.length > 0) {
    player.session.sendLine(
      `{Y[Mail] You have ${unread.length} unread letter(s) waiting! Type 'mail list' at an Inn or Post Office.{x`,
    );
  }
}

export function registerBoardMailCommands(registry: CommandRegistry, router: SessionRouter): void {
  registry.register(
    'note',
    async (player, args, world) => {
      const board = getRoomBoard(player, world);
      if (!board) {
        player.session.sendLine('There is no bulletin board here. Visit Town Square, an Inn, or a Bank.');
        return;
      }

      const [subCmd, ...rest] = args.trim().split(/\s+/);
      const action = (subCmd || 'list').toLowerCase();
      const restText = rest.join(' ');

      if (action === 'list') {
        const rows = await db.select().from(notes).where(eq(notes.boardName, board)).orderBy(asc(notes.id));

        player.session.sendLine(`\r\n{Y=== ${board} Bulletin Board ==={x`);
        if (rows.length === 0) {
          player.session.sendLine('  No notes posted on this board yet.');
          return;
        }
        rows.forEach((n, idx) => {
          const dateStr = n.createdAt.toISOString().slice(0, 10);
          player.session.sendLine(
            `  [{G${String(idx + 1).padStart(2)}{x] {W${n.subject.padEnd(36)}{x | By {C${n.authorName}{x (${dateStr})`,
          );
        });
        player.session.sendLine(
          '\r\nUsage: `note read <#>` | `note write <subject> | <message>` | `note delete <#>`',
        );
        return;
      }

      if (action === 'read') {
        const num = Number.parseInt(restText, 10);
        if (Number.isNaN(num) || num < 1) return player.session.sendLine('Usage: note read <number>');

        const rows = await db.select().from(notes).where(eq(notes.boardName, board)).orderBy(asc(notes.id));
        const note = rows[num - 1];
        if (!note) return player.session.sendLine('That note number does not exist.');

        player.session.sendLine(`\r\n{Y--- Note #${num} [${board} Board] ---{x`);
        player.session.sendLine(`  Author:  {C${note.authorName}{x`);
        player.session.sendLine(`  Subject: {W${note.subject}{x`);
        player.session.sendLine(`  Date:    ${note.createdAt.toLocaleString()}`);
        player.session.sendLine(`{D----------------------------------------{x`);
        player.session.sendLine(`  ${note.body}\r\n`);
        return;
      }

      if (action === 'write' || action === 'post') {
        if (!restText) {
          player.session.sendLine('Usage: note write <subject>  (or: note write <subject> | <message>)');
          return;
        }

        const sep = restText.indexOf('|');
        if (sep === -1) {
          const subject = restText.trim().slice(0, 100);
          router.setState(
            player.session,
            new NoteComposeState(router, player, {
              kind: 'NOTE',
              boardName: board,
              subject,
            }),
          );
          return;
        }

        const subject = restText.slice(0, sep).trim().slice(0, 100);
        const body = restText.slice(sep + 1).trim();
        if (!subject || !body) {
          player.session.sendLine('Both subject and message body are required.');
          return;
        }

        await db.insert(notes).values({
          boardName: board,
          authorName: player.name,
          subject,
          body,
        });

        player.session.sendLine(`{GPosted note "${subject}" to the ${board} board!{x`);
        return;
      }

      if (action === 'delete' || action === 'remove') {
        const num = Number.parseInt(restText, 10);
        if (Number.isNaN(num) || num < 1) return player.session.sendLine('Usage: note delete <number>');

        const rows = await db.select().from(notes).where(eq(notes.boardName, board)).orderBy(asc(notes.id));
        const note = rows[num - 1];
        if (!note) return player.session.sendLine('That note number does not exist.');

        const isStaff = player.role === 'BUILDER' || player.role === 'ADMIN';
        if (note.authorName.toLowerCase() !== player.name.toLowerCase() && !isStaff) {
          player.session.sendLine('{RYou can only delete your own notes.{x');
          return;
        }

        await db.delete(notes).where(eq(notes.id, note.id));
        player.session.sendLine(`{YDeleted note #${num} ("${note.subject}").{x`);
        return;
      }

      player.session.sendLine(
        'Usage: note list | note read <#> | note write <subject> | <message> | note delete <#>',
      );
    },
    ['board'],
    { category: 'Social' },
  );
  registry.register(
    'mail',
    async (player, args, world) => {
      if (!getRoomBoard(player, world)) {
        player.session.sendLine('You must visit Town Square, an Inn, or a Bank to check or send mail.');
        return;
      }

      const [subCmd, ...rest] = args.trim().split(/\s+/);
      const action = (subCmd || 'list').toLowerCase();
      const restText = rest.join(' ');

      if (action === 'list') {
        const inbox = await db
          .select()
          .from(playerMail)
          .where(eq(playerMail.recipientCharacterId, player.characterId))
          .orderBy(asc(playerMail.id));

        player.session.sendLine('\r\n{Y=== Personal Mailbox ==={x');
        if (inbox.length === 0) {
          player.session.sendLine('  Your mailbox is empty.');
          return;
        }
        inbox.forEach((m, idx) => {
          const flag = m.isRead ? '{D[Read]{x' : '{G[NEW] {x';
          player.session.sendLine(
            `  [${String(idx + 1).padStart(2)}] ${flag} From: {C${m.senderName.padEnd(14)}{x | {W${m.subject}{x`,
          );
        });
        player.session.sendLine(
          '\r\nUsage: `mail read <#>` | `mail send <player> <subject> | <message>` | `mail delete <#>`',
        );
        return;
      }

      if (action === 'read') {
        const num = Number.parseInt(restText, 10);
        if (Number.isNaN(num) || num < 1) return player.session.sendLine('Usage: mail read <number>');

        const inbox = await db
          .select()
          .from(playerMail)
          .where(eq(playerMail.recipientCharacterId, player.characterId))
          .orderBy(asc(playerMail.id));
        const letter = inbox[num - 1];
        if (!letter) return player.session.sendLine('No letter with that number.');

        if (!letter.isRead) {
          await db.update(playerMail).set({ isRead: true }).where(eq(playerMail.id, letter.id));
        }

        player.session.sendLine(`\r\n{Y--- Letter #${num} ---{x`);
        player.session.sendLine(`  From:    {C${letter.senderName}{x`);
        player.session.sendLine(`  Subject: {W${letter.subject}{x`);
        player.session.sendLine(`  Sent:    ${letter.createdAt.toLocaleString()}`);
        player.session.sendLine(`{D----------------------------------------{x`);
        player.session.sendLine(`  ${letter.body}\r\n`);
        return;
      }

      if (action === 'send') {
        const spaceIdx = restText.indexOf(' ');
        if (spaceIdx === -1) {
          player.session.sendLine('Usage: mail send <characterName> <subject>');
          return;
        }

        const recipientName = restText.slice(0, spaceIdx).trim();
        const afterName = restText.slice(spaceIdx + 1).trim();
        const formattedName = recipientName.charAt(0).toUpperCase() + recipientName.slice(1).toLowerCase();
        const [recipientRow] = await db.select().from(characters).where(eq(characters.name, formattedName));

        if (!recipientRow) {
          player.session.sendLine(`No character named '${formattedName}' exists in the realm.`);
          return;
        }

        const sepIdx = afterName.indexOf('|');
        if (sepIdx === -1) {
          const subject = afterName.slice(0, 100);
          if (!subject) return player.session.sendLine('Please provide a subject.');
          router.setState(
            player.session,
            new NoteComposeState(router, player, {
              kind: 'MAIL',
              recipientCharacterId: recipientRow.id,
              recipientName: formattedName,
              subject,
            }),
          );
          return;
        }

        const subject = afterName.slice(0, sepIdx).trim().slice(0, 100);
        const body = afterName.slice(sepIdx + 1).trim();
        if (!subject || !body) {
          player.session.sendLine('Recipient, subject, and message body are all required.');
          return;
        }

        await db.insert(playerMail).values({
          recipientCharacterId: recipientRow.id,
          senderName: player.name,
          subject,
          body,
        });

        player.session.sendLine(`{G[Mail] Your letter to ${formattedName} has been dispatched!{x`);

        const onlineTarget = world.players.get(recipientRow.id);
        if (onlineTarget) {
          onlineTarget.session.sendLine(
            `\r\n{Y[Mail] A courier delivers a new letter from ${player.name}! Type 'mail list' at an Inn or Town Square.{x`,
          );
        }
        return;
      }

      if (action === 'delete') {
        const num = Number.parseInt(restText, 10);
        if (Number.isNaN(num) || num < 1) return player.session.sendLine('Usage: mail delete <number>');

        const inbox = await db
          .select()
          .from(playerMail)
          .where(eq(playerMail.recipientCharacterId, player.characterId))
          .orderBy(asc(playerMail.id));
        const letter = inbox[num - 1];
        if (!letter) return player.session.sendLine('No letter with that number.');

        await db.delete(playerMail).where(eq(playerMail.id, letter.id));
        player.session.sendLine(`{YDeleted letter #${num}.{x`);
        return;
      }

      player.session.sendLine(
        'Usage: mail list | mail read <#> | mail send <player> <subject> | <message> | mail delete <#>',
      );
    },
    [],
    { category: 'Social' },
  );
}
