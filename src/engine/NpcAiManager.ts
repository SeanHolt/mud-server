import { GmcpEmitter } from '../network/GmcpEmitter.js';
import type { LivePlayer } from '../world/Entities.js';
import { FactionManager } from '../world/FactionManager.js';
import type { World } from '../world/World.js';

export class NpcAiManager {
  private static nextWanderAt = new Map<string, number>();

  public static processAiTick(world: World, sendPrompt: (p: LivePlayer) => void): void {
    const movedThisTick = new Set<string>();
    const now = Date.now();

    for (const room of world.rooms.values()) {
      for (const mob of Array.from(room.mobs.values())) {
        if (movedThisTick.has(mob.instanceId)) continue;

        // 1. ASSIST: Join combat if another mob in the same room is fighting a player
        if (!mob.targetId && mob.aiFlags.includes('ASSIST')) {
          const fightingAlly = Array.from(room.mobs.values()).find(
            (other) => other.instanceId !== mob.instanceId && other.targetId,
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

        // 2. AGGRESSIVE & FACTION KOS: Attack hostile/KOS players (respecting Exalted immunity)
        if (!mob.targetId && !room.flags.includes('SAFE') && !mob.aiFlags.includes('SHOPKEEPER')) {
          const mobFaction = FactionManager.getMobFaction(mob, world);
          const isNaturallyAggro = mob.aiFlags.includes('AGGRESSIVE');

          const kosTargets = mobFaction
            ? Array.from(room.players.values()).filter(
                (p) => FactionManager.getPlayerTierForFaction(p, mobFaction).isKos,
              )
            : [];

          const aggroTargets = isNaturallyAggro
            ? Array.from(room.players.values()).filter((p) => {
                if (!mobFaction) return true;
                const tier = FactionManager.getPlayerTierForFaction(p, mobFaction);
                return tier.name !== 'Exalted';
              })
            : [];

          const candidates = kosTargets.length > 0 ? kosTargets : aggroTargets;
          if (candidates.length > 0) {
            const victim = candidates[Math.floor(Math.random() * candidates.length)];
            const isKosAttack = kosTargets.includes(victim) && !isNaturallyAggro;
            mob.targetId = String(victim.characterId);
            if (!victim.targetId) victim.targetId = mob.instanceId;
            delete victim.flags['position'];

            victim.session.sendLine(
              isKosAttack
                ? `{R[KOS] ${mob.shortDesc} recognizes you as an enemy of their faction and attacks on sight!{x`
                : `{R${mob.shortDesc} snarls and lunges at you!{x`,
            );
            room.broadcast(`${mob.shortDesc} lunges at ${victim.name}!`, victim.characterId);
            sendPrompt(victim);
            continue;
          }
        }

        // 3. WANDER: Move randomly through an exit if idle and not SENTINEL
        // 3. WANDER: Move randomly through an exit after lingering 15-35s in the current room
        if (!mob.targetId && mob.aiFlags.includes('WANDER') && !mob.aiFlags.includes('SENTINEL')) {
          const readyAt = this.nextWanderAt.get(mob.instanceId) ?? 0;
          if (now < readyAt) continue;
          if (Math.random() > 0.15) continue; // 15% chance per tick once cooldown expires

          const exitEntries = Object.entries(room.exits);
          if (exitEntries.length === 0) continue;

          const [dir, exit] = exitEntries[Math.floor(Math.random() * exitEntries.length)];
          const destRoom = world.rooms.get(exit.targetRoomId);
          if (
            !destRoom ||
            destRoom.zoneId !== room.zoneId ||
            destRoom.flags.includes('NO_MOB') ||
            exit.doorFlags?.includes('CLOSED')
          )
            continue;

          movedThisTick.add(mob.instanceId);
          this.nextWanderAt.set(mob.instanceId, now + 15_000 + Math.floor(Math.random() * 20_000));

          room.mobs.delete(mob.instanceId);
          room.broadcast(`${mob.shortDesc} leaves ${dir}.`);

          mob.roomId = destRoom.id;
          destRoom.mobs.set(mob.instanceId, mob);
          destRoom.broadcast(`${mob.shortDesc} arrives.`);
          GmcpEmitter.broadcastRoomInfo(room, world);
          GmcpEmitter.broadcastRoomInfo(destRoom, world);
        }
      }
    }
  }
}
