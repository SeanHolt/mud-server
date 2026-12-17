import type { ElementType } from '../commands/BestiaryCommands.js';
import type { CommandRegistry } from '../commands/CommandRegistry.js';
import { BoonManager } from '../world/BoonManager.js';
import type { LiveMob, LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { World } from '../world/World.js';
import { CombatManager } from './CombatManager.js';
import type { AbilityDef } from './Skills.js';

/**
 * Shared ability damage calculator factoring in primary stat, level scaling,
 * elemental weaknesses/resistances, and active DOUBLE_DAMAGE divine boons.
 */
export function calculateAbilityDamage(
  player: LivePlayer,
  stat: 'str' | 'dex' | 'int' | 'wis',
  mult: number,
  flatBonus: number,
  mob?: LiveMob,
  element?: ElementType,
): number {
  const statVal = ItemStats.getEffectiveStat(player, stat);
  const divineMult = BoonManager.hasBoon(player, 'DOUBLE_DAMAGE') ? 2 : 1;
  const raw = Math.floor(
    (statVal * mult + player.level * 1.45 + flatBonus + CombatManager.rollDice('2d8')) * divineMult,
  );
  if (!mob) return Math.max(1, raw);

  if (element) {
    if (mob.aiFlags.includes(`WEAK_${element}`)) return Math.max(1, Math.floor(raw * 1.35));
    if (mob.aiFlags.includes(`RES_${element}`)) return Math.max(1, Math.floor(raw * 0.65));
  } else if (mob.aiFlags.some((f) => f.startsWith('WEAK_'))) {
    return Math.max(1, Math.floor(raw * 1.15));
  }

  return Math.max(1, raw);
}

/**
 * Registers all active non-mana physical combat skills from an ability table
 * as direct commands (while mana-based spells automatically work via `cast`).
 */
export function registerActiveSkillCommands(
  registry: CommandRegistry,
  abilitiesMap: Record<string, AbilityDef>,
  invokeAbility: (player: LivePlayer, rawArgs: string, world: World) => void,
): void {
  for (const [key, def] of Object.entries(abilitiesMap)) {
    if (def.manaCost === 0 && !def.passive) {
      const compactAlias = key.includes(' ') ? [key.replace(/\s+/g, '')] : [];
      registry.register(
        key,
        (player, args, world) => invokeAbility(player, args ? `${key} ${args}` : key, world),
        compactAlias,
        { category: 'Combat' },
      );
    }
  }
}
