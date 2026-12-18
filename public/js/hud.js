import { escapeHtml } from './ansi.js';
import { playAlertSound } from './chat.js';
import { updateClanData } from './clanModal.js';
import { updateAbilityData } from './modals.js';

let latestVitals = null;

export function renderMinimap(info) {
  if (!Array.isArray(info.minimap)) return;
  const svg = document.getElementById('minimap-svg');
  const nodes = info.minimap;
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const step = 48;
  let markup = '';

  for (const n of nodes) {
    const x1 = n.x * step;
    const y1 = n.y * step;
    for (const ex of Object.values(n.exits || {})) {
      const target = byId.get(ex.targetId);
      if (!target) continue;
      const stroke = ex.closed ? '#f85149' : '#388bfd';
      markup += `<line x1="${x1}" y1="${y1}" x2="${target.x * step}" y2="${target.y * step}" stroke="${stroke}" stroke-width="2" />`;
    }
  }

  for (const n of nodes) {
    const cx = n.x * step;
    const cy = n.y * step;
    const isHere = n.id === info.id;
    let fill = '#1f2633';
    let stroke = '#484f58';

    if (isHere) {
      fill = '#d29922';
      stroke = '#f0f6fc';
    } else if (n.flags.includes('SAFE')) {
      fill = '#163322';
      stroke = '#3fb950';
    } else if (n.flags.includes('INN') || n.flags.includes('BANK')) {
      fill = '#132f4c';
      stroke = '#58a6ff';
    } else if (n.flags.includes('FORGE') || n.flags.includes('ALCHEMY')) {
      fill = '#3b1d1d';
      stroke = '#ff7b72';
    }

    markup += `<rect x="${cx - 12}" y="${cy - 10}" width="24" height="20" rx="4" fill="${fill}" stroke="${stroke}" stroke-width="${isHere ? 2.5 : 1.5}" />`;
    if (isHere) {
      markup += `<circle cx="${cx}" cy="${cy}" r="3.5" fill="#ffffff" />`;
    }
  }

  svg.innerHTML = markup;
}

export function renderConstellation() {
  const svg = document.getElementById('constellation-svg');
  if (!latestVitals?.talents) return;

  document.getElementById('modal-tp-text').textContent = `Unspent Points: ${latestVitals.talentPoints ?? 0}`;
  const nodes = latestVitals.talents;
  const byKey = new Map(nodes.map((n) => [n.key, n]));
  const colX = { 1: 115, 2: 320, 3: 525 };
  const rowY = { 1: 65, 2: 140, 3: 215, 4: 295 };

  let html = `
    <text x="115" y="26" fill="#58a6ff" font-size="12" font-weight="700" text-anchor="middle">TITAN'S BULWARK</text>
    <text x="320" y="26" fill="#ff7b72" font-size="12" font-weight="700" text-anchor="middle">APEX EXECUTIONER</text>
    <text x="525" y="26" fill="#d2a8ff" font-size="12" font-weight="700" text-anchor="middle">ASTRAL SOVEREIGN</text>
  `;

  for (const n of nodes) {
    if (!n.requires) continue;
    const parent = byKey.get(n.requires);
    if (!parent) continue;
    const active = parent.rank > 0;
    html += `<line x1="${colX[parent.x]}" y1="${rowY[parent.y]}" x2="${colX[n.x]}" y2="${rowY[n.y]}" stroke="${active ? '#56d364' : '#30363d'}" stroke-width="2.5" />`;
  }

  for (const n of nodes) {
    const cx = colX[n.x];
    const cy = rowY[n.y];
    const reqMet = !n.requires || (byKey.get(n.requires)?.rank ?? 0) > 0;
    const fill = n.rank >= n.maxRank ? '#d29922' : n.rank > 0 ? '#238636' : reqMet ? '#1f2633' : '#0d1117';
    const stroke = n.rank >= n.maxRank ? '#f0f6fc' : n.rank > 0 ? '#56d364' : reqMet ? '#58a6ff' : '#30363d';
    const r = n.tier === 4 ? 20 : 15;
    const desc = escapeHtml(`${n.name} (${n.rank}/${n.maxRank}): ${n.description}`);

    html += `
      <g style="cursor:pointer" data-cmd="invest ${escapeHtml(n.key)}" data-desc="${desc}">
        <circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="2" />
        <text x="${cx}" y="${cy + 4}" fill="#ffffff" font-size="11" font-weight="700" text-anchor="middle">${n.rank}/${n.maxRank}</text>
        <text x="${cx}" y="${cy + r + 13}" fill="#c9d1d9" font-size="10" text-anchor="middle">${escapeHtml(n.name.replace('Keystone: ', ''))}</text>
      </g>
    `;
  }

  svg.innerHTML = html;
}
export function makeBtn(label, cmd, extraClass = '') {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = extraClass ? `mini-btn ${extraClass}` : 'mini-btn';
  btn.dataset.cmd = cmd;
  btn.textContent = label;
  return btn;
}

export function makeRow(nameText, nameTitle, buttons, nameColor = '') {
  const row = document.createElement('div');
  row.className = 'entity-row';

  const label = document.createElement('span');
  label.className = 'entity-name';
  label.title = nameTitle;
  if (nameColor) label.style.color = nameColor;
  label.textContent = nameText;

  const actions = document.createElement('span');
  actions.className = 'entity-actions';
  for (const b of buttons) actions.appendChild(b);

  row.appendChild(label);
  row.appendChild(actions);
  return row;
}

export function handleGmcpPacket(pkg, data) {
  if (pkg === 'Char.Vitals' && data) {
    latestVitals = data;
    if (data.target && data.hp > 0 && data.hp / Math.max(1, data.maxHp) < 0.25) {
      playAlertSound('lowhp');
    }

    document.getElementById('hp-text').textContent = `${data.hp}/${data.maxHp}`;
    document.getElementById('mana-text').textContent = `${data.mana}/${data.maxMana}`;
    document.getElementById('mv-text').textContent = `${data.moves}/${data.maxMoves}`;
    document.getElementById('hp-fill').style.width =
      `${Math.min(100, (data.hp / Math.max(1, data.maxHp)) * 100)}%`;
    document.getElementById('mana-fill').style.width =
      `${Math.min(100, (data.mana / Math.max(1, data.maxMana)) * 100)}%`;
    document.getElementById('mv-fill').style.width =
      `${Math.min(100, (data.moves / Math.max(1, data.maxMoves)) * 100)}%`;

    if (data.name) {
      document.getElementById('char-banner').textContent =
        `${data.name} • Lvl ${data.level} ${data.characterClass} • ${data.gold}g`;
    }

    const tpBadge = document.getElementById('tp-badge');
    tpBadge.textContent = data.talentPoints > 0 ? `(${data.talentPoints})` : '';
    if (document.getElementById('talent-modal').style.display === 'flex') {
      renderConstellation();
    }

    const nlEl = document.getElementById('stat-nl-label');
    if (nlEl && typeof data.nl === 'number') {
      nlEl.textContent = `NL: ${data.nl.toLocaleString()} XP`;
    }

    const tCard = document.getElementById('target-card');
    if (data.target) {
      const pct = Math.max(
        0,
        Math.min(100, Math.round((data.target.hp / Math.max(1, data.target.maxHp)) * 100)),
      );
      tCard.style.display = 'block';
      document.getElementById('target-name').textContent = data.target.name;
      document.getElementById('target-lvl').textContent = `Lvl ${data.target.level} (${pct}%)`;
      document.getElementById('target-hp-text').textContent =
        `${Math.max(0, data.target.hp)}/${data.target.maxHp}`;
      document.getElementById('target-fill').style.width = `${pct}%`;
    } else {
      tCard.style.display = 'none';
    }

    const mCard = document.getElementById('merc-card');
    if (mCard) {
      if (data.mercenary) {
        const m = data.mercenary;
        mCard.style.display = 'block';
        document.getElementById('merc-name-label').textContent = m.name;
        document.getElementById('merc-role-lvl').textContent = `L${m.level} ${m.role}`;
        document.getElementById('merc-hp-text').textContent = `${Math.max(0, m.hp)}/${m.maxHp}`;
        document.getElementById('merc-mana-text').textContent = `${Math.max(0, m.mana)}/${m.maxMana}`;
        document.getElementById('merc-hp-fill').style.width =
          `${Math.max(0, Math.min(100, (m.hp / Math.max(1, m.maxHp)) * 100))}%`;
        document.getElementById('merc-mana-fill').style.width =
          `${Math.max(0, Math.min(100, (m.mana / Math.max(1, m.maxMana)) * 100))}%`;
      } else {
        mCard.style.display = 'none';
      }
    }
  }

  if (pkg === 'Char.Status' && data) {
    const setStat = (id, val) => {
      const el = document.getElementById(id);
      if (el && val !== undefined) el.textContent = String(val);
    };
    setStat('st-str', data.str);
    setStat('st-dex', data.dex);
    setStat('st-con', data.con);
    setStat('st-int', data.int);
    setStat('st-wis', data.wis);
    setStat('st-ac', data.ac);
    setStat('st-hit', data.hitroll >= 0 ? `+${data.hitroll}` : data.hitroll);
    setStat('st-dam', data.damroll >= 0 ? `+${data.damroll}` : data.damroll);
    if (typeof data.nl === 'number') {
      setStat('stat-nl-label', `NL: ${data.nl.toLocaleString()} XP`);
    }
  }

  if (pkg === 'Room.Info' && data) {
    document.getElementById('zone-label').textContent = data.zoneName || 'Zone Map';
    document.getElementById('room-id-label').textContent = `#${data.id}`;
    document.getElementById('room-name-label').textContent = data.title;
    renderMinimap(data);

    const mobs = data.mobs || [];
    document.getElementById('mob-count').textContent = String(mobs.length);
    const mobBox = document.getElementById('room-mobs');
    const mobSig = JSON.stringify(mobs);
    if (mobBox && mobBox.dataset.sig !== mobSig) {
      const savedScroll = mobBox.scrollTop;
      mobBox.dataset.sig = mobSig;
      mobBox.replaceChildren();

      if (mobs.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'empty-hint';
        empty.textContent = 'None';
        mobBox.appendChild(empty);
      } else {
        for (const m of mobs) {
          const btns = [];
          if (m.isShop) btns.push(makeBtn('Shop', 'list'));
          btns.push(makeBtn('Talk', `talk ${m.keyword}`));
          btns.push(makeBtn('Kill', `kill ${m.keyword}`, 'atk'));
          mobBox.appendChild(makeRow(`${m.name} (L${m.level})`, m.name, btns));
        }
      }
      mobBox.scrollTop = savedScroll;
    }

    const items = data.items || [];
    const players = data.players || [];
    document.getElementById('item-count').textContent = String(items.length + players.length);
    const itemBox = document.getElementById('room-items');
    const itemSig = JSON.stringify({ items, players });

    if (itemBox && itemBox.dataset.sig !== itemSig) {
      const savedItemScroll = itemBox.scrollTop;
      itemBox.dataset.sig = itemSig;
      itemBox.replaceChildren();

      if (items.length === 0 && players.length === 0) {
        const empty = document.createElement('span');
        empty.className = 'empty-hint';
        empty.textContent = 'None';
        itemBox.appendChild(empty);
      } else {
        for (const i of items) {
          const btns = [
            i.isCorpse ? makeBtn('Loot', 'loot') : makeBtn('Get', `get ${i.keyword}`),
            makeBtn('Exam', `examine ${i.keyword}`),
          ];
          itemBox.appendChild(makeRow(i.name, i.name, btns));
        }
        for (const p of players) {
          itemBox.appendChild(
            makeRow(`${p.name} (L${p.level})`, p.name, [makeBtn('Look', `look ${p.name}`)], '#79c0ff'),
          );
        }
      }
      itemBox.scrollTop = savedItemScroll;
    }
  }
  if (pkg === 'Char.Abilities' && data) {
    updateAbilityData(data);
  }
  if (pkg === 'Char.Clan' && data) {
    updateClanData(data);
  }
}
