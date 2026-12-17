import { PlayerPersistence } from '../db/PlayerPersistence.js';
import { DungeonManager } from '../world/DungeonManager.js';
import type { LivePlayer } from '../world/Entities.js';
import { getActiveMountDef, MOUNTS } from '../world/MountCatalog.js';
import { isAtServiceHub } from '../world/PlayerUtils.js';
import { RiftManager } from '../world/RiftGenerator.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

function isAtStable(player: LivePlayer, world: World): boolean {
  if (isAtServiceHub(player, world, ['SAFE', 'INN', 'STABLE'])) return true;
  player.session.sendLine('You must visit the Royal Stables at Town Square (#1) or a Safe Sanctuary.');
  return false;
}

export function registerMountCommands(registry: CommandRegistry): void {
  registry.register(
    'stable',
    async (player, args, world) => {
      const [subCmd, arg] = args.trim().split(/\s+/);
      const action = (subCmd || 'list').toLowerCase();

      if (action === 'list') {
        player.session.sendLine('\r\n{Y=== Royal Stables & Fast-Travel Network ==={x');
        player.session.sendLine('  {CAvailable Mounts:{x');
        for (const m of Object.values(MOUNTS)) {
          const owned = player.mounts.has(m.key);
          const badge = owned ? '{G[OWNED]  {x' : `{Y[${m.costGold}g]{x`;
          player.session.sendLine(
            `    ${badge} {W${m.key.padEnd(14)}{x (Lvl ${m.minLevel}) - ${m.name} (+${m.bonusCarryCapacity} Bag Slots)`,
          );
          player.session.sendLine(`             ${m.description}`);
        }

        player.session.sendLine('\r\n  {CFast-Travel Zone Hubs (stable travel <zoneId>):{x');
        const travelCost = player.activeMountKey === 'gryphon' ? 25 : 50;
        for (const z of Array.from(world.zones.values()).sort((a, b) => a.id - b.id)) {
          const hubRoom = Array.from(world.rooms.values())
            .filter((r) => r.zoneId === z.id && r.id > 0 && !r.flags.includes('NO_MOB'))
            .sort((a, b) => a.id - b.id)[0];
          if (!hubRoom) continue;
          player.session.sendLine(
            `    [{WZone #${z.id}{x] {G${z.name.padEnd(32)}{x -> ${hubRoom.title} ({Y${travelCost}g{x)`,
          );
        }

        player.session.sendLine(
          '\r\nCommands: `stable buy <mountKey>` | `stable travel <zoneId>` | `mount [key]` | `dismount`',
        );
        return;
      }

      if (action === 'buy') {
        if (!isAtStable(player, world)) return;
        const key = (arg || '').toLowerCase();
        const def = MOUNTS[key];
        if (!def) {
          player.session.sendLine(
            `No mount matching '${arg || ''}'. Type \`stable\` to see available mounts.`,
          );
          return;
        }
        if (player.mounts.has(def.key)) {
          player.session.sendLine(
            `{YYou already own ${def.name}! Summon it anytime with \`mount ${def.key}\`.{x`,
          );
          return;
        }
        if (player.level < def.minLevel) {
          player.session.sendLine(`{RYou must reach Level ${def.minLevel} to ride ${def.name}.{x`);
          return;
        }
        if (player.gold < def.costGold) {
          player.session.sendLine(`{R${def.name} costs ${def.costGold} gold (You have ${player.gold}g).{x`);
          return;
        }

        player.gold -= def.costGold;
        player.mounts.set(def.key, { mountKey: def.key, customName: def.name });
        player.activeMountKey = def.key;
        await PlayerPersistence.savePlayer(player);

        player.session.sendLine(
          `{G*** Purchased ${def.name} for ${def.costGold} gold and mounted up! (+${def.bonusCarryCapacity} carry capacity) ***{x`,
        );
        return;
      }

      if (action === 'travel' || action === 'ride') {
        if (!isAtStable(player, world)) return;
        if (player.targetId || player.pvpTargetId) {
          player.session.sendLine('{RYou cannot fast-travel while in combat!{x');
          return;
        }
        if (
          DungeonManager.getInstanceForPlayer(player.characterId) ||
          RiftManager.getRunForPlayer(player.characterId)
        ) {
          player.session.sendLine('{YExit your active Dungeon or Rift before using Stable Fast-Travel.{x');
          return;
        }

        const zoneId = Number.parseInt(arg ?? '', 10);
        if (Number.isNaN(zoneId) || !world.zones.has(zoneId)) {
          player.session.sendLine(
            'Usage: `stable travel <zoneId>` (type `stable` to view destination Zone IDs)',
          );
          return;
        }

        const travelCost = player.activeMountKey === 'gryphon' ? 25 : 50;
        if (player.gold < travelCost) {
          player.session.sendLine(
            `{RStable Fast-Travel costs ${travelCost} gold (You have ${player.gold}g).{x`,
          );
          return;
        }

        const destRoom = Array.from(world.rooms.values())
          .filter((r) => r.zoneId === zoneId && r.id > 0)
          .sort((a, b) => a.id - b.id)[0];

        if (!destRoom) {
          player.session.sendLine('No valid travel destination found in that zone.');
          return;
        }

        const oldRoom = world.rooms.get(player.roomId);
        player.gold -= travelCost;
        oldRoom?.players.delete(player.characterId);
        oldRoom?.broadcast(
          `${player.name} rides off rapidly toward ${world.zones.get(zoneId)?.name}!`,
          player.characterId,
        );

        player.roomId = destRoom.id;
        destRoom.players.set(player.characterId, player);
        destRoom.broadcast(`${player.name} arrives via the Royal Fast-Travel Courier.`, player.characterId);

        player.session.sendLine(
          `{C[Stable Courier] Paid ${travelCost}g and arrived in ${world.zones.get(zoneId)?.name}!{x`,
        );
        registry.handleLook(player, world);
        return;
      }

      player.session.sendLine('Usage: `stable` | `stable buy <mountKey>` | `stable travel <zoneId>`');
    },
    ['stables'],
    { category: 'Movement' },
  );

  registry.register(
    'mount',
    async (player, args, world) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      const sub = (tokens[0] || '').toLowerCase();

      if (sub === 'rename') {
        if (!player.activeMountKey || !player.mounts.has(player.activeMountKey)) {
          player.session.sendLine('Summon a mount first before renaming it.');
          return;
        }
        const nextName = tokens.slice(1).join(' ').trim().slice(0, 44);
        if (nextName.length < 2) {
          player.session.sendLine('Usage: `mount rename <New Mount Name>`');
          return;
        }
        const owned = player.mounts.get(player.activeMountKey)!;
        owned.customName = nextName;
        await PlayerPersistence.savePlayer(player);
        player.session.sendLine(`{GYour mount is now named: ${nextName}{x`);
        return;
      }

      if (player.mounts.size === 0) {
        player.session.sendLine('You do not own any mounts yet. Visit Town Square (#1) and type `stable`!');
        return;
      }

      const room = world.rooms.get(player.roomId);
      if (room?.flags.includes('INDOORS')) {
        player.session.sendLine('{YYou cannot summon a mount indoors.{x');
        return;
      }

      let chosen = sub ? player.mounts.get(sub) : undefined;
      if (!chosen && sub) {
        chosen = Array.from(player.mounts.values()).find((m) => m.customName.toLowerCase().includes(sub));
      }
      if (!chosen) {
        chosen = Array.from(player.mounts.values())[0];
      }

      if (player.activeMountKey === chosen.mountKey) {
        player.session.sendLine(`You are already riding ${chosen.customName}.`);
        return;
      }

      player.activeMountKey = chosen.mountKey;
      const def = getActiveMountDef(player);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{GYou whistle sharply and mount ${chosen.customName}! (+${def?.bonusCarryCapacity ?? 0} carry capacity, 50% outdoor move cost){x`,
      );
      room?.broadcast(`${player.name} mounts ${chosen.customName}.`, player.characterId);
    },
    [],
    { category: 'Movement' },
  );

  registry.register(
    'dismount',
    async (player, _args, world) => {
      if (!player.activeMountKey) {
        player.session.sendLine('You are not currently mounted.');
        return;
      }
      const prev = player.mounts.get(player.activeMountKey);
      player.activeMountKey = null;
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(`{YYou dismount from ${prev?.customName ?? 'your mount'}.{x`);
      world.rooms.get(player.roomId)?.broadcast(`${player.name} dismounts.`, player.characterId);
    },
    [],
    { category: 'Movement' },
  );
}
