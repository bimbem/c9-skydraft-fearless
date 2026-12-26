const state = {
  bootstrap: null,
  presetId: 'g5-silver-scrapes',
  c9Side: 'BLUE',
  opponentId: 'apex-horizon',
  mode: 'hard_fearless',
  priorGames: [],
  blueBans: [],
  redBans: [],
  bluePicks: [],
  redPicks: [],
  history: [],
  roleFilter: 'ALL',
  search: '',
  riftPhase: 'all',
  evalRes: null,
};

const el = (id) => document.getElementById(id);

async function apiJson(url, options) {
  const res = await fetch(url, options);
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP_${res.status}`);
  return data;
}

function champById(id) {
  return state.bootstrap?.champions?.find((c) => c.id === id) || null;
}

function snapshotHistory() {
  state.history.push({
    blueBans: [...state.blueBans],
    redBans: [...state.redBans],
    bluePicks: [...state.bluePicks],
    redPicks: [...state.redPicks],
  });
}

async function evaluateAndRender() {
  const payload = {
    c9Side: state.c9Side,
    opponentId: state.opponentId,
    mode: state.mode,
    priorGames: state.priorGames,
    blueBans: state.blueBans,
    redBans: state.redBans,
    bluePicks: state.bluePicks,
    redPicks: state.redPicks,
  };
  state.evalRes = await apiJson('/api/draft/evaluate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  renderAll();
}

async function applyChampionAction(championId) {
  const ev = state.evalRes;
  if (!ev || ev.isComplete || !ev.currentStep) return;
  if (ev.unavailableForActingSide.includes(championId)) return;

  snapshotHistory();
  const step = ev.currentStep;
  if (step.action === 'BAN') {
    if (step.side === 'BLUE') state.blueBans.push(championId);
    else state.redBans.push(championId);
  } else {
    if (step.side === 'BLUE') state.bluePicks.push(championId);
    else state.redPicks.push(championId);
  }

  await evaluateAndRender();

  // Auto-respond when it becomes the opponent's turn
  const autoOpp = el('chk-auto-opp').checked;
  if (autoOpp && state.evalRes && !state.evalRes.isComplete && state.evalRes.currentStep) {
    if (state.evalRes.currentStep.side !== state.c9Side) {
      const resp = await apiJson('/api/draft/auto-opponent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          c9Side: state.c9Side,
          opponentId: state.opponentId,
          mode: state.mode,
          priorGames: state.priorGames,
          blueBans: state.blueBans,
          redBans: state.redBans,
          bluePicks: state.bluePicks,
          redPicks: state.redPicks,
        }),
      });
      state.blueBans = resp.blueBans;
      state.redBans = resp.redBans;
      state.bluePicks = resp.bluePicks;
      state.redPicks = resp.redPicks;
      state.evalRes = resp.evaluation;
      renderAll();

      // Handle double-turn opponent steps (e.g. R1+R2 or B2+B3)
      if (state.evalRes && !state.evalRes.isComplete && state.evalRes.currentStep?.side !== state.c9Side) {
        const resp2 = await apiJson('/api/draft/auto-opponent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            c9Side: state.c9Side,
            opponentId: state.opponentId,
            mode: state.mode,
            priorGames: state.priorGames,
            blueBans: state.blueBans,
            redBans: state.redBans,
            bluePicks: state.bluePicks,
            redPicks: state.redPicks,
          }),
        });
        state.blueBans = resp2.blueBans;
        state.redBans = resp2.redBans;
        state.bluePicks = resp2.bluePicks;
        state.redPicks = resp2.redPicks;
        state.evalRes = resp2.evaluation;
        renderAll();
      }
    }
  }
}

function loadPreset(presetId) {
  const preset = state.bootstrap.presets.find((p) => p.id === presetId);
  if (!preset) return;
  state.presetId = preset.id;
  state.c9Side = preset.c9Side;
  state.opponentId = preset.opponentId;
  state.mode = preset.mode;
  state.priorGames = structuredClone(preset.priorGames);
  state.blueBans = [...preset.blueBans];
  state.redBans = [...preset.redBans];
  state.bluePicks = [...preset.bluePicks];
  state.redPicks = [...preset.redPicks];
  state.history = [];

  el('sel-c9-side').value = state.c9Side;
  el('sel-opponent').value = state.opponentId;
  el('sel-mode').value = state.mode;
  evaluateAndRender();
}

function renderPresets() {
  const container = el('preset-buttons');
  container.innerHTML = '';
  for (const p of state.bootstrap.presets) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `preset-btn ${state.presetId === p.id ? 'active' : ''}`;
    b.textContent = p.label;
    b.addEventListener('click', () => loadPreset(p.id));
    container.appendChild(b);
  }
  const lockedCount = state.evalRes?.fearlessLockedUnion?.length || 0;
  el('fearless-graveyard-summary').innerHTML =
    `Fearless Graveyard: <strong>${lockedCount} locked</strong> across ${state.priorGames.length} prior game(s)`;
}

function renderPinchStrip() {
  const strip = el('pinch-strip');
  strip.innerHTML = '';
  for (const p of state.evalRes.rolePinch) {
    const card = document.createElement('div');
    card.className = `pinch-card ${p.severity}`;
    card.innerHTML = `
      <div>
        <div class="pinch-role">${p.role}</div>
        <div class="pinch-counts">C9 ${p.c9ComfortRemaining} · OPP ${p.opponentComfortRemaining} comfort</div>
      </div>
      <span class="pinch-tag ${p.severity}">${p.severity === 'CRITICAL_PINCH' ? 'PINCH' : p.severity}</span>
    `;
    strip.appendChild(card);
  }
}

function renderDraftBoard() {
  const ev = state.evalRes;
  const step = ev.currentStep;
  el('turn-banner').textContent = ev.isComplete
    ? 'Draft Complete (20 / 20) — Ready for Stage Lock-In'
    : `Step ${ev.stepIndex + 1} / ${ev.totalSteps} · ${step.side} ${step.action} (${step.label})`;

  el('winprob-val').textContent = `${ev.c9WinProbability.toFixed(1)}%`;
  el('winprob-fill').style.width = `${ev.c9WinProbability}%`;
  el('opp-threat-banner').textContent = ev.opponentThreatNext;

  el('blue-side-owner').textContent = state.c9Side === 'BLUE' ? 'CLOUD9' : 'OPPONENT';
  el('red-side-owner').textContent = state.c9Side === 'RED' ? 'CLOUD9' : 'OPPONENT';

  const renderBans = (containerId, bans, side) => {
    const box = el(containerId);
    box.innerHTML = '';
    for (let i = 0; i < 5; i += 1) {
      const id = bans[i];
      const ch = id ? champById(id) : null;
      const isActive = step && step.action === 'BAN' && step.side === side && i === bans.length;
      const div = document.createElement('div');
      div.className = `ban-slot ${ch ? 'filled' : ''} ${isActive ? 'active-slot' : ''}`;
      div.textContent = ch ? ch.name : `B${i + 1}`;
      box.appendChild(div);
    }
  };

  const renderPicks = (containerId, picks, side) => {
    const box = el(containerId);
    box.innerHTML = '';
    const slotLabels = side === 'BLUE' ? ['B1', 'B2', 'B3', 'B4', 'B5'] : ['R1', 'R2', 'R3', 'R4', 'R5'];
    for (let i = 0; i < 5; i += 1) {
      const id = picks[i];
      const ch = id ? champById(id) : null;
      const isActive = step && step.action === 'PICK' && step.side === side && i === picks.length;
      const div = document.createElement('div');
      div.className = `pick-slot ${ch ? 'filled' : ''} ${isActive ? 'active-slot' : ''}`;
      div.innerHTML = `
        <span>${ch ? ch.name : `Open ${slotLabels[i]}`}</span>
        <span class="pick-role-tag">${ch ? `${ch.primaryRole} · ${ch.damageType}` : slotLabels[i]}</span>
      `;
      box.appendChild(div);
    }
  };

  const renderAudit = (containerId, audit) => {
    const box = el(containerId);
    box.innerHTML = `
      <div><strong>AD/AP:</strong> ${audit.adSharePct}% / ${audit.apSharePct}% · <strong>Frontline:</strong> ${audit.frontline} · <strong>Engage:</strong> ${audit.engage}</div>
      <div><strong>Missing:</strong> ${audit.missingRoles.join(', ') || 'Full 5-Role Comp'}</div>
      ${audit.warnings.map((w) => `<div class="comp-warn">⚠ ${w}</div>`).join('')}
    `;
  };

  renderBans('blue-bans', state.blueBans, 'BLUE');
  renderBans('red-bans', state.redBans, 'RED');
  renderPicks('blue-picks', state.bluePicks, 'BLUE');
  renderPicks('red-picks', state.redPicks, 'RED');
  renderAudit('blue-audit', ev.blueAudit);
  renderAudit('red-audit', ev.redAudit);
  el('btn-apply-top').disabled = ev.isComplete || ev.recommendations.length === 0;
}

function renderSolverAndPool() {
  const ev = state.evalRes;
  el('solver-meta').textContent = `240 rollouts/candidate · ${ev.evalLatencyMs} ms`;
  const recList = el('recommendations-list');
  recList.innerHTML = '';

  for (const rec of ev.recommendations.slice(0, 5)) {
    const card = document.createElement('div');
    card.className = 'rec-card';
    const b = rec.breakdown;
    const sum = Math.max(1, b.metaComfort + b.synergyCounter + b.macroFit + b.fearlessPinch);
    const deltaSign = rec.winProbDelta >= 0 ? '+' : '';
    card.innerHTML = `
      <div class="rec-top">
        <span class="rec-title">${rec.action} ${rec.championName} <span class="pick-role-tag">(${rec.targetRole} · ${rec.tier})</span></span>
        <span class="rec-score">${rec.totalScore} EV (${deltaSign}${rec.winProbDelta}% WR)</span>
      </div>
      <div class="rec-rationale">${rec.rationale}</div>
      <div class="ev-bar" title="Meta / Synergy / Macro / Fearless Pinch">
        <div class="ev-seg-meta" style="width:${(b.metaComfort / sum) * 100}%"></div>
        <div class="ev-seg-syn" style="width:${(b.synergyCounter / sum) * 100}%"></div>
        <div class="ev-seg-macro" style="width:${(b.macroFit / sum) * 100}%"></div>
        <div class="ev-seg-pinch" style="width:${(b.fearlessPinch / sum) * 100}%"></div>
      </div>
    `;
    card.addEventListener('click', () => applyChampionAction(rec.championId));
    recList.appendChild(card);
  }

  const grid = el('champion-grid');
  grid.innerHTML = '';
  const unavailable = new Set(ev.unavailableForActingSide);
  const lockedByGame = ev.lockedByGame || {};
  const q = state.search.trim().toLowerCase();

  const filtered = state.bootstrap.champions.filter((c) => {
    if (state.roleFilter !== 'ALL' && !c.roles.includes(state.roleFilter)) return false;
    if (q && !c.name.toLowerCase().includes(q)) return false;
    return true;
  });

  for (const ch of filtered) {
    const isLocked = Boolean(lockedByGame[ch.id]) && state.mode !== 'standard';
    const isDisabled = unavailable.has(ch.id) || ev.isComplete;
    const tile = document.createElement('button');
    tile.type = 'button';
    tile.className = `champ-tile ${isLocked ? 'fearless-locked' : ''}`;
    tile.disabled = isDisabled;
    tile.innerHTML = `
      <span class="champ-name">${ch.name}</span>
      <span class="champ-sub">
        <span>${ch.roles.join('/')}</span>
        <span class="${isLocked ? 'lock-tag' : ''}">${isLocked ? `LOCK G${lockedByGame[ch.id]}` : ch.tier}</span>
      </span>
    `;
    tile.addEventListener('click', () => applyChampionAction(ch.id));
    grid.appendChild(tile);
  }
}

function renderScouting() {
  const opp = state.bootstrap.opponents.find((o) => o.id === state.opponentId) || state.bootstrap.opponents[0];
  el('scout-team-title').textContent = `${opp.name} (${opp.tag})`;
  el('scout-style').textContent = opp.regionStyle;
  const g15 = opp.objectiveRates.early15mGoldDelta;
  el('scout-gold-badge').textContent = `${g15 >= 0 ? '+' : ''}${g15}g @15m`;
  el('scout-summary').textContent = opp.playStyleSummary;

  const layer = el('rift-zones-layer');
  layer.innerHTML = '';
  const zones = opp.riftZones.filter((z) => state.riftPhase === 'all' || z.phase === state.riftPhase);

  for (const z of zones) {
    const fill =
      z.type === 'dive' || z.type === 'contest'
        ? 'url(#zone-red)'
        : z.type === 'ward'
          ? 'url(#zone-amber)'
          : 'url(#zone-cyan)';
    const stroke =
      z.type === 'dive' || z.type === 'contest'
        ? '#ef4444'
        : z.type === 'ward'
          ? '#f59e0b'
          : '#00aeef';

    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', String(z.x));
    circle.setAttribute('cy', String(z.y));
    circle.setAttribute('r', String(z.radius));
    circle.setAttribute('fill', fill);
    circle.setAttribute('stroke', stroke);
    circle.setAttribute('stroke-width', '0.7');
    circle.style.cursor = 'pointer';
    circle.addEventListener('mouseenter', () => {
      el('rift-zone-detail').innerHTML = `<strong>${z.label}:</strong> ${z.detail}`;
    });
    circle.addEventListener('click', () => {
      el('rift-zone-detail').innerHTML = `<strong>${z.label}:</strong> ${z.detail}`;
    });
    layer.appendChild(circle);

    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('cx', String(z.x));
    dot.setAttribute('cy', String(z.y));
    dot.setAttribute('r', '1.8');
    dot.setAttribute('fill', stroke);
    dot.style.pointerEvents = 'none';
    layer.appendChild(dot);
  }

  if (zones[0]) {
    el('rift-zone-detail').innerHTML = `<strong>${zones[0].label}:</strong> ${zones[0].detail}`;
  }

  const objRates = [
    ['Voidgrubs 6m', opp.objectiveRates.voidgrubs6m],
    ['First Drake', opp.objectiveRates.firstDrake],
    ['Herald 14m', opp.objectiveRates.herald14m],
    ['Atakhan 20m', opp.objectiveRates.atakhan20m],
    ['Baron Setup', opp.objectiveRates.baronSetup],
  ];
  el('objective-bars').innerHTML = objRates
    .map(
      ([label, pct]) => `
    <div class="obj-row">
      <span>${label}</span>
      <div class="obj-track"><div class="obj-fill" style="width:${pct}%"></div></div>
      <strong>${pct}%</strong>
    </div>`,
    )
    .join('');

  el('counter-plan-list').innerHTML = opp.coachCounterPlan.map((c) => `<li>${c}</li>`).join('');
}

function renderAll() {
  if (!state.evalRes) return;
  renderPresets();
  renderPinchStrip();
  renderDraftBoard();
  renderSolverAndPool();
  renderScouting();
}

async function init() {
  const [health, boot] = await Promise.all([apiJson('/api/health'), apiJson('/api/bootstrap')]);
  state.bootstrap = boot;
  el('grid-status-pill').textContent =
    health.gridMode === 'live_key_configured' ? 'GRID Live API Ready' : 'Pro Snapshot Telemetry';

  const oppSel = el('sel-opponent');
  oppSel.innerHTML = boot.opponents
    .map((o) => `<option value="${o.id}">${o.name} (${o.tag})</option>`)
    .join('');

  el('sel-c9-side').addEventListener('change', (e) => {
    state.c9Side = e.target.value;
    evaluateAndRender();
  });
  el('sel-opponent').addEventListener('change', (e) => {
    state.opponentId = e.target.value;
    evaluateAndRender();
  });
  el('sel-mode').addEventListener('change', (e) => {
    state.mode = e.target.value;
    evaluateAndRender();
  });

  el('btn-apply-top').addEventListener('click', () => {
    const top = state.evalRes?.recommendations?.[0];
    if (top) applyChampionAction(top.championId);
  });

  el('btn-undo').addEventListener('click', () => {
    const prev = state.history.pop();
    if (!prev) return;
    state.blueBans = prev.blueBans;
    state.redBans = prev.redBans;
    state.bluePicks = prev.bluePicks;
    state.redPicks = prev.redPicks;
    evaluateAndRender();
  });

  el('btn-reset').addEventListener('click', () => {
    state.blueBans = [];
    state.redBans = [];
    state.bluePicks = [];
    state.redPicks = [];
    state.history = [];
    evaluateAndRender();
  });

  for (const btn of document.querySelectorAll('.role-tab')) {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.role-tab').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.roleFilter = btn.dataset.role;
      renderSolverAndPool();
    });
  }

  el('champ-search').addEventListener('input', (e) => {
    state.search = e.target.value;
    renderSolverAndPool();
  });

  for (const btn of document.querySelectorAll('.rift-phase-btn')) {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.rift-phase-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      state.riftPhase = btn.dataset.phase;
      renderScouting();
    });
  }

  // GRID Modal
  el('btn-grid-modal').addEventListener('click', () => el('modal-grid').showModal());
  el('close-grid-modal').addEventListener('click', () => el('modal-grid').close());
  el('btn-load-sample-grid').addEventListener('click', async () => {
    const res = await apiJson('/api/grid/ingest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ mode: 'sample' }),
    });
    el('grid-json-input').value = JSON.stringify(res, null, 2);
    el('grid-ingest-result').textContent =
      `Loaded ${res.priorGames.length} games (${res.seriesId}) — Avg ${res.macroSignals.avgGameDurationMin}m, ${res.macroSignals.totalKillsTracked} kills tracked.`;
  });
  el('btn-apply-grid').addEventListener('click', async () => {
    const rawText = el('grid-json-input').value.trim();
    const body = rawText ? { payload: JSON.parse(rawText) } : { mode: 'sample' };
    const res = rawText && JSON.parse(rawText).priorGames
      ? JSON.parse(rawText)
      : await apiJson('/api/grid/ingest', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
    state.priorGames = res.priorGames || [];
    state.blueBans = [];
    state.redBans = [];
    state.bluePicks = [];
    state.redPicks = [];
    state.history = [];
    el('grid-ingest-result').textContent =
      `Applied ${state.priorGames.length} prior game(s) from GRID (${res.seriesId}). Fearless locks updated!`;
    await evaluateAndRender();
  });

  // Brief Modal
  el('btn-brief-modal').addEventListener('click', async () => {
    const res = await apiJson('/api/series/brief', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        c9Side: state.c9Side,
        opponentId: state.opponentId,
        mode: state.mode,
        priorGames: state.priorGames,
        blueBans: state.blueBans,
        redBans: state.redBans,
        bluePicks: state.bluePicks,
        redPicks: state.redPicks,
      }),
    });
    el('brief-markdown-out').textContent = res.markdown;
    el('modal-brief').showModal();
  });
  el('close-brief-modal').addEventListener('click', () => el('modal-brief').close());
  el('btn-copy-brief').addEventListener('click', async () => {
    await navigator.clipboard.writeText(el('brief-markdown-out').textContent);
    el('btn-copy-brief').textContent = 'Copied!';
    setTimeout(() => {
      el('btn-copy-brief').textContent = 'Copy Markdown Brief';
    }, 1500);
  });

  loadPreset('g5-silver-scrapes');
}

init().catch((err) => {
  console.error(err);
});
