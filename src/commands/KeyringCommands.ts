import type { LiveItem, LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function addKeyToKeyring(player: LivePlayer, item: LiveItem): boolean {
  if (item.itemType !== 'KEY' || item.templateId <= 0) return false;

  if (player.keyring.has(item.templateId)) {
    player.session.sendLine(
      `{DYou already have ${item.shortDesc} on your keyring — the duplicate crumbles to dust.{x`,
    );
    return true;
  }

  player.keyring.add(item.templateId);
  player.session.sendLine(`{Y[Keyring] Added ${item.shortDesc} permanently to your keyring!{x`);
  return true;
}

export function hasKeyForDoor(player: LivePlayer, keyItemId: number | undefined, world: World): boolean {
  if (!keyItemId) return false;

  // 1. Direct match by item template ID on keyring or in inventory
  if (player.keyring.has(keyItemId)) return true;
  if (player.inventory.some((i) => i.templateId === keyItemId)) return true;

  // 2. Match by properties.keyId on any key in inventory or on keyring
  for (const invItem of player.inventory) {
    if (invItem.itemType === 'KEY' && invItem.properties.keyId === keyItemId) return true;
  }
  for (const tplId of player.keyring) {
    const proto = world.itemPrototypes.get(tplId);
    if (proto && proto.properties.keyId === keyItemId) return true;
  }

  return false;
}

export function registerKeyringCommands(registry: CommandRegistry): void {
  registry.register(
    'keyring',
    (player, args, world) => {
      const currentRoom = world.rooms.get(player.roomId);
      const currentZoneId = currentRoom?.zoneId ?? 1;
      const currentZone = world.zones.get(currentZoneId);
      const showAll = args.trim().toLowerCase() === 'all';

      const allKeyProtos = Array.from(world.itemPrototypes.values()).filter((it) => it.itemType === 'KEY');

      if (showAll) {
        player.session.sendLine('\r\n{Y=== Realm Keyring Collection (All Zones) ==={x');
        if (allKeyProtos.length === 0) {
          player.session.sendLine('  No keys exist in the realm yet.');
          return;
        }

        for (const keyProto of allKeyProtos) {
          const zName = world.zones.get(keyProto.zoneId)?.name ?? `Zone #${keyProto.zoneId}`;
          const owned = player.keyring.has(keyProto.id);
          const badge = owned ? '{G[OBTAINED]{x' : '{D[MISSING] {x';
          player.session.sendLine(`  ${badge} ${keyProto.shortDesc.padEnd(32)} — {C${zName}{x`);
        }
        player.session.sendLine(
          `\r\nTotal Keys Collected: {G${player.keyring.size}/${allKeyProtos.length}{x`,
        );
        return;
      }

      const zoneKeys = allKeyProtos.filter((k) => k.zoneId === currentZoneId);
      player.session.sendLine(`\r\n{Y=== Keyring: ${currentZone?.name ?? `Zone #${currentZoneId}`} ==={x`);

      if (zoneKeys.length === 0) {
        player.session.sendLine('  There are no dungeon keys native to this area.');
      } else {
        for (const keyProto of zoneKeys) {
          const owned = player.keyring.has(keyProto.id);
          const badge = owned ? '{G[OBTAINED]{x' : '{D[MISSING] {x';
          player.session.sendLine(`  ${badge} ${keyProto.shortDesc}`);
        }
      }

      player.session.sendLine(
        `\r\nTotal Keys Collected Across All Areas: {G${player.keyring.size}/${allKeyProtos.length}{x (Type \`keyring all\` to view every zone)`,
      );
    },
    ['keys'],
    { category: 'Items' },
  );
}
