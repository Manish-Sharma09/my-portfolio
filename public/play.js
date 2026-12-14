// The "Play" section: three small cursor games on one canvas.
// Pairs with the .play-* rules in /motion.css. Nothing runs until a visitor
// presses Start, and the loop stops whenever the section is off screen.

const section = document.getElementById('play');
const canvas = section?.querySelector('[data-play-canvas]');

if (section && canvas && canvas.getContext) {
  const ctx = canvas.getContext('2d');
  const root = document.documentElement;
  const stage = section.querySelector('[data-play-stage]');
  const overlay = section.querySelector('[data-play-overlay]');
  const ui = {
    title: section.querySelector('[data-play-title]'),
    blurb: section.querySelector('[data-play-blurb]'),
    result: section.querySelector('[data-play-result]'),
    start: section.querySelector('[data-play-start]'),
    score: section.querySelector('[data-play-score]'),
    best: section.querySelector('[data-play-best]'),
    statLabel: section.querySelector('[data-play-stat-label]'),
    stat: section.querySelector('[data-play-stat]'),
    tabs: Array.from(section.querySelectorAll('[data-game]')),
  };

  const rand = (min, max) => min + Math.random() * (max - min);
  const clamp = (n, min, max) => Math.min(Math.max(n, min), max);
  const TAU = Math.PI * 2;

  let width = 0;
  let height = 0;
  let colors = {};
  const pointer = { x: 0, y: 0, down: false };
  let particles = [];

  // Canvas colours follow the site theme.
  const readColors = () => {
    const style = getComputedStyle(section);
    const pick = (name) => style.getPropertyValue(name).trim();
    colors = {
      ink: pick('--ink'),
      canvas: pick('--canvas'),
      faint: pick('--ink-faint'),
      line: pick('--line-strong'),
      accent: pick('--accent'),
      blue: pick('--accent-2'),
      gold: pick('--accent-3'),
    };
  };

  const burst = (x, y, color, count = 12) => {
    for (let i = 0; i < count; i += 1) {
      const angle = rand(0, TAU);
      const speed = rand(60, 220);
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: 1, color });
    }
  };

  // ------------------------------------------------------------------
  // Sound effects, synthesised with the Web Audio API (no audio files).
  // The audio context is only created after a click, as browsers require.
  // ------------------------------------------------------------------
  const sfx = (() => {
    let audio = null;
    let master = null;
    let hiss = null;
    let muted = false;
    try {
      muted = localStorage.getItem('play-muted') === '1';
    } catch {
      /* storage blocked: sound simply starts on */
    }

    const ready = () => {
      if (muted) return false;
      if (!audio) {
        const AudioCtor = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtor) return false;
        audio = new AudioCtor();
        master = audio.createGain();
        master.gain.value = 0.5;
        master.connect(audio.destination);
      }
      if (audio.state === 'suspended') audio.resume();
      return true;
    };

    // One pitched voice with a quick attack and a fade to silence.
    const tone = (freq, duration, { type = 'sine', vol = 0.2, to = 0, delay = 0 } = {}) => {
      if (!ready()) return;
      const at = audio.currentTime + delay;
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, at);
      if (to) osc.frequency.exponentialRampToValueAtTime(to, at + duration);
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.linearRampToValueAtTime(vol, at + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      osc.connect(gain).connect(master);
      osc.start(at);
      osc.stop(at + duration + 0.03);
    };

    // Filtered white noise: pops, thuds, explosions.
    const noise = (duration, { vol = 0.25, freq = 1400, to = 0, delay = 0 } = {}) => {
      if (!ready()) return;
      if (!hiss) {
        hiss = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
        const data = hiss.getChannelData(0);
        for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
      }
      const at = audio.currentTime + delay;
      const source = audio.createBufferSource();
      const filter = audio.createBiquadFilter();
      const gain = audio.createGain();
      source.buffer = hiss;
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(freq, at);
      if (to) filter.frequency.exponentialRampToValueAtTime(to, at + duration);
      gain.gain.setValueAtTime(vol, at);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
      source.connect(filter).connect(gain).connect(master);
      source.start(at, Math.random() * 0.5, duration + 0.05);
    };

    return {
      get muted() {
        return muted;
      },
      setMuted(value) {
        muted = value;
        try {
          localStorage.setItem('play-muted', value ? '1' : '0');
        } catch {
          /* ignore */
        }
        if (master) master.gain.value = value ? 0 : 0.5;
      },
      // Shell
      select: () => tone(520, 0.07, { type: 'triangle', vol: 0.12 }),
      start() {
        [392, 523, 659, 784].forEach((freq, i) => tone(freq, 0.14, { type: 'triangle', vol: 0.16, delay: i * 0.07 }));
      },
      over() {
        [392, 330, 262, 196].forEach((freq, i) => tone(freq, 0.22, { type: 'triangle', vol: 0.17, delay: i * 0.13 }));
      },
      record() {
        [523, 659, 784, 1047, 1319].forEach((freq, i) => tone(freq, 0.2, { type: 'triangle', vol: 0.16, delay: i * 0.09 }));
      },
      // Bug Bash
      squash() {
        noise(0.09, { vol: 0.3, freq: 2600, to: 500 });
        tone(210, 0.12, { type: 'sine', vol: 0.25, to: 70 });
      },
      miss: () => tone(170, 0.05, { type: 'sine', vol: 0.08 }),
      tick: () => tone(980, 0.06, { type: 'square', vol: 0.07 }),
      // Stack Catch
      grab(score) {
        const freq = 520 * 2 ** ((score % 8) / 12);
        tone(freq, 0.1, { type: 'triangle', vol: 0.18 });
        tone(freq * 1.5, 0.12, { type: 'triangle', vol: 0.12, delay: 0.05 });
      },
      buzz: () => tone(120, 0.26, { type: 'sawtooth', vol: 0.16, to: 80 }),
      drop() {
        tone(150, 0.2, { type: 'sine', vol: 0.24, to: 55 });
        noise(0.12, { vol: 0.12, freq: 500 });
      },
      // Deadline Dodge
      chaser: () => tone(260, 0.28, { type: 'sawtooth', vol: 0.07, to: 520 }),
      // Rocket Blaster
      laser: () => tone(920, 0.11, { type: 'square', vol: 0.06, to: 240 }),
      chip: () => noise(0.05, { vol: 0.14, freq: 3200 }),
      explode(big) {
        noise(big ? 0.45 : 0.28, { vol: big ? 0.4 : 0.28, freq: big ? 1600 : 2200, to: 120 });
        tone(big ? 90 : 130, big ? 0.35 : 0.22, { type: 'sine', vol: 0.25, to: 40 });
      },
      // Shared: the player takes a hit
      crash() {
        noise(0.5, { vol: 0.4, freq: 1800, to: 90 });
        tone(300, 0.45, { type: 'sawtooth', vol: 0.16, to: 50 });
      },
    };
  })();

  const pill = (x, y, w, h, fill) => {
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h / 2, w, h, h / 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };

  // ------------------------------------------------------------------
  // Game 1. Bug Bash: click the bugs before the 30 seconds run out.
  // ------------------------------------------------------------------
  const bugBash = {
    title: 'Bug Bash',
    blurb: 'Bugs are loose in the build. Click to squash as many as you can in 30 seconds.',
    statLabel: 'Time',
    hideCursor: false,
    format: (score) => String(score),
    stat: (s) => `${Math.ceil(s.time)}s`,
    start(s) {
      s.time = 30;
      s.bugs = [];
      s.spawn = 0;
      s.rings = [];
    },
    spawnBug(s) {
      const elapsed = 30 - s.time;
      const edge = Math.floor(rand(0, 4));
      const bug = {
        x: edge === 0 ? -20 : edge === 1 ? width + 20 : rand(0, width),
        y: edge === 2 ? -20 : edge === 3 ? height + 20 : rand(0, height),
        tx: rand(40, width - 40),
        ty: rand(40, height - 40),
        speed: rand(70, 110) + elapsed * 4,
        angle: 0,
        step: rand(0, TAU),
      };
      s.bugs.push(bug);
    },
    update(s, dt) {
      const before = Math.ceil(s.time);
      s.time -= dt;
      if (s.time > 0 && s.time <= 5 && Math.ceil(s.time) < before) sfx.tick();
      if (s.time <= 0) {
        s.time = 0;
        return false;
      }
      s.spawn -= dt;
      if (s.spawn <= 0 && s.bugs.length < 14) {
        this.spawnBug(s);
        s.spawn = Math.max(0.28, 0.75 - (30 - s.time) * 0.016);
      }
      s.bugs.forEach((bug) => {
        const dx = bug.tx - bug.x;
        const dy = bug.ty - bug.y;
        const distance = Math.hypot(dx, dy);
        if (distance < 12) {
          bug.tx = rand(40, width - 40);
          bug.ty = rand(40, height - 40);
          return;
        }
        bug.angle = Math.atan2(dy, dx);
        bug.x += (dx / distance) * bug.speed * dt;
        bug.y += (dy / distance) * bug.speed * dt;
        bug.step += dt * 16;
      });
      s.rings.forEach((ring) => (ring.life -= dt * 3));
      s.rings = s.rings.filter((ring) => ring.life > 0);
      return true;
    },
    click(s, x, y) {
      let hit = -1;
      let nearest = 34;
      s.bugs.forEach((bug, index) => {
        const distance = Math.hypot(bug.x - x, bug.y - y);
        if (distance < nearest) {
          nearest = distance;
          hit = index;
        }
      });
      if (hit >= 0) {
        const [bug] = s.bugs.splice(hit, 1);
        burst(bug.x, bug.y, colors.accent, 14);
        s.score += 1;
        sfx.squash();
      } else {
        s.rings.push({ x, y, life: 1 });
        sfx.miss();
      }
    },
    draw(s) {
      s.rings.forEach((ring) => {
        ctx.beginPath();
        ctx.arc(ring.x, ring.y, 6 + (1 - ring.life) * 18, 0, TAU);
        ctx.strokeStyle = colors.faint;
        ctx.globalAlpha = ring.life;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.globalAlpha = 1;
      });
      s.bugs.forEach((bug) => {
        ctx.save();
        ctx.translate(bug.x, bug.y);
        ctx.rotate(bug.angle);
        ctx.scale(1.3, 1.3);
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1.6;
        ctx.lineCap = 'round';
        for (let leg = -1; leg <= 1; leg += 1) {
          const swing = Math.sin(bug.step + leg * 1.6) * 4;
          ctx.beginPath();
          ctx.moveTo(leg * 6, -6);
          ctx.lineTo(leg * 8 + swing, -15);
          ctx.moveTo(leg * 6, 6);
          ctx.lineTo(leg * 8 - swing, 15);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.ellipse(0, 0, 12, 8.5, 0, 0, TAU);
        ctx.fillStyle = colors.accent;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(13, 0, 5, 0, TAU);
        ctx.fillStyle = colors.ink;
        ctx.fill();
        ctx.restore();
      });
    },
  };

  // ------------------------------------------------------------------
  // Game 2. Stack Catch: move the tray, catch the stack, skip the bugs.
  // ------------------------------------------------------------------
  const STACK = ['React', 'Next.js', 'CSS', 'HTML', 'JS', 'TS', 'Liquid', 'Tailwind', 'Figma', 'GSAP', 'Git'];
  const stackCatch = {
    title: 'Stack Catch',
    blurb: 'Move the tray to catch the tools of the stack. Dropping one, or catching a bug, costs a life.',
    statLabel: 'Lives',
    hideCursor: true,
    format: (score) => String(score),
    stat: (s) => String(s.lives),
    start(s) {
      s.lives = 3;
      s.items = [];
      s.spawn = 0.4;
      s.elapsed = 0;
      s.tray = width / 2;
      s.flash = 0;
    },
    update(s, dt) {
      s.elapsed += dt;
      s.flash = Math.max(0, s.flash - dt * 3);
      const trayWidth = clamp(width * 0.16, 84, 130);
      s.trayWidth = trayWidth;
      s.tray += (clamp(pointer.x, trayWidth / 2, width - trayWidth / 2) - s.tray) * Math.min(1, dt * 20);

      s.spawn -= dt;
      if (s.spawn <= 0) {
        const bad = Math.random() < 0.22;
        const label = bad ? 'Bug' : STACK[Math.floor(rand(0, STACK.length))];
        ctx.font = '600 12px "Geist Mono Variable", ui-monospace, monospace';
        const w = ctx.measureText(label).width + 24;
        s.items.push({
          x: rand(w / 2 + 8, width - w / 2 - 8),
          y: -20,
          w,
          label,
          bad,
          speed: rand(110, 150) + s.elapsed * 4.5,
        });
        s.spawn = Math.max(0.38, 1 - s.elapsed * 0.012);
      }

      const trayY = height - 34;
      s.items = s.items.filter((item) => {
        item.y += item.speed * dt;
        const caught =
          item.y + 12 >= trayY - 6 && item.y - 12 <= trayY + 8 && Math.abs(item.x - s.tray) < trayWidth / 2 + item.w * 0.3;
        if (caught) {
          if (item.bad) {
            s.lives -= 1;
            s.flash = 1;
            burst(item.x, trayY, colors.accent, 16);
            sfx.buzz();
          } else {
            s.score += 1;
            burst(item.x, trayY, colors.blue, 8);
            sfx.grab(s.score);
          }
          return false;
        }
        if (item.y > height + 20) {
          if (!item.bad) {
            s.lives -= 1;
            s.flash = 1;
            sfx.drop();
          }
          return false;
        }
        return true;
      });
      return s.lives > 0;
    },
    draw(s) {
      ctx.font = '600 12px "Geist Mono Variable", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      s.items.forEach((item) => {
        pill(item.x, item.y, item.w, 24, item.bad ? colors.accent : colors.ink);
        ctx.fillStyle = colors.canvas;
        ctx.fillText(item.label, item.x, item.y + 0.5);
      });
      const trayY = height - 34;
      pill(s.tray, trayY, s.trayWidth ?? 110, 12, colors.ink);
      pill(s.tray, trayY - 9, (s.trayWidth ?? 110) * 0.5, 3, colors.accent);
      if (s.flash > 0) {
        ctx.fillStyle = colors.accent;
        ctx.globalAlpha = s.flash * 0.14;
        ctx.fillRect(0, 0, width, height);
        ctx.globalAlpha = 1;
      }
    },
  };

  // ------------------------------------------------------------------
  // Game 3. Deadline Dodge: keep the cursor away from the chasers.
  // ------------------------------------------------------------------
  const deadlineDodge = {
    title: 'Deadline Dodge',
    blurb: 'Deadlines are chasing your cursor. Keep moving and survive for as long as you can.',
    statLabel: 'Chasers',
    hideCursor: true,
    format: (score) => `${(score / 10).toFixed(1)}s`,
    stat: (s) => String(s.chasers.length),
    start(s) {
      s.elapsed = 0;
      s.chasers = [];
      s.spawn = 0.6;
      s.px = pointer.x || width / 2;
      s.py = pointer.y || height / 2;
    },
    update(s, dt) {
      s.elapsed += dt;
      s.score = Math.floor(s.elapsed * 10);
      s.px += (clamp(pointer.x, 8, width - 8) - s.px) * Math.min(1, dt * 22);
      s.py += (clamp(pointer.y, 8, height - 8) - s.py) * Math.min(1, dt * 22);

      s.spawn -= dt;
      if (s.spawn <= 0 && s.chasers.length < 12) {
        // Always enters from the edge farthest from the player.
        const fromLeft = s.px > width / 2;
        s.chasers.push({
          x: fromLeft ? -16 : width + 16,
          y: rand(0, height),
          vx: 0,
          vy: 0,
          top: rand(150, 190) + s.elapsed * 3,
          turn: rand(1.8, 2.8),
        });
        s.spawn = Math.max(1.3, 3 - s.elapsed * 0.04);
        sfx.chaser();
      }

      let alive = true;
      s.chasers.forEach((chaser) => {
        const dx = s.px - chaser.x;
        const dy = s.py - chaser.y;
        const distance = Math.hypot(dx, dy) || 1;
        const ease = Math.min(1, dt * chaser.turn);
        chaser.vx += ((dx / distance) * chaser.top - chaser.vx) * ease;
        chaser.vy += ((dy / distance) * chaser.top - chaser.vy) * ease;
        chaser.x += chaser.vx * dt;
        chaser.y += chaser.vy * dt;
        if (distance < 17) alive = false;
      });
      if (!alive) {
        burst(s.px, s.py, colors.blue, 26);
        sfx.crash();
      }
      return alive;
    },
    draw(s) {
      s.chasers.forEach((chaser) => {
        ctx.beginPath();
        ctx.moveTo(chaser.x, chaser.y);
        ctx.lineTo(chaser.x - chaser.vx * 0.12, chaser.y - chaser.vy * 0.12);
        ctx.strokeStyle = colors.accent;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 6;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.beginPath();
        ctx.arc(chaser.x, chaser.y, 8, 0, TAU);
        ctx.fillStyle = colors.accent;
        ctx.fill();
      });
      ctx.beginPath();
      ctx.arc(s.px, s.py, 9, 0, TAU);
      ctx.fillStyle = colors.blue;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s.px, s.py, 15, 0, TAU);
      ctx.strokeStyle = colors.blue;
      ctx.globalAlpha = 0.4;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalAlpha = 1;
    },
  };

  // ------------------------------------------------------------------
  // Game 4. Rocket Blaster: fly with the cursor, hold to fire at asteroids.
  // ------------------------------------------------------------------
  const rocketBlaster = {
    title: 'Rocket Blaster',
    blurb: 'Fly the rocket with your cursor and click or hold to fire. Clear the asteroids; three hits and the mission is over.',
    statLabel: 'Lives',
    hideCursor: true,
    format: (score) => String(score),
    stat: (s) => String(s.lives),
    start(s) {
      s.lives = 3;
      s.elapsed = 0;
      s.shots = [];
      s.rocks = [];
      s.spawn = 0.5;
      s.cooldown = 0;
      s.safe = 1;
      s.x = pointer.x || width / 2;
      s.y = height - 70;
      s.stars = Array.from({ length: 70 }, () => ({ x: rand(0, width), y: rand(0, height), depth: rand(0.3, 1) }));
    },
    addRock(s, big, x, y, vx) {
      const radius = big ? rand(26, 38) : rand(13, 19);
      s.rocks.push({
        x: x ?? rand(radius, width - radius),
        y: y ?? -radius - 10,
        vx: vx ?? rand(-35, 35),
        vy: rand(60, 110) + s.elapsed * 2.5,
        radius,
        big,
        hits: big ? 2 : 1,
        angle: rand(0, TAU),
        spin: rand(-1.5, 1.5),
        shape: Array.from({ length: 9 }, () => rand(0.72, 1.08)),
      });
    },
    update(s, dt) {
      s.elapsed += dt;
      s.safe = Math.max(0, s.safe - dt);
      s.cooldown -= dt;
      s.x += (clamp(pointer.x, 18, width - 18) - s.x) * Math.min(1, dt * 16);
      s.y += (clamp(pointer.y, height * 0.3, height - 34) - s.y) * Math.min(1, dt * 16);

      s.stars.forEach((star) => {
        star.y += star.depth * 90 * dt;
        if (star.y > height) {
          star.y = 0;
          star.x = rand(0, width);
        }
      });

      if (pointer.down && s.cooldown <= 0) {
        s.shots.push({ x: s.x, y: s.y - 24 });
        sfx.laser();
        s.cooldown = 0.16;
      }
      s.shots.forEach((shot) => (shot.y -= 640 * dt));
      s.shots = s.shots.filter((shot) => shot.y > -12);

      s.spawn -= dt;
      if (s.spawn <= 0) {
        this.addRock(s, Math.random() < 0.35);
        s.spawn = Math.max(0.34, 1.1 - s.elapsed * 0.012);
      }

      const pieces = [];
      s.rocks = s.rocks.filter((rock) => {
        rock.x += rock.vx * dt;
        rock.y += rock.vy * dt;
        rock.angle += rock.spin * dt;
        if (rock.x < rock.radius || rock.x > width - rock.radius) rock.vx *= -1;

        for (let i = s.shots.length - 1; i >= 0; i -= 1) {
          const shot = s.shots[i];
          if (Math.hypot(shot.x - rock.x, shot.y - rock.y) < rock.radius + 4) {
            s.shots.splice(i, 1);
            rock.hits -= 1;
            burst(shot.x, shot.y, colors.gold, 5);
            if (rock.hits > 0) sfx.chip();
            if (rock.hits <= 0) break;
          }
        }
        if (rock.hits <= 0) {
          s.score += rock.big ? 2 : 1;
          burst(rock.x, rock.y, colors.ink, rock.big ? 18 : 10);
          sfx.explode(rock.big);
          if (rock.big) pieces.push([rock.x - 10, rock.y, -80], [rock.x + 10, rock.y, 80]);
          return false;
        }
        if (s.safe <= 0 && Math.hypot(s.x - rock.x, s.y - rock.y) < rock.radius + 13) {
          s.lives -= 1;
          s.safe = 1.6;
          burst(s.x, s.y, colors.accent, 24);
          sfx.crash();
          return false;
        }
        return rock.y < height + rock.radius + 20;
      });
      pieces.forEach(([x, y, vx]) => this.addRock(s, false, x, y, vx));
      return s.lives > 0;
    },
    draw(s) {
      s.stars.forEach((star) => {
        ctx.globalAlpha = star.depth * 0.7;
        ctx.fillStyle = colors.ink;
        ctx.fillRect(star.x, star.y, star.depth * 2, star.depth * 2);
      });
      ctx.globalAlpha = 1;

      ctx.strokeStyle = colors.gold;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      s.shots.forEach((shot) => {
        ctx.beginPath();
        ctx.moveTo(shot.x, shot.y);
        ctx.lineTo(shot.x, shot.y + 12);
        ctx.stroke();
      });

      s.rocks.forEach((rock) => {
        ctx.save();
        ctx.translate(rock.x, rock.y);
        ctx.rotate(rock.angle);
        ctx.beginPath();
        rock.shape.forEach((scale, index) => {
          const angle = (index / rock.shape.length) * TAU;
          const px = Math.cos(angle) * rock.radius * scale;
          const py = Math.sin(angle) * rock.radius * scale;
          if (index === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        });
        ctx.closePath();
        ctx.fillStyle = colors.faint;
        ctx.globalAlpha = rock.big && rock.hits === 1 ? 0.2 : 0.38;
        ctx.fill();
        ctx.globalAlpha = 1;
        ctx.strokeStyle = colors.ink;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      });

      // Rocket. Blinks while it is briefly invulnerable.
      if (s.safe > 0 && Math.floor(s.safe * 12) % 2 === 0) return;
      ctx.save();
      ctx.translate(s.x, s.y);
      const flame = 10 + Math.random() * 9;
      ctx.beginPath();
      ctx.moveTo(-5, 14);
      ctx.lineTo(0, 14 + flame);
      ctx.lineTo(5, 14);
      ctx.closePath();
      ctx.fillStyle = colors.gold;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-8, 6);
      ctx.lineTo(-16, 18);
      ctx.lineTo(-7, 14);
      ctx.moveTo(8, 6);
      ctx.lineTo(16, 18);
      ctx.lineTo(7, 14);
      ctx.fillStyle = colors.accent;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -24);
      ctx.quadraticCurveTo(11, -8, 8, 14);
      ctx.lineTo(-8, 14);
      ctx.quadraticCurveTo(-11, -8, 0, -24);
      ctx.fillStyle = colors.ink;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, -5, 3.6, 0, TAU);
      ctx.fillStyle = colors.blue;
      ctx.fill();
      ctx.restore();
    },
  };

  const games = { bugs: bugBash, stack: stackCatch, dodge: deadlineDodge, rocket: rocketBlaster };

  // ------------------------------------------------------------------
  // Shell: sizing, loop, HUD, overlay
  // ------------------------------------------------------------------
  let current = 'bugs';
  let state = { score: 0 };
  let running = false;
  let visible = false;
  let frame = 0;
  let last = 0;

  const bestKey = (id) => `play-best-${id}`;
  const readBest = (id) => {
    try {
      return Number(localStorage.getItem(bestKey(id)) ?? 0) || 0;
    } catch {
      return 0;
    }
  };
  const writeBest = (id, value) => {
    try {
      localStorage.setItem(bestKey(id), String(value));
    } catch {
      /* private mode: the best score just lasts for this visit */
    }
  };

  const drawBackdrop = () => {
    ctx.clearRect(0, 0, width, height);
    ctx.fillStyle = colors.line;
    for (let x = 14; x < width; x += 28) {
      for (let y = 14; y < height; y += 28) {
        ctx.fillRect(x, y, 1.5, 1.5);
      }
    }
  };

  const drawParticles = (dt) => {
    particles = particles.filter((particle) => {
      particle.life -= dt * 1.8;
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= 0.96;
      particle.vy *= 0.96;
      if (particle.life <= 0) return false;
      ctx.globalAlpha = particle.life;
      ctx.fillStyle = particle.color;
      ctx.fillRect(particle.x - 2, particle.y - 2, 4, 4);
      ctx.globalAlpha = 1;
      return true;
    });
  };

  const paintHud = () => {
    const game = games[current];
    ui.score.textContent = game.format(state.score);
    ui.best.textContent = game.format(readBest(current));
    ui.statLabel.textContent = game.statLabel;
    ui.stat.textContent = running ? game.stat(state) : '—';
  };

  const showOverlay = (finished) => {
    const game = games[current];
    ui.title.textContent = finished ? 'Game over' : game.title;
    ui.blurb.textContent = game.blurb;
    ui.start.textContent = finished ? 'Play again' : 'Start game';
    if (finished) {
      const best = readBest(current);
      const record = state.score > 0 && state.score >= best;
      ui.result.textContent = `You scored ${game.format(state.score)}${record ? ', a new best.' : `. Best so far: ${game.format(best)}.`}`;
      ui.result.hidden = false;
    } else {
      ui.result.hidden = true;
    }
    pointer.down = false;
    overlay.dataset.open = 'true';
    stage.dataset.playing = 'false';
    stage.dataset.hideCursor = 'false';
  };

  const finish = () => {
    running = false;
    const record = state.score > readBest(current);
    if (record) writeBest(current, state.score);
    // Let the last in-game sound land before the jingle.
    setTimeout(() => (record ? sfx.record() : sfx.over()), 260);
    showOverlay(true);
    paintHud();
  };

  const tick = (now) => {
    frame = 0;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    drawBackdrop();
    if (running) {
      const game = games[current];
      const alive = game.update(state, dt);
      game.draw(state);
      drawParticles(dt);
      paintHud();
      if (!alive) finish();
    } else {
      drawParticles(dt);
    }
    if (visible && (running || particles.length)) frame = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (frame || !visible) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };

  const start = () => {
    const game = games[current];
    particles = [];
    state = { score: 0 };
    game.start(state);
    sfx.start();
    running = true;
    overlay.dataset.open = 'false';
    stage.dataset.playing = 'true';
    stage.dataset.hideCursor = String(game.hideCursor);
    paintHud();
    wake();
  };

  const select = (id) => {
    if (!games[id]) return;
    current = id;
    running = false;
    particles = [];
    state = { score: 0 };
    ui.tabs.forEach((tab) => {
      const active = tab.dataset.game === id;
      tab.dataset.active = String(active);
      tab.setAttribute('aria-pressed', String(active));
    });
    showOverlay(false);
    paintHud();
    drawBackdrop();
  };

  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!pointer.x && !pointer.y) {
      pointer.x = width / 2;
      pointer.y = height / 2;
    }
    if (!frame) drawBackdrop();
  };

  const locate = (event) => {
    const rect = canvas.getBoundingClientRect();
    pointer.x = event.clientX - rect.left;
    pointer.y = event.clientY - rect.top;
  };
  canvas.addEventListener('pointermove', locate, { passive: true });
  canvas.addEventListener('pointerdown', (event) => {
    locate(event);
    if (!running) return;
    pointer.down = true;
    canvas.setPointerCapture?.(event.pointerId);
    games[current].click?.(state, pointer.x, pointer.y);
  });
  ['pointerup', 'pointercancel'].forEach((type) =>
    canvas.addEventListener(type, () => {
      pointer.down = false;
    }),
  );

  // Full screen: the real thing where the browser allows it, otherwise the
  // card simply expands to cover the window (iPhone Safari).
  const shell = section.querySelector('.play-shell');
  const fullButton = section.querySelector('[data-play-full]');
  const fullLabel = section.querySelector('[data-play-full-label]');
  if (shell && fullButton) {
    const isFull = () => document.fullscreenElement === shell || shell.classList.contains('is-max');
    const sync = () => {
      const on = isFull();
      fullButton.setAttribute('aria-pressed', String(on));
      shell.dataset.full = String(on);
      if (fullLabel) fullLabel.textContent = on ? 'Exit full screen' : 'Full screen';
    };
    const expand = (on) => {
      shell.classList.toggle('is-max', on);
      document.body.style.overflow = on ? 'hidden' : '';
      sync();
    };
    fullButton.addEventListener('click', () => {
      if (document.fullscreenElement) {
        document.exitFullscreen();
      } else if (shell.classList.contains('is-max')) {
        expand(false);
      } else if (shell.requestFullscreen) {
        shell.requestFullscreen().catch(() => expand(true));
      } else {
        expand(true);
      }
    });
    document.addEventListener('fullscreenchange', sync);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && shell.classList.contains('is-max')) expand(false);
    });
  }

  ui.start.addEventListener('click', start);
  ui.tabs.forEach((tab) =>
    tab.addEventListener('click', () => {
      select(tab.dataset.game);
      sfx.select();
    }),
  );

  // Sound on / off, remembered for next time.
  const soundButton = section.querySelector('[data-play-sound]');
  const soundLabel = section.querySelector('[data-play-sound-label]');
  if (soundButton) {
    const syncSound = () => {
      soundButton.setAttribute('aria-pressed', String(!sfx.muted));
      if (soundLabel) soundLabel.textContent = sfx.muted ? 'Sound off' : 'Sound on';
    };
    soundButton.addEventListener('click', () => {
      sfx.setMuted(!sfx.muted);
      syncSound();
      sfx.select();
    });
    syncSound();
  }

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver((entries) => {
    visible = entries.some((entry) => entry.isIntersecting);
    if (visible) wake();
  }).observe(stage);
  new MutationObserver(() => {
    readColors();
    if (!frame) drawBackdrop();
  }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

  readColors();
  resize();
  select(current);
}
