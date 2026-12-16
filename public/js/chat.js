import { ansiToHtml } from './ansi.js';

const MAX_CHAT_LINES = 80;
const channels = {
  all: [],
  group: [],
  tell: [],
  public: [],
};
const unread = {
  all: 0,
  group: 0,
  tell: 0,
  public: 0,
};

let activeChannel = 'all';
let soundEnabled = localStorage.getItem('mud_sound') !== 'off';
let audioCtx = null;
let lastLowHpAlertAt = 0;

function playTone(freq, durationSec, type = 'sine', gainVal = 0.08) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();

    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(gainVal, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + durationSec);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + durationSec);
  } catch {
    // Ignore browser autoplay restrictions until first click
  }
}

export function playAlertSound(kind) {
  if (kind === 'tell') {
    playTone(660, 0.12, 'triangle', 0.09);
    setTimeout(() => playTone(880, 0.18, 'triangle', 0.09), 110);
  } else if (kind === 'group') {
    playTone(523.25, 0.14, 'sine', 0.07);
  } else if (kind === 'levelup') {
    playTone(523.25, 0.12, 'triangle', 0.1);
    setTimeout(() => playTone(659.25, 0.12, 'triangle', 0.1), 110);
    setTimeout(() => playTone(783.99, 0.25, 'triangle', 0.1), 220);
  } else if (kind === 'lowhp') {
    const now = Date.now();
    if (now - lastLowHpAlertAt < 8000) return;
    lastLowHpAlertAt = now;
    playTone(220, 0.18, 'sawtooth', 0.07);
  }
}

function updateTabBadges() {
  for (const key of ['all', 'group', 'tell', 'public']) {
    const badge = document.getElementById(`badge-${key}`);
    if (!badge) continue;
    badge.textContent = unread[key] > 0 ? `(${unread[key]})` : '';
  }
  document.querySelectorAll('#chat-tabs button[data-chat]').forEach((btn) => {
    btn.className = btn.dataset.chat === activeChannel ? 'active-chat' : '';
  });
}

function renderChatFeed() {
  const feed = document.getElementById('chat-feed');
  if (!feed) return;
  feed.replaceChildren();

  const lines = channels[activeChannel] || [];
  if (lines.length === 0) {
    const hint = document.createElement('span');
    hint.className = 'empty-hint';
    hint.textContent = 'No messages in this channel yet.';
    feed.appendChild(hint);
    return;
  }

  for (const htmlLine of lines) {
    const div = document.createElement('div');
    div.innerHTML = htmlLine;
    feed.appendChild(div);
  }
  feed.scrollTop = feed.scrollHeight;
}

export function initChatAndAudio() {
  const soundBtn = document.getElementById('sound-toggle-btn');
  if (soundBtn) {
    soundBtn.textContent = soundEnabled ? 'Sound: ON' : 'Sound: OFF';
    soundBtn.addEventListener('click', () => {
      soundEnabled = !soundEnabled;
      localStorage.setItem('mud_sound', soundEnabled ? 'on' : 'off');
      soundBtn.textContent = soundEnabled ? 'Sound: ON' : 'Sound: OFF';
      if (soundEnabled) playTone(587.33, 0.14, 'sine', 0.08);
    });
  }

  document.querySelectorAll('#chat-tabs button[data-chat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeChannel = btn.dataset.chat;
      unread[activeChannel] = 0;
      updateTabBadges();
      renderChatFeed();
    });
  });

  const minBtn = document.getElementById('toggle-chat-dock-btn');
  const feed = document.getElementById('chat-feed');
  if (minBtn && feed) {
    minBtn.addEventListener('click', () => {
      const minimized = feed.classList.toggle('minimized');
      minBtn.textContent = minimized ? 'Expand' : 'Minimize';
    });
  }

  renderChatFeed();
}

export function processIncomingOutputForChat(rawText) {
  // Strip ANSI escape codes to inspect clean line prefixes
  const clean = rawText.replace(/\x1b\[[0-9;]*m/g, '');
  const lines = clean
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const rawLines = rawText.split(/\r?\n/).filter((l) => l.trim().length > 0);

  let changed = false;

  lines.forEach((line, idx) => {
    const html = ansiToHtml(rawLines[idx] ?? line);
    let bucket = null;

    if (line.startsWith('[Group]')) {
      bucket = 'group';
      if (!line.startsWith('[Group] You:')) playAlertSound('group');
    } else if (/^\[Tell\]|tells you:|You tell /i.test(line)) {
      bucket = 'tell';
      if (/tells you:/i.test(line)) playAlertSound('tell');
    } else if (/^\[(OOC|Gossip|Wiznet|Announcement|Realm News|Ascension)\]/i.test(line)) {
      bucket = 'public';
    } else if (line.includes('YOU HAVE REACHED LEVEL') || line.includes('ASCENSION MILESTONE')) {
      playAlertSound('levelup');
    }

    if (!bucket) return;

    channels[bucket].push(html);
    if (channels[bucket].length > MAX_CHAT_LINES) channels[bucket].shift();
    if (activeChannel !== bucket) unread[bucket] += 1;

    channels.all.push(html);
    if (channels.all.length > MAX_CHAT_LINES) channels.all.shift();
    if (activeChannel !== 'all') unread.all += 1;

    changed = true;
  });

  if (changed) {
    updateTabBadges();
    renderChatFeed();
  }
}
