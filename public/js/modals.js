let latestAbilityData = { practices: 0, abilities: [], aliases: [] };
let activeTab = 'abilities';
let sendCmdFn = () => {};

export function initSpellbookModal(sendCommand) {
  sendCmdFn = sendCommand;

  document.getElementById('open-spellbook-btn').addEventListener('click', () => {
    document.getElementById('spellbook-modal').style.display = 'flex';
    renderSpellbookModal();
  });

  document.getElementById('close-spellbook-btn').addEventListener('click', () => {
    document.getElementById('spellbook-modal').style.display = 'none';
  });

  document.getElementById('tab-abilities-btn').addEventListener('click', () => {
    activeTab = 'abilities';
    renderSpellbookModal();
  });

  document.getElementById('tab-aliases-btn').addEventListener('click', () => {
    activeTab = 'aliases';
    renderSpellbookModal();
  });
}

export function updateAbilityData(data) {
  latestAbilityData = data;
  if (document.getElementById('spellbook-modal').style.display === 'flex') {
    renderSpellbookModal();
  }
}

function pinToHotbar(label, cmd) {
  const hotbar = document.getElementById('hotbar');
  const existing = Array.from(hotbar.querySelectorAll('button')).find(
    (b) => b.dataset.cmd === cmd
  );
  if (existing) return;

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.dataset.cmd = cmd;
  btn.style.borderColor = '#56d364';
  btn.textContent = label;
  hotbar.appendChild(btn);
}

export function renderSpellbookModal() {
  const body = document.getElementById('spellbook-body');
  const pracText = document.getElementById('spellbook-prac-text');
  pracText.textContent = `Practice Sessions: ${latestAbilityData.practices ?? 0}`;

  document.getElementById('tab-abilities-btn').className = activeTab === 'abilities' ? 'active-tab' : '';
  document.getElementById('tab-aliases-btn').className = activeTab === 'aliases' ? 'active-tab' : '';

  body.replaceChildren();

  if (activeTab === 'abilities') {
    const grid = document.createElement('div');
    grid.className = 'sb-grid';

    const list = latestAbilityData.abilities || [];
    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-hint';
      empty.textContent = 'No abilities unlocked yet.';
      body.appendChild(empty);
      return;
    }

    for (const ab of list) {
      const card = document.createElement('div');
      card.className = 'sb-card';

      const top = document.createElement('div');
      top.className = 'sb-card-top';

      const title = document.createElement('span');
      title.textContent = ab.name.toUpperCase();

      const meta = document.createElement('span');
      meta.style.color = ab.passive ? '#8b949e' : '#79c0ff';
      meta.style.fontSize = '11px';
      meta.textContent = ab.passive
        ? `Passive • ${ab.proficiency}%`
        : `${ab.manaCost > 0 ? `${ab.manaCost} Mana • ` : ''}${ab.proficiency}%`;

      top.appendChild(title);
      top.appendChild(meta);

      const desc = document.createElement('div');
      desc.className = 'sb-desc';
      desc.textContent = ab.description;

      const barBg = document.createElement('div');
      barBg.className = 'sb-prof-bar';
      const barFill = document.createElement('div');
      barFill.className = 'sb-prof-fill';
      barFill.style.width = `${Math.min(100, ab.proficiency)}%`;
      barBg.appendChild(barFill);

      const actions = document.createElement('div');
      actions.className = 'sb-actions';

      if (!ab.passive) {
        const invokeCmd = ab.manaCost > 0 ? `cast '${ab.name}'` : ab.name;
        const castBtn = document.createElement('button');
        castBtn.type = 'button';
        castBtn.className = 'mini-btn';
        castBtn.textContent = ab.manaCost > 0 ? 'Cast' : 'Use';
        castBtn.addEventListener('click', () => {
          sendCmdFn(invokeCmd);
          document.getElementById('spellbook-modal').style.display = 'none';
        });
        actions.appendChild(castBtn);

        const pinBtn = document.createElement('button');
        pinBtn.type = 'button';
        pinBtn.className = 'mini-btn';
        pinBtn.textContent = '+ Pin Hotbar';
        pinBtn.addEventListener('click', () => {
          pinToHotbar(ab.name, invokeCmd);
          pinBtn.textContent = 'Pinned!';
        });
        actions.appendChild(pinBtn);
      }

      if (ab.proficiency < 100 && (latestAbilityData.practices ?? 0) > 0) {
        const pracBtn = document.createElement('button');
        pracBtn.type = 'button';
        pracBtn.className = 'mini-btn';
        pracBtn.style.borderColor = '#56d364';
        pracBtn.textContent = 'Practice (+1)';
        pracBtn.addEventListener('click', () => sendCmdFn(`practice ${ab.name}`));
        actions.appendChild(pracBtn);
      }

      card.appendChild(top);
      card.appendChild(desc);
      card.appendChild(barBg);
      card.appendChild(actions);
      grid.appendChild(card);
    }

    body.appendChild(grid);
    return;
  }

  // Tab 2: Server-Side Command Macros (Aliases)
  const form = document.createElement('form');
  form.className = 'alias-form';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'Shortcut (e.g. buff)';
  nameInput.required = true;

  const cmdInput = document.createElement('input');
  cmdInput.type = 'text';
  cmdInput.placeholder = 'Commands (e.g. cast bless; cast armor; cast haste)';
  cmdInput.required = true;

  const saveBtn = document.createElement('button');
  saveBtn.type = 'submit';
  saveBtn.textContent = 'Save Macro';

  form.appendChild(nameInput);
  form.appendChild(cmdInput);
  form.appendChild(saveBtn);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const shortcut = nameInput.value.trim();
    const expansion = cmdInput.value.trim();
    if (!shortcut || !expansion) return;
    sendCmdFn(`alias ${shortcut} ${expansion}`);
    nameInput.value = '';
    cmdInput.value = '';
  });

  body.appendChild(form);

  const aliases = latestAbilityData.aliases || [];
  if (aliases.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-hint';
    empty.textContent = 'No macros saved yet. Add a shortcut above!';
    body.appendChild(empty);
    return;
  }

  for (const al of aliases) {
    const row = document.createElement('div');
    row.className = 'alias-row';

    const left = document.createElement('span');
    const keyStrong = document.createElement('strong');
    keyStrong.style.color = '#56d364';
    keyStrong.textContent = al.name;
    const arrow = document.createTextNode(`  →  ${al.expansion}`);
    left.appendChild(keyStrong);
    left.appendChild(arrow);

    const right = document.createElement('span');
    right.className = 'entity-actions';

    const runBtn = document.createElement('button');
    runBtn.type = 'button';
    runBtn.className = 'mini-btn';
    runBtn.textContent = 'Run';
    runBtn.addEventListener('click', () => {
      sendCmdFn(al.name);
      document.getElementById('spellbook-modal').style.display = 'none';
    });

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'mini-btn atk';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => sendCmdFn(`unalias ${al.name}`));

    right.appendChild(runBtn);
    right.appendChild(delBtn);

    row.appendChild(left);
    row.appendChild(right);
    body.appendChild(row);
  }
}
