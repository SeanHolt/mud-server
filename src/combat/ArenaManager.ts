import { eq, desc } from "drizzle-orm";
import { db } from "../db/index.js";
import { duelRecords } from "../db/schema.js";
import { LivePlayer } from "../world/Entities.js";
import { World } from "../world/World.js";
import { ItemStats } from "../world/ItemStats.js";
import { AffectManager } from "./Affects.js";

export interface PendingDuelChallenge {
  challengerId: number;
  targetId: number;
  roomId: number;
  stakeGold: number;
  expiresAt: number;
}

export interface ActiveDuel {
  id: string;
  roomId: number;
  fighterAId: number;
  fighterBId: number;
  stakeGold: number;
  startedAt: number;
  // Map of spectatorCharacterId -> { backedFighterId, amount }
  wagers: Map<number, { backedFighterId: number; amount: number }>;
}

export class ArenaManager {
  private static pendingChallenges = new Map<number, PendingDuelChallenge>(); // keyed by targetId
  private static activeDuels = new Map<string, ActiveDuel>();
  private static playerToDuel = new Map<number, string>();

  public static getActiveDuelForPlayer(
    characterId: number,
  ): ActiveDuel | undefined {
    const id = this.playerToDuel.get(characterId);
    return id ? this.activeDuels.get(id) : undefined;
  }

  public static getActiveDuelInRoom(roomId: number): ActiveDuel | undefined {
    for (const duel of this.activeDuels.values()) {
      if (duel.roomId === roomId) return duel;
    }
    return undefined;
  }

  public static getPendingChallengeFor(
    targetId: number,
  ): PendingDuelChallenge | undefined {
    const ch = this.pendingChallenges.get(targetId);
    if (!ch) return undefined;
    if (Date.now() > ch.expiresAt) {
      this.pendingChallenges.delete(targetId);
      return undefined;
    }
    return ch;
  }

  public static issueChallenge(
    challenger: LivePlayer,
    target: LivePlayer,
    stakeGold: number,
  ): { ok: boolean; message: string } {
    if (challenger.characterId === target.characterId) {
      return { ok: false, message: "You cannot duel yourself." };
    }
    if (challenger.roomId !== target.roomId) {
      return { ok: false, message: "They aren't here." };
    }
    if (
      challenger.targetId ||
      challenger.pvpTargetId ||
      target.targetId ||
      target.pvpTargetId
    ) {
      return {
        ok: false,
        message: "Both fighters must be out of combat to start a duel.",
      };
    }
    if (this.getActiveDuelInRoom(challenger.roomId)) {
      return {
        ok: false,
        message:
          "A duel is already underway in this room! Watch or place a `wager`.",
      };
    }
    if (
      stakeGold < 0 ||
      challenger.gold < stakeGold ||
      target.gold < stakeGold
    ) {
      return {
        ok: false,
        message: `Both duelists must carry at least ${stakeGold} gold on hand.`,
      };
    }

    this.pendingChallenges.set(target.characterId, {
      challengerId: challenger.characterId,
      targetId: target.characterId,
      roomId: challenger.roomId,
      stakeGold,
      expiresAt: Date.now() + 60_000,
    });

    return { ok: true, message: "Challenge sent." };
  }

  public static acceptChallenge(
    target: LivePlayer,
    world: World,
  ): { ok: boolean; message: string; duel?: ActiveDuel } {
    const ch = this.getPendingChallengeFor(target.characterId);
    if (!ch) {
      return {
        ok: false,
        message: "You have no active duel challenges (or it expired).",
      };
    }
    this.pendingChallenges.delete(target.characterId);

    const challenger = world.players.get(ch.challengerId);
    if (!challenger || challenger.roomId !== target.roomId) {
      return {
        ok: false,
        message: "Your challenger is no longer in the room.",
      };
    }
    if (
      challenger.targetId ||
      challenger.pvpTargetId ||
      target.targetId ||
      target.pvpTargetId
    ) {
      return {
        ok: false,
        message: "One of the fighters is currently busy in combat.",
      };
    }
    if (challenger.gold < ch.stakeGold || target.gold < ch.stakeGold) {
      return {
        ok: false,
        message:
          "One of the duelists no longer has enough gold to cover the stake.",
      };
    }

    // Escrow duel stakes from both fighters
    challenger.gold -= ch.stakeGold;
    target.gold -= ch.stakeGold;

    // Restore both fighters to full health & mana for a fair match
    challenger.hp = ItemStats.getEffectiveMaxHp(challenger);
    challenger.mana = ItemStats.getEffectiveMaxMana(challenger);
    target.hp = ItemStats.getEffectiveMaxHp(target);
    target.mana = ItemStats.getEffectiveMaxMana(target);

    const duelId = `duel_${Date.now()}_${challenger.characterId}`;
    const duel: ActiveDuel = {
      id: duelId,
      roomId: target.roomId,
      fighterAId: challenger.characterId,
      fighterBId: target.characterId,
      stakeGold: ch.stakeGold,
      startedAt: Date.now(),
      wagers: new Map(),
    };

    this.activeDuels.set(duelId, duel);
    this.playerToDuel.set(challenger.characterId, duelId);
    this.playerToDuel.set(target.characterId, duelId);

    challenger.pvpTargetId = target.characterId;
    target.pvpTargetId = challenger.characterId;

    return { ok: true, message: "Duel started!", duel };
  }

  public static declineChallenge(target: LivePlayer, world: World): boolean {
    const ch = this.getPendingChallengeFor(target.characterId);
    if (!ch) return false;
    this.pendingChallenges.delete(target.characterId);
    const challenger = world.players.get(ch.challengerId);
    challenger?.session.sendLine(
      `{Y[Arena] ${target.name} declined your duel challenge.{x`,
    );
    return true;
  }

  public static placeWager(
    spectator: LivePlayer,
    backedFighter: LivePlayer,
    amount: number,
  ): { ok: boolean; message: string } {
    const duel = this.getActiveDuelInRoom(spectator.roomId);
    if (!duel) {
      return {
        ok: false,
        message: "There is no active duel in this room to wager on.",
      };
    }
    if (
      spectator.characterId === duel.fighterAId ||
      spectator.characterId === duel.fighterBId
    ) {
      return {
        ok: false,
        message: "Active duelists cannot place spectator wagers!",
      };
    }
    if (
      backedFighter.characterId !== duel.fighterAId &&
      backedFighter.characterId !== duel.fighterBId
    ) {
      return {
        ok: false,
        message: `${backedFighter.name} is not fighting in this duel.`,
      };
    }
    if (amount < 10 || spectator.gold < amount) {
      return {
        ok: false,
        message: `Minimum wager is 10 gold (You have ${spectator.gold}g).`,
      };
    }
    if (duel.wagers.has(spectator.characterId)) {
      return {
        ok: false,
        message: "You have already placed a wager on this match.",
      };
    }

    spectator.gold -= amount;
    duel.wagers.set(spectator.characterId, {
      backedFighterId: backedFighter.characterId,
      amount,
    });

    return {
      ok: true,
      message: `Placed ${amount} gold wager on ${backedFighter.name}!`,
    };
  }
  public static async concludeDuel(
    winner: LivePlayer,
    loser: LivePlayer,
    world: World,
    reason = "defeated",
  ): Promise<void> {
    const duel =
      this.getActiveDuelForPlayer(winner.characterId) ??
      this.getActiveDuelForPlayer(loser.characterId);
    if (!duel) return;

    this.activeDuels.delete(duel.id);
    this.playerToDuel.delete(duel.fighterAId);
    this.playerToDuel.delete(duel.fighterBId);

    winner.pvpTargetId = undefined;
    loser.pvpTargetId = undefined;

    // Safe PvP restoration: restore full HP/Mana and clear combat debuffs
    winner.hp = ItemStats.getEffectiveMaxHp(winner);
    winner.mana = ItemStats.getEffectiveMaxMana(winner);
    loser.hp = ItemStats.getEffectiveMaxHp(loser);
    loser.mana = ItemStats.getEffectiveMaxMana(loser);
    AffectManager.clearPlayerAffects(winner);
    AffectManager.clearPlayerAffects(loser);

    const potGold = duel.stakeGold * 2;
    winner.gold += potGold;

    const room = world.rooms.get(duel.roomId);
    room?.broadcast(
      `\r\n{Y*** ARENA VICTORY! ${winner.name} has ${reason} ${loser.name}!${potGold > 0 ? ` (Won ${potGold}g stake)` : ""} ***{x`,
    );

    // Resolve Spectator Parimutuel Betting Pool
    let totalPool = 0;
    let winningSidePool = 0;
    for (const w of duel.wagers.values()) {
      totalPool += w.amount;
      if (w.backedFighterId === winner.characterId) winningSidePool += w.amount;
    }

    if (totalPool > 0) {
      for (const [specId, w] of duel.wagers.entries()) {
        const spec = world.players.get(specId);
        if (!spec) continue;
        if (w.backedFighterId === winner.characterId && winningSidePool > 0) {
          const share = Math.max(
            w.amount,
            Math.floor((w.amount / winningSidePool) * totalPool),
          );
          spec.gold += share;
          spec.session.sendLine(
            `{G[Wager Won] ${winner.name} won! You collect ${share} gold from the betting pool!{x`,
          );
        } else {
          spec.session.sendLine(
            `{R[Wager Lost] ${loser.name} fell in the arena. You lost your ${w.amount}g wager.{x`,
          );
        }
      }
    }

    // Persist Win/Loss Leaderboard stats in PostgreSQL
    await this.recordDuelResult(winner.characterId, winner.name, true, potGold);
    await this.recordDuelResult(loser.characterId, loser.name, false, 0);
  }

  private static async recordDuelResult(
    characterId: number,
    characterName: string,
    won: boolean,
    goldWon: number,
  ): Promise<void> {
    const [existing] = await db
      .select()
      .from(duelRecords)
      .where(eq(duelRecords.characterId, characterId));

    if (!existing) {
      await db.insert(duelRecords).values({
        characterId,
        characterName,
        wins: won ? 1 : 0,
        losses: won ? 0 : 1,
        goldWon,
        updatedAt: new Date(),
      });
    } else {
      await db
        .update(duelRecords)
        .set({
          characterName,
          wins: existing.wins + (won ? 1 : 0),
          losses: existing.losses + (won ? 0 : 1),
          goldWon: existing.goldWon + goldWon,
          updatedAt: new Date(),
        })
        .where(eq(duelRecords.characterId, characterId));
    }
  }

  public static async getTopDuelists(limit = 10) {
    return db
      .select()
      .from(duelRecords)
      .orderBy(desc(duelRecords.wins), desc(duelRecords.goldWon))
      .limit(limit);
  }
  public static processDuelCombatRound(
    world: World,
    rollDiceFn: (diceExpr: string) => number,
  ): void {
    const processedDuels = new Set<string>();
    for (const player of world.players.values()) {
      if (!player.pvpTargetId) continue;
      const duel = this.getActiveDuelForPlayer(player.characterId);
      if (!duel || processedDuels.has(duel.id)) continue;
      processedDuels.add(duel.id);

      const fighterA = world.players.get(duel.fighterAId);
      const fighterB = world.players.get(duel.fighterBId);
      if (
        !fighterA ||
        !fighterB ||
        fighterA.roomId !== duel.roomId ||
        fighterB.roomId !== duel.roomId
      ) {
        if (fighterA && fighterB) {
          const victor = fighterA.roomId === duel.roomId ? fighterA : fighterB;
          const forfeiter = victor === fighterA ? fighterB : fighterA;
          void this.concludeDuel(
            victor,
            forfeiter,
            world,
            "won by forfeit against",
          );
        }
        continue;
      }

      const executePvpSwing = (
        attacker: LivePlayer,
        defender: LivePlayer,
      ): boolean => {
        const atkBonus = ItemStats.getBonuses(attacker);
        const defBonus = ItemStats.getBonuses(defender);
        const wielded = attacker.equipment["WIELD"];
        const dice =
          typeof wielded?.properties.damageDice === "string"
            ? wielded.properties.damageDice
            : "1d6+2";

        const hitRoll =
          Math.floor(Math.random() * 20) +
          1 +
          atkBonus.hitroll +
          Math.floor(attacker.level / 3);
        const targetAc = 10 + Math.floor(defBonus.ac / 2);
        if (hitRoll < targetAc) {
          attacker.session.sendLine(
            `{DYour duel strike misses ${defender.name}.{x`,
          );
          defender.session.sendLine(
            `{C${attacker.name}'s strike misses you!{x`,
          );
          return false;
        }

        const rawDmg = Math.max(
          1,
          rollDiceFn(dice) +
            atkBonus.damroll +
            Math.floor((ItemStats.getEffectiveStat(attacker, "str") - 10) / 2),
        );
        const finalDmg = Math.max(1, Math.floor(rawDmg * 0.65));
        defender.hp = Math.max(0, defender.hp - finalDmg);

        attacker.session.sendLine(
          `{Y[Duel] You strike ${defender.name} for ${finalDmg} damage! (${defender.hp}/${ItemStats.getEffectiveMaxHp(defender)} HP){x`,
        );
        defender.session.sendLine(
          `{R[Duel] ${attacker.name} strikes you for ${finalDmg} damage! (${defender.hp}/${ItemStats.getEffectiveMaxHp(defender)} HP){x`,
        );

        return defender.hp <= 0;
      };

      if (executePvpSwing(fighterA, fighterB)) {
        void this.concludeDuel(fighterA, fighterB, world);
        continue;
      }
      if (executePvpSwing(fighterB, fighterA)) {
        void this.concludeDuel(fighterB, fighterA, world);
      }
    }
  }
}
