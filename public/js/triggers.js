const STORAGE_KEY = 'mud_client_triggers_v1';
const VARS_STORAGE_KEY = 'mud_client_trigger_vars_v1';

const SHOWCASE_TRIGGERS = [
  {
    id: 'trg_auto_loot_sac',
    name: 'Auto-Loot, Sac & Kill Counter',
    pattern: 'is DEAD!!',
    isRegex: false,
    enabled: false,
    mode: 'script',
    action: [
      'mud.vars.kills = (mud.vars.kills || 0) + 1;',
      "mud.send('get all corpse; sac corpse');",
      "mud.echo(`Kill #${mud.vars.kills} logged!`, 'gold');",
    ].join('\n'),
  },
  {
    id: 'trg_smart_vitals_guard',
    name: 'Smart HP/Mana Combat Guard',
    pattern: '^<(\\d+)/(\\d+)hp',
    isRegex: true,
    enabled: false,
    mode: 'script',
    action: [
      'if (mud.target && mud.hpPct > 0 && mud.hpPct < 35) {',
      "  mud.echo(`Critical HP (${mud.hpPct}%) — drinking potion!`, 'red');",
      "  mud.send('quaff potion');",
      '} else if (mud.target && mud.manaPct > 0 && mud.manaPct < 20) {',
      "  mud.send('quaff mana');",
      '}',
    ].join('\n'),
  },
  {
    id: 'trg_monk_adaptive_stance',
    name: 'Monk Adaptive Stance (on Study)',
    pattern: 'weakness.*\\b(PIERCE|SLASH|BLUDGEON|FORCE)\\b',
    isRegex: true,
    enabled: false,
    mode: 'script',
    action: [
      "const map = { PIERCE: 'mantis', SLASH: 'crane', BLUDGEON: 'tiger', FORCE: 'dragon' };",
      'const stance = map[$1.toUpperCase()];',
      "if (stance && mud.class === 'MONK') {",
      '  mud.send(`stance ${stance}`);',
      "  mud.echo(`Shifted to ${stance.toUpperCase()} stance to exploit ${$1}!`, 'cyan');",
      '}',
    ].join('\n'),
  },
  {
    id: 'trg_tell_chime',
    name: 'Incoming Tell Audio Chime',
    pattern: "^(\\w+) tells you '",
    isRegex: true,
    enabled: false,
    mode: 'script',
    action: ['mud.beep(660, 140);', "mud.echo(`New private message from ${$1}!`, 'magenta');"].join('\n'),
  },
  {
    id: 'trg_sanctuary_fade',
    name: 'Re-cast Sanctuary on Fade',
    pattern: 'The white aura around your body fades',
    isRegex: false,
    enabled: false,
    mode: 'command',
    action: "cast 'sanctuary'",
  },
];

let triggers = loadTriggers();
const triggerVars = loadTriggerVars();
let sendCmdFn = null;
let appendLocalFn = null;
let renderListFn = null;
const lastTriggerFireAt = new Map();

const clientState = {
  name: '',
  class: '',
  level: 1,
  hp: 0,
  maxHp: 0,
  mana: 0,
  maxMana: 0,
  moves: 0,
  maxMoves: 0,
  gold: 0,
  target: null,
  mercenary: null,
  roomId: 0,
  roomTitle: '',
  zoneName: '',
  exits: [],
  mobs: [],
};

export function updateTriggerGmcpState(pkg, data) {
  if (!data || typeof data !== 'object') return;
  if (pkg === 'Char.Vitals') {
    Object.assign(clientState, {
      name: data.name ?? clientState.name,
      class: data.characterClass ?? clientState.class,
      level: data.level ?? clientState.level,
      hp: data.hp ?? clientState.hp,
      maxHp: data.maxHp ?? clientState.maxHp,
      mana: data.mana ?? clientState.mana,
      maxMana: data.maxMana ?? clientState.maxMana,
      moves: data.moves ?? clientState.moves,
      maxMoves: data.maxMoves ?? clientState.maxMoves,
      gold: data.gold ?? clientState.gold,
      target: data.target ?? null,
      mercenary: data.mercenary ?? null,
    });
  } else if (pkg === 'Room.Info') {
    Object.assign(clientState, {
      roomId: data.id ?? clientState.roomId,
      roomTitle: data.title ?? clientState.roomTitle,
      zoneName: data.zoneName ?? clientState.zoneName,
      exits: Array.isArray(data.exits) ? data.exits : clientState.exits,
      mobs: Array.isArray(data.mobs) ? data.mobs : clientState.mobs,
    });
  }
}

function loadTriggers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(SHOWCASE_TRIGGERS);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : structuredClone(SHOWCASE_TRIGGERS);
  } catch {
    return structuredClone(SHOWCASE_TRIGGERS);
  }
}

function saveTriggers() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(triggers));
  } catch {}
}

function loadTriggerVars() {
  try {
    const raw = localStorage.getItem(VARS_STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

function saveTriggerVars() {
  try {
    localStorage.setItem(VARS_STORAGE_KEY, JSON.stringify(triggerVars));
  } catch {}
}

function playSynthBeep(freq = 520, durationMs = 120) {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durationMs / 1000);
  } catch {}
}

function stripAnsi(raw) {
  return raw.replace(/\x1b\[[0-9;]*m/g, '');
}

function buildMudApi(trgName) {
  const ansiMap = {
    red: '\x1b[1;31m',
    green: '\x1b[1;32m',
    gold: '\x1b[1;33m',
    blue: '\x1b[1;34m',
    magenta: '\x1b[1;35m',
    cyan: '\x1b[1;36m',
  };
  return {
    ...clientState,
    get hpPct() {
      return clientState.maxHp > 0 ? Math.round((clientState.hp / clientState.maxHp) * 100) : 100;
    },
    get manaPct() {
      return clientState.maxMana > 0 ? Math.round((clientState.mana / clientState.maxMana) * 100) : 100;
    },
    vars: triggerVars,
    send(cmd) {
      if (typeof cmd === 'string' && cmd.trim() && sendCmdFn) sendCmdFn(cmd.trim());
    },
    echo(msg, color = 'magenta') {
      if (!appendLocalFn || typeof msg !== 'string') return;
      const code = ansiMap[color] ?? ansiMap.magenta;
      appendLocalFn(`${code}[Trigger:${trgName}] ${msg}\x1b[0m\r\n`);
    },
    delay(ms, cmdOrFn) {
      const safeMs = Math.min(30000, Math.max(50, Number(ms) || 500));
      setTimeout(() => {
        if (typeof cmdOrFn === 'function') cmdOrFn();
        else if (typeof cmdOrFn === 'string' && cmdOrFn.trim() && sendCmdFn) sendCmdFn(cmdOrFn.trim());
      }, safeMs);
    },
    beep(freq = 520, durationMs = 120) {
      playSynthBeep(freq, durationMs);
    },
  };
}

export function processIncomingOutputForTriggers(rawText) {
  if (!sendCmdFn || triggers.length === 0) return;

  const lines = stripAnsi(rawText)
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return;

  const now = Date.now();
  for (const trg of triggers) {
    if (!trg.enabled || !trg.pattern) continue;
    if (now - (lastTriggerFireAt.get(trg.id) ?? 0) < 600) continue;

    let regex = null;
    if (trg.isRegex) {
      try {
        regex = new RegExp(trg.pattern, 'i');
      } catch {
        continue;
      }
    }

    for (const line of lines) {
      let matched = false;
      let matches = [];
      if (regex) {
        const m = regex.exec(line);
        if (m) {
          matched = true;
          matches = Array.from(m);
        }
      } else if (line.toLowerCase().includes(trg.pattern.toLowerCase())) {
        matched = true;
        matches = [line];
      }
      if (!matched) continue;

      lastTriggerFireAt.set(trg.id, now);
      executeTriggerAction(trg, line, matches);
      break;
    }
  }
}

function executeTriggerAction(trg, line, matches) {
  if (trg.mode === 'script') {
    try {
      const mud = buildMudApi(trg.name);
      const fn = new Function('mud', 'line', 'matches', '$1', '$2', '$3', '$4', 'send', 'echo', trg.action);
      fn(
        mud,
        line,
        matches,
        matches[1] ?? '',
        matches[2] ?? '',
        matches[3] ?? '',
        matches[4] ?? '',
        (cmd) => mud.send(cmd),
        (msg, color) => mud.echo(msg, color),
      );
      saveTriggerVars();
    } catch (err) {
      if (appendLocalFn) appendLocalFn(`\x1b[1;31m[Trigger Error: ${trg.name}] ${err.message}\x1b[0m\r\n`);
    }
    return;
  }

  const expanded = trg.action
    .replace(/\$1/g, matches[1] ?? '')
    .replace(/\$2/g, matches[2] ?? '')
    .replace(/\$3/g, matches[3] ?? '')
    .replace(/\$4/g, matches[4] ?? '');

  for (const cmdLine of expanded.split(/\r?\n/)) {
    const cleanCmd = cmdLine.trim();
    if (cleanCmd) sendCmdFn(cleanCmd);
  }
}

export function initTriggersModal(sendCommandCallback, appendOutputCallback) {
  sendCmdFn = sendCommandCallback;
  appendLocalFn = appendOutputCallback;

  let modal = document.getElementById('triggers-modal');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'triggers-modal';
    modal.className = 'modal-backdrop';
    modal.style.cssText =
      'display:none; position:fixed; inset:0; background:rgba(2,6,23,0.84); backdrop-filter:blur(3px); z-index:9999; align-items:center; justify-content:center; padding:16px;';
    modal.innerHTML = `
      <div class="modal-card" style="background:#111827; color:#e2e8f0; border:1px solid #334155; border-radius:10px; padding:18px; box-shadow:0 20px 50px rgba(0,0,0,0.75); max-width:720px; width:92%; max-height:85vh; overflow-y:auto;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
          <h3 style="margin:0; color:#facc15;">Client Triggers &amp; Scripting</h3>
          <button id="close-triggers-btn" class="hud-btn">Close</button>
        </div>
        <div style="background:#0f172a; border:1px solid #1e293b; border-radius:6px; padding:8px 10px; font-size:0.8rem; color:#94a3b8; margin-bottom:10px;">
          <strong style="color:#38bdf8;">Exposed JS API:</strong>
          <code>mud.hp</code>, <code>mud.hpPct</code>, <code>mud.manaPct</code>, <code>mud.class</code>, <code>mud.target</code>, <code>mud.mercenary</code>, <code>mud.roomTitle</code>, <code>mud.vars</code> (persistent),
          <code>mud.send(cmd)</code>, <code>mud.echo(msg, color)</code>, <code>mud.delay(ms, cmd)</code>, <code>mud.beep()</code>, <code>$1..$4</code>, <code>line</code>
        </div>
        <div id="trigger-list" style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;"></div>
        <div style="border-top:1px solid #334155; padding-top:10px;">
          <h4 style="margin:0 0 8px 0; color:#38bdf8;">Add / Update Trigger</h4>
          <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; margin-bottom:8px;">
            <input id="trg-name" placeholder="Trigger Name (e.g. Loot Corpse)" class="hud-input" />
            <input id="trg-pattern" placeholder="Match Pattern (e.g. is DEAD!!)" class="hud-input" />
          </div>
          <div style="display:flex; gap:12px; align-items:center; margin-bottom:8px; font-size:0.85rem;">
            <label><input type="checkbox" id="trg-regex" /> Regex Pattern</label>
            <label>Mode:
              <select id="trg-mode" class="hud-input" style="padding:2px 6px;">
                <option value="command">MUD Commands (; and $1..$4)</option>
                <option value="script">JavaScript (send, echo, $1..$4, line)</option>
              </select>
            </label>
          </div>
          <textarea id="trg-action" rows="3" placeholder="get all corpse; sac corpse" style="width:100%; background:#0f172a; color:#e2e8f0; border:1px solid #334155; border-radius:4px; padding:6px; font-family:monospace;"></textarea>
          <div style="display:flex; gap:8px; margin-top:8px;">
            <button id="save-trigger-btn" class="hud-btn">Save Trigger</button>
            <button id="reset-triggers-btn" class="hud-btn" style="opacity:0.8;">Restore Defaults</button>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);
  }
  let editingId = null;

  renderListFn = () => {
    const listEl = document.getElementById('trigger-list');
    if (!listEl) return;
    listEl.replaceChildren();
    if (triggers.length === 0) {
      listEl.innerHTML = '<div style="color:#64748b; font-size:0.85rem;">No triggers configured yet.</div>';
      return;
    }
    for (const trg of triggers) {
      const row = document.createElement('div');
      row.style.cssText =
        'background:#0f172a; border:1px solid #334155; border-radius:6px; padding:8px; display:flex; justify-content:space-between; align-items:center; gap:8px;';
      row.innerHTML = `
        <div style="min-width:0; flex:1;">
          <div style="font-weight:600; color:${trg.enabled ? '#4ade80' : '#94a3b8'};">
            ${trg.name} <span style="font-size:0.75rem; color:#38bdf8;">[${trg.mode.toUpperCase()}${trg.isRegex ? ' / REGEX' : ''}]</span>
          </div>
          <div style="font-size:0.8rem; color:#cbd5e1; font-family:monospace;">Pattern: ${trg.pattern}</div>
          <div style="font-size:0.8rem; color:#94a3b8; font-family:monospace;">Action: ${trg.action.replace(/\n/g, ' ↵ ')}</div>
        </div>
        <div style="display:flex; gap:6px;">
          <button data-trg-toggle="${trg.id}" class="hud-btn">${trg.enabled ? 'Disable' : 'Enable'}</button>
          <button data-trg-edit="${trg.id}" class="hud-btn">Edit</button>
          <button data-trg-del="${trg.id}" class="hud-btn" style="color:#f87171;">Del</button>
        </div>
      `;
      listEl.appendChild(row);
    }
  };

  modal.addEventListener('click', (e) => {
    const toggleId = e.target.getAttribute('data-trg-toggle');
    if (toggleId) {
      const t = triggers.find((x) => x.id === toggleId);
      if (t) {
        t.enabled = !t.enabled;
        saveTriggers();
        renderListFn();
      }
      return;
    }
    const editId = e.target.getAttribute('data-trg-edit');
    if (editId) {
      const t = triggers.find((x) => x.id === editId);
      if (t) {
        editingId = t.id;
        document.getElementById('trg-name').value = t.name;
        document.getElementById('trg-pattern').value = t.pattern;
        document.getElementById('trg-regex').checked = Boolean(t.isRegex);
        document.getElementById('trg-mode').value = t.mode;
        document.getElementById('trg-action').value = t.action;
      }
      return;
    }
    const delId = e.target.getAttribute('data-trg-del');
    if (delId) {
      triggers = triggers.filter((x) => x.id !== delId);
      saveTriggers();
      renderListFn();
    }
  });

  document.getElementById('save-trigger-btn')?.addEventListener('click', () => {
    const name = document.getElementById('trg-name').value.trim() || 'Unnamed Trigger';
    const pattern = document.getElementById('trg-pattern').value.trim();
    const isRegex = document.getElementById('trg-regex').checked;
    const mode = document.getElementById('trg-mode').value;
    const action = document.getElementById('trg-action').value.trim();
    if (!pattern || !action) return;

    if (editingId) {
      const existing = triggers.find((x) => x.id === editingId);
      if (existing) Object.assign(existing, { name, pattern, isRegex, mode, action });
      editingId = null;
    } else {
      triggers.push({ id: `trg_${Date.now()}`, name, pattern, isRegex, enabled: true, mode, action });
    }
    document.getElementById('trg-name').value = '';
    document.getElementById('trg-pattern').value = '';
    document.getElementById('trg-action').value = '';
    saveTriggers();
    renderListFn();
  });

  document.getElementById('reset-triggers-btn')?.addEventListener('click', () => {
    triggers = structuredClone(SHOWCASE_TRIGGERS);
    saveTriggers();
    renderListFn();
  });

  document.getElementById('close-triggers-btn')?.addEventListener('click', () => {
    modal.style.display = 'none';
  });

  document.getElementById('open-triggers-btn')?.addEventListener('click', openTriggersModal);
}

export function openTriggersModal() {
  const modal = document.getElementById('triggers-modal');
  if (modal) {
    if (renderListFn) renderListFn();
    modal.style.display = 'flex';
  }
}
