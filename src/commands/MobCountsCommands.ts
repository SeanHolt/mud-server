import { sprintf } from '../utils/sprintf.js';
import { requireBuilder, sendLinesPaged } from '../world/PlayerUtils.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerMobCountsCommands(registry: CommandRegistry): void {
  registry.register(
    'mobcounts',
    (player, args, world) => {
      if (!requireBuilder(player)) return;

      const currentRoom = world.rooms.get(player.roomId);
      if (!currentRoom) {
        player.session.sendLine('You are not currently in a valid room.');
        return;
      }

      const targetZoneId = args.trim() ? Number.parseInt(args.trim(), 10) : currentRoom.zoneId;
      if (Number.isNaN(targetZoneId) || !world.zones.has(targetZoneId)) {
        player.session.sendLine('Usage: `mobcounts [zoneId]`');
        return;
      }

      const zone = world.zones.get(targetZoneId)!;
      const zoneSpawns = (world.spawnsByZone.get(targetZoneId) ?? []).filter((s) => s.kind === 'MOB');

      // Count currently alive instances of each mob template in this zone
      const liveCountsInZone = new Map<number, number>();
      for (const room of world.rooms.values()) {
        if (room.zoneId !== targetZoneId) continue;
        for (const mob of room.mobs.values()) {
          liveCountsInZone.set(mob.templateId, (liveCountsInZone.get(mob.templateId) ?? 0) + 1);
        }
      }

      // Collect all mob templates belonging to this zone or spawning in this zone
      const mobIds = new Set<number>();
      for (const m of world.mobPrototypes.values()) {
        if (m.zoneId === targetZoneId) mobIds.add(m.id);
      }
      for (const sp of zoneSpawns) {
        mobIds.add(sp.templateId);
      }

      const sortedMobIds = Array.from(mobIds).sort((a, b) => a - b);
      const lines: string[] = [
        `\r\n{Y=== Zone #${zone.id} (${zone.name}) Mob Spawn Counts ==={x`,
        sprintf(
          '  %-7s | %-28s | %-5s | %-7s | %-8s | %-8s | %s',
          'Mob ID',
          'Mob Name',
          'Lvl',
          'Points',
          'PerRoom',
          'PerZone',
          'Live',
        ),
        '  ' + '-'.repeat(84),
      ];

      if (sortedMobIds.length === 0) {
        lines.push('  No mobs are defined or spawned in this zone.');
        sendLinesPaged(player, lines);
        return;
      }

      let totalSpawnPoints = 0;
      let totalZoneLoad = 0;
      let totalLive = 0;

      for (const mobId of sortedMobIds) {
        const proto = world.mobPrototypes.get(mobId);
        const mobName = proto?.shortDesc ?? `Unknown Mob #${mobId}`;
        const mobLvl = proto?.level ?? 0;

        const matchingSpawns = zoneSpawns.filter((sp) => sp.templateId === mobId);
        const spawnPointCount = matchingSpawns.length;
        const maxPerRoom = matchingSpawns.reduce((max, sp) => Math.max(max, sp.maxRoom ?? 1), 0);

        let rawZoneSum = 0;
        let minWorldCap: number | null = null;
        for (const sp of matchingSpawns) {
          rawZoneSum += sp.maxRoom ?? 1;
          if (sp.maxWorld != null) {
            minWorldCap = minWorldCap === null ? sp.maxWorld : Math.min(minWorldCap, sp.maxWorld);
          }
        }
        const perZoneLoad = minWorldCap !== null ? Math.min(rawZoneSum, minWorldCap) : rawZoneSum;
        const liveNow = liveCountsInZone.get(mobId) ?? 0;

        totalSpawnPoints += spawnPointCount;
        totalZoneLoad += perZoneLoad;
        totalLive += liveNow;

        lines.push(
          sprintf(
            '  {W#%-6d{x | %-28.28s | {C%-5d{x | %-7d | %-8d | {G%-8d{x | %d',
            mobId,
            mobName,
            mobLvl,
            spawnPointCount,
            maxPerRoom,
            perZoneLoad,
            liveNow,
          ),
        );
      }

      lines.push('  ' + '-'.repeat(84));
      lines.push(
        sprintf(
          '  {YTotals:{x %d mob template(s) | %d spawn point(s) | %d max zone load | %d currently live',
          sortedMobIds.length,
          totalSpawnPoints,
          totalZoneLoad,
          totalLive,
        ),
      );

      sendLinesPaged(player, lines);
    },
    ['mcounts', 'zcounts'],
    {
      category: 'OLC / Admin',
      builderOnly: true,
      usage: 'mobcounts [zoneId]',
      description:
        'Lists all mobs in the current (or specified) zone with spawn point counts, per-room max, per-zone max, and live counts.',
    },
  );
}
