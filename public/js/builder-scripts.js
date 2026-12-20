(() => {
  let builderScripts = [];
  let activeScriptId = null;

  const scCodeEl = document.getElementById('sc-code');
  const scHighlightEl = document.getElementById('sc-highlight');

  function highlightQuickJs(code) {
    const tokenRegex =
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(ctx)\.(playerName|playerClass|playerLevel|playerHp|playerMaxHp|playerMana|playerMaxMana|playerGold|mobName|mobLevel|mobHp|mobMaxHp|itemName|itemTemplateId|speech|commandVerb|commandArgs|exitDir|givenGold|hour|roomId|zoneId|say|echo|sendToPlayer|damagePlayer|healPlayer|giveGold|giveItem|spawnMob|spawnItem|getFlag|setFlag|hasItem|takeItem|teleportPlayer|unlockExit|lockExit|applyAffect|awardExp|worldAnnounce|getVar|setVar|getGlobalVar|setGlobalVar|delay|handled|mobAttack|mobMove|damageMob|healMob|roll|hasQuest|startQuest|completeQuest|getRep|addRep)\b|\b(const|let|var|if|else|for|while|return|function|true|false|null|undefined|new|typeof|break|continue)\b|\b(\d+(?:\.\d+)?)\b/g;

    let out = '';
    let lastIdx = 0;
    let m;
    while ((m = tokenRegex.exec(code)) !== null) {
      out += window.escapeBuilderHtml(code.slice(lastIdx, m.index));
      if (m[1]) {
        out += `<span class="tok-com">${window.escapeBuilderHtml(m[1])}</span>`;
      } else if (m[2]) {
        out += `<span class="tok-str">${window.escapeBuilderHtml(m[2])}</span>`;
      } else if (m[3] && m[4]) {
        out += `<span class="tok-ctx">${m[3]}</span>.<span class="tok-fn">${m[4]}</span>`;
      } else if (m[5]) {
        out += `<span class="tok-kw">${m[5]}</span>`;
      } else if (m[6]) {
        out += `<span class="tok-num">${m[6]}</span>`;
      }
      lastIdx = tokenRegex.lastIndex;
    }
    out += window.escapeBuilderHtml(code.slice(lastIdx));
    if (code.endsWith('\n')) out += ' ';
    return out;
  }

  function syncScriptHighlight() {
    scHighlightEl.innerHTML = highlightQuickJs(scCodeEl.value);
    scHighlightEl.scrollTop = scCodeEl.scrollTop;
    scHighlightEl.scrollLeft = scCodeEl.scrollLeft;
  }

  scCodeEl.addEventListener('input', syncScriptHighlight);
  scCodeEl.addEventListener('scroll', () => {
    scHighlightEl.scrollTop = scCodeEl.scrollTop;
    scHighlightEl.scrollLeft = scCodeEl.scrollLeft;
  });

  scCodeEl.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const start = scCodeEl.selectionStart;
      const end = scCodeEl.selectionEnd;
      scCodeEl.value = scCodeEl.value.slice(0, start) + '  ' + scCodeEl.value.slice(end);
      scCodeEl.selectionStart = scCodeEl.selectionEnd = start + 2;
      syncScriptHighlight();
    }
  });

  document.querySelectorAll('.ctx-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const snip = btn.getAttribute('data-snip') || '';
      const start = scCodeEl.selectionStart;
      const end = scCodeEl.selectionEnd;
      scCodeEl.value = scCodeEl.value.slice(0, start) + snip + scCodeEl.value.slice(end);
      scCodeEl.focus();
      scCodeEl.selectionStart = scCodeEl.selectionEnd = start + snip.length;
      syncScriptHighlight();
    });
  });
  function renderScriptSidebar() {
    const listEl = document.getElementById('sc-list');
    listEl.innerHTML = builderScripts
      .map(
        (
          s,
        ) => `<div class="script-list-item ${s.id === activeScriptId ? 'active' : ''}" onclick="selectBuilderScript(${s.id})">
            <div style="font-weight:600;color:#e6edf3;">#${s.id} ${window.escapeBuilderHtml(s.name)}</div>
            <div style="color:#8b949e;font-size:11px;">${s.trigger} &bull; ${s.targetType} #${s.targetTemplateId} ${s.isActive ? '' : '<span style="color:#f85149;">(OFF)</span>'}</div>
          </div>`,
      )
      .join('');
  }

  window.selectBuilderScript = (id) => {
    activeScriptId = id;
    const sc = builderScripts.find((s) => s.id === id);
    document.getElementById('sc-status').textContent = '';
    if (!sc) {
      document.getElementById('sc-name').value = 'New Script';
      document.getElementById('sc-trigger').value = 'ON_COMMAND';
      document.getElementById('sc-target-type').value = 'MOB';
      document.getElementById('sc-target-id').value = '1';
      document.getElementById('sc-condition').value = '';
      document.getElementById('sc-active').checked = true;
      scCodeEl.value = 'const verb = (ctx.commandVerb || "").toLowerCase();\n';
    } else {
      document.getElementById('sc-name').value = sc.name;
      document.getElementById('sc-trigger').value = sc.trigger;
      document.getElementById('sc-target-type').value = sc.targetType;
      document.getElementById('sc-target-id').value = String(sc.targetTemplateId);
      document.getElementById('sc-condition').value = sc.condition || '';
      document.getElementById('sc-active').checked = Boolean(sc.isActive);
      scCodeEl.value = sc.code || '';
    }
    renderScriptSidebar();
    syncScriptHighlight();
  };

  document.getElementById('open-scripts-btn').addEventListener('click', async () => {
    builderScripts = await window.builderApi('/api/builder/scripts');
    document.getElementById('script-modal').style.display = 'flex';
    window.selectBuilderScript(builderScripts[0]?.id ?? null);
  });

  document.getElementById('close-scripts-btn').addEventListener('click', () => {
    document.getElementById('script-modal').style.display = 'none';
  });

  document.getElementById('sc-new-btn').addEventListener('click', () => {
    window.selectBuilderScript(null);
  });

  document.getElementById('sc-format-btn').addEventListener('click', () => {
    const rawLines = scCodeEl.value.split('\n');
    let indent = 0;
    const out = [];
    for (const line of rawLines) {
      const code = line.trim();
      if (!code) {
        out.push('');
        continue;
      }
      if (/^[}\])]/.test(code)) indent = Math.max(0, indent - 1);
      out.push('  '.repeat(indent) + code);
      const opens = (code.match(/[{[(]/g) || []).length;
      const closes = (code.match(/[}\])]/g) || []).length;
      indent = Math.max(0, indent + opens - closes + (/^[}\])]/.test(code) ? 1 : 0));
    }
    scCodeEl.value = out.join('\n');
    syncScriptHighlight();
  });

  document.getElementById('sc-save-btn').addEventListener('click', async () => {
    const payload = {
      name: document.getElementById('sc-name').value.trim() || 'Untitled Script',
      trigger: document.getElementById('sc-trigger').value,
      targetType: document.getElementById('sc-target-type').value,
      targetTemplateId: Number(document.getElementById('sc-target-id').value) || 1,
      condition: document.getElementById('sc-condition').value.trim() || null,
      code: scCodeEl.value,
      isActive: document.getElementById('sc-active').checked,
    };
    const saved = activeScriptId
      ? await window.builderApi(`/api/builder/scripts/${activeScriptId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        })
      : await window.builderApi('/api/builder/scripts', { method: 'POST', body: JSON.stringify(payload) });

    builderScripts = await window.builderApi('/api/builder/scripts');
    window.selectBuilderScript(saved.id);
    document.getElementById('sc-status').textContent = `Saved Script #${saved.id} live!`;
  });

  document.getElementById('sc-delete-btn').addEventListener('click', async () => {
    if (!activeScriptId) return;
    await window.builderApi(`/api/builder/scripts/${activeScriptId}`, { method: 'DELETE' });
    builderScripts = await window.builderApi('/api/builder/scripts');
    window.selectBuilderScript(builderScripts[0]?.id ?? null);
    document.getElementById('sc-status').textContent = 'Deleted script.';
  });
  const STARTER_TEMPLATES = {
    shop: {
      name: 'Scripted Merchant Shop',
      trigger: 'ON_COMMAND',
      targetType: 'MOB',
      condition: '',
      code: [
        'const verb = (ctx.commandVerb || "").toLowerCase();',
        'const args = (ctx.commandArgs || "").trim().toLowerCase();',
        'if (verb !== "list" && verb !== "buy" && verb !== "sell") return;',
        'ctx.handled();',
        '',
        'const CATALOG = [',
        '  { key: "potion", name: "Healing Draught", itemId: 10, price: 75, minLevel: 1 },',
        '  { key: "elixir", name: "Greater Mana Elixir", itemId: 11, price: 150, minLevel: 5 }',
        '];',
        '',
        'if (verb === "list") {',
        '  ctx.sendToPlayer("\\r\\n{Y=== " + ctx.mobName + "\'s Wares ==={x");',
        '  for (let i = 0; i < CATALOG.length; i++) {',
        '    const it = CATALOG[i];',
        '    ctx.sendToPlayer("  [" + (i + 1) + "] " + it.name + " : {Y" + it.price + "g{x");',
        '  }',
        '  return;',
        '}',
        '',
        'if (verb === "buy") {',
        '  const chosen = CATALOG[parseInt(args, 10) - 1] || CATALOG.find((c) => c.key.startsWith(args));',
        '  if (!chosen) { ctx.say("I do not carry that."); return; }',
        '  if (ctx.playerGold < chosen.price) { ctx.say("You need " + chosen.price + " gold."); return; }',
        '  ctx.giveGold(-chosen.price);',
        '  ctx.giveItem(chosen.itemId);',
        '  ctx.say("Pleasure doing business with you, " + ctx.playerName + "!");',
        '}',
      ].join('\n'),
    },
    quest_give: {
      name: 'Quest Turn-In Broker',
      trigger: 'ON_GIVE',
      targetType: 'MOB',
      condition: '10',
      code: [
        'if (ctx.itemTemplateId === 10) {',
        '  ctx.say("Ah, you recovered the relic, " + ctx.playerName + "!");',
        '  ctx.completeQuest(1);',
        '  ctx.addRep("MIDGAARD", 100);',
        '}',
      ].join('\n'),
    },
    lever_puzzle: {
      name: 'Sanctum Lever Puzzle',
      trigger: 'ON_COMMAND',
      targetType: 'ROOM',
      condition: 'pull',
      code: [
        'if ((ctx.commandArgs || "").toLowerCase().includes("lever")) {',
        '  ctx.handled();',
        '  ctx.echo("{Y" + ctx.playerName + " pulls the heavy iron lever!{x");',
        '  ctx.unlockExit("north");',
        '}',
      ].join('\n'),
    },
    toll_guard: {
      name: 'Bridge Toll Guard',
      trigger: 'ON_LEAVE',
      targetType: 'MOB',
      condition: 'north',
      code: [
        'if (!ctx.getFlag("bridge_paid")) {',
        '  ctx.handled();',
        '  ctx.say("Halt, " + ctx.playerName + "! Pay the 50 gold toll before crossing north!");',
        '}',
      ].join('\n'),
    },
    boss_telegraph: {
      name: 'Boss Nova Telegraph',
      trigger: 'ON_FIGHT_TICK',
      targetType: 'MOB',
      condition: '',
      code: [
        'if (ctx.mobHp < ctx.mobMaxHp * 0.5 && !ctx.getVar("enraged")) {',
        '  ctx.setVar("enraged", true);',
        '  ctx.say("ENOUGH! Feel the wrath of the abyss!");',
        '  ctx.delay(3000, "ctx.echo(\'{R*** A shockwave erupts across the chamber! ***{x\'); ctx.damagePlayer(120);");',
        '}',
      ].join('\n'),
    },
  };

  document.getElementById('sc-template-sel').addEventListener('change', (e) => {
    const key = e.target.value;
    const tpl = STARTER_TEMPLATES[key];
    if (!tpl) return;
    activeScriptId = null;
    document.getElementById('sc-name').value = tpl.name;
    document.getElementById('sc-trigger').value = tpl.trigger;
    document.getElementById('sc-target-type').value = tpl.targetType;
    document.getElementById('sc-condition').value = tpl.condition;
    document.getElementById('sc-active').checked = true;
    scCodeEl.value = tpl.code;
    renderScriptSidebar();
    syncScriptHighlight();
    e.target.value = '';
  });

  document.getElementById('sc-test-btn').addEventListener('click', () => {
    const statusEl = document.getElementById('sc-status');
    try {
      new Function('ctx', scCodeEl.value);
      statusEl.style.color = '#3fb950';
      statusEl.textContent = 'Syntax OK!';
    } catch (err) {
      statusEl.style.color = '#ff7b72';
      statusEl.textContent = `Syntax Error: ${err.message}`;
    }
  });
})();
