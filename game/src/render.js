// Drawing only: the match state and the current screen in, pixels out. The
// 1280x720 pitch is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Flat shapes and canvas text for the HUD and panels.
import { AWAY_TEAM, BALL, FIELD, FONT, HOME_TEAM, PALETTE, PITCH, PLAYER, STADIUM } from './config.js';
import { PHASE_CELEBRATE, PHASE_KICKOFF, clockText } from './match.js';
import { SIDE_HOME } from './teams.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

const PANEL = { width: 640, top: 150, line: 34, bottom: 76 };
const STRIPES = 10;

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, random) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  let tick = 0;
  const clockLabel = cachedLabel('');

  // The crowd: fixed dots in the two stands, each with a colour and a bounce phase.
  // The top-left corner is kept clear for the stadium name.
  const crowd = [];
  for (let stand = 0; stand < 2; stand += 1) {
    const top = stand === 0 ? 8 : FIELD.height - 52;
    for (let row = 0; row < 3; row += 1) {
      for (let seat = 0; seat < 88; seat += 1) {
        const palette = seat % 3 === 0 ? PALETTE.awayCrowd : PALETTE.homeCrowd;
        crowd.push({
          x: 170 + seat * 12.6 + (random() - 0.5) * 6,
          y: top + row * 14 + (random() - 0.5) * 5,
          color: palette[Math.floor(random() * palette.length)],
          phase: random() * Math.PI * 2,
        });
      }
    }
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${size}:${weight ?? ''}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? ''} ${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align;
    context.fillText(value, x, y);
  }

  function drawStands(state) {
    context.fillStyle = PALETTE.standTop;
    context.fillRect(0, 0, FIELD.width, PITCH.top - 14);
    context.fillStyle = PALETTE.standBottom;
    context.fillRect(0, PITCH.bottom + 14, FIELD.width, FIELD.height - PITCH.bottom - 14);
    // A running track line between the stands and the pitch.
    context.fillStyle = '#c96f4a';
    context.fillRect(0, PITCH.top - 14, FIELD.width, 6);
    context.fillRect(0, PITCH.bottom + 8, FIELD.width, 6);
    const excite = state.crowdExcite;
    for (let index = 0; index < crowd.length; index += 1) {
      const fan = crowd[index];
      const jump = excite > 0 ? Math.abs(Math.sin(tick * 14 + fan.phase)) * excite * 7 : 0;
      context.fillStyle = fan.color;
      context.beginPath();
      context.arc(fan.x, fan.y - jump, 3.4, 0, Math.PI * 2);
      context.fill();
    }
    text(STADIUM.toUpperCase(), 16, 32, 15, '#cfe0d4', 'left', '700');
  }

  function drawPitch() {
    // Mown stripes.
    const stripeWidth = (PITCH.right - PITCH.left) / STRIPES;
    for (let index = 0; index < STRIPES; index += 1) {
      context.fillStyle = index % 2 === 0 ? PALETTE.grassA : PALETTE.grassB;
      context.fillRect(PITCH.left + index * stripeWidth, PITCH.top, stripeWidth + 1, PITCH.bottom - PITCH.top);
    }
    context.strokeStyle = PALETTE.line;
    context.lineWidth = 2.5;
    context.strokeRect(PITCH.left, PITCH.top, PITCH.right - PITCH.left, PITCH.bottom - PITCH.top);
    // Halfway line and centre circle.
    context.beginPath();
    context.moveTo(PITCH.centreX, PITCH.top);
    context.lineTo(PITCH.centreX, PITCH.bottom);
    context.stroke();
    context.beginPath();
    context.arc(PITCH.centreX, PITCH.centreY, 82, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.line;
    context.beginPath();
    context.arc(PITCH.centreX, PITCH.centreY, 4, 0, Math.PI * 2);
    context.fill();
    // Penalty boxes, six-yard boxes and spots, both ends.
    for (const side of [-1, 1]) {
      const goalX = side < 0 ? PITCH.left : PITCH.right;
      const boxX = side < 0 ? PITCH.left : PITCH.right - PITCH.boxDepth;
      context.strokeRect(boxX, PITCH.centreY - PITCH.boxHalf, PITCH.boxDepth, PITCH.boxHalf * 2);
      const sixX = side < 0 ? PITCH.left : PITCH.right - PITCH.sixDepth;
      context.strokeRect(sixX, PITCH.centreY - PITCH.sixHalf, PITCH.sixDepth, PITCH.sixHalf * 2);
      const px = side < 0 ? PITCH.left + 88 : PITCH.right - 88;
      context.beginPath();
      context.arc(px, PITCH.centreY, 4, 0, Math.PI * 2);
      context.fill();
      // Corner arcs: only the quarter inside the pitch.
      const cx = side < 0 ? PITCH.left : PITCH.right;
      for (const cy of [PITCH.top, PITCH.bottom]) {
        const start = side < 0 && cy === PITCH.top ? 0
          : side < 0 ? Math.PI * 1.5
          : cy === PITCH.top ? Math.PI * 0.5 : Math.PI;
        context.beginPath();
        context.arc(cx, cy, 18, start, start + Math.PI / 2);
        context.stroke();
      }
    }
  }

  function drawGoals() {
    for (const side of [-1, 1]) {
      const outerX = side < 0 ? PITCH.left - PITCH.goalDepth : PITCH.right;
      context.fillStyle = 'rgba(255,255,255,0.10)';
      context.fillRect(outerX, PITCH.centreY - PITCH.goalHalf, PITCH.goalDepth, PITCH.goalHalf * 2);
      context.strokeStyle = PALETTE.goalNet;
      context.lineWidth = 1;
      for (let gx = 0; gx <= PITCH.goalDepth; gx += 8) {
        context.beginPath();
        context.moveTo(outerX + gx, PITCH.centreY - PITCH.goalHalf);
        context.lineTo(outerX + gx, PITCH.centreY + PITCH.goalHalf);
        context.stroke();
      }
      for (let gy = -PITCH.goalHalf; gy <= PITCH.goalHalf; gy += 8) {
        context.beginPath();
        context.moveTo(outerX, PITCH.centreY + gy);
        context.lineTo(outerX + PITCH.goalDepth, PITCH.centreY + gy);
        context.stroke();
      }
      context.lineWidth = 3;
      context.strokeStyle = '#ffffff';
      for (const py of [PITCH.centreY - PITCH.goalHalf, PITCH.centreY + PITCH.goalHalf]) {
        context.beginPath();
        context.arc(side < 0 ? PITCH.left : PITCH.right, py, 5, 0, Math.PI * 2);
        context.fillStyle = '#ffffff';
        context.fill();
      }
    }
  }

  function staminaColor(value) {
    if (value > 55) return '#7ee787';
    if (value > 25) return '#ffd23f';
    return '#ff6b5e';
  }

  function drawPlayer(player, state) {
    const team = player.side === SIDE_HOME ? HOME_TEAM : AWAY_TEAM;
    const isControlled = state.controlled === player;
    const isCarrier = state.ball.owner === player;
    // Stamina bar under the boots.
    context.fillStyle = 'rgba(0,0,0,0.45)';
    context.fillRect(player.x - 15, player.y + 16, 30, 4.5);
    context.fillStyle = staminaColor(player.stamina);
    context.fillRect(player.x - 15, player.y + 16, 30 * (player.stamina / PLAYER.staminaMax), 4.5);
    // Ring for the player you steer, gold for the ball carrier.
    if (isControlled) {
      context.strokeStyle = '#ffffff';
      context.lineWidth = 2.5;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius + 6, 0, Math.PI * 2);
      context.stroke();
    }
    if (isCarrier) {
      context.strokeStyle = PALETTE.accent;
      context.lineWidth = 2;
      context.beginPath();
      context.arc(player.x, player.y, PLAYER.radius + 10, 0, Math.PI * 2);
      context.stroke();
    }
    // Shirt, head, number.
    context.fillStyle = team.shirt;
    context.beginPath();
    context.arc(player.x, player.y, PLAYER.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.35)';
    context.lineWidth = 1.5;
    context.stroke();
    const facing = Math.hypot(player.vx, player.vy) > 30
      ? { x: player.vx / Math.hypot(player.vx, player.vy), y: player.vy / Math.hypot(player.vx, player.vy) }
      : { x: player.side === SIDE_HOME ? 1 : -1, y: 0 };
    context.fillStyle = player.skin;
    context.beginPath();
    context.arc(player.x + facing.x * 5, player.y + facing.y * 5, 5.5, 0, Math.PI * 2);
    context.fill();
    text(String(player.number), player.x, player.y + 4.5, 12, '#ffffff', 'center', '700');
    if (isControlled) {
      text(player.name, player.x, player.y - 24, 13, '#ffffff', 'center', '600');
    }
  }

  function drawBall(ball) {
    // A short trail while the ball flies, so it still reads at speed.
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > 350) {
      context.strokeStyle = 'rgba(255,255,255,0.45)';
      context.lineWidth = 3;
      context.beginPath();
      context.moveTo(ball.x - (ball.vx / speed) * 26, ball.y - (ball.vy / speed) * 26);
      context.lineTo(ball.x, ball.y);
      context.stroke();
    }
    // Shadow on the grass, then the ball itself, lifted by its height.
    context.fillStyle = PALETTE.ballShadow;
    context.beginPath();
    context.ellipse(ball.x, ball.y + 5, 9, 4, 0, 0, Math.PI * 2);
    context.fill();
    const y = ball.y - ball.z;
    context.fillStyle = PALETTE.ball;
    context.beginPath();
    context.arc(ball.x, y, BALL.radius, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = 'rgba(0,0,0,0.4)';
    context.lineWidth = 1;
    context.stroke();
    context.fillStyle = '#222222';
    context.beginPath();
    context.arc(ball.x - 2, y - 1, 2.2, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 3, y + 2.5, 1.6, 0, Math.PI * 2);
    context.fill();
    context.beginPath();
    context.arc(ball.x + 2, y - 3.5, 1.6, 0, Math.PI * 2);
    context.fill();
  }

  function drawPassLane(state) {
    const lane = state.lane;
    if (!lane || state.laneAge > 0.55) return;
    const alpha = 1 - state.laneAge / 0.55;
    context.strokeStyle = lane.through ? `rgba(255,210,63,${0.9 * alpha})` : `rgba(255,255,255,${0.75 * alpha})`;
    context.lineWidth = lane.through ? 3.5 : 2.5;
    context.setLineDash([10, 8]);
    context.beginPath();
    context.moveTo(lane.fromX, lane.fromY);
    context.lineTo(lane.toX, lane.toY);
    context.stroke();
    context.setLineDash([]);
    // Arrowhead at the receiver.
    const angle = Math.atan2(lane.toY - lane.fromY, lane.toX - lane.fromX);
    context.fillStyle = lane.through ? `rgba(255,210,63,${0.9 * alpha})` : `rgba(255,255,255,${0.75 * alpha})`;
    context.beginPath();
    context.moveTo(lane.toX, lane.toY);
    context.lineTo(lane.toX - 12 * Math.cos(angle - 0.45), lane.toY - 12 * Math.sin(angle - 0.45));
    context.lineTo(lane.toX - 12 * Math.cos(angle + 0.45), lane.toY - 12 * Math.sin(angle + 0.45));
    context.closePath();
    context.fill();
  }

  /** The faint triangle between the carrier and his two nearest teammates. */
  function drawTriangle(state) {
    const carrier = state.ball.owner;
    if (!carrier) return;
    const mates = state.players
      .filter((p) => p.side === carrier.side && p !== carrier && p.role !== 'GK')
      .sort((a, b) => Math.hypot(a.x - carrier.x, a.y - carrier.y) - Math.hypot(b.x - carrier.x, b.y - carrier.y))
      .slice(0, 2);
    if (mates.length < 2) return;
    context.strokeStyle = 'rgba(255,255,255,0.20)';
    context.lineWidth = 1.5;
    context.setLineDash([4, 6]);
    context.beginPath();
    context.moveTo(carrier.x, carrier.y);
    context.lineTo(mates[0].x, mates[0].y);
    context.lineTo(mates[1].x, mates[1].y);
    context.closePath();
    context.stroke();
    context.setLineDash([]);
  }

  function drawHud(state) {
    // Scoreboard, top centre: LAN 1 — 0 TID, clock beneath.
    const boxW = 330;
    const boxH = 62;
    const x = (FIELD.width - boxW) / 2;
    const y = 6;
    context.fillStyle = 'rgba(10,16,12,0.82)';
    context.fillRect(x, y, boxW, boxH);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 1.5;
    context.strokeRect(x, y, boxW, boxH);
    context.textBaseline = 'alphabetic';
    text(HOME_TEAM.short, x + 26, y + 30, 24, HOME_TEAM.shirt, 'left', '800');
    text(String(state.score.home), x + 108, y + 32, 30, PALETTE.text, 'center', '800');
    text('–', x + boxW / 2, y + 30, 24, PALETTE.muted, 'center', '700');
    text(String(state.score.away), x + boxW - 108, y + 32, 30, PALETTE.text, 'center', '800');
    text(AWAY_TEAM.short, x + boxW - 26, y + 30, 24, AWAY_TEAM.shirt, 'right', '800');
    text(clockLabel(clockText(state)), x + boxW / 2, y + 54, 17, PALETTE.accent, 'center', '700');
    // Shot charge meter, above the controlled player's head when winding up.
    if (state.shotCharging > 0 && state.controlled) {
      const p = state.controlled;
      context.fillStyle = 'rgba(0,0,0,0.55)';
      context.fillRect(p.x - 26, p.y - 46, 52, 7);
      context.fillStyle = state.shotCharging > 0.7 ? '#ff6b5e' : PALETTE.accent;
      context.fillRect(p.x - 26, p.y - 46, 52 * state.shotCharging, 7);
      text('SHOT', p.x, p.y - 52, 11, PALETTE.accent, 'center', '700');
    }
    // Controls hint, bottom left; stamina of the controlled player, bottom right.
    text('WASD move · Shift sprint · X pass · Z through ball · hold C shoot · click pass', 16, FIELD.height - 12, 14, 'rgba(255,255,255,0.75)', 'left');
    if (state.controlled) {
      const label = `STAMINA ${state.controlled.name.toUpperCase()} ${Math.round(state.controlled.stamina)}`;
      text(label, FIELD.width - 16, FIELD.height - 12, 14, staminaColor(state.controlled.stamina), 'right', '700');
    }
  }

  function drawBanner(title, sub, color) {
    context.textBaseline = 'alphabetic';
    context.fillStyle = 'rgba(8,12,10,0.55)';
    context.fillRect(0, FIELD.height / 2 - 92, FIELD.width, 150);
    text(title, FIELD.width / 2, FIELD.height / 2 - 8, 84, color, 'center', '900');
    if (sub) text(sub, FIELD.width / 2, FIELD.height / 2 + 38, 24, PALETTE.text, 'center', '600');
  }

  function drawPanel(title, lines, prompt) {
    const height = PANEL.top + lines.length * PANEL.line + PANEL.bottom;
    const x = (FIELD.width - PANEL.width) / 2;
    const y = (FIELD.height - height) / 2;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, PANEL.width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, PANEL.width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 78, 46, PALETTE.text, 'center', '800');
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], FIELD.width / 2, y + PANEL.top + index * PANEL.line, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 38, 23, PALETTE.accent, 'center', '700');
  }

  /** Paint one frame: stands, pitch, goals, players, ball, HUD, then a panel. */
  function draw(state, screen, best) {
    tick += 1 / 60;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawStands(state);
    drawPitch();
    drawGoals();
    drawTriangle(state);
    drawPassLane(state);
    for (const player of state.players) drawPlayer(player, state);
    drawBall(state.ball);
    if (screen === SCREEN_TITLE) {
      drawPanel(
        'Lantern Quay Soccer',
        [
          `${HOME_TEAM.name} vs ${AWAY_TEAM.name} — 5-a-side, two minutes, one trophy.`,
          'Keep the ball. Triangles beat tackles: pass, run, pass again.',
          'Sprint burns stamina — an empty tank cannot chase the next ball.',
          '',
          best > 0 ? `Best result so far: ${best}` : 'No match played yet on this browser.',
        ],
        'Press Space or click to kick off',
      );
      return;
    }
    drawHud(state);
    if (state.phase === PHASE_CELEBRATE) {
      const scorer = state.goalScorer ? state.goalScorer.name : '';
      const teamName = state.celebrateSide === SIDE_HOME ? HOME_TEAM.name : AWAY_TEAM.name;
      drawBanner('GOAL!', scorer ? `${scorer} scores for ${teamName}` : `${teamName} score!`, PALETTE.accent);
    } else if (state.phase === PHASE_KICKOFF && screen === SCREEN_PLAY) {
      drawBanner('KICK OFF', '', PALETTE.text);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The clock is stopped. The crowd waits.'], 'Press P to resume');
    } else if (screen === SCREEN_OVER) {
      const home = state.score.home;
      const away = state.score.away;
      const verdict = home > away ? `${HOME_TEAM.name} win!` : home < away ? `${AWAY_TEAM.name} win!` : 'A draw at Lantern Quay';
      const homeStats = state.stats.home;
      const awayStats = state.stats.away;
      drawPanel(
        'FULL TIME',
        [
          verdict,
          `${HOME_TEAM.short} ${home} — ${away} ${AWAY_TEAM.short}`,
          `Passes: ${HOME_TEAM.short} ${homeStats.passesDone}/${homeStats.passes} · ${AWAY_TEAM.short} ${awayStats.passesDone}/${awayStats.passes}`,
          `Shots: ${HOME_TEAM.short} ${homeStats.shots} · ${AWAY_TEAM.short} ${awayStats.shots}`,
          best ? `Best result so far: ${best}` : '',
        ],
        'Press Space or click to play again',
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return {
    draw,
    /** Map a client point to pitch coordinates, or null outside the pitch. */
    toField(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const x = ((clientX - rect.left) * ratio - view.x) / view.scale;
      const y = ((clientY - rect.top) * ratio - view.y) / view.scale;
      if (x < PITCH.left || x > PITCH.right || y < PITCH.top || y > PITCH.bottom) return null;
      return { x, y };
    },
  };
}
