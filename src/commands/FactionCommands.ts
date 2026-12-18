import { sprintf } from '../utils/sprintf.js';
import { type FactionKey, FactionManager, REPUTATION_TIERS } from '../world/FactionManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerFactionCommands(registry: CommandRegistry): void {
  registry.register(
    'reputation',
    async (player, args, world) => {
      const allFactions = FactionManager.getAllFactions(world);
      const query = args.trim().toUpperCase() as FactionKey;
      if (query && allFactions[query]) {
        const def = allFactions[query];
        const rep = FactionManager.getStanding(player, query, world);
        const tier = FactionManager.getTier(rep);
        player.session.sendLine(`\r\n{Y=== ${def.name} (${def.key}) ==={x`);
        player.session.sendLine(`  ${def.description}`);
        player.session.sendLine(`  Current Standing : ${tier.color}${rep} (${tier.name}){x`);
        player.session.sendLine(
          `  Vendor Access    : ${tier.canTrade ? `{GAllowed (${Math.round(tier.priceMultiplier * 100)}% price){x` : '{RRefused (Hostile/KOS){x'}`,
        );
        player.session.sendLine(`  Rival Factions   : ${def.rivals.join(', ') || 'None'}`);
        player.session.sendLine(`  Allied Factions  : ${def.allies.join(', ') || 'None'}`);
        return;
      }

      player.session.sendLine('\r\n{Y=== Realm Faction Standings ==={x');
      player.session.sendLine(
        sprintf(
          '  %-12s | %-24s | %-7s | %-14s | %-10s | %s',
          'Key',
          'Faction',
          'Points',
          'Standing',
          'Vendor',
          'Rivals',
        ),
      );
      player.session.sendLine('  ' + '-'.repeat(94));

      for (const def of Object.values(allFactions)) {
        const rep = FactionManager.getStanding(player, def.key, world);
        const tier = FactionManager.getTier(rep);
        const vendorText = tier.canTrade ? `${Math.round(tier.priceMultiplier * 100)}%` : 'REFUSED';
        player.session.sendLine(
          sprintf(
            '  {C%-12s{x | {W%-24s{x | %-7d | %s%-14s{x | %-10s | {D%s{x',
            def.key,
            def.name,
            rep,
            tier.color,
            tier.name,
            vendorText,
            def.rivals.join(', '),
          ),
        );
      }

      player.session.sendLine(
        '\r\n{DTiers: ' +
          REPUTATION_TIERS.map((t) => `${t.color}${t.name}{D (${t.minRep})`).join(', ') +
          '{x',
      );
      player.session.sendLine(
        'Use `reputation <FACTION_KEY>` (e.g. `reputation MIDGAARD`) for detailed diplomacy.',
      );
    },
    ['rep', 'factions', 'standing'],
    {
      category: 'General',
      usage: 'reputation [factionKey]',
      description:
        'Displays your standing across all realm factions, vendor discounts/refusals, KOS warnings, and rivalries.',
    },
  );
}
