import type { LivePlayer } from '../world/Entities.js';
import type { CommandRegistry } from './CommandRegistry.js';

export type AutoOptionKey =
  'autogold' | 'autoloot' | 'autosac' | 'autoskin' | 'autoexit' | 'autoassist' | 'brief' | 'color';

const DEFAULT_PREFS: Record<AutoOptionKey, boolean> = {
  autogold: true,
  autoloot: false,
  autosac: false,
  autoskin: false,
  autoexit: true,
  autoassist: true,
  brief: false,
  color: true,
};

const OPTION_DESCRIPTIONS: Record<AutoOptionKey, string> = {
  autogold: 'Automatically take gold coins from slain corpses.',
  autoloot: 'Automatically loot all items from slain corpses.',
  autosac: 'Automatically sacrifice empty corpses on kill for +1 XP.',
  autoskin: 'Automatically skins corpses on kill (1/2 tax with autoloot, 1/3 tax without autoloot.',
  autoexit: 'Show available room exits when looking or moving.',
  autoassist: 'Automatically assist group members when they enter combat.',
  brief: 'Hide full room descriptions while moving quickly.',
  color: 'Enable ANSI terminal colors.',
};

export function getPlayerPref(player: LivePlayer, key: AutoOptionKey): boolean {
  const val = player.flags[`pref_${key}`];
  return typeof val === 'boolean' ? val : DEFAULT_PREFS[key];
}

function togglePref(player: LivePlayer, key: AutoOptionKey): void {
  const next = !getPlayerPref(player, key);
  player.flags[`pref_${key}`] = next;
  if (key === 'color') {
    player.session.colorEnabled = next;
  }
  player.session.sendLine(
    next ? `{G[${key.toUpperCase()}] is now ON.{x` : `{Y[${key.toUpperCase()}] is now OFF.{x`,
  );
}

export function registerConfigCommands(registry: CommandRegistry): void {
  registry.register(
    'config',
    (player, args) => {
      const arg = args.trim().toLowerCase() as AutoOptionKey;
      if (arg && arg in DEFAULT_PREFS) {
        togglePref(player, arg);
        return;
      }

      player.session.sendLine('\r\n{Y=== Player Preferences & Auto-Toggles ==={x');
      for (const key of Object.keys(DEFAULT_PREFS) as AutoOptionKey[]) {
        const enabled = getPlayerPref(player, key);
        const badge = enabled ? '{GON {x' : '{ROFF{x';
        player.session.sendLine(`  {W${key.padEnd(10)}{x [${badge}] - ${OPTION_DESCRIPTIONS[key]}`);
      }
      player.session.sendLine('\r\nType any option name (e.g. `autoloot` or `config autosac`) to toggle.');
    },
    ['toggles', 'prefs', 'auto'],
    { category: 'General' },
  );

  for (const key of Object.keys(DEFAULT_PREFS) as AutoOptionKey[]) {
    const aliases = key === 'color' ? ['ansi'] : [];
    registry.register(key, (player) => togglePref(player, key), aliases, { category: 'General' });
  }
}
