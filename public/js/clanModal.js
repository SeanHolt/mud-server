let latestClanData = { inClan: false };
let clanTab = 'shop';
let sendCmdFn = () => {};

const WEAR_SLOTS = [
  'WIELD',
  'SHIELD',
  'HEAD',
  'NECK',
  'BODY',
  'BACK',
  'WAIST',
  'ARMS',
  'HANDS',
  'WRIST_L',
  'WRIST_R',
  'FINGER_L',
  'FINGER_R',
  'LEGS',
  'FEET',
];

export function initClanModal(sendCommand) {
  sendCmdFn = sendCommand;

  document.getElementById('open-clan-btn').addEventListener('click', () => {
    document.getElementById('clan-modal').style.display = 'flex';
    renderClanModal();
  });

  document.getElementById('close-clan-btn').addEventListener('click', () => {
    document.getElementById('clan-modal').style.display = 'none';
  });

  document.getElementById('tab-clan-shop-btn').addEventListener('click', () => {
    clanTab = 'shop';
    renderClanModal();
  });

  document.getElementById('tab-clan-forge-btn').addEventListener('click', () => {
    clanTab = 'forge';
    renderClanModal();
  });
}

export function updateClanData(data) {
  latestClanData = data;
  if (document.getElementById('clan-modal').style.display === 'flex') {
    renderClanModal();
  }
}

function getBudgetForLevel(lvl) {
  const clamped = Math.max(1, Math.min(50, lvl || 1));
  return {
    maxStatPoints: 2 + Math.floor(clamped * 0.45),
    maxAc: 2 + Math.floor(clamped * 0.4),
    maxDiceCount: 1 + Math.floor(clamped / 12),
    maxDiceSides: Math.min(12, 6 + Math.floor(clamped / 8)),
    maxDiceBonus: Math.floor(clamped * 0.35),
  };
}

export function renderClanModal() {
  const body = document.getElementById('clan-body');
  const titleEl = document.getElementById('clan-modal-title');
  const rankEl = document.getElementById('clan-rank-badge');

  document.getElementById('tab-clan-shop-btn').className = clanTab === 'shop' ? 'active-tab' : '';
  document.getElementById('tab-clan-forge-btn').className = clanTab === 'forge' ? 'active-tab' : '';
  body.replaceChildren();

  if (!latestClanData.inClan) {
    titleEl.textContent = 'Clan Armory & Quartermaster';
    rankEl.textContent = 'Not in a Clan';
    const msg = document.createElement('p');
    msg.className = 'empty-hint';
    msg.textContent =
      'You are not in a Clan yet. Use "clan list" or "clan create <TAG> <Name>" at Town Square (#1).';
    body.appendChild(msg);
    return;
  }

  titleEl.textContent = `[${latestClanData.clanTag}] ${latestClanData.clanName} — Armory`;
  rankEl.textContent = `Rank: ${latestClanData.rank}${latestClanData.inClanHall ? ' • Inside Hall' : ' • Outside Hall'}`;

  if (!latestClanData.inClanHall) {
    const hallBanner = document.createElement('div');
    hallBanner.className = 'forge-budget-bar';
    hallBanner.style.marginBottom = '10px';
    hallBanner.style.display = 'flex';
    hallBanner.style.justifyContent = 'space-between';
    hallBanner.style.alignItems = 'center';

    const txt = document.createElement('span');
    txt.style.color = '#d29922';
    txt.textContent = 'Enter your Grand Clan Hall to purchase or forge custom Clan gear.';

    const enterBtn = document.createElement('button');
    enterBtn.type = 'button';
    enterBtn.textContent = 'Enter Clan Hall';
    enterBtn.addEventListener('click', () => sendCmdFn('clan hall'));

    hallBanner.appendChild(txt);
    hallBanner.appendChild(enterBtn);
    body.appendChild(hallBanner);
  }

  if (clanTab === 'shop') {
    const designs = latestClanData.designs || [];
    if (designs.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'empty-hint';
      empty.textContent =
        'No custom Clan equipment designed yet. Officers can create gear in the Custom Gear Forge tab!';
      body.appendChild(empty);
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'sb-grid';

    for (const d of designs) {
      const card = document.createElement('div');
      card.className = 'sb-card';

      const top = document.createElement('div');
      top.className = 'sb-card-top';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = d.shortDesc.replace(/\{[A-Za-z]/g, '');

      const priceSpan = document.createElement('span');
      priceSpan.style.color = '#d29922';
      priceSpan.textContent = `${d.goldCost}g`;

      top.appendChild(nameSpan);
      top.appendChild(priceSpan);

      const p = d.properties || {};
      const statsText = [
        `Lvl ${d.minLevel} ${d.wearSlot}`,
        p.damageDice ? `Dice ${p.damageDice}` : '',
        p.ac ? `AC +${p.ac}` : '',
        p.hitroll ? `Hit +${p.hitroll}` : '',
        p.damroll ? `Dam +${p.damroll}` : '',
        p.str ? `STR +${p.str}` : '',
        p.dex ? `DEX +${p.dex}` : '',
        p.con ? `CON +${p.con}` : '',
        p.int ? `INT +${p.int}` : '',
        p.wis ? `WIS +${p.wis}` : '',
        p.maxHp ? `HP +${p.maxHp}` : '',
        p.maxMana ? `Mana +${p.maxMana}` : '',
      ]
        .filter(Boolean)
        .join(' • ');

      const desc = document.createElement('div');
      desc.className = 'sb-desc';
      desc.textContent = statsText;

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'mini-btn';
      buyBtn.textContent = `Buy (#${d.id})`;
      buyBtn.addEventListener('click', () => {
        if (!latestClanData.inClanHall) sendCmdFn('clan hall');
        sendCmdFn(`clan buy ${d.id}`);
      });

      card.appendChild(top);
      card.appendChild(desc);
      card.appendChild(buyBtn);
      grid.appendChild(card);
    }

    body.appendChild(grid);
    return;
  }
  // Tab 2: Custom Gear Forge Designer (Officers & Leaders)
  if (latestClanData.rank === 'MEMBER') {
    const denied = document.createElement('p');
    denied.className = 'empty-hint';
    denied.textContent = 'Only Clan Leaders and Officers can forge new Clan Equipment blueprints.';
    body.appendChild(denied);
    return;
  }

  const form = document.createElement('form');
  form.className = 'forge-form';

  const budgetBanner = document.createElement('div');
  budgetBanner.className = 'forge-budget-bar';

  const makeField = (labelText, inputEl) => {
    const lbl = document.createElement('label');
    lbl.textContent = labelText;
    lbl.appendChild(inputEl);
    return lbl;
  };

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.placeholder = 'e.g. Vanguard Greatsword';
  nameInput.style.width = '220px';
  nameInput.required = true;

  const typeSelect = document.createElement('select');
  for (const t of ['WEAPON', 'ARMOR']) {
    const opt = document.createElement('option');
    opt.value = t;
    opt.textContent = t;
    typeSelect.appendChild(opt);
  }

  const slotSelect = document.createElement('select');
  for (const s of WEAR_SLOTS) {
    const opt = document.createElement('option');
    opt.value = s;
    opt.textContent = s;
    slotSelect.appendChild(opt);
  }

  const lvlInput = document.createElement('input');
  lvlInput.type = 'number';
  lvlInput.min = '1';
  lvlInput.max = '50';
  lvlInput.value = '20';
  lvlInput.style.width = '65px';

  const row1 = document.createElement('div');
  row1.className = 'forge-row';
  row1.appendChild(makeField('Item Name', nameInput));
  row1.appendChild(makeField('Type', typeSelect));
  row1.appendChild(makeField('Wear Slot', slotSelect));
  row1.appendChild(makeField('Min Level (1-50)', lvlInput));

  const makeNumInput = (maxVal = 25, width = '58px') => {
    const inp = document.createElement('input');
    inp.type = 'number';
    inp.min = '0';
    inp.max = String(maxVal);
    inp.value = '0';
    inp.style.width = width;
    return inp;
  };

  const diceInput = document.createElement('input');
  diceInput.type = 'text';
  diceInput.value = '2d8+5';
  diceInput.style.width = '80px';

  const acInput = makeNumInput(25);
  const hitInput = makeNumInput(25);
  const damInput = makeNumInput(25);
  const strInput = makeNumInput(15);
  const dexInput = makeNumInput(15);
  const conInput = makeNumInput(15);
  const intInput = makeNumInput(15);
  const wisInput = makeNumInput(15);
  const hpInput = makeNumInput(400, '68px');
  const manaInput = makeNumInput(400, '68px');

  const row2 = document.createElement('div');
  row2.className = 'forge-row';
  row2.appendChild(makeField('Weapon Dice', diceInput));
  row2.appendChild(makeField('AC', acInput));
  row2.appendChild(makeField('Hitroll', hitInput));
  row2.appendChild(makeField('Damroll', damInput));
  row2.appendChild(makeField('Max HP', hpInput));
  row2.appendChild(makeField('Max Mana', manaInput));

  const row3 = document.createElement('div');
  row3.className = 'forge-row';
  row3.appendChild(makeField('STR', strInput));
  row3.appendChild(makeField('DEX', dexInput));
  row3.appendChild(makeField('CON', conInput));
  row3.appendChild(makeField('INT', intInput));
  row3.appendChild(makeField('WIS', wisInput));

  const updateBudgetPreview = () => {
    const lvl = Number.parseInt(lvlInput.value, 10) || 1;
    const b = getBudgetForLevel(lvl);
    const usedPts =
      (Number(hitInput.value) || 0) +
      (Number(damInput.value) || 0) +
      (Number(strInput.value) || 0) +
      (Number(dexInput.value) || 0) +
      (Number(conInput.value) || 0) +
      (Number(intInput.value) || 0) +
      (Number(wisInput.value) || 0);

    const overBudget = usedPts > b.maxStatPoints || (Number(acInput.value) || 0) > b.maxAc;
    budgetBanner.style.color = overBudget ? '#f85149' : '#56d364';
    budgetBanner.textContent =
      `Level ${lvl} Budget: ${usedPts}/${b.maxStatPoints} Stat Points Used  |  ` +
      `AC: ${Number(acInput.value) || 0}/${b.maxAc}  |  ` +
      `Max Dice: ${b.maxDiceCount}d${b.maxDiceSides}+${b.maxDiceBonus}  |  Forge Fee: 1,500g`;
  };

  [lvlInput, acInput, hitInput, damInput, strInput, dexInput, conInput, intInput, wisInput].forEach((el) =>
    el.addEventListener('input', updateBudgetPreview),
  );
  updateBudgetPreview();

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.textContent = 'Forge Clan Blueprint (1,500g)';

  form.appendChild(budgetBanner);
  form.appendChild(row1);
  form.appendChild(row2);
  form.appendChild(row3);
  form.appendChild(submitBtn);

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const itemName = nameInput.value.trim();
    if (!itemName) return;

    const specs = [];
    if (typeSelect.value === 'WEAPON' && diceInput.value.trim()) specs.push(`dice=${diceInput.value.trim()}`);
    if (Number(acInput.value) > 0) specs.push(`ac=${Number(acInput.value)}`);
    if (Number(hitInput.value) > 0) specs.push(`hit=${Number(hitInput.value)}`);
    if (Number(damInput.value) > 0) specs.push(`dam=${Number(damInput.value)}`);
    if (Number(strInput.value) > 0) specs.push(`str=${Number(strInput.value)}`);
    if (Number(dexInput.value) > 0) specs.push(`dex=${Number(dexInput.value)}`);
    if (Number(conInput.value) > 0) specs.push(`con=${Number(conInput.value)}`);
    if (Number(intInput.value) > 0) specs.push(`int=${Number(intInput.value)}`);
    if (Number(wisInput.value) > 0) specs.push(`wis=${Number(wisInput.value)}`);
    if (Number(hpInput.value) > 0) specs.push(`hp=${Number(hpInput.value)}`);
    if (Number(manaInput.value) > 0) specs.push(`mana=${Number(manaInput.value)}`);

    if (!latestClanData.inClanHall) sendCmdFn('clan hall');
    sendCmdFn(
      `clan forge ${typeSelect.value} ${slotSelect.value} ${lvlInput.value} ${specs.join(',') || 'ac=1'} ${itemName}`,
    );
    clanTab = 'shop';
  });

  body.appendChild(form);
}
