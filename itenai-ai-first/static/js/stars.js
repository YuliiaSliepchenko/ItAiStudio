/* ITENAI Starfield: dependency-free Canvas 2D with mouse-reactive spectral color. */
(() => {
  const canvas = document.querySelector('#starfield');
  if (!canvas) return;
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const pointer = { x: -9999, y: -9999, active: false };
  const palette = [[158, 94, 243], [226, 107, 212], [98, 223, 252], [103, 117, 250]];
  let stars = [], width = 0, height = 0, dpr = 1, frame = 0, raf = 0, playing = true;
  const random = (a, b) => a + Math.random() * (b - a);
  const mix = (a, b, t) => a + (b - a) * t;
  function resize() {
    width = innerWidth; height = innerHeight;
    dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const density = width < 680 ? 0.00012 : 0.00018;
    const count = Math.min(330, Math.max(55, Math.round(width * height * density)));
    stars = Array.from({ length: count }, () => ({
      x: random(0, width), y: random(0, height), baseX: 0, baseY: 0,
      r: random(.35, 1.65), alpha: random(.15, .8), phase: random(0, 7),
      speed: random(.002, .014), hue: Math.floor(random(0, palette.length)), influence: 0,
      drift: random(.04, .3)
    }));
  }
  function draw() {
    frame++;
    ctx.fillStyle = '#060a1c'; ctx.fillRect(0, 0, width, height);
    const radius = width < 680 ? 155 : 235;
    if (pointer.active) {
      const halo = ctx.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, radius * 1.5);
      halo.addColorStop(0, 'rgba(101, 64, 198, 0.11)'); halo.addColorStop(.5, 'rgba(89, 47, 151, 0.035)'); halo.addColorStop(1, 'rgba(40, 30, 95, 0)');
      ctx.fillStyle = halo; ctx.fillRect(0, 0, width, height);
    }
    stars.forEach(s => {
      let dx = pointer.x - s.x, dy = pointer.y - s.y;
      const distance = Math.hypot(dx, dy);
      const near = pointer.active ? Math.max(0, 1 - distance / radius) : 0;
      s.influence = mix(s.influence, near, near > s.influence ? .12 : .035);
      const t = Math.sin(frame * s.speed + s.phase);
      let x = s.x + Math.sin(frame * .002 + s.phase) * s.drift * 5;
      let y = s.y + Math.cos(frame * .0015 + s.phase) * s.drift * 5;
      if (distance > 1 && near) { x -= dx / distance * near * 17; y -= dy / distance * near * 17; }
      const base = palette[s.hue], excited = palette[(s.hue + 2) % palette.length];
      const c = base.map((v, i) => Math.round(mix(v, excited[i], s.influence)));
      const glow = s.influence * 12;
      const a = Math.min(1, (s.alpha + t * .12) * (1 + s.influence * 1.2));
      if (s.influence > .07) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, glow + 5);
        g.addColorStop(0, `rgba(${c.join(',')},${.2 * s.influence})`);
        g.addColorStop(1, `rgba(${c.join(',')},0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, glow + 5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = `rgba(${c.join(',')},${a})`;
      ctx.beginPath(); ctx.arc(x, y, s.r + s.influence * 1.65, 0, Math.PI * 2); ctx.fill();
    });
    if (playing && !reduced.matches) raf = requestAnimationFrame(draw);
  }
  addEventListener('pointermove', e => { if (e.pointerType !== 'touch') { pointer.x = e.clientX; pointer.y = e.clientY; pointer.active = true; if (reduced.matches) draw(); } }, { passive: true });
  document.addEventListener('pointerleave', () => { pointer.active = false; if (reduced.matches) draw(); });
  addEventListener('resize', () => { resize(); if (reduced.matches) draw(); });
  document.addEventListener('visibilitychange', () => { playing = !document.hidden; cancelAnimationFrame(raf); if (playing) draw(); });
  reduced.addEventListener?.('change', () => { cancelAnimationFrame(raf); draw(); });
  resize(); draw();
})();
