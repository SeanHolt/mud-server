import { BountyManager, MIN_BOUNTY_GOLD } from '../world/BountyManager.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerBountyCommands(registry: CommandRegistry): void {
  registry.register(
    'bounties',
    (player, _args, world) => {
      const active = BountyManager.getActiveBounties(world);
      player.session.sendLine('\r\n{R=== Obsidian Syndicate Bounty Board & Hit Contracts ==={x');
      if (active.length === 0) {
        player.session.sendLine('  No active hit contracts are currently posted across the realm.');
        player.session.sendLine(
          `\r\n{DPost a contract: \`bounty <player> <gold>\` or \`bounty mob <keyword> <gold>\` (Min ${MIN_BOUNTY_GOLD}g){x`,
        );
        return;
      }

      for (const b of active) {
        const badge = b.targetKind === 'PLAYER' ? '{R[PLAYER]{x' : '{Y[MOB]   {x';
        let hint = '';
        if (b.targetKind === 'PLAYER' && b.targetCharacterId) {
          const online = world.players.get(b.targetCharacterId);
          const roomTitle = online ? world.rooms.get(online.roomId)?.title : null;
          hint = online ? ` {G(Online — ${roomTitle ?? 'In Realm'}){x` : ' {D(Offline){x';
        } else if (b.targetKind === 'MOB' && b.targetMobTemplateId) {
          const proto = world.mobPrototypes.get(b.targetMobTemplateId);
          if (proto) {
            const zName = world.zones.get(proto.zoneId)?.name ?? `Zone #${proto.zoneId}`;
            hint = ` {C(Lvl ${proto.level} — ${zName}){x`;
          }
        }

        player.session.sendLine(`  {W#${String(b.id).padEnd(3)}{x ${badge} {W${b.targetName}{x${hint}`);
        player.session.sendLine(`       Reward: {Y${b.rewardGold} gold{x  |  Posted by: ${b.issuerName}`);
      }

      player.session.sendLine(
        `\r\n{DUsage: \`bounty <player> <gold>\` | \`bounty mob <keyword> <gold>\` | \`bounty cancel <id>\` | \`bounty info <name>\`{x`,
      );
    },
    ['bountyboard', 'contracts'],
    {
      category: 'PvP & Social',
      usage: 'bounties',
      description: 'Displays all active player-placed hit contracts and monster bounties across the realm.',
    },
  );

  registry.register(
    'bounty',
    async (player, args, world) => {
      const tokens = args.trim().split(/\s+/).filter(Boolean);
      if (tokens.length === 0) {
        await registry.execute(player, 'bounties', world);
        return;
      }

      const sub = tokens[0].toLowerCase();

      if (sub === 'list' || sub === 'board') {
        await registry.execute(player, 'bounties', world);
        return;
      }

      if (sub === 'cancel' || sub === 'remove') {
        const id = Number.parseInt(tokens[1] ?? '', 10);
        if (Number.isNaN(id)) {
          player.session.sendLine('Usage: `bounty cancel <contractId>`');
          return;
        }
        await BountyManager.cancelBounty(player, id, world);
        return;
      }

      if (sub === 'info' || sub === 'check') {
        const query = tokens.slice(1).join(' ').trim().toLowerCase() || player.name.toLowerCase();
        const matches = BountyManager.getActiveBounties(world).filter((b) =>
          b.targetName
            .replace(/\{[a-zA-Z]/g, '')
            .toLowerCase()
            .includes(query),
        );
        if (matches.length === 0) {
          player.session.sendLine(
            `{DNo active bounty contracts matching '${tokens.slice(1).join(' ') || player.name}'.{x`,
          );
          return;
        }
        for (const m of matches) {
          player.session.sendLine(
            `{Y[Contract #${m.id}] ${m.targetKind}: ${m.targetName} — Reward: ${m.rewardGold}g (Posted by ${m.issuerName}){x`,
          );
        }
        return;
      }

      if (sub === 'mob' || sub === 'monster') {
        const goldArg = tokens[tokens.length - 1];
        const amount = Number.parseInt(goldArg ?? '', 10);
        const mobKw = tokens.slice(1, -1).join(' ').trim().toLowerCase();
        if (!mobKw || Number.isNaN(amount)) {
          player.session.sendLine(`Usage: \`bounty mob <mobKeyword> <gold>\` (Min ${MIN_BOUNTY_GOLD}g)`);
          return;
        }

        const idNum = Number.parseInt(mobKw.replace(/^#/, ''), 10);
        const proto =
          (!Number.isNaN(idNum) ? world.mobPrototypes.get(idNum) : undefined) ??
          Array.from(world.mobPrototypes.values()).find((m) =>
            m.keywords
              .toLowerCase()
              .split(/\s+/)
              .some((k) => k.startsWith(mobKw)),
          ) ??
          Array.from(world.mobPrototypes.values()).find((m) =>
            m.shortDesc
              .replace(/\{[a-zA-Z]/g, '')
              .toLowerCase()
              .includes(mobKw),
          );

        if (!proto) {
          player.session.sendLine(`{RNo monster template found matching '${mobKw}'.{x`);
          return;
        }

        await BountyManager.placeMobBounty(player, proto, amount, world);
        return;
      }

      // Default: `bounty <playerName> <gold>`
      if (tokens.length < 2) {
        player.session.sendLine(
          `Usage: \`bounty <playerName> <gold>\` or \`bounty mob <mobKeyword> <gold>\` (Min ${MIN_BOUNTY_GOLD}g)`,
        );
        return;
      }

      const targetName = tokens[0];
      const amount = Number.parseInt(tokens[1], 10);
      await BountyManager.placePlayerBounty(player, targetName, amount, world);
    },
    ['hitcontract'],
    {
      category: 'PvP & Social',
      usage: 'bounty <player|mob <keyword>> <gold> | bounty cancel <id> | bounty info <name>',
      description:
        'Places an escrowed gold hit contract on a rival player or monster, claimed automatically upon defeat.',
    },
  );
}
