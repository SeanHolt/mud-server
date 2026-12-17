import { type AdminLogCategory, AdminLogManager } from '../world/AdminLogManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

const ALL_CATEGORIES: AdminLogCategory[] = [
  'SYSTEM',
  'COMBAT',
  'BOSS',
  'ECONOMY',
  'PROGRESSION',
  'SECURITY',
  'AI',
];

export function registerAdminLogCommands(registry: CommandRegistry): void {
  registry.register(
    'adminlog',
    (player, args) => {
      if (!AdminLogManager.canReceiveLogs(player)) {
        player.session.sendLine('You do not have permission to access the Admin Log channel.');
        return;
      }

      const parts = args.trim().split(/\s+/).filter(Boolean);
      const sub = (parts[0] || '').toLowerCase();

      if (!sub || sub === 'status') {
        const enabled = AdminLogManager.isEnabled(player);
        const muted = AdminLogManager.getMutedCategories(player);
        player.session.sendLine('\r\n{M=== Immortal Admin Log Channel ==={x');
        player.session.sendLine(`  Live Stream : ${enabled ? '{GENABLED{x' : '{RDISABLED{x'}`);
        player.session.sendLine(
          `  Categories  : ${ALL_CATEGORIES.map((c) => (muted.has(c) ? `{D${c}(muted){x` : `{C${c}{x`)).join(', ')}`,
        );
        player.session.sendLine(
          '  Commands    : `adminlog on|off`, `adminlog tail [count] [category]`, `adminlog filter <category>`',
        );
        return;
      }

      if (sub === 'on' || sub === 'enable') {
        AdminLogManager.setEnabled(player, true);
        player.session.sendLine('{G[AdminLog] Live Admin Log channel ENABLED.{x');
        return;
      }

      if (sub === 'off' || sub === 'disable') {
        AdminLogManager.setEnabled(player, false);
        player.session.sendLine('{Y[AdminLog] Live Admin Log channel DISABLED.{x');
        return;
      }

      if (sub === 'filter' || sub === 'mute' || sub === 'toggle') {
        const cat = (parts[1] || '').toUpperCase() as AdminLogCategory;
        if (!ALL_CATEGORIES.includes(cat)) {
          player.session.sendLine(`Valid categories: ${ALL_CATEGORIES.join(', ')}`);
          return;
        }
        const nowMuted = AdminLogManager.toggleCategoryMute(player, cat);
        player.session.sendLine(
          nowMuted
            ? `{Y[AdminLog] Muted ${cat} events on your live feed.{x`
            : `{G[AdminLog] Unmuted ${cat} events on your live feed.{x`,
        );
        return;
      }

      if (sub === 'tail' || sub === 'history' || sub === 'recent') {
        const count = Math.min(100, Math.max(1, Number.parseInt(parts[1] ?? '20', 10) || 20));
        const maybeCat = (parts[2] || '').toUpperCase() as AdminLogCategory;
        const catFilter = ALL_CATEGORIES.includes(maybeCat) ? maybeCat : undefined;
        const entries = AdminLogManager.getRecent(count, catFilter);

        player.session.sendLine(`\r\n{M=== Recent Admin Logs (${entries.length}) ==={x`);
        if (entries.length === 0) {
          player.session.sendLine('  No admin log entries recorded yet.');
          return;
        }
        for (const e of entries) {
          const timeStr = new Date(e.timestamp).toISOString().slice(11, 19);
          player.session.sendLine(`  {D#${e.id} [${timeStr}]{x {C[${e.category}]{x ${e.message}`);
        }
        return;
      }

      player.session.sendLine('Usage: `adminlog [on|off|status|tail [count] [category]|filter <category>]`');
    },
    ['alog', 'wizlog'],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'adminlog [on|off|status|tail [count] [category]|filter <category>]',
      description:
        'Toggles live server event streaming on the Admin Log channel and views recent system/combat/boss/economy logs.',
    },
  );
}
