import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isAtBank(player: LivePlayer, world: World): boolean {
  const room = world.rooms.get(player.roomId);
  if (!room) return false;
  if (room.flags.includes('BANK') || room.id === 1) return true;
  player.session.sendLine('You must visit a Bank or the Temple of the Dawn (#1) to access your vault.');
  return false;
}

export function registerBankCommands(registry: CommandRegistry): void {
  registry.register(
    'balance',
    (player, _args, world) => {
      if (!isAtBank(player, world)) return;
      player.session.sendLine('\r\n{Y=== Royal Vault & Bank Account ==={x');
      player.session.sendLine(`  Gold on Hand : {Y${player.gold} gold{x`);
      player.session.sendLine(`  Bank Vault   : {G${player.bankGold} gold{x`);
      player.session.sendLine(`  Total Wealth : {W${player.gold + player.bankGold} gold{x`);
      player.session.sendLine('\r\nCommands: `deposit <amount|all>` | `withdraw <amount|all>`');
    },
    ['bal'],
    { category: 'Shops' },
  );

  registry.register(
    'deposit',
    async (player, args, world) => {
      if (!isAtBank(player, world)) return;
      const raw = args.trim().toLowerCase();
      if (!raw) {
        player.session.sendLine('Usage: `deposit <amount|all>`');
        return;
      }

      const amount = raw === 'all' ? player.gold : Number.parseInt(raw, 10);
      if (Number.isNaN(amount) || amount <= 0) {
        player.session.sendLine('Specify a positive gold amount or `all`.');
        return;
      }
      if (player.gold < amount) {
        player.session.sendLine(`{RYou only have ${player.gold} gold on hand.{x`);
        return;
      }

      player.gold -= amount;
      player.bankGold += amount;
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{G[Bank] Deposited ${amount} gold. (On hand: ${player.gold}g | Vault: ${player.bankGold}g){x`,
      );
    },
    [],
    { category: 'Shops' },
  );

  registry.register(
    'withdraw',
    async (player, args, world) => {
      if (!isAtBank(player, world)) return;
      const raw = args.trim().toLowerCase();
      if (!raw) {
        player.session.sendLine('Usage: `withdraw <amount|all>`');
        return;
      }

      const amount = raw === 'all' ? player.bankGold : Number.parseInt(raw, 10);
      if (Number.isNaN(amount) || amount <= 0) {
        player.session.sendLine('Specify a positive gold amount or `all`.');
        return;
      }
      if (player.bankGold < amount) {
        player.session.sendLine(`{RYour bank vault only holds ${player.bankGold} gold.{x`);
        return;
      }

      player.bankGold -= amount;
      player.gold += amount;
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{Y[Bank] Withdrew ${amount} gold. (On hand: ${player.gold}g | Vault: ${player.bankGold}g){x`,
      );
    },
    [],
    { category: 'Shops' },
  );
}
