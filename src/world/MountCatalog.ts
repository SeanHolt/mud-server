import type { LivePlayer } from './Entities.js';
import type { Room } from './Room.js';

export interface MountDef {
  key: string;
  name: string;
  costGold: number;
  minLevel: number;
  bonusCarryCapacity: number;
  speedTag: string;
  description: string;
}

export const MOUNTS: Record<string, MountDef> = {
  warhorse: {
    key: 'warhorse',
    name: 'Armored Midgaard Warhorse',
    costGold: 750,
    minLevel: 5,
    bonusCarryCapacity: 15,
    speedTag: 'Swift',
    description: 'A sturdy barded destrier that halves outdoor movement cost and carries +15 extra items.',
  },
  shadow_steed: {
    key: 'shadow_steed',
    name: 'Abyssal Shadow Steed',
    costGold: 3500,
    minLevel: 20,
    bonusCarryCapacity: 25,
    speedTag: 'Phantom',
    description:
      'A spectral charger wreathed in violet mist (+25 carry capacity, halves outdoor movement cost).',
  },
  gryphon: {
    key: 'gryphon',
    name: 'Suncrest Royal Gryphon',
    costGold: 10000,
    minLevel: 35,
    bonusCarryCapacity: 40,
    speedTag: 'Winged',
    description:
      'A majestic winged gryphon (+40 carry capacity, halves outdoor movement cost, and grants fast-travel discounts).',
  },
};

export function getActiveMountDef(player: LivePlayer): MountDef | undefined {
  if (!player.activeMountKey) return undefined;
  return MOUNTS[player.activeMountKey];
}

export function getBonusMountCapacity(player: LivePlayer): number {
  return getActiveMountDef(player)?.bonusCarryCapacity ?? 0;
}

export function getEffectiveMoveCost(player: LivePlayer, destRoom: Room, baseCost = 2): number {
  const mount = getActiveMountDef(player);
  if (!mount) return baseCost;
  // Mounts halve travel fatigue in outdoor rooms
  if (!destRoom.flags.includes('INDOORS')) {
    return Math.max(1, Math.floor(baseCost * 0.5));
  }
  return baseCost;
}
