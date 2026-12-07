// Boot and the one loop: input is read every frame, the match advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between four screens: title, play, paused
// and full time.
//
// ?seed=N fixes the match. ?shot=cover|pass|goal|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady
// for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_FULLTIME, EVENT_GOAL, EVENT_PASS, EVENT_SAVE, EVENT_SHOT, EVENT_TACKLE,
  createMatch,
} from './match.js';
import {
  ACTION_CONFIRM, ACTION_PASS, ACTION_PAUSE, ACTION_THROUGH, createInput,
} from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const match = createMatch(createRandom(seed));
// A read handle for play-testing from the console; the game never uses it.
window.__match = match;
const renderer = createRenderer(canvas, createRandom(seed ^ 0x9e3779b9));
const sound = createSound();

function readBest() {
  try {
    return window.localStorage.getItem(BEST_KEY) ?? '';
  } catch {
    return '';
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, value);
  } catch {
    // Storage can be off (private windows): the best result then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, match);
  let painted = 0;
  function paint() {
    renderer.draw(match.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toField);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  // One-shot presses live here between frames: handleActions takes the screen
  // keys (confirm, pause) and the first step of the frame takes the play keys
  // (pass, through ball), so nothing is eaten twice or lost between steps.
  let pendingActions = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each goal.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    match.reset();
    accumulator = 0;
    pendingActions = 0;
    screen = SCREEN_PLAY;
    sound.unlock();
    sound.whistle(false);
    announce('Kick off. Lantern Rovers against the Tidebreakers.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    const home = match.state.score.home;
    const away = match.state.score.away;
    const result = `LAN ${home} — ${away} TID`;
    if (home > away) {
      best = result;
      saveBest(best);
    }
    sound.whistle(true);
    announce(`Full time. Lantern Rovers ${home}, Tidebreakers ${away}.`);
  }

  function handleActions() {
    pendingActions |= input.takeActions();
    if (pendingActions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
    } else if (pendingActions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      pendingActions &= ~ACTION_PAUSE;
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (pendingActions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      pendingActions = 0;
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) return;
    const steer = input.steer();
    const actions = pendingActions;
    pendingActions = 0;
    const control = {
      steer,
      sprint: input.sprinting(),
      pass: (actions & ACTION_PASS) !== 0,
      through: (actions & ACTION_THROUGH) !== 0,
      shootHeld: input.shootCharging(),
      click: input.takeClick(),
    };
    const events = match.step(STEP, control);
    if (events & EVENT_GOAL) {
      sound.goalCheer();
      const scorer = match.state.goalScorer ? match.state.goalScorer.name : 'Someone';
      announce(`Goal! ${scorer} scores. ${match.state.score.home} ${match.state.score.away}.`);
    }
    if (events & EVENT_SHOT) sound.kick();
    if (events & EVENT_PASS) sound.kick();
    if (events & EVENT_SAVE) {
      sound.save();
      announce('Saved by the keeper!');
    }
    if (events & EVENT_TACKLE) announce('Tackled — the ball is loose.');
    if (events & EVENT_FULLTIME) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(match.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Lantern Quay Soccer. Press Space or click to kick off.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
