import type { LivePlayer } from '../world/Entities.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

const MAX_ALIASES = 30;
const MAX_CHAINED_COMMANDS = 6;

export async function tryExecuteAlias(
  player: LivePlayer,
  rawInput: string,
  world: World,
  registry: CommandRegistry,
  depth = 0,
): Promise<boolean> {
  if (depth > 2) {
    player.session.sendLine('{R[Alias] Nested alias depth limit reached.{x');
    return true;
  }

  const trimmed = rawInput.trim();
  if (!trimmed) return false;

  const spaceIdx = trimmed.indexOf(' ');
  const firstWord = (spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx)).toLowerCase();
  const restArgs = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();

  if (firstWord === 'alias' || firstWord === 'unalias') return false;

  const template = player.aliases.get(firstWord);
  if (!template) return false;

  const argTokens = restArgs ? restArgs.split(/\s+/) : [];
  const subCommands = template
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, MAX_CHAINED_COMMANDS);

  for (const sub of subCommands) {
    let expanded = sub.replace(/\$\*/g, restArgs);
    expanded = expanded.replace(/\$(\d+)/g, (_match, numStr: string) => {
      const idx = Number.parseInt(numStr, 10) - 1;
      return argTokens[idx] ?? '';
    });

    if (!/\$(\d+|\*)/.test(sub) && restArgs) {
      expanded = `${expanded} ${restArgs}`;
    }

    const finalCmd = expanded.trim();
    if (!finalCmd) continue;

    if (depth < 2) {
      const handledNested = await tryExecuteAlias(player, finalCmd, world, registry, depth + 1);
      if (handledNested) continue;
    }

    await registry.execute(player, finalCmd, world, true);
  }

  return true;
}

export function registerAliasCommands(registry: CommandRegistry): void {
  registry.register(
    'alias',
    (player, args) => {
      const trimmed = args.trim();

      if (!trimmed) {
        const entries = Array.from(player.aliases.entries());
        player.session.sendLine('\r\n{Y=== Custom Command Aliases ==={x');
        if (entries.length === 0) {
          player.session.sendLine('  You have no custom aliases defined.');
        } else {
          for (const [name, cmd] of entries.sort(([a], [b]) => a.localeCompare(b))) {
            player.session.sendLine(`  {G${name.padEnd(14)}{x -> {W${cmd}{x`);
          }
        }
        player.session.sendLine('\r\nUsage: `alias <shortcut> <cmd1; cmd2 ...>` (supports `$1`, `$2`, `$*`)');
        return;
      }

      const spaceIdx = trimmed.indexOf(' ');
      if (spaceIdx === -1) {
        const existing = player.aliases.get(trimmed.toLowerCase());
        player.session.sendLine(
          existing
            ? `{G${trimmed.toLowerCase()}{x -> {W${existing}{x`
            : `No alias named '${trimmed.toLowerCase()}'. Usage: alias <name> <commands>`,
        );
        return;
      }

      const name = trimmed
        .slice(0, spaceIdx)
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '');
      const expansion = trimmed.slice(spaceIdx + 1).trim();

      if (!name || name === 'alias' || name === 'unalias') {
        player.session.sendLine('{RInvalid or reserved alias name.{x');
        return;
      }
      if (!expansion) {
        player.session.sendLine('Provide the command(s) for this alias.');
        return;
      }
      if (!player.aliases.has(name) && player.aliases.size >= MAX_ALIASES) {
        player.session.sendLine(`{RYou have reached the maximum of ${MAX_ALIASES} aliases.{x`);
        return;
      }

      player.aliases.set(name, expansion.slice(0, 200));
      player.session.sendLine(`{G[Alias] Set '${name}' -> '${player.aliases.get(name)}'{x`);
    },
    ['macro'],
    { category: 'General' },
  );

  registry.register(
    'unalias',
    (player, args) => {
      const name = args.trim().toLowerCase();
      if (!name) {
        player.session.sendLine('Usage: unalias <aliasName>');
        return;
      }
      if (!player.aliases.delete(name)) {
        player.session.sendLine(`No alias named '${name}' exists.`);
        return;
      }
      player.session.sendLine(`{Y[Alias] Removed '${name}'.{x`);
    },
    [],
    { category: 'General' },
  );
}
