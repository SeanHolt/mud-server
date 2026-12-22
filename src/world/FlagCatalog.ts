export interface FlagDefinition {
  key: string;
  label: string;
  description: string;
}

const SCRIPT_TAG_PREFIX = 'TAG_';

export function normalizeScriptTag(raw: string): string {
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/^TAG_/, '')
    .replace(/[^A-Z0-9_]/g, '_');
  return clean ? `${SCRIPT_TAG_PREFIX}${clean}` : '';
}

export function isScriptTag(flag: string): boolean {
  return flag.startsWith(SCRIPT_TAG_PREFIX);
}

export const ROOM_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'SAFE',
    label: 'Safe',
    description: 'Prevents all combat and aggressive mob attacks',
  },
  {
    key: 'NO_MOB',
    label: 'No Mob',
    description: 'Wandering NPCs cannot enter this room',
  },
  {
    key: 'DARK',
    label: 'Dark',
    description: 'Requires a light source or infravision to see',
  },
  {
    key: 'INDOORS',
    label: 'Indoors',
    description: 'Sheltered from outdoor weather effects',
  },
  {
    key: 'INN',
    label: 'Inn',
    description: 'Allows players to rent/camp safely',
  },
  {
    key: 'BANK',
    label: 'Bank',
    description: 'Enables deposit, withdraw, and balance commands',
  },
  {
    key: 'MARKET',
    label: 'Market',
    description: 'Enables global auction house listings & bids',
  },
  {
    key: 'FORGE',
    label: 'Forge',
    description: 'Required for blacksmithing & weapon/armor crafting',
  },
  {
    key: 'ALCHEMY',
    label: 'Alchemy',
    description: 'Required for brewing potions & elixirs',
  },
  {
    key: 'FOR_SALE',
    label: 'For Sale',
    description: 'Player housing plot available for purchase',
  },
  { key: 'RECALL', label: 'Recall', description: 'Valid recall anchor point' },
  {
    key: 'NO_RECALL',
    label: 'No Recall',
    description: 'Blocks recall and teleportation out of room',
  },
  {
    key: 'NO_MAGIC',
    label: 'No Magic',
    description: 'Prevents casting spells inside the room',
  },
  {
    key: 'SILENT',
    label: 'Silent',
    description: 'Blocks speech, shouts, and verbal casting',
  },
  {
    key: 'REGEN',
    label: 'Regen',
    description: 'Accelerates HP, Mana, and Move regeneration',
  },
  {
    key: 'WATER',
    label: 'Water',
    description: 'Requires swimming or a boat/water-walk',
  },
  { key: 'FLY', label: 'Fly', description: 'Requires flight to traverse' },
  {
    key: 'UNDERWATER',
    label: 'Underwater',
    description: 'Requires water breathing',
  },
  {
    key: 'NODE_MINE',
    label: 'Mining Node',
    description: 'Spawns harvestable Mining ore veins in this room',
  },
  {
    key: 'NODE_HERB',
    label: 'Herb Node',
    description: 'Spawns harvestable Herbalism plants in this room',
  },
] as const;

export const DOOR_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'DOOR',
    label: 'Door',
    description: 'Exit has an openable/closable door',
  },
  {
    key: 'CLOSED',
    label: 'Closed',
    description: 'Door starts closed on zone reset',
  },
  {
    key: 'LOCKED',
    label: 'Locked',
    description: 'Requires matching keyItemId or lockpicking',
  },
  {
    key: 'PICKPROOF',
    label: 'Pickproof',
    description: 'Cannot be picked by rogues',
  },
  {
    key: 'HIDDEN',
    label: 'Hidden',
    description: 'Concealed until searched or opened',
  },
  {
    key: 'SECRET',
    label: 'Secret',
    description: 'Hidden passage revealed only by search or script',
  },
] as const;

export const MOB_BEHAVIOR_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'SENTINEL',
    label: 'Sentinel',
    description: 'Remains stationary in spawn room',
  },
  {
    key: 'WANDER',
    label: 'Wander',
    description: 'Roams freely across connected rooms',
  },
  {
    key: 'AGGRESSIVE',
    label: 'Aggressive',
    description: 'Attacks players on sight',
  },
  {
    key: 'ASSIST',
    label: 'Assist',
    description: 'Joins nearby allied mobs in combat',
  },
  {
    key: 'SHOPKEEPER',
    label: 'Shopkeeper',
    description: 'Sells items defined by SHOP_<id> tags',
  },
  {
    key: 'GUILDMASTER',
    label: 'Guildmaster',
    description: 'Trains stats and practices class skills',
  },
  {
    key: 'HEALER',
    label: 'Healer',
    description: 'Offers restorative heal/buff services',
  },
  {
    key: 'BANKER',
    label: 'Banker',
    description: 'Provides banking services in room',
  },
  {
    key: 'QUESTGIVER',
    label: 'Questgiver',
    description: 'Assigns and completes quests',
  },
  {
    key: 'STAY_ZONE',
    label: 'Stay Zone',
    description: 'Will not wander outside its home zone',
  },
  {
    key: 'WIMPY',
    label: 'Wimpy',
    description: 'Attempts to flee when low on HP',
  },
  {
    key: 'SCAVENGER',
    label: 'Scavenger',
    description: 'Picks up valuable items off the floor',
  },
  {
    key: 'MOUNT',
    label: 'Mount',
    description: 'Can be tamed or ridden as a mount',
  },
] as const;

export const WEAK_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'WEAK_FIRE',
    label: 'Weak: Fire',
    description: '+50% incoming Fire damage',
  },
  {
    key: 'WEAK_ICE',
    label: 'Weak: Ice',
    description: '+50% incoming Ice/Cold damage',
  },
  {
    key: 'WEAK_COLD',
    label: 'Weak: Cold',
    description: '+50% incoming Cold damage',
  },
  {
    key: 'WEAK_LIGHTNING',
    label: 'Weak: Lightning',
    description: '+50% incoming Lightning damage',
  },
  {
    key: 'WEAK_EARTH',
    label: 'Weak: Earth',
    description: '+50% incoming Earth damage',
  },
  {
    key: 'WEAK_HOLY',
    label: 'Weak: Holy',
    description: '+50% incoming Holy damage',
  },
  {
    key: 'WEAK_SHADOW',
    label: 'Weak: Shadow',
    description: '+50% incoming Shadow damage',
  },
  {
    key: 'WEAK_POISON',
    label: 'Weak: Poison',
    description: '+50% incoming Poison damage',
  },
  {
    key: 'WEAK_PHYSICAL',
    label: 'Weak: Physical',
    description: '+50% incoming Physical damage',
  },
] as const;

export const RESIST_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'RES_FIRE',
    label: 'Resist: Fire',
    description: '-50% incoming Fire damage',
  },
  {
    key: 'RESIST_FIRE',
    label: 'Resist: Fire (Alt)',
    description: '-50% incoming Fire damage',
  },
  {
    key: 'RES_ICE',
    label: 'Resist: Ice',
    description: '-50% incoming Ice/Cold damage',
  },
  {
    key: 'RESIST_COLD',
    label: 'Resist: Cold',
    description: '-50% incoming Cold damage',
  },
  {
    key: 'RES_LIGHTNING',
    label: 'Resist: Lightning',
    description: '-50% incoming Lightning damage',
  },
  {
    key: 'RESIST_LIGHTNING',
    label: 'Resist: Lightning (Alt)',
    description: '-50% incoming Lightning damage',
  },
  {
    key: 'RES_HOLY',
    label: 'Resist: Holy',
    description: '-50% incoming Holy damage',
  },
  {
    key: 'RES_SHADOW',
    label: 'Resist: Shadow',
    description: '-50% incoming Shadow damage',
  },
  {
    key: 'RESIST_POISON',
    label: 'Resist: Poison',
    description: '-50% incoming Poison damage',
  },
  {
    key: 'RES_PHYSICAL',
    label: 'Resist: Physical',
    description: '-50% incoming Physical damage',
  },
  {
    key: 'IMMUNE_MAGIC',
    label: 'Immune: Magic',
    description: 'Immune to magical spell damage',
  },
  {
    key: 'IMMUNE_PHYSICAL',
    label: 'Immune: Physical',
    description: 'Immune to non-magical weapon attacks',
  },
] as const;

export const ITEM_TYPES = ['WEAPON', 'ARMOR', 'CONSUMABLE', 'CONTAINER', 'KEY', 'MISC'] as const;

export const WEAR_SLOTS = [
  'LIGHT',
  'HEAD',
  'NECK',
  'BODY',
  'BACK',
  'WAIST',
  'ARMS',
  'HANDS',
  'WRIST_L',
  'WRIST_R',
  'FINGER_L',
  'FINGER_R',
  'LEGS',
  'FEET',
  'WIELD',
  'SHIELD',
] as const;

export const ITEM_BEHAVIOR_FLAGS: readonly FlagDefinition[] = [
  {
    key: 'GLOW',
    label: 'Glow',
    description: 'Emits ambient light in dark rooms',
  },
  { key: 'HUM', label: 'Hum', description: 'Vibrates with arcane resonance' },
  {
    key: 'MAGIC',
    label: 'Magic',
    description: 'Enchanted item detectable by Detect Magic',
  },
  {
    key: 'BLESSED',
    label: 'Blessed',
    description: 'Consecrated relic (+holy affinity)',
  },
  { key: 'EVIL', label: 'Evil', description: 'Cursed/unholy aura' },
  {
    key: 'NO_DROP',
    label: 'No Drop',
    description: 'Cannot be dropped on the ground',
  },
  {
    key: 'NO_REMOVE',
    label: 'No Remove',
    description: 'Cursed: cannot be unequipped once worn',
  },
] as const;

export const ROOM_FLAG_KEYS = ROOM_FLAGS.map((f) => f.key);
export const DOOR_FLAG_KEYS = DOOR_FLAGS.map((f) => f.key);
export const MOB_BEHAVIOR_KEYS = MOB_BEHAVIOR_FLAGS.map((f) => f.key);
const WEAK_FLAG_KEYS = WEAK_FLAGS.map((f) => f.key);
const RESIST_FLAG_KEYS = RESIST_FLAGS.map((f) => f.key);
export const ELEMENT_FLAG_KEYS = [...WEAK_FLAG_KEYS, ...RESIST_FLAG_KEYS];
export const ITEM_FLAG_KEYS = ITEM_BEHAVIOR_FLAGS.map((f) => f.key);
