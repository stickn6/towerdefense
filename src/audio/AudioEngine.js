/**
 * Procedural audio (WebAudio, no asset files). Placeholder implementation — the audio pass
 * replaces this with a full SFX + generative music system with the same public API:
 *
 *   audio.unlock()                      // call from a user gesture (App does it on first pointerdown)
 *   audio.play(name, { volume, pitch }) // one-shot SFX by name
 *   audio.playMusic(trackId)            // 'menu' | world theme.music id ; null stops
 *   audio.setVolumes({ master, music, sfx, muted })
 * It listens to app.bus 'levelStarted' to hook game events.
 */
export class AudioEngine {
  constructor(app) {
    this.app = app;
    this.ctx = null;
    this.master = null;
    this.sfxGain = null;
    this.musicGain = null;
    this._offs = [];
    const unlock = () => {
      this.unlock();
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    app.bus.on('levelStarted', ({ game }) => this._hookGame(game));
    app.bus.on('levelExited', () => this._unhook());
    app.bus.on('settingsChanged', () => this.applySettings());
  }

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.master);
    this.musicGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.applySettings();
  }

  applySettings() {
    if (!this.ctx) return;
    const s = this.app.settings;
    this.master.gain.value = s.muted ? 0 : s.masterVolume;
    this.sfxGain.gain.value = s.sfxVolume;
    this.musicGain.gain.value = s.musicVolume;
  }

  setVolumes() {
    this.applySettings();
  }

  playMusic() {}

  play(name, opts = {}) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    const freq = { click: 660, build: 330, shoot: 880, hit: 220, kill: 440, explode: 90, lose: 110, win: 520 }[name] || 440;
    o.type = name === 'explode' ? 'sawtooth' : 'triangle';
    o.frequency.setValueAtTime(freq * (opts.pitch ?? 1), t);
    o.frequency.exponentialRampToValueAtTime(freq * 0.5 * (opts.pitch ?? 1), t + 0.12);
    g.gain.setValueAtTime(0.12 * (opts.volume ?? 1), t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15);
    o.connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + 0.16);
  }

  _hookGame(game) {
    this._unhook();
    this._offs.push(game.on('towerBuilt', () => this.play('build')));
    this._offs.push(game.on('enemyKilled', () => this.play('kill', { volume: 0.4, pitch: 0.8 + Math.random() * 0.4 })));
    this._offs.push(game.on('victory', () => this.play('win')));
    this._offs.push(game.on('defeat', () => this.play('lose')));
  }

  _unhook() {
    for (const off of this._offs) off();
    this._offs = [];
  }
}
