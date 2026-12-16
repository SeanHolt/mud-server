import { ansiToHtml } from './ansi.js';
import { initChatAndAudio, processIncomingOutputForChat } from './chat.js';
import { initClanModal } from './clanModal.js';
import { handleGmcpPacket, renderConstellation } from './hud.js';
import { initSpellbookModal } from './modals.js';
import {
  initTriggersModal,
  openTriggersModal,
  processIncomingOutputForTriggers,
  updateTriggerGmcpState,
} from './triggers.js';

const terminal = document.getElementById('terminal');
const input = document.getElementById('cmd-input');
const badge = document.getElementById('status-badge');
const history = [];
let historyIdx = -1;
let ws;

const MAX_TERMINAL_CHUNKS = 500;
let scrollScheduled = false;

function appendOutput(text) {
  const span = document.createElement('span');
  span.innerHTML = ansiToHtml(text);
  terminal.appendChild(span);

  while (terminal.childNodes.length > MAX_TERMINAL_CHUNKS) {
    terminal.removeChild(terminal.firstChild);
  }

  if (!scrollScheduled) {
    scrollScheduled = true;
    requestAnimationFrame(() => {
      terminal.scrollTop = terminal.scrollHeight;
      scrollScheduled = false;
    });
  }
}

function sendCommand(cmd) {
  if (cmd.trim().toLowerCase() === '/triggers') {
    openTriggersModal();
    return;
  }
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  ws.send(`${cmd}\r\n`);
  appendOutput(`\x1b[1;30m> ${cmd}\x1b[0m\r\n`);
  if (cmd.trim()) {
    history.unshift(cmd);
    if (history.length > 50) history.pop();
  }
  historyIdx = -1;
}

function connect() {
  const port = window.MUD_WS_PORT || 8080;
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.hostname || 'localhost'}:${port}`);

  ws.onopen = () => {
    badge.textContent = 'Connected';
    badge.classList.add('connected');
  };

  ws.onmessage = (e) => {
    if (typeof e.data === 'string' && e.data.startsWith('\x00GMCP:')) {
      try {
        const parsed = JSON.parse(e.data.slice(6));
        handleGmcpPacket(parsed.pkg, parsed.data);
        updateTriggerGmcpState(parsed.pkg, parsed.data);
      } catch {
        // Ignore malformed telemetry frame
      }
      return;
    }
    processIncomingOutputForChat(e.data);
    appendOutput(e.data);
    processIncomingOutputForTriggers(e.data);
  };

  ws.onclose = () => {
    badge.textContent = 'Disconnected';
    badge.classList.remove('connected');
    appendOutput('\r\n\x1b[1;31m[Connection closed]\x1b[0m\r\n');
  };
}

// Event delegation for all [data-cmd] buttons & SVG constellation nodes
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-cmd]');
  if (!target) return;
  const cmd = target.getAttribute('data-cmd');
  if (cmd) {
    sendCommand(cmd);
    input.focus();
  }
});

// Hover descriptions for SVG constellation nodes
document.getElementById('constellation-svg').addEventListener('mouseover', (e) => {
  const node = e.target.closest('[data-desc]');
  if (node) {
    document.getElementById('talent-hover-desc').textContent = node.getAttribute('data-desc');
  }
});

document.getElementById('open-talents-btn').addEventListener('click', () => {
  document.getElementById('talent-modal').style.display = 'flex';
  renderConstellation();
});

document.getElementById('close-talents-btn').addEventListener('click', () => {
  document.getElementById('talent-modal').style.display = 'none';
});

document.getElementById('input-row').addEventListener('submit', (e) => {
  e.preventDefault();
  sendCommand(input.value);
  input.value = '';
});

input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowUp' && historyIdx + 1 < history.length) {
    historyIdx++;
    input.value = history[historyIdx];
    e.preventDefault();
  } else if (e.key === 'ArrowDown') {
    historyIdx = Math.max(-1, historyIdx - 1);
    input.value = historyIdx === -1 ? '' : history[historyIdx];
    e.preventDefault();
  }
});

document.getElementById('reconnect-btn').addEventListener('click', connect);
initSpellbookModal(sendCommand);
initClanModal(sendCommand);
initTriggersModal(sendCommand, appendOutput);
initChatAndAudio();
connect();
