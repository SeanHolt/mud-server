const ANSI_COLORS = {
  30: '#484f58',
  31: '#da3633',
  32: '#2ea043',
  33: '#bb8009',
  34: '#388bfd',
  35: '#a371f7',
  36: '#39c5cf',
  37: '#b1bac4',
  90: '#6e7681',
  91: '#ff7b72',
  92: '#56d364',
  93: '#e3b341',
  94: '#79c0ff',
  95: '#d2a8ff',
  96: '#56d4dd',
  97: '#ffffff',
};

export function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function ansiToHtml(raw) {
  const parts = raw.split(/(\x1b\[[0-9;]*m)/g);
  let html = '';
  let openSpan = false;

  for (const part of parts) {
    const match = /^\x1b\[([0-9;]*)m$/.exec(part);
    if (!match) {
      html += escapeHtml(part);
      continue;
    }
    const codes = match[1].split(';').map(Number);
    if (codes.includes(0) || match[1] === '') {
      if (openSpan) {
        html += '</span>';
        openSpan = false;
      }
      continue;
    }
    const isBold = codes.includes(1);
    const fg = codes.find((c) => (c >= 30 && c <= 37) || (c >= 90 && c <= 97));
    if (fg) {
      if (openSpan) html += '</span>';
      const colorCode = isBold && fg >= 30 && fg <= 37 ? fg + 60 : fg;
      html += `<span style="color:${ANSI_COLORS[colorCode] || '#d0d7de'}">`;
      openSpan = true;
    }
  }

  if (openSpan) html += '</span>';
  return html;
}
