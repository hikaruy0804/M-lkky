const PIN_LAYOUT = [
  [7, 9, 8],
  [5, 11, 12, 6],
  [3, 10, 4],
  [1, 2],
];

const MAX_TEAMS = 6;
const MIN_TEAMS = 2;
const DEFAULT_TARGET = 50;
const DEFAULT_OVERSHOOT = 25;

const storedOvershoot = localStorage.getItem('molkkyOvershootScore');
const initialOvershoot =
  storedOvershoot === null ? DEFAULT_OVERSHOOT : Number(storedOvershoot);

const state = {
  selectedTeam: 0,
  mode: 'add',
  target: Number(localStorage.getItem('molkkyTarget') || DEFAULT_TARGET),
  theme: localStorage.getItem('molkkyTheme') || 'light',
  overshootScore: Number.isNaN(initialOvershoot) ? DEFAULT_OVERSHOOT : initialOvershoot,
  history: [],
  teams: [
    { name: 'チームA', score: 0, zeroStreak: 0, sets: 0, gameOver: false, logs: [] },
    { name: 'チームB', score: 0, zeroStreak: 0, sets: 0, gameOver: false, logs: [] },
  ],
};

const multiSelection = new Set();

const statusText = document.getElementById('statusText');
const appRoot = document.documentElement;
const teamSummaryList = document.getElementById('teamSummaryList');
const teamDetailEl = document.getElementById('teamDetail');
const teamSelectorEl = document.getElementById('teamSelector');
const padKeysEl = document.getElementById('padKeys');
const multiControlsEl = document.getElementById('multiControls');
const multiCountEl = document.querySelector('[data-multi-count]');
const multiConfirmBtn = document.querySelector('[data-multi-confirm]');
const multiClearBtn = document.querySelector('[data-multi-clear]');

const settingsOverlay = document.getElementById('settingsOverlay');
const tutorialOverlay = document.getElementById('tutorialOverlay');
const targetInput = document.getElementById('targetInput');
const overshootInput = document.getElementById('overshootInput');
const themeSelect = document.getElementById('themeSelect');
const teamSettingsList = document.getElementById('teamSettingsList');
const addTeamButton = document.getElementById('addTeamButton');
const slidesWrapper = document.getElementById('tutorialSlides');
const tutorialDots = document.getElementById('tutorialDots');
const tutorialCaption = document.getElementById('tutorialCaption');
const tutorialTexts = [
  '3〜4m離れたところにスキットルを並べてゲームを開始します。',
  '1本だけ倒れた場合は、倒れたスキットルに書かれた数字が得点です。',
  '複数本倒れた場合は、倒れた本数がそのまま得点になります。',
  '倒れたスキットルは倒れた地点に立て直し、どちらかが50点先取で勝利です。',
  'スキットルが完全に倒れていない場合（地面に触れていない）はノーカウントです。',
  '50点を超えて得点した場合は25点に減点され、ゲームは続行します。',
  '3回連続でスキットルを倒せないと0点として記録され失格になります。',
];

let currentSlide = 0;
let settingsDraftTeams = [];

function init() {
  ensureTeamLogs();
  setTheme(state.theme);
  targetInput.value = state.target;
  if (overshootInput) {
    overshootInput.value = state.overshootScore;
    overshootInput.max = state.target;
  }
  themeSelect.value = state.theme;
  renderDynamicUI();
  bindPad();
  renderPadKeys();
  bindControls();
  bindSettings();
  setupTutorial();
  updateUI();
  maybeShowTutorial();
}

function renderDynamicUI() {
  ensureSelectedTeam();
  renderTeamSelector();
  updateUI();
  bindTeamSelectorChips();
}

function ensureTeamLogs() {
  state.teams.forEach((team) => {
    if (!team.logs) {
      // eslint-disable-next-line no-param-reassign
      team.logs = [];
    }
  });
}

function renderPadKeys() {
  if (!padKeysEl) return;
  const rowMarkup = PIN_LAYOUT.map(
    (row) => `
      <div class="pad__keys-row">
        ${row
          .map(
            (value) => `
            <button type="button" data-value="${value}" aria-label="スキットル${value}">
              ${value}
            </button>
          `,
          )
          .join('')}
      </div>
    `,
  ).join('');

  padKeysEl.innerHTML = rowMarkup;
  padKeysEl.querySelectorAll('button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = Number(btn.dataset.value);
      handleSkittleButtonClick(value, btn);
    });
  });
  updateMultiSelectionUI();
  updateMultiControlsState();
}

function handleSkittleButtonClick(value, button) {
  if (value === 0) {
    clearMultiSelection();
    applyScore(0, { pins: [], hitType: 'miss' });
    return;
  }

  toggleMultiSelection(value);
  updateMultiSelectionUI();
  updateMultiControlsState();
}

function toggleMultiSelection(value) {
  if (multiSelection.has(value)) {
    multiSelection.delete(value);
  } else {
    multiSelection.add(value);
  }
}

function clearMultiSelection(options = {}) {
  const { updateUi = true } = options;
  multiSelection.clear();
  if (updateUi) {
    updateMultiSelectionUI();
    updateMultiControlsState();
  }
}

function updateMultiSelectionUI() {
  if (!padKeysEl) return;
  padKeysEl.querySelectorAll('button').forEach((btn) => {
    const value = Number(btn.dataset.value);
    if (value === 0) {
      btn.classList.remove('is-selected');
      return;
    }
    btn.classList.toggle('is-selected', multiSelection.has(value));
  });
}

function updateMultiControlsState() {
  if (!multiControlsEl) return;
  const count = multiSelection.size;
  multiControlsEl.hidden = count === 0;
  if (multiCountEl) {
    if (count === 0) {
      multiCountEl.textContent = '0本選択中';
    } else if (count === 1) {
      const pin = multiSelection.values().next().value;
      multiCountEl.textContent = pin
        ? `1本 (スキットル${pin})`
        : '1本選択中';
    } else {
      multiCountEl.textContent = `${count}本選択中`;
    }
  }
  if (multiConfirmBtn) {
    multiConfirmBtn.disabled = count === 0;
  }
}

function commitMultiSelection() {
  if (multiSelection.size === 0) {
    setStatus('スキットルを選択してください');
    return;
  }
  const pins = Array.from(multiSelection).sort((a, b) => a - b);
  const scoreValue = pins.length === 1 ? pins[0] : pins.length;
  const hitType = pins.length === 1 ? 'single' : 'multi';
  applyScore(scoreValue, { pins, hitType });
  clearMultiSelection();
}

function bindPad() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      state.mode = mode;
      document.querySelectorAll('[data-mode]').forEach((b) =>
        b.classList.toggle('is-active', b === btn),
      );
      clearMultiSelection();
    });
  });

  if (multiConfirmBtn) {
    multiConfirmBtn.addEventListener('click', commitMultiSelection);
  }
  if (multiClearBtn) {
    multiClearBtn.addEventListener('click', () => clearMultiSelection());
  }
  const missActionButton = document.querySelector('[data-value="0"].pad__miss-button');
  if (missActionButton) {
    missActionButton.addEventListener('click', () => handleSkittleButtonClick(0, missActionButton));
  }
}

function bindControls() {
  document.querySelector('[data-undo]').addEventListener('click', undo);
  document
    .querySelector('[data-set-reset]')
    .addEventListener('click', () => setReset());
  document
    .querySelector('[data-game-reset]')
    .addEventListener('click', () => gameReset());

  document
    .querySelector('[data-open-settings]')
    .addEventListener('click', () => toggleSettings(true));
  document
    .querySelector('[data-open-tutorial]')
    .addEventListener('click', () => openTutorial(true));
  document
    .querySelectorAll('[data-close-settings]')
    .forEach((el) => el.addEventListener('click', () => toggleSettings(false)));
  document
    .querySelectorAll('[data-close-tutorial]')
    .forEach((el) => el.addEventListener('click', () => closeTutorial()));
}

function bindSettings() {
  document
    .getElementById('settingsForm')
    .addEventListener('submit', (event) => {
      event.preventDefault();
      const newTarget = Number(targetInput.value);
      if (Number.isNaN(newTarget) || newTarget < 12) {
        alert('目標点は12以上で設定してください。');
        return;
      }
      state.target = newTarget;
      localStorage.setItem('molkkyTarget', String(newTarget));
      if (overshootInput) {
        const overshootValue = Number(overshootInput.value);
        if (Number.isNaN(overshootValue) || overshootValue < 0) {
          alert('リセット点は0以上で設定してください。');
          return;
        }
        if (overshootValue >= newTarget) {
          alert('リセット点は目標点より小さく設定してください。');
          return;
        }
        state.overshootScore = overshootValue;
        overshootInput.max = newTarget;
        localStorage.setItem('molkkyOvershootScore', String(overshootValue));
      }
      const newTheme = themeSelect.value;
      setTheme(newTheme);
      syncDraftNamesFromInputs();
      const trimmedNames = settingsDraftTeams.map((name, idx) => {
        const safeName = name.trim();
        return safeName || generateTeamName(idx);
      });
      if (trimmedNames.length < MIN_TEAMS) {
        alert(`チームは最低${MIN_TEAMS}組必要です。`);
        return;
      }
      if (trimmedNames.length > MAX_TEAMS) {
        trimmedNames.length = MAX_TEAMS;
      }
      const prevTeams = state.teams;
      const newTeams = trimmedNames.map((name, idx) => {
        const prev = prevTeams[idx];
        if (prev) {
          return { ...prev, name };
        }
        return createTeam(name);
      });
      state.teams = newTeams;
      state.selectedTeam = Math.min(state.selectedTeam, state.teams.length - 1);
      ensureTeamLogs();
      state.history = [];
      renderDynamicUI();
      updateUI();
      toggleSettings(false);
      updateUI();
      setStatus(`設定を保存しました（目標点: ${newTarget} 点）`);
    });

  if (addTeamButton) {
    addTeamButton.addEventListener('click', () => {
      syncDraftNamesFromInputs();
      if (settingsDraftTeams.length >= MAX_TEAMS) {
        return;
      }
      settingsDraftTeams.push(generateTeamName(settingsDraftTeams.length));
      renderTeamSettingsForm();
    });
  }

  if (teamSettingsList) {
    teamSettingsList.addEventListener('click', (event) => {
      const removeBtn = event.target.closest('[data-remove-team]');
      if (!removeBtn) return;
      syncDraftNamesFromInputs();
      if (settingsDraftTeams.length <= MIN_TEAMS) {
        alert(`チームは最低${MIN_TEAMS}組必要です。`);
        return;
      }
      const index = Number(removeBtn.dataset.removeTeam);
      settingsDraftTeams.splice(index, 1);
      renderTeamSettingsForm();
    });
  }
}

function applyScore(value, meta = {}) {
  const teamIndex = state.selectedTeam;
  const team = state.teams[teamIndex];
  if (!team) return;
  if (team.gameOver) {
    setStatus(`${team.name} はゲームオーバー中です。リセットしてください。`);
    return;
  }

  saveHistory('スコア入力');

  const isAdd = state.mode === 'add';
  const delta = isAdd ? value : -value;
  const prevScore = team.score;
  const shotMeta = {
    mode: state.mode,
    ...meta,
  };

  let nextScore = team.score + delta;
  if (nextScore < 0) nextScore = 0;
  team.score = nextScore;

  if (isAdd) {
    if (value === 0) {
      team.zeroStreak += 1;
      setStatus(`${team.name} が0点: ${team.zeroStreak}/3`);
    } else {
      team.zeroStreak = 0;
      setStatus(`${team.name} が${describeShot(value, shotMeta)}で +${value} 点`);
    }
  } else {
    team.zeroStreak = 0;
    setStatus(`${team.name} から ${value} 点減算`);
  }

  const deltaAfterShot = team.score - prevScore;
  addTeamLog(teamIndex, {
    delta: formatDelta(deltaAfterShot),
    text: describeShot(value, shotMeta),
  });

  if (team.score > state.target) {
    const beforePenalty = team.score;
    const penaltyScore = Math.max(
      0,
      Math.min(state.overshootScore, state.target - 1),
    );
    team.score = penaltyScore;
    team.zeroStreak = 0;
    setStatus(
      `${team.name} は目標点超過のため${penaltyScore}点へリセット`,
    );
    addTeamLog(teamIndex, {
      delta: formatDelta(penaltyScore - beforePenalty),
      text: `目標点超過→${penaltyScore}点`,
    });
  }

  if (team.score === state.target) {
    team.sets += 1;
    addTeamLog(teamIndex, {
      delta: '+SET',
      text: `${state.target}点達成でセット+1`,
      score: team.score,
    });
    setStatus(`${team.name} が${state.target}点に到達しセット+1`);
    setReset({ silent: true, skipHistory: true, log: false });
    updateUI();
    return;
  }

  if (team.zeroStreak >= 3) {
    const opponentIndex = findNextActiveTeam(teamIndex);
    if (opponentIndex !== null) {
      state.teams[opponentIndex].sets += 1;
      addTeamLog(opponentIndex, {
        delta: '+SET',
        text: `${team.name} が0点3連続のためセット+1`,
      });
    }
    addTeamLog(teamIndex, {
      delta: '×',
      text: '0点3連続で相手にセット献上',
    });
    setReset({ silent: true, skipHistory: true, log: false });
    setStatus(
      `${team.name} が0点3連続のため、相手にセット+1。セットをリセットします`,
    );
    updateUI();
    return;
  }

  updateUI();
}

function setReset(options = {}) {
  const { silent = false, skipHistory = false, log = true } = options;
  if (!silent) {
    const confirmed = window.confirm('セットをリセットしますか？');
    if (!confirmed) {
      return;
    }
  }
  if (!skipHistory) {
    saveHistory('セットリセット');
  }
  state.teams.forEach((team) => {
    team.score = 0;
    team.zeroStreak = 0;
    team.gameOver = false;
  });
  if (log) {
    state.teams.forEach((_, idx) => {
      addTeamLog(idx, {
        delta: '↺',
        text: 'セットリセット',
        score: 0,
      });
    });
  }
  clearMultiSelection();
  updateUI();
  if (!silent) {
    setStatus('セットをリセットしました');
  }
}

function gameReset() {
  if (!confirm('ゲームを完全にリセットしますか？')) {
    return;
  }
  state.history = [];
  state.teams.forEach((team, idx) => {
    team.score = 0;
    team.zeroStreak = 0;
    team.sets = 0;
    team.gameOver = false;
    team.logs = [];
    addTeamLog(idx, {
      delta: '↺',
      text: 'ゲームリセット',
      score: 0,
    });
  });
  clearMultiSelection();
  setStatus('ゲームをリセットしました');
  updateUI();
}

function undo() {
  const snapshot = state.history.pop();
  if (!snapshot) {
    setStatus('戻す操作はありません');
    return;
  }
  state.teams = snapshot.teams.map((team) => ({
    ...team,
    logs: team.logs ? [...team.logs] : [],
  }));
  setStatus('直前の操作を取り消しました');
  updateUI();
  clearMultiSelection();
}

function saveHistory(label) {
  const snapshot = {
    label,
    teams: state.teams.map((team) => ({
      ...team,
      logs: team.logs ? [...team.logs] : [],
    })),
  };
  state.history.push(snapshot);
  if (state.history.length > 50) {
    state.history.shift();
  }
}

function updateUI() {
  renderTeamSummaries();
  renderTeamDetail();
  updateTeamSelectorActiveState();
}

function setStatus(message) {
  statusText.textContent = message;
}

function toggleSettings(open) {
  settingsOverlay.hidden = !open;
  if (open) {
    settingsDraftTeams = state.teams.map((team) => team.name);
    renderTeamSettingsForm();
    if (overshootInput) {
      overshootInput.value = state.overshootScore;
      overshootInput.max = state.target;
    }
  }
}

function setTheme(theme) {
  state.theme = theme;
  appRoot.dataset.theme = theme;
  localStorage.setItem('molkkyTheme', theme);
  themeSelect.value = theme;
}

function renderTeamSummaries() {
  if (!teamSummaryList) return;
  teamSummaryList.innerHTML = state.teams
    .map((team, idx) => {
      const isActive = state.selectedTeam === idx;
      return `
        <button
          type="button"
          class="team-summary ${isActive ? 'is-active' : ''}"
          data-team-summary="${idx}"
          aria-pressed="${isActive}"
        >
          <p class="team-summary__name" data-team-summary-name="${idx}">
            ${escapeHtml(team.name)}
          </p>
          <p class="team-summary__score" data-team-summary-score="${idx}">
            ${team.score}
          </p>
          <div class="team-summary__meta">
            <span>セット ${team.sets}</span>
            ${
              team.gameOver
                ? '<span class="team-summary__badge">ゲームオーバー</span>'
                : ''
            }
          </div>
        </button>
      `;
    })
    .join('');
  teamSummaryList
    .querySelectorAll('[data-team-summary]')
    .forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.teamSummary);
        selectTeam(idx);
      });
    });
}

function renderTeamLog(team) {
  if (!team.logs || team.logs.length === 0) {
    return '<p class="team-log__empty">まだ記録がありません</p>';
  }
  const items = team.logs.slice(0, 8).map((entry) => {
    const deltaValue = String(entry.delta || '—');
    const deltaClass =
      deltaValue === '0' || deltaValue === '↺'
        ? 'team-log__delta is-neutral'
        : deltaValue.startsWith('-')
          ? 'team-log__delta is-negative'
          : 'team-log__delta';
    const scoreText =
      typeof entry.score === 'number' && !Number.isNaN(entry.score)
        ? entry.score
        : team.score;
    return `
      <li class="team-log__item">
        <span class="${deltaClass}">${escapeHtml(deltaValue)}</span>
        <div class="team-log__body">
          <p class="team-log__text">${escapeHtml(entry.text)}</p>
          <span class="team-log__meta">${escapeHtml(entry.time || '')} ／ 合計 ${scoreText} 点</span>
        </div>
      </li>
    `;
  });
  return `<ul class="team-log__list">${items.join('')}</ul>`;
}

function renderTeamDetail() {
  if (!teamDetailEl) return;
  const team = state.teams[state.selectedTeam];
  if (!team) {
    teamDetailEl.innerHTML =
      '<p class="empty-detail">表示するチームがありません。</p>';
    return;
  }
  const remaining = Math.max(state.target - team.score, 0);
  teamDetailEl.innerHTML = `
    <article class="team-card team-detail-card" data-team="${state.selectedTeam}">
      <div class="team-card__head">
        <label>
          チーム
          <input
            type="text"
            class="team-name"
            value="${escapeHtml(team.name)}"
            maxlength="12"
            data-team-name="${state.selectedTeam}"
          />
        </label>
        <span class="badge ${team.gameOver ? 'is-active' : ''}">0点×3で終了</span>
      </div>
      <div class="team-detail__content">
        <div class="team-detail__score-block">
          <div class="team-card__score">
            <span class="score">${team.score}</span>
            <span class="target">/ ${state.target} 点</span>
          </div>
          <div class="team-detail__chips">
            <div class="meta-chip">
              <span>残り</span>
              <strong>${remaining}</strong>
            </div>
            <div class="meta-chip">
              <span>0点連続</span>
              <strong>${team.zeroStreak}</strong>
            </div>
            <div class="meta-chip">
              <span>セット</span>
              <strong>${team.sets}</strong>
            </div>
          </div>
        </div>
        <div class="team-detail__meta-block">
          <button data-add-set="${state.selectedTeam}" class="ghost team-card__set-button team-detail__set-button">セット+1</button>
        </div>
        <div class="team-log">
          <p class="team-log__title">点数ログ</p>
          ${renderTeamLog(team)}
        </div>
      </div>
    </article>
  `;
  bindTeamInputs();
  bindSetButtons();
}

function renderTeamSelector() {
  if (!teamSelectorEl) return;
  teamSelectorEl.innerHTML = state.teams
    .map(
      (team, idx) => `
        <button class="chip ${state.selectedTeam === idx ? 'is-active' : ''}" data-team-select="${idx}">
          <span data-team-label="${idx}">${escapeHtml(team.name)}</span>
        </button>
      `,
    )
    .join('');
}

function formatDelta(value) {
  if (typeof value !== 'number' || Number.isNaN(value)) {
    return '—';
  }
  if (value > 0) return `+${value}`;
  if (value < 0) return String(value);
  return '0';
}

function describeShot(value, meta = {}) {
  const mode = meta.mode || state.mode;
  const pins = (meta.pins || []).slice().sort((a, b) => a - b);
  const hitType = meta.hitType || (pins.length > 1 ? 'multi' : 'single');

  if (mode === 'sub') {
    return `調整 -${Math.abs(value)}点`;
  }

  if (hitType === 'miss' || value === 0) {
    return 'ミス (0点)';
  }

  if (hitType === 'multi' || pins.length > 1) {
    const pinDetail = pins.length ? `: ${pins.join(', ')}` : '';
    const count = pins.length || value;
    return `複数 (${count}本${pinDetail})`;
  }

  const pinNumber = pins.length ? pins[0] : value;
  return `1本 (スキットル${pinNumber})`;
}

function formatLogTime(date = new Date()) {
  return date.toLocaleTimeString('ja-JP', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function addTeamLog(teamIdx, payload = {}) {
  const team = state.teams[teamIdx];
  if (!team) return;
  if (!team.logs) team.logs = [];
  const entry = {
    delta: payload.delta || '—',
    text: payload.text || '',
    score:
      typeof payload.score === 'number' && !Number.isNaN(payload.score)
        ? payload.score
        : team.score,
    time: payload.time || formatLogTime(),
  };
  team.logs.unshift(entry);
  if (team.logs.length > 20) {
    team.logs.pop();
  }
}

function selectTeam(index) {
  if (Number.isNaN(index)) return;
  state.selectedTeam = Math.min(Math.max(index, 0), state.teams.length - 1);
  clearMultiSelection();
  updateUI();
}

function updateTeamSelectorActiveState() {
  document.querySelectorAll('[data-team-select]').forEach((chip) => {
    const idx = Number(chip.dataset.teamSelect);
    chip.classList.toggle('is-active', idx === state.selectedTeam);
  });
}

function bindTeamInputs() {
  document.querySelectorAll('[data-team-name]').forEach((input) => {
    const idx = Number(input.dataset.teamName);
    if (Number.isNaN(idx)) return;
    input.addEventListener('input', (e) => {
      const value = e.target.value.trim() || generateTeamName(idx);
      state.teams[idx].name = value;
      const label = document.querySelector(`[data-team-label="${idx}"]`);
      if (label) {
        label.textContent = value;
      }
      const summaryName = document.querySelector(
        `[data-team-summary-name="${idx}"]`,
      );
      if (summaryName) {
        summaryName.textContent = value;
      }
    });
  });
}

function bindSetButtons() {
  document.querySelectorAll('[data-add-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.addSet);
      if (Number.isNaN(idx)) return;
      saveHistory('セット加算');
      state.teams[idx].sets += 1;
      addTeamLog(idx, {
        delta: '+SET',
        text: '手動でセット+1',
      });
      setReset({ silent: true, skipHistory: true, log: false });
      setStatus(`${state.teams[idx].name} のセット数が +1 されました`);
      updateUI();
    });
  });
}

function findNextActiveTeam(currentIndex) {
  if (state.teams.length <= 1) return null;
  for (let offset = 1; offset < state.teams.length; offset += 1) {
    const idx = (currentIndex + offset) % state.teams.length;
    if (state.teams[idx]) {
      return idx;
    }
  }
  return null;
}

function bindTeamSelectorChips() {
  document.querySelectorAll('[data-team-select]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.teamSelect);
      selectTeam(idx);
    });
  });
}

function ensureSelectedTeam() {
  if (state.selectedTeam >= state.teams.length) {
    state.selectedTeam = state.teams.length - 1;
  }
  if (state.selectedTeam < 0) {
    state.selectedTeam = 0;
  }
}

function renderTeamSettingsForm() {
  if (!teamSettingsList) return;
  teamSettingsList.innerHTML = '';
  settingsDraftTeams.forEach((name, idx) => {
    const row = document.createElement('div');
    row.className = 'team-setting-row';
    row.innerHTML = `
      <span class="team-setting-row__label">チーム${idx + 1}</span>
      <input
        type="text"
        value="${escapeHtml(name)}"
        maxlength="12"
        data-team-setting-input
        data-team-setting-index="${idx}"
      />
      ${
        idx >= MIN_TEAMS
          ? `<button type="button" class="ghost" data-remove-team="${idx}">削除</button>`
          : ''
      }
    `;
    teamSettingsList.appendChild(row);
  });
  updateAddTeamButtonState();
}

function syncDraftNamesFromInputs() {
  if (!teamSettingsList) return;
  const inputs = teamSettingsList.querySelectorAll('[data-team-setting-input]');
  if (inputs.length === 0) return;
  settingsDraftTeams = Array.from(inputs).map((input) => input.value);
}

function updateAddTeamButtonState() {
  if (!addTeamButton) return;
  addTeamButton.disabled = settingsDraftTeams.length >= MAX_TEAMS;
}

function generateTeamName(index) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  return `チーム${alphabet[index] || index + 1}`;
}

function createTeam(name) {
  return {
    name,
    score: 0,
    zeroStreak: 0,
    sets: 0,
    gameOver: false,
    logs: [],
  };
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function setupTutorial() {
  tutorialDots.innerHTML = '';
  const slideCount = slidesWrapper.querySelectorAll('img').length;
  for (let i = 0; i < slideCount; i += 1) {
    const dot = document.createElement('button');
    dot.type = 'button';
    dot.addEventListener('click', () => {
      currentSlide = i;
      updateSlides();
    });
    tutorialDots.appendChild(dot);
  }
  document.querySelectorAll('[data-slide-prev]').forEach((btn) =>
    btn.addEventListener('click', () => slideTo(currentSlide - 1)),
  );
  document.querySelectorAll('[data-slide-next]').forEach((btn) =>
    btn.addEventListener('click', () => slideTo(currentSlide + 1)),
  );
  updateSlides();
}

function slideTo(index) {
  const slideCount = slidesWrapper.querySelectorAll('img').length;
  if (index >= slideCount) {
    closeTutorial();
    return;
  }
  if (index < 0) {
    currentSlide = 0;
  } else {
    currentSlide = index;
  }
  updateSlides();
}

function updateSlides() {
  const slideCount = slidesWrapper.querySelectorAll('img').length;
  slidesWrapper.style.transform = `translateX(-${currentSlide * 100}%)`;
  tutorialDots.querySelectorAll('button').forEach((dot, idx) => {
    dot.classList.toggle('is-active', idx === currentSlide);
  });
  if (tutorialCaption) {
    tutorialCaption.textContent =
      tutorialTexts[currentSlide] || tutorialTexts[tutorialTexts.length - 1];
  }
  document
    .querySelectorAll('.tutorial-actions [data-slide-next]')
    .forEach((btn) => {
      btn.textContent = currentSlide === slideCount - 1 ? '完了' : '次へ';
    });
}

function openTutorial(force = false) {
  tutorialOverlay.hidden = false;
  if (force) {
    currentSlide = 0;
    updateSlides();
  }
}

function closeTutorial() {
  tutorialOverlay.hidden = true;
  localStorage.setItem('molkkyTutorialSeen', 'true');
}

function maybeShowTutorial() {
  const seen = localStorage.getItem('molkkyTutorialSeen');
  if (!seen) {
    openTutorial(true);
  }
}

init();
