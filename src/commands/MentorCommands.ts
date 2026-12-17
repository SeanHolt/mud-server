import { and, eq } from 'drizzle-orm';
import { db } from '../db/index.js';
import { characterMentorships } from '../db/schema.js';
import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { GroupManager } from './GroupCommands.js';
import { getRemortCount } from './RemortCommands.js';

export function getMentorXpMultiplier(player: LivePlayer, world: World): number {
  if (!player.mentorId) return 1.0;
  const mentor = world.players.get(player.mentorId);
  if (!mentor || mentor.roomId !== player.roomId) return 1.0;
  if (!GroupManager.isInSameParty(player, mentor, world)) return 1.0;
  return 1.25;
}

export function registerMentorCommands(registry: CommandRegistry): void {
  registry.register(
    'mentor',
    async (player, args, world) => {
      const [subCmd, targetArg] = args.trim().split(/\s+/);
      const action = (subCmd || 'status').toLowerCase();

      if (action === 'status') {
        player.session.sendLine('\r\n{Y=== Veteran Mentorship Status ==={x');
        if (player.mentorId) {
          const onlineMentor = world.players.get(player.mentorId);
          player.session.sendLine(
            `  Your Mentor: {C${onlineMentor ? onlineMentor.name : `Character #${player.mentorId}`}{x (Reach Level 20 & run \`graduate\` together!)`,
          );
        } else {
          player.session.sendLine('  Your Mentor: None');
        }

        if (player.apprenticeIds.size === 0) {
          player.session.sendLine('  Your Apprentices: None');
        } else {
          const names = Array.from(player.apprenticeIds).map(
            (id) => world.players.get(id)?.name ?? `Char #${id}`,
          );
          player.session.sendLine(`  Your Apprentices: {G${names.join(', ')}{x`);
        }
        player.session.sendLine('\r\nCommands: `mentor recruit <newbie>` | `mentor leave` | `graduate`');
        return;
      }

      if (action === 'leave' || action === 'cancel') {
        if (!player.mentorId) {
          player.session.sendLine('You do not currently have a mentor.');
          return;
        }
        const oldMentor = world.players.get(player.mentorId);
        oldMentor?.apprenticeIds.delete(player.characterId);
        oldMentor?.session.sendLine(`{Y[Mentor] ${player.name} has ended their apprenticeship.{x`);

        await db
          .delete(characterMentorships)
          .where(eq(characterMentorships.apprenticeCharacterId, player.characterId));
        player.mentorId = null;
        player.session.sendLine('{YYou have left your apprenticeship.{x');
        return;
      }

      const targetKw = (action === 'recruit' ? targetArg : subCmd)?.toLowerCase();
      if (!targetKw) {
        player.session.sendLine(
          'Usage: `mentor recruit <player>` | `mentor status` | `mentor leave` | `graduate`',
        );
        return;
      }

      const isVeteran = player.level >= 25 || getRemortCount(player) >= 1 || player.role !== 'PLAYER';
      if (!isVeteran) {
        player.session.sendLine('{RYou must be at least Level 25 (or Remort 1+) to mentor newcomers.{x');
        return;
      }
      if (player.apprenticeIds.size >= 3) {
        player.session.sendLine('{RYou can mentor at most 3 active apprentices at a time.{x');
        return;
      }

      const room = world.rooms.get(player.roomId);
      const rookie = room
        ? Array.from(room.players.values()).find((p) => p.name.toLowerCase().startsWith(targetKw))
        : undefined;

      if (!rookie) {
        player.session.sendLine("They aren't here.");
        return;
      }
      if (rookie.characterId === player.characterId) {
        player.session.sendLine("You can't mentor yourself.");
        return;
      }
      if (rookie.level > 10 || getRemortCount(rookie) > 0) {
        player.session.sendLine('{ROnly Level 1–10 non-remort characters can become apprentices.{x');
        return;
      }
      if (rookie.mentorId) {
        player.session.sendLine(`${rookie.name} already has a mentor.`);
        return;
      }

      await db.insert(characterMentorships).values({
        mentorCharacterId: player.characterId,
        apprenticeCharacterId: rookie.characterId,
        status: 'ACTIVE',
      });

      player.apprenticeIds.add(rookie.characterId);
      rookie.mentorId = player.characterId;

      player.session.sendLine(`{G[Mentor] You have taken ${rookie.name} under your wing as an apprentice!{x`);
      rookie.session.sendLine(
        `{G[Mentor] ${player.name} is now your mentor! Group together for +25% XP until Level 20.{x`,
      );
    },
    ['apprentice'],
    { category: 'Social' },
  );

  registry.register(
    'graduate',
    async (player, _args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room || (room.id !== 1 && !room.flags.includes('BANK'))) {
        player.session.sendLine(
          'Visit Town Square (#1) or the Temple of the Dawn with your mentor to graduate.',
        );
        return;
      }
      if (!player.mentorId) {
        player.session.sendLine('You do not have an active mentor.');
        return;
      }
      if (player.level < 20) {
        player.session.sendLine(
          `{YYou must reach Level 20 to graduate from your apprenticeship (Current: Level ${player.level}).{x`,
        );
        return;
      }

      const mentor = world.players.get(player.mentorId);
      if (!mentor || mentor.roomId !== player.roomId) {
        player.session.sendLine(`Your mentor must be present in the room with you to graduate!`);
        return;
      }

      await db
        .update(characterMentorships)
        .set({ status: 'GRADUATED', graduatedAt: new Date() })
        .where(
          and(
            eq(characterMentorships.apprenticeCharacterId, player.characterId),
            eq(characterMentorships.mentorCharacterId, mentor.characterId),
          ),
        );

      player.mentorId = null;
      mentor.apprenticeIds.delete(player.characterId);

      player.gold += 1000;
      player.exp += 500;
      mentor.gold += 1000;
      mentor.exp += 500;

      player.session.sendLine(
        `\r\n{Y*** CONGRATULATIONS! You graduated under Mentor ${mentor.name}! (+1,000 Gold, +500 XP) ***{x`,
      );
      mentor.session.sendLine(
        `\r\n{Y*** Your apprentice ${player.name} has graduated! (+1,000 Gold, +500 XP) ***{x`,
      );

      for (const other of world.players.values()) {
        if (other.characterId !== player.characterId && other.characterId !== mentor.characterId) {
          other.session.sendLine(
            `\r\n{C[Realm News] ${player.name} has graduated from their apprenticeship under ${mentor.name}!{x`,
          );
        }
      }
    },
    [],
    { category: 'Social' },
  );
}
