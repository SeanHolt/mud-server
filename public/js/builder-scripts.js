(() => {
  let builderScripts = [];
  let activeScriptId = null;

  const scCodeEl = document.getElementById('sc-code');
  const scHighlightEl = document.getElementById('sc-highlight');

  function highlightQuickJs(code) {
    const tokenRegex =
      /(\/\/[^\n]*|\/\*[\s\S]*?\*\/)|("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\b(ctx)\.(playerName|playerClass|playerLevel|playerHp|playerMaxHp|playerMana|playerMaxMana|playerGold|mobName|mobLevel|mobHp|mobMaxHp|itemName|itemTemplateId|speech|commandVerb|commandArgs|givenGold|hour|roomId|zoneId|say|echo|sendToPlayer|damagePlayer|healPlayer|giveGold|giveItem|spawnMob|spawnItem|getFlag|setFlag|hasItem|takeItem|teleportPlayer|unlockExit|applyAffect|awardExp|worldAnnounce|getVar|setVar|getGlobalVar|setGlobalVar|delay|handled)\b|\b(const|let|var|if|else|for|while|return|function|true|false|null|undefined|new|typeof|break|continue)\b|\b(\d+(?:\.\d+)?)\b/g;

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
        (s) => `<div class="script-list-item ${s.id === activeScriptId ? 'active' : ''}" onclick="selectBuilderScript(${s.id})">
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
})();
