import { LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import { World } from '../world/World.js';

export class RegenManager {
  public static processRegenTick(world: World, sendPrompt: (p: LivePlayer) => void): void {
    for (const player of world.players.values()) {
      const isFighting = Boolean(player.targetId);
      const isResting = player.flags['position'] === 'RESTING';
      const mult = isFighting ? 0.25 : isResting ? 2.0 : 1.0;

      const effCon = ItemStats.getEffectiveStat(player, 'con');
      const effInt = ItemStats.getEffectiveStat(player, 'int');
      const effWis = ItemStats.getEffectiveStat(player, 'wis');
      const effDex = ItemStats.getEffectiveStat(player, 'dex');
      const effMaxHp = ItemStats.getEffectiveMaxHp(player);
      const effMaxMana = ItemStats.getEffectiveMaxMana(player);

      const bonusHp = ItemStats.hasAffect(player, 'REGEN_HP') ? 4 : 0;
      const bonusMana = ItemStats.hasAffect(player, 'REGEN_MANA') ? 4 : 0;

      const hpGain = Math.max(1, Math.floor((2 + effCon / 4) * mult) + bonusHp);
      const manaGain = Math.max(1, Math.floor((2 + (effInt + effWis) / 6) * mult) + bonusMana);
      const moveGain = Math.max(2, Math.floor((4 + effDex / 4) * mult));

      const prevHp = player.hp;
      const prevMana = player.mana;
      const prevMoves = player.moves;

      player.hp = Math.min(effMaxHp, player.hp + hpGain);
      player.mana = Math.min(effMaxMana, player.mana + manaGain);
      player.moves = Math.min(player.maxMoves, player.moves + moveGain);

      if (player.hp !== prevHp || player.mana !== prevMana || player.moves !== prevMoves) {
        sendPrompt(player);
      }
    }

    for (const room of world.rooms.values()) {
      for (const mob of room.mobs.values()) {
        if (!mob.targetId && mob.hp < mob.maxHp) {
          mob.hp = Math.min(mob.maxHp, mob.hp + Math.max(2, Math.floor(mob.maxHp * 0.1)));
        }
      }
    }
  }
}
