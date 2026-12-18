import { sprintf } from '../utils/sprintf.js';
import { TOWER_SET_SHOP } from '../world/EndlessTowerManager.js';
import { getEquippedSetCounts } from '../world/EquipmentSets.js';
import type { CommandRegistry } from './CommandRegistry.js';

export function registerSetCommands(registry: CommandRegistry): void {
  registry.register(
    'sets',
    (player, _args, world) => {
      const allSets = Array.from(world.equipmentSets.values());
      player.session.sendLine('\r\n{Y=== Realm Equipment Sets ==={x');
      if (allSets.length === 0) {
        player.session.sendLine('  No equipment sets have been forged yet.');
        return;
      }

      const equippedCounts = getEquippedSetCounts(player);
      for (const s of allSets) {
        const protoCount = Array.from(world.itemPrototypes.values()).filter(
          (it) => it.setName?.toLowerCase() === s.name.toLowerCase(),
        ).length;
        const maxTierReq = s.tiers.reduce((max, t) => Math.max(max, t.piecesRequired), 0);
        const totalPieces = protoCount > 0 ? protoCount : maxTierReq;
        const wornCount = equippedCounts.get(s.name.toLowerCase())?.count ?? 0;

        player.session.sendLine(
          sprintf('  {W%-22.22s{x | %s ({G%d/%d equipped{x)', s.name, s.displayName, wornCount, totalPieces),
        );
      }
      player.session.sendLine('\r\nType `setinfo <setName>` to inspect member pieces and tier bonuses.');
    },
    [],
    { category: 'Items' },
  );

  registry.register(
    'setinfo',
    (player, args, world) => {
      const query = args.trim().toLowerCase();
      if (!query) {
        player.session.sendLine('Usage: `setinfo <setName>` (type `sets` to list all equipment sets)');
        return;
      }

      const matchedSet = Array.from(world.equipmentSets.values()).find(
        (s) =>
          s.name.toLowerCase() === query ||
          s.name.toLowerCase().startsWith(query) ||
          s.displayName.toLowerCase().includes(query),
      );

      if (!matchedSet) {
        player.session.sendLine(
          `No equipment set found matching '${args.trim()}'. Type \`sets\` to browse all sets.`,
        );
        return;
      }

      const memberItems = Array.from(world.itemPrototypes.values())
        .filter((it) => it.setName?.toLowerCase() === matchedSet.name.toLowerCase())
        .sort((a, b) => a.id - b.id);

      const equippedTemplateIds = new Set(
        Object.values(player.equipment)
          .filter((eq): eq is NonNullable<typeof eq> => Boolean(eq))
          .map((eq) => eq.templateId),
      );

      player.session.sendLine(
        `\r\n{Y=== Equipment Set: ${matchedSet.displayName} (${matchedSet.name}) ==={x`,
      );
      player.session.sendLine('  {CSet Pieces:{x');

      const equippedList = Object.values(player.equipment).filter((eq): eq is NonNullable<typeof eq> =>
        Boolean(eq),
      );
      const wornSetCount = getEquippedSetCounts(player).get(matchedSet.name.toLowerCase())?.count ?? 0;

      if (memberItems.length === 0 && matchedSet.name.toLowerCase() === 'astralspire') {
        for (const entry of TOWER_SET_SHOP) {
          const baseClean = entry.name.replace(/\{[a-zA-Z]/g, '').toLowerCase();
          const isWorn = equippedList.some(
            (eq) =>
              eq.setName?.toLowerCase() === 'astralspire' &&
              eq.shortDesc
                .replace(/\{[a-zA-Z]/g, '')
                .toLowerCase()
                .startsWith(baseClean),
          );
          const statusTag = isWorn ? '{G[EQUIPPED]{x' : '{D[Missing] {x';
          player.session.sendLine(
            sprintf(
              '    %s [{C%-7.7s{x] %-8.8s | %s (%d Tower Tokens)',
              statusTag,
              entry.key,
              entry.wearSlot,
              entry.name,
              entry.cost,
            ),
          );
        }
      } else if (memberItems.length === 0) {
        player.session.sendLine('    (No item templates assigned to this set yet)');
      } else {
        for (const item of memberItems) {
          const isWorn = equippedTemplateIds.has(item.id);
          const statusTag = isWorn ? '{G[EQUIPPED]{x' : '{D[Missing] {x';
          player.session.sendLine(
            sprintf(
              '    %s [{W#%03d{x] %-8.8s | %s (Lvl %d)',
              statusTag,
              item.id,
              item.wearSlot ?? 'NONE',
              item.shortDesc,
              Number(item.properties.minLevel ?? 1),
            ),
          );
        }
      }

      player.session.sendLine('\r\n  {CTier Bonuses:{x');
      const sortedTiers = [...matchedSet.tiers].sort((a, b) => a.piecesRequired - b.piecesRequired);
      for (const t of sortedTiers) {
        const active = wornSetCount >= t.piecesRequired;
        const bits: string[] = [];
        if (t.ac) bits.push(`+${t.ac} AC`);
        if (t.hitroll) bits.push(`+${t.hitroll} Hit`);
        if (t.damroll) bits.push(`+${t.damroll} Dam`);
        if (t.str) bits.push(`+${t.str} STR`);
        if (t.dex) bits.push(`+${t.dex} DEX`);
        if (t.con) bits.push(`+${t.con} CON`);
        if (t.int) bits.push(`+${t.int} INT`);
        if (t.wis) bits.push(`+${t.wis} WIS`);
        if (t.maxHp) bits.push(`+${t.maxHp} MaxHP`);
        if (t.maxMana) bits.push(`+${t.maxMana} MaxMana`);
        if (t.affects && t.affects.length > 0) bits.push(t.affects.join(', '));

        player.session.sendLine(
          `    ${active ? '{G[ACTIVE]{x' : '{D[Locked]{x'} (${t.piecesRequired}-Piece): ${bits.join(', ') || 'None'}`,
        );
      }
    },
    [],
    { category: 'Items' },
  );
}
