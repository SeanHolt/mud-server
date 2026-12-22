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
      if (sub === 'locate' || sub === 'track' || sub === 'scout') {
        const ev = WorldEventManager.getActiveEvent();
        if (!ev) {
          player.session.sendLine('{DNo world event is currently active.{x');
          return;
        }
        const locs = WorldEventManager.getActiveInvaderLocations(world);
        if (locs.length === 0) {
          player.session.sendLine(
            `${ev.template.bannerColor}[${ev.template.name}] No invasion hostiles are currently active in ${ev.zoneName}.{x`,
          );
          return;
        }
        player.session.sendLine(
          `\r\n${ev.template.bannerColor}=== Active Invasion Sightings in ${ev.zoneName} ==={x`,
        );
        for (const loc of locs) {
          const mobList = loc.enemies
            .map((e) => `${e.shortDesc} (Lvl ${e.level}${e.isBoss ? ' BOSS' : ''})`)
            .join(', ');
          player.session.sendLine(`  {C[Room #${loc.roomId}]{x {W${loc.roomTitle}{x: ${mobList}`);
        }
        player.session.sendLine(
          '\r\n  {DTip: Type `event hunt` while in the event zone to auto-run directly to the nearest enemy!{x',
        );
        return;
      }

      if (sub === 'hunt' || sub === 'seek') {
        const ev = WorldEventManager.getActiveEvent();
        if (!ev) {
          player.session.sendLine('{DNo world event is currently active.{x');
          return;
        }
        if (player.targetId) {
          player.session.sendLine('{RYou cannot auto-hunt while in combat!{x');
          return;
        }

        const locs = WorldEventManager.getActiveInvaderLocations(world);
        if (locs.length === 0) {
          player.session.sendLine('{YAll current wave invaders have been cleared!{x');
          return;
        }

        const targetRoomIds = new Set(locs.map((l) => l.roomId));
        if (targetRoomIds.has(player.roomId)) {
          player.session.sendLine(
            '{GAn invasion enemy is right here in this room! Type `look` or `kill invader`!{x',
          );
          return;
        }

        // BFS from player's current room to nearest room containing an active event enemy
        const heldKeys = new Set<number>(player.keyring);
        for (const it of player.inventory) {
          if (it.itemType === 'KEY') heldKeys.add(it.templateId);
        }

        // BFS from player's current room to nearest room containing an active event enemy
        const visited = new Set<number>([player.roomId]);
        const queue: Array<{
          roomId: number;
          path: Array<{ dir: string; unlockFirst: boolean; openFirst: boolean }>;
        }> = [{ roomId: player.roomId, path: [] }];
        let foundPath: Array<{ dir: string; unlockFirst: boolean; openFirst: boolean }> | null = null;
        let destRoomId = 0;

        while (queue.length > 0) {
          const cur = queue.shift()!;
          const r = world.rooms.get(cur.roomId);
          if (!r) continue;

          for (const [dir, ex] of Object.entries(r.exits)) {
            if (visited.has(ex.targetRoomId) || !world.rooms.has(ex.targetRoomId)) continue;
            const flags = ex.doorFlags ?? [];
            const isLocked = flags.includes('LOCKED');
            if (isLocked && (ex.keyItemId === undefined || !heldKeys.has(ex.keyItemId))) {
              continue;
            }

            const nextPath = [
              ...cur.path,
              {
                dir,
                unlockFirst: isLocked,
                openFirst: isLocked || flags.includes('CLOSED'),
              },
            ];
            if (targetRoomIds.has(ex.targetRoomId)) {
              foundPath = nextPath;
              destRoomId = ex.targetRoomId;
              break;
            }
            visited.add(ex.targetRoomId);
            queue.push({ roomId: ex.targetRoomId, path: nextPath });
          }
          if (foundPath) break;
        }

        if (!foundPath) {
          const runHint = ev.zoneName.split(' ')[0].toLowerCase();
          player.session.sendLine(
            `{YNo direct open path from here—use \`runto ${runHint}\` first to travel to ${ev.zoneName}, then \`event hunt\`!{x`,
          );
          return;
        }

        player.session.commandQueue.length = 0;
        for (const step of foundPath) {
          if (step.unlockFirst) player.session.commandQueue.push(`unlock ${step.dir}`);
          if (step.openFirst) player.session.commandQueue.push(`open ${step.dir}`);
          player.session.commandQueue.push(step.dir);
        }

        const destTitle = world.rooms.get(destRoomId)?.title ?? `Room #${destRoomId}`;
        player.session.sendLine(
          `{G[Event Hunt] Tracking invader to ${destTitle} (#${destRoomId}) — ${foundPath.length} step(s): ${foundPath.map((s) => s.dir).join(' -> ')}{x`,
        );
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
      if (ev.template.kind !== 'BLESSING') {
        player.session.sendLine(
          '  {DTip: Type `event locate` to list enemy room locations, or `event hunt` to auto-run to the nearest invader!{x',
        );
      }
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
