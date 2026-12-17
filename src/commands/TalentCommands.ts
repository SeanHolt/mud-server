import { MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import {
  ASCENSION_EXP_PER_POINT,
  type ConstellationBranch,
  MAX_TOTAL_TALENT_POINTS,
  RESPEC_GOLD_COST,
  TALENT_NODES,
  TalentManager,
} from '../combat/Talents.js';
import { PlayerPersistence } from '../db/PlayerPersistence.js';
import type { CommandRegistry } from './CommandRegistry.js';

const BRANCH_TITLES: Record<ConstellationBranch, string> = {
  BULWARK: "{C=== Titan's Bulwark (Raid Tank & Survival) ==={x",
  EXECUTIONER: '{R=== Apex Executioner (Physical & Crit Raid DPS) ==={x',
  ASTRAL: '{M=== Astral Sovereign (Spell Power, Mana & Healing) ==={x',
};

export function registerTalentCommands(registry: CommandRegistry): void {
  registry.register(
    'talents',
    (player) => {
      const spent = TalentManager.getSpentPoints(player);
      const total = TalentManager.getTotalEarnedPoints(player);

      player.session.sendLine('\r\n{Y=== Endgame Ascension & Talent Constellations ==={x');
      if (player.level < MAX_PLAYER_LEVEL && total === 0) {
        player.session.sendLine(
          `  {DUnlocks at Level ${MAX_PLAYER_LEVEL} (or via Remort). Reach Level ${MAX_PLAYER_LEVEL} to earn Ascension XP!{x`,
        );
      } else {
        player.session.sendLine(
          `  Unspent Points: {G${player.talentPoints}{x  |  Spent: {W${spent}/${MAX_TOTAL_TALENT_POINTS}{x  |  Ascension XP: {C${player.ascensionExp}/${ASCENSION_EXP_PER_POINT}{x`,
        );
      }

      for (const branch of ['BULWARK', 'EXECUTIONER', 'ASTRAL'] as ConstellationBranch[]) {
        player.session.sendLine(`\r\n${BRANCH_TITLES[branch]}`);
        const nodes = Object.values(TALENT_NODES)
          .filter((n) => n.branch === branch)
          .sort((a, b) => a.tier - b.tier);

        for (const node of nodes) {
          const curRank = player.talents.get(node.key) ?? 0;
          const reqMet = !node.requires || (player.talents.get(node.requires) ?? 0) >= 1;
          const statusColor = curRank >= node.maxRank ? '{Y' : curRank > 0 ? '{G' : reqMet ? '{W' : '{D';

          const reqText = node.requires ? ` [Req: ${node.requires}]` : '';
          player.session.sendLine(
            `  ${statusColor}[${curRank}/${node.maxRank}] ${node.key.padEnd(19)}{x - {W${node.name}{x: ${node.description}${reqText}`,
          );
        }
      }

      player.session.sendLine(
        `\r\nCommands: \`invest <nodeKey>\` | \`respec\` (${RESPEC_GOLD_COST}g at Town Square / Temple)`,
      );
    },
    ['constellation', 'talent'],
    { category: 'General' },
  );

  registry.register(
    'invest',
    async (player, args) => {
      const key = args.trim().toLowerCase();
      if (!key) {
        player.session.sendLine('Usage: `invest <nodeKey>` (type `talents` to see all node keys)');
        return;
      }

      const node = TALENT_NODES[key];
      if (!node) {
        player.session.sendLine(`{RUnknown talent node '${key}'. Type 'talents' to view valid keys.{x`);
        return;
      }

      if (player.talentPoints <= 0) {
        player.session.sendLine(
          '{RYou have no unspent Talent Points! Earn Ascension XP at Level 50 or Remort.{x',
        );
        return;
      }

      const curRank = player.talents.get(node.key) ?? 0;
      if (curRank >= node.maxRank) {
        player.session.sendLine(
          `{Y${node.name} is already at maximum rank (${node.maxRank}/${node.maxRank}).{x`,
        );
        return;
      }

      if (node.requires) {
        const prereqRank = player.talents.get(node.requires) ?? 0;
        if (prereqRank < 1) {
          const prereqName = TALENT_NODES[node.requires]?.name ?? node.requires;
          player.session.sendLine(
            `{RYou must invest at least 1 point in '${node.requires}' (${prereqName}) first!{x`,
          );
          return;
        }
      }

      player.talentPoints -= 1;
      player.talents.set(node.key, curRank + 1);
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{G[Talent] Invested 1 point into ${node.name} (${curRank + 1}/${node.maxRank})! (${player.talentPoints} point(s) remaining){x`,
      );
    },
    [],
    { category: 'General' },
  );

  registry.register(
    'respec',
    async (player, args, world) => {
      const room = world.rooms.get(player.roomId);
      if (!room || (room.id !== 1 && !room.flags.includes('BANK'))) {
        player.session.sendLine(
          'You must visit Town Square (#1) or the Temple of the Dawn to respec your talents.',
        );
        return;
      }
      if (player.targetId) {
        player.session.sendLine('{RYou cannot respec while in combat!{x');
        return;
      }

      const spent = TalentManager.getSpentPoints(player);
      if (spent === 0) {
        player.session.sendLine('You have no invested talent points to reset.');
        return;
      }

      if (args.trim().toLowerCase() !== 'confirm') {
        player.session.sendLine(
          `{YResetting all ${spent} invested talent point(s) costs ${RESPEC_GOLD_COST} gold. Type \`respec confirm\` to proceed.{x`,
        );
        return;
      }

      if (player.gold < RESPEC_GOLD_COST) {
        player.session.sendLine(
          `{RYou need ${RESPEC_GOLD_COST} gold to respec (Current: ${player.gold}g).{x`,
        );
        return;
      }

      player.gold -= RESPEC_GOLD_COST;
      player.talentPoints += spent;
      player.talents.clear();
      await PlayerPersistence.savePlayer(player);

      player.session.sendLine(
        `{G[Respec] All ${spent} talent points refunded for ${RESPEC_GOLD_COST} gold! You now have ${player.talentPoints} unspent point(s).{x`,
      );
    },
    [],
    { category: 'General' },
  );
}
