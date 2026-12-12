// ============================================================
// GitHub 주소: git으로 publish 후 아래 URL을 실제 주소로 교체하세요
// 예: 'https://github.com/jpdstyle/my-christmas-tree'
// ============================================================
const GITHUB_URL = 'https://jay-cho-kor.github.io/my-game/';

// ============================================================
// STATE
// ============================================================
let currentGameIdx = 0;
let gameResults = { snow: 0, gifts: 0, star: 0, ornaments: 0, lights: 0, special: 0 };
let gameTimer   = 0;
let gameActive  = false;
let animId      = null;
let lastTs      = null;
let _forceEndFn = null; // set by startCurrentGame, called by skip buttons

function $id(id) { return document.getElementById(id); }
function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

// ============================================================
// AUDIO (공유 AudioContext, Web Audio API)
// ============================================================
let _audioCtx = null;
function getAudioCtx() {
  if (!_audioCtx) {
    try { _audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch(e) { return null; }
  }
  if (_audioCtx && _audioCtx.state === 'suspended') _audioCtx.resume();
  return _audioCtx;
}
function playBeep(freq, type, dur, vol) {
  const ctx = getAudioCtx(); if (!ctx) return;
  try {
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.connect(g); g.connect(ctx.destination);
    osc.type = type || 'sine'; osc.frequency.value = freq || 440;
    const t = ctx.currentTime;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol || 0.12, t + 0.01);
    g.gain.linearRampToValueAtTime(0, t + (dur || 0.12));
    osc.start(t); osc.stop(t + (dur || 0.15));
  } catch(e) {}
}

// ============================================================
// SCREEN MANAGER
// ============================================================
function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  $id(id).classList.add('active');
}

function updateProgressDots() {
  const dots = $id('progress-dots');
  dots.innerHTML = '';
  for (let i = 0; i < 6; i++) {
    const d = document.createElement('div');
    d.className = 'dot' + (i < currentGameIdx ? ' done' : i === currentGameIdx ? ' current' : '');
    dots.appendChild(d);
  }
}

function forceEndCurrentGame() {
  if (_forceEndFn) { _forceEndFn(); _forceEndFn = null; }
}

// ============================================================
// GAME RUNNER
// ============================================================
function startCurrentGame() {
  const def = GAME_DEFS[currentGameIdx];
  gameTimer  = def.duration;
  gameActive = true;
  lastTs     = null;

  const canvas  = $id('game-canvas');
  const domArea = $id('game-dom');

  if (def.usesCanvas) {
    canvas.style.display  = 'block';
    domArea.style.display = 'none';
    canvas.width  = canvas.parentElement.clientWidth;
    canvas.height = canvas.parentElement.clientHeight;
  } else {
    canvas.style.display  = 'none';
    domArea.style.display = 'flex';
    domArea.innerHTML = '';
  }

  def.game.init(canvas);
  updateProgressDots();
  $id('hud-title').textContent       = def.icon + ' ' + def.name;
  $id('game-instruction').textContent = def.instruction;

  _forceEndFn = () => { gameActive = false; onGameEnd(); };

  cancelAnimationFrame(animId);
  function loop(ts) {
    if (!gameActive) return;
    const dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.1) : 0.016;
    lastTs = ts;

    gameTimer = Math.max(0, gameTimer - dt);
    const timerEl = $id('hud-timer');
    timerEl.textContent = Math.ceil(gameTimer);
    timerEl.classList.toggle('urgent', gameTimer <= 10);

    if (def.usesCanvas) {
      const ctx = canvas.getContext('2d');
      def.game.update(dt, canvas, gameTimer);
      def.game.draw(ctx, canvas);
    } else {
      def.game.update(dt, null, gameTimer);
    }

    if (gameTimer <= 0) {
      gameActive = false;
      onGameEnd();
      return;
    }
    animId = requestAnimationFrame(loop);
  }
  animId = requestAnimationFrame(loop);
  showScreen('screen-game');
}

function onGameEnd() {
  cancelAnimationFrame(animId);
  const def   = GAME_DEFS[currentGameIdx];
  const score = def.game.getScore();
  gameResults[def.id] = score;
  if (def.game.cleanup) def.game.cleanup();
  showTransition(def, score);
}

function showTransition(def, score) {
  const isLast = currentGameIdx === 5;
  $id('trans-icon').textContent  = def.icon;
  $id('trans-name').textContent  = def.name;
  $id('trans-score').textContent = '점수: ' + score;

  if (isLast) {
    $id('trans-next-label').textContent = '트리 완성!';
    $id('trans-next').textContent       = '🎄 나만의 트리 생성 중...';
  } else {
    const next = GAME_DEFS[currentGameIdx + 1];
    $id('trans-next-label').textContent = '다음 게임';
    $id('trans-next').textContent       = next.icon + ' ' + next.name;
  }

  let countdown = 3;
  $id('trans-count').textContent = countdown;
  showScreen('screen-transition');

  const iv = setInterval(() => {
    countdown--;
    $id('trans-count').textContent = countdown;
    if (countdown <= 0) {
      clearInterval(iv);
      currentGameIdx++;
      if (currentGameIdx >= 6) showResult();
      else startCurrentGame();
    }
  }, 1000);
}

// ============================================================
// GAME 1 — 눈송이 받기 (Canvas)
// ============================================================
const game1 = {
  flakes:     [],
  basket:     { x: 0, w: 90 },
  caught:     0,
  missed:     0,
  spawnTimer: 0,
  stars:      [],
  _handlers:  {},

  init(canvas) {
    this.flakes     = [];
    this.caught     = 0;
    this.missed     = 0;
    this.penalty    = 0;
    this.spawnTimer = 0;
    this.milestone  = 0;
    this.basket.x   = canvas.width / 2;
    this.basket.w   = clamp(canvas.width * 0.22, 60, 100);

    // Static background stars
    this.stars = Array.from({ length: 28 }, (_, i) => ({
      x:  (Math.sin(i * 2.3 + 1) * 0.5 + 0.5) * canvas.width,
      y:  (Math.sin(i * 1.7 + 2) * 0.5 + 0.5) * canvas.height * 0.8,
      r:  0.6 + (i % 3) * 0.5,
      tw: Math.random() * Math.PI * 2,
    }));

    // Seed a few flakes immediately
    for (let i = 0; i < 4; i++) this._spawnFlake(canvas, (i / 4) * canvas.height * 0.6);

    const moveBasket = (clientX, rect) => {
      const sx = canvas.width / rect.width;
      this.basket.x = clamp((clientX - rect.left) * sx, this.basket.w / 2, canvas.width - this.basket.w / 2);
    };
    const onMouseMove = e => moveBasket(e.clientX, canvas.getBoundingClientRect());
    const onTouch = e => { e.preventDefault(); moveBasket(e.touches[0].clientX, canvas.getBoundingClientRect()); };

    canvas.addEventListener('mousemove', onMouseMove);
    canvas.addEventListener('touchstart', onTouch, { passive: false });
    canvas.addEventListener('touchmove',  onTouch, { passive: false });
    this._handlers = { onMouseMove, onTouch, canvas };
  },

  _spawnFlake(canvas, startY) {
    const r = 5 + Math.random() * 9;
    // 25% 확률로 나쁜 아이템 (연탄/눈덩이) — 첫 씨앗 제외
    const isEvil = startY === undefined && Math.random() < 0.25;
    this.flakes.push({
      x:     r + Math.random() * (canvas.width - r * 2),
      y:     startY !== undefined ? startY : -r,
      r,
      type:  isEvil ? 'evil' : 'snow',
      speed: 110 + Math.random() * 90 + (1 - r / 14) * 60 + this.milestone * 15,
      angle: Math.random() * Math.PI * 2,
      drift: (Math.random() - 0.5) * 25,
      op:    0.65 + Math.random() * 0.35,
    });
  },

  update(dt, canvas, timeLeft) {
    const progress   = 1 - timeLeft / 30;
    const spawnRate  = Math.max(0.18, 0.55 - progress * 0.37 - this.milestone * 0.04);
    this.spawnTimer += dt;
    while (this.spawnTimer >= spawnRate) {
      this._spawnFlake(canvas);
      this.spawnTimer -= spawnRate;
    }

    const basketY = canvas.height - 52;
    const bHalf   = this.basket.w / 2;

    for (let i = this.flakes.length - 1; i >= 0; i--) {
      const f = this.flakes[i];
      f.y     += f.speed * dt;
      f.x     += f.drift * dt;
      f.angle += 0.6 * dt;

      if (f.y >= basketY - f.r * 0.5 && f.y < basketY + 20) {
        if (f.x >= this.basket.x - bHalf && f.x <= this.basket.x + bHalf) {
          if (f.type === 'evil') {
            this.penalty++;
            playBeep(180, 'sawtooth', 0.18, 0.12);
          } else {
            this.caught++;
            playBeep(880, 'sine', 0.07, 0.1);
            const ms = Math.floor(this.caught / 5);
            if (ms > this.milestone) {
              this.milestone = ms;
              for (let j = 0; j < 5; j++) this._spawnFlake(canvas);
            }
          }
          this.flakes.splice(i, 1);
          continue;
        }
      }
      if (f.y > canvas.height + 20 || f.x < -20 || f.x > canvas.width + 20) {
        if (f.y > canvas.height - 60) this.missed++;
        this.flakes.splice(i, 1);
      }
    }
  },

  draw(ctx, canvas) {
    // Sky
    const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
    bg.addColorStop(0, '#060f1e');
    bg.addColorStop(1, '#0d1f30');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Stars
    this.stars.forEach(s => {
      s.tw += 0.04;
      ctx.globalAlpha = 0.3 + Math.sin(s.tw) * 0.25;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Flakes
    this.flakes.forEach(f => this._drawFlake(ctx, f));

    // Basket
    this._drawBasket(ctx, canvas);

    // HUD counter
    ctx.font      = 'bold 15px system-ui';
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.8)';
    ctx.fillText('❄ ' + this.caught, 10, 26);
    if (this.penalty > 0) {
      ctx.fillStyle = 'rgba(255,100,50,0.95)';
      ctx.fillText('🪨 -' + this.penalty, 10, 46);
    }
  },

  _drawFlake(ctx, f) {
    if (f.type === 'evil') {
      // 연탄: 어두운 볼 + 주황 테두리
      ctx.save();
      ctx.translate(f.x, f.y);
      const gr = ctx.createRadialGradient(-f.r * 0.3, -f.r * 0.3, 0, 0, 0, f.r);
      gr.addColorStop(0, `rgba(90,65,45,${f.op})`);
      gr.addColorStop(1, `rgba(18,12,8,${f.op})`);
      ctx.fillStyle = gr;
      ctx.beginPath();
      ctx.arc(0, 0, f.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = `rgba(220,90,20,${f.op * 0.8})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
      return;
    }
    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.rotate(f.angle);
    ctx.strokeStyle = `rgba(200,235,255,${f.op})`;
    ctx.lineWidth   = 1.4;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * f.r, Math.sin(a) * f.r);
      const bx = Math.cos(a) * f.r * 0.5;
      const by = Math.sin(a) * f.r * 0.5;
      ctx.moveTo(bx, by);
      ctx.lineTo(bx + Math.cos(a + 1.05) * f.r * 0.3, by + Math.sin(a + 1.05) * f.r * 0.3);
    }
    ctx.stroke();
    ctx.restore();
  },

  _drawBasket(ctx, canvas) {
    const y = canvas.height - 52;
    const h = 32;
    const w = this.basket.w;
    const x = this.basket.x - w / 2;

    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.beginPath();
    ctx.ellipse(this.basket.x, y + h + 5, w * 0.5, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    const gr = ctx.createLinearGradient(x, y, x, y + h);
    gr.addColorStop(0, '#d93025');
    gr.addColorStop(1, '#8b1a12');
    ctx.fillStyle = gr;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, w, h, 7);
    else { ctx.rect(x, y, w, h); }
    ctx.fill();

    ctx.strokeStyle = '#c9a227';
    ctx.lineWidth   = 2;
    ctx.stroke();

    ctx.fillStyle = 'rgba(255,255,255,0.18)';
    ctx.fillRect(x + 4, y + 4, w - 8, h * 0.38);
  },

  getScore() {
    const total = this.caught + this.missed;
    const base  = total === 0 ? 0 : Math.round((this.caught / total) * 100);
    return Math.max(0, base - this.penalty * 12);
  },

  cleanup() {
    const { canvas, onMouseMove, onTouch } = this._handlers;
    if (!canvas) return;
    canvas.removeEventListener('mousemove', onMouseMove);
    canvas.removeEventListener('touchstart', onTouch);
    canvas.removeEventListener('touchmove',  onTouch);
  },
};

// ============================================================
// TAP DEBOUNCE (클릭 이벤트 버블링 중복 방지)
// ============================================================
function makeTapHandler(fn, ms) {
  let last = 0;
  return () => { const now = Date.now(); if (now - last < (ms || 90)) return; last = now; fn(); };
}

// ============================================================
// GAME 2 — 선물 쌓기: 선물이 떨어질 때 빨간 존에서 TAP (DOM)
// ============================================================
const game2 = {
  giftY:    0,    // 0–1 (track 상단→하단)
  speed:    0.35, // per second
  round:    0,
  maxRounds:8,
  hits:     0,
  _handler: null,

  init() {
    this.giftY = 0; this.speed = 0.35; this.round = 0; this.hits = 0;
    $id('game-dom').innerHTML = `
      <div class="g2-wrap">
        <div class="g2-round" id="g2-round">라운드 1 / 8</div>
        <div class="g2-track" id="g2-track">
          <div class="g2-zone"></div>
          <div class="g2-gift" id="g2-gift">🎁</div>
        </div>
        <button class="btn-primary g2-tap-btn" id="g2-tap">TAP!</button>
      </div>`;
    this._handler = makeTapHandler(() => this._onTap());
    $id('game-dom').addEventListener('click', this._handler);
  },

  update(dt) {
    if (this.round >= this.maxRounds) return;
    this.giftY += this.speed * dt;
    const gift = $id('g2-gift');
    if (gift) gift.style.top = (this.giftY * 100) + '%';
    if (this.giftY > 0.92) this._nextRound(false); // missed
  },

  _onTap() {
    if (this.round >= this.maxRounds) return;
    const inZone = this.giftY >= 0.60 && this.giftY <= 0.90;
    if (inZone) {
      this.hits++;
      playBeep(660, 'triangle', 0.1, 0.1);
      const g = $id('g2-gift');
      if (g) { g.textContent = '✨'; setTimeout(() => { const e=$id('g2-gift'); if(e) e.textContent='🎁'; }, 200); }
    } else {
      playBeep(200, 'sawtooth', 0.12, 0.07);
    }
    this._nextRound(inZone);
  },

  _nextRound(hit) {
    this.round++;
    this.giftY = -0.08;
    // 라운드마다 속도 랜덤 변화 (기본 상승 + ±50% 편차)
    const base = 0.30 + this.round * 0.04;
    this.speed = base + (Math.random() - 0.5) * base * 0.9;
    const r = $id('g2-round');
    if (r) r.textContent = this.round >= this.maxRounds
      ? `완료! ${this.hits} / ${this.maxRounds} 적중 🎁`
      : (hit ? `✅ ${this.round} / ${this.maxRounds}` : `❌ ${this.round} / ${this.maxRounds}`);
    if (this.round >= this.maxRounds) setTimeout(() => forceEndCurrentGame(), 1200);
  },

  cleanup() { this._handler = null; },
  getScore() { return Math.round((this.hits / this.maxRounds) * 100); },
};

// ============================================================
// GAME 3 — 별 타이밍: 왔다갔다하는 별, 중앙 금구역에서 TAP (DOM)
// ============================================================
const game3 = {
  time:     0,
  taps:     0,
  hits:     0,
  _handler: null,

  init() {
    this.time = 0; this.taps = 0; this.hits = 0;
    $id('game-dom').innerHTML = `
      <div class="g3-wrap">
        <div class="g3-info" id="g3-info">적중: 0 / 0</div>
        <div class="g3-msg" id="g3-msg">⭐ 별이 중앙에 올 때 탭!</div>
        <div class="g3-track">
          <div class="g3-zone"></div>
          <div class="g3-star" id="g3-star">⭐</div>
        </div>
        <button class="btn-primary g3-tap-btn" id="g3-tap">✨ TAP!</button>
      </div>`;
    this._handler = makeTapHandler(() => this._onTap());
    $id('game-dom').addEventListener('click', this._handler);
  },

  _starX() {
    // 0~1, 속도 점점 빨라짐
    return 0.5 + Math.sin(this.time * (1.4 + this.time * 0.012)) * 0.44;
  },

  update(dt) {
    this.time += dt;
    const star = $id('g3-star');
    if (star) star.style.left = (this._starX() * 100) + '%';
  },

  _onTap() {
    this.taps++;
    const x = this._starX();
    const inZone = x >= 0.38 && x <= 0.62;
    if (inZone) { this.hits++; playBeep(760, 'sine', 0.09, 0.1); }
    else { playBeep(180, 'sawtooth', 0.1, 0.07); }
    const info = $id('g3-info');
    if (info) info.textContent = `적중: ${this.hits} / ${this.taps}`;
    // 적중률 별 멘트
    const acc = this.taps === 0 ? -1 : Math.round(this.hits / this.taps * 100);
    const msgEl = $id('g3-msg');
    if (msgEl) {
      if      (acc < 0)   msgEl.textContent = '⭐ 별이 중앙에 올 때 탭!';
      else if (acc >= 90) msgEl.textContent = '🎯 완벽한 타이밍!';
      else if (acc >= 70) msgEl.textContent = '👍 잘 하고 있어요!';
      else if (acc >= 50) msgEl.textContent = '😐 조금 더 집중!';
      else if (acc >= 30) msgEl.textContent = '😅 타이밍을 맞춰봐요~';
      else                msgEl.textContent = '💦 금색 구역을 노려요!';
    }
    const star = $id('g3-star');
    if (star) {
      star.style.filter = inZone ? 'brightness(3) drop-shadow(0 0 8px gold)' : 'brightness(0.4)';
      setTimeout(() => { const s=$id('g3-star'); if(s) s.style.filter=''; }, 220);
    }
  },

  cleanup() { this._handler = null; },
  getScore() { return this.taps === 0 ? 0 : Math.round((this.hits / this.taps) * 100); },
};

// ============================================================
// GAME 4 — 오너먼트 기억: 색상 시퀀스 보고 반복 (DOM)
// ============================================================
const game4 = {
  phase:     'idle', // 'show' | 'input' | 'done'
  sequence:  [],
  inputIdx:  0,
  score:     0,
  round:     0,
  maxRounds: 5,
  _timeouts: [],
  _active:   false,
  colors: ['#c0392b','#27ae60','#2980b9','#f39c12'],
  colorLabels: ['❤️','💚','💙','💛'],

  init() {
    this.phase='idle'; this.sequence=[]; this.inputIdx=0;
    this.score=0; this.round=0; this._timeouts=[]; this._active=true;
    $id('game-dom').innerHTML = `
      <div class="mem-status" id="mem-status">잠시 후 시작...</div>
      <div class="mem-buttons" id="mem-btns">
        ${this.colors.map((c,i)=>`<button class="mem-btn" data-idx="${i}" style="background:${c}">${this.colorLabels[i]}</button>`).join('')}
      </div>
      <div class="mem-round" id="mem-round">라운드 1 / 5</div>`;
    document.querySelectorAll('.mem-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (this.phase === 'input') this._onBtnTap(parseInt(btn.dataset.idx));
      });
    });
    this._t(600, () => this._nextRound());
  },

  _t(ms, fn) {
    const id = setTimeout(() => { if (this._active) fn(); }, ms);
    this._timeouts.push(id);
  },

  _nextRound() {
    this.round++;
    this.sequence.push(Math.floor(Math.random() * 4));
    this.inputIdx = 0;
    const r = $id('mem-round'); if (r) r.textContent = `라운드 ${this.round} / ${this.maxRounds}`;
    this._showSequence();
  },

  _showSequence() {
    this.phase = 'show';
    this._setStatus('👀 순서를 기억하세요!');
    this._setBtns(false);
    let t = 350;
    this.sequence.forEach(idx => {
      this._t(t, () => this._highlight(idx)); t += 420;
      this._t(t, () => this._highlight(-1));  t += 200;
    });
    this._t(t + 80, () => {
      this.phase = 'input';
      this._setStatus('🤔 같은 순서로 탭!');
      this._setBtns(true);
    });
  },

  _onBtnTap(idx) {
    if (idx === this.sequence[this.inputIdx]) {
      this._highlight(idx);
      this._t(180, () => this._highlight(-1));
      this.inputIdx++;
      if (this.inputIdx >= this.sequence.length) {
        this.score += 20;
        this._setStatus(`✅ 라운드 ${this.round} 완료!`);
        this._setBtns(false);
        if (this.round < this.maxRounds) this._t(900, () => this._nextRound());
        else { this.phase='done'; this._setStatus('🎉 완벽! 모두 완료!'); this._t(1200, () => forceEndCurrentGame()); }
      }
    } else {
      this._highlight(idx, true);
      this._setStatus('❌ 틀렸어요! 다시 보여줄게요...');
      this._setBtns(false);
      this.inputIdx = 0;
      this._t(1000, () => this._showSequence());
    }
  },

  _setStatus(text) { const e=$id('mem-status'); if(e) e.textContent=text; },

  _setBtns(active) {
    document.querySelectorAll('.mem-btn').forEach(b => {
      b.style.opacity       = active ? '0.65' : '0.25';
      b.style.pointerEvents = active ? 'auto' : 'none';
      b.style.transform     = 'scale(1)';
    });
  },

  _highlight(idx, wrong) {
    if (idx >= 0) {
      const bf = [523, 392, 330, 440];
      playBeep(bf[idx], 'sine', wrong ? 0.15 : (this.phase === 'show' ? 0.35 : 0.15), 0.09);
    }
    if (wrong) playBeep(200, 'sawtooth', 0.2, 0.08);
    document.querySelectorAll('.mem-btn').forEach((b, i) => {
      const on = i === idx;
      b.style.opacity   = on ? '1'    : '0.25';
      b.style.transform = on ? 'scale(1.18)' : 'scale(1)';
      b.style.boxShadow = on ? `0 0 24px ${wrong ? '#ff4444' : 'rgba(255,255,255,0.6)'}` : '';
    });
  },

  update() {},
  cleanup() { this._active = false; this._timeouts.forEach(clearTimeout); this._timeouts = []; },
  getScore() { return this.score; },
};

// ============================================================
// GAME 5 — 촛불 켜기: 탭해서 불 켜기, 바람으로 꺼짐 (DOM)
// ============================================================
const game5 = {
  candles:      Array(20).fill(false),
  windTimer:    0,
  windInterval: 2,
  warned:       false,

  init() {
    this.candles = Array(20).fill(false);
    this.windTimer = 0; this.warned = false;
    $id('game-dom').innerHTML = `
      <div class="candle-status" id="c5-status">촛불을 탭해서 켜세요! 💨 바람 조심!</div>
      <div class="candle-grid candle-grid-20">
        ${Array(20).fill(0).map((_,i)=>`
          <div class="candle-item" data-idx="${i}" id="ci-${i}">
            <div class="flame" id="fl-${i}">🔥</div>
            <div class="candle-body">🕯️</div>
          </div>`).join('')}
      </div>
      <div id="c5-cnt" class="c5-count">켜진 촛불: 0 / 20</div>`;
    document.querySelectorAll('.candle-item').forEach(el => {
      el.addEventListener('click', () => {
        const i = parseInt(el.dataset.idx);
        if (!this.candles[i]) {
          this.candles[i] = true;
          playBeep(440 + i * 25, 'sine', 0.15, 0.09);
          this._update(i); this._updateCount();
        }
      });
    });
  },

  _update(i) {
    const f = $id(`fl-${i}`);
    if (f) f.classList.toggle('lit', this.candles[i]);
    const ci = $id(`ci-${i}`);
    if (ci) ci.classList.toggle('candle-lit', this.candles[i]);
  },

  _updateCount() {
    const lit = this.candles.filter(Boolean).length;
    const el = $id('c5-cnt'); if (el) el.textContent = `켜진 촛불: ${lit} / 20`;
  },

  update(dt) {
    this.windTimer += dt;
    if (!this.warned && this.windTimer >= this.windInterval - 0.5) {
      this.warned = true;
      const s = $id('c5-status'); if (s) s.textContent = '💨 바람!';
    }
    if (this.windTimer >= this.windInterval) {
      this.windTimer = 0; this.warned = false;
      const lit = this.candles.map((v,i)=>v?i:-1).filter(i=>i>=0);
      if (lit.length > 0) {
        const off = lit[Math.floor(Math.random()*lit.length)];
        this.candles[off] = false;
        playBeep(220, 'sawtooth', 0.25, 0.07);
        this._update(off); this._updateCount();
        const s = $id('c5-status'); if (s) {
          s.textContent = '💨 하나가 꺼졌어요!';
          setTimeout(() => { const e=$id('c5-status'); if(e) e.textContent='다시 켜세요!'; }, 1200);
        }
      } else {
        const s = $id('c5-status'); if (s) s.textContent = '촛불을 켜세요!';
      }
    }
  },

  cleanup() {},
  getScore() { return Math.round((this.candles.filter(Boolean).length / 20) * 100); },
};

// ============================================================
// GAME 6 — 캐럴 리듬: 1초 비트에 맞춰 탭 (DOM)
// ============================================================
const game6 = {
  _startT:       0,
  _beatTimes:    [],
  _spawnedCount: 0,
  _markers:      [],
  _score:        0,
  TRAVEL:        1.1,

  init() {
    this._score = 0; this._markers = []; this._spawnedCount = 0;
    const BPM = 148, b = 60 / BPM;
    this._beatTimes = [
      0,1,2, 4,5,6, 8,9,10,11.5,
      16,17,18,19, 20,21,22,22.5, 24,25,26,27,
      32,33,34, 36,37,38, 40,41,42,43.5,
      48,49,50,51, 52,53,54,54.5, 56,57,58,59,
    ].map(x => x * b);
    const dom = $id('game-dom');
    dom.style.cssText = 'display:block;position:relative;width:100%;height:100%;padding:0;';
    dom.innerHTML = `
      <div class="g6-bg" id="g6-bg">
        <div class="g6-lane"><div class="g6-hit-zone"></div></div>
        <div class="g6-hud">
          <div class="g6-fb" id="g6-fb">🎵 탭!</div>
          <div class="g6-sc" id="g6-sc">0점</div>
        </div>
      </div>`;
    this._handler = makeTapHandler(() => this._onTap(), 60);
    dom.addEventListener('click', this._handler);
    const ctx = getAudioCtx();
    const lead = this.TRAVEL + 0.15;
    this._startT = performance.now() / 1000 + lead;
    if (ctx) this._scheduleMelody(ctx, ctx.currentTime + lead, b);
  },

  _scheduleMelody(ctx, baseT, b) {
    const F = {C4:261.63,D4:293.66,E4:329.63,F4:349.23,G4:392};
    const song = [
      [F.E4,0,1],[F.E4,1,1],[F.E4,2,2],[F.E4,4,1],[F.E4,5,1],[F.E4,6,2],
      [F.E4,8,1],[F.G4,9,1],[F.C4,10,1.5],[F.D4,11.5,0.5],[F.E4,12,4],
      [F.F4,16,1],[F.F4,17,1],[F.F4,18,1],[F.F4,19,1],
      [F.F4,20,1],[F.E4,21,1],[F.E4,22,0.5],[F.E4,22.5,0.5],
      [F.G4,24,1],[F.G4,25,1],[F.F4,26,1],[F.D4,27,1],[F.C4,28,4],
      [F.E4,32,1],[F.E4,33,1],[F.E4,34,2],[F.E4,36,1],[F.E4,37,1],[F.E4,38,2],
      [F.E4,40,1],[F.G4,41,1],[F.C4,42,1.5],[F.D4,43.5,0.5],[F.E4,44,4],
      [F.F4,48,1],[F.F4,49,1],[F.F4,50,1],[F.F4,51,1],
      [F.F4,52,1],[F.E4,53,1],[F.E4,54,0.5],[F.E4,54.5,0.5],
      [F.G4,56,1],[F.G4,57,1],[F.F4,58,1],[F.D4,59,1],[F.C4,60,4],
    ];
    song.forEach(([freq, sb, db]) => {
      const t = baseT + sb * b, dur = db * b;
      try {
        const osc = ctx.createOscillator(), g = ctx.createGain();
        osc.connect(g); g.connect(ctx.destination);
        osc.type = 'triangle'; osc.frequency.value = freq;
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.1, t + 0.02);
        g.gain.linearRampToValueAtTime(0.07, t + dur * 0.7);
        g.gain.linearRampToValueAtTime(0, t + dur * 0.95);
        osc.start(t); osc.stop(t + dur);
      } catch(e) {}
    });
  },

  update() {
    const now = performance.now() / 1000 - this._startT;
    while (this._spawnedCount < this._beatTimes.length) {
      const bt = this._beatTimes[this._spawnedCount];
      if (now >= bt - this.TRAVEL) {
        const el = document.createElement('div');
        el.className = 'g6-marker';
        const bg = $id('g6-bg'); if (bg) bg.appendChild(el);
        this._markers.push({ beatT: bt, el, hit: false, missed: false });
        this._spawnedCount++;
      } else break;
    }
    this._markers.forEach(m => {
      if (!m.el || !m.el.parentNode) return;
      const timeUntil = m.beatT - now;
      m.el.style.top = (0.75 * (1 - timeUntil / this.TRAVEL) * 100) + '%';
      if (!m.hit && !m.missed && timeUntil < -0.42) { m.missed = true; m.el.classList.add('missed'); }
      if ((m.hit || m.missed) && timeUntil < -2.0) m.el.remove();
    });
  },

  _onTap() {
    const now = performance.now() / 1000 - this._startT;
    let best = null, bestD = 0.42;
    this._markers.forEach(m => {
      if (m.hit || m.missed) return;
      const d = Math.abs(m.beatT - now);
      if (d < bestD) { bestD = d; best = m; }
    });
    const fb = $id('g6-fb'), sc = $id('g6-sc');
    if (best) {
      best.hit = true; best.el.classList.add('hit');
      let pts=0, msg='';
      if      (bestD < 0.1)  { pts=3; msg='🎯 완벽!'; playBeep(880,'sine',0.09,0.12); }
      else if (bestD < 0.22) { pts=2; msg='👍 좋아!'; playBeep(660,'sine',0.09,0.1); }
      else                   { pts=1; msg='😐 그럭저럭'; playBeep(440,'sine',0.09,0.08); }
      this._score += pts;
      if(fb){fb.textContent=msg;fb.style.opacity='1';setTimeout(()=>{const e=$id('g6-fb');if(e)e.style.opacity='0.3';},400);}
    } else {
      playBeep(200,'sawtooth',0.1,0.07);
      if(fb){fb.textContent='💔 빗나감';fb.style.opacity='1';setTimeout(()=>{const e=$id('g6-fb');if(e)e.style.opacity='0.3';},400);}
    }
    if(sc) sc.textContent = this._score + '점';
  },

  cleanup() {
    this._handler = null;
    this._markers.forEach(m => { try { m.el?.remove(); } catch(e){} });
    this._markers = [];
    const dom = $id('game-dom'); if (dom) dom.style.cssText = '';
  },

  getScore() {
    const max = this._beatTimes.length * 3;
    return max === 0 ? 0 : Math.min(100, Math.round(this._score / max * 100));
  },
};

// ============================================================
// GAME DEFINITIONS
// ============================================================
const GAME_DEFS = [
  { id:'snow',      name:'눈송이 받기',  icon:'❄️', duration:30, usesCanvas:true,  instruction:'화면을 드래그해서 바구니를 움직이세요!',  game:game1 },
  { id:'gifts',     name:'선물 쌓기',    icon:'🎁', duration:30, usesCanvas:false, instruction:'선물이 빨간 칸에 들어올 때 TAP!',           game:game2 },
  { id:'star',      name:'별 타이밍',    icon:'⭐', duration:30, usesCanvas:false, instruction:'별이 중앙 금색 구역에 올 때 TAP!',         game:game3 },
  { id:'ornaments', name:'오너먼트 기억', icon:'🔮', duration:30, usesCanvas:false, instruction:'순서를 기억해서 같은 순서로 탭하세요!',    game:game4 },
  { id:'lights',    name:'촛불 켜기',    icon:'🕯️', duration:15, usesCanvas:false, instruction:'촛불을 탭해서 켜세요! 2초마다 바람!',      game:game5 },
  { id:'special',   name:'캐럴 리듬',    icon:'🎵', duration:30, usesCanvas:false, instruction:'Jingle Bells - 비트에 맞춰 탭하세요!',     game:game6 },
];

// ============================================================
// RESULT / TREE
// ============================================================
const ORNAMENT_POS = [
  // Layer 1
  {x:140,y:72},{x:160,y:72},
  {x:122,y:95},{x:150,y:98},{x:178,y:95},
  // Layer 2
  {x:112,y:140},{x:150,y:138},{x:188,y:140},
  {x:92,y:168},{x:125,y:170},{x:175,y:170},{x:208,y:168},
  {x:72,y:195},{x:108,y:197},{x:150,y:198},{x:192,y:197},{x:228,y:195},
  // Layer 3
  {x:118,y:218},{x:150,y:216},{x:182,y:218},
  {x:93,y:242},{x:124,y:244},{x:150,y:245},{x:176,y:244},{x:207,y:242},
  {x:65,y:267},{x:100,y:268},{x:130,y:270},{x:150,y:271},{x:170,y:270},{x:200,y:268},{x:235,y:267},
];

function getOrnamentColors(score) {
  const idx = Math.min(4, Math.floor(score / 20));
  return [
    ['#c0392b'],
    ['#c0392b','#c9a227'],
    ['#c0392b','#c9a227','#2980b9'],
    ['#c0392b','#c9a227','#2980b9','#8e44ad'],
    ['#c0392b','#c9a227','#2980b9','#8e44ad','#27ae60'],
  ][idx];
}

function drawStar(ctx, x, y, tier) {
  const r = 7 + tier * 3;
  if (tier === 0) {
    ctx.fillStyle = '#555';
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI*2); ctx.fill();
    return;
  }
  if (tier === 4) {
    const glow = ctx.createRadialGradient(x, y, 1, x, y, r + 10);
    glow.addColorStop(0, 'rgba(255,215,0,0.55)');
    glow.addColorStop(1, 'rgba(255,215,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(x, y, r + 10, 0, Math.PI*2); ctx.fill();
  }
  ctx.fillStyle = tier >= 3 ? '#ffd700' : '#f1c40f';
  ctx.beginPath();
  for (let i = 0; i < 5; i++) {
    const a  = (i / 5) * Math.PI * 2 - Math.PI / 2;
    const ar = a + Math.PI / 5;
    if (i === 0) ctx.moveTo(x + Math.cos(a)*r, y + Math.sin(a)*r);
    else         ctx.lineTo(x + Math.cos(a)*r, y + Math.sin(a)*r);
    ctx.lineTo(x + Math.cos(ar)*r*0.4, y + Math.sin(ar)*r*0.4);
  }
  ctx.closePath(); ctx.fill();
}

function drawTree(ctx) {
  const W = 300, H = 380, cx = 150;

  // Sky
  const bgG = ctx.createLinearGradient(0, 0, 0, H);
  bgG.addColorStop(0, '#060f1e');
  bgG.addColorStop(0.82, '#0a1a2f');
  bgG.addColorStop(1, '#c8e4f5');
  ctx.fillStyle = bgG;
  ctx.fillRect(0, 0, W, H);

  // Stars
  for (let i = 0; i < 22; i++) {
    const sx = (Math.sin(i * 2.3 + 1) * 0.5 + 0.5) * W;
    const sy = (Math.sin(i * 1.7 + 2) * 0.5 + 0.5) * H * 0.72;
    const sr = 0.5 + (i % 3) * 0.4;
    ctx.globalAlpha = 0.35 + (i % 5) * 0.08;
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(sx, sy, sr, 0, Math.PI*2); ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Snow ground
  const snowG = ctx.createLinearGradient(0, 318, 0, H);
  snowG.addColorStop(0, '#cce4f4');
  snowG.addColorStop(1, '#fff');
  ctx.fillStyle = snowG;
  ctx.beginPath();
  ctx.moveTo(0, 326); ctx.quadraticCurveTo(cx, 310, W, 326);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();

  // Tree layers
  const layers = [
    { tip:[cx,32],  left:[72, 118], right:[228,118] },
    { tip:[cx,98],  left:[42, 203], right:[258,203] },
    { tip:[cx,168], left:[16, 283], right:[284,283] },
  ];

  layers.forEach(l => {
    ctx.fillStyle = '#1a5230';
    ctx.beginPath();
    ctx.moveTo(l.tip[0]+2, l.tip[1]+3);
    ctx.lineTo(l.left[0]+3, l.left[1]+3);
    ctx.lineTo(l.right[0]+3, l.right[1]+3);
    ctx.closePath(); ctx.fill();

    const treeG = ctx.createLinearGradient(l.left[0], 0, l.right[0], 0);
    treeG.addColorStop(0, '#1e6635');
    treeG.addColorStop(0.4, '#2d8a44');
    treeG.addColorStop(1, '#1e6635');
    ctx.fillStyle = treeG;
    ctx.beginPath();
    ctx.moveTo(l.tip[0], l.tip[1]);
    ctx.lineTo(l.left[0], l.left[1]);
    ctx.lineTo(l.right[0], l.right[1]);
    ctx.closePath(); ctx.fill();
  });

  // Trunk
  const trG = ctx.createLinearGradient(135,0,165,0);
  trG.addColorStop(0,'#5c3317'); trG.addColorStop(0.4,'#8b4513'); trG.addColorStop(1,'#5c3317');
  ctx.fillStyle = trG;
  ctx.fillRect(136, 283, 28, 38);

  // Snow on branches
  const snowLevel = Math.round(gameResults.snow / 100 * 3);
  if (snowLevel > 0) {
    ctx.fillStyle = `rgba(255,255,255,${0.45 + snowLevel * 0.15})`;
    layers.forEach(l => {
      const sw = snowLevel * 5;
      ctx.beginPath();
      ctx.moveTo(l.left[0], l.left[1]);
      ctx.quadraticCurveTo(cx, l.left[1] - sw, l.right[0], l.right[1]);
      ctx.lineTo(l.right[0], l.right[1] + sw * 1.5);
      ctx.quadraticCurveTo(cx, l.left[1] + sw * 2.5, l.left[0], l.left[1] + sw * 1.5);
      ctx.closePath(); ctx.fill();
    });
  }

  // Lights
  const lightLevel = Math.round(gameResults.lights / 100 * 3);
  if (lightLevel > 0) {
    const lColors = lightLevel === 1 ? ['rgba(255,255,200,0.9)'] :
                    lightLevel === 2 ? ['rgba(255,220,80,0.9)','rgba(255,180,80,0.8)'] :
                    ['rgba(255,80,80,0.9)','rgba(80,255,150,0.9)','rgba(80,180,255,0.9)','rgba(255,220,80,0.9)'];
    ORNAMENT_POS.forEach((pos, i) => {
      if (i % 2 !== 0) return;
      ctx.fillStyle = lColors[i % lColors.length];
      ctx.globalAlpha = 0.9;
      ctx.beginPath(); ctx.arc(pos.x, pos.y - 7, 2.5, 0, Math.PI*2); ctx.fill();
      if (lightLevel === 3) {
        ctx.globalAlpha = 0.18;
        ctx.beginPath(); ctx.arc(pos.x, pos.y - 7, 6, 0, Math.PI*2); ctx.fill();
      }
    });
    ctx.globalAlpha = 1;
  }

  // Ornaments
  const ornCount   = Math.round(gameResults.ornaments / 100 * ORNAMENT_POS.length);
  const ornPalette = getOrnamentColors(gameResults.ornaments);
  for (let i = 0; i < ornCount; i++) {
    const p = ORNAMENT_POS[i];
    const c = ornPalette[i % ornPalette.length];
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath(); ctx.arc(p.x+1, p.y+1, 5.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = c;
    ctx.beginPath(); ctx.arc(p.x, p.y, 5.5, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.beginPath(); ctx.arc(p.x-1.5, p.y-1.8, 2, 0, Math.PI*2); ctx.fill();
    ctx.fillStyle = '#c9a227';
    ctx.fillRect(p.x-1, p.y-7.5, 2, 4);
  }

  // Gifts
  const giftCount  = Math.round(gameResults.gifts / 100 * 5);
  const giftColors = ['#c0392b','#2980b9','#27ae60','#e67e22','#8e44ad'];
  const giftXs     = [100,185,65,218,140];
  for (let i = 0; i < giftCount; i++) {
    const gx = giftXs[i] - 14, gy = 302, gw = 28, gh = 22;
    ctx.fillStyle = giftColors[i];
    ctx.fillRect(gx, gy, gw, gh);
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.fillRect(gx + gw/2 - 1.5, gy, 3, gh);
    ctx.fillRect(gx, gy + gh/2 - 1.5, gw, 3);
    ctx.strokeStyle = '#c9a227'; ctx.lineWidth = 1;
    ctx.strokeRect(gx, gy, gw, gh);
  }

  // Special (candy canes / bells)
  const spLevel = Math.round(gameResults.special / 100 * 3);
  if (spLevel >= 1) {
    _drawCandyCane(ctx, 20, 268);
    if (spLevel >= 2) _drawCandyCane(ctx, 266, 268);
    if (spLevel >= 3) { _drawBell(ctx, 112, 55); _drawBell(ctx, 188, 55); }
  }

  // Star on top
  drawStar(ctx, cx, 22, Math.round(gameResults.star / 100 * 4));
}

function _drawCandyCane(ctx, x, y) {
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  ctx.beginPath();
  ctx.moveTo(x, y + 24); ctx.lineTo(x, y + 8);
  ctx.quadraticCurveTo(x, y, x + 7, y);
  ctx.stroke();
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 2.5;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(x, y + 24); ctx.lineTo(x, y + 8);
  ctx.quadraticCurveTo(x, y, x + 7, y);
  ctx.stroke();
  ctx.setLineDash([]);
}

function _drawBell(ctx, x, y) {
  ctx.fillStyle = '#c9a227';
  ctx.beginPath();
  ctx.arc(x, y, 7, Math.PI, 0);
  ctx.lineTo(x + 7, y + 10); ctx.lineTo(x - 7, y + 10);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#8b6914';
  ctx.beginPath(); ctx.arc(x, y + 11, 2.5, 0, Math.PI*2); ctx.fill();
}

function showResult() {
  // Score list
  const scoreEl = $id('result-scores');
  const labels  = [
    { id:'snow',      icon:'❄️', name:'눈송이 받기' },
    { id:'gifts',     icon:'🎁', name:'선물 쌓기' },
    { id:'star',      icon:'⭐', name:'별 타이밍' },
    { id:'ornaments', icon:'🔮', name:'오너먼트 기억' },
    { id:'lights',    icon:'🕯️', name:'촛불 켜기' },
    { id:'special',   icon:'🎵', name:'캐럴 리듬' },
  ];
  scoreEl.innerHTML = labels.map(l => `
    <div class="score-item">
      <span class="s-icon">${l.icon}</span>
      <span class="s-name">${l.name}</span>
      <span class="s-val">${gameResults[l.id]}</span>
    </div>`).join('');

  // Draw tree
  const treeCanvas = $id('tree-canvas');
  const ctx = treeCanvas.getContext('2d');
  drawTree(ctx);

  // Replay challenge hint
  const hintEl = $id('replay-hint');
  if (hintEl) hintEl.innerHTML = _replayHint();

  showScreen('screen-result');
  playChristmasMusic();
}

function _replayHint() {
  const r = gameResults;
  const hints = [];

  if (r.snow >= 75)      hints.push({ e:'⛄', msg:'이번엔 연탄만 피해서 눈 없는 트리에 도전해볼까요?' });
  else if (r.snow <= 25) hints.push({ e:'🌨', msg:'눈을 더 많이 받으면 눈 덮인 트리가 완성돼요!' });

  if (r.gifts >= 75)      hints.push({ e:'🎁', msg:'이번엔 선물 딱 1개만 성공시키는 미니멀 트리는 어떨까요?' });
  else if (r.gifts <= 25) hints.push({ e:'🎁', msg:'선물을 더 많이 쌓으면 트리 아래가 풍성해져요!' });

  if (r.star >= 75)       hints.push({ e:'⭐', msg:'별 타이밍을 모두 빗나가면 별 없는 트리가 된대요. 도전?' });
  else if (r.star <= 25)  hints.push({ e:'⭐', msg:'타이밍을 더 맞추면 꼭대기 별이 훨씬 빛나요!' });

  if (r.ornaments >= 75)      hints.push({ e:'🔮', msg:'오너먼트 없는 미니멀 트리, 의도적으로 틀려보는 건 어떨까요?' });
  else if (r.ornaments <= 25) hints.push({ e:'🔮', msg:'순서를 더 잘 기억하면 오너먼트가 가득 달려요!' });

  if (r.lights >= 75)      hints.push({ e:'🕯️', msg:'촛불 1개만 켜서 아늑한 분위기 트리에 도전해보세요!' });
  else if (r.lights <= 25) hints.push({ e:'🕯️', msg:'촛불을 더 많이 켜면 트리가 반짝반짝해져요!' });

  if (r.special >= 75)      hints.push({ e:'🎵', msg:'리듬을 완전히 무시하면 어떤 트리가 될까요?' });
  else if (r.special <= 25) hints.push({ e:'🎵', msg:'비트에 맞춰 탭하면 별빛 이펙트가 더 화려해져요!' });

  if (hints.length === 0) return '';

  // 최대 2개 무작위 선택
  hints.sort(() => Math.random() - 0.5);
  const picks = hints.slice(0, 2);

  return `<div class="replay-hint-title">🔄 다음엔 이런 트리 어때요?</div>` +
    picks.map(h => `<div class="replay-hint-item"><span>${h.e}</span><span>${h.msg}</span></div>`).join('');
}

function downloadTree() {
  const src = $id('tree-canvas');               // 300 × 380
  const pad = 28;
  const textH = 56;
  const out = document.createElement('canvas');
  out.width  = src.width  + pad * 2;
  out.height = src.height + pad * 2 + textH;
  const ctx = out.getContext('2d');

  // Background gradient matching game palette
  const bg = ctx.createLinearGradient(0, 0, 0, out.height);
  bg.addColorStop(0, '#0a1628');
  bg.addColorStop(1, '#060f1e');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, out.width, out.height);

  // Tree
  ctx.drawImage(src, pad, pad);

  // "Merry Christmas & Happy New Year!"
  const cy = src.height + pad + textH / 2 + 2;
  ctx.textAlign    = 'center';
  ctx.textBaseline = 'middle';

  ctx.font      = 'bold 15px serif';
  ctx.fillStyle = '#c9a227';
  ctx.shadowColor   = 'rgba(201,162,39,0.6)';
  ctx.shadowBlur    = 8;
  ctx.fillText('🎄 Merry Christmas', out.width / 2, cy - 13);

  ctx.font      = 'bold 13px serif';
  ctx.fillStyle = '#fff';
  ctx.shadowColor = 'rgba(255,255,255,0.4)';
  ctx.shadowBlur  = 6;
  ctx.fillText('& Happy New Year! 🎉', out.width / 2, cy + 14);

  ctx.shadowBlur = 0;

  const link = document.createElement('a');
  link.download = 'my-christmas-tree.png';
  link.href = out.toDataURL('image/png');
  link.click();
}

function shareGame() {
  const text = `🎄 미니게임으로 만든 나만의 크리스마스 트리!\n점수: 눈${gameResults.snow} 선물${gameResults.gifts} 별${gameResults.star} 오너먼트${gameResults.ornaments} 촛불${gameResults.lights} 리듬${gameResults.special}`;
  if (navigator.share) {
    navigator.share({ title: '나만의 크리스마스 트리', text, url: GITHUB_URL });
  } else {
    navigator.clipboard.writeText(GITHUB_URL + '\n' + text)
      .then(() => alert('링크가 복사되었습니다! 🎄'))
      .catch(() => alert('공유하기: ' + GITHUB_URL));
  }
}

// ============================================================
// CHRISTMAS MUSIC (Web Audio — Jingle Bells chorus)
// ============================================================
function playChristmasMusic() {
  try {
    const AC   = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx  = new AC();
    const bpm  = 148;
    const beat = 60 / bpm;

    // Note frequencies
    const F = { C4:261.63, D4:293.66, E4:329.63, F4:349.23, G4:392.00, A4:440.00, B4:493.88 };
    // [freq, beats, (optional rest before next)]
    const song = [
      [F.E4,1],[F.E4,1],[F.E4,2],
      [F.E4,1],[F.E4,1],[F.E4,2],
      [F.E4,1],[F.G4,1],[F.C4,1.5],[F.D4,0.5],[F.E4,4],
      [F.F4,1],[F.F4,1],[F.F4,1],[F.F4,1],
      [F.F4,1],[F.E4,1],[F.E4,1],[F.E4,0.5],[F.E4,0.5],
      [F.E4,1],[F.D4,1],[F.D4,1],[F.E4,1],[F.D4,2],[F.G4,2],
      [F.E4,1],[F.E4,1],[F.E4,2],
      [F.E4,1],[F.E4,1],[F.E4,2],
      [F.E4,1],[F.G4,1],[F.C4,1.5],[F.D4,0.5],[F.E4,4],
      [F.F4,1],[F.F4,1],[F.F4,1],[F.F4,1],
      [F.F4,1],[F.E4,1],[F.E4,1],[F.E4,0.5],[F.E4,0.5],
      [F.G4,1],[F.G4,1],[F.F4,1],[F.D4,1],[F.C4,4],
    ];

    let t = ctx.currentTime + 0.08;
    song.forEach(([freq, beats]) => {
      const dur  = beats * beat;
      const osc  = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type            = 'triangle';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(0.1, t + 0.02);
      gain.gain.linearRampToValueAtTime(0.08, t + dur * 0.72);
      gain.gain.linearRampToValueAtTime(0, t + dur * 0.95);
      osc.start(t);
      osc.stop(t + dur);
      t += dur;
    });
  } catch (e) {
    console.warn('Audio unavailable:', e);
  }
}

// ============================================================
// INIT
// ============================================================
function resetGame() {
  currentGameIdx = 0;
  gameResults    = { snow: 0, gifts: 0, star: 0, ornaments: 0, lights: 0, special: 0 };
  gameActive     = false;
  cancelAnimationFrame(animId);
  animId = null;
}

document.addEventListener('DOMContentLoaded', () => {
  $id('btn-start').addEventListener('click', () => {
    resetGame();
    startCurrentGame();
  });
  $id('btn-download').addEventListener('click', downloadTree);
  $id('btn-share').addEventListener('click', shareGame);
  $id('btn-replay').addEventListener('click', () => {
    resetGame();
    showScreen('screen-intro');
  });
});
