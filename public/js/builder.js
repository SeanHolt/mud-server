let authHeader = '';
let worldData = { zones: [], rooms: [], mobs: [], items: [] };
let activeZoneId = 1;
let selectedRoomId = null;
const positions = JSON.parse(localStorage.getItem('mud_builder_pos') || '{}');

function stripColors(str) {
    return String(str ?? '').replace(/\{[a-zA-Z]/g, '');
}

function escapeHtml(str) {
    return String(str ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
}

async function api(path, opts = {}) {
    const res = await fetch(path, {
        ...opts,
        headers: { 'Content-Type': 'application/json', Authorization: authHeader, ...(opts.headers || {}) },
    });
    if (!res.ok) throw new Error((await res.json()).error || res.statusText);
    return res.json();
}

window.builderApi = api;
window.escapeBuilderHtml = escapeHtml;

document.getElementById('auth-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const u = document.getElementById('auth-user').value.trim();
    const p = document.getElementById('auth-pass').value;
    authHeader = 'Basic ' + btoa(`${u}:${p}`);
    try {
        worldData = await api('/api/builder/world');
        document.getElementById('login-modal').style.display = 'none';
        renderZones();
        renderCanvas();
    } catch (err) {
        document.getElementById('auth-err').textContent = err.message;
    }
});

function renderZones() {
    const sel = document.getElementById('zone-select');
    sel.innerHTML = worldData.zones
        .map((z) => `<option value="${z.id}">#${z.id} ${escapeHtml(z.name)}</option>`)
        .join('');
    if (worldData.zones.length && !worldData.zones.some((z) => z.id === activeZoneId)) {
        activeZoneId = worldData.zones[0].id;
    }
    sel.value = activeZoneId;
}

document.getElementById('zone-select').addEventListener('change', (e) => {
    activeZoneId = Number(e.target.value);
    selectedRoomId = null;
    renderCanvas();
});

function autoLayout(zoneRooms) {
    const offsets = {
        north: { dx: 0, dy: -130 },
        south: { dx: 0, dy: 130 },
        east: { dx: 200, dy: 0 },
        west: { dx: -200, dy: 0 },
        up: { dx: 90, dy: -80 },
        down: { dx: -90, dy: 80 },
    };
    const visited = new Set();
    if (!zoneRooms.length) return;
    const queue = [{ room: zoneRooms[0], x: 340, y: 240 }];
    visited.add(zoneRooms[0].id);

    while (queue.length) {
        const { room, x, y } = queue.shift();
        if (!positions[room.id]) positions[room.id] = { x, y };
        for (const [dir, ex] of Object.entries(room.exits || {})) {
            const target = zoneRooms.find((r) => r.id === ex.targetRoomId);
            if (target && !visited.has(target.id)) {
                visited.add(target.id);
                const step = offsets[dir] || { dx: 180, dy: 40 };
                queue.push({ room: target, x: positions[room.id].x + step.dx, y: positions[room.id].y + step.dy });
            }
        }
    }
    zoneRooms.forEach((r, idx) => {
        if (!positions[r.id]) positions[r.id] = { x: 80 + (idx % 4) * 190, y: 80 + Math.floor(idx / 4) * 120 };
    });
}
function renderCanvas() {
    const wrap = document.getElementById('canvas-wrap');
    const svg = document.getElementById('edges');
    wrap.querySelectorAll('.room-node').forEach((n) => n.remove());
    svg.innerHTML = '';

    const zoneRooms = worldData.rooms.filter((r) => r.zoneId === activeZoneId);
    autoLayout(zoneRooms);

    for (const r of zoneRooms) {
        const p1 = positions[r.id];
        for (const [, ex] of Object.entries(r.exits || {})) {
            const p2 = positions[ex.targetRoomId];
            if (!p2) continue;
            const line = document.createElementNS('http://w3.org', 'line');
            line.setAttribute('x1', p1.x + 75);
            line.setAttribute('y1', p1.y + 30);
            line.setAttribute('x2', p2.x + 75);
            line.setAttribute('y2', p2.y + 30);
            line.setAttribute('stroke', ex.doorFlags?.includes('CLOSED') ? '#f85149' : '#58a6ff');
            line.setAttribute('stroke-width', '2');
            svg.appendChild(line);
        }

        const node = document.createElement('div');
        node.className = 'room-node' + (r.id === selectedRoomId ? ' selected' : '');
        node.style.left = p1.x + 'px';
        node.style.top = p1.y + 'px';
        const roomMobs = worldData.mobs.filter((m) => m.spawnRoomId === r.id).length;
        node.innerHTML = `<div class="id-tag">#${r.id} &bull; ${roomMobs} mobs</div>
      <div class="title">${escapeHtml(stripColors(r.title))}</div>
      <div class="badges">${(r.flags || []).join(' ')}</div>`;

        node.addEventListener('mousedown', (ev) => {
            selectedRoomId = r.id;
            renderInspector(r);
            const startX = ev.clientX - p1.x;
            const startY = ev.clientY - p1.y;
            const onMove = (m) => {
                positions[r.id] = { x: Math.max(0, m.clientX - startX), y: Math.max(0, m.clientY - startY) };
                localStorage.setItem('mud_builder_pos', JSON.stringify(positions));
                renderCanvas();
            };
            const onUp = () => {
                window.removeEventListener('mousemove', onMove);
                window.removeEventListener('mouseup', onUp);
            };
            window.addEventListener('mousemove', onMove);
            window.addEventListener('mouseup', onUp);
        });
        wrap.appendChild(node);
    }
}

function renderInspector(room) {
    const panel = document.getElementById('inspector');
    const exitRows = Object.entries(room.exits || {})
        .map(
            ([dir, ex]) =>
                `<div class="exit-row"><strong>${dir}</strong> -&gt; #${ex.targetRoomId} ${(ex.doorFlags || []).join(',')}
          <button onclick="removeExit('${dir}')" style="margin-left:auto;padding:2px 6px;">X</button></div>`,
        )
        .join('');

    const mobOptions = worldData.mobs
        .map(
            (m) =>
                `<option value="${m.id}">#${m.id} ${escapeHtml(stripColors(m.shortDesc))} (Lvl ${m.level})</option>`,
        )
        .join('');
    const itemOptions = worldData.items
        .map(
            (i) =>
                `<option value="${i.id}">#${i.id} ${escapeHtml(stripColors(i.shortDesc))} [${i.itemType}]</option>`,
        )
        .join('');

    const mobSpawns = (room.spawns || []).filter((sp) => sp.kind === 'MOB');
    const spawnRulesList = mobSpawns
        .map((sp) => {
            const proto = worldData.mobs.find((m) => m.id === sp.templateId);
            const name = proto ? escapeHtml(stripColors(proto.shortDesc)) : `Mob #${sp.templateId}`;
            const loadCount = (sp.mobLoads || []).length;
            return `<div class="exit-row" style="color:#ffa657;">
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="MaxRoom: ${sp.maxRoom}, Chance: ${sp.loadChance}%, Loads: ${loadCount}">
          &bull; #${sp.templateId} ${name} (${sp.loadChance}%${loadCount ? `, +${loadCount}eq` : ''})
        </span>
        <button onclick="openSpawnModal(${sp.id})" style="padding:2px 6px;">Loadout</button>
        <button onclick="deleteSpawnRule(${sp.id})" class="danger-btn" style="padding:2px 6px;">X</button>
      </div>`;
        })
        .join('');

    const spawnedList =
        spawnRulesList ||
        (room.liveMobs || [])
            .map(
                (m) =>
                    `<div class="exit-row" style="color:#ffa657;">
            <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">&bull; #${m.templateId} ${escapeHtml(stripColors(m.shortDesc))} (L${m.level})</span>
            <button onclick="removeMobFromRoom('${m.instanceId}')" class="danger-btn" style="padding:2px 6px;">X</button>
          </div>`,
            )
            .join('');
    const groundList = (room.liveItems || [])
        .map(
            (i, idx) =>
                `<div class="exit-row" style="color:#79c0ff;">
          <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">&bull; #${i.templateId} ${escapeHtml(stripColors(i.shortDesc))}</span>
          <button onclick="editItemTemplate(${i.templateId})" style="padding:2px 6px;">Edit</button>
          <button onclick="removeItemFromRoom(${idx})" class="danger-btn" style="padding:2px 6px;">X</button>
        </div>`,
        )
        .join('');

    panel.innerHTML = `
    <h3>Room #${room.id}</h3>
    <div><label>Title</label><input id="ed-title" style="width:100%" value="${room.title.replace(/"/g, '&quot;')}" /></div>
    <div><label>Description</label><textarea id="ed-desc">${escapeHtml(room.description)}</textarea></div>
    <div><label>Flags</label><input id="ed-flags" style="width:100%" value="${(room.flags || []).join(', ')}" /></div>
    <div><label>Exits</label>${exitRows || '<div style="font-size:12px;color:#8b949e;">No exits</div>'}
      <div class="exit-row" style="margin-top:6px;">
        <select id="new-ex-dir"><option>north</option><option>south</option><option>east</option><option>west</option><option>up</option><option>down</option></select>
        <input id="new-ex-target" type="number" placeholder="Target ID" style="width:90px" />
        <button onclick="addExit()">Link</button>
      </div>
    </div>
    <button class="primary" onclick="saveRoom()">Save Room</button>

    <hr style="border-color:#30363d;margin:6px 0;" />
    <div>
      <label>Mobs in Room</label>
      ${spawnedList || '<div style="font-size:12px;color:#8b949e;">None spawned</div>'}
      <div class="exit-row" style="margin-top:6px;">
        <select id="spawn-mob-sel" style="flex:1;min-width:0;">${mobOptions}</select>
        <button onclick="spawnMobInRoom()">Spawn</button>
      </div>
    </div>

    <div>
      <label>Ground Items in Room</label>
      ${groundList || '<div style="font-size:12px;color:#8b949e;">None on ground</div>'}
      <div class="exit-row" style="margin-top:6px;">
        <select id="drop-item-sel" style="flex:1;min-width:0;">${itemOptions}</select>
        <button onclick="dropItemInRoom()">Place</button>
      </div>
    </div>
  `;
}
async function refreshWorld() {
    worldData = await api('/api/builder/world');
    renderZones();
    renderCanvas();
    const current = worldData.rooms.find((r) => r.id === selectedRoomId);
    if (current) renderInspector(current);
}

window.spawnMobInRoom = async () => {
    if (!selectedRoomId) return;
    const mobTemplateId = Number(document.getElementById('spawn-mob-sel').value);
    if (!mobTemplateId) return;
    await api(`/api/builder/rooms/${selectedRoomId}/mobs`, {
        method: 'POST',
        body: JSON.stringify({ mobTemplateId, setSpawn: true }),
    });
    await refreshWorld();
};

window.dropItemInRoom = async () => {
    if (!selectedRoomId) return;
    const itemTemplateId = Number(document.getElementById('drop-item-sel').value);
    if (!itemTemplateId) return;
    await api(`/api/builder/rooms/${selectedRoomId}/items`, {
        method: 'POST',
        body: JSON.stringify({ itemTemplateId }),
    });
    await refreshWorld();
};
window.removeMobFromRoom = async (instanceId) => {
    if (!selectedRoomId) return;
    await api(`/api/builder/rooms/${selectedRoomId}/mobs/${encodeURIComponent(instanceId)}`, {
        method: 'DELETE',
    });
    await refreshWorld();
};
let editingSpawnId = null;
let editingSpawnLoads = [];

function renderSpawnLoadsList() {
    const container = document.getElementById('sp-loads-list');
    if (editingSpawnLoads.length === 0) {
        container.innerHTML = '<div style="font-size:12px;color:#8b949e;">No equipped or inventory items configured.</div>';
        return;
    }
    container.innerHTML = editingSpawnLoads
        .map((ld, idx) => {
            const it = worldData.items.find((i) => i.id === ld.itemTemplateId);
            const label = it ? `#${it.id} ${escapeHtml(stripColors(it.shortDesc))}` : `Item #${ld.itemTemplateId}`;
            return `<div class="exit-row">
        <span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">
          [${ld.location}] ${label} (${ld.loadChance}%)
        </span>
        <button type="button" onclick="removeSpawnMobLoad(${idx})" class="danger-btn" style="padding:2px 6px;">X</button>
      </div>`;
        })
        .join('');
}

window.openSpawnModal = (spawnId) => {
    const room = worldData.rooms.find((r) => r.id === selectedRoomId);
    const sp = (room?.spawns || []).find((s) => s.id === spawnId);
    if (!sp) return;

    editingSpawnId = spawnId;
    editingSpawnLoads = structuredClone(sp.mobLoads || []);
    const proto = worldData.mobs.find((m) => m.id === sp.templateId);
    document.getElementById('sp-modal-title').textContent =
        `Spawn #${sp.id}: ${proto ? stripColors(proto.shortDesc) : `Mob #${sp.templateId}`}`;
    document.getElementById('sp-max-room').value = String(sp.maxRoom ?? 1);
    document.getElementById('sp-max-world').value = sp.maxWorld ? String(sp.maxWorld) : '';
    document.getElementById('sp-load-chance').value = String(sp.loadChance ?? 100);

    const itemSel = document.getElementById('sp-add-item-sel');
    itemSel.innerHTML = worldData.items
        .map((i) => `<option value="${i.id}">#${i.id} ${escapeHtml(stripColors(i.shortDesc))} [${i.itemType}]</option>`)
        .join('');

    renderSpawnLoadsList();
    document.getElementById('spawn-modal').style.display = 'flex';
};

window.closeSpawnModal = () => {
    document.getElementById('spawn-modal').style.display = 'none';
    editingSpawnId = null;
};

window.addSpawnMobLoad = () => {
    const itemTemplateId = Number(document.getElementById('sp-add-item-sel').value);
    const location = document.getElementById('sp-add-loc-sel').value;
    const loadChance = Math.max(1, Math.min(100, Number(document.getElementById('sp-add-chance').value) || 100));
    if (!itemTemplateId) return;
    editingSpawnLoads.push({ itemTemplateId, location, loadChance });
    renderSpawnLoadsList();
};

window.removeSpawnMobLoad = (idx) => {
    editingSpawnLoads.splice(idx, 1);
    renderSpawnLoadsList();
};

window.saveActiveSpawn = async () => {
    if (!editingSpawnId) return;
    const maxRoom = Math.max(1, Number(document.getElementById('sp-max-room').value) || 1);
    const maxWorldRaw = document.getElementById('sp-max-world').value.trim();
    const maxWorld = maxWorldRaw === '' ? null : Math.max(1, Number(maxWorldRaw) || 1);
    const loadChance = Math.max(1, Math.min(100, Number(document.getElementById('sp-load-chance').value) || 100));
    const respawnNow = document.getElementById('sp-respawn-now').checked;

    await api(`/api/builder/spawns/${editingSpawnId}`, {
        method: 'PUT',
        body: JSON.stringify({ maxRoom, maxWorld, loadChance, mobLoads: editingSpawnLoads, respawnNow }),
    });
    window.closeSpawnModal();
    await refreshWorld();
};

window.deleteSpawnRule = async (spawnId) => {
    await api(`/api/builder/spawns/${spawnId}`, { method: 'DELETE' });
    await refreshWorld();
};

window.deleteActiveSpawn = async () => {
    if (!editingSpawnId) return;
    const id = editingSpawnId;
    window.closeSpawnModal();
    await window.deleteSpawnRule(id);
};

window.removeItemFromRoom = async (index) => {
    if (!selectedRoomId) return;
    await api(`/api/builder/rooms/${selectedRoomId}/items/${index}`, {
        method: 'DELETE',
    });
    await refreshWorld();
};

window.editMobTemplate = async (mobId) => {
    const mob = worldData.mobs.find((m) => m.id === mobId);
    if (!mob) return;
    const shortDesc = prompt('Mob Short Description:', mob.shortDesc);
    if (shortDesc === null) return;
    const keywords = prompt('Keywords:', mob.keywords);
    if (keywords === null) return;
    const level = Number(prompt('Level:', String(mob.level))) || mob.level;
    const maxHp = Number(prompt('Max HP:', String(mob.maxHp))) || mob.maxHp;
    const damageDice = prompt('Damage Dice:', mob.damageDice) || mob.damageDice;
    const aiFlagsRaw = prompt('AI Flags (comma-separated):', (mob.aiFlags || []).join(', '));
    const aiFlags =
        aiFlagsRaw !== null
            ? aiFlagsRaw
                .split(',')
                .map((s) => s.trim().toUpperCase())
                .filter(Boolean)
            : mob.aiFlags;

    await api(`/api/builder/mobs/${mobId}`, {
        method: 'PUT',
        body: JSON.stringify({
            shortDesc,
            keywords,
            longDesc: `${shortDesc.charAt(0).toUpperCase() + shortDesc.slice(1)} stands here.`,
            level,
            maxHp,
            damageDice,
            aiFlags,
        }),
    });
    await refreshWorld();
};

window.editItemTemplate = async (itemId) => {
    const item = worldData.items.find((i) => i.id === itemId);
    if (!item) return;
    const shortDesc = prompt('Item Short Description:', item.shortDesc);
    if (shortDesc === null) return;
    const keywords = prompt('Keywords:', item.keywords);
    if (keywords === null) return;
    const itemType = (
        prompt('Type (WEAPON, ARMOR, CONSUMABLE, CONTAINER, KEY, MISC):', item.itemType) || item.itemType
    ).toUpperCase();
    const wearSlotInput = prompt(
        'Wear Slot (WIELD, BODY, HEAD, SHIELD, FINGER, BACK, or blank):',
        item.wearSlot || '',
    );
    const wearSlot = wearSlotInput === null ? item.wearSlot : wearSlotInput.trim() || null;
    const propsInput = prompt('Properties JSON:', JSON.stringify(item.properties || {}));
    let properties = item.properties;
    if (propsInput !== null) {
        try {
            properties = JSON.parse(propsInput);
        } catch {
            alert('Invalid JSON for properties; keeping previous properties.');
        }
    }

    await api(`/api/builder/items/${itemId}`, {
        method: 'PUT',
        body: JSON.stringify({ shortDesc, keywords, itemType, wearSlot, properties }),
    });
    await refreshWorld();
};

document.getElementById('new-mob-btn').addEventListener('click', async () => {
    const shortDesc = prompt('Mob Short Description (e.g. a fierce cave troll):');
    if (!shortDesc) return;
    const keywords =
        prompt('Keywords (e.g. fierce cave troll):', shortDesc.replace(/[^a-zA-Z\s]/g, '').trim()) || 'mob';
    const level = Number(prompt('Level:', '3')) || 3;
    const maxHp = Number(prompt('Max HP:', String(level * 30))) || 60;
    const damageDice = prompt('Damage Dice (e.g. 1d8+2):', '1d6+2') || '1d6+2';

    await api('/api/builder/mobs', {
        method: 'POST',
        body: JSON.stringify({
            zoneId: activeZoneId,
            keywords,
            shortDesc,
            longDesc: `${shortDesc.charAt(0).toUpperCase() + shortDesc.slice(1)} stands here.`,
            level,
            maxHp,
            damageDice,
            spawnRoomId: selectedRoomId || null,
        }),
    });
    await refreshWorld();
});

document.getElementById('new-item-btn').addEventListener('click', async () => {
    const shortDesc = prompt('Item Short Description (e.g. a gleaming steel mace):');
    if (!shortDesc) return;
    const keywords = prompt('Keywords:', shortDesc.replace(/[^a-zA-Z\s]/g, '').trim()) || 'item';
    const itemType = (
        prompt('Type (WEAPON, ARMOR, CONSUMABLE, CONTAINER, KEY, MISC):', 'WEAPON') || 'MISC'
    ).toUpperCase();
    const wearSlot =
        prompt(
            'Wear Slot (WIELD, BODY, HEAD, SHIELD, FINGER, BACK, or blank):',
            itemType === 'WEAPON' ? 'WIELD' : '',
        ) || null;

    const created = await api('/api/builder/items', {
        method: 'POST',
        body: JSON.stringify({ zoneId: activeZoneId, keywords, shortDesc, itemType, wearSlot }),
    });

    if (selectedRoomId) {
        await api(`/api/builder/rooms/${selectedRoomId}/items`, {
            method: 'POST',
            body: JSON.stringify({ itemTemplateId: created.id }),
        });
    }
    await refreshWorld();
});

window.addExit = () => {
    const room = worldData.rooms.find((r) => r.id === selectedRoomId);
    const dir = document.getElementById('new-ex-dir').value;
    const targetRoomId = Number(document.getElementById('new-ex-target').value);
    if (!room || !targetRoomId) return;
    room.exits[dir] = { targetRoomId };
    renderCanvas();
    renderInspector(room);
};

window.removeExit = (dir) => {
    const room = worldData.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return;
    delete room.exits[dir];
    renderCanvas();
    renderInspector(room);
};

window.saveRoom = async () => {
    const room = worldData.rooms.find((r) => r.id === selectedRoomId);
    if (!room) return;
    room.title = document.getElementById('ed-title').value;
    room.description = document.getElementById('ed-desc').value;
    room.flags = document
        .getElementById('ed-flags')
        .value.split(',')
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
    await api(`/api/builder/rooms/${room.id}`, { method: 'PUT', body: JSON.stringify(room) });
    renderCanvas();
};

document.getElementById('new-room-btn').addEventListener('click', async () => {
    const created = await api('/api/builder/rooms', {
        method: 'POST',
        body: JSON.stringify({ zoneId: activeZoneId }),
    });
    worldData.rooms.push(created);
    selectedRoomId = created.id;
    renderCanvas();
    renderInspector(created);
});

document.getElementById('new-zone-btn').addEventListener('click', async () => {
    const name = prompt('New Zone Name:');
    if (!name) return;
    const created = await api('/api/builder/zones', { method: 'POST', body: JSON.stringify({ name }) });
    worldData.zones.push(created);
    activeZoneId = created.id;
    renderZones();
    renderCanvas();
});
