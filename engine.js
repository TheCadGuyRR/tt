import { createTeamPlayers, getTeam, TURFS } from './teams.js';
import { FootballAI } from './ai.js';

const W = 1100;
const H = 700;
const PITCH = { x: 100, y: 90, width: 900, height: 520 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const angleTo = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

export class GameEngine {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.keys = new Set();
    this.pointer = { x: W / 2, y: H / 2 };
    this.charge = null;
    this.config = {};
    this.mode = 'quick';
    this.turf = TURFS.classic;
    this.phase = 'menu';
    this.elapsed = 0;
    this.visualTime = 0;
    this.celebration = null;
    this.kickoffContest = 0;
    this.halfTimeShown = false;
    this.restartTimer = 0;
    this.matchTime = 180;
    this.score = [0, 0];
    this.players = [];
    this.owner = null;
    this.ball = { x: W / 2, y: H / 2, vx: 0, vy: 0, spin: 0, height: 0, vz: 0, bounce: 0 };
    this.selected = null;
    this.lastTouchPlayer = null;
    this.referee = { x: W / 2, y: H / 2 + 35, facing: 0 };
    this.crowd = Array.from({ length: 720 }, (_, index) => {
      const edge = index % 4;
      const horizontal = edge < 2;
      return {
        x: horizontal ? 20 + Math.random() * (W - 40) : edge === 2 ? 18 + Math.random() * 28 : W - 46 + Math.random() * 28,
        y: horizontal ? edge === 0 ? 20 + Math.random() * 52 : 628 + Math.random() * 50 : 78 + Math.random() * 548,
        color: index % 2 ? getTeam('yellow').primary : getTeam('red').primary,
        phase: Math.random() * Math.PI * 2,
        size: 1 + Math.random() * 1.6,
      };
    });
    this.ai = new FootballAI(this);
    this.bindInput();
  }

  get world() { return { width: W, height: H }; }
  get pitch() { return PITCH; }

  bindInput() {
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
    this.canvas.addEventListener('pointermove', (event) => {
      const rect = this.canvas.getBoundingClientRect();
      this.pointer = {
        x: ((event.clientX - rect.left) / rect.width) * W,
        y: ((event.clientY - rect.top) / rect.height) * H,
      };
    });
    this.canvas.addEventListener('pointerdown', (event) => {
      if (this.phase !== 'playing') return;
      event.preventDefault();
      this.canvas.setPointerCapture?.(event.pointerId);
      this.charge = { button: event.button, started: performance.now() };
    });
    this.canvas.addEventListener('pointerup', (event) => {
      if (!this.charge || this.phase !== 'playing') return;
      event.preventDefault();
      const power = clamp((performance.now() - this.charge.started) / 1150, 0.1, 1);
      const button = this.charge.button;
      this.charge = null;
      if (button === 0) this.owner ? this.pass(this.owner, this.pointer, power) : this.tryTackle(this.selected, false);
      if (button === 2) this.owner ? this.shoot(this.owner, this.pointer, power) : this.tryTackle(this.selected, true);
    });
    window.addEventListener('keydown', (event) => {
      const key = event.key.toLowerCase();
      if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) event.preventDefault();
      this.keys.add(key);
      if (event.repeat) return;
      if (key === 'escape' || key === 'p') this.callbacks.onPause?.();
      if (key === 'q' && this.phase === 'playing') this.selectNearest();
      if (key === 'e' && this.phase === 'playing') this.owner ? this.skillMove() : this.teamPress();
      if (key === 'x' && this.phase === 'playing') this.owner === this.selected ? this.rainbowFlick() : this.juke();
      if (key === 'r' && this.mode === 'practice') this.resetBall();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.key.toLowerCase()));
  }

  start(config = {}) {
    this.config = { ...config };
    this.mode = config.mode || 'quick';
    this.turf = TURFS[config.turf] || TURFS.classic;
    this.players = [];
    this.score = [0, 0];
    this.elapsed = 0;
    this.halfTimeShown = false;
    this.restartTimer = 0;
    this.matchTime = (Number(config.length) || (this.mode === '1v1' ? 2 : 3)) * 60;
    this.phase = 'playing';
    this.crowdBurst = 0;
    this.celebration = null;
    this.lastTouchPlayer = null;
    const side0 = getTeam(config.team || 'red');
    const side1 = getTeam(config.opponent || 'yellow');
    this.crowd.forEach((dot, index) => { dot.color = index % 2 ? side1.primary : side0.primary; });
    let count = config.players || 11;
    if (this.mode === '1v1') count = 2;
    if (this.mode === 'practice') count = 2;
    const field = { width: PITCH.width, height: PITCH.height };
    const home = createTeamPlayers(side0, 0, config.formation || '4-4-2', count, field);
    const away = createTeamPlayers(side1, 1, config.opponentFormation || '4-4-2', count, field);
    for (const player of [...home, ...away]) {
      player.x += PITCH.x;
      player.y += PITCH.y;
      player.homeX += PITCH.x;
      player.homeY += PITCH.y;
      player.vx = 0;
      player.vy = 0;
      this.players.push(player);
    }
    if (this.mode === '1v1') {
      this.players = this.players.filter((player) => player.keeper || player.number === 2);
      for (const player of this.players) {
        if (!player.keeper) {
          player.x = player.side === 0 ? PITCH.x + 330 : PITCH.x + PITCH.width - 330;
          player.y = PITCH.y + PITCH.height / 2;
          player.homeX = player.x;
          player.homeY = player.y;
        }
      }
    }
    if (this.mode === 'practice') {
      this.players = this.players.filter((player) => (player.side === 0 && !player.keeper) || (player.side === 1 && player.keeper));
      const striker = this.players.find((player) => player.side === 0);
      striker.x = PITCH.x + 250;
      striker.y = PITCH.y + PITCH.height / 2;
      striker.homeX = striker.x;
      striker.homeY = striker.y;
    }
    this.selected = this.players.find((player) => player.side === 0 && !player.keeper) || null;
    if (this.selected) this.selected.selected = true;
    this.resetBall(this.mode === 'practice' ? this.selected : null);
    this.callbacks.onStart?.(this);
  }

  update(dt) {
    dt = Math.min(dt, 0.04);
    if (this.phase !== 'playing') return;
    this.visualTime += dt;
    if (this.celebration) {
      this.updateCelebration(dt);
      return;
    }
    this.elapsed += dt;
    if (this.mode !== 'practice') {
      if (this.elapsed >= this.matchTime) {
        this.phase = 'fulltime';
        this.callbacks.onMatchEnd?.({ score: [...this.score], config: this.config });
        return;
      }
      if (this.elapsed >= this.matchTime / 2 && !this.halfTimeShown) {
        this.halfTimeShown = true;
        this.notify('HALF-TIME');
      }
    }
    if (this.crowdBurst > 0) this.crowdBurst = Math.max(0, this.crowdBurst - dt);
    for (const player of this.players) {
      player.cooldown = Math.max(0, player.cooldown - dt);
      if (player.actionTime > 0) {
        player.actionTime = Math.max(0, player.actionTime - dt);
        if (!player.actionTime) player.action = '';
      }
    }
    this.updateControlled(dt);
    this.ai.update(dt);
    this.updateTackleWarnings(dt);
    this.updateBall(dt);
    if (this.celebration) return;
    this.checkContacts();
    this.keepPlayersSeparated();
    this.updateReferee(dt);
  }

  updateControlled(dt) {
    const player = this.selected;
    if (!player) return;
    const left = this.keys.has('a') || this.keys.has('arrowleft');
    const right = this.keys.has('d') || this.keys.has('arrowright');
    const up = this.keys.has('w') || this.keys.has('arrowup');
    const down = this.keys.has('s') || this.keys.has('arrowdown');
    let dx = Number(right) - Number(left);
    let dy = Number(down) - Number(up);
    const length = Math.hypot(dx, dy);
    const sprinting = this.keys.has('shift') && length > 0 && player.stamina > 0.02;
    const speed = 145 * (sprinting ? 1.52 : 1) * (player.stamina < 0.12 ? 0.77 : 1);
    if (length) {
      dx /= length;
      dy /= length;
      player.x += dx * speed * dt;
      player.y += dy * speed * dt;
      player.facing = Math.atan2(dy, dx);
      player.vx = dx * speed;
      player.vy = dy * speed;
    } else {
      player.vx *= 0.72;
      player.vy *= 0.72;
    }
    player.stamina = clamp(player.stamina + (sprinting ? -dt * 0.24 : dt * 0.13), 0, 1);
    this.keepPlayerInBounds(player);
  }

  updateBall(dt) {
    const ball = this.ball;
    if (this.owner) {
      const player = this.owner;
      if (player.keeper) {
        this.keeperCatch(player);
        return;
      }
      const aim = player.selected ? angleTo(player, this.pointer) : player.facing;
      const carryDistance = player.action === 'skill' ? 27 : 15;
      ball.x = player.x + Math.cos(aim) * carryDistance;
      ball.y = player.y + Math.sin(aim) * carryDistance;
      ball.height = 0;
      ball.vz = 0;
      ball.vx = player.vx || 0;
      ball.vy = player.vy || 0;
      return;
    }
    ball.vx += -ball.vy * ball.spin * dt * 0.0007;
    ball.vy += ball.vx * ball.spin * dt * 0.0007;
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    if (ball.height > 0 || ball.vz > 0) {
      ball.height = Math.max(0, ball.height + ball.vz * dt);
      ball.vz -= 760 * dt;
      if (ball.height === 0 && ball.vz < 0) ball.vz = 0;
    }
    const friction = Math.pow(0.985, dt * 60);
    ball.vx *= friction;
    ball.vy *= friction;
    ball.spin *= Math.pow(0.985, dt * 60);
    if (Math.hypot(ball.vx, ball.vy) < 4) {
      ball.vx = 0;
      ball.vy = 0;
    }
    if (ball.y < PITCH.y + 8 || ball.y > PITCH.y + PITCH.height - 8) {
      ball.y = clamp(ball.y, PITCH.y + 8, PITCH.y + PITCH.height - 8);
      ball.vy *= -0.72;
      this.boundaryRestart('touchline');
      return;
    }
    const goalMouth = Math.abs(ball.y - (PITCH.y + PITCH.height / 2)) < 62;
    if (ball.x < PITCH.x - 8 || ball.x > PITCH.x + PITCH.width + 8) {
      if (goalMouth && ball.x < PITCH.x - 8) {
        this.scoreGoal(1);
      } else if (goalMouth && ball.x > PITCH.x + PITCH.width + 8) {
        this.scoreGoal(0);
      } else {
        ball.x = clamp(ball.x, PITCH.x - 7, PITCH.x + PITCH.width + 7);
        ball.vx *= -0.72;
        this.boundaryRestart('endline');
      }
      return;
    }
    for (const side of [0, 1]) {
      const goalX = side === 0 ? PITCH.x - 13 : PITCH.x + PITCH.width + 13;
      const goalY = PITCH.y + PITCH.height / 2;
      if (Math.abs(ball.x - goalX) < 9 && Math.abs(ball.y - goalY) < 66) {
        ball.vx *= -0.76;
        ball.x += side === 0 ? 8 : -8;
        if (Math.abs(ball.y - (goalY - 62)) < 9 || Math.abs(ball.y - (goalY + 62)) < 9) ball.vy *= -0.76;
      }
    }
  }

  checkContacts() {
    if (!this.owner && this.ball.height < 12 && Math.hypot(this.ball.vx, this.ball.vy) < 650) {
      const nearest = this.players.filter((player) => !player.keeper || dist(player, this.ball) < 48)
        .map((player) => ({ player, gap: dist(player, this.ball) }))
        .filter((entry) => entry.gap < (entry.player.keeper ? 30 : 21))
        .sort((a, b) => a.gap - b.gap)[0];
      if (nearest) {
        if (nearest.player.keeper) this.keeperCatch(nearest.player);
        else {
          this.owner = nearest.player;
          this.lastTouchPlayer = nearest.player;
          this.lastTouchSide = nearest.player.side;
          this.ball.vx = 0;
          this.ball.vy = 0;
          if (nearest.player.side === 0) this.select(nearest.player);
        }
      }
    }
  }

  keepPlayersSeparated() {
    for (let i = 0; i < this.players.length; i += 1) {
      const a = this.players[i];
      for (let j = i + 1; j < this.players.length; j += 1) {
        const b = this.players[j];
        const gap = dist(a, b);
        if (gap > 0 && gap < 18) {
          const force = (18 - gap) * 0.5;
          const angle = angleTo(a, b);
          a.x -= Math.cos(angle) * force;
          a.y -= Math.sin(angle) * force;
          b.x += Math.cos(angle) * force;
          b.y += Math.sin(angle) * force;
        }
      }
    }
  }

  keepPlayerInBounds(player) {
    const minX = player.keeper ? PITCH.x + 14 : PITCH.x + 13;
    const maxX = player.keeper ? PITCH.x + PITCH.width - 14 : PITCH.x + PITCH.width - 13;
    player.x = clamp(player.x, minX, maxX);
    player.y = clamp(player.y, PITCH.y + 13, PITCH.y + PITCH.height - 13);
  }

  pass(player, target, power) {
    if (this.owner !== player) return;
    const direction = angleTo(player, target);
    const receiver = this.bestPassTarget(player, target, direction);
    let aim = direction;
    if (receiver && this.inAimCone(player, receiver, direction)) aim = angleTo(player, receiver);
    const speed = 300 + power * 360;
    this.launchBall(player, aim, speed, power * 0.08);
    this.notify(power > 0.72 ? 'Driven pass' : 'Pass');
  }

  shoot(player, target, power) {
    if (this.owner !== player) return;
    const direction = angleTo(player, target);
    const movementAngle = Math.atan2(player.vy || 0, player.vx || 1);
    const perpendicular = Math.sin(movementAngle - direction);
    this.launchBall(player, direction, 420 + power * 430, perpendicular * 0.42);
    this.ball.height = 0;
    this.ball.vz = 95 + power * 55;
    this.notify(`SHOT  ${Math.round((420 + power * 430) / 10)} km/h`);
  }

  launchBall(player, angle, speed, spin) {
    this.lastTouchSide = player.side;
    this.lastTouchPlayer = player;
    this.owner = null;
    this.ball.x = player.x + Math.cos(angle) * 20;
    this.ball.y = player.y + Math.sin(angle) * 20;
    this.ball.vx = Math.cos(angle) * speed;
    this.ball.vy = Math.sin(angle) * speed;
    this.ball.spin = spin;
    this.ball.height = 0;
    this.ball.vz = 0;
  }

  aiPass(player, teammate, power) { this.launchBall(player, angleTo(player, teammate), 360 + power * 230, 0.025); }
  aiShoot(player, target, power) {
    const variation = (Math.random() - 0.5) * 0.2;
    this.launchBall(player, angleTo(player, target) + variation, 510 + power * 270, 0);
  }

  bestPassTarget(player, target, preferredAngle = angleTo(player, target)) {
    const teammates = this.players.filter((other) => other.side === player.side && other !== player && !other.keeper);
    let best = null;
    let bestScore = -Infinity;
    for (const teammate of teammates) {
      const angle = angleTo(player, teammate);
      let difference = Math.abs(angle - preferredAngle);
      difference = Math.min(difference, Math.PI * 2 - difference);
      if (difference > 0.9) continue;
      const progress = (teammate.x - player.x) * (player.side === 0 ? 1 : -1);
      const obstruction = this.players.filter((opponent) => opponent.side !== player.side)
        .some((opponent) => this.pointSegmentDistance(opponent, player, teammate) < 20);
      const score = Math.cos(difference) * 90 + progress * 0.16 - dist(player, teammate) * 0.025 - (obstruction ? 95 : 0);
      if (score > bestScore) { bestScore = score; best = teammate; }
    }
    return best;
  }

  inAimCone(player, teammate, direction) {
    let difference = Math.abs(angleTo(player, teammate) - direction);
    difference = Math.min(difference, Math.PI * 2 - difference);
    return difference < 0.24;
  }

  hasClearShot(player, goal) {
    return !this.players.some((opponent) => opponent.side !== player.side && this.pointSegmentDistance(opponent, player, goal) < 25);
  }

  pointSegmentDistance(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const lengthSq = dx * dx + dy * dy || 1;
    const t = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSq, 0, 1);
    return Math.hypot(point.x - start.x - t * dx, point.y - start.y - t * dy);
  }

  tryTackle(player, slide) {
    if (!player || player.keeper || this.owner?.side === player.side || player.cooldown > 0 || player.pendingTackle) return;
    player.pendingTackle = { slide, angle: player.side === 0 ? angleTo(player, this.pointer) : angleTo(player, this.owner || this.ball), time: 1 };
    player.action = 'tackle-warning';
  }

  updateTackleWarnings(dt) {
    for (const player of this.players) {
      if (!player.pendingTackle) continue;
      if (this.owner?.side === player.side) {
        player.pendingTackle = null;
        if (player.action === 'tackle-warning') player.action = '';
        continue;
      }
      player.pendingTackle.time = Math.max(0, player.pendingTackle.time - dt);
      if (player.pendingTackle.time === 0) {
        const { slide, angle } = player.pendingTackle;
        player.pendingTackle = null;
        this.resolveTackle(player, slide, angle);
      }
    }
  }

  resolveTackle(player, slide, angle) {
    const distance = slide ? 82 : 48;
    const target = { x: player.x + Math.cos(angle) * distance, y: player.y + Math.sin(angle) * distance };
    player.x = target.x;
    player.y = target.y;
    player.facing = angle;
    player.action = slide ? 'slide' : 'tackle';
    player.actionTime = slide ? 0.44 : 0.22;
    player.cooldown = slide ? 0.9 : 0.55;
    this.keepPlayerInBounds(player);
    const opponent = this.players.filter((other) => other.side !== player.side && !other.keeper)
      .sort((a, b) => dist(player, a) - dist(player, b))[0];
    if (dist(player, this.ball) < (slide ? 42 : 29)) {
      if (!opponent || dist(player, this.ball) < dist(player, opponent) + 2) {
        this.owner = player;
        this.ball.vx = this.ball.vy = 0;
        return;
      }
    }
    if (slide && opponent && dist(player, opponent) < 24) {
      this.foul(player, opponent);
    }
  }

  foul(tackler, victim) {
    const inBox = (player) => Math.abs(player.x - (player.side === 0 ? PITCH.x + 74 : PITCH.x + PITCH.width - 74)) < 120
      && Math.abs(player.y - (PITCH.y + PITCH.height / 2)) < 112;
    const penalty = inBox(victim);
    this.owner = null;
    this.ball.vx = this.ball.vy = 0;
    this.ball.x = penalty ? (victim.side === 0 ? PITCH.x + 73 : PITCH.x + PITCH.width - 73) : victim.x;
    this.ball.y = penalty ? PITCH.y + PITCH.height / 2 : victim.y;
    if (penalty) {
      victim.x = this.ball.x;
      victim.y = this.ball.y;
    }
    this.owner = victim;
    const approachAngle = Math.atan2(tackler.y - victim.y, tackler.x - victim.x);
    const redCard = Math.cos(approachAngle - victim.facing) < -0.55;
    tackler.action = 'card';
    tackler.actionTime = 1.1;
    this.notify(`WHISTLE · ${penalty ? 'PENALTY' : 'FREE KICK'} · ${redCard ? 'RED' : 'YELLOW'} CARD`);
    this.callbacks.onFoul?.({ penalty, redCard, tackler, victim });
  }

  tryKeeperClaim(keeper, attacker) {
    if (this.owner === attacker && dist(keeper, attacker) < 22) this.keeperCatch(keeper);
  }

  keeperCatch(keeper) {
    this.owner = null;
    keeper.action = 'gather';
    keeper.actionTime = 0.25;
    this.lastTouchPlayer = keeper;
    this.lastTouchSide = keeper.side;
    this.ball.x = PITCH.x + PITCH.width / 2;
    this.ball.y = PITCH.y + PITCH.height / 2;
    this.ball.height = 0;
    this.ball.vz = 0;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ball.spin = 0;
    this.notify('LOOSE BALL');
  }

  teamPress() {
    if (this.owner?.side === 0) return;
    const target = this.players.filter((player) => player.side === 0 && !player.keeper && player !== this.selected)
      .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
    if (target) {
      this.ai.commandPress(target);
      this.notify('TEAM PRESS');
    }
  }

  skillMove() {
    const player = this.selected;
    if (!player || this.owner !== player || player.cooldown > 0) return;
    const angle = angleTo(player, this.pointer);
    player.x += Math.cos(angle) * 48;
    player.y += Math.sin(angle) * 48;
    player.action = 'skill';
    player.actionTime = 0.42;
    player.cooldown = 1.1;
    player.stamina = clamp(player.stamina - 0.06, 0, 1);
    this.keepPlayerInBounds(player);
  }

  rainbowFlick() {
    const player = this.selected;
    if (!player || this.owner !== player || player.cooldown > 0) return;
    const angle = angleTo(player, this.pointer);
    const direction = { x: Math.cos(angle), y: Math.sin(angle) };
    const defenders = this.players.filter((other) => other.side !== player.side && !other.keeper)
      .map((other) => {
        const dx = other.x - player.x;
        const dy = other.y - player.y;
        const forward = dx * direction.x + dy * direction.y;
        const lateral = Math.abs(dx * direction.y - dy * direction.x);
        return { player: other, forward, lateral };
      })
      .filter((entry) => entry.forward > 12 && entry.forward < 105 && entry.lateral < 34)
      .sort((a, b) => a.forward - b.forward)[0];
    const distance = defenders ? clamp(defenders.forward + 42, 140, 220) : 168;
    const flightTime = 0.82;
    player.x += direction.x * 14;
    player.y += direction.y * 14;
    player.action = 'flick';
    player.actionTime = flightTime;
    player.cooldown = 1.15;
    player.stamina = clamp(player.stamina - 0.08, 0, 1);
    this.keepPlayerInBounds(player);
    this.owner = null;
    this.lastTouchSide = player.side;
    this.ball.x = player.x + direction.x * 17;
    this.ball.y = player.y + direction.y * 17;
    this.ball.vx = direction.x * (distance / flightTime);
    this.ball.vy = direction.y * (distance / flightTime);
    this.ball.height = 0;
    this.ball.vz = 315;
    this.ball.spin = 0.02;
    this.notify('RAINBOW FLICK');
  }

  juke() {
    const player = this.selected;
    if (!player || player.cooldown > 0) return;
    const angle = player === this.owner ? angleTo(player, this.pointer) : angleTo(player, this.ball);
    player.x += Math.cos(angle) * (player === this.owner ? 39 : 28);
    player.y += Math.sin(angle) * (player === this.owner ? 39 : 28);
    player.action = 'juke';
    player.actionTime = 0.25;
    player.cooldown = 0.65;
    this.keepPlayerInBounds(player);
  }

  selectNearest() {
    const candidate = this.players.filter((player) => player.side === 0 && !player.keeper)
      .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
    if (candidate) this.select(candidate);
  }

  select(player) {
    if (this.selected) this.selected.selected = false;
    this.selected = player;
    if (player) player.selected = true;
    this.callbacks.onSelection?.(player);
  }

  goalCenter(side) { return { x: side === 0 ? PITCH.x : PITCH.x + PITCH.width, y: PITCH.y + PITCH.height / 2 }; }

  scoreGoal(side) {
    this.score[side] += 1;
    this.owner = null;
    this.ball.vx = this.ball.vy = 0;
    this.ball.vz = 0;
    this.ball.height = 0;
    this.crowdBurst = 2.5;
    const scorer = this.lastTouchPlayer?.side === side
      ? this.lastTouchPlayer
      : this.players.filter((player) => player.side === side && !player.keeper)
        .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
    this.celebration = { side, scorer, time: 2 };
    if (scorer) {
      this.lastTouchPlayer = scorer;
    }
    for (const player of this.players) {
      player.pendingTackle = null;
      player.action = player.side === side ? 'celebrate' : 'mourn';
      player.actionTime = 2;
    }
    this.notify(`GOAL!  ${getTeam(side === 0 ? this.config.team : this.config.opponent).short}`);
    this.callbacks.onScore?.(this.score);
  }

  updateCelebration(dt) {
    const celebration = this.celebration;
    if (!celebration) return;
    celebration.time = Math.max(0, celebration.time - dt);
    this.crowdBurst = Math.max(0, this.crowdBurst - dt);
    const scorer = celebration.scorer;
    for (const player of this.players) {
      if (player.side === celebration.side && scorer) {
        const index = this.players.filter((item) => item.side === player.side).indexOf(player);
        const angle = index * 2.399;
        const radius = player === scorer ? 0 : 25 + (index % 3) * 8;
        const targetX = scorer.x + Math.cos(angle) * radius;
        const targetY = scorer.y + Math.sin(angle) * radius;
        const dx = targetX - player.x;
        const dy = targetY - player.y;
        const length = Math.hypot(dx, dy);
        if (length > 2) {
          const step = Math.min(length, 175 * dt);
          player.x += dx / length * step;
          player.y += dy / length * step;
          player.facing = Math.atan2(dy, dx);
        }
        player.celebrationPhase = (player.celebrationPhase || 0) + dt * 13;
      } else {
        const retreat = player.side === 0 ? -1 : 1;
        player.x = clamp(player.x + retreat * 13 * dt, PITCH.x + 13, PITCH.x + PITCH.width - 13);
        player.facing = player.side === 0 ? Math.PI : 0;
      }
    }
    if (scorer) {
      this.ball.x = scorer.x;
      this.ball.y = scorer.y - 20;
    }
    if (celebration.time === 0) this.resetAfterGoal();
  }

  resetAfterGoal() {
    for (const player of this.players) {
      player.x = player.homeX;
      player.y = player.homeY;
      player.vx = 0;
      player.vy = 0;
      player.action = '';
      player.actionTime = 0;
      player.pendingTackle = null;
      player.cooldown = Math.max(player.cooldown, 0.25);
      player.celebrationPhase = 0;
    }
    this.celebration = null;
    this.lastTouchPlayer = null;
    this.kickoffContest = 1.8;
    this.resetBall();
    this.notify('KICK OFF · CONTEST THE BALL');
  }

  updateReferee(dt) {
    const targetBall = this.owner || this.ball;
    const targetX = clamp(targetBall.x, PITCH.x + PITCH.width * 0.34, PITCH.x + PITCH.width * 0.66);
    const targetY = clamp(targetBall.y + 32, PITCH.y + 30, PITCH.y + PITCH.height - 30);
    this.referee.x += (targetX - this.referee.x) * Math.min(1, dt * 1.8);
    this.referee.y += (targetY - this.referee.y) * Math.min(1, dt * 1.8);
  }

  boundaryRestart(which) {
    if (this.restartTimer > 0) return;
    this.restartTimer = 0.5;
    let awardedSide = 1 - (this.lastTouchSide ?? 0);
    if (which === 'endline') {
      const defendingSide = this.ball.x < PITCH.x ? 0 : 1;
      const attackingSide = 1 - defendingSide;
      if (this.lastTouchSide === attackingSide) {
        awardedSide = attackingSide;
        this.notify('CORNER KICK');
        this.ball.x = defendingSide === 0 ? PITCH.x + 8 : PITCH.x + PITCH.width - 8;
        this.ball.y = this.ball.y < PITCH.y + PITCH.height / 2 ? PITCH.y + 8 : PITCH.y + PITCH.height - 8;
      } else {
        awardedSide = defendingSide;
        this.notify('GOAL KICK');
        this.ball.x = defendingSide === 0 ? PITCH.x + 90 : PITCH.x + PITCH.width - 90;
        this.ball.y = PITCH.y + PITCH.height / 2;
      }
    } else {
      this.notify('THROW-IN');
    }
    const taker = this.players.filter((player) => player.side === awardedSide && !player.keeper)
      .sort((a, b) => dist(a, this.ball) - dist(b, this.ball))[0];
    if (taker) {
      this.owner = taker;
      this.ball.x = taker.x;
      this.ball.y = taker.y;
      this.ball.vx = this.ball.vy = 0;
    }
    if (this.restartTimer) {
      setTimeout(() => { this.restartTimer = 0; }, 500);
    }
  }

  resetBall(owner = null) {
    this.owner = owner;
    this.ball = {
      x: owner ? owner.x + 17 : PITCH.x + PITCH.width / 2,
      y: owner ? owner.y : PITCH.y + PITCH.height / 2,
      vx: 0, vy: 0, spin: 0, height: 0, vz: 0, bounce: 0,
    };
  }

  notify(message) { this.callbacks.onToast?.(message); }

  draw() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, W, H);
    this.drawStadium(ctx);
    this.drawPitch(ctx);
    this.drawGoals(ctx);
    this.drawAim(ctx);
    this.drawPlayers(ctx);
    this.drawReferee(ctx);
    this.drawBall(ctx);
    this.drawPracticeFeedback(ctx);
  }

  drawStadium(ctx) {
    ctx.fillStyle = '#101b19';
    ctx.fillRect(0, 0, W, H);
    const gradient = ctx.createLinearGradient(0, 0, W, H);
    gradient.addColorStop(0, '#24312e');
    gradient.addColorStop(0.5, '#141d1b');
    gradient.addColorStop(1, '#28312a');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#34423b';
    ctx.fillRect(54, 68, 992, 570);
    ctx.fillStyle = '#1e2926';
    ctx.fillRect(68, 76, 964, 550);
    this.crowd.forEach((dot, index) => {
      const jump = this.crowdBurst > 0 ? Math.sin(this.visualTime * 28 + dot.phase) * 3.8 : Math.sin(this.visualTime * 2 + dot.phase) * 1.1;
      ctx.globalAlpha = 0.72 + 0.24 * Math.sin(this.visualTime * 1.3 + dot.phase);
      ctx.fillStyle = dot.color;
      ctx.beginPath();
      ctx.arc(dot.x, dot.y - jump, dot.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,255,255,.36)';
    ctx.font = '700 10px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('TOUCHLINE STADIUM  ·  28,400', W / 2, 34);
    ctx.strokeStyle = '#4c5a50';
    ctx.lineWidth = 3;
    ctx.strokeRect(54, 68, 992, 570);
    ctx.strokeStyle = 'rgba(255,255,255,.06)';
    for (let i = 0; i < 9; i += 1) {
      ctx.beginPath();
      ctx.moveTo(60, 75 + i * 7);
      ctx.lineTo(1040, 75 + i * 7);
      ctx.stroke();
    }
  }

  drawPitch(ctx) {
    const { x, y, width, height } = PITCH;
    ctx.fillStyle = this.turf.dark;
    ctx.fillRect(x, y, width, height);
    const stripeWidth = width / 10;
    for (let i = 0; i < 10; i += 1) {
      if (i % 2 === 0) {
        ctx.fillStyle = this.turf.stripe;
        ctx.fillRect(x + i * stripeWidth, y, stripeWidth, height);
      }
    }
    const grad = ctx.createLinearGradient(0, y, 0, y + height);
    grad.addColorStop(0, 'rgba(0,0,0,.08)');
    grad.addColorStop(0.5, 'rgba(255,255,255,.015)');
    grad.addColorStop(1, 'rgba(0,0,0,.12)');
    ctx.fillStyle = grad;
    ctx.fillRect(x, y, width, height);
    ctx.save();
    ctx.strokeStyle = 'rgba(249,255,244,.9)';
    ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, y + 1, width - 2, height - 2);
    ctx.beginPath();
    ctx.moveTo(x + width / 2, y);
    ctx.lineTo(x + width / 2, y + height);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height / 2, 76, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath();
    ctx.arc(x + width / 2, y + height / 2, 3, 0, Math.PI * 2);
    ctx.fill();
    for (const side of [0, 1]) {
      const left = side === 0 ? x : x + width - 154;
      ctx.strokeRect(left, y + height / 2 - 142, 154, 284);
      const sixLeft = side === 0 ? x : x + width - 54;
      ctx.strokeRect(sixLeft, y + height / 2 - 76, 54, 152);
      const spotX = side === 0 ? x + 104 : x + width - 104;
      ctx.beginPath();
      ctx.arc(spotX, y + height / 2, 2.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(spotX, y + height / 2, 76, side === 0 ? -0.92 : Math.PI - 0.92, side === 0 ? 0.92 : Math.PI + 0.92);
      ctx.stroke();
      for (const cornerY of [y + 3, y + height - 3]) {
        ctx.beginPath();
        ctx.arc(side === 0 ? x + 2 : x + width - 2, cornerY, 12, side === 0 ? 0 : Math.PI / 2, side === 0 ? Math.PI / 2 : Math.PI);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  drawGoals(ctx) {
    const centerY = PITCH.y + PITCH.height / 2;
    for (const side of [0, 1]) {
      const x = side === 0 ? PITCH.x - 17 : PITCH.x + PITCH.width;
      ctx.fillStyle = 'rgba(255,255,255,.22)';
      ctx.fillRect(x, centerY - 62, 18, 124);
      ctx.strokeStyle = '#f6f7ee';
      ctx.lineWidth = 5;
      ctx.strokeRect(x, centerY - 62, 18, 124);
      ctx.strokeStyle = 'rgba(240,245,237,.4)';
      ctx.lineWidth = 1;
      for (let i = 1; i < 6; i += 1) {
        ctx.beginPath();
        ctx.moveTo(x + 2, centerY - 62 + i * 20);
        ctx.lineTo(x + 16, centerY - 62 + i * 20);
        ctx.stroke();
      }
    }
  }

  drawAim(ctx) {
    if (!this.owner || this.owner.side !== 0 || !this.charge || this.charge.button !== 0 && this.charge.button !== 2) return;
    const angle = angleTo(this.owner, this.pointer);
    const power = clamp((performance.now() - this.charge.started) / 1150, 0, 1);
    const length = 95 + power * 205;
    const dots = 10 + Math.round(power * 17);
    for (let i = 1; i <= dots; i += 1) {
      const t = i / dots;
      const color = t < 0.5 ? `rgba(80,230,138,${0.4 + t * 0.7})` : `rgba(255,${Math.round(220 - (t - 0.5) * 390)},72,${0.5 + t * 0.5})`;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(this.owner.x + Math.cos(angle) * length * t, this.owner.y + Math.sin(angle) * length * t, 2.3 + power * 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.strokeStyle = 'rgba(255,255,255,.75)';
    ctx.beginPath();
    ctx.moveTo(this.pointer.x - 6, this.pointer.y);
    ctx.lineTo(this.pointer.x + 6, this.pointer.y);
    ctx.moveTo(this.pointer.x, this.pointer.y - 6);
    ctx.lineTo(this.pointer.x, this.pointer.y + 6);
    ctx.stroke();
  }

  drawPlayers(ctx) {
    for (const player of this.players) {
      const radius = player.keeper ? 13 : 11.5;
      const jumpHeight = player.action === 'celebrate' ? Math.max(0, Math.sin(player.celebrationPhase || 0)) * 7 : 0;
      const drawY = player.y - jumpHeight;
      if (player.selected) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 3]);
        ctx.beginPath();
        ctx.arc(player.x, drawY, 18 + Math.sin(this.visualTime * 5) * 1.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (player.pendingTackle) {
        const blink = Math.sin(this.elapsed * 18) > -0.15;
        if (blink) {
          const warningY = drawY - (player.keeper ? 27 : 25);
          ctx.fillStyle = 'rgba(25,15,4,.9)';
          ctx.beginPath();
          ctx.arc(player.x, warningY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#ffcd52';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(player.x, warningY - 5);
          ctx.lineTo(player.x - 5, warningY + 4);
          ctx.lineTo(player.x + 5, warningY + 4);
          ctx.closePath();
          ctx.stroke();
          ctx.fillStyle = '#fff3ce';
          ctx.font = 'bold 9px Arial';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('!', player.x, warningY + 1);
        }
      }
      ctx.fillStyle = 'rgba(0,0,0,.28)';
      ctx.beginPath();
      ctx.ellipse(player.x + 1, player.y + 5, radius + 1, radius * 0.68, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = player.keeper ? player.team.keeper : player.team.primary;
      ctx.beginPath();
      ctx.arc(player.x, drawY, radius, 0, Math.PI * 2);
      ctx.fill();
      if (!player.keeper && player.team.kitStyle !== 'solid') {
        ctx.save();
        ctx.beginPath();
        ctx.arc(player.x, drawY, radius - 0.5, 0, Math.PI * 2);
        ctx.clip();
        ctx.fillStyle = player.team.secondary;
        if (player.team.kitStyle === 'stripes') {
          ctx.fillRect(player.x - 7, drawY - radius, 4, radius * 2);
          ctx.fillRect(player.x + 3, drawY - radius, 4, radius * 2);
        } else if (player.team.kitStyle === 'hoops') {
          ctx.fillRect(player.x - radius, drawY - 5, radius * 2, 3.5);
          ctx.fillRect(player.x - radius, drawY + 2, radius * 2, 3.5);
        }
        ctx.restore();
      }
      ctx.strokeStyle = player.team.secondary;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.save();
      ctx.translate(player.x, drawY);
      ctx.rotate(player.facing);
      ctx.fillStyle = player.team.secondary;
      ctx.beginPath();
      ctx.moveTo(radius - 1, 0);
      ctx.lineTo(radius - 8, -4);
      ctx.lineTo(radius - 8, 4);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      ctx.fillStyle = player.team.id === 'white' || player.team.id === 'yellow' ? '#1d2930' : '#fff';
      ctx.font = 'bold 9px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(player.keeper ? 'GK' : String(player.number), player.x, drawY + 0.5);
      if (player.selected) {
        ctx.fillStyle = 'rgba(3,14,9,.72)';
        ctx.fillRect(player.x - 14, player.y + 19, 28, 4);
        ctx.fillStyle = player.stamina > 0.28 ? '#8df4a4' : '#ffba67';
        ctx.fillRect(player.x - 14, player.y + 19, 28 * player.stamina, 4);
      }
      if (player.action === 'slide' || player.action === 'skill' || player.action === 'dive' || player.action === 'flick') {
        ctx.strokeStyle = player.action === 'skill' || player.action === 'flick' ? '#d9ff8d' : '#fff';
        ctx.globalAlpha = Math.min(1, player.actionTime * 2.8);
        ctx.lineWidth = 2;
        ctx.beginPath();
        const ringRadius = player.action === 'flick'
          ? 17 + (0.82 - player.actionTime) * 48
          : 18 + (0.44 - player.actionTime) * 30;
        ctx.arc(player.x, player.y, ringRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  drawReferee(ctx) {
    const referee = this.referee;
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    ctx.beginPath();
    ctx.ellipse(referee.x + 1, referee.y + 4, 8, 4.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#318de2';
    ctx.beginPath();
    ctx.arc(referee.x, referee.y, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#eaf5ff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 7px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('R', referee.x, referee.y + 0.3);
  }

  drawBall(ctx) {
    const ball = this.ball;
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 110 && !this.owner) {
      ctx.strokeStyle = 'rgba(255,255,255,.36)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(ball.x, ball.y);
      ctx.lineTo(ball.x - ball.vx * 0.032, ball.y - ball.vy * 0.032);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(0,0,0,.35)';
    ctx.beginPath();
    ctx.ellipse(ball.x + 2, ball.y + 4, 7, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fffdf1';
    ctx.beginPath();
    ctx.arc(ball.x, ball.y - ball.height, 5.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#25332c';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#344039';
    ctx.beginPath();
    ctx.arc(ball.x + 1, ball.y - ball.height - 1, 1.6, 0, Math.PI * 2);
    ctx.fill();
  }

  drawPracticeFeedback(ctx) {
    if (this.mode !== 'practice') return;
    const speed = Math.round(Math.hypot(this.ball.vx, this.ball.vy));
    ctx.fillStyle = 'rgba(8,19,14,.78)';
    ctx.fillRect(830, 565, 150, 34);
    ctx.fillStyle = '#ecf3e9';
    ctx.font = '11px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(`BALL SPEED  ${speed} km/h`, 844, 586);
  }

  getClock() {
    const remaining = this.mode === 'practice' ? 0 : Math.max(0, this.matchTime - this.elapsed);
    return `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(Math.floor(remaining % 60)).padStart(2, '0')}`;
  }
}
