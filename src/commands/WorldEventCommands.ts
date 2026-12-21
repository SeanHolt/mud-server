import { WORLD_EVENT_TEMPLATES, WorldEventManager } from '../world/WorldEventManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerWorldEventCommands(registry: CommandRegistry): void {
  registry.register(
    'events',
    (player, args, world) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] ?? '').toLowerCase();

      if (sub === 'start') {
        if (player.role !== 'BUILDER' && player.role !== 'ADMIN') {
          player.session.sendLine('{ROnly Builders and Admins can manually start world events.{x');
          return;
        }
        const keyArg =
          tokens[1] && tokens[1].toLowerCase() !== 'random' ? tokens[1].toLowerCase() : undefined;
        const zoneArg = tokens[2] ? Number.parseInt(tokens[2], 10) : undefined;
        const started = WorldEventManager.startEvent(
          world,
          keyArg,
          zoneArg && !Number.isNaN(zoneArg) ? zoneArg : undefined,
        );
        if (!started) {
          player.session.sendLine('{RFailed to start world event.{x');
        }
        return;
      }

      if (sub === 'stop' || sub === 'end') {
        if (player.role !== 'BUILDER' && player.role !== 'ADMIN') {
          player.session.sendLine('{ROnly Builders and Admins can stop world events.{x');
          return;
        }
        if (!WorldEventManager.getActiveEvent()) {
          player.session.sendLine('{DNo world event is currently active.{x');
          return;
        }
        WorldEventManager.stopActiveEvent(world, `Ended by ${player.name}.`);
        return;
      }

      const ev = WorldEventManager.getActiveEvent();
      player.session.sendLine('\r\n{Y=== Dynamic World Events & Regional Invasions ==={x');

      if (!ev) {
        player.session.sendLine('  {DNo world event or invasion is active at this moment.{x');
        player.session.sendLine('\r\n  {CRotating Event Catalog:{x');
        for (const t of WORLD_EVENT_TEMPLATES) {
          player.session.sendLine(`    - ${t.bannerColor}${t.name}{x (${t.key}): ${t.summary}`);
        }
        if (player.role === 'BUILDER' || player.role === 'ADMIN') {
          player.session.sendLine('\r\n  {DAdmin: `event start <key|random> [zoneId]` | `event stop`{x');
        }
        return;
      }

      const remainingSec = Math.max(0, Math.ceil((ev.expiresAt - Date.now()) / 1000));
      const mins = Math.floor(remainingSec / 60);
      const secs = remainingSec % 60;
      const xpPct = Math.round((ev.template.xpMultiplier - 1) * 100);

      player.session.sendLine(
        `  {WActive Event :{x ${ev.template.bannerColor}${ev.template.name}{x [${ev.template.kind}]`,
      );
      player.session.sendLine(`  {WTarget Region:{x {C${ev.zoneName}{x (Zone #${ev.zoneId})`);
      player.session.sendLine(`  {WTime Left    :{x ${mins}m ${secs}s`);
      player.session.sendLine(
        `  {WModifiers    :{x {G+${xpPct}% Zone XP{x, {Y+${ev.template.goldBonusPct}% Gold{x`,
      );
      if (ev.template.kind !== 'BLESSING') {
        player.session.sendLine(
          `  {WInvasion Wave:{x Wave ${ev.currentWave}/2 (${ev.spawnedInstanceIds.size} hostile(s) remaining)`,
        );
      }

      if (ev.contributions.size > 0) {
        player.session.sendLine('\r\n  {CTop Event Contributors:{x');
        const top = Array.from(ev.contributions.values())
          .sort((a, b) => b.score - a.score)
          .slice(0, 5);
        top.forEach((c, idx) => {
          player.session.sendLine(`    #${idx + 1} {W${c.name}{x — ${c.kills} kills (${c.score} pts)`);
        });
      }

      const runHint = ev.zoneName.split(' ')[0].toLowerCase();
      player.session.sendLine(
        `\r\n  {DTip: Type \`runto ${runHint}\` to auto-run directly to ${ev.zoneName}!{x`,
      );
    },
    ['event', 'invasion'],
    {
      category: 'World',
      usage: 'events | event start <key|random> [zoneId] | event stop',
      description:
        'Displays active dynamic world events, regional invasion waves, zone XP/gold modifiers, and contributor standings.',
    },
  );
}
