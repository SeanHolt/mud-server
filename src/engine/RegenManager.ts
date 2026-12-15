import { World } from "../world/World.js";
import { LivePlayer } from "../world/Entities.js";
import { ItemStats } from "../world/ItemStats.js";
import { getPlayerRace } from "../world/Races.js";
import { BoonManager } from "../world/BoonManager.js";

export class RegenManager {
  public static processRegenTick(
    world: World,
    sendPrompt: (player: LivePlayer) => void,
  ): void {
    for (const player of world.players.values()) {
      // Skip vital regeneration while actively locked in combat
      if (player.targetId) continue;

      const effMaxHp = ItemStats.getEffectiveMaxHp(player);
      const effMaxMana = ItemStats.getEffectiveMaxMana(player);

      if (
        player.hp >= effMaxHp &&
        player.mana >= effMaxMana &&
        player.moves >= player.maxMoves
      ) {
        continue;
      }

      const effCon = ItemStats.getEffectiveStat(player, "con");
      const effInt = ItemStats.getEffectiveStat(player, "int");
      const effWis = ItemStats.getEffectiveStat(player, "wis");
      const effDex = ItemStats.getEffectiveStat(player, "dex");

      const pos = player.flags["position"];
      const room = world.rooms.get(player.roomId);
      const isRecallSanctuary =
        room !== undefined &&
        (room.id === 1 ||
          room.flags.includes("INN") ||
          room.flags.includes("RECALL"));

      const positionMult = pos === "SLEEPING" ? 3 : pos === "RESTING" ? 2 : 1;
      const roomMult = isRecallSanctuary ? 5 : 1;
      const boonRegenMult = BoonManager.hasBoon(player, "SWIFTNESS") ? 2 : 1;
      const mult = positionMult * roomMult * boonRegenMult;

      const race = getPlayerRace(player);
      const hpGain = Math.max(
        1,
        Math.floor((2 + Math.floor(effCon / 4)) * mult * race.hpRegenMult),
      );
      const manaGain = Math.max(
        1,
        Math.floor(
          (2 + Math.floor((effInt + effWis) / 6)) * mult * race.manaRegenMult,
        ),
      );
      const moveGain = Math.max(
        2,
        Math.floor((5 + Math.floor(effDex / 4)) * mult),
      );

      const prevHp = player.hp;
      const prevMana = player.mana;
      const prevMoves = player.moves;

      player.hp = Math.min(effMaxHp, player.hp + hpGain);
      player.mana = Math.min(effMaxMana, player.mana + manaGain);
      player.moves = Math.min(player.maxMoves, player.moves + moveGain);

      if (
        !player.session.isQuietMode &&
        (player.hp !== prevHp ||
          player.mana !== prevMana ||
          player.moves !== prevMoves)
      ) {
        sendPrompt(player);
      }
    }
  }
}
