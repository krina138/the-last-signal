/**
 * CelebrationManager renders reusable, non-blocking visual celebrations
 * (confetti + sparkles + animated SVG checkmark + smooth banner) upon puzzle completion.
 *
 * Strictly visual-only (no cheering/music) so gameplay audio & movement stay uninterrupted.
 */
export class CelebrationManager {
  constructor() {
    this.canvas = document.getElementById('puzzle-celebration-canvas');
    this.banner = document.getElementById('puzzle-celebration-banner');
    this.titleEl = document.getElementById('puzzle-celebration-title');
    this.subtitleEl = document.getElementById('puzzle-celebration-subtitle');

    this._triggeredKeys = new Set();
    this._rafId = null;
    this._hideTimer = null;
    this._particles = [];
    this._endMs = 0;
  }

  /**
   * Triggers a 2.6-second visual celebration once per puzzle key per playthrough.
   * @param {Object} opts
   * @param {string} opts.key - Unique puzzle identifier ('puzzle1'..'puzzle4')
   * @param {string} opts.title - Headline (e.g. 'ACCESS GRANTED')
   * @param {string} opts.subtitle - Sub-label (e.g. 'PUZZLE 1/4 COMPLETED')
   * @param {boolean} [opts.grand=false] - Larger burst for Puzzle 4
   */
  trigger({ key, title, subtitle, grand = false }) {
    if (!key || this._triggeredKeys.has(key)) return;
    this._triggeredKeys.add(key);

    if (this._hideTimer !== null) {
      window.clearTimeout(this._hideTimer);
      this._hideTimer = null;
    }

    if (this.banner && this.titleEl && this.subtitleEl) {
      this.titleEl.textContent = title;
      this.subtitleEl.textContent = subtitle;
      this.banner.classList.remove('hidden', 'active', 'fading', 'grand');
      if (grand) this.banner.classList.add('grand');
      // Force CSS animation restart for the SVG checkmark & entrance transition
      void this.banner.offsetWidth;
      this.banner.classList.add('active');

      this._hideTimer = window.setTimeout(() => {
        this.banner.classList.add('fading');
        this._hideTimer = window.setTimeout(() => {
          this.banner.classList.add('hidden');
          this.banner.classList.remove('active', 'fading', 'grand');
          this._hideTimer = null;
        }, 480);
      }, grand ? 2450 : 2100);
    }

    this._spawnParticles(grand);
  }

  _spawnParticles(grand) {
    if (!this.canvas) return;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) return;

    this.canvas.width = window.innerWidth;
    this.canvas.height = window.innerHeight;

    const palette = ['#A18449', '#d8c08d', '#641C35', '#380D1D', '#f2ebe3'];
    const cx = this.canvas.width * 0.5;
    const cy = 62;

    const confettiCount = grand ? 84 : 46;
    const sparkleCount = grand ? 36 : 20;

    for (let i = 0; i < confettiCount; i++) {
      const spread = (Math.random() - 0.5) * Math.PI * (grand ? 1.15 : 0.95);
      const speed = (grand ? 190 : 140) + Math.random() * (grand ? 280 : 210);
      this._particles.push({
        type: 'confetti',
        x: cx + (Math.random() - 0.5) * 140,
        y: cy + (Math.random() - 0.5) * 20,
        vx: Math.sin(spread) * speed,
        vy: -Math.abs(Math.cos(spread)) * speed * 0.45 + Math.random() * 40,
        w: 6 + Math.random() * 5,
        h: 3.5 + Math.random() * 3.5,
        flip: Math.random() * Math.PI * 2,
        flipSpeed: 3.0 + Math.random() * 3.5,
        rot: Math.random() * Math.PI * 2,
        color: i % 2 === 0 ? '#d8c08d' : palette[i % palette.length],
        alpha: 0.92,
      });
    }

    for (let i = 0; i < sparkleCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 50 + Math.random() * (grand ? 190 : 130);
      this._particles.push({
        type: 'sparkle',
        x: cx + (Math.random() - 0.5) * 180,
        y: cy + (Math.random() - 0.5) * 32,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed * 0.6,
        r: 1.5 + Math.random() * 2.1,
        phase: Math.random() * Math.PI * 2,
        alpha: 0.95,
      });
    }

    this._endMs = Math.max(this._endMs, performance.now() + (grand ? 2900 : 2500));

    if (this._rafId === null) {
      let lastMs = performance.now();
      const tick = (now) => {
        if (this.canvas.width !== window.innerWidth || this.canvas.height !== window.innerHeight) {
          this.canvas.width = window.innerWidth;
          this.canvas.height = window.innerHeight;
        }
        const dt = Math.min(0.05, (now - lastMs) / 1000);
        lastMs = now;
        const remaining = (this._endMs - now) / 1000;
        const fade = remaining < 0.65 ? Math.max(0, remaining / 0.65) : 1;

        ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

        for (const p of this._particles) {
          if (p.type === 'confetti') {
            p.vx *= Math.pow(0.38, dt);
            p.vy += 280 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            p.flip += p.flipSpeed * dt;
            p.rot += 1.4 * dt;

            ctx.save();
            ctx.translate(p.x, p.y);
            ctx.rotate(p.rot);
            ctx.scale(1, Math.max(0.22, Math.abs(Math.cos(p.flip))));
            ctx.globalAlpha = p.alpha * fade;
            ctx.fillStyle = p.color;
            ctx.fillRect(-p.w * 0.5, -p.h * 0.5, p.w, p.h);
            ctx.restore();
          } else {
            p.vx *= Math.pow(0.45, dt);
            p.vy += 65 * dt;
            p.x += p.vx * dt;
            p.y += p.vy * dt;
            const twinkle = 0.45 + 0.55 * Math.sin(now * 0.012 + p.phase);

            ctx.save();
            ctx.globalAlpha = p.alpha * twinkle * fade;
            ctx.fillStyle = '#f2ebe3';
            ctx.beginPath();
            ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
          }
        }

        if (now < this._endMs && this._particles.length > 0) {
          this._rafId = requestAnimationFrame(tick);
        } else {
          this._particles = [];
          ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
          this._rafId = null;
        }
      };

      this._rafId = requestAnimationFrame(tick);
    }
  }

  /**
   * Resets all puzzle celebration flags, animations, banners, and particles for a New Game.
   */
  reset() {
    this._triggeredKeys.clear();
    this._particles = [];
    this._endMs = 0;

    if (this._hideTimer !== null) {
      window.clearTimeout(this._hideTimer);
      this._hideTimer = null;
    }
    if (this._rafId !== null) {
      cancelAnimationFrame(this._rafId);
      this._rafId = null;
    }
    if (this.banner) {
      this.banner.classList.add('hidden');
      this.banner.classList.remove('active', 'fading', 'grand');
    }
    if (this.canvas) {
      const ctx = this.canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}
