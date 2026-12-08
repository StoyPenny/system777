let ctx: AudioContext | null = null;

function ac(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    if (!ctx) {
      ctx = new (window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(
  freq: number,
  startOffset: number,
  duration: number,
  type: OscillatorType = "square",
  vol = 0.25
) {
  const a = ac();
  if (!a) return;
  const osc = a.createOscillator();
  const gain = a.createGain();
  osc.connect(gain);
  gain.connect(a.destination);
  osc.type = type;
  osc.frequency.value = freq;
  const t = a.currentTime + startOffset;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  osc.start(t);
  osc.stop(t + duration + 0.01);
}

function noise(startOffset: number, duration: number, vol = 0.35, highpass = 2000) {
  const a = ac();
  if (!a) return;
  const frames = Math.floor(a.sampleRate * duration);
  const buf = a.createBuffer(1, frames, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;
  const filter = a.createBiquadFilter();
  filter.type = "highpass";
  filter.frequency.value = highpass;
  const gain = a.createGain();
  src.connect(filter);
  filter.connect(gain);
  gain.connect(a.destination);
  const t = a.currentTime + startOffset;
  gain.gain.setValueAtTime(vol, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.start(t);
  src.stop(t + duration + 0.01);
}

// ── Public API ───────────────────────────────────────

export function playWin() {
  // Bright ascending jingle
  [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.3, "square", 0.22));
}

export function playBigWin() {
  // Fuller fanfare — extra notes, held longer
  [523, 659, 784, 1047, 1319, 1568, 2093].forEach((f, i) =>
    tone(f, i * 0.08, 0.45, "square", 0.28)
  );
  // Harmony layer
  [659, 784, 1047, 1319].forEach((f, i) =>
    tone(f, 0.3 + i * 0.09, 0.4, "sine", 0.12)
  );
}

export function playLose() {
  // Descending wah-wah
  [392, 330, 262].forEach((f, i) => tone(f, i * 0.14, 0.28, "sawtooth", 0.18));
}

export function playCardFlip() {
  noise(0, 0.04, 0.3, 3000);
  tone(1200, 0, 0.04, "sine", 0.1);
}

export function playTick() {
  tone(900, 0, 0.04, "square", 0.12);
}

export function playChipClick() {
  tone(1400, 0, 0.05, "sine", 0.15);
  noise(0, 0.03, 0.15, 4000);
}

export function playSpinClick() {
  // The big spin button press
  tone(440, 0, 0.08, "square", 0.2);
  tone(550, 0.05, 0.08, "square", 0.15);
}

export function playReelStop(reelIndex: number) {
  // Crisp mechanical thud pitched slightly higher across reels 0..4
  tone(170 + reelIndex * 28, 0, 0.07, "triangle", 0.22);
  noise(0, 0.03, 0.16, 2600);
}

export function playScatterHit(scatterCount: number) {
  // Rising crystalline chime that builds anticipation as scatters land
  const notes = [659, 880, 1175, 1568, 2093];
  const base = notes[Math.min(Math.max(scatterCount - 1, 0), notes.length - 1)];
  tone(base, 0, 0.22, "sine", 0.24);
  tone(base * 1.5, 0.05, 0.24, "triangle", 0.14);
}

export function playBonusTrigger() {
  // Triumphant arcade bonus fanfare
  [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) =>
    tone(f, i * 0.085, 0.35, "square", 0.24)
  );
  [262, 330, 392, 523].forEach((f, i) =>
    tone(f, 0.18 + i * 0.14, 0.45, "triangle", 0.16)
  );
}

export function playScratch() {
  // Short metallic foil rub — filtered noise burst
  const a = ac();
  if (!a) return;
  const duration = 0.045;
  const frames = Math.floor(a.sampleRate * duration);
  const buf = a.createBuffer(1, frames, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
  const src = a.createBufferSource();
  src.buffer = buf;

  const bandpass = a.createBiquadFilter();
  bandpass.type = "bandpass";
  bandpass.frequency.value = 2200 + Math.random() * 1100;
  bandpass.Q.value = 1.6;

  const gain = a.createGain();
  src.connect(bandpass);
  bandpass.connect(gain);
  gain.connect(a.destination);

  const t = a.currentTime;
  gain.gain.setValueAtTime(0.14, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + duration);
  src.start(t);
  src.stop(t + duration + 0.01);
}

export function playQuickReveal() {
  // Crisp metallic foil tear / sweep across the card
  noise(0, 0.18, 0.22, 1800);
  tone(660, 0.04, 0.09, "sine", 0.12);
  tone(990, 0.11, 0.12, "sine", 0.14);
}

// ── Coin Pusher sounds ───────────────────────────────

let lastClinkAt = 0;

export function playCoinDrop() {
  // Bright metallic drop ping
  const base = 1850 + Math.random() * 250;
  tone(base, 0, 0.07, "sine", 0.14);
  tone(base * 1.48, 0.015, 0.05, "triangle", 0.08);
  noise(0, 0.02, 0.1, 4500);
}

export function playCoinClink() {
  // Subtle rate-limited metallic clink when coins settle/collide
  const now = performance.now();
  if (now - lastClinkAt < 55) return;
  lastClinkAt = now;
  const f = 2200 + Math.random() * 900;
  tone(f, 0, 0.035, "sine", 0.06);
}

export function playCoinCollect() {
  // Sparkling dual-tone payout tray chime
  const f = 1318 + Math.random() * 140;
  tone(f, 0, 0.11, "sine", 0.18);
  tone(f * 1.33, 0.055, 0.14, "triangle", 0.16);
}

export function playPrizeCollect() {
  // Rich ascending arpeggio for Ruby/Sapphire/Gold Bar/777
  [784, 988, 1175, 1568, 2093].forEach((f, i) =>
    tone(f, i * 0.055, 0.22, "triangle", 0.2)
  );
}

export function playNudge() {
  // Low mechanical cabinet thump
  tone(110, 0, 0.14, "triangle", 0.3);
  tone(75, 0.03, 0.12, "sine", 0.25);
  noise(0, 0.08, 0.2, 600);
}

// ── Slingo sounds ────────────────────────────────────

export function playSlingoDab() {
  // Crisp upbeat dab chime
  tone(880, 0, 0.08, "triangle", 0.18);
  tone(1319, 0.04, 0.11, "sine", 0.16);
}

export function playSlingoLine(lineCount: number) {
  // Ascending Slingo line fanfare, pitched up as you climb the ladder
  const shift = Math.min(lineCount, 10) * 35;
  [523, 659, 784, 1047].forEach((f, i) =>
    tone(f + shift, i * 0.065, 0.22, "triangle", 0.22)
  );
}

export function playDevilBuzz() {
  // Cheeky low buzzer for a Devil blocker
  tone(195, 0, 0.14, "sawtooth", 0.16);
  tone(145, 0.1, 0.18, "sawtooth", 0.15);
}

// ── Money Wheel sounds ───────────────────────────────

export function playWheelPeg(speedNorm = 0.5) {
  // Crisp leather-flapper-on-wooden-peg clack; pitch lifts slightly at higher speed
  const freq = 620 + Math.min(1, Math.max(0, speedNorm)) * 420;
  tone(freq, 0, 0.028, "triangle", 0.15);
  noise(0, 0.018, 0.16, 2600);
}

// ── Penalty Shootout sounds ──────────────────────────

export function playWhistle() {
  // Referee whistle trill
  tone(2750, 0, 0.14, "sine", 0.14);
  tone(2920, 0.05, 0.12, "sine", 0.12);
  tone(2780, 0.11, 0.14, "sine", 0.14);
}

export function playBallKick() {
  // Punchy leather ball strike
  tone(150, 0, 0.09, "triangle", 0.32);
  tone(82, 0.015, 0.1, "sine", 0.28);
  noise(0, 0.04, 0.22, 1200);
}

export function playGoalCheer(streak = 1) {
  // Ascending stadium horn + energetic crowd roar swell
  const lift = Math.min(streak, 5) * 30;
  [440, 554, 659, 880].forEach((f, i) =>
    tone(f + lift, i * 0.055, 0.24, "sawtooth", 0.14)
  );
  noise(0.06, 0.42, 0.16, 900);
}

export function playKeeperSave() {
  // Muffled glove deflection + crowd groan
  tone(190, 0, 0.08, "triangle", 0.26);
  noise(0, 0.06, 0.22, 1800);
  tone(260, 0.08, 0.18, "sawtooth", 0.14);
  tone(196, 0.2, 0.26, "sawtooth", 0.14);
}



