'use strict';

(function() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const statsEl = document.getElementById('stats');
  const wantedEl = document.getElementById('wanted');
  const helpEl = document.getElementById('help');
  const startBtn = document.getElementById('startBtn');

  const DPR = Math.max(1, Math.min(2.5, window.devicePixelRatio || 1));

  function resizeCanvas() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.width = Math.floor(width * DPR);
    canvas.height = Math.floor(height * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  }
  window.addEventListener('resize', resizeCanvas);
  resizeCanvas();

  // World
  const WORLD_WIDTH = 3200;
  const WORLD_HEIGHT = 2400;
  const ROAD_SPACING = 600;
  const ROAD_WIDTH = 160;

  function distToGrid(value, spacing) {
    const mod = ((value % spacing) + spacing) % spacing;
    return Math.min(mod, spacing - mod);
  }

  function isOnRoad(x, y) {
    return distToGrid(x, ROAD_SPACING) <= ROAD_WIDTH * 0.5 ||
           distToGrid(y, ROAD_SPACING) <= ROAD_WIDTH * 0.5;
  }

  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function lerp(a, b, t) { return a + (b - a) * t; }
  function angleLerp(a, b, t) {
    const shortest = ((((b - a) % (Math.PI * 2)) + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
    return a + shortest * t;
  }
  function length(x, y) { return Math.sqrt(x*x + y*y); }
  function sign(n) { return n >= 0 ? 1 : -1; }

  class Input {
    constructor() {
      this.keys = new Map();
      window.addEventListener('keydown', e => {
        this.keys.set(e.key.toLowerCase(), true);
        if ([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(e.key.toLowerCase())) {
          e.preventDefault();
        }
      }, { passive: false });
      window.addEventListener('keyup', e => this.keys.set(e.key.toLowerCase(), false));
    }
    get up()   { return !!(this.keys.get('w') || this.keys.get('arrowup')); }
    get down() { return !!(this.keys.get('s') || this.keys.get('arrowdown')); }
    get left() { return !!(this.keys.get('a') || this.keys.get('arrowleft')); }
    get right(){ return !!(this.keys.get('d') || this.keys.get('arrowright')); }
    get brake(){ return !!this.keys.get(' '); }
  }

  class Car {
    constructor(x, y, color) {
      this.positionX = x;
      this.positionY = y;
      this.velocityX = 0;
      this.velocityY = 0;
      this.angle = -Math.PI / 2; // facing up
      this.width = 44;
      this.length = 86;
      this.engineForce = 820;
      this.brakeForce = 900;
      this.maxSpeed = 640;
      this.turnRate = 2.6; // radians per second at unit speed
      this.friction = 1.8; // per second
      this.handbrakeFriction = 4.2;
      this.color = color || '#4ee1b7';
      this.lastGoodX = x;
      this.lastGoodY = y;
      this.damage = 0; // 0..100
      this.isDestroyed = false;
    }

    get speed() { return length(this.velocityX, this.velocityY); }

    getCornersAt(x, y, angle) {
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const hw = this.width / 2;
      const hl = this.length / 2;
      const corners = [
        { x: -hw, y: -hl },
        { x: hw,  y: -hl },
        { x: hw,  y: hl },
        { x: -hw, y: hl },
      ];
      for (let i = 0; i < corners.length; i++) {
        const cx = corners[i].x * cos - corners[i].y * sin;
        const cy = corners[i].x * sin + corners[i].y * cos;
        corners[i].x = x + cx;
        corners[i].y = y + cy;
      }
      return corners;
    }

    fullyOnRoad(x, y, angle) {
      const corners = this.getCornersAt(x, y, angle);
      for (let i = 0; i < corners.length; i++) {
        if (!isOnRoad(corners[i].x, corners[i].y)) return false;
      }
      // also ensure inside world bounds
      if (x < 0 || y < 0 || x > WORLD_WIDTH || y > WORLD_HEIGHT) return false;
      return true;
    }

    update(dt, input, isPlayer) {
      if (this.isDestroyed) return;

      const prevX = this.positionX;
      const prevY = this.positionY;

      let throttle = 0;
      let steering = 0;
      let brakePressed = false;

      if (input) {
        throttle = (input.up ? 1 : 0) + (input.down ? -0.6 : 0);
        steering = (input.left ? -1 : 0) + (input.right ? 1 : 0);
        brakePressed = !!input.brake;
      }

      const forwardX = Math.cos(this.angle);
      const forwardY = Math.sin(this.angle);

      // Engine and brake forces
      const accel = throttle * this.engineForce;
      this.velocityX += forwardX * accel * dt;
      this.velocityY += forwardY * accel * dt;

      // Friction and handbrake
      const speedNow = this.speed;
      const frictionCoef = brakePressed ? this.handbrakeFriction : this.friction;
      if (speedNow > 0) {
        const frictionForce = frictionCoef * speedNow;
        const fx = (this.velocityX / speedNow) * frictionForce;
        const fy = (this.velocityY / speedNow) * frictionForce;
        this.velocityX -= fx * dt;
        this.velocityY -= fy * dt;
      }

      // Clamp max speed
      const s = this.speed;
      if (s > this.maxSpeed) {
        this.velocityX = (this.velocityX / s) * this.maxSpeed;
        this.velocityY = (this.velocityY / s) * this.maxSpeed;
      }

      // Steering depends on forward speed
      const speedSign = sign(this.velocityX * forwardX + this.velocityY * forwardY);
      const steerIntensity = clamp((this.speed / this.maxSpeed), 0, 1);
      this.angle += steering * this.turnRate * steerIntensity * speedSign * dt;

      // Integrate position
      this.positionX += this.velocityX * dt;
      this.positionY += this.velocityY * dt;

      // Collision against roads/bounds
      const ok = this.fullyOnRoad(this.positionX, this.positionY, this.angle);
      if (!ok) {
        // rollback and bounce
        this.positionX = prevX;
        this.positionY = prevY;
        this.velocityX *= -0.35;
        this.velocityY *= -0.35;
        if (isPlayer) this.damage = clamp(this.damage + (this.speed * 0.02), 0, 100);
      } else {
        this.lastGoodX = this.positionX;
        this.lastGoodY = this.positionY;
      }

      if (this.damage >= 100) {
        this.isDestroyed = true;
        this.velocityX = 0;
        this.velocityY = 0;
      }
    }

    draw(ctx, cameraX, cameraY) {
      const x = this.positionX - cameraX;
      const y = this.positionY - cameraY;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.angle);
      // Shadow
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      roundedRect(ctx, -this.width/2 + 4, -this.length/2 + 10, this.width, this.length, 8);
      ctx.fill();
      // Body
      ctx.fillStyle = this.color;
      roundedRect(ctx, -this.width/2, -this.length/2, this.width, this.length, 8);
      ctx.fill();
      // Windows
      ctx.fillStyle = '#0e2230';
      roundedRect(ctx, -this.width/2 + 6, -this.length/2 + 8, this.width - 12, this.length * 0.45, 6);
      ctx.fill();
      // Headlights
      ctx.fillStyle = '#fff7c1';
      ctx.globalAlpha = 0.8;
      ctx.fillRect(-this.width/2 + 6, -this.length/2 + 2, 6, 6);
      ctx.fillRect(this.width/2 - 12, -this.length/2 + 2, 6, 6);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  class AICar extends Car {
    constructor(x, y, color) {
      super(x, y, color);
      this.maxSpeed = 440;
      this.engineForce = 540;
      this.turnRate = 2.2;
      this.intentAngle = this.snapToAxis(this.angle);
      this.intentTimer = 0;
    }

    snapToAxis(angle) {
      const quarter = Math.PI / 2;
      const k = Math.round(angle / quarter);
      return k * quarter;
    }

    update(dt) {
      // Decide direction at intersections
      const nearX = distToGrid(this.positionX, ROAD_SPACING) <= 10;
      const nearY = distToGrid(this.positionY, ROAD_SPACING) <= 10;
      if (nearX && nearY && this.intentTimer <= 0) {
        const r = Math.random();
        const choices = [0, Math.PI/2, -Math.PI/2]; // straight, right, left
        const choice = choices[Math.floor(r * choices.length)];
        this.intentAngle = this.snapToAxis(this.angle + choice);
        this.intentTimer = 0.6;
      } else {
        this.intentTimer -= dt;
      }

      // Steering toward intent
      const target = this.intentAngle;
      this.angle = angleLerp(this.angle, target, 4.0 * dt);

      // Simple cruise
      const input = {
        up: true,
        down: false,
        left: false,
        right: false,
        brake: false,
      };

      super.update(dt, input, false);
      // keep on road: small correction
      if (!isOnRoad(this.positionX, this.positionY)) {
        // nudge toward nearest road line
        const dx = distToGrid(this.positionX, ROAD_SPACING);
        const dy = distToGrid(this.positionY, ROAD_SPACING);
        if (dx > ROAD_WIDTH * 0.5 && dy <= ROAD_WIDTH * 0.5) {
          this.angle = Math.abs(this.angle % Math.PI) > Math.PI/2 ? Math.PI : 0;
        } else if (dy > ROAD_WIDTH * 0.5 && dx <= ROAD_WIDTH * 0.5) {
          this.angle = Math.abs((this.angle - Math.PI/2) % Math.PI) > Math.PI/2 ? Math.PI/2 : -Math.PI/2;
        }
      }
    }
  }

  class PoliceCar extends Car {
    constructor(x, y) {
      super(x, y, '#ff5f5f');
      this.maxSpeed = 720;
      this.engineForce = 1000;
      this.turnRate = 3.0;
      this sirenPhase = 0;
    }

    update(dt, targetX, targetY) {
      // Chase target with simple pursuit
      const desiredAngle = Math.atan2(targetY - this.positionY, targetX - this.positionX);
      this.angle = angleLerp(this.angle, desiredAngle, 3.6 * dt);

      const input = { up: true, down: false, left: false, right: false, brake: false };
      super.update(dt, input, false);

      this.sirenPhase += dt * 4.0;
    }

    draw(ctx, cameraX, cameraY) {
      super.draw(ctx, cameraX, cameraY);
      // lights
      const x = this.positionX - cameraX;
      const y = this.positionY - cameraY;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(this.angle);
      const pulse = (Math.sin(this.sirenPhase) + 1) * 0.5;
      ctx.globalAlpha = 0.4 + 0.4 * pulse;
      ctx.fillStyle = '#ff3b30';
      ctx.fillRect(-this.width/2 + 6, -this.length/2 + 8, 12, 12);
      ctx.fillStyle = '#34c3ff';
      ctx.fillRect(this.width/2 - 18, -this.length/2 + 8, 12, 12);
      ctx.globalAlpha = 1;
      ctx.restore();
    }
  }

  function roundedRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w/2, h/2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // Game state
  const input = new Input();
  let player = new Car(WORLD_WIDTH * 0.5 + 80, WORLD_HEIGHT * 0.5 + 20, '#36e0a8');
  let npcs = [];
  let police = [];
  let score = 0;
  let wantedLevel = 0; // 0..5
  let lastTime = performance.now();
  let paused = true;
  let showHelp = true;

  function spawnTraffic(count) {
    for (let i = 0; i < count; i++) {
      const gx = Math.floor(Math.random() * (WORLD_WIDTH / ROAD_SPACING));
      const gy = Math.floor(Math.random() * (WORLD_HEIGHT / ROAD_SPACING));
      const x = gx * ROAD_SPACING;
      const y = gy * ROAD_SPACING;
      const car = new AICar(x + (Math.random() * 120 - 60), y + (Math.random() * 120 - 60), '#a3b1c2');
      car.angle = [0, Math.PI/2, Math.PI, -Math.PI/2][Math.floor(Math.random()*4)];
      npcs.push(car);
    }
  }

  function spawnPolice() {
    if (police.length >= wantedLevel) return;
    // spawn at a random road edge
    const edge = Math.floor(Math.random() * 4);
    let x = 0, y = 0;
    if (edge === 0) { x = 0; y = Math.round(Math.random() * WORLD_HEIGHT); }
    if (edge === 1) { x = WORLD_WIDTH; y = Math.round(Math.random() * WORLD_HEIGHT); }
    if (edge === 2) { x = Math.round(Math.random() * WORLD_WIDTH); y = 0; }
    if (edge === 3) { x = Math.round(Math.random() * WORLD_WIDTH); y = WORLD_HEIGHT; }
    // snap to nearest road
    const dx = distToGrid(x, ROAD_SPACING);
    const dy = distToGrid(y, ROAD_SPACING);
    if (dx < dy) x = Math.round(x / ROAD_SPACING) * ROAD_SPACING; else y = Math.round(y / ROAD_SPACING) * ROAD_SPACING;
    police.push(new PoliceCar(x, y));
  }

  function resetGame() {
    player = new Car(WORLD_WIDTH * 0.5 + 80, WORLD_HEIGHT * 0.5 + 20, '#36e0a8');
    npcs = [];
    police = [];
    score = 0;
    wantedLevel = 0;
    spawnTraffic(18);
  }

  function addWanted(amount) {
    wantedLevel = clamp(wantedLevel + amount, 0, 5);
  }

  function updateWantedDisplay() {
    wantedEl.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const span = document.createElement('span');
      span.className = 'star' + (i < wantedLevel ? ' active' : '');
      span.textContent = '★';
      wantedEl.appendChild(span);
    }
  }

  function updateStatsDisplay() {
    const speedKmh = (player.speed * 3.6 / 100).toFixed(0);
    const dmg = player.damage.toFixed(0);
    statsEl.innerHTML = `
      <span class="badge">Speed</span> ${speedKmh} km/h<br/>
      <span class="badge">Damage</span> ${dmg}%<br/>
      <span class="badge">Score</span> ${Math.floor(score)}<br/>
      <span class="badge">Wanted</span> ${wantedLevel}
    `;
  }

  function drawWorld(ctx, cameraX, cameraY) {
    // Background grid city: roads and blocks
    ctx.save();
    ctx.translate(-cameraX, -cameraY);

    // City blocks
    ctx.fillStyle = '#0f141b';
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    // Roads
    ctx.fillStyle = '#1f2933';
    for (let x = 0; x <= WORLD_WIDTH; x += ROAD_SPACING) {
      ctx.fillRect(x - ROAD_WIDTH/2, 0, ROAD_WIDTH, WORLD_HEIGHT);
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += ROAD_SPACING) {
      ctx.fillRect(0, y - ROAD_WIDTH/2, WORLD_WIDTH, ROAD_WIDTH);
    }

    // Lane markings
    ctx.strokeStyle = 'rgba(255,255,255,0.12)';
    ctx.lineWidth = 2;
    for (let x = 0; x <= WORLD_WIDTH; x += ROAD_SPACING) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, WORLD_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y <= WORLD_HEIGHT; y += ROAD_SPACING) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(WORLD_WIDTH, y);
      ctx.stroke();
    }

    // World border
    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, WORLD_WIDTH - 4, WORLD_HEIGHT - 4);

    ctx.restore();
  }

  function circleCollision(ax, ay, ar, bx, by, br) {
    const dx = bx - ax;
    const dy = by - ay;
    const r = ar + br;
    return (dx*dx + dy*dy) <= r*r;
  }

  function handleCollisions(dt) {
    // Player vs NPCs
    for (let i = 0; i < npcs.length; i++) {
      const car = npcs[i];
      if (circleCollision(player.positionX, player.positionY, 36, car.positionX, car.positionY, 36)) {
        // simple impulse
        const nx = player.positionX - car.positionX;
        const ny = player.positionY - car.positionY;
        const nlen = Math.max(1e-3, Math.sqrt(nx*nx + ny*ny));
        const ux = nx / nlen;
        const uy = ny / nlen;
        const sep = 36 + 36 - nlen;
        const push = sep * 0.5 + 2;
        player.positionX += ux * push;
        player.positionY += uy * push;
        car.positionX -= ux * push;
        car.positionY -= uy * push;
        const relativeSpeed = Math.abs(player.speed - car.speed);
        player.damage = clamp(player.damage + relativeSpeed * 0.01, 0, 100);
        addWanted(1);
      }
    }

    // Player vs Police
    for (let i = 0; i < police.length; i++) {
      const cop = police[i];
      if (circleCollision(player.positionX, player.positionY, 38, cop.positionX, cop.positionY, 38)) {
        const nx = player.positionX - cop.positionX;
        const ny = player.positionY - cop.positionY;
        const nlen = Math.max(1e-3, Math.sqrt(nx*nx + ny*ny));
        const ux = nx / nlen;
        const uy = ny / nlen;
        const push = 4;
        player.positionX += ux * push;
        player.positionY += uy * push;
        cop.positionX -= ux * push;
        cop.positionY -= uy * push;
        const hit = Math.min(30, player.speed * 0.03 + 10);
        player.damage = clamp(player.damage + hit, 0, 100);
        addWanted(1);
      }
    }
  }

  function update(dt) {
    if (paused) return;

    // Player controls and movement
    player.update(dt, input, true);

    // NPCs
    for (let i = 0; i < npcs.length; i++) npcs[i].update(dt);

    // Police
    for (let i = 0; i < police.length; i++) police[i].update(dt, player.positionX, player.positionY);

    // Collisions
    handleCollisions(dt);

    // Score and wanted logic
    if (!player.isDestroyed) {
      score += (player.speed * 0.02) * dt; // distance-based score
      if (wantedLevel > 0) score += wantedLevel * 5 * dt;
    }

    // Spawn police based on wanted, periodically
    if (wantedLevel > 0 && Math.random() < 0.02) spawnPolice();

    // Natural wanted decay when out of sight of police
    let anyCloseCop = false;
    for (let i = 0; i < police.length; i++) {
      const cop = police[i];
      const dx = cop.positionX - player.positionX;
      const dy = cop.positionY - player.positionY;
      if (dx*dx + dy*dy < 600*600) { anyCloseCop = true; break; }
    }
    if (!anyCloseCop && wantedLevel > 0 && Math.random() < 0.01) {
      wantedLevel = Math.max(0, wantedLevel - 1);
    }

    // Game over reset logic (auto show help)
    if (player.isDestroyed) {
      paused = true;
      showHelp = true;
      helpEl.classList.add('visible');
      startBtn.textContent = 'Restart';
    }
  }

  function draw() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const viewWidth = canvas.width / DPR;
    const viewHeight = canvas.height / DPR;

    // Camera follows player
    const cameraX = clamp(player.positionX - viewWidth / 2, 0, WORLD_WIDTH - viewWidth);
    const cameraY = clamp(player.positionY - viewHeight / 2, 0, WORLD_HEIGHT - viewHeight);

    drawWorld(ctx, cameraX, cameraY);

    // Draw NPCs
    for (let i = 0; i < npcs.length; i++) npcs[i].draw(ctx, cameraX, cameraY);
    // Draw Police
    for (let i = 0; i < police.length; i++) police[i].draw(ctx, cameraX, cameraY);
    // Draw Player on top
    player.draw(ctx, cameraX, cameraY);

    // HUD
    updateStatsDisplay();
    updateWantedDisplay();

    // Paused overlay indicator
    if (paused && !showHelp) {
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, 0, viewWidth, viewHeight);
      ctx.fillStyle = '#eaf1ff';
      ctx.textAlign = 'center';
      ctx.font = '600 24px system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
      ctx.fillText('Paused (Press P to resume)', viewWidth/2, viewHeight/2);
      ctx.restore();
    }
  }

  function frame(now) {
    const dt = Math.min(1/20, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  // Controls
  window.addEventListener('keydown', e => {
    const k = e.key.toLowerCase();
    if (k === 'p') {
      paused = !paused;
      if (!showHelp) helpEl.classList.remove('visible');
      showHelp = false;
    }
    if (k === 'h') {
      showHelp = !showHelp;
      helpEl.classList.toggle('visible', showHelp);
    }
    if (k === 'r') {
      resetGame();
      paused = false;
      showHelp = false;
      helpEl.classList.remove('visible');
    }
  });

  startBtn.addEventListener('click', () => {
    if (player.isDestroyed) resetGame();
    paused = false;
    showHelp = false;
    helpEl.classList.remove('visible');
  });

  // Init
  resetGame();
  requestAnimationFrame(t => { lastTime = t; requestAnimationFrame(frame); });
})();