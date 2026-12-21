import { eq, ilike } from 'drizzle-orm';
import { db } from '../db/index.js';
import { type BountyRecord, bounties, characters } from '../db/schema.js';
import type { LiveMob, LivePlayer } from './Entities.js';
import { FactionManager } from './FactionManager.js';
import type { MobTemplate, World } from './World.js';

export const MIN_BOUNTY_GOLD = 100;
const CANCEL_REFUND_RATE = 0.85;

export class BountyManager {
  public static getActiveBounties(world: World): BountyRecord[] {
    return Array.from(world.bounties.values())
      .filter((b) => b.status === 'ACTIVE')
      .sort((a, b) => b.rewardGold - a.rewardGold || a.id - b.id);
  }

  public static getActiveBountyForPlayer(world: World, characterId: number): BountyRecord | undefined {
    for (const b of world.bounties.values()) {
      if (b.status === 'ACTIVE' && b.targetKind === 'PLAYER' && b.targetCharacterId === characterId) {
        return b;
      }
    }
    return undefined;
  }

  public static getActiveBountyForMob(world: World, mobTemplateId: number): BountyRecord | undefined {
    for (const b of world.bounties.values()) {
      if (b.status === 'ACTIVE' && b.targetKind === 'MOB' && b.targetMobTemplateId === mobTemplateId) {
        return b;
      }
    }
    return undefined;
  }

  private static broadcastRealm(world: World, msg: string): void {
    for (const p of world.players.values()) {
      p.session.sendLine(`\r\n${msg}`);
    }
  }

  public static async placePlayerBounty(
    issuer: LivePlayer,
    rawTargetName: string,
    goldAmount: number,
    world: World,
  ): Promise<void> {
    const cleanName = rawTargetName.trim();
    if (!cleanName) {
      issuer.session.sendLine('Usage: `bounty <playerName> <gold>`');
      return;
    }

    const amount = Math.floor(goldAmount);
    if (Number.isNaN(amount) || amount < MIN_BOUNTY_GOLD) {
      issuer.session.sendLine(`{RMinimum bounty contract is ${MIN_BOUNTY_GOLD} gold.{x`);
      return;
    }

    if (issuer.gold < amount) {
      issuer.session.sendLine(
        `{RYou need ${amount} gold to escrow that contract (you have ${issuer.gold}g).{x`,
      );
      return;
    }

    // Resolve target character (online first, then DB lookup)
    const onlineTarget = Array.from(world.players.values()).find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase(),
    );

    let targetCharId: number | null = onlineTarget?.characterId ?? null;
    let resolvedName = onlineTarget?.name ?? cleanName;

    if (!targetCharId) {
      const [dbChar] = await db.select().from(characters).where(ilike(characters.name, cleanName)).limit(1);
      if (!dbChar) {
        issuer.session.sendLine(`{RNo adventurer named '${cleanName}' exists in the realm.{x`);
        return;
      }
      targetCharId = dbChar.id;
      resolvedName = dbChar.name;
    }

    if (targetCharId === issuer.characterId) {
      issuer.session.sendLine('{RYou cannot place a hit contract on yourself!{x');
      return;
    }

    if (onlineTarget && onlineTarget.role !== 'PLAYER') {
      issuer.session.sendLine('{RYou cannot place a bounty on an Immortal staff member.{x');
      return;
    }

    issuer.gold -= amount;

    // Stack onto an existing active contract for the same player if one exists
    const existing = this.getActiveBountyForPlayer(world, targetCharId);
    if (existing) {
      const nextTotal = existing.rewardGold + amount;
      const [updated] = await db
        .update(bounties)
        .set({ rewardGold: nextTotal, issuerName: issuer.name, issuerCharacterId: issuer.characterId })
        .where(eq(bounties.id, existing.id))
        .returning();
      world.bounties.set(updated.id, updated);

      this.broadcastRealm(
        world,
        `{R[BOUNTY BOARD] ${issuer.name} raised the hit contract on {W${resolvedName}{R by ${amount}g (Total Reward: {Y${nextTotal}g{R)!{x`,
      );
      return;
    }

    const [created] = await db
      .insert(bounties)
      .values({
        issuerCharacterId: issuer.characterId,
        issuerName: issuer.name,
        targetKind: 'PLAYER',
        targetCharacterId: targetCharId,
        targetMobTemplateId: null,
        targetName: resolvedName,
        rewardGold: amount,
        status: 'ACTIVE',
      })
      .returning();

    world.bounties.set(created.id, created);
    this.broadcastRealm(
      world,
      `{R[BOUNTY BOARD] New Hit Contract #{Y${created.id}{R: {W${resolvedName}{R — Reward: {Y${amount} gold{R (posted by ${issuer.name})!{x`,
    );
  }

  public static async placeMobBounty(
    issuer: LivePlayer,
    mobProto: MobTemplate,
    goldAmount: number,
    world: World,
  ): Promise<void> {
    const amount = Math.floor(goldAmount);
    if (Number.isNaN(amount) || amount < MIN_BOUNTY_GOLD) {
      issuer.session.sendLine(`{RMinimum monster bounty contract is ${MIN_BOUNTY_GOLD} gold.{x`);
      return;
    }
    if (issuer.gold < amount) {
      issuer.session.sendLine(
        `{RYou need ${amount} gold to escrow that contract (you have ${issuer.gold}g).{x`,
      );
      return;
    }

    issuer.gold -= amount;
    const existing = this.getActiveBountyForMob(world, mobProto.id);
    if (existing) {
      const nextTotal = existing.rewardGold + amount;
      const [updated] = await db
        .update(bounties)
        .set({ rewardGold: nextTotal, issuerName: issuer.name, issuerCharacterId: issuer.characterId })
        .where(eq(bounties.id, existing.id))
        .returning();
      world.bounties.set(updated.id, updated);

      this.broadcastRealm(
        world,
        `{Y[BOUNTY BOARD] ${issuer.name} added ${amount}g to the monster contract on {W${mobProto.shortDesc}{Y (Total: {G${nextTotal}g{Y)!{x`,
      );
      return;
    }

    const [created] = await db
      .insert(bounties)
      .values({
        issuerCharacterId: issuer.characterId,
        issuerName: issuer.name,
        targetKind: 'MOB',
        targetCharacterId: null,
        targetMobTemplateId: mobProto.id,
        targetName: mobProto.shortDesc,
        rewardGold: amount,
        status: 'ACTIVE',
      })
      .returning();

    world.bounties.set(created.id, created);
    this.broadcastRealm(
      world,
      `{Y[BOUNTY BOARD] Monster Contract #{G${created.id}{Y: Slay {W${mobProto.shortDesc}{Y (Lvl ${mobProto.level}) for {G${amount} gold{Y!{x`,
    );
  }

  public static async cancelBounty(issuer: LivePlayer, bountyId: number, world: World): Promise<void> {
    const record = world.bounties.get(bountyId);
    if (record?.status !== 'ACTIVE') {
      issuer.session.sendLine(`{RNo active bounty contract found with ID #${bountyId}.{x`);
      return;
    }
    if (record.issuerCharacterId !== issuer.characterId && issuer.role === 'PLAYER') {
      issuer.session.sendLine('{RYou can only cancel bounty contracts that you posted.{x');
      return;
    }

    const refund = Math.floor(record.rewardGold * CANCEL_REFUND_RATE);
    await db.update(bounties).set({ status: 'CANCELLED' }).where(eq(bounties.id, bountyId));
    world.bounties.delete(bountyId);

    issuer.gold += refund;
    issuer.session.sendLine(
      `{Y[Bounty Board] Cancelled Contract #${bountyId} on ${record.targetName}. Refunded ${refund}g (85% after 15% Syndicate fee).{x`,
    );
  }

  public static async onMobKilled(killer: LivePlayer, mob: LiveMob, world: World): Promise<void> {
    const active = this.getActiveBountyForMob(world, mob.templateId);
    if (!active) return;

    world.bounties.delete(active.id);
    await db
      .update(bounties)
      .set({ status: 'CLAIMED', claimedByName: killer.name })
      .where(eq(bounties.id, active.id));

    killer.gold += active.rewardGold;
    killer.session.sendLine(
      `\r\n{G*** BOUNTY CLAIMED! You collect ${active.rewardGold} gold for slaying ${active.targetName}! ***{x`,
    );
    FactionManager.adjustReputation(killer, 'SYNDICATE', 35, true, world);
    this.broadcastRealm(
      world,
      `{G[BOUNTY CLAIMED] ${killer.name} claimed Contract #${active.id} (${active.targetName}) for {Y${active.rewardGold} gold{G!{x`,
    );
  }

  public static async onPlayerDefeated(victor: LivePlayer, loser: LivePlayer, world: World): Promise<void> {
    if (victor.characterId === loser.characterId) return;
    const active = this.getActiveBountyForPlayer(world, loser.characterId);
    if (!active) return;

    world.bounties.delete(active.id);
    await db
      .update(bounties)
      .set({ status: 'CLAIMED', claimedByName: victor.name })
      .where(eq(bounties.id, active.id));

    victor.gold += active.rewardGold;
    victor.session.sendLine(
      `\r\n{R*** HIT CONTRACT FULFILLED! You claim ${active.rewardGold} gold for defeating ${loser.name}! ***{x`,
    );
    FactionManager.adjustReputation(victor, 'SYNDICATE', 45, true, world);
    this.broadcastRealm(
      world,
      `{R[BOUNTY CLAIMED] ${victor.name} fulfilled the hit contract on {W${loser.name}{R and claimed {Y${active.rewardGold} gold{R!{x`,
    );
  }
}
