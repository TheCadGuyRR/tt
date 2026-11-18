const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export class FootballAI {
  constructor(engine) {
    this.engine = engine;
    this.pressTarget = null;
  }

  update(dt) {
    const game = this.engine;
    if (!game.ball || game.phase !== 'playing') return;
    if (game.kickoffContest > 0) game.kickoffContest = Math.max(0, game.kickoffContest - dt);
    const carrier = game.owner;
    for (const player of game.players) {
      if (player.side === 0 && player.selected) continue;
      if (player.actionTime > 0) {
        player.actionTime -= dt;
        if (player.actionTime <= 0) player.action = '';
      }
      if (player.keeper) this.updateKeeper(player, dt);
      else if (carrier === player) this.updateCarrier(player, dt);
      else if (carrier && carrier.side === player.side) this.updateAttackingSupport(player, carrier, dt);
      else this.updateDefender(player, carrier, dt);
    }
    this.pressTarget = this.pressTarget?.cooldown > 0 ? this.pressTarget : null;
  }

  move(player, target, dt, urgency = 1) {
    const dx = target.x - player.x;
    const dy = target.y - player.y;
    const length = Math.hypot(dx, dy);
    if (length < 2) {
      player.vx = (player.vx || 0) * 0.84;
      player.vy = (player.vy || 0) * 0.84;
      return;
    }
    const speed = (player.keeper ? 118 : 126) * urgency;
    player.vx = dx / length * speed;
    player.vy = dy / length * speed;
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    player.facing = Math.atan2(dy, dx);
    this.engine.keepPlayerInBounds(player);
  }

  updateCarrier(player, dt) {
    const opponents = this.engine.players.filter((other) => other.side !== player.side && !other.keeper);
    const pressure = opponents.filter((other) => distance(player, other) < 70).length;
    const goal = this.engine.goalCenter(1 - player.side);
    const goalDistance = distance(player, goal);
    if (goalDistance < this.engine.pitch.width * 0.35 && this.engine.hasClearShot(player, goal)) {
      this.engine.aiShoot(player, goal, clamp(0.52 + (1 - goalDistance / 600) * 0.3, 0.45, 0.9));
      return;
    }
    const teammate = this.engine.bestPassTarget(player, goal);
    const teammateProgress = teammate ? (teammate.x - player.x) * (player.side === 0 ? 1 : -1) : 0;
    if (teammate && teammateProgress > 24 && (pressure > 0 || goalDistance > 270)) {
      this.engine.aiPass(player, teammate, 0.58);
      return;
    }
    const dx = goal.x - player.x;
    const dy = goal.y - player.y;
    const laneOffset = Math.sin((player.number * 2.1) + this.engine.elapsed * 0.7) * 20;
    const target = { x: player.x + Math.sign(dx) * 45, y: player.y + laneOffset };
    if (pressure && Math.random() < dt * 0.4) {
      const nearest = opponents.reduce((best, other) => distance(player, other) < distance(player, best) ? other : best, opponents[0]);
      if (nearest) target.y += Math.sign(player.y - nearest.y) * 50;
    }
    this.move(player, target, dt, 0.82);
  }

  updateAttackingSupport(player, carrier, dt) {
    const direction = player.side === 0 ? 1 : -1;
    const ahead = (player.x - carrier.x) * direction;
    const run = ahead < 95 && player.number % 3 === 0 && distance(player, carrier) > 85;
    let target;
    if (run) {
      target = { x: player.x + direction * 92, y: player.homeY + Math.sin(this.engine.elapsed + player.number) * 34 };
    } else {
      const forwardX = carrier.x + direction * clamp(105 + ahead * 0.12, 70, 180);
      const spreadY = clamp(player.homeY + (player.homeY < this.engine.pitch.height / 2 ? -35 : 35), 45, this.engine.pitch.height - 45);
      target = { x: forwardX * 0.52 + player.homeX * 0.48, y: spreadY };
    }
    this.move(player, target, dt, run ? 1.15 : 0.72);
  }

  updateDefender(player, carrier, dt) {
    const game = this.engine;
    if (player.pendingTackle) return;
    if (this.pressTarget === player && carrier && player.side !== carrier.side) {
      this.move(player, carrier, dt, 1.28);
      if (distance(player, carrier) < 38) game.tryTackle(player, false);
      return;
    }
    if (!carrier) {
      if (game.kickoffContest > 0) {
        this.move(player, game.ball, dt, 1.25);
        return;
      }
      const gap = distance(player, game.ball);
      if (gap < 115) this.move(player, game.ball, dt, 0.95);
      else this.move(player, { x: player.homeX * 0.76 + game.ball.x * 0.24, y: player.homeY * 0.8 + game.ball.y * 0.2 }, dt, 0.68);
      return;
    }
    if (carrier.side !== player.side) {
      const nearest = game.players.filter((other) => other.side === player.side && !other.keeper)
        .sort((a, b) => distance(a, carrier) - distance(b, carrier))[0];
      if (player === nearest || distance(player, carrier) < 62) {
        const cover = { x: carrier.x - (player.side === 0 ? 1 : -1) * 16, y: carrier.y };
        this.move(player, cover, dt, distance(player, carrier) < 55 ? 0.98 : 1.12);
        if (distance(player, carrier) < 38) game.tryTackle(player, false);
      } else {
        const goal = game.goalCenter(player.side);
        const home = { x: player.homeX * 0.7 + goal.x * 0.3, y: player.homeY * 0.72 + carrier.y * 0.28 };
        this.move(player, home, dt, 0.75);
      }
    } else {
      const interception = game.ball.vx || game.ball.vy
        ? { x: game.ball.x + game.ball.vx * 0.22, y: game.ball.y + game.ball.vy * 0.22 }
        : game.ball;
      if (distance(player, interception) < 80) this.move(player, interception, dt, 0.9);
      else this.move(player, { x: player.homeX * 0.82 + game.ball.x * 0.18, y: player.homeY * 0.82 + game.ball.y * 0.18 }, dt, 0.7);
    }
  }

  updateKeeper(player, dt) {
    const game = this.engine;
    const side = player.side;
    const goal = game.goalCenter(side);
    const attackSign = side === 0 ? 1 : -1;
    const ball = game.ball;
    const goalX = goal.x + attackSign * 25;
    const projectedY = ball.y + (ball.vx ? ball.vy * ((goalX - ball.x) / ball.vx) : 0);
    const inThreat = Math.abs(ball.x - goal.x) < 270 && Math.abs(projectedY - goal.y) < 150;
    const oneOnOne = game.owner && game.owner.side !== side && Math.abs(game.owner.x - goal.x) < 260;
    const target = {
      x: oneOnOne ? goal.x + attackSign * 125 : goal.x + attackSign * 20,
      y: inThreat ? clamp(projectedY, goal.y - 62, goal.y + 62) : goal.y + clamp((ball.y - goal.y) * 0.18, -55, 55),
    };
    this.move(player, target, dt, oneOnOne ? 1.12 : 0.86);
    if (game.owner && game.owner.side !== side && distance(player, game.owner) < 30) game.tryKeeperClaim(player, game.owner);
    if (!game.owner && ball.height < 12 && inThreat && Math.hypot(ball.vx, ball.vy) > 120 && distance(player, ball) < 48) {
      player.action = 'dive';
      player.actionTime = 0.36;
      if (Math.hypot(ball.vx, ball.vy) < 570) {
        game.keeperCatch(player);
      } else {
        game.ball.vx *= -0.42;
        game.ball.vy += Math.sign(ball.y - player.y) * 55;
      }
    }
  }

  commandPress(player) {
    if (player && !player.keeper) {
      this.pressTarget = player;
      player.cooldown = 2.4;
    }
  }
}
