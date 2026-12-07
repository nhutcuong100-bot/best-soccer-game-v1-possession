// The match itself: the ball, possession, passing, shooting, tackling, stamina,
// the clock and the goals. No drawing and no browser in here. step() advances one
// fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements, screen changes) without the match knowing about them.
import {
  BALL, KEEPER, MATCH_SECONDS, PASSING, PITCH, PLAYER, STEP,
} from './config.js';
import { allPlayers, attackGoalX, createTeams, defendGoalX, SIDE_AWAY, SIDE_HOME } from './teams.js';
import { moveTowardTarget, planKeeper, planLooseBall, planPressing, planSupportRuns } from './ai.js';

export const EVENT_GOAL = 1;
export const EVENT_FULLTIME = 2;
export const EVENT_PASS = 4;
export const EVENT_SHOT = 8;
export const EVENT_TACKLE = 16;
export const EVENT_SAVE = 32;

export const PHASE_KICKOFF = 'kickoff';
export const PHASE_PLAY = 'play';
export const PHASE_CELEBRATE = 'celebrate';
export const PHASE_OVER = 'over';

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function distance(ax, ay, bx, by) {
  return Math.hypot(ax - bx, ay - by);
}

function speedOf(player) {
  const base = player.sprinting ? PLAYER.sprintSpeed : PLAYER.walkSpeed;
  return player.stamina < PLAYER.tiredBelow ? base * PLAYER.tiredFactor : base;
}

export function createMatch(random) {
  const teams = createTeams(random);
  const players = allPlayers(teams);
  const ball = { x: PITCH.centreX, y: PITCH.centreY, vx: 0, vy: 0, z: 0, vz: 0, owner: null, arriveX: null, arriveY: null };
  const state = {
    teams,
    players,
    ball,
    score: { home: 0, away: 0 },
    elapsed: 0,
    remaining: MATCH_SECONDS,
    phase: PHASE_KICKOFF,
    phaseTimer: 1.0,
    celebrateSide: SIDE_HOME,
    goalScorer: null,
    lane: null,
    laneAge: 99,
    lastPassAt: -99,
    passTarget: null,
    passSide: SIDE_HOME,
    passAt: null,
    lastLauncher: null,
    lastLaunchAt: -99,
    controlled: null,
    possessionSide: SIDE_HOME,
    stats: {
      home: { passes: 0, passesDone: 0, shots: 0 },
      away: { passes: 0, passesDone: 0, shots: 0 },
    },
    crowdExcite: 0,
    shotCharging: 0,
    prevShootHeld: false,
    shotAt: -99,
    kickoffSide: SIDE_HOME,
  };

  function resetPositions(kickoffSide) {
    for (const player of players) {
      player.x = player.homeX;
      player.y = player.homeY;
      player.vx = 0;
      player.vy = 0;
      player.stamina = PLAYER.staminaMax;
      player.tackleTimer = 0;
      player.runTargetX = player.homeX;
      player.runTargetY = player.homeY;
    }
    ball.x = PITCH.centreX;
    ball.y = PITCH.centreY;
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    ball.vz = 0;
    const kicker = (kickoffSide === SIDE_HOME ? teams.home : teams.away)[3];
    ball.owner = kicker;
    state.possessionSide = kickoffSide;
    state.controlled = (kickoffSide === SIDE_HOME ? teams.home : teams.away)[4];
    state.lane = null;
    state.kickoffSide = kickoffSide;
  }

  function reset() {
    state.score.home = 0;
    state.score.away = 0;
    state.elapsed = 0;
    state.remaining = MATCH_SECONDS;
    state.stats.home = { passes: 0, passesDone: 0, shots: 0 };
    state.stats.away = { passes: 0, passesDone: 0, shots: 0 };
    state.crowdExcite = 0;
    resetPositions(SIDE_HOME);
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = 1.0;
  }

  /** Who on `side` is closest to the ball right now. */
  function closestToBall(side) {
    const squad = side === SIDE_HOME ? teams.home : teams.away;
    let best = squad[0];
    let bestDist = Infinity;
    for (const player of squad) {
      const d = distance(player.x, player.y, ball.x, ball.y);
      if (d < bestDist) {
        bestDist = d;
        best = player;
      }
    }
    return best;
  }

  /** The player the human steers: the carrier when we have the ball, else the
   * nearest home player to the ball. Switches only when possession changes. */
  function refreshControlled() {
    if (ball.owner && ball.owner.side === SIDE_HOME) {
      state.controlled = ball.owner;
      return;
    }
    if (ball.owner && ball.owner.side === SIDE_AWAY) {
      state.controlled = closestToBall(SIDE_HOME);
      return;
    }
    state.controlled = closestToBall(SIDE_HOME);
  }

  /** Pick the teammate a pass should find: ahead in the steering direction,
   * open (far from markers), and not the goalkeeper unless nothing else is on. */
  function pickReceiver(passer, steer) {
    const mates = (passer.side === SIDE_HOME ? teams.home : teams.away)
      .filter((mate) => mate !== passer && mate.role !== 'GK');
    const foes = passer.side === SIDE_HOME ? teams.away : teams.home;
    let best = null;
    let bestScore = -Infinity;
    for (const mate of mates) {
      const dx = mate.x - passer.x;
      const dy = mate.y - passer.y;
      const dist = Math.hypot(dx, dy) || 1;
      const ahead = steer.x === 0 && steer.y === 0
        ? (attackGoalX(passer.side) > PITCH.centreX ? dx : -dx) / dist
        : (dx * steer.x + dy * steer.y) / dist;
      let nearestFoe = Infinity;
      for (const foe of foes) nearestFoe = Math.min(nearestFoe, distance(mate.x, mate.y, foe.x, foe.y));
      const openness = Math.min(120, nearestFoe);
      const score = ahead * 220 - dist * 0.55 + openness * 0.7;
      if (score > bestScore) {
        bestScore = score;
        best = mate;
      }
    }
    return best;
  }

  /** The furthest-forward teammate, the target of a through ball. */
  function furthestForward(passer) {
    const forward = attackGoalX(passer.side) > PITCH.centreX ? 1 : -1;
    const mates = (passer.side === SIDE_HOME ? teams.home : teams.away)
      .filter((mate) => mate !== passer && mate.role !== 'GK');
    let best = null;
    for (const mate of mates) {
      if (!best || forward * (mate.x - best.x) > 0) best = mate;
    }
    return best;
  }

  function launchBall(fromX, fromY, toX, toY, speed, lift) {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const dist = Math.hypot(dx, dy) || 1;
    // The kicker cannot trap his own kick for a beat: the ball has to leave.
    state.lastLauncher = ball.owner;
    state.lastLaunchAt = state.elapsed;
    ball.vx = (dx / dist) * speed;
    ball.vy = (dy / dist) * speed;
    ball.vz = lift;
    ball.owner = null;
    ball.arriveX = null;
    ball.arriveY = null;
  }

  function doPass(passer, receiver, through) {
    const forward = attackGoalX(passer.side) > PITCH.centreX ? 1 : -1;
    const lead = through ? PASSING.throughLead : PASSING.shortLead;
    const targetX = clamp(receiver.x + forward * lead, PITCH.left + 10, PITCH.right - 10);
    const targetY = clamp(receiver.y, PITCH.top + 10, PITCH.bottom - 10);
    launchBall(ball.x, ball.y, targetX, targetY, through ? BALL.throughSpeed : BALL.passSpeed, 0);
    ball.lastTouch = passer;
    // A pass is meant to arrive: it settles at its target instead of running
    // on through the receiver and into the goal behind him.
    ball.arriveX = targetX;
    ball.arriveY = targetY;
    state.lane = { fromX: passer.x, fromY: passer.y, toX: targetX, toY: targetY, through };
    state.laneAge = 0;
    state.lastPassAt = state.elapsed;
    const stats = passer.side === SIDE_HOME ? state.stats.home : state.stats.away;
    stats.passes += 1;
    state.passTarget = receiver;
    state.passSide = passer.side;
    state.passAt = state.elapsed;
    return EVENT_PASS;
  }

  function doShoot(shooter, power) {
    const goalX = attackGoalX(shooter.side);
    const aimY = PITCH.centreY + clamp((shooter.y - PITCH.centreY) * 0.25, -52, 52)
      + (shooter.aimLean ?? 0);
    const speed = BALL.shootSpeed + power * 260;
    launchBall(ball.x, ball.y, goalX, aimY, speed, 120 + power * 140);
    ball.lastTouch = shooter;
    const stats = shooter.side === SIDE_HOME ? state.stats.home : state.stats.away;
    stats.shots += 1;
    state.shotIncoming = true;
    state.shotAt = state.elapsed;
    return EVENT_SHOT;
  }

  /** A goal: the ball is in the net, the crowd erupts, the score moves. */
  function scoreGoal(side) {
    if (side === SIDE_HOME) state.score.home += 1;
    else state.score.away += 1;
    state.celebrateSide = side;
    state.goalScorer = ball.lastTouch ?? null;
    state.phase = PHASE_CELEBRATE;
    state.phaseTimer = 2.6;
    state.crowdExcite = 1;
    state.shotIncoming = false;
    // Park the ball inside the net, whoever had it a beat ago.
    ball.owner = null;
    ball.arriveX = null;
    ball.arriveY = null;
    ball.x = side === SIDE_HOME
      ? PITCH.right + PITCH.goalDepth - 6 : PITCH.left - PITCH.goalDepth + 6;
    ball.y = clamp(ball.y, PITCH.centreY - PITCH.goalHalf + 8, PITCH.centreY + PITCH.goalHalf - 8);
    ball.vx = 0;
    ball.vy = 0;
    ball.z = 0;
    return EVENT_GOAL;
  }

  function startKickoff(side) {
    resetPositions(side);
    state.phase = PHASE_KICKOFF;
    state.phaseTimer = 1.0;
  }

  /** Move one player toward a point with acceleration and stamina cost. */
  function movePlayer(player, tx, ty, wantSprint, dt) {
    const dx = tx - player.x;
    const dy = ty - player.y;
    const dist = Math.hypot(dx, dy);
    player.sprinting = wantSprint && dist > 8 && player.stamina > 1;
    // Dribbling slows you down: a carrier cannot simply outrun the press.
    const carrying = ball.owner === player;
    const top = speedOf(player) * (carrying ? 0.9 : 1);
    if (dist < 4) {
      player.vx *= 0.82;
      player.vy *= 0.82;
    } else {
      const want = Math.min(top, dist * 6);
      const ux = dx / dist;
      const uy = dy / dist;
      player.vx += (ux * want - player.vx) * Math.min(1, 10 * dt);
      player.vy += (uy * want - player.vy) * Math.min(1, 10 * dt);
    }
    player.x += player.vx * dt;
    player.y += player.vy * dt;
    // Nobody runs behind the goal line: the ball can only cross it loose.
    player.x = clamp(player.x, PITCH.left, PITCH.right);
    player.y = clamp(player.y, PITCH.top, PITCH.bottom);
    if (player.sprinting) player.stamina = Math.max(0, player.stamina - PLAYER.sprintDrain * dt);
    else player.stamina = Math.min(PLAYER.staminaMax, player.stamina + PLAYER.staminaRegen * dt);
  }

  /** The ball carrier dribbles: the ball rides just ahead of his feet. */
  function dribbleBall(owner) {
    const speed = Math.hypot(owner.vx, owner.vy);
    const ux = speed > 20 ? owner.vx / speed : (attackGoalX(owner.side) > PITCH.centreX ? 1 : -1);
    const uy = speed > 20 ? owner.vy / speed : 0;
    ball.x = clamp(owner.x + ux * BALL.dribbleOffset, PITCH.left, PITCH.right);
    ball.y = clamp(owner.y + uy * BALL.dribbleOffset, PITCH.top, PITCH.bottom);
    ball.vx = owner.vx;
    ball.vy = owner.vy;
    ball.z = 0;
  }

  function updateLooseBall(dt) {
    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;
    const keep = Math.pow(BALL.friction, dt);
    ball.vx *= keep;
    ball.vy *= keep;
    // A pass settles at its arrival point so the receiver can trap it.
    if (ball.arriveX !== null && ball.arriveY !== null) {
      const arriveDist = distance(ball.x, ball.y, ball.arriveX, ball.arriveY);
      if (arriveDist < 34) {
        ball.vx *= 0.5;
        ball.vy *= 0.5;
        if (Math.hypot(ball.vx, ball.vy) < 80) ball.arriveX = null;
      } else if (arriveDist > 420) {
        ball.arriveX = null;
      }
    }
    if (Math.hypot(ball.vx, ball.vy) < 320) state.shotIncoming = false;
    if (ball.z > 0 || ball.vz > 0) {
      ball.vz -= 920 * dt;
      ball.z += ball.vz * dt;
      if (ball.z <= 0) {
        ball.z = 0;
        ball.vz = 0;
      }
    }
    // Goal mouths are open; every other edge bounces the ball back in. A ball
    // under the crossbar (z < 48) that crosses the line is a goal.
    const inMouth = Math.abs(ball.y - PITCH.centreY) < PITCH.goalHalf;
    if (ball.x < PITCH.left) {
      if (inMouth && ball.z < 48) return 'goal-away';
      ball.x = PITCH.left;
      ball.vx = Math.abs(ball.vx) * 0.55;
    } else if (ball.x > PITCH.right) {
      if (inMouth && ball.z < 48) return 'goal-home';
      ball.x = PITCH.right;
      ball.vx = -Math.abs(ball.vx) * 0.55;
    }
    if (ball.y < PITCH.top) {
      ball.y = PITCH.top;
      ball.vy = Math.abs(ball.vy) * 0.55;
    } else if (ball.y > PITCH.bottom) {
      ball.y = PITCH.bottom;
      ball.vy = -Math.abs(ball.vy) * 0.55;
    }
    return null;
  }

  /** First touch: a player close enough to a loose ball traps it. */
  function tryTrap() {
    if (ball.owner) return false;
    const speed = Math.hypot(ball.vx, ball.vy);
    for (const player of players) {
      // The kicker cannot trap his own kick for a beat after launching it.
      if (player === state.lastLauncher && state.elapsed - state.lastLaunchAt < 0.25) continue;
      const d = distance(player.x, player.y, ball.x, ball.y);
      // A keeper needs his body on a fast ball: a smaller window than a trap.
      const radius = speed > 500 ? (player.role === 'GK' ? 14 : PLAYER.trapRadius * 0.8) : BALL.pickupRadius;
      // A keeper can smother a rising shot; outfielders trap the ball on the ground.
      const ceiling = player.role === 'GK' ? 60 : 30;
      if (d < radius && ball.z < ceiling) {
        // A goalkeeper smothers a shot instead of letting it run through him.
        if (player.role === 'GK' && state.shotIncoming) {
          ball.owner = player;
          state.shotIncoming = false;
          ball.lastTouch = player;
          state.possessionSide = player.side;
          refreshControlled();
          return 'save';
        }
        ball.owner = player;
        ball.lastTouch = player;
        state.shotIncoming = false;
        state.possessionSide = player.side;
        if (state.passAt !== null && player.side === state.passSide
          && state.elapsed - state.passAt < 2.0) {
          const stats = player.side === SIDE_HOME ? state.stats.home : state.stats.away;
          stats.passesDone += 1;
        }
        state.passTarget = null;
        state.passAt = null;
        refreshControlled();
        return 'trap';
      }
    }
    return false;
  }

  /** Pressing: a defender glued to the carrier for a beat knocks the ball loose. */
  function tryTackle(dt) {
    if (!ball.owner) return 0;
    const carrier = ball.owner;
    const foes = carrier.side === SIDE_HOME ? teams.away : teams.home;
    for (const foe of foes) {
      if (foe.role === 'GK') continue;
      if (distance(foe.x, foe.y, carrier.x, carrier.y) < PLAYER.tackleRadius) {
        foe.tackleTimer += dt;
        if (foe.tackleTimer >= PLAYER.tackleHold) {
          foe.tackleTimer = 0;
          ball.owner = null;
          const away = attackGoalX(carrier.side) > PITCH.centreX ? -1 : 1;
          ball.vx = away * 190 + (random() - 0.5) * 120;
          ball.vy = (random() - 0.5) * 160;
          state.shotIncoming = false;
          // The tackled carrier cannot snatch the loose ball straight back.
          state.lastLauncher = carrier;
          state.lastLaunchAt = state.elapsed;
          return EVENT_TACKLE;
        }
      } else {
        foe.tackleTimer = Math.max(0, foe.tackleTimer - dt * 2);
      }
    }
    return 0;
  }

  /**
   * One fixed step. `control` is the human's input for this frame: steering,
   * sprint, one-shot pass/through/shoot presses, shoot held, and a click point.
   * Returns bit flags for what happened.
   */
  function step(dt, control) {
    let events = 0;
    state.laneAge += dt;
    if (state.crowdExcite > 0) state.crowdExcite = Math.max(0, state.crowdExcite - dt * 0.35);

    if (state.phase === PHASE_CELEBRATE) {
      state.phaseTimer -= dt;
      // The ball rests in the net while the crowd celebrates.
      ball.vx = 0;
      ball.vy = 0;
      if (state.phaseTimer <= 0) {
        startKickoff(state.celebrateSide === SIDE_HOME ? SIDE_AWAY : SIDE_HOME);
      }
      return events;
    }
    if (state.phase === PHASE_OVER) return events;
    if (state.phase === PHASE_KICKOFF) {
      state.phaseTimer -= dt;
      for (const player of players) movePlayer(player, player.homeX, player.homeY, false, dt);
      if (state.phaseTimer <= 0) {
        state.phase = PHASE_PLAY;
        refreshControlled();
      }
      return events;
    }

    // --- the clock runs only while the ball is in play ---
    state.elapsed += dt;
    state.remaining = Math.max(0, MATCH_SECONDS - state.elapsed);
    if (state.remaining <= 0) {
      state.phase = PHASE_OVER;
      return EVENT_FULLTIME;
    }

    const carrier = ball.owner;
    const controlled = state.controlled;

    // --- human actions, only when the controlled player has the ball ---
    if (carrier && carrier === controlled) {
      const steer = control.steer || { x: 0, y: 0 };
      if (control.pass) events |= doPass(carrier, pickReceiver(carrier, steer) ?? carrier, false);
      else if (control.through) {
        const target = furthestForward(carrier);
        if (target) events |= doPass(carrier, target, true);
      }
      if (control.click) {
        const goalX = attackGoalX(carrier.side);
        const inGoalMouth = Math.abs(control.click.y - PITCH.centreY) < PITCH.goalHalf + 30
          && ((goalX > PITCH.centreX && control.click.x > PITCH.right - 40)
            || (goalX < PITCH.centreX && control.click.x < PITCH.left + 40));
        if (inGoalMouth) {
          carrier.aimLean = clamp((control.click.y - PITCH.centreY) * 0.5, -40, 40);
          events |= doShoot(carrier, 0.55);
          carrier.aimLean = 0;
        } else {
          const mates = (carrier.side === SIDE_HOME ? teams.home : teams.away)
            .filter((mate) => mate !== carrier && mate.role !== 'GK');
          let best = mates[0];
          for (const mate of mates) {
            if (distance(mate.x, mate.y, control.click.x, control.click.y)
              < distance(best.x, best.y, control.click.x, control.click.y)) best = mate;
          }
          if (best) {
            launchBall(ball.x, ball.y, control.click.x, control.click.y, BALL.passSpeed, 0);
            ball.arriveX = control.click.x;
            ball.arriveY = control.click.y;
            state.lane = { fromX: carrier.x, fromY: carrier.y, toX: control.click.x, toY: control.click.y, through: false };
            state.laneAge = 0;
            state.passTarget = best;
            state.passSide = carrier.side;
            state.passAt = state.elapsed;
            const stats = carrier.side === SIDE_HOME ? state.stats.home : state.stats.away;
            stats.passes += 1;
            events |= EVENT_PASS;
          }
        }
      }
      // Shooting: hold C to charge, release to strike. A quick tap is a weak shot.
      if (control.shootHeld) {
        state.shotCharging = Math.min(BALL.shootChargeMax, state.shotCharging + dt);
      } else if (state.prevShootHeld && state.shotCharging > 0.12) {
        carrier.aimLean = clamp((control.steer?.y ?? 0) * 55, -55, 55);
        events |= doShoot(carrier, state.shotCharging / BALL.shootChargeMax);
        carrier.aimLean = 0;
        state.shotCharging = 0;
      } else {
        state.shotCharging = 0;
      }
      state.prevShootHeld = control.shootHeld;
    } else {
      state.shotCharging = 0;
      state.prevShootHeld = false;
    }

    // --- brains: support runs, pressing, keeper, loose-ball chase ---
    const homeCarrier = ball.owner && ball.owner.side === SIDE_HOME ? ball.owner : null;
    const awayCarrier = ball.owner && ball.owner.side === SIDE_AWAY ? ball.owner : null;
    if (homeCarrier) {
      planSupportRuns(homeCarrier, teams.home, ball);
      planPressing(teams.away, homeCarrier, teams.home, ball);
    } else if (awayCarrier) {
      planSupportRuns(awayCarrier, teams.away, ball);
      planPressing(teams.home, awayCarrier, teams.away, ball);
    } else {
      planLooseBall(teams.home.filter((p) => p.role !== 'GK'), ball);
      planLooseBall(teams.away.filter((p) => p.role !== 'GK'), ball);
    }
    planKeeper(teams.home[0], ball, state.shotIncoming);
    planKeeper(teams.away[0], ball, state.shotIncoming);
    // The intended receiver runs to meet the pass, not to his support spot:
    // he waits at the end of the lane, where the ball is going to settle.
    if (!ball.owner && state.passTarget && state.lane) {
      state.passTarget.runTargetX = clamp(state.lane.toX, PITCH.left, PITCH.right);
      state.passTarget.runTargetY = clamp(state.lane.toY, PITCH.top, PITCH.bottom);
    }

    // --- move everybody: the human steers the controlled player by hand ---
    // A carrier nobody steers (the away side, always) dribbles at goal himself:
    // he passes when a defender closes in and shoots when he is in range.
    if (ball.owner && ball.owner !== controlled) {
      const carrier = ball.owner;
      const goalX = attackGoalX(carrier.side);
      const distGoal = distance(carrier.x, carrier.y, goalX, PITCH.centreY);
      const foes = carrier.side === SIDE_HOME ? teams.away : teams.home;
      let nearestFoe = Infinity;
      for (const foe of foes) {
        if (foe.role !== 'GK') nearestFoe = Math.min(nearestFoe, distance(carrier.x, carrier.y, foe.x, foe.y));
      }
      if (nearestFoe < 36 && random() < 0.09) {
        const receiver = pickReceiver(carrier, { x: goalX > PITCH.centreX ? 1 : -1, y: 0 });
        if (receiver) events |= doPass(carrier, receiver, false);
      } else if (distGoal < 300 && Math.abs(carrier.y - PITCH.centreY) < 150 && random() < 0.09) {
        // Pick a corner, like a striker would, instead of shooting at the keeper.
        carrier.aimLean = (random() < 0.5 ? -1 : 1) * (28 + random() * 22);
        events |= doShoot(carrier, 0.35 + random() * 0.45);
        carrier.aimLean = 0;
      }
    }
    for (const player of players) {
      if (player === controlled) {
        const steer = control.steer || { x: 0, y: 0 };
        const len = Math.hypot(steer.x, steer.y) || 1;
        const tx = player.x + (steer.x / len) * 60;
        const ty = player.y + (steer.y / len) * 60;
        movePlayer(player, tx, ty, control.sprint && (steer.x !== 0 || steer.y !== 0), dt);
      } else if (ball.owner === player) {
        // The AI carrier dribbles at the goal he attacks.
        const goalX = attackGoalX(player.side);
        const tx = goalX + (goalX > PITCH.centreX ? -60 : 60);
        const ty = PITCH.centreY + (player.y - PITCH.centreY) * 0.55;
        movePlayer(player, tx, ty, distance(player.x, player.y, goalX, PITCH.centreY) > 380, dt);
      } else if (player.role === 'GK') {
        moveTowardTarget(player, KEEPER.trackSpeed, dt);
        // A keeper dives at a shot on his goal: after a beat of reaction he
        // goes for where the ball will cross the line, and only along it.
        if (state.shotIncoming && !ball.owner && state.elapsed - state.shotAt > KEEPER.reaction) {
          const goalX = defendGoalX(player.side);
          const headingHome = (goalX > PITCH.centreX && ball.vx > 0)
            || (goalX < PITCH.centreX && ball.vx < 0);
          if (headingHome && ball.vx !== 0 && distance(player.x, player.y, ball.x, ball.y) < 230) {
            const flight = (goalX - ball.x) / ball.vx;
            const crossY = ball.y + ball.vy * Math.max(0, flight);
            const diveY = clamp(crossY, PITCH.centreY - 70, PITCH.centreY + 70);
            player.y += clamp(diveY - player.y, -1, 1) * KEEPER.diveSpeed * dt;
            player.y = clamp(player.y, PITCH.centreY - 78, PITCH.centreY + 78);
          }
        }
      } else if (ball.owner && player.side === ball.owner.side) {
        moveTowardTarget(player, PLAYER.walkSpeed * 0.92, dt);
      } else {
        const wantSprint = player.pressing === true;
        moveTowardTarget(player, wantSprint ? PLAYER.sprintSpeed * 0.92 : PLAYER.walkSpeed * 0.95, dt);
        player.pressing = false;
      }
    }

    // --- the ball ---
    if (ball.owner) dribbleBall(ball.owner);
    else {
      const crossed = updateLooseBall(dt);
      if (crossed === 'goal-home') events |= scoreGoal(SIDE_HOME);
      else if (crossed === 'goal-away') events |= scoreGoal(SIDE_AWAY);
      else {
        const trapped = tryTrap();
        if (trapped === 'save') events |= EVENT_SAVE;
      }
    }
    events |= tryTackle(dt);

    return events;
  }

  reset();
  return {
    state, reset, step, pickReceiver, furthestForward, doPass, doShoot, scoreGoal, startKickoff,
  };
}

/** The clock as "MM:SS" counting down. */
export function clockText(state) {
  const total = Math.ceil(state.remaining);
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

/**
 * The demo pilot: drives the controlled player the way a decent amateur would —
 * chase the ball, pass when pressed, shoot in range. Used by the screenshot
 * scenes and the title-screen backdrop, never by the human's own input.
 */
export function autopilotControl(match) {
  const state = match.state;
  const controlled = state.controlled;
  const ball = state.ball;
  const control = {
    steer: { x: 0, y: 0 }, sprint: false, pass: false, through: false,
    shootHeld: false, click: null,
  };
  if (!controlled || state.phase !== PHASE_PLAY) return control;
  const goalX = attackGoalX(SIDE_HOME);
  const distGoal = distance(controlled.x, controlled.y, goalX, PITCH.centreY);
  if (ball.owner === controlled) {
    // Dribble at the goal; pass if a defender is on top of us, shoot in range.
    // A pass is one kick, not one a step: the pilot waits a beat between passes.
    const nearestFoe = state.teams.away
      .filter((p) => p.role !== 'GK')
      .reduce((best, p) => Math.min(best, distance(controlled.x, controlled.y, p.x, p.y)), Infinity);
    if (distGoal < 240 && Math.abs(controlled.y - PITCH.centreY) < 150) {
      // Wind up a shot every few seconds, aiming at alternate corners.
      control.shootHeld = state.elapsed % 3 < 0.6;
      if (state.elapsed % 3 >= 0.6 && state.shotCharging > 0.12) control.shootHeld = false;
      const corner = state.stats.home.shots % 2 === 0 ? 0.7 : -0.7;
      const tx = goalX - controlled.x;
      const ty = PITCH.centreY - controlled.y;
      const len = Math.hypot(tx, ty) || 1;
      control.steer = { x: tx / len, y: corner };
    } else {
      if (nearestFoe < 70 && state.elapsed - state.lastPassAt > 0.8) control.pass = true;
      const tx = goalX - controlled.x;
      const ty = PITCH.centreY - controlled.y;
      const len = Math.hypot(tx, ty) || 1;
      control.steer = { x: tx / len, y: ty / len };
    }
    control.sprint = distGoal > 340;
  } else {
    // Chase the ball.
    const tx = ball.x - controlled.x;
    const ty = ball.y - controlled.y;
    const len = Math.hypot(tx, ty) || 1;
    control.steer = { x: tx / len, y: ty / len };
    control.sprint = Math.hypot(tx, ty) > 160;
  }
  return control;
}
