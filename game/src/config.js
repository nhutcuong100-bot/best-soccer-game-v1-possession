// Every tuning number, colour and name in one place. The pitch is a fixed 1280x720
// logical area; the renderer scales it to the window, so no rule below depends on
// the screen size. All names are invented for this game: no real club, player or
// stadium name appears anywhere.

export const FIELD = { width: 1280, height: 720 };
export const PITCH = {
  left: 90, top: 96, right: 1190, bottom: 624,
  goalDepth: 26, goalHalf: 62, // goal mouth half-height
  centreX: 640, centreY: 360,
  boxDepth: 118, boxHalf: 168, // penalty box
  sixDepth: 52, sixHalf: 88, // six-yard box
  spotX: 1022, // penalty spot distance from each goal line
};

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** A full match lasts two real minutes; the clock counts down to full time. */
export const MATCH_SECONDS = 120;

export const BALL = {
  radius: 7,
  friction: 0.62, // loose-ball speed kept per second
  dribbleOffset: 15, // how far ahead of the carrier's feet the ball sits
  pickupRadius: 20,
  passSpeed: 470,
  throughSpeed: 600,
  shootSpeed: 780,
  shootChargeMax: 1.0, // seconds of holding C for a full-power shot
};

export const PLAYER = {
  radius: 13,
  walkSpeed: 205,
  sprintSpeed: 315,
  accel: 1500,
  staminaMax: 100,
  sprintDrain: 34, // per second while sprinting
  staminaRegen: 15, // per second while not sprinting
  tiredBelow: 25, // under this, top speed drops
  tiredFactor: 0.72,
  tackleRadius: 26,
  tackleHold: 0.5, // seconds pressed on the carrier before the ball spills
  trapRadius: 26, // how close a receiver must be to trap a pass
};

/** How far a pass may lead its receiver, and how the passer picks a target. */
export const PASSING = {
  shortLead: 26,
  throughLead: 95,
  laneShowSeconds: 0.55, // how long the pass lane stays drawn
};

/** Goalkeeper behaviour: how far off the line he comes, and how fast he dives. */
export const KEEPER = {
  lineOffset: 26,
  trackSpeed: 140,
  diveSpeed: 200,
  saveRadius: 30,
  reaction: 0.15, // seconds before the keeper starts his dive
};

export const HOME_TEAM = {
  short: 'LAN',
  name: 'Lantern Rovers',
  shirt: '#f2b705',
  shorts: '#1d2a52',
  socks: '#f2b705',
  skin: ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#6b4423'],
};

export const AWAY_TEAM = {
  short: 'TID',
  name: 'Tidebreakers',
  shirt: '#0e7c7b',
  shorts: '#f4f1e8',
  socks: '#0e7c7b',
  skin: ['#8d5524', '#c68642', '#e0ac69', '#f1c27d', '#6b4423'],
};

export const STADIUM = 'Lantern Quay';

/** Original player names, invented for this game. */
export const HOME_SQUAD = [
  { name: 'Maro Vell', role: 'GK', number: 1 },
  { name: 'Ilya Kett', role: 'DF', number: 4 },
  { name: 'Sana Odu', role: 'DF', number: 5 },
  { name: 'Pip Marlowe', role: 'MF', number: 8 },
  { name: 'Tomas Rill', role: 'FW', number: 9 },
];

export const AWAY_SQUAD = [
  { name: 'Bram Holt', role: 'GK', number: 1 },
  { name: 'Nia Voss', role: 'DF', number: 3 },
  { name: 'Kell Darn', role: 'DF', number: 6 },
  { name: 'Odo Finch', role: 'MF', number: 7 },
  { name: 'Ruth Calder', role: 'FW', number: 10 },
];

/** Kickoff shape, as fractions of the pitch: [x, y] per role, home attacking right. */
export const FORMATION_HOME = [
  [0.06, 0.5], // GK
  [0.28, 0.3], // DF
  [0.28, 0.7], // DF
  [0.46, 0.5], // MF
  [0.62, 0.5], // FW
];
export const FORMATION_AWAY = [
  [0.94, 0.5],
  [0.72, 0.3],
  [0.72, 0.7],
  [0.54, 0.5],
  [0.38, 0.5],
];

export const PALETTE = {
  backdrop: '#0d1a12',
  standTop: '#22303f',
  standBottom: '#22303f',
  grassA: '#3d9b4f',
  grassB: '#358a46',
  line: 'rgba(255,255,255,0.85)',
  lineFaint: 'rgba(255,255,255,0.28)',
  goalNet: 'rgba(255,255,255,0.9)',
  ball: '#f8f8f2',
  ballShadow: 'rgba(0,0,0,0.3)',
  panel: '#101820',
  panelEdge: '#2b3a45',
  text: '#f2f5f0',
  muted: '#9fb3a4',
  accent: '#ffd23f',
  homeCrowd: ['#f2b705', '#e86a33', '#f4f1e8', '#7fb069'],
  awayCrowd: ['#0e7c7b', '#e8e8e8', '#5aa9a0', '#c96f4a'],
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best result is kept between visits (this browser only). */
export const BEST_KEY = 'lantern-quay.best';
