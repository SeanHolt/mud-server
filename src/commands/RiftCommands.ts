import { FeatureFlags } from '../engine/FeatureFlags.js';
import { ItemStats } from '../world/ItemStats.js';
import { RiftManager } from '../world/RiftGenerator.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { GroupManager } from './GroupCommands.js';

export function registerRiftCommands(registry: CommandRegistry): void {
  registry.register(
    'rift',
    async (player, args, world) => {
      const [subCmd, arg] = args.trim().split(/\s+/);
      const action = (subCmd || 'status').toLowerCase();

      if (action === 'top' || action === 'leaderboard') {
        const top = await RiftManager.getTopLeaderboard(10);
        player.session.sendLine('\r\n{Y=== Endless Rift Deepest Floor Leaderboard ==={x');
        if (top.length === 0) {
          player.session.sendLine('  No Rift runs have been recorded yet. Type `rift start` in Town Square!');
          return;
        }
        top.forEach((row, idx) => {
          const remortTag = row.remortTier > 0 ? `{M[R${row.remortTier}]{x ` : '';
          player.session.sendLine(
            `  {Y#${String(idx + 1).padStart(2)}{x ${remortTag}{W${row.characterName.padEnd(15)}{x (${row.characterClass.padEnd(7)}) — Floor {G${String(row.deepestFloor).padStart(2)}{x in {C${row.clearTimeSeconds}s{x`,
          );
        });
        return;
      }

      if (action === 'start' || action === 'enter') {
        if (!FeatureFlags.isEnabled('PLAYER_COMBAT')) {
          player.session.sendLine('{YCombat is temporarily suspended by administrators.{x');
          return;
        }
        if (RiftManager.getRunForPlayer(player.characterId)) {
          player.session.sendLine(
            '{YYou are already inside an active Rift run! Use `rift leave` to exit first.{x',
          );
          return;
        }
        const room = world.rooms.get(player.roomId);
        if (!room || (room.id !== 1 && !room.flags.includes('BANK') && !room.flags.includes('SAFE'))) {
          player.session.sendLine(
            'You must visit Town Square (#1) or a Safe Sanctuary to open an Endless Rift.',
          );
          return;
        }
        if (player.targetId) {
          player.session.sendLine('{RFinish your current fight before entering the Rift!{x');
          return;
        }

        const partyMembers = GroupManager.getPartyMembers(player.characterId, world);
        if (partyMembers.length > 0 && partyMembers[0].characterId !== player.characterId) {
          // Check if player is actually the party leader
          const leaderId = GroupManager.getLeaderId(player.characterId);
          if (leaderId !== undefined) {
            player.session.sendLine('Only your party leader can start a group Rift run!');
            return;
          }
        }

        const eligibleMembers =
          partyMembers.length > 0
            ? partyMembers.filter((m) => m.roomId === room.id && !RiftManager.getRunForPlayer(m.characterId))
            : [player];

        const run = RiftManager.startRun(player, eligibleMembers, world);
        const destRoom = world.rooms.get(run.entranceRoomId)!;

        for (const member of eligibleMembers) {
          world.rooms.get(member.roomId)?.players.delete(member.characterId);
          member.roomId = destRoom.id;
          destRoom.players.set(member.characterId, member);
          member.session.sendLine(
            `\r\n{M*** A swirling dimensional portal pulls you into the Endless Rift (Floor 1)! ***{x`,
          );
          registry.handleLook(member, world);
        }
        return;
      }

      const run = RiftManager.getRunForPlayer(player.characterId);
      if (!run) {
        player.session.sendLine('You are not in a Rift run. Commands: `rift start` | `rift top`');
        return;
      }

      if (action === 'status' || action === 'boons') {
        player.session.sendLine(`\r\n{M=== Active Rift Run (Floor ${run.floor}) ==={x`);
        player.session.sendLine(
          `  Guardian Status: ${run.guardianDefeated ? '{GDEFEATED (Portal Open){x' : '{RALIVE{x'}`,
        );
        player.session.sendLine('  {CActive Boons:{x');
        if (run.boons.length === 0) {
          player.session.sendLine('    None yet — defeat the Floor Guardian to claim your first boon!');
        } else {
          for (const b of run.boons) {
            player.session.sendLine(`    - {W${b.name}{x: ${b.description}`);
          }
        }
        if (run.pendingBoonChoices.length > 0) {
          player.session.sendLine('\r\n  {YUnclaimed Boon Choices (`rift boon <1-3>`):{x');
          run.pendingBoonChoices.forEach((b, i) => {
            player.session.sendLine(`    [${i + 1}] {W${b.name}{x - ${b.description}`);
          });
        }
        player.session.sendLine(
          '\r\nCommands: `rift boon <1-3>` | `rift descend` | `rift leave` | `rift top`',
        );
        return;
      }

      if (action === 'boon') {
        if (player.characterId !== run.leaderId) {
          player.session.sendLine('Only the run leader can select the Rift Boon.');
          return;
        }
        if (run.pendingBoonChoices.length === 0) {
          player.session.sendLine('There are no pending Rift Boons to claim right now.');
          return;
        }
        const idx = Number.parseInt(arg ?? '', 10) - 1;
        const chosen = run.pendingBoonChoices[idx];
        if (!chosen) {
          player.session.sendLine('Choose a valid boon number (1, 2, or 3).');
          return;
        }

        run.boons.push(chosen);
        run.pendingBoonChoices = [];

        for (const charId of run.participantIds) {
          const p = world.players.get(charId);
          p?.session.sendLine(`\r\n{G[Rift Boon Selected] ${chosen.name}: ${chosen.description}{x`);
        }
        return;
      }

      if (action === 'descend' || action === 'next') {
        if (player.characterId !== run.leaderId) {
          player.session.sendLine('Only the run leader can descend to the next floor.');
          return;
        }
        if (!run.guardianDefeated) {
          player.session.sendLine("{RYou must defeat this floor's Guardian before descending!{x");
          return;
        }
        if (player.roomId !== run.bossRoomId) {
          player.session.sendLine('Return to the Guardian Sanctum where the descent portal opened.');
          return;
        }
        if (run.pendingBoonChoices.length > 0) {
          player.session.sendLine('{YClaim your Rift Boon (`rift boon <1-3>`) before descending!{x');
          return;
        }

        run.floor += 1;
        RiftManager.generateFloor(run, world);
        const nextEntrance = world.rooms.get(run.entranceRoomId)!;

        for (const charId of run.participantIds) {
          const member = world.players.get(charId);
          if (!member) continue;
          world.rooms.get(member.roomId)?.players.delete(member.characterId);
          member.targetId = undefined;
          member.roomId = nextEntrance.id;
          nextEntrance.players.set(member.characterId, member);

          // Restore 35% HP & Mana between floors
          const maxHp = ItemStats.getEffectiveMaxHp(member);
          const maxMana = ItemStats.getEffectiveMaxMana(member);
          member.hp = Math.min(maxHp, member.hp + Math.floor(maxHp * 0.35));
          member.mana = Math.min(maxMana, member.mana + Math.floor(maxMana * 0.35));

          member.session.sendLine(
            `\r\n{M*** You step through the portal into Endless Rift Floor ${run.floor}! (+35% Vitals Restored) ***{x`,
          );
          registry.handleLook(member, world);
        }
        return;
      }

      if (action === 'leave' || action === 'exit' || action === 'abandon') {
        await RiftManager.endRun(run, world, `${player.name} abandoned the Rift run.`);
        return;
      }

      player.session.sendLine(
        'Usage: `rift start` | `rift status` | `rift boon <1-3>` | `rift descend` | `rift leave` | `rift top`',
      );
    },
    ['rifts'],
    { category: 'General' },
  );
}
