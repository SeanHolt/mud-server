import { GmcpEmitter } from '../network/GmcpEmitter.js';
import type { LiveItem, LiveMob, LivePlayer } from './Entities.js';
import { MercenaryManager } from './MercenaryManager.js';
import type { Room } from './Room.js';
import type { ItemTemplate, World } from './World.js';

export function hasRequiredLevel(player: LivePlayer, requiredLevel: number): boolean {
  if (player.role === 'ADMIN' || player.role === 'BUILDER') return true;
  return player.level >= requiredLevel;
}

/**
 * Parses an optional repeat count argument (e.g., "5", "all", "max") clamped to [1, maxAllowed].
 */
export function parseRepeatCount(rawArg: string | undefined, maxAllowed = 100): number {
  if (!rawArg) return 1;
  const clean = rawArg.trim().toLowerCase();
  if (clean === 'all' || clean === 'max') return Math.max(1, maxAllowed);
  const parsed = Number.parseInt(clean, 10);
  if (Number.isNaN(parsed) || parsed < 1) return 1;
  return Math.min(parsed, maxAllowed);
}

export function matchesKeyword(keywords: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return false;
  return keywords
    .toLowerCase()
    .split(/\s+/)
    .some((k) => k.startsWith(q));
}

export function findInventoryItem(
  player: LivePlayer,
  query: string,
  itemType?: LiveItem['itemType'],
): LiveItem | undefined {
  return player.inventory.find(
    (item) => (!itemType || item.itemType === itemType) && matchesKeyword(item.keywords, query),
  );
}
export function findInventoryItemWithIndex(
  player: LivePlayer,
  query: string,
  itemType?: LiveItem['itemType'],
): { item: LiveItem; index: number } | undefined {
  const index = player.inventory.findIndex(
    (item) => (!itemType || item.itemType === itemType) && matchesKeyword(item.keywords, query),
  );
  if (index === -1) return undefined;
  return { item: player.inventory[index], index };
}

export function findRoomItem(room: Room, query: string): LiveItem | undefined {
  return room.items.find((item) => matchesKeyword(item.keywords, query));
}

export function findRoomMob(room: Room, query: string): LiveMob | undefined {
  for (const mob of room.mobs.values()) {
    if (matchesKeyword(mob.keywords, query)) return mob;
  }
  return undefined;
}

export function findRoomPlayer(room: Room, query: string, excludeCharId?: number): LivePlayer | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  for (const p of room.players.values()) {
    if (excludeCharId !== undefined && p.characterId === excludeCharId) continue;
    if (p.name.toLowerCase().startsWith(q)) return p;
  }
  return undefined;
}

export function findOnlinePlayer(
  world: World,
  query: string,
  excludeCharId?: number,
): LivePlayer | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  for (const p of world.players.values()) {
    if (excludeCharId !== undefined && p.characterId === excludeCharId) continue;
    if (p.name.toLowerCase().startsWith(q)) return p;
  }
  return undefined;
}

/**
 * Checks if a player is at Town Square (#1) or in a room carrying any of the allowed flags.
 */
export function isAtServiceHub(player: LivePlayer, world: World, allowedFlags: string[] = ['SAFE']): boolean {
  const room = world.rooms.get(player.roomId);
  if (!room) return false;
  if (room.id === 1) return true;
  return allowedFlags.some((flag) => room.flags.includes(flag));
}

/**
 * Single source of truth for moving a player (and their active mercenary) between rooms.
 */
export function movePlayerToRoom(
  player: LivePlayer,
  destRoom: Room,
  world: World,
  opts?: {
    departMsg?: string;
    arriveMsg?: string;
    mercDepartMsg?: string;
    mercArriveMsg?: string;
    notifyPlayerMercFollow?: boolean;
  },
): void {
  const activeMerc = MercenaryManager.getActiveMercenary(player);
  const oldRoom = world.rooms.get(player.roomId);
  if (oldRoom) {
    oldRoom.players.delete(player.characterId);
    if (opts?.departMsg) oldRoom.broadcast(opts.departMsg, player.characterId);
    if (activeMerc) {
      oldRoom.broadcast(
        opts?.mercDepartMsg ?? `${activeMerc.name} follows ${player.name} out.`,
        player.characterId,
      );
    }
  }

  player.roomId = destRoom.id;
  destRoom.players.set(player.characterId, player);
  if (opts?.arriveMsg) destRoom.broadcast(opts.arriveMsg, player.characterId);
  if (activeMerc) {
    destRoom.broadcast(
      opts?.mercArriveMsg ?? `${activeMerc.name} arrives alongside ${player.name}.`,
      player.characterId,
    );
    if (opts?.notifyPlayerMercFollow !== false) {
      player.session.sendLine(`{C${activeMerc.name} follows closely behind you.{x`);
    }
  }
  GmcpEmitter.broadcastRoomInfo(oldRoom, world);
  GmcpEmitter.broadcastRoomInfo(destRoom, world);
}

export function teleportPlayerToRoom(
  player: LivePlayer,
  destRoom: Room,
  world: World,
  departMsg?: string,
  arriveMsg?: string,
): void {
  movePlayerToRoom(player, destRoom, world, {
    departMsg,
    arriveMsg,
    notifyPlayerMercFollow: true,
  });
}

/**
 * Resolves paired slots (FINGER -> FINGER_L/R, WRIST -> WRIST_L/R) consistently
 * for both players and mercenaries.
 */
export function resolveWearSlot(
  equipment: Record<string, LiveItem>,
  rawSlot: string,
  onlyEmptySlot = false,
): string | null {
  let targetSlot = rawSlot;
  if (rawSlot === 'FINGER') {
    targetSlot = !equipment['FINGER_L'] ? 'FINGER_L' : !equipment['FINGER_R'] ? 'FINGER_R' : 'FINGER_L';
  } else if (rawSlot === 'WRIST') {
    targetSlot = !equipment['WRIST_L'] ? 'WRIST_L' : !equipment['WRIST_R'] ? 'WRIST_R' : 'WRIST_L';
  }
  if (onlyEmptySlot && equipment[targetSlot]) return null;
  return targetSlot;
}

export function getEffectiveItemMinLevel(item: LiveItem, prestigeTier = 0): number {
  const rawMinLevel = typeof item.properties.minLevel === 'number' ? item.properties.minLevel : 1;
  return Math.max(1, rawMinLevel - prestigeTier * 5);
}
/**
 * Builds a complete, cloned LiveItem from an ItemTemplate so setName and properties
 * are consistently preserved across loot, shops, OLC oload, quest rewards, and DB loads.
 */
export function createLiveItemFromPrototype(
  proto: ItemTemplate,
  overrides?: Record<string, unknown>,
  customName?: string | null,
  instanceId?: number,
): LiveItem {
  return {
    ...(instanceId !== undefined ? { instanceId } : {}),
    templateId: proto.id,
    keywords: proto.keywords,
    shortDesc: customName ?? proto.shortDesc,
    longDesc: proto.longDesc,
    itemType: proto.itemType,
    wearSlot: proto.wearSlot,
    setName: proto.setName,
    properties: { ...proto.properties, ...(overrides ?? {}) },
  };
}

/**
 * Strips ROM `{r`..`{W` / `{x` color tags from a string for plain-text comparisons.
 */
export function stripRomColorTags(text: string): string {
  return text.replace(/\{[a-zA-Z0-9]/g, '');
}

/**
 * Checks whether the player has BUILDER or ADMIN privileges, sending an error if not.
 */
export function requireBuilder(player: LivePlayer): boolean {
  if (player.role === 'BUILDER' || player.role === 'ADMIN') return true;
  player.session.sendLine('You do not have Immortal Builder privileges.');
  return false;
}

/**
 * Checks whether the player has ADMIN privileges, sending an error if not.
 */
export function requireAdmin(player: LivePlayer): boolean {
  if (player.role === 'ADMIN') return true;
  player.session.sendLine('Only Administrators may execute that command.');
  return false;
}

/**
 * Sends multi-line output through the session's automatic pager when available,
 * falling back cleanly to sendLine in mock test sessions.
 */
export function sendLinesPaged(player: LivePlayer, lines: string[]): void {
  if (typeof player.session.sendPaged === 'function') {
    player.session.sendPaged(lines);
  } else {
    for (const line of lines) player.session.sendLine(line);
  }
}
