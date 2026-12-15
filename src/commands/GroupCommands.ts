import { CommandRegistry } from "./CommandRegistry.js";
import { LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { ItemStats } from "../world/ItemStats.js";
import { MAX_PLAYER_LEVEL } from "../combat/CombatManager.js";
import { TalentManager } from "../combat/Talents.js";
import { RelicManager } from "../world/RelicManager.js";

export class GroupManager {
  // characterId -> leaderCharacterId
  private static following = new Map<number, number>();
  // leaderCharacterId -> Set<memberCharacterId> (always includes leader when active)
  private static parties = new Map<number, Set<number>>();

  public static getLeaderId(charId: number): number | undefined {
    return this.following.get(charId);
  }

  public static getPartyMembers(charId: number, world: World): LivePlayer[] {
    const leaderId = this.parties.has(charId)
      ? charId
      : this.following.get(charId);
    if (!leaderId) return [];
    const memberIds = this.parties.get(leaderId);
    if (!memberIds || !memberIds.has(charId)) return [];

    return Array.from(memberIds)
      .map((id) => world.players.get(id))
      .filter((p): p is LivePlayer => Boolean(p));
  }

  public static isInSameParty(
    a: LivePlayer,
    b: LivePlayer,
    world: World,
  ): boolean {
    const members = this.getPartyMembers(a.characterId, world);
    return members.some((m) => m.characterId === b.characterId);
  }

  public static removePlayer(player: LivePlayer, world: World): void {
    const id = player.characterId;

    // 1. If they were following someone, stop following and leave that party
    const leaderId = this.following.get(id);
    if (leaderId !== undefined) {
      this.following.delete(id);
      const party = this.parties.get(leaderId);
      if (party) {
        party.delete(id);
        const leader = world.players.get(leaderId);
        leader?.session.sendLine(
          `{Y${player.name} stops following you and leaves the group.{x`,
        );
        if (party.size <= 1) this.parties.delete(leaderId);
      }
    }

    // 2. If they were a party leader, disband their party
    const ownedParty = this.parties.get(id);
    if (ownedParty) {
      for (const memberId of ownedParty) {
        if (memberId !== id) {
          this.following.delete(memberId);
          world.players
            .get(memberId)
            ?.session.sendLine(`{Y${player.name} has disbanded the group.{x`);
        }
      }
      this.parties.delete(id);
    }
  }

  public static async onLeaderMoved(
    leader: LivePlayer,
    dir: string,
    fromRoomId: number,
    world: World,
    moveFn: (
      follower: LivePlayer,
      direction: string,
      w: World,
    ) => Promise<void>,
  ): Promise<void> {
    for (const [followerId, targetLeaderId] of this.following.entries()) {
      if (targetLeaderId !== leader.characterId) continue;
      const follower = world.players.get(followerId);
      if (!follower || follower.roomId !== fromRoomId) continue;
      if (follower.targetId || follower.flags["position"] === "RESTING")
        continue;

      follower.session.sendLine(`{CYou follow ${leader.name} ${dir}.{x`);
      await moveFn(follower, dir, world);
    }
  }

  public static distributeMobExp(
    killer: LivePlayer,
    totalExp: number,
    roomId: number,
    world: World,
  ): boolean {
    const members = this.getPartyMembers(killer.characterId, world).filter(
      (m) => m.roomId === roomId,
    );
    if (members.length <= 1) return false;

    // 15% party synergy bonus split evenly among members in the room
    const boostedTotal = Math.round(totalExp * 1.15);
    const share = Math.max(1, Math.floor(boostedTotal / members.length));

    for (const member of members) {
      if (member.level >= MAX_PLAYER_LEVEL) {
        TalentManager.awardMaxLevelExp(member, share);
        member.session.sendLine(
          `{M[Ascension XP] +${share} XP (Total: ${member.ascensionExp} XP — use 'paragon' or 'evolve'){x`,
        );
      } else {
        member.exp += share;
        member.session.sendLine(`{YYou gain ${share} experience!{x`);
      }
      RelicManager.awardRelicExp(member, share);
    }
    return true;
  }

  public static registerCommands(registry: CommandRegistry): void {
    registry.register(
      "follow",
      (player, args, world) => {
        if (!args) {
          player.session.sendLine(
            "Follow whom? (Use `follow self` to stop following)",
          );
          return;
        }

        const kw = args.trim().toLowerCase();
        if (kw === "self" || kw === player.name.toLowerCase()) {
          if (!this.following.has(player.characterId)) {
            player.session.sendLine("You are already following yourself.");
            return;
          }
          this.removePlayer(player, world);
          player.session.sendLine("{YYou stop following anyone.{x");
          return;
        }

        const room = world.rooms.get(player.roomId);
        const target = room
          ? Array.from(room.players.values()).find((p) =>
              p.name.toLowerCase().startsWith(kw),
            )
          : undefined;

        if (!target) {
          player.session.sendLine("They aren't here.");
          return;
        }
        if (target.characterId === player.characterId) {
          player.session.sendLine("You are already following yourself.");
          return;
        }
        if (this.following.get(target.characterId) === player.characterId) {
          player.session.sendLine(
            `${target.name} is already following you — avoid walking in circles!`,
          );
          return;
        }

        this.removePlayer(player, world);
        this.following.set(player.characterId, target.characterId);
        player.session.sendLine(`{GYou now follow ${target.name}.{x`);
        target.session.sendLine(`{G${player.name} starts following you.{x`);
      },
      ["fol"],
      { category: "Social" },
    );

    registry.register(
      "group",
      (player, args, world) => {
        const kw = args.trim().toLowerCase();

        if (!kw) {
          const members = this.getPartyMembers(player.characterId, world);
          if (members.length === 0) {
            player.session.sendLine(
              "You are not in a group. Have someone `follow` you, then type `group <name>` (or `group all`).",
            );
            return;
          }

          const leaderId = this.parties.has(player.characterId)
            ? player.characterId
            : this.following.get(player.characterId);

          player.session.sendLine("\r\n{Y=== Adventuring Group ==={x");
          for (const m of members) {
            const roleTag =
              m.characterId === leaderId ? "{Y[Leader]{x" : "{C[Member]{x";
            const maxHp = ItemStats.getEffectiveMaxHp(m);
            const maxMana = ItemStats.getEffectiveMaxMana(m);
            player.session.sendLine(
              `  ${roleTag} {W${m.name.padEnd(14)}{x Lvl ${String(m.level).padStart(2)} ${m.characterClass.padEnd(7)} | {G${m.hp}/${maxHp}hp{x {C${m.mana}/${maxMana}m{x`,
            );
          }
          return;
        }

        if (kw === "disband" || kw === "leave") {
          this.removePlayer(player, world);
          player.session.sendLine("{YYou leave/disband the group.{x");
          return;
        }

        const room = world.rooms.get(player.roomId);
        if (!room) return;

        const followersHere = Array.from(room.players.values()).filter(
          (p) => this.following.get(p.characterId) === player.characterId,
        );

        if (kw === "all") {
          if (followersHere.length === 0) {
            player.session.sendLine("Nobody in this room is following you.");
            return;
          }
          const party =
            this.parties.get(player.characterId) ??
            new Set<number>([player.characterId]);
          for (const f of followersHere) {
            party.add(f.characterId);
            f.session.sendLine(
              `{GYou are now a member of ${player.name}'s group!{x`,
            );
          }
          this.parties.set(player.characterId, party);
          player.session.sendLine(
            `{GAdded ${followersHere.length} follower(s) to your group!{x`,
          );
          return;
        }

        const target = followersHere.find((p) =>
          p.name.toLowerCase().startsWith(kw),
        );
        if (!target) {
          player.session.sendLine(
            "They must be in the room and following you first (`follow <yourName>`).",
          );
          return;
        }

        const party =
          this.parties.get(player.characterId) ??
          new Set<number>([player.characterId]);
        if (party.has(target.characterId)) {
          party.delete(target.characterId);
          if (party.size <= 1) this.parties.delete(player.characterId);
          target.session.sendLine(
            `{Y${player.name} removes you from the group.{x`,
          );
          player.session.sendLine(`{YRemoved ${target.name} from the group.{x`);
        } else {
          party.add(target.characterId);
          this.parties.set(player.characterId, party);
          target.session.sendLine(
            `{GYou are now a member of ${player.name}'s group!{x`,
          );
          player.session.sendLine(`{G${target.name} joins your group!{x`);
        }
      },
      ["party"],
      { category: "Social" },
    );

    registry.register(
      "gtell",
      (player, args, world) => {
        if (!args) return player.session.sendLine("Tell the group what?");
        const members = this.getPartyMembers(player.characterId, world);
        if (members.length === 0) {
          player.session.sendLine("You are not in a group.");
          return;
        }

        for (const m of members) {
          if (m.characterId === player.characterId) {
            m.session.sendLine(`{G[Group] You: ${args}{x`);
          } else {
            m.session.sendLine(`\r\n{G[Group] ${player.name}: ${args}{x`);
          }
        }
      },
      ["gt"],
      { category: "Social" },
    );
  }
}

export function registerGroupCommands(registry: CommandRegistry): void {
  GroupManager.registerCommands(registry);
}
