import { getExpForNextLevel, MAX_PLAYER_LEVEL } from '../combat/CombatManager.js';
import type { LivePlayer } from '../world/Entities.js';
import { ItemStats } from '../world/ItemStats.js';
import type { World } from '../world/World.js';
import type { CommandRegistry } from './CommandRegistry.js';

export const DEFAULT_PROMPT = '<{G%h/%Hhp {C%m/%Mm {Y%v/%Vmv{x> ';

const PROMPT_PRESETS: Record<string, string> = {
  default: '<{G%h/%Hhp {C%m/%Mm {Y%v/%Vmv{x> ',
  compact: '<{G%h{x/{C%m{x/{Y%v{x> ',
  full: '[{W%r{x (#%R) Exits:%e]%n<{G%h/%Hhp {C%m/%Mm {Y%v/%Vmv {M%Xxp{x>%t ',
  combat: '<{G%h/%Hhp {C%m/%Mm {Y%v/%Vmv{x>%t ',
};

export function formatPlayerPrompt(player: LivePlayer, world: World): string {
  const rawTemplate =
    typeof player.flags['prompt'] === 'string' && player.flags['prompt'].length > 0
      ? player.flags['prompt']
      : DEFAULT_PROMPT;

  const effMaxHp = ItemStats.getEffectiveMaxHp(player);
  const effMaxMana = ItemStats.getEffectiveMaxMana(player);
  const nextExp =
    player.level >= MAX_PLAYER_LEVEL ? 0 : Math.max(0, getExpForNextLevel(player.level) - player.exp);
  const room = world.rooms.get(player.roomId);

  const exitsShort = room
    ? Object.entries(room.exits)
        .filter(([, ex]) => !ex.doorFlags?.includes('CLOSED'))
        .map(([dir]) => dir[0].toLowerCase())
        .join('') || 'none'
    : 'none';

  const activeMob = player.targetId ? room?.mobs.get(player.targetId) : undefined;
  const targetStr = activeMob
    ? ` {R[${activeMob.shortDesc}: ${Math.max(0, Math.ceil((activeMob.hp / Math.max(1, activeMob.maxHp)) * 100))}%]{x`
    : '';

  const rendered = rawTemplate.replace(/%([hHmMvVxXglrRetn%])/g, (_match, token: string) => {
    switch (token) {
      case 'h':
        return String(player.hp);
      case 'H':
        return String(effMaxHp);
      case 'm':
        return String(player.mana);
      case 'M':
        return String(effMaxMana);
      case 'v':
        return String(player.moves);
      case 'V':
        return String(player.maxMoves);
      case 'x':
        return String(player.exp);
      case 'X':
        return String(nextExp);
      case 'g':
        return String(player.gold);
      case 'l':
        return String(player.level);
      case 'r':
        return room?.title ?? 'The Void';
      case 'R':
        return String(player.roomId);
      case 'e':
        return exitsShort;
      case 't':
        return targetStr;
      case 'n':
        return '\r\n';
      case '%':
        return '%';
      default:
        return `%${token}`;
    }
  });

  return `\r\n${rendered}`;
}

export function registerPromptCommands(registry: CommandRegistry): void {
  registry.register(
    'prompt',
    (player, args, world) => {
      const trimmed = args.trim();

      if (!trimmed) {
        const current = typeof player.flags['prompt'] === 'string' ? player.flags['prompt'] : DEFAULT_PROMPT;
        player.session.sendLine('\r\n{Y=== Custom Prompt Configuration ==={x');
        player.session.sendLine(`  Current Pattern: {W${current}{x`);
        player.session.sendLine(
          '  {CPresets:{x `prompt default` | `prompt compact` | `prompt full` | `prompt combat`',
        );
        player.session.sendLine('  {CTokens:{x');
        player.session.sendLine('    %h / %H : Current / Max HP        %m / %M : Current / Max Mana');
        player.session.sendLine('    %v / %V : Current / Max Moves     %x / %X : Current XP / XP to Level');
        player.session.sendLine('    %g      : Gold                    %l      : Level');
        player.session.sendLine('    %r / %R : Room Title / Room ID    %e      : Open Exits (nesw)');
        player.session.sendLine('    %t      : Target Enemy HP%        %n      : Newline');
        player.session.sendLine('\r\nExample: `prompt <{G%h/%Hhp {C%m/%Mm {Y%Xxp{x>%t `');
        return;
      }

      const lower = trimmed.toLowerCase();
      if (lower === 'reset' || lower === 'default') {
        delete player.flags['prompt'];
        player.session.sendLine('{GPrompt reset to default.{x');
        return;
      }

      if (lower in PROMPT_PRESETS) {
        player.flags['prompt'] = PROMPT_PRESETS[lower];
        player.session.sendLine(`{GPrompt set to '${lower}' preset.{x`);
        return;
      }

      if (trimmed.length > 140) {
        player.session.sendLine('{RPrompt template cannot exceed 140 characters.{x');
        return;
      }

      // Preserve trailing space if user didn't add one so input doesn't touch '>'
      const pattern = args.endsWith(' ') ? args : `${trimmed} `;
      player.flags['prompt'] = pattern;
      player.session.sendLine(`{GCustom prompt saved! Preview:{x${formatPlayerPrompt(player, world)}`);
    },
    [],
    { category: 'General' },
  );
}
