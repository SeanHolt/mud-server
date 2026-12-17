import type { LiveMob, LivePlayer } from '../world/Entities.js';
import type { MobTemplate } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

export type ElementType = 'FIRE' | 'ICE' | 'LIGHTNING' | 'HOLY' | 'SHADOW' | 'PHYSICAL';

export class BestiaryTracker {
  public static getKills(player: LivePlayer, mobTemplateId: number): number {
    return Number(player.flags[`kills_${mobTemplateId}`] ?? 0);
  }

  public static recordKill(player: LivePlayer, mob: LiveMob): void {
    const prev = this.getKills(player, mob.templateId);
    const next = prev + 1;
    player.flags[`kills_${mob.templateId}`] = next;

    if (next === 1) {
      player.session.sendLine(
        `{C[Bestiary] New entry unlocked: ${mob.shortDesc}! Type 'bestiary' to inspect.{x`,
      );
    } else if (next === 5) {
      player.session.sendLine(
        `{G[Bestiary] Tier 2 Reached (Studied): ${mob.shortDesc} — Weaknesses revealed & +5% mastery damage!{x`,
      );
    } else if (next === 15) {
      player.session.sendLine(
        `{Y[Bestiary] Tier 3 Reached (Mastered): ${mob.shortDesc} — Full stats revealed & +12% mastery damage!{x`,
      );
    }
  }

  public static getMasteryBonusMultiplier(player: LivePlayer, mobTemplateId: number): number {
    const kills = this.getKills(player, mobTemplateId);
    if (kills >= 15) return 1.12;
    if (kills >= 5) return 1.05;
    return 1.0;
  }

  public static getMobWeaknesses(aiFlags: string[]): string[] {
    return aiFlags.filter((f) => f.startsWith('WEAK_')).map((f) => f.slice(5));
  }

  public static getMobResistances(aiFlags: string[]): string[] {
    return aiFlags.filter((f) => f.startsWith('RES_')).map((f) => f.slice(4));
  }
}

export function registerBestiaryCommands(registry: CommandRegistry): void {
  registry.register(
    'bestiary',
    (player, args, world) => {
      const allMobs = Array.from(world.mobPrototypes.values());

      if (!args) {
        player.session.sendLine('\r\n{Y=== Monster Bestiary ==={x');
        let discoveredCount = 0;

        for (const proto of allMobs) {
          const kills = BestiaryTracker.getKills(player, proto.id);
          if (kills <= 0) continue;
          discoveredCount++;

          const rank =
            kills >= 15 ? '{Y[Mastered +12%]{x' : kills >= 5 ? '{G[Studied +5%]{x' : '{C[Discovered]{x';
          player.session.sendLine(
            `  [{W#${proto.id}{x] ${proto.shortDesc.padEnd(32)} Kills: ${String(kills).padEnd(4)} ${rank}`,
          );
        }

        if (discoveredCount === 0) {
          player.session.sendLine(
            '  Your bestiary is empty. Defeat monsters in the realm to record their lore!',
          );
        } else {
          player.session.sendLine(
            `\r\nDiscovered ${discoveredCount}/${allMobs.length} creatures. Type {Cbestiary <name|id>{x for details.`,
          );
        }
        return;
      }

      const kw = args.trim().toLowerCase();
      const num = Number.parseInt(kw, 10);
      const proto: MobTemplate | undefined = !Number.isNaN(num)
        ? world.mobPrototypes.get(num)
        : allMobs.find(
            (m) => m.keywords.toLowerCase().includes(kw) || m.shortDesc.toLowerCase().includes(kw),
          );

      if (!proto) {
        player.session.sendLine('No creature matches that name or ID.');
        return;
      }

      const kills = BestiaryTracker.getKills(player, proto.id);
      if (kills <= 0 && player.role === 'PLAYER') {
        player.session.sendLine(
          '{RYou have not defeated this creature yet. Slay one to unlock its bestiary entry!{x',
        );
        return;
      }

      const weak = BestiaryTracker.getMobWeaknesses(proto.aiFlags);
      const res = BestiaryTracker.getMobResistances(proto.aiFlags);
      const behaviors = proto.aiFlags.filter(
        (f) => !f.startsWith('WEAK_') && !f.startsWith('RES_') && !f.startsWith('SHOP_'),
      );

      player.session.sendLine(`\r\n{Y=== Bestiary Entry: ${proto.shortDesc} (#${proto.id}) ==={x`);
      player.session.sendLine(`  ${proto.longDesc}`);
      player.session.sendLine(
        `  Kills Recorded: {G${kills}{x   Mastery Bonus: {Y+${kills >= 15 ? 12 : kills >= 5 ? 5 : 0}% damage{x`,
      );
      player.session.sendLine(
        `  Level: {W${proto.level}{x   Max HP: {G${proto.maxHp}{x   Damage Dice: {R${proto.damageDice}{x`,
      );

      if (kills >= 5 || player.role !== 'PLAYER') {
        player.session.sendLine(`  Weaknesses:  {R${weak.length > 0 ? weak.join(', ') : 'None known'}{x`);
        player.session.sendLine(`  Resistances: {C${res.length > 0 ? res.join(', ') : 'None known'}{x`);
      } else {
        player.session.sendLine(`  Weaknesses:  {D[Defeat ${5 - kills} more to unlock]{x`);
      }

      if (kills >= 15 || player.role !== 'PLAYER') {
        player.session.sendLine(`  Rewards:     {Y${proto.expReward} XP, ${proto.goldReward} Gold{x`);
        player.session.sendLine(
          `  Behaviors:   {M${behaviors.length > 0 ? behaviors.join(', ') : 'Standard'}{x`,
        );
      } else {
        player.session.sendLine(`  Rewards/AI:  {D[Defeat ${15 - kills} more to unlock]{x`);
      }
    },
    ['monsters', 'lore'],
    { category: 'General' },
  );

  registry.register(
    'study',
    (player, args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room) return;

      const mob = args
        ? Array.from(room.mobs.values()).find((m) => m.keywords.toLowerCase().includes(args.toLowerCase()))
        : player.targetId
          ? room.mobs.get(player.targetId)
          : undefined;

      if (!mob) {
        player.session.sendLine('Study which creature?');
        return;
      }

      const kills = BestiaryTracker.getKills(player, mob.templateId);
      const weak = BestiaryTracker.getMobWeaknesses(mob.aiFlags);
      const res = BestiaryTracker.getMobResistances(mob.aiFlags);

      player.session.sendLine(`\r\n{CYou carefully size up ${mob.shortDesc} (Level ${mob.level})...{x`);
      player.session.sendLine(
        `  Condition: {G${Math.ceil((mob.hp / mob.maxHp) * 100)}% HP{x (${mob.hp}/${mob.maxHp})`,
      );
      if (
        kills >= 5 ||
        player.characterClass === 'MAGE' ||
        player.characterClass === 'CLERIC' ||
        player.role !== 'PLAYER'
      ) {
        player.session.sendLine(`  Weaknesses:  {R${weak.length > 0 ? weak.join(', ') : 'None'}{x`);
        player.session.sendLine(`  Resistances: {C${res.length > 0 ? res.join(', ') : 'None'}{x`);
      } else {
        player.session.sendLine(
          `  {DDefeat 5 of this creature (or play a Mage/Cleric) to discern elemental weaknesses.{x`,
        );
      }
    },
    [],
    { category: 'Combat' },
  );
}
