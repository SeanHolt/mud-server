import { FeatureFlags } from '../engine/FeatureFlags.js';
import { DungeonManager } from '../world/DungeonManager.js';
import { CommandRegistry } from './CommandRegistry.js';
import { GroupManager } from './GroupCommands.js';

export function registerDungeonCommands(registry: CommandRegistry): void {
  registry.register(
    'dungeon',
    async (player, args, world) => {
      const [subCmd, ...rest] = args.trim().split(/\s+/);
      const action = (subCmd || 'list').toLowerCase();
      const targetArg = rest.join(' ').trim();

      if (action === 'list') {
        player.session.sendLine('\r\n{Y=== Available Dungeons & Raids ==={x');
        if (world.dungeonPrototypes.size === 0) {
          player.session.sendLine('  No dungeons or raids have been configured yet.');
          return;
        }

        for (const d of world.dungeonPrototypes.values()) {
          const minsLeft = await DungeonManager.getRemainingLockoutMinutes(player.characterId, d.id);
          const lockTag = minsLeft > 0 ? `{R[LOCKED: ${minsLeft}m]{x` : '{G[READY]{x';
          const typeTag = d.dungeonType === 'RAID' ? '{M[RAID]   {x' : '{C[DUNGEON]{x';
          player.session.sendLine(
            `  [{W#${d.id}{x] ${typeTag} ${lockTag} {W${d.name.padEnd(24)}{x | Lvl ${d.minLevel}-${d.maxLevel} | Max ${d.maxPlayers}p`,
          );
        }
        player.session.sendLine('\r\nType `dungeon start <id|name>` at Town Square (#1) to enter!');
        return;
      }

      if (action === 'status') {
        const inst = DungeonManager.getInstanceForPlayer(player.characterId);
        if (!inst) {
          player.session.sendLine('You are not inside an instanced dungeon or raid.');
          return;
        }
        let remainingMobs = 0;
        for (const rId of inst.roomIds) {
          remainingMobs += world.rooms.get(rId)?.mobs.size ?? 0;
        }
        player.session.sendLine(`\r\n{M=== Active ${inst.template.dungeonType}: ${inst.template.name} ==={x`);
        player.session.sendLine(
          `  Participants   : ${inst.participantIds.size} / ${inst.template.maxPlayers}`,
        );
        player.session.sendLine(`  Remaining Mobs : ${remainingMobs}`);
        player.session.sendLine(`  Final Boss     : ${inst.bossDefeated ? '{GDEFEATED{x' : '{RALIVE{x'}`);
        player.session.sendLine('\r\nType `dungeon leave` to exit back to Town Square.');
        return;
      }

      if (action === 'leave' || action === 'exit') {
        const inst = DungeonManager.getInstanceForPlayer(player.characterId);
        if (!inst) {
          player.session.sendLine('You are not inside an instanced dungeon or raid.');
          return;
        }
        await DungeonManager.removePlayerFromInstance(player, world, `You exited ${inst.template.name}.`);
        registry.handleLook(player, world);
        return;
      }

      if (action === 'start' || action === 'enter') {
        if (!FeatureFlags.isEnabled('PLAYER_COMBAT')) {
          player.session.sendLine('{YCombat is temporarily suspended by administrators.{x');
          return;
        }
        if (!targetArg) {
          player.session.sendLine(
            'Usage: `dungeon start <id|name>` (type `dungeon list` to see available instances)',
          );
          return;
        }

        const room = world.rooms.get(player.roomId);
        if (!room || (room.id !== 1 && !room.flags.includes('BANK') && !room.flags.includes('SAFE'))) {
          player.session.sendLine(
            'You must visit Town Square (#1) or a Safe Sanctuary to enter a Dungeon or Raid.',
          );
          return;
        }
        if (player.targetId) {
          player.session.sendLine('{RFinish your current fight before entering an instance!{x');
          return;
        }

        const numId = Number.parseInt(targetArg, 10);
        const template = !Number.isNaN(numId)
          ? world.dungeonPrototypes.get(numId)
          : Array.from(world.dungeonPrototypes.values()).find((d) =>
              d.name.toLowerCase().startsWith(targetArg.toLowerCase()),
            );

        if (!template) {
          player.session.sendLine(`No dungeon or raid matching '${targetArg}'. Type \`dungeon list\`.`);
          return;
        }

        const partyMembers = GroupManager.getPartyMembers(player.characterId, world);
        if (partyMembers.length > 0 && GroupManager.getLeaderId(player.characterId) !== undefined) {
          player.session.sendLine('Only your party leader can start a group dungeon or raid!');
          return;
        }

        const members = partyMembers.length > 0 ? partyMembers.filter((m) => m.roomId === room.id) : [player];

        const res = await DungeonManager.startInstance(player, members, template, world);
        if (!res.ok || !res.instance) {
          player.session.sendLine(`{R${res.message}{x`);
          return;
        }

        const entrance = world.rooms.get(res.instance.entranceRoomId)!;
        for (const m of members) {
          world.rooms.get(m.roomId)?.players.delete(m.characterId);
          m.roomId = entrance.id;
          entrance.players.set(m.characterId, m);
          m.session.sendLine(
            `\r\n{M*** You enter ${template.name} [${template.dungeonType}] (${members.length}/${template.maxPlayers} players)! ***{x`,
          );
          registry.handleLook(m, world);
        }
        return;
      }

      player.session.sendLine(
        'Usage: `dungeon list` | `dungeon start <id|name>` | `dungeon status` | `dungeon leave`',
      );
    },
    ['raid', 'dungeons', 'raids'],
    { category: 'General' },
  );
}
