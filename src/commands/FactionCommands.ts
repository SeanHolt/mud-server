import { sprintf } from '../utils/sprintf.js';
import { FACTIONS, type FactionKey, FactionManager, REPUTATION_TIERS } from '../world/FactionManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerFactionCommands(registry: CommandRegistry): void {
  registry.register(
    'reputation',
    (player, args) => {
      const query = args.trim().toUpperCase() as FactionKey;
      if (query && FACTIONS[query]) {
        const def = FACTIONS[query];
        const rep = FactionManager.getStanding(player, query);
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
        sprintf('  %-24s | %-8s | %-15s | %-12s | %s', 'Faction', 'Points', 'Standing', 'Vendor', 'Rivals'),
      );
      player.session.sendLine('  ' + '-'.repeat(84));

      for (const def of Object.values(FACTIONS)) {
        const rep = FactionManager.getStanding(player, def.key);
        const tier = FactionManager.getTier(rep);
        const vendorText = tier.canTrade ? `${Math.round(tier.priceMultiplier * 100)}% price` : 'REFUSED';
        player.session.sendLine(
          sprintf(
            '  {W%-24s{x | %-8d | %s%-15s{x | %-12s | {D%s{x',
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
