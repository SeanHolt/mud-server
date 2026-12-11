import { LivePlayer } from '../world/Entities.js';
import { World } from '../world/World.js';

export class NpcAiManager {
  public static processAiTick(world: World, sendPrompt: (p: LivePlayer) => void): void {
    for (const room of world.rooms.values()) {
      for (const mob of Array.from(room.mobs.values())) {
        // 1. ASSIST: Join combat if another mob in the same room is fighting a player
        if (!mob.targetId && mob.aiFlags.includes('ASSIST')) {
          const fightingAlly = Array.from(room.mobs.values()).find(
            (other) => other.instanceId !== mob.instanceId && other.targetId
          );
          if (fightingAlly?.targetId) {
            const targetPlayer = room.players.get(Number(fightingAlly.targetId));
            if (targetPlayer) {
              mob.targetId = String(targetPlayer.characterId);
              if (!targetPlayer.targetId) {
                targetPlayer.targetId = mob.instanceId;
                delete targetPlayer.flags['position'];
              }
              room.broadcast(`{R${mob.shortDesc} leaps to assist ${fightingAlly.shortDesc}!{x`);
              sendPrompt(targetPlayer);
              continue;
            }
          }
        }

        // 2. AGGRESSIVE: Attack a random player in the room (unless room is SAFE)
        if (!mob.targetId && mob.aiFlags.includes('AGGRESSIVE') && !room.flags.includes('SAFE')) {
          const candidates = Array.from(room.players.values());
          if (candidates.length > 0) {
            const victim = candidates[Math.floor(Math.random() * candidates.length)];
            mob.targetId = String(victim.characterId);
            if (!victim.targetId) victim.targetId = mob.instanceId;

            victim.session.sendLine(`{R${mob.shortDesc} snarls and lunges at you!{x`);
            room.broadcast(`${mob.shortDesc} lunges at ${victim.name}!`, victim.characterId);
            sendPrompt(victim);
            continue;
          }
        }

        // 3. WANDER: Move randomly through an exit if idle and not SENTINEL
        if (!mob.targetId && mob.aiFlags.includes('WANDER') && !mob.aiFlags.includes('SENTINEL')) {
          if (Math.random() > 0.25) continue; // 25% chance per AI tick to move

          const exitEntries = Object.entries(room.exits);
          if (exitEntries.length === 0) continue;

          const [dir, exit] = exitEntries[Math.floor(Math.random() * exitEntries.length)];
          const destRoom = world.rooms.get(exit.targetRoomId);
          if (!destRoom || destRoom.zoneId !== room.zoneId || destRoom.flags.includes('NO_MOB') || exit.doorFlags?.includes('CLOSED') ) continue;
          room.mobs.delete(mob.instanceId);
          room.broadcast(`${mob.shortDesc} leaves ${dir}.`);

          mob.roomId = destRoom.id;
          destRoom.mobs.set(mob.instanceId, mob);
          destRoom.broadcast(`${mob.shortDesc} arrives.`);
        }
      }
    }
  }
}
