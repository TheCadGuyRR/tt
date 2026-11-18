import { FORMATIONS, TEAMS, TURFS, getTeam } from './teams.js';

const escapeHTML = (value) => String(value).replace(/[&<>"']/g, (char) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[char]));

export class GameUI {
  constructor({ overlay, scoreboard, toast, pauseButton, hint }) {
    this.overlay = overlay;
    this.scoreboard = scoreboard;
    this.toast = toast;
    this.pauseButton = pauseButton;
    this.hint = hint;
    this.config = { team: 'red', opponent: 'yellow', formation: '4-4-2', customSplit: '4-4-2', turf: 'classic', length: 3, players: 11 };
    this.callbacks = {};
    this.screen = 'menu';
    this.toastTimer = null;
    this.bindStaticControls();
  }

  bindStaticControls() {
    this.pauseButton.addEventListener('click', () => this.callbacks.onPause?.());
    this.overlay.addEventListener('click', (event) => {
      const button = event.target.closest('[data-action]');
      if (!button) return;
      const action = button.dataset.action;
      if (action === 'quick') this.showSetup('quick');
      if (action === 'duel') this.callbacks.onStart?.({ ...this.config, mode: '1v1', length: 2 });
      if (action === 'practice') this.callbacks.onStart?.({ ...this.config, mode: 'practice' });
      if (action === 'tournament') this.beginTournament();
      if (action === 'customize') this.showCustomize();
      if (action === 'back') this.showMenu();
      if (action === 'start-match') this.startConfiguredMatch();
      if (action === 'resume') this.hideOverlay();
      if (action === 'quit') this.callbacks.onQuit?.();
      if (action === 'continue-tournament') this.continueTournament();
      if (action === 'new-tournament') this.beginTournament();
      if (action === 'home') this.showMenu();
      if (action === 'select-team') {
        this.selectCustomizationTeam(button.dataset.team);
        this.showCustomize();
      }
      if (action === 'export-teams') this.exportTeamData();
    });
    this.overlay.addEventListener('change', (event) => {
      const field = event.target.dataset.field;
      if (field) {
        this.config[field] = event.target.value;
        if (this.screen === 'customize') this.applyTeamField(field, event.target.value);
      }
      if (field === 'team' && this.screen === 'setup') {
        if (this.config.team === this.config.opponent) {
          this.config.opponent = TEAMS.find((team) => team.id !== this.config.team).id;
        }
        this.showSetup();
      }
      if (field === 'formation' && this.screen === 'customize') {
        getTeam(this.config.team).formation = this.formationValue();
        this.showCustomize();
      }
      if (field === 'formation' && this.screen === 'setup') this.showSetup();
      if (this.screen === 'customize' && field !== 'customSplit') this.showCustomize();
    });
    this.overlay.addEventListener('input', (event) => {
      const field = event.target.dataset.field;
      if (field) {
        this.config[field] = event.target.value;
        if (this.screen === 'customize') this.applyTeamField(field, event.target.value);
        if (field === 'customSplit') {
          if (this.customFormation()) getTeam(this.config.team).formation = this.config.customSplit;
          const startButton = this.overlay.querySelector('[data-action="start-match"]');
          if (startButton) startButton.disabled = !this.customFormation();
        }
      }
    });
  }

  showMenu() {
    this.screen = 'menu';
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `
      <div class="menu-card home-card">
        <div class="eyebrow"><span class="live-dot"></span> THE BEAUTIFUL GAME, YOUR WAY</div>
        <h1>Find your<br><em>touchline.</em></h1>
        <p class="lead">Build an attack. Bend a shot. Make the moment yours.</p>
        <div class="mode-grid">
          <button class="mode-card featured" data-action="quick"><span class="mode-icon">↗</span><strong>Quick game</strong><small>Pick your sides and kick off</small><span class="card-arrow">→</span></button>
          <button class="mode-card" data-action="duel"><span class="mode-icon">1v1</span><strong>One on one</strong><small>Just you, a rival and the keeper</small><span class="card-arrow">→</span></button>
          <button class="mode-card" data-action="tournament"><span class="mode-icon">♜</span><strong>Tournament</strong><small>Climb the table. Lift the cup.</small><span class="card-arrow">→</span></button>
          <button class="mode-card" data-action="customize"><span class="mode-icon">✳</span><strong>Team customization</strong><small>Edit club names, kits and formation</small><span class="card-arrow">→</span></button>
        </div>
        <div class="home-bottom"><span>TRAINING GROUND</span><button class="text-button" data-action="practice">Enter practice pitch <b>↗</b></button></div>
      </div>
      <div class="menu-aside"><div class="aside-badge">01 <span>— MATCH DAY</span></div><div class="aside-copy">A little space.<br>A killer pass.<br><em>Go make it count.</em></div><div class="aside-foot">NO DOWNLOADS · JUST PLAY</div></div>`;
  }

  showSetup(mode = 'quick') {
    this.screen = 'setup';
    this.overlay.classList.remove('hidden');
    const teamOptions = TEAMS.map((team) => `<option value="${team.id}" ${this.config.team === team.id ? 'selected' : ''}>${escapeHTML(team.name)}</option>`).join('');
    const opponentOptions = TEAMS.filter((team) => team.id !== this.config.team)
      .map((team) => `<option value="${team.id}" ${this.config.opponent === team.id ? 'selected' : ''}>${escapeHTML(team.name)}</option>`).join('');
    this.overlay.innerHTML = `
      <section class="setup-card">
        <button class="back-button" data-action="back">← BACK</button>
        <div class="eyebrow">MATCH CONFIGURATION</div><h2>Set the stage.</h2>
        <div class="setup-columns">
          <div class="form-column">
            <label>Your team<select data-field="team">${teamOptions}</select></label>
            <label>Opposition<select data-field="opponent">${opponentOptions}</select></label>
            <label>Formation<select data-field="formation">${this.formationOptions()}</select></label>
            ${this.config.formation === 'custom' ? `<label>Outfield split<input data-field="customSplit" value="${escapeHTML(this.config.customSplit)}" placeholder="4-4-2" aria-label="Custom formation split"></label><small class="form-note">Enter 2–4 line counts that total 10, such as 3-4-3.</small>` : ''}
            <label>Turf<select data-field="turf">${Object.entries(TURFS).map(([id, turf]) => `<option value="${id}" ${this.config.turf === id ? 'selected' : ''}>${turf.name}</option>`).join('')}</select></label>
            <div class="form-row">
              <label>Squad<select data-field="players"><option value="7" ${this.config.players === 7 ? 'selected' : ''}>7 a side</option><option value="11" ${this.config.players === 11 ? 'selected' : ''}>11 a side</option></select></label>
              <label>Match length<select data-field="length">${[2, 3, 5, 8, 10].map((n) => `<option value="${n}" ${Number(this.config.length) === n ? 'selected' : ''}>${n} min</option>`).join('')}</select></label>
            </div>
            <button class="primary-button wide" data-action="start-match" ${this.config.formation === 'custom' && !this.customFormation() ? 'disabled' : ''}>KICK OFF <span>↗</span></button>
          </div>
          <div class="setup-preview">
            ${this.renderMiniPitch()}
            <div class="preview-foot"><span><i class="swatch" style="background:${getTeam(this.config.team).primary}"></i>${escapeHTML(getTeam(this.config.team).short)}</span><span>${escapeHTML(this.config.formation)}</span></div>
          </div>
        </div>
      </section>`;
  }

  showCustomize() {
    this.screen = 'customize';
    this.overlay.classList.remove('hidden');
    const team = getTeam(this.config.team);
    this.overlay.innerHTML = `
      <section class="setup-card customize-card">
        <button class="back-button" data-action="back">← BACK</button>
        <div class="eyebrow">CLUB ROOM</div><h2>Make it yours.</h2>
        <div class="customize-columns">
          <div class="customize-controls">
            <div class="team-picker">${TEAMS.map((item) => `<button aria-label="${escapeHTML(item.name)}" title="${escapeHTML(item.name)}" class="team-chip ${this.config.team === item.id ? 'active' : ''}" style="--team:${item.primary}" data-action="select-team" data-team="${item.id}"></button>`).join('')}</div>
            <div class="selected-club"><span class="crest" style="--team:${team.primary}">${team.short.slice(0, 1)}</span><div><b>${escapeHTML(team.name)}</b><small>HOME KIT · AWAY KIT · GK KIT</small></div></div>
            <label>Team name <input type="text" maxlength="40" data-field="teamName" value="${escapeHTML(team.name)}"></label>
            <label>Primary kit color <input type="color" data-field="teamColor" value="${team.primary}"></label>
            <label>Secondary kit color <input type="color" data-field="secondaryColor" value="${team.secondary}"></label>
            <label>Jersey design<select data-field="kitStyle">${['solid', 'stripes', 'hoops'].map((style) => `<option value="${style}" ${team.kitStyle === style ? 'selected' : ''}>${style[0].toUpperCase()}${style.slice(1)}</option>`).join('')}</select></label>
            <label>Formation<select data-field="formation">${this.formationOptions()}</select></label>
            ${this.config.formation === 'custom' ? `<label>Outfield split<input data-field="customSplit" value="${escapeHTML(this.config.customSplit)}" placeholder="4-4-2" aria-label="Custom formation split"></label><small class="form-note">Enter 2–4 line counts that total 10, such as 3-4-3.</small>` : ''}
            <p class="form-note">Your formation places all 10 outfield players in tactical anchor zones. Players adjust their shape as play moves.</p>
            <button class="primary-button wide" data-action="quick">USE THIS TEAM <span>↗</span></button>
            <button class="secondary-button wide" data-action="export-teams">EXPORT TEAM DATA TO MARKDOWN <span>↓</span></button>
          </div>
          <div class="setup-preview">${this.renderMiniPitch()}<div class="preview-foot"><span>${escapeHTML(team.name)}</span><span>${escapeHTML(this.config.formation)}</span></div></div>
        </div>
      </section>`;
  }

  renderMiniPitch() {
    const lines = this.config.formation === 'custom' ? this.customFormation() || [4, 4, 2] : FORMATIONS[this.config.formation] || [4, 4, 2];
    const dots = [];
    lines.forEach((count, row) => {
      for (let i = 0; i < count; i += 1) {
        dots.push(`<i style="left:${18 + row * (64 / Math.max(1, lines.length - 1))}%;top:${14 + (i + 1) * 72 / (count + 1)}%"></i>`);
      }
    });
    return `<div class="mini-pitch"><div class="mini-midline"></div><div class="mini-circle"></div><div class="mini-box left"></div><div class="mini-box right"></div><b class="mini-gk left-gk"></b><b class="mini-gk right-gk"></b><div class="mini-dots" style="--team:${getTeam(this.config.team).primary}">${dots.join('')}</div></div>`;
  }

  startConfiguredMatch() {
    const formation = this.getFormation();
    if (!formation) return;
    getTeam(this.config.team).formation = this.formationValue();
    this.callbacks.onStart?.({ ...this.config, formation, mode: 'quick' });
  }

  selectCustomizationTeam(id) {
    this.config.team = id;
    const formation = getTeam(id).formation || '4-4-2';
    if (FORMATIONS[formation]) {
      this.config.formation = formation;
    } else {
      this.config.formation = 'custom';
      this.config.customSplit = formation;
    }
  }

  formationValue() {
    return this.config.formation === 'custom' ? this.config.customSplit : this.config.formation;
  }

  applyTeamField(field, value) {
    const team = getTeam(this.config.team);
    if (field === 'teamName') {
      const name = value.trim().slice(0, 40);
      if (!name) return;
      team.name = name;
      team.short = name.toUpperCase().replace(/[^A-Z0-9 ]/g, '').slice(0, 10).trim() || team.id.toUpperCase();
    } else if (field === 'teamColor') {
      team.primary = value;
    } else if (field === 'secondaryColor') {
      team.secondary = value;
    } else if (field === 'kitStyle' && ['solid', 'stripes', 'hoops'].includes(value)) {
      team.kitStyle = value;
    }
  }

  buildTeamMarkdown() {
    const safeCell = (value) => String(value).replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ');
    const lines = [
      '# Touchline Team Customization',
      '',
      `Exported: ${new Date().toISOString()}`,
      '',
    ];
    for (const team of TEAMS) {
      const split = (team.formation || '4-4-2').split('-').map(Number);
      const validSplit = split.length >= 2 && split.length <= 4 && split.every((n) => Number.isInteger(n) && n > 0) && split.reduce((a, b) => a + b, 0) === 10;
      const formation = validSplit ? split : [4, 4, 2];
      let shirt = 2;
      lines.push(
        `## ${safeCell(team.name)}`,
        '',
        '| Detail | Value |',
        '| --- | --- |',
        `| Team ID | ${team.id} |`,
        `| Primary color | ${team.primary} |`,
        `| Secondary color | ${team.secondary} |`,
        `| Goalkeeper color | ${team.keeper} |`,
        `| Jersey design | ${team.kitStyle} |`,
        `| Formation | ${formation.join('-')} |`,
        `| Squad rating | ${team.rating}/100 |`,
        `| Attack | ${team.attack}/100 |`,
        `| Defense | ${team.defense}/100 |`,
        '',
        '### Squad',
        '',
        '- #1 Goalkeeper',
      );
      formation.forEach((count, index) => {
        const players = Array.from({ length: count }, () => `#${shirt++}`).join(', ');
        lines.push(`- Line ${index + 1} (${count}): ${players}`);
      });
      lines.push('');
    }
    return `${lines.join('\n')}\n`;
  }

  exportTeamData() {
    const markdown = this.buildTeamMarkdown();
    const blob = new Blob([markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'touchline-team-data.md';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
    this.callbacks.onToast?.('TEAM DATA EXPORTED');
  }

  formationOptions() {
    return `${Object.keys(FORMATIONS).map((value) => `<option value="${value}" ${this.config.formation === value ? 'selected' : ''}>${value}</option>`).join('')}<option value="custom" ${this.config.formation === 'custom' ? 'selected' : ''}>Custom split</option>`;
  }

  customFormation() {
    const values = this.config.customSplit.split('-').map((value) => Number(value));
    if (values.length < 2 || values.length > 4 || values.some((value) => !Number.isInteger(value) || value < 1 || value > 8) || values.reduce((sum, value) => sum + value, 0) !== 10) return null;
    return values;
  }

  getFormation() {
    return this.config.formation === 'custom' ? this.customFormation() : this.config.formation;
  }

  beginTournament() {
    this.tournament = {
      team: this.config.team,
      opponents: TEAMS.filter((team) => team.id !== this.config.team).map((team) => team.id),
      index: 0,
      table: Object.fromEntries(TEAMS.map((team) => [team.id, { pts: 0, gf: 0, ga: 0, played: 0 }])),
      final: false,
      simulated: false,
    };
    this.startTournamentMatch();
  }

  startTournamentMatch() {
    const tournament = this.tournament;
    const opponent = tournament.final ? tournament.finalOpponent : tournament.opponents[tournament.index];
    this.callbacks.onStart?.({
      ...this.config, mode: 'tournament', team: tournament.team,
      opponent, length: 2, players: 7, formation: this.getFormation() || '4-4-2',
      tournamentStage: tournament.final ? 'FINAL' : `LEAGUE · ${tournament.index + 1}/4`,
    });
  }

  onMatchEnd(result, config) {
    if (config.mode === 'tournament' && this.tournament) {
      this.recordTournamentResult(result, config);
      this.showTournamentResult(result);
      return;
    }
    this.showFullTime(result, config);
  }

  recordTournamentResult({ score }, config) {
    const tournament = this.tournament;
    this.addTournamentFixture(config.team, config.opponent, score);
    if (tournament.final) {
      tournament.champion = score[0] >= score[1] ? config.team : config.opponent;
      tournament.complete = true;
      return;
    }
    tournament.index += 1;
    if (tournament.index >= tournament.opponents.length) {
      const otherTeams = TEAMS.map((team) => team.id).filter((id) => id !== tournament.team);
      for (let i = 0; i < otherTeams.length; i += 1) {
        for (let j = i + 1; j < otherTeams.length; j += 1) {
          const home = getTeam(otherTeams[i]);
          const away = getTeam(otherTeams[j]);
          const homeGoals = Math.max(0, Math.round(Math.random() * 2 + (home.rating - away.rating) / 35));
          const awayGoals = Math.max(0, Math.round(Math.random() * 2 + (away.rating - home.rating) / 35));
          this.addTournamentFixture(home.id, away.id, [homeGoals, awayGoals]);
        }
      }
      tournament.simulated = true;
      const ranked = Object.entries(tournament.table).sort((a, b) =>
        b[1].pts - a[1].pts || (b[1].gf - b[1].ga) - (a[1].gf - a[1].ga));
      tournament.ranked = ranked;
      const finalists = ranked.slice(0, 2).map(([id]) => id);
      if (finalists.includes(tournament.team)) {
        tournament.final = true;
        tournament.finalOpponent = finalists.find((id) => id !== tournament.team);
      } else {
        tournament.champion = finalists[0];
        tournament.complete = true;
      }
    }
  }

  addTournamentFixture(homeId, awayId, score) {
    const home = this.tournament.table[homeId];
    const away = this.tournament.table[awayId];
    home.played += 1;
    away.played += 1;
    home.gf += score[0];
    home.ga += score[1];
    away.gf += score[1];
    away.ga += score[0];
    if (score[0] > score[1]) home.pts += 3;
    else if (score[0] < score[1]) away.pts += 3;
    else { home.pts += 1; away.pts += 1; }
  }

  showTournamentResult(result) {
    const tournament = this.tournament;
    const complete = tournament.complete;
    const champion = getTeam(tournament.champion || tournament.team);
    const table = tournament.ranked || Object.entries(tournament.table).sort((a, b) => b[1].pts - a[1].pts);
    this.screen = 'tournament-result';
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `
      <section class="result-card">
        <div class="eyebrow">${complete ? 'TOURNAMENT COMPLETE' : tournament.final ? 'FINAL · FULL TIME' : 'MATCH COMPLETE'}</div>
        <div class="result-score">${result.score[0]} <span>—</span> ${result.score[1]}</div>
        <h2>${complete ? `<em>${escapeHTML(champion.name)}</em> lift the cup.` : tournament.final ? 'The final whistle.' : 'The table is taking shape.'}</h2>
        <div class="standings">${table.map(([id, row], index) => `<div class="standing ${id === tournament.team ? 'you' : ''}"><b>${index + 1}</b><span><i class="swatch" style="background:${getTeam(id).primary}"></i>${escapeHTML(getTeam(id).name)}</span><small>${row.played || 0}P</small><strong>${row.pts} PTS</strong></div>`).join('')}</div>
        ${complete ? '<div class="trophy">♜</div>' : ''}
        <button class="primary-button wide" data-action="${complete ? 'new-tournament' : 'continue-tournament'}">${complete ? 'PLAY AGAIN' : tournament.final ? 'PLAY THE FINAL' : `NEXT MATCH · ${escapeHTML(getTeam(tournament.opponents[tournament.index]).short)}`} <span>↗</span></button>
        <button class="text-button centered" data-action="home">Back to home</button>
      </section>`;
  }

  continueTournament() {
    if (!this.tournament || this.tournament.complete) return;
    this.startTournamentMatch();
  }

  showFullTime(result, config) {
    this.screen = 'fulltime';
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `<section class="result-card"><div class="eyebrow">FULL TIME · ${escapeHTML(getTeam(config.team).short)} vs ${escapeHTML(getTeam(config.opponent).short)}</div><div class="result-score">${result.score[0]} <span>—</span> ${result.score[1]}</div><h2>The final whistle.</h2><p class="lead">A match worth remembering.</p><button class="primary-button wide" data-action="home">BACK TO HOME <span>↗</span></button></section>`;
  }

  showPause() {
    if (this.screen === 'menu' || this.screen === 'setup' || this.screen === 'customize') return;
    this.screen = 'pause';
    this.overlay.classList.remove('hidden');
    this.overlay.innerHTML = `<section class="pause-card"><div class="eyebrow">MATCH PAUSED</div><h2>Take a breath.</h2><p class="lead">The pitch will be right here.</p><button class="primary-button wide" data-action="resume">BACK TO MATCH <span>▶</span></button><button class="text-button centered" data-action="quit">Leave match</button></section>`;
  }

  hideOverlay() {
    this.overlay.classList.add('hidden');
    this.screen = 'playing';
  }

  startGame() {
    this.overlay.classList.add('hidden');
    this.screen = 'playing';
  }

  updateScoreboard(engine) {
    if (!engine || !engine.config.team) {
      this.scoreboard.innerHTML = '';
      this.scoreboard.classList.remove('visible');
      this.pauseButton.classList.remove('visible');
      this.hint.textContent = '';
      return;
    }
    const home = getTeam(engine.config.team);
    const away = getTeam(engine.config.opponent);
    const state = engine.celebration ? 'GOAL!' : engine.phase === 'fulltime' ? 'FULL TIME' : engine.elapsed >= engine.matchTime / 2 ? '2ND HALF' : '1ST HALF';
    this.scoreboard.classList.add('visible');
    this.pauseButton.classList.add('visible');
    const scoreboardHTML = `<span class="score-team home"><i style="--team:${home.primary}"></i>${escapeHTML(home.short)}</span><strong>${engine.score[0]} <small>—</small> ${engine.score[1]}</strong><span class="score-team away">${escapeHTML(away.short)}<i style="--team:${away.primary}"></i></span><span class="clock">${engine.mode === 'practice' ? 'TRAINING' : engine.getClock()}</span><span class="half-state">${state}</span>`;
    if (this.scoreboard.innerHTML !== scoreboardHTML) this.scoreboard.innerHTML = scoreboardHTML;
    this.hint.textContent = engine.mode === 'practice' ? 'PRACTICE PITCH  ·  R TO RESET BALL' : engine.config.tournamentStage || '';
  }

  showToast(message) {
    this.toast.textContent = message;
    this.toast.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.classList.remove('show'), 1500);
  }

  setCallbacks(callbacks) { this.callbacks = callbacks; }
}
