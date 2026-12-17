import { sprintf } from '../utils/sprintf.js';
import { BOON_CATALOG, type BoonKey, BoonManager } from '../world/BoonManager.js';
import { findOnlinePlayer } from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerBoonCommands(registry: CommandRegistry): void {
  // Player & Staff command: inspect active realm-wide and personal divine blessings
  registry.register(
    'boons',
    (player) => {
      const active = BoonManager.getActiveBoonsForPlayer(player);
      player.session.sendLine('\r\n{Y=== Active Divine Boons & Realm Blessings ==={x');
      if (active.length === 0) {
        player.session.sendLine('  No active divine boons are currently blessing you or the realm.');
        return;
      }

      const now = Date.now();
      for (const b of active) {
        const def = BOON_CATALOG[b.key];
        const remSec = Math.max(1, Math.ceil((b.expiresAt - now) / 1000));
        const mins = Math.floor(remSec / 60);
        const secs = remSec % 60;
        const scopeTag = b.scope === 'REALM' ? '{C[REALM]   {x' : '{M[PERSONAL]{x';
        player.session.sendLine(
          sprintf(
            '  %s {W%-22.22s{x (%02d:%02d remaining) — %s',
            scopeTag,
            def.label,
            mins,
            secs,
            def.description,
          ),
        );
      }
    },
    ['blessings'],
    { category: 'General' },
  );

  // Staff command: bestow <all|playerName> <boonKey|all|clear> [minutes]
  registry.register(
    'bestow',
    (player, args, world) => {
      if (player.role !== 'ADMIN' && player.role !== 'BUILDER') {
        player.session.sendLine('Only Immortal Builders and Administrators may bestow divine boons.');
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      if (parts.length < 2) {
        player.session.sendLine('\r\n{Y=== Immortal Bestowal Command ==={x');
        player.session.sendLine(
          '  Usage: `bestow <all|playerName> <boon|all|clear> [minutes]` (Default: 30 mins)',
        );
        player.session.sendLine('  Available Boons:');
        for (const def of Object.values(BOON_CATALOG)) {
          player.session.sendLine(sprintf('    {C%-15s{x - %s', def.key.toLowerCase(), def.description));
        }
        return;
      }

      const targetArg = parts[0].toLowerCase();
      const boonArg = parts[1].toUpperCase();
      const durationMin = Math.max(1, Math.min(1440, Number.parseInt(parts[2] ?? '30', 10) || 30));

      if (targetArg === 'all') {
        if (boonArg === 'CLEAR') {
          BoonManager.clearAllBoons();
          player.session.sendLine('{Y[Bestow] Cleared all active Realm-Wide Divine Boons.{x');
          return;
        }
        if (boonArg === 'ALL') {
          for (const key of Object.keys(BOON_CATALOG) as BoonKey[]) {
            BoonManager.grantGlobalBoon(key, durationMin, player.name, world);
          }
          return;
        }
        if (!(boonArg in BOON_CATALOG)) {
          player.session.sendLine(
            `Unknown boon '${parts[1]}'. Type \`bestow\` with no args to see valid boons.`,
          );
          return;
        }
        BoonManager.grantGlobalBoon(boonArg as BoonKey, durationMin, player.name, world);
        return;
      }

      const target = findOnlinePlayer(world, targetArg);
      if (!target) {
        player.session.sendLine(`No online player found matching '${parts[0]}'.`);
        return;
      }

      if (boonArg === 'CLEAR') {
        BoonManager.clearAllBoons(target.characterId);
        player.session.sendLine(`{Y[Bestow] Cleared all personal Divine Boons on ${target.name}.{x`);
        return;
      }
      if (boonArg === 'ALL') {
        for (const key of Object.keys(BOON_CATALOG) as BoonKey[]) {
          BoonManager.grantPlayerBoon(target, key, durationMin, player.name);
        }
        player.session.sendLine(
          `{G[Bestow] Bestowed ALL Divine Boons onto ${target.name} for ${durationMin}m!{x`,
        );
        return;
      }
      if (!(boonArg in BOON_CATALOG)) {
        player.session.sendLine(
          `Unknown boon '${parts[1]}'. Type \`bestow\` with no args to see valid boons.`,
        );
        return;
      }

      BoonManager.grantPlayerBoon(target, boonArg as BoonKey, durationMin, player.name);
      if (target.characterId !== player.characterId) {
        player.session.sendLine(
          `{G[Bestow] Bestowed ${BOON_CATALOG[boonArg as BoonKey].label} onto ${target.name} for ${durationMin}m!{x`,
        );
      }
    },
    [],
    { category: 'OLC / Admin', builderOnly: true },
  );
}
