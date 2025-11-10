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
    { name: 'チームA', score: 0, zeroStreak: 0, sets: 0, gameOver: false },
    { name: 'チームB', score: 0, zeroStreak: 0, sets: 0, gameOver: false },
  ],
};

const statusText = document.getElementById('statusText');
const appRoot = document.documentElement;
const teamSummaryList = document.getElementById('teamSummaryList');
const teamDetailEl = document.getElementById('teamDetail');
const teamSelectorEl = document.getElementById('teamSelector');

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
  setTheme(state.theme);
  targetInput.value = state.target;
  if (overshootInput) {
    overshootInput.value = state.overshootScore;
    overshootInput.max = state.target;
  }
  themeSelect.value = state.theme;
  renderDynamicUI();
  bindPad();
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

function bindPad() {
  document.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.mode;
      state.mode = mode;
      document.querySelectorAll('[data-mode]').forEach((b) =>
        b.classList.toggle('is-active', b === btn),
      );
    });
  });

  document.querySelectorAll('.pad__keys button').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = Number(btn.dataset.value);
      applyScore(value);
    });
  });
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

function applyScore(value) {
  const team = state.teams[state.selectedTeam];
  if (team.gameOver) {
    setStatus(`${team.name} はゲームオーバー中です。リセットしてください。`);
    return;
  }

  saveHistory('スコア入力');

  const isAdd = state.mode === 'add';
  const delta = isAdd ? value : -value;

  let nextScore = team.score + delta;
  if (nextScore < 0) nextScore = 0;
  team.score = nextScore;

  if (isAdd) {
    if (value === 0) {
      team.zeroStreak += 1;
      setStatus(`${team.name} が0点: ${team.zeroStreak}/3`);
    } else {
      team.zeroStreak = 0;
      setStatus(`${team.name} に +${value} 点`);
    }
  } else {
    team.zeroStreak = 0;
    setStatus(`${team.name} から ${value} 点減算`);
  }

  if (team.score > state.target) {
    const penaltyScore = Math.max(
      0,
      Math.min(state.overshootScore, state.target - 1),
    );
    team.score = penaltyScore;
    team.zeroStreak = 0;
    setStatus(
      `${team.name} は目標点超過のため${penaltyScore}点へリセット`,
    );
  }

  if (team.score === state.target) {
    team.sets += 1;
    setStatus(`${team.name} が${state.target}点に到達しセット+1`);
    setReset({ silent: true, skipHistory: true });
    updateUI();
    return;
  }

  if (team.zeroStreak >= 3) {
    team.gameOver = true;
    setStatus(`${team.name} は0点3連続でゲームオーバー`);
  }

  updateUI();
}

function setReset(options = {}) {
  const { silent = false, skipHistory = false } = options;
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
  });
  setStatus('ゲームをリセットしました');
  updateUI();
}

function undo() {
  const snapshot = state.history.pop();
  if (!snapshot) {
    setStatus('戻す操作はありません');
    return;
  }
  state.teams = snapshot.teams.map((team) => ({ ...team }));
  setStatus('直前の操作を取り消しました');
  updateUI();
}

function saveHistory(label) {
  const snapshot = {
    label,
    teams: state.teams.map((team) => ({ ...team })),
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

function selectTeam(index) {
  if (Number.isNaN(index)) return;
  state.selectedTeam = Math.min(Math.max(index, 0), state.teams.length - 1);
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
      setReset({ silent: true, skipHistory: true });
      setStatus(`${state.teams[idx].name} のセット数が +1 されました`);
      updateUI();
    });
  });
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
