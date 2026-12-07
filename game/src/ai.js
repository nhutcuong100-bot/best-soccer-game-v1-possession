// The off-ball brains: how teammates make runs that open passing triangles, how
// the defence presses the carrier, and how a goalkeeper holds his line. Each
// function only writes a player's run target and desired speed; match.js moves them.
import { KEEPER, PITCH, PLAYER } from './config.js';
import { attackGoalX, defendGoalX } from './teams.js';

function clampToPitch(x, y) {
  return {
    x: Math.min(PITCH.right - 14, Math.max(PITCH.left + 14, x)),
    y: Math.min(PITCH.bottom - 14, Math.max(PITCH.top + 14, y)),
  };
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

/**
 * Teammates of the carrier spread into a triangle: one pushes ahead on the far
 * side, one drops short on the near side, one holds behind for the recycle pass.
 * When the carrier crosses halfway, the furthest forward teammate makes a run
 * in behind the defence instead of coming short.
 */
export function planSupportRuns(carrier, teammates, ball) {
  const goalX = attackGoalX(carrier.side);
  const forward = goalX > PITCH.centreX ? 1 : -1;
  const crossedHalfway = forward > 0 ? ball.x > PITCH.centreX : ball.x < PITCH.centreX;
  const sorted = teammates
    .filter((mate) => mate !== carrier && mate.role !== 'GK')
    .sort((a, b) => forward * (b.x - a.x));
  const spots = [];
  if (crossedHalfway && sorted.length > 0) {
    // The furthest forward teammate runs in behind; the rest hold the triangle.
    spots.push({ x: goalX - forward * 130, y: PITCH.centreY + (carrier.y > PITCH.centreY ? -150 : 150) });
    spots.push({ x: carrier.x - forward * 120, y: carrier.y + (carrier.y < PITCH.centreY ? 110 : -110) });
    spots.push({ x: carrier.x - forward * 190, y: PITCH.centreY });
  } else {
    spots.push({ x: carrier.x + forward * 150, y: carrier.y + (carrier.y < PITCH.centreY ? 130 : -130) });
    spots.push({ x: carrier.x + forward * 90, y: carrier.y + (carrier.y < PITCH.centreY ? -120 : 120) });
    spots.push({ x: carrier.x - forward * 150, y: PITCH.centreY });
  }
  for (let index = 0; index < sorted.length; index += 1) {
    const spot = spots[Math.min(index, spots.length - 1)];
    const clamped = clampToPitch(spot.x, spot.y);
    sorted[index].runTargetX = clamped.x;
    sorted[index].runTargetY = clamped.y;
  }
}

/**
 * The defending side: the nearest outfield player presses the carrier, a second
 * one cuts the passing lane to the carrier's likeliest receiver, the rest drop
 * into a compact shape between the ball and their own goal.
 */
export function planPressing(defenders, carrier, carrierTeammates, ball) {
  const goalX = defendGoalX(defenders[0].side);
  const outfield = defenders.filter((player) => player.role !== 'GK');
  if (outfield.length === 0 || !carrier) return;
  const sorted = outfield.slice().sort((a, b) =>
    distance(a.x, a.y, ball.x, ball.y) - distance(b.x, b.y, ball.x, ball.y));
  const presser = sorted[0];
  presser.runTargetX = ball.x;
  presser.runTargetY = ball.y;
  presser.pressing = true;
  // Second defender: sit on the lane between carrier and his nearest teammate.
  if (sorted.length > 1 && carrierTeammates.length > 0) {
    const nearestMate = carrierTeammates
      .filter((mate) => mate !== carrier)
      .sort((a, b) => distance(carrier.x, carrier.y, a.x, a.y) - distance(carrier.x, carrier.y, b.x, b.y))[0];
    if (nearestMate) {
      const mid = { x: (carrier.x + nearestMate.x) / 2, y: (carrier.y + nearestMate.y) / 2 };
      sorted[1].runTargetX = mid.x;
      sorted[1].runTargetY = mid.y;
    }
  }
  // The rest: compact, goal-side of the ball.
  for (let index = 2; index < sorted.length; index += 1) {
    const player = sorted[index];
    const anchorX = (ball.x + goalX) / 2;
    const anchorY = PITCH.centreY + (index - 2 - (sorted.length - 3) / 2) * 130;
    const clamped = clampToPitch(anchorX, anchorY);
    player.runTargetX = clamped.x;
    player.runTargetY = clamped.y;
  }
}

/** The goalkeeper shuffles along his line, tracking the ball's height. While a
 * shot is flying he holds his ground: his only answer is the dive. */
export function planKeeper(keeper, ball, shotIncoming) {
  const goalX = defendGoalX(keeper.side);
  const offset = keeper.side === 0 ? KEEPER.lineOffset : -KEEPER.lineOffset;
  const targetX = goalX + offset;
  const targetY = shotIncoming
    ? keeper.y
    : PITCH.centreY + (ball.y - PITCH.centreY) * 0.35;
  keeper.runTargetX = targetX;
  keeper.runTargetY = Math.min(PITCH.centreY + 78, Math.max(PITCH.centreY - 78, targetY));
  keeper.keeperReady = !shotIncoming;
}

/** Chase a loose ball: the closest player on each side goes for it. */
export function planLooseBall(chasers, ball) {
  if (chasers.length === 0) return;
  const sorted = chasers.slice().sort((a, b) =>
    distance(a.x, a.y, ball.x, ball.y) - distance(b.x, b.y, ball.x, ball.y));
  sorted[0].runTargetX = ball.x;
  sorted[0].runTargetY = ball.y;
}

/** Walk a player toward his run target at up to `speed`, with simple easing. */
export function moveTowardTarget(player, speed, dt) {
  const dx = player.runTargetX - player.x;
  const dy = player.runTargetY - player.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 4) {
    player.vx *= 0.8;
    player.vy *= 0.8;
    return;
  }
  const want = Math.min(speed, dist * 6);
  const tx = (dx / dist) * want;
  const ty = (dy / dist) * want;
  player.vx += (tx - player.vx) * Math.min(1, PLAYER.accel * dt / Math.max(1, want));
  player.vy += (ty - player.vy) * Math.min(1, PLAYER.accel * dt / Math.max(1, want));
  player.x += player.vx * dt;
  player.y += player.vy * dt;
  player.x = Math.min(PITCH.right, Math.max(PITCH.left, player.x));
  player.y = Math.min(PITCH.bottom, Math.max(PITCH.top, player.y));
}
