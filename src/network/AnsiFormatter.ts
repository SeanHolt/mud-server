const ANSI_MAP: Record<string, string> = {
  '{x': '\x1b[0m', // Reset
  '{d': '\x1b[0;30m', // Dark Gray / Black
  '{r': '\x1b[0;31m', // Dark Red
  '{g': '\x1b[0;32m', // Dark Green
  '{y': '\x1b[0;33m', // Dark Yellow / Brown
  '{b': '\x1b[0;34m', // Dark Blue
  '{m': '\x1b[0;35m', // Dark Magenta
  '{c': '\x1b[0;36m', // Dark Cyan
  '{w': '\x1b[0;37m', // Light Gray / White
  '{D': '\x1b[1;30m', // Bold Dark Gray
  '{R': '\x1b[1;31m', // Bright Red
  '{G': '\x1b[1;32m', // Bright Green
  '{Y': '\x1b[1;33m', // Bright Yellow
  '{B': '\x1b[1;34m', // Bright Blue
  '{M': '\x1b[1;35m', // Bright Magenta
  '{C': '\x1b[1;36m', // Bright Cyan
  '{W': '\x1b[1;37m', // Bright White
};

export class AnsiFormatter {
  public static format(text: string, enableColor = true): string {
    const withEscapes = text.replace(/\{\{/g, '\u0000');
    const colored = enableColor
      ? `${withEscapes.replace(/\{[a-zA-Z]/g, (match) => ANSI_MAP[match] ?? match)}\x1b[0m`
      : withEscapes.replace(/\{[a-zA-Z]/g, '');
    return colored.replace(/\u0000/g, '{');
  }
}
