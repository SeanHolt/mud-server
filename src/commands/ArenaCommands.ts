import { ArenaManager } from '../combat/ArenaManager.js';
import { ItemStats } from '../world/ItemStats.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerArenaCommands(registry: CommandRegistry): void {
  registry.register(
    'duel',
    async (player, args, world) => {
      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || '').toLowerCase();

      if (!sub) {
        player.session.sendLine(
          'Usage: `duel <playerName> [stakeGold]` | `duel accept` | `duel decline` | `duel forfeit` | `duel top`',
        );
        return;
      }

      if (sub === 'top' || sub === 'leaderboard') {
        const rows = await ArenaManager.getTopDuelists(10);
        player.session.sendLine('\r\n{Y=== Grand Arena Duel Champions ==={x');
        if (rows.length === 0) {
          player.session.sendLine('  No arena duels recorded yet. Challenge someone with `duel <player>`!');
          return;
        }
        rows.forEach((r, idx) => {
          const total = r.wins + r.losses;
          const winPct = total > 0 ? Math.round((r.wins / total) * 100) : 0;
          player.session.sendLine(
            `  {W#${String(idx + 1).padEnd(2)}{x {C${r.characterName.padEnd(16)}{x | {G${r.wins}W{x - {R${r.losses}L{x (${winPct}%) | Stakes Won: {Y${r.goldWon}g{x`,
          );
        });
        return;
      }

      if (sub === 'accept') {
        const res = ArenaManager.acceptChallenge(player, world);
        if (!res.ok || !res.duel) {
          player.session.sendLine(`{R${res.message}{x`);
          return;
        }

        const challenger = world.players.get(res.duel.fighterAId)!;
        const room = world.rooms.get(player.roomId);
        const stakeMsg = res.duel.stakeGold > 0 ? ` with a ${res.duel.stakeGold * 2}g total purse` : '';
        room?.broadcast(
          `\r\n{Y*** ARENA DUEL BEGINS: ${challenger.name} vs. ${player.name}${stakeMsg}! Spectators may \`wager <fighter> <gold>\`! ***{x`,
        );
        return;
      }

      if (sub === 'decline') {
        if (ArenaManager.declineChallenge(player, world)) {
          player.session.sendLine('{YYou declined the duel challenge.{x');
        } else {
          player.session.sendLine('You have no pending duel challenges.');
        }
        return;
      }

      if (sub === 'forfeit' || sub === 'yield') {
        const duel = ArenaManager.getActiveDuelForPlayer(player.characterId);
        if (!duel || !player.pvpTargetId) {
          player.session.sendLine('You are not currently in a duel.');
          return;
        }
        const opponent = world.players.get(player.pvpTargetId);
        if (opponent) {
          await ArenaManager.concludeDuel(opponent, player, world, 'accepted the surrender of');
        }
        return;
      }

      // Issue challenge to target player in the same room
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const target = Array.from(room.players.values()).find((p) => p.name.toLowerCase().startsWith(sub));
      if (!target) {
        player.session.sendLine("They aren't here.");
        return;
      }

      const stakeGold = parts[1] ? Number.parseInt(parts[1], 10) : 0;
      if (Number.isNaN(stakeGold) || stakeGold < 0) {
        player.session.sendLine('Stake gold must be 0 or a positive integer.');
        return;
      }

      const res = ArenaManager.issueChallenge(player, target, stakeGold);
      if (!res.ok) {
        player.session.sendLine(`{R${res.message}{x`);
        return;
      }

      const stakeText = stakeGold > 0 ? ` for a {Y${stakeGold} gold{x stake` : '';
      player.session.sendLine(
        `{Y[Arena] You challenge ${target.name} to a safe duel${stakeText}! (Expires in 60s){x`,
      );
      target.session.sendLine(
        `\r\n{Y[Arena] ${player.name} (Lvl ${player.level} ${player.characterClass}) challenges you to a duel${stakeText}! Type \`duel accept\` or \`duel decline\`.{x`,
      );
    },
    [],
    { category: 'Combat' },
  );

  registry.register(
    'arena',
    (player, _args, world) => {
      const duel = ArenaManager.getActiveDuelInRoom(player.roomId);
      if (!duel) {
        player.session.sendLine(
          'There is no active duel in this room right now. Challenge someone with `duel <player> [stakeGold]`!',
        );
        return;
      }

      const fA = world.players.get(duel.fighterAId);
      const fB = world.players.get(duel.fighterBId);
      if (!fA || !fB) return;

      let poolA = 0;
      let poolB = 0;
      for (const w of duel.wagers.values()) {
        if (w.backedFighterId === fA.characterId) poolA += w.amount;
        else if (w.backedFighterId === fB.characterId) poolB += w.amount;
      }

      player.session.sendLine('\r\n{Y=== Live Arena Match & Betting Pool ==={x');
      player.session.sendLine(
        `  Fighter 1 : {C${fA.name}{x (Lvl ${fA.level} ${fA.characterClass}) — HP: {G${fA.hp}/${ItemStats.getEffectiveMaxHp(fA)}{x | Bets: {Y${poolA}g{x`,
      );
      player.session.sendLine(
        `  Fighter 2 : {C${fB.name}{x (Lvl ${fB.level} ${fB.characterClass}) — HP: {G${fB.hp}/${ItemStats.getEffectiveMaxHp(fB)}{x | Bets: {Y${poolB}g{x`,
      );
      player.session.sendLine(
        `  Total Spectator Pool: {Y${poolA + poolB} gold{x | Fighter Stake: {Y${duel.stakeGold * 2} gold{x`,
      );
      player.session.sendLine('\r\nPlace a bet with: `wager <fighterName> <gold>`');
    },
    [],
    { category: 'Combat' },
  );

  registry.register(
    'wager',
    (player, args, world) => {
      const [fighterKw, amountStr] = args.trim().split(/\s+/);
      const amount = Number.parseInt(amountStr ?? '', 10);

      if (!fighterKw || Number.isNaN(amount)) {
        player.session.sendLine('Usage: `wager <fighterName> <goldAmount>`');
        return;
      }

      const room = world.rooms.get(player.roomId);
      const fighter = room
        ? Array.from(room.players.values()).find((p) =>
            p.name.toLowerCase().startsWith(fighterKw.toLowerCase()),
          )
        : undefined;

      if (!fighter) {
        player.session.sendLine("That fighter isn't here.");
        return;
      }

      const res = ArenaManager.placeWager(player, fighter, amount);
      if (!res.ok) {
        player.session.sendLine(`{R${res.message}{x`);
        return;
      }

      player.session.sendLine(`{G[Arena Wager] ${res.message}{x`);
      room?.broadcast(
        `${player.name} places a ${amount} gold spectator wager on ${fighter.name}!`,
        player.characterId,
      );
    },
    ['bet'],
    { category: 'Combat' },
  );
}
