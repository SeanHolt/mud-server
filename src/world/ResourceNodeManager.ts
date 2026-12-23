import type { LiveItem } from './Entities.js';
import type { Room } from './Room.js';
import type { World } from './World.js';

export type ResourceNodeKind = 'MINING' | 'HERBALISM';

const NODE_RESPAWN_MS = 3 * 60 * 1000;
const roomNodeCooldowns = new Map<number, number>();

const MINING_TERRAIN_REGEX =
  /\b(mine|mining|cavern|cave|mountain|peak|crag|ridge|canyon|quarry|tunnel|depths|chasm|volcan|gorge|cliff|ore|smith|forge)\b/i;

const HERB_TERRAIN_REGEX =
  /\b(forest|woods|woodland|grove|glade|meadow|fen|bog|swamp|marsh|garden|vale|jungle|thicket|wilds|moss|bloom|herb|orchard)\b/i;

const FISHING_TERRAIN_REGEX =
  /\b(water|river|lake|sea|ocean|dock|pier|stream|pond|fen|bog|trench|harbor|bay|shore|lagoon|brook|canal)\b/i;

export class ResourceNodeManager {
  public static getRoomNodeKind(room: Room): ResourceNodeKind | null {
    if (room.id <= 1 || room.flags.includes('FOR_SALE')) return null;
    if (room.flags.includes('NODE_MINE')) return 'MINING';
    if (room.flags.includes('NODE_HERB')) return 'HERBALISM';

    const text = `${room.title} ${room.description}`;
    const isMining = MINING_TERRAIN_REGEX.test(text);
    const isHerb = HERB_TERRAIN_REGEX.test(text);

    if (isMining && isHerb) {
      return room.id % 2 === 0 ? 'MINING' : 'HERBALISM';
    }
    if (isMining) return 'MINING';
    if (isHerb) return 'HERBALISM';
    return null;
  }
  public static isFishableRoom(room: Room): boolean {
    if (room.id <= 1 || room.flags.includes('FOR_SALE')) return false;
    if (room.flags.includes('WATER')) return true;
    return FISHING_TERRAIN_REGEX.test(`${room.title} ${room.description}`);
  }

  public static findActiveNodeInRoom(
    room: Room,
    kind: ResourceNodeKind,
  ): { item: LiveItem; index: number } | null {
    for (let i = 0; i < room.items.length; i++) {
      const it = room.items[i];
      if (it.properties.isResourceNode && it.properties.nodeKind === kind) {
        return { item: it, index: i };
      }
    }
    return null;
  }

  public static spawnNodeInRoom(room: Room, world: World, kind: ResourceNodeKind): LiveItem {
    const existing = this.findActiveNodeInRoom(room, kind);
    if (existing) return existing.item;

    const zone = world.zones.get(room.zoneId);
    const avgLvl = Math.round(((zone?.minLevel ?? 1) + (zone?.maxLevel ?? 10)) / 2);
    const isHighTier = avgLvl >= 25;
    const baseProtoId =
      Array.from(world.itemPrototypes.values()).find((it) => it.itemType === 'MISC')?.id ?? 1;

    const nodeItem: LiveItem =
      kind === 'MINING'
        ? {
            templateId: baseProtoId,
            keywords: isHighTier ? 'mithril truesilver ore vein node' : 'iron ore vein node',
            shortDesc: isHighTier
              ? '{C[Rich Vein]{x a shimmering truesilver mithril vein'
              : '{W[Ore Vein]{x a gleaming iron ore vein',
            longDesc: isHighTier
              ? 'A rich vein of truesilver mithril gleams along the rock wall here. (Use `mine`)'
              : 'A thick vein of raw iron ore protrudes from the stone here. (Use `mine`)',
            itemType: 'MISC',
            wearSlot: null,
            properties: {
              isResourceNode: true,
              nodeKind: 'MINING',
              nodeTier: isHighTier ? 'HIGH' : 'STANDARD',
            },
          }
        : {
            templateId: baseProtoId,
            keywords: isHighTier ? 'astral black lotus herb node' : 'moonpetal herb cluster node',
            shortDesc: isHighTier
              ? '{M[Rare Herb]{x a radiant astral black lotus blossom'
              : '{G[Herb Node]{x a cluster of blooming moonpetal herbs',
            longDesc: isHighTier
              ? 'A rare astral black lotus sways gently with arcane luminescence here. (Use `herb`)'
              : 'A vibrant cluster of silver-leafed moonpetal herbs grows here. (Use `herb`)',
            itemType: 'MISC',
            wearSlot: null,
            properties: {
              isResourceNode: true,
              nodeKind: 'HERBALISM',
              nodeTier: isHighTier ? 'HIGH' : 'STANDARD',
            },
          };

    room.items.push(nodeItem);
    return nodeItem;
  }

  public static consumeNode(room: Room, kind: ResourceNodeKind): { isHighTier: boolean } | null {
    const found = this.findActiveNodeInRoom(room, kind);
    if (!found) return null;

    room.items.splice(found.index, 1);
    roomNodeCooldowns.set(room.id, Date.now() + NODE_RESPAWN_MS);
    return { isHighTier: found.item.properties.nodeTier === 'HIGH' };
  }

  public static populateNodes(world: World, isInitialSeed = false): number {
    const now = Date.now();
    let spawnedCount = 0;

    for (const room of world.rooms.values()) {
      const kind = this.getRoomNodeKind(room);
      if (!kind) continue;

      if (this.findActiveNodeInRoom(room, kind)) continue;

      const readyAt = roomNodeCooldowns.get(room.id) ?? 0;
      if (now < readyAt) continue;

      // Populate ~45% of eligible terrain rooms (and 100% of explicit NODE_MINE/NODE_HERB rooms)
      const isExplicit = room.flags.includes('NODE_MINE') || room.flags.includes('NODE_HERB');
      const spawnChance = isExplicit ? 1.0 : isInitialSeed ? 0.45 : 0.3;
      if (Math.random() < spawnChance) {
        this.spawnNodeInRoom(room, world, kind);
        spawnedCount++;
      }
    }

    return spawnedCount;
  }
}
