import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { ClassOrderManager } from '../world/ClassOrderManager.js';
import { MATERIALS } from '../world/ProfessionCatalog.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerClassOrderCommands(registry: CommandRegistry): void {
  registry.register(
    'champions',
    async (player, args) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] ?? '').toLowerCase();

      if (sub === 'recruit' || sub === 'hire') {
        const champArg = tokens.slice(1).join(' ');
        if (!champArg) {
          player.session.sendLine('Usage: `champions recruit <championKey>`');
          return;
        }
        const res = ClassOrderManager.recruitChampion(player, champArg);
        player.session.sendLine(res.ok ? res.msg : `{R${res.msg}{x`);
        if (res.ok) await PlayerPersistence.savePlayer(player);
        return;
      }

      const hall = ClassOrderManager.getHallForPlayer(player);
      const state = ClassOrderManager.getOrderState(player);
      const busy = ClassOrderManager.getBusyChampionKeys(state);

      player.session.sendLine(`\r\n{Y=== ${hall.hallName} (${hall.className} Order Champions) ==={x`);
      for (const c of hall.champions) {
        const unlocked = state.unlockedChampions.includes(c.key);
        const statusBadge = !unlocked
          ? `{D[LOCKED — Lvl ${c.minPlayerLevel}, ${c.recruitCostGold}g]{x`
          : busy.has(c.key)
            ? '{Y[ON MISSION]{x'
            : '{G[READY]     {x';
        player.session.sendLine(
          `  ${statusBadge} {W${c.name.padEnd(24)}{x (${c.key}) — ${c.title} | Counters: {C${c.counters}{x`,
        );
      }

      player.session.sendLine(
        '\r\n{DCommands: `champions recruit <key>` | `missions` | `dispatch <missionId> <championKey>` | `missions claim`{x',
      );
    },
    ['orderhall', 'followers'],
    {
      category: 'Progression',
      usage: 'champions | champions recruit <key>',
      description: 'Displays your Class Order Hall champions, hazard counters, and recruitment options.',
    },
  );

  registry.register(
    'missions',
    async (player, args, world) => {
      const sub = args.trim().toLowerCase();
      if (sub === 'claim' || sub === 'collect' || sub === 'complete') {
        const logs = ClassOrderManager.claimCompletedMissions(player, world);
        if (logs.length === 0) {
          player.session.sendLine('{YNo active Order Hall missions have finished yet.{x');
          return;
        }
        for (const line of logs) {
          player.session.sendLine(line);
        }
        await PlayerPersistence.savePlayer(player);
        return;
      }

      const hall = ClassOrderManager.getHallForPlayer(player);
      const state = ClassOrderManager.getOrderState(player);
      const now = Date.now();

      player.session.sendLine(`\r\n{Y=== ${hall.hallName} — Scouting & Command Mission Table ==={x`);
      for (const m of state.missions) {
        const matName = MATERIALS[m.rewardMaterialKey]?.name ?? m.rewardMaterialKey;
        let statusStr = '{G[AVAILABLE]{x';
        if (m.status === 'IN_PROGRESS') {
          const leftMs = Math.max(0, (m.completesAt ?? 0) - now);
          if (leftMs === 0) {
            statusStr = '{C[READY TO CLAIM!]{x';
          } else {
            const mins = Math.ceil(leftMs / 60000);
            statusStr = `{Y[IN PROGRESS — ${mins}m left (${m.assignedChampionKey})]{x`;
          }
        }

        player.session.sendLine(
          `  {W#${m.shortId}{x ${statusStr} {W${m.title}{x (${m.durationMinutes}m) | Hazard: {R${m.hazard}{x`,
        );
        player.session.sendLine(
          `       Rewards: {Y${m.rewardGold}g{x, {C${m.rewardExp} XP{x, {G${m.rewardMaterialQty}x ${matName}{x`,
        );
      }

      player.session.sendLine(
        '\r\n{DUsage: `dispatch <missionId> <championKey>` | `missions claim` | `champions`{x',
      );
    },
    ['missiontable'],
    {
      category: 'Progression',
      usage: 'missions | missions claim',
      description: 'Views your Class Order Hall Mission Table and claims completed champion rewards.',
    },
  );

  registry.register(
    'dispatch',
    async (player, args) => {
      const [idRaw, ...champRest] = args.trim().split(/\s+/).filter(Boolean);
      const missionId = Number.parseInt(idRaw ?? '', 10);
      const champKey = champRest.join(' ');
      if (Number.isNaN(missionId) || !champKey) {
        player.session.sendLine(
          'Usage: `dispatch <missionId> <championKey>` (type `missions` and `champions` to view)',
        );
        return;
      }

      const res = ClassOrderManager.dispatchMission(player, missionId, champKey);
      player.session.sendLine(res.ok ? res.msg : `{R${res.msg}{x`);
      if (res.ok) await PlayerPersistence.savePlayer(player);
    },
    [],
    {
      category: 'Progression',
      usage: 'dispatch <missionId> <championKey>',
      description: 'Dispatches an Order Champion on a timed scouting, gathering, or boss mission.',
    },
  );
}
