import { GmcpEmitter } from '../network/GmcpEmitter.js';
import type { LivePlayer } from '../world/Entities.js';
import { FactionManager } from '../world/FactionManager.js';
import type { World } from '../world/World.js';

export class NpcAiManager {
  private static nextWanderAt = new Map<string, number>();

  public static processAiTick(world: World, sendPrompt: (p: LivePlayer) => void): void {
    const movedThisTick = new Set<string>();
    const now = Date.now();

    // Prune stale wander timers if map grows large
    if (this.nextWanderAt.size > 2000) {
      for (const [id, expiry] of this.nextWanderAt.entries()) {
        if (expiry <= now) this.nextWanderAt.delete(id);
      }
    }

    for (const room of world.rooms.values()) {
      if (room.mobs.size === 0) continue;

      const hasPlayers = room.players.size > 0;
      const roomPlayers = hasPlayers ? Array.from(room.players.values()) : [];
      const isSafeRoom = room.flags.includes('SAFE');
      const mobsSnapshot = Array.from(room.mobs.values());

      for (const mob of mobsSnapshot) {
        if (movedThisTick.has(mob.instanceId)) continue;

        // 1. ASSIST & 2. AGGRESSIVE / KOS only apply when players are present in this room
        if (hasPlayers && !mob.targetId) {
          if (mob.aiFlags.includes('ASSIST')) {
            const fightingAlly = mobsSnapshot.find(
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

          if (!isSafeRoom && !mob.aiFlags.includes('SHOPKEEPER')) {
            const mobFaction = FactionManager.getMobFaction(mob, world);
            const isNaturallyAggro = mob.aiFlags.includes('AGGRESSIVE');

            const kosTargets = mobFaction
              ? roomPlayers.filter((p) => FactionManager.getPlayerTierForFaction(p, mobFaction).isKos)
              : [];

            const aggroTargets =
              kosTargets.length === 0 && isNaturallyAggro
                ? roomPlayers.filter((p) => {
                    if (!mobFaction) return true;
                    return FactionManager.getPlayerTierForFaction(p, mobFaction).name !== 'Exalted';
                  })
                : [];

            const candidates = kosTargets.length > 0 ? kosTargets : aggroTargets;
            if (candidates.length > 0) {
              const victim = candidates[Math.floor(Math.random() * candidates.length)];
              const isKosAttack = kosTargets.length > 0;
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
        }

        // 3. WANDER: Move randomly through an exit after lingering 15-35s in the current room
        if (!mob.targetId && mob.aiFlags.includes('WANDER') && !mob.aiFlags.includes('SENTINEL')) {
          const readyAt = this.nextWanderAt.get(mob.instanceId) ?? 0;
          if (now < readyAt) continue;
          if (Math.random() > 0.15) continue;

          const exitEntries = Object.entries(room.exits);
          if (exitEntries.length === 0) continue;

          const [dir, exit] = exitEntries[Math.floor(Math.random() * exitEntries.length)];
          const destRoom = world.rooms.get(exit.targetRoomId);
          if (
            !destRoom ||
            destRoom.zoneId !== room.zoneId ||
            destRoom.flags.includes('NO_MOB') ||
            exit.doorFlags?.includes('CLOSED')
          ) {
            continue;
          }

          movedThisTick.add(mob.instanceId);
          this.nextWanderAt.set(mob.instanceId, now + 15_000 + Math.floor(Math.random() * 20_000));

          room.mobs.delete(mob.instanceId);
          room.broadcast(`${mob.shortDesc} leaves ${dir}.`);

          mob.roomId = destRoom.id;
          destRoom.mobs.set(mob.instanceId, mob);
          destRoom.broadcast(`${mob.shortDesc} arrives.`);
          if (hasPlayers) GmcpEmitter.broadcastRoomInfo(room, world);
          if (destRoom.players.size > 0) GmcpEmitter.broadcastRoomInfo(destRoom, world);
        }
      }
    }
  }
}
