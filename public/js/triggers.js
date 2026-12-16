const STORAGE_KEY = 'mud_client_triggers_v1';

const DEFAULT_TRIGGERS = [
  {
    id: 'trg_auto_heal',
    name: 'Low HP Emergency Heal',
    pattern: '^<(\\d+)/(\\d+)hp',
    isRegex: true,
    enabled: false,
    mode: 'script',
    action:
      'const hp = Number($1), maxHp = Number($2);\nif (maxHp > 0 && hp / maxHp < 0.35) {\n  send("cast \'heal\'");\n}',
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
let sendCmdFn = null;
let appendLocalFn = null;
let renderListFn = null;
const lastTriggerFireAt = new Map();

function loadTriggers() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_TRIGGERS);
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : structuredClone(DEFAULT_TRIGGERS);
  } catch {
    return structuredClone(DEFAULT_TRIGGERS);
  }
}

function saveTriggers() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(triggers));
  } catch {
    // Ignore storage quota errors
  }
}

function stripAnsi(raw) {
  return raw.replace(/\x1b\[[0-9;]*m/g, '');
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
      const fn = new Function('line', 'matches', '$1', '$2', '$3', '$4', 'send', 'echo', trg.action);
      fn(
        line,
        matches,
        matches[1] ?? '',
        matches[2] ?? '',
        matches[3] ?? '',
        matches[4] ?? '',
        (cmd) => {
          if (typeof cmd === 'string' && cmd.trim()) sendCmdFn(cmd.trim());
        },
        (msg) => {
          if (appendLocalFn && typeof msg === 'string')
            appendLocalFn(`\x1b[1;35m[Trigger:${trg.name}] ${msg}\x1b[0m\r\n`);
        },
      );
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
        <p style="font-size:0.85rem; color:#94a3b8; margin-top:0;">
          Match incoming lines (plain text or Regex) to send MUD commands or run JS scripts (<code>send(cmd)</code>, <code>echo(msg)</code>, <code>$1..$4</code>, <code>line</code>).
        </p>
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
    triggers = structuredClone(DEFAULT_TRIGGERS);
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
