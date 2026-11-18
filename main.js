import { GameEngine } from './engine.js';
import { GameUI } from './ui.js';

const canvas = document.querySelector('#game');
const shell = document.querySelector('#game-shell');
const ui = new GameUI({
  overlay: document.querySelector('#overlay'),
  scoreboard: document.querySelector('#scoreboard'),
  toast: document.querySelector('#toast'),
  pauseButton: document.querySelector('#pause-button'),
  hint: document.querySelector('#match-hint'),
});
const engine = new GameEngine(canvas, {
  onPause: () => {
    if (engine.phase === 'playing') {
      engine.wasPlaying = true;
      engine.phase = 'paused';
      ui.showPause();
    } else if (engine.phase === 'paused') {
      engine.phase = 'playing';
      ui.hideOverlay();
    }
  },
  onToast: (message) => ui.showToast(message),
  onScore: () => ui.updateScoreboard(engine),
  onMatchEnd: (result) => {
    ui.updateScoreboard(engine);
    ui.onMatchEnd(result, engine.config);
  },
  onStart: () => {
    ui.startGame();
    ui.updateScoreboard(engine);
  },
  onQuit: () => {
    engine.phase = 'menu';
    ui.updateScoreboard(null);
    ui.showMenu();
  },
});

ui.setCallbacks({
  onStart: (config) => engine.start(config),
  onPause: () => {
    if (engine.phase === 'playing') {
      engine.phase = 'paused';
      ui.showPause();
    } else if (engine.phase === 'paused') {
      engine.phase = 'playing';
      ui.hideOverlay();
    }
  },
  onQuit: () => {
    engine.phase = 'menu';
    ui.updateScoreboard(null);
    ui.showMenu();
  },
});

function resize() {
  const rect = shell.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(rect.width * dpr);
  canvas.height = Math.round(rect.height * dpr);
  engine.ctx.setTransform(canvas.width / 1100, 0, 0, canvas.height / 700, 0, 0);
}

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.04);
  lastTime = now;
  engine.update(dt);
  engine.draw();
  ui.updateScoreboard(engine.phase === 'menu' ? null : engine);
  requestAnimationFrame(frame);
}

new ResizeObserver(resize).observe(shell);
window.addEventListener('resize', resize);
resize();
ui.showMenu();
requestAnimationFrame(frame);
