// The two squads: who plays, where they start, and what a player carries.
// No drawing and no browser in here — just the team sheets and the kickoff shape.
import { AWAY_SQUAD, FORMATION_AWAY, FORMATION_HOME, HOME_SQUAD, PITCH, PLAYER } from './config.js';

export const SIDE_HOME = 0;
export const SIDE_AWAY = 1;

/** Build one player's state from a squad line and a formation slot. */
function makePlayer(squadLine, slot, side, skin) {
  const x = PITCH.left + (PITCH.right - PITCH.left) * slot[0];
  const y = PITCH.top + (PITCH.bottom - PITCH.top) * slot[1];
  return {
    name: squadLine.name,
    role: squadLine.role,
    number: squadLine.number,
    side,
    skin,
    homeX: x,
    homeY: y,
    x,
    y,
    vx: 0,
    vy: 0,
    stamina: PLAYER.staminaMax,
    sprinting: false,
    tackleTimer: 0,
    runTargetX: x,
    runTargetY: y,
  };
}

/** Both teams, in kickoff shape, home attacking the right-hand goal. */
export function createTeams(random) {
  const home = HOME_SQUAD.map((line, index) =>
    makePlayer(line, FORMATION_HOME[index], SIDE_HOME, pickSkin(random, index)));
  const away = AWAY_SQUAD.map((line, index) =>
    makePlayer(line, FORMATION_AWAY[index], SIDE_AWAY, pickSkin(random, index)));
  return { home, away };
}

function pickSkin(random, index) {
  // A stable skin per shirt number, not per frame: shuffle once at kickoff.
  const skins = ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#6b4423'];
  return skins[Math.floor(random() * skins.length + index * 0.0001) % skins.length];
}

/** All ten players in one list, home first. */
export function allPlayers(teams) {
  return teams.home.concat(teams.away);
}

/** Where a side's goal mouth sits: home defends the left goal, attacks the right. */
export function attackGoalX(side) {
  return side === SIDE_HOME ? PITCH.right : PITCH.left;
}

export function defendGoalX(side) {
  return side === SIDE_HOME ? PITCH.left : PITCH.right;
}
