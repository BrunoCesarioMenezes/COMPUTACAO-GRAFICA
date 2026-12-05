const EFFECTS = {
  shoot:      [.20, 410, 79, 'triangle', .48],
  hurt:       [.29, 135, 50, 'sawtooth', .24],
  block:      [.23, 620, 175, 'triangle', .28],
  collect:    [.37, 410, 910, 'sine', .27],
  place:      [.51, 360, 640, 'triangle', .17],
  dragon:     [.39, 510, 130, 'sine', .31],
  guardian:   [.29, 165, 530, 'triangle', .29],
  enemyHit:   [.18, 210, 85, 'triangle', .35],
  enemyDeath: [.69, 142, 35, 'sawtooth', .20],
  door:       [.61, 87, 41, 'triangle', .28],
  portal:     [.91, 225, 35, 'triangle', .36]
};

const MELODY = [62, 69, 65, 67, 57, 64, 62, null, 60, 67, 63, 65, 55, 62, 58, null,
                62, 69, 72, 70, 65, 67, 69, null, 65, 64, 60, 57, 58, 60, 62, null];
const BASS = [38, 45, 36, 43, 38, 46, 41, 38];
const frequency = note => 440 * 2 ** ((note - 69) / 12);

export class AudioSystem {
  constructor() {
    this.musicEnabled = true;
  }

  start() {
    if (!this.context) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return;
      this.context = new Context();
      this.music = this.context.createGain();
      this.music.gain.value = .43;
      this.music.connect(this.context.destination);
      this.beat = 0;
      this.nextNote = this.context.currentTime + .05;
      this.timer = window.setInterval(() => this.scheduleMusic(), 90);
    }
    this.context.resume().catch(() => {});
  }

  // Partitura original de duas vozes, agendada pelo relógio do Web Audio.
  scheduleMusic() {
    if (this.context.state !== 'running') return;
    const now = this.context.currentTime;
    this.nextNote = Math.max(this.nextNote, now);
    while (this.nextNote < now + .18) {
      const note = MELODY[this.beat % MELODY.length];
      if (note !== null) this.tone(this.nextNote, .68, frequency(note), frequency(note), 'triangle', .065, this.music);
      if (this.beat % 4 === 0) {
        const bass = frequency(BASS[Math.floor(this.beat / 4) % BASS.length]);
        this.tone(this.nextNote, 1.5, bass, bass, 'sine', .105, this.music);
      }
      this.beat++;
      this.nextNote += .44;
    }
  }

  toggleMusic() {
    this.musicEnabled = !this.musicEnabled;
    if (this.music) this.music.gain.setTargetAtTime(this.musicEnabled ? .43 : 0, this.context.currentTime, .07);
    return this.musicEnabled;
  }

  play(event) {
    if (!this.context || this.context.state !== 'running') return;
    this.tone(this.context.currentTime, ...EFFECTS[event], this.context.destination);
  }

  tone(start, duration, from, to, type, volume, destination) {
    const oscillator = this.context.createOscillator();
    const envelope = this.context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, start + duration);
    envelope.gain.setValueAtTime(.0001, start);
    envelope.gain.exponentialRampToValueAtTime(volume, start + .014);
    envelope.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(envelope);
    envelope.connect(destination);
    oscillator.start(start);
    oscillator.stop(start + duration);
    oscillator.onended = () => { oscillator.disconnect(); envelope.disconnect(); };
  }
}
