/**
 * ACHIEVEMENTS (placeholder — expanded by the meta pass).
 * ACHIEVEMENTS = [{ id, name, desc, icon, hidden?, reward?: { stars?: n } , check?(ctx) }]
 * AchievementTracker listens to app/game events and unlocks achievements in the Profile,
 * emitting app.bus 'achievement' { def } for the UI to toast.
 */
export const ACHIEVEMENTS = [
  { id: 'firstWin', name: 'First Victory', desc: 'Win any level.', icon: '🏆' },
];

export class AchievementTracker {
  constructor(app) {
    this.app = app;
    app.bus.on('gameResult', ({ result }) => {
      if (result.won) this.unlock('firstWin');
    });
  }

  unlock(id) {
    const p = this.app.profile;
    if (p.data.achievements[id]) return false;
    const def = ACHIEVEMENTS.find((a) => a.id === id);
    if (!def) return false;
    p.data.achievements[id] = Date.now();
    p.save();
    this.app.bus.emit('achievement', { def });
    return true;
  }
}
