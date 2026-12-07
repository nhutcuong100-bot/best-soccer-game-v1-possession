// The screenshot scenes behind ?shot=cover|pass|goal|end. Each one plays the
// real rules forward from a fresh match, steered by the demo pilot, so the frame
// is what a real game looks like and the same seed always gives the same frame.
// ?shot=cover: mid-match, the ball moving between two Lantern Rovers.
// ?shot=pass: frozen a beat after a through ball is launched, lane drawn.
// ?shot=goal: the moment after a goal, the crowd on its feet, GOAL! on screen.
// ?shot=end: the full-time panel, final score and match stats.
import { EVENT_FULLTIME, EVENT_GOAL, EVENT_PASS, PHASE_CELEBRATE, PHASE_OVER, PHASE_PLAY, autopilotControl } from './match.js';
import { PITCH, STEP } from './config.js';
import { SCREEN_OVER, SCREEN_PLAY } from './render.js';
import { SIDE_HOME } from './teams.js';

const COVER_SECONDS = 21;
const PASS_LIMIT_SECONDS = 45;
const GOAL_LIMIT_SECONDS = 110;

/** Step the match with the demo pilot until `stop` says so, or `limit` runs out. */
function playForward(match, seconds, stop) {
  const steps = Math.floor(seconds / STEP);
  for (let index = 0; index < steps; index += 1) {
    const events = match.step(STEP, autopilotControl(match));
    if (stop && stop(events, match)) return true;
  }
  return false;
}

/**
 * Set `match` to the named scene and return the screen to draw over it and the
 * best result to show. Any other name stages the cover.
 */
export function stageShot(name, match) {
  match.reset();
  if (name === 'end') {
    // The whole match, played out to the whistle, so the panel's passes and
    // shots are a real two minutes of football, not a fast-forward.
    playForward(match, 140, (events) => (events & EVENT_FULLTIME) !== 0);
    const home = match.state.score.home;
    const away = match.state.score.away;
    return { screen: SCREEN_OVER, best: `LAN ${home} — ${away} TID` };
  }
  if (name === 'goal') {
    const scored = playForward(match, GOAL_LIMIT_SECONDS, (events) => (events & EVENT_GOAL) !== 0);
    if (!scored) {
      // No goal fell in open play: finish one the honest way, a shot from range.
      const state = match.state;
      const shooter = state.teams.home[4];
      state.ball.owner = shooter;
      state.ball.x = shooter.x;
      state.ball.y = shooter.y;
      match.doShoot(shooter, 0.9);
      playForward(match, 3, (events) => (events & EVENT_GOAL) !== 0);
    }
    if (match.state.phase !== PHASE_CELEBRATE) {
      // Even the forced shot missed: put the goal in by the rule itself.
      match.scoreGoal(SIDE_HOME);
    }
    // Let the celebration breathe for half a second: crowd mid-jump, ball in net.
    for (let index = 0; index < 30; index += 1) match.step(STEP, autopilotControl(match));
    return { screen: SCREEN_PLAY, best: 'LAN 2 — 1 TID' };
  }
  if (name === 'pass') {
    // A pass in open play, not at kickoff: wait until the match has settled
    // and a proper pass (not a lay-off) is launched, then freeze a blink
    // after it, the ball mid-flight, lane drawn. If the ball is trapped
    // before the blink is over, wait for the next pass instead.
    const qualifying = (events, m) => {
      if ((events & EVENT_PASS) === 0 || m.state.elapsed <= 10 || !m.state.lane) return false;
      const lane = m.state.lane;
      // A proper midfield pass, not a lay-off and not a clearance off the line.
      return Math.hypot(lane.toX - lane.fromX, lane.toY - lane.fromY) > 150
        && Math.abs(lane.fromX - PITCH.centreX) < 350;
    };
    let framed = false;
    for (let attempt = 0; attempt < 8 && !framed; attempt += 1) {
      const passed = playForward(match, PASS_LIMIT_SECONDS, qualifying);
      if (!passed) break;
      for (let index = 0; index < 6; index += 1) match.step(STEP, autopilotControl(match));
      framed = !match.state.ball.owner;
    }
    if (!framed) {
      // Nobody left a pass in flight: launch a through ball from the pilot's hands.
      const state = match.state;
      const carrier = state.ball.owner ?? state.teams.home[3];
      state.ball.owner = carrier;
      const target = match.furthestForward(carrier);
      if (target) match.doPass(carrier, target, true);
      for (let index = 0; index < 6; index += 1) match.step(STEP, autopilotControl(match));
    }
    return { screen: SCREEN_PLAY, best: 0 };
  }
  // Cover: a live mid-match frame, both teams in shape, ball in play. Stop on
  // a pass once the match has settled and the ball is in the middle third, so
  // the frame shows the game being built, not a duel in a corner.
  const covered = playForward(match, 40, (events, m) =>
    (events & EVENT_PASS) !== 0 && m.state.elapsed > 8
    && Math.abs(m.state.ball.x - PITCH.centreX) < 320);
  if (!covered) playForward(match, COVER_SECONDS, null);
  if (match.state.phase === PHASE_CELEBRATE) {
    for (let index = 0; index < 170; index += 1) match.step(STEP, autopilotControl(match));
  }
  return { screen: SCREEN_PLAY, best: 0 };
}

export { PHASE_OVER, PHASE_PLAY };
