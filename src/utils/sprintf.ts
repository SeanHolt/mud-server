const COLOR_TAG_REGEX = /\{[a-zA-Z0-9]/g;

/**
 * Returns the visible character length of a string after stripping ROM color tags ({R, {x, etc.).
 */
export function visibleLength(str: string): number {
  return str.replace(COLOR_TAG_REGEX, '').length;
}

/**
 * Truncates a string to `maxVisible` visible characters while preserving ROM color tags intact.
 */
export function truncateVisible(str: string, maxVisible: number): string {
  if (maxVisible <= 0) return '';
  if (visibleLength(str) <= maxVisible) return str;

  let out = '';
  let visCount = 0;
  let i = 0;

  while (i < str.length && visCount < maxVisible) {
    if (str[i] === '{' && i + 1 < str.length && /[a-zA-Z0-9]/.test(str[i + 1])) {
      out += str[i] + str[i + 1];
      i += 2;
      continue;
    }
    out += str[i];
    visCount += 1;
    i += 1;
  }

  return out;
}

/**
 * C-style sprintf supporting %s, %d, %i, %f, %%, alignment (-), zero-padding (0),
 * minimum width (e.g. %12s), and max visible length truncation (e.g. %.12s or %-12.12s).
 * Safely ignores ROM color tags ({R, {G, {x, etc.) when measuring and truncating widths.
 */
export function sprintf(template: string, ...args: unknown[]): string {
  let argIndex = 0;

  return template.replace(
    /%(%|(-)?(0)?(\d+)?(?:\.(\d+))?([sdif]))/g,
    (fullMatch, token, leftAlign, zeroPad, widthStr, precisionStr, specifier) => {
      if (token === '%') return '%';
      if (argIndex >= args.length) return fullMatch;

      const rawArg = args[argIndex++];
      const width = widthStr ? Number.parseInt(widthStr, 10) : 0;
      const precision = precisionStr !== undefined ? Number.parseInt(precisionStr, 10) : undefined;
      const padChar = zeroPad && !leftAlign && specifier !== 's' ? '0' : ' ';

      let formatted = '';

      if (specifier === 's') {
        formatted = String(rawArg ?? '');
        if (precision !== undefined) {
          formatted = truncateVisible(formatted, precision);
        }
      } else if (specifier === 'd' || specifier === 'i') {
        const num = Math.trunc(Number(rawArg) || 0);
        formatted = String(num);
      } else if (specifier === 'f') {
        const num = Number(rawArg) || 0;
        formatted = precision !== undefined ? num.toFixed(precision) : String(num);
      }

      const visLen = visibleLength(formatted);
      if (width > visLen) {
        const padding = padChar.repeat(width - visLen);
        return leftAlign ? formatted + padding : padding + formatted;
      }

      return formatted;
    },
  );
}
