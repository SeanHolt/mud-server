import { EndlessTowerManager, TOWER_SET_SHOP } from '../world/EndlessTowerManager.js';
import { hasRequiredLevel, isAtServiceHub } from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';
import { GroupManager } from './GroupCommands.js';

export function registerTowerCommands(registry: CommandRegistry): void {
  registry.register(
    'tower',
    (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || 'status').toLowerCase();
      const tokens = EndlessTowerManager.getTokens(player);
      const bestFloor = EndlessTowerManager.getHighestFloor(player);

      if (sub === 'status' || sub === 'info') {
        const active = EndlessTowerManager.getRunForPlayer(player);
        player.session.sendLine('\r\n{M=== The Endless Astral Spire ==={x');
        player.session.sendLine(
          `  Personal Best Floor : {YFloor ${bestFloor}{x  |  Tower Tokens: {G${tokens}{x`,
        );
        player.session.sendLine(
          `  Active Run          : ${active ? `{CFloor ${active.floor} (${active.lootQueue.length} items queued){x` : '{DNone{x'}`,
        );
        player.session.sendLine(
          '\r\nCommands: `tower start`, `tower leave`, `tower loot`, `tower roll <#>`, `tower pass <#>`, `tower shop`, `tower redeem <slot>`',
        );
        return;
      }

      if (sub === 'start' || sub === 'enter') {
        if (EndlessTowerManager.getRunForPlayer(player)) {
          player.session.sendLine(
            'You already have an active or unrolled Endless Tower run (`tower leave` or `tower loot`).',
          );
          return;
        }
        if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
          player.session.sendLine(
            'You must gather at Town Square (#1) or any Safe Sanctuary to enter the Endless Spire.',
          );
          return;
        }
        if (!hasRequiredLevel(player, 50)) {
          player.session.sendLine('{RYou must reach at least Level 50 to challenge the Endless Spire.{x');
          return;
        }

        const party = GroupManager.getPartyMembers(player.characterId, world).filter(
          (m) => m.roomId === player.roomId,
        );
        const members = party.length > 0 ? party : [player];
        for (const m of members) {
          if (!hasRequiredLevel(m, 50)) {
            player.session.sendLine(`{RParty member ${m.name} must be at least Level 50.{x`);
            return;
          }
        }

        EndlessTowerManager.startRun(members, world);
        return;
      }

      if (sub === 'leave' || sub === 'finish' || sub === 'exit') {
        const run = EndlessTowerManager.finishRun(player, world);
        if (!run) {
          player.session.sendLine('You are not inside an active Endless Spire run.');
        }
        return;
      }

      if (sub === 'loot' || sub === 'queue') {
        const run = EndlessTowerManager.getRunForPlayer(player);
        if (!run || run.lootQueue.length === 0) {
          player.session.sendLine('Your Tower Loot Queue is currently empty.');
          return;
        }
        player.session.sendLine(
          `\r\n{Y=== Endless Spire Loot Chest (${run.completed ? 'READY TO ROLL' : 'IN PROGRESS — use `tower leave` to end & roll'}) ==={x`,
        );
        for (const entry of run.lootQueue) {
          const status = entry.awardedTo
            ? `{G[Won by ${entry.awardedTo}]{x`
            : run.completed
              ? '{Y[Open — `tower roll ' + entry.id + '`]{x'
              : '{D[Locked until run ends]{x';
          player.session.sendLine(
            `  #${entry.id} (Floor ${entry.floor}) ${entry.item.shortDesc} — ${status}`,
          );
        }
        return;
      }

      if (sub === 'roll' || sub === 'pass') {
        const id = Number.parseInt(parts[1] ?? '', 10);
        if (Number.isNaN(id)) {
          player.session.sendLine(`Usage: \`tower ${sub} <lootId>\``);
          return;
        }
        if (!EndlessTowerManager.rollOnLoot(player, id, sub === 'pass', world)) {
          player.session.sendLine(
            'That item is not available for rolling (finish the run with `tower leave` first).',
          );
        }
        return;
      }

      if (sub === 'shop' || sub === 'redeem') {
        const pick = (parts[1] || '').toLowerCase();
        if (!pick) {
          const bonusTiers = Math.floor(bestFloor / 5);
          player.session.sendLine(
            `\r\n{M=== Endless Spire Quartermaster (Tokens: ${tokens} | Best Floor: ${bestFloor} -> +${bonusTiers} Tier Bonus) ==={x`,
          );
          for (const entry of TOWER_SET_SHOP) {
            const preview = EndlessTowerManager.buildScaledTowerItem(entry, bestFloor);
            player.session.sendLine(
              `  {W%-8s{x | %-8s | {G%2d Tokens{x | %s`,
              entry.key,
              entry.wearSlot,
              entry.cost,
              preview.shortDesc,
            );
          }
          player.session.sendLine(
            '\r\nFull Set Bonus (16/16 Equipped): +160 AC, +18 All Stats, +3500 HP/Mana, +40 Hit/Dam, Permanent Haste/Sanctuary/Fireshield!',
          );
          player.session.sendLine(
            'Usage: `tower redeem <slotKey>` (e.g. `tower redeem weapon`, `tower redeem bracer`, `tower redeem ring`)',
          );
          return;
        }

        if (!isAtServiceHub(player, world, ['SAFE', 'INN'])) {
          player.session.sendLine('Visit Town Square (#1) or a Safe Sanctuary to redeem Tower Tokens.');
          return;
        }
        const entry = TOWER_SET_SHOP.find((i) => i.key === pick);
        if (!entry) {
          player.session.sendLine('Invalid item slot. Type `tower shop` to view available Tower Set gear.');
          return;
        }
        if (tokens < entry.cost) {
          player.session.sendLine(`{RYou need ${entry.cost} Tower Tokens (you have ${tokens}).{x`);
          return;
        }

        player.flags['tower_tokens'] = tokens - entry.cost;
        const forged = EndlessTowerManager.buildScaledTowerItem(entry, bestFloor, world);
        player.inventory.push(forged);
        player.session.sendLine(
          `{GYou redeem ${entry.cost} Tower Tokens for ${forged.shortDesc} (scaled to your Floor ${bestFloor} record)!{x`,
        );
        return;
      }

      player.session.sendLine(
        'Usage: `tower [status|start|leave|loot|roll <#>|pass <#>|shop|redeem <slot>]`',
      );
    },
    ['spire', 'endless'],
    {
      category: 'Combat',
      usage: 'tower [status|start|leave|loot|roll <#>|pass <#>|shop|redeem <slot>]',
      description:
        'Climbs the Endless Astral Spire with auto-advancing floors, group loot roll chests, and floor-scaled Tower Set gear.',
    },
  );
}
