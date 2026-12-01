import * as THREE from '/games/snowboard-kids/vendor/three.module.js';
import {
  buildN64CourseVisuals,
  buildN64RiderVisual,
  buildN64CollectiblesFactory,
} from '/games/snowboard-kids/n64-scene-builder.js';

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

const SHOT_LABELS = ['', 'Bola de Nieve', 'Bomba', 'Mano Gigante', 'Paracaídas', 'Cohete Guía'];
const ITEM_LABELS = ['', 'Turbo Tabla', 'Fantasma', 'Ventilador', 'Congelar', 'Roca Escudo'];

const nextFrame = () => new Promise((resolve) => requestAnimationFrame(() => resolve()));

function wrapAngle(a) {
  let v = (a + Math.PI) % TAU;
  if (v < 0) v += TAU;
  return v - Math.PI;
}

class ArcadeAudioSynth {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!this.ctx) this.ctx = new AC();
      if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => undefined);
    } catch {
      // Ignore audio blocks in restricted environments
    }
  }

  tone(freqStart, freqEnd, duration, type = 'triangle', gainVal = 0.08, delay = 0) {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return;
    try {
      const now = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(40, freqStart), now);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(gainVal, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Ignore synthesis errors
    }
  }

  playCountdown(step) {
    if (step > 0) this.tone(440, 440, 0.14, 'sine', 0.07);
    else this.tone(660, 990, 0.34, 'triangle', 0.1);
  }
  playJump() { this.tone(240, 560, 0.18, 'sine', 0.06); }
  playCoin() { this.tone(920, 1380, 0.12, 'sine', 0.055); }
  playBoxBreak() {
    this.tone(520, 1040, 0.16, 'triangle', 0.09);
    this.tone(780, 1320, 0.18, 'sine', 0.07, 0.06);
  }
  playBoost() { this.tone(180, 720, 0.28, 'sawtooth', 0.055); }
  playShotFire() { this.tone(640, 260, 0.16, 'square', 0.05); }
  playExplosion() { this.tone(170, 48, 0.36, 'sawtooth', 0.09); }
  playSpinout() { this.tone(420, 140, 0.34, 'sawtooth', 0.07); }
  playFinish() {
    [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
      this.tone(f, f * 1.02, 0.24, 'triangle', 0.09, idx * 0.09);
    });
  }
}

function makeCanvasTexture(width, height, drawFn, { srgb = true, repeat = [1, 1], anisotropy = 4 } = {}) {
  const cvs = document.createElement('canvas');
  cvs.width = width;
  cvs.height = height;
  const ctx = cvs.getContext('2d');
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(cvs);
  if (srgb) tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeat[0], repeat[1]);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

function drawQuestionBoxTexture(ctx, w, h, mainHex, lightHex, badgeHex) {
  const g = ctx.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, lightHex);
  g.addColorStop(1, mainHex);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 22;
  ctx.strokeRect(22, 22, w - 44, h - 44);
  ctx.fillStyle = badgeHex;
  ctx.fillRect(54, 54, w - 108, h - 108);
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 280px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('?', w / 2, h / 2 + 12);
}

async function generateBiomeTextures(courseDoc, maxAniso, onProgress) {
  const aniso = Math.min(6, Math.max(1, maxAniso || 4));
  const theme = courseDoc.theme || {};
  const biome = courseDoc.biome || 'alpine_day';
  const tex = {};

  onProgress(0.35, `Generando texturas HD de ${courseDoc.name}…`);
  await nextFrame();

  tex.road = makeCanvasTexture(
    512,
    512,
    (ctx, w, h) => {
      if (biome === 'night_city') {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(0, 0, w, h);
        ctx.fillStyle = 'rgba(148, 163, 184, 0.14)';
        for (let i = 0; i < 650; i += 1) {
          ctx.fillRect((i * 73) % w, (i * 131) % h, 3, 3);
        }
        ctx.fillStyle = '#facc15';
        ctx.fillRect(w * 0.48, 16, w * 0.04, h * 0.38);
        ctx.fillRect(w * 0.48, h * 0.56, w * 0.04, h * 0.36);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
        ctx.fillRect(14, 0, 8, h);
        ctx.fillRect(w - 22, 0, 8, h);
      } else if (biome === 'amusement_park') {
        const seg = 64;
        for (let y = 0; y < h; y += seg) {
          for (let x = 0; x < w; x += seg) {
            const odd = ((x / seg) + (y / seg)) % 2 === 0;
            ctx.fillStyle = odd ? '#fdf4ff' : '#fbcfe8';
            ctx.fillRect(x, y, seg, seg);
          }
        }
        ctx.strokeStyle = 'rgba(217, 70, 239, 0.25)';
        ctx.lineWidth = 5;
        ctx.strokeRect(4, 4, w - 8, h - 8);
      } else if (biome === 'desert_ruins' || biome === 'canyon_sunset') {
        ctx.fillStyle = biome === 'desert_ruins' ? '#fef08a' : '#fef3c7';
        ctx.fillRect(0, 0, w, h);
        for (let y = 0; y < h; y += 22) {
          ctx.strokeStyle = biome === 'desert_ruins' ? 'rgba(217, 119, 6, 0.22)' : 'rgba(234, 88, 12, 0.2)';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.bezierCurveTo(w * 0.33, y + 10, w * 0.66, y - 10, w, y);
          ctx.stroke();
        }
      } else if (biome === 'ninja_dojo') {
        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.28)';
        ctx.lineWidth = 4;
        for (let y = 0; y < h; y += 64) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(w, y);
          ctx.stroke();
        }
        for (let x = 0; x < w; x += 64) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
      } else {
        ctx.fillStyle = theme.roadColor || '#f8fbff';
        ctx.fillRect(0, 0, w, h);
        ctx.strokeStyle = biome === 'grass_meadow' ? 'rgba(34, 197, 94, 0.2)' : 'rgba(147, 197, 253, 0.32)';
        ctx.lineWidth = 3;
        for (let x = 24; x < w; x += 32) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, h);
          ctx.stroke();
        }
        for (let i = 0; i < 800; i += 1) {
          ctx.fillStyle = i % 3 === 0 ? '#ffffff' : 'rgba(186, 230, 253, 0.45)';
          ctx.fillRect((i * 157) % w, (i * 223) % h, 2.5, 2.5);
        }
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.bankWall = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, theme.roadColor || '#e2f2fe');
      g.addColorStop(0.28, theme.roadAccent || '#94a3b8');
      g.addColorStop(1, theme.bankColor || '#334155');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i += 1) {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(15,23,42,0.22)';
        ctx.fillRect((i * 47) % w, 50 + ((i * 31) % (h - 50)), 22 + (i % 18), 8);
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.wood = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#8b5a2b';
      ctx.fillRect(0, 0, w, h);
      for (let p = 0; p < 4; p += 1) {
        const px = p * (w / 4);
        ctx.fillStyle = p % 2 === 0 ? '#9a6534' : '#7f5025';
        ctx.fillRect(px + 2, 0, w / 4 - 4, h);
        ctx.fillStyle = '#472810';
        ctx.fillRect(px, 0, 3, h);
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.boostPad = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => {
      ctx.fillStyle = '#0284c7';
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = '#e0f2fe';
      ctx.lineWidth = 8;
      ctx.strokeRect(8, 8, w - 16, h - 16);
      for (let row = 0; row < 3; row += 1) {
        const cy = 58 + row * 72;
        ctx.fillStyle = row === 1 ? '#fde047' : '#ffffff';
        ctx.beginPath();
        ctx.moveTo(42, cy + 22);
        ctx.lineTo(w / 2, cy - 20);
        ctx.lineTo(w - 42, cy + 22);
        ctx.lineTo(w - 42, cy + 40);
        ctx.lineTo(w / 2, cy);
        ctx.lineTo(42, cy + 40);
        ctx.closePath();
        ctx.fill();
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.finishBanner = makeCanvasTexture(
    512,
    128,
    (ctx, w, h) => {
      const cell = 16;
      for (let y = 0; y < h; y += cell) {
        for (let x = 0; x < w; x += cell) {
          ctx.fillStyle = ((x / cell) + (y / cell)) % 2 === 0 ? '#0f172a' : '#f8fafc';
          ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.fillStyle = 'rgba(2, 132, 199, 0.92)';
      ctx.fillRect(68, 24, w - 136, h - 48);
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 4;
      ctx.strokeRect(68, 24, w - 136, h - 48);
      ctx.fillStyle = '#ffffff';
      ctx.font = '900 32px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`META · ${courseDoc.name.toUpperCase()}`, w / 2, h / 2);
    },
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.boxRed = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => drawQuestionBoxTexture(ctx, w, h, '#dc2626', '#fb7185', '#991b1b'),
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );
  tex.boxBlue = makeCanvasTexture(
    256,
    256,
    (ctx, w, h) => drawQuestionBoxTexture(ctx, w, h, '#0284c7', '#38bdf8', '#075985'),
    { srgb: true, repeat: [1, 1], anisotropy: aniso },
  );

  tex.skyDome = makeCanvasTexture(
    512,
    256,
    (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0.0, theme.skyTop || '#0284c7');
      sky.addColorStop(0.55, theme.skyBottom || '#bae6fd');
      sky.addColorStop(1.0, theme.valleyColor || '#f1f5f9');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      if (biome === 'night_city' || biome === 'ninja_dojo' || biome === 'amusement_park') {
        for (let i = 0; i < 180; i += 1) {
          ctx.fillStyle = i % 4 === 0 ? '#fef08a' : 'rgba(255,255,255,0.85)';
          ctx.fillRect((i * 199) % w, (i * 83) % (h * 0.55), 2, 2);
        }
      } else {
        const sun = ctx.createRadialGradient(w * 0.72, h * 0.28, 6, w * 0.72, h * 0.28, 92);
        sun.addColorStop(0, '#fffbeb');
        sun.addColorStop(0.35, 'rgba(254, 240, 138, 0.45)');
        sun.addColorStop(1, 'rgba(254, 240, 138, 0)');
        ctx.fillStyle = sun;
        ctx.fillRect(0, 0, w, h);
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: 1 },
  );

  onProgress(0.58, 'Texturas HD listas · Construyendo pista real 3D…');
  await nextFrame();
  return tex;
}

function makeBoardTexture(board) {
  return makeCanvasTexture(
    128,
    256,
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, board.primary || '#0284c7');
      grad.addColorStop(0.5, board.secondary || '#38bdf8');
      grad.addColorStop(1, board.primary || '#0284c7');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = board.accent || '#facc15';
      ctx.fillRect(w * 0.42, 0, w * 0.16, h);

      if (board.shape === 'star') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        const cx = w / 2;
        const cy = h * 0.5;
        for (let i = 0; i < 10; i += 1) {
          const r = i % 2 === 0 ? 28 : 12;
          const a = (i / 10) * TAU - Math.PI / 2;
          if (i === 0) ctx.moveTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
          else ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        ctx.closePath();
        ctx.fill();
      } else if (board.shape === 'feather') {
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 6;
        for (let y = 40; y < h - 30; y += 36) {
          ctx.beginPath();
          ctx.moveTo(20, y);
          ctx.lineTo(w / 2, y - 16);
          ctx.lineTo(w - 20, y);
          ctx.stroke();
        }
      } else if (board.shape === 'ice') {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.moveTo(24, 32);
        ctx.lineTo(w - 20, 96);
        ctx.lineTo(40, 190);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.28)';
        ctx.beginPath();
        ctx.arc(w / 2, h * 0.25, 22, 0, TAU);
        ctx.arc(w / 2, h * 0.75, 22, 0, TAU);
        ctx.fill();
      }
    },
    { srgb: true, repeat: [1, 1], anisotropy: 2 },
  );
}

function buildRiderMesh(charMeta, boardMeta) {
  const root = new THREE.Group();
  const leanPivot = new THREE.Group();
  root.add(leanPivot);

  const scaleMap = {
    short: { sx: 0.96, sy: 0.94, sz: 0.96 },
    tall: { sx: 0.94, sy: 1.09, sz: 0.94 },
    wide: { sx: 1.18, sy: 1.03, sz: 1.12 },
    compact: { sx: 0.98, sy: 0.98, sz: 0.98 },
  };
  const propScale = scaleMap[charMeta.proportion] || scaleMap.short;

  // Tabla con geometría y diseño fiel al tipo seleccionado
  const boardTex = makeBoardTexture(boardMeta);
  const boardGroup = new THREE.Group();
  const isIce = boardMeta.shape === 'ice';
  const boardMat = new THREE.MeshStandardMaterial({
    map: boardTex,
    roughness: isIce ? 0.12 : 0.28,
    metalness: isIce ? 0.35 : 0.15,
    transparent: isIce,
    opacity: isIce ? 0.85 : 1,
  });

  const deckLen = boardMeta.shape === 'alpine' ? 2.55 : boardMeta.shape === 'freestyle' ? 2.05 : 2.25;
  const deckW = boardMeta.shape === 'wide' ? 0.78 : 0.66;
  const deck = new THREE.Mesh(new THREE.BoxGeometry(deckW, 0.09, deckLen), boardMat);
  deck.position.y = 0.08;
  boardGroup.add(deck);

  const nose = new THREE.Mesh(
    boardMeta.shape === 'alpine'
      ? new THREE.ConeGeometry(deckW * 0.5, 0.65, 4)
      : new THREE.CylinderGeometry(deckW * 0.48, deckW * 0.48, 0.09, 10),
    boardMat,
  );
  if (boardMeta.shape === 'alpine') {
    nose.rotation.x = Math.PI / 2;
    nose.rotation.z = Math.PI / 4;
    nose.position.set(0, 0.14, deckLen * 0.5 + 0.15);
  } else {
    nose.position.set(0, 0.11, deckLen * 0.5);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(deckW * 0.45, deckW * 0.45, 0.09, 10), boardMat);
  tail.position.set(0, 0.1, -deckLen * 0.5);
  boardGroup.add(nose, tail);

  if (boardMeta.shape === 'feather') {
    const wingGeo = new THREE.BoxGeometry(1.18, 0.05, 0.36);
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xe0f2fe, roughness: 0.25 });
    const wings = new THREE.Mesh(wingGeo, wingMat);
    wings.position.set(0, 0.12, -0.45);
    boardGroup.add(wings);
  } else if (boardMeta.shape === 'star') {
    const starGlow = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.24, 0),
      new THREE.MeshBasicMaterial({ color: 0xfde047 }),
    );
    starGlow.position.set(0, 0.24, deckLen * 0.52);
    boardGroup.add(starGlow);
  }
  leanPivot.add(boardGroup);

  // Cuerpo estilizado estilo chibi N64 con proporciones reales por personaje
  const body = new THREE.Group();
  body.position.set(0, 0.15, 0);
  body.scale.set(propScale.sx, propScale.sy, propScale.sz);
  leanPivot.add(body);

  const jacketMat = new THREE.MeshStandardMaterial({ color: charMeta.jacket || '#0ea5e9', roughness: 0.48 });
  const trimMat = new THREE.MeshStandardMaterial({ color: charMeta.trim || '#facc15', roughness: 0.42 });
  const pantsMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.6 });
  const skinMat = new THREE.MeshStandardMaterial({ color: charMeta.skin || '#fde6c8', roughness: 0.58 });
  const hatMat = new THREE.MeshStandardMaterial({ color: charMeta.hat || '#111827', roughness: 0.6 });
  const scarfMat = new THREE.MeshStandardMaterial({ color: charMeta.scarf || '#facc15', roughness: 0.5 });

  const bootF = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.22, 0.32), pantsMat);
  bootF.position.set(0, 0.11, 0.34);
  const bootB = bootF.clone();
  bootB.position.set(0, 0.11, -0.34);
  body.add(bootF, bootB);

  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.72, 0.46), jacketMat);
  torso.position.set(0, 0.74, 0);
  body.add(torso);

  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.69, 0.14, 0.49), trimMat);
  belt.position.set(0, 0.53, 0);
  body.add(belt);

  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.5, 0.18), jacketMat);
  armL.position.set(-0.44, 0.78, 0);
  armL.rotation.z = 0.52;
  const armR = armL.clone();
  armR.position.x = 0.44;
  armR.rotation.z = -0.52;
  body.add(armL, armR);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.32, 12, 10), skinMat);
  head.position.set(0, 1.32, 0.02);
  body.add(head);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, 0.15, 0.22),
    new THREE.MeshStandardMaterial({ color: charMeta.visor || '#38bdf8', roughness: 0.15, metalness: 0.4 }),
  );
  visor.position.set(0, 1.34, 0.24);
  body.add(visor);

  const hat = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 8, 0, TAU, 0, Math.PI * 0.56), hatMat);
  hat.position.set(0, 1.35, 0.01);
  body.add(hat);

  const pom = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 8), trimMat);
  pom.position.set(0, 1.72, 0);
  body.add(pom);

  if (charMeta.key === 'shinobin') {
    const scarf = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.78), scarfMat);
    scarf.position.set(0, 1.12, -0.36);
    scarf.rotation.x = 0.25;
    body.add(scarf);
  }

  // Aura para Ventilador Turbo
  const fanGlow = new THREE.Mesh(
    new THREE.TorusGeometry(0.9, 0.08, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.78 }),
  );
  fanGlow.rotation.x = Math.PI / 2;
  fanGlow.position.y = 0.22;
  fanGlow.visible = false;
  leanPivot.add(fanGlow);

  // Indicador de blanco fijado
  const lockRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.44, 0.08, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  );
  lockRing.position.y = 2.15;
  lockRing.visible = false;
  root.add(lockRing);

  // Sombra suave bajo la tabla (inmune a override de Fantasma)
  const dropShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.88, 16),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.24, depthWrite: false }),
  );
  dropShadow.rotation.x = -Math.PI / 2;
  dropShadow.position.y = 0.04;
  root.add(dropShadow);

  return {
    root,
    leanPivot,
    body,
    fanGlow,
    lockRing,
    dropShadow,
    setGhost(active) {
      const targetOpacity = active ? 0.44 : 1;
      root.traverse((obj) => {
        if (obj.isMesh && obj !== fanGlow && obj !== lockRing && obj !== dropShadow && obj.material) {
          obj.material.transparent = active;
          obj.material.opacity = targetOpacity;
        }
      });
    },
    dispose() {
      boardTex.dispose();
    },
  };
}

function surfaceFaceColor(st, biome) {
  const c = new THREE.Color(0xffffff);
  if (st === 1) c.setHex(0xbfe8ff); // Hielo rápido
  else if (st === 5) c.setHex(0xfef08a); // Boost / salto arena
  else if (st === 3 || st === 8) c.setHex(biome === 'night_city' ? 0x94a3b8 : 0xcbd5e1); // Borde rugoso
  else if (st === 6 || st === 12 || st === 16 || st === 7) c.setHex(biome === 'canyon_sunset' ? 0xfb923c : 0x7dd3fc); // Agua / terreno lento
  else if (st === 9 || st === 11 || st === 13) c.setHex(biome === 'grass_meadow' ? 0xd9f99d : 0xf1f5f9);
  return c;
}

function pushOrientedTri(posArr, uvArr, colArr, a, b, c, ua, va, ub, vb, uc, vc, dirX, dirY, dirZ, colRGB) {
  const ex1 = b[0] - a[0], ey1 = b[1] - a[1], ez1 = b[2] - a[2];
  const ex2 = c[0] - a[0], ey2 = c[1] - a[1], ez2 = c[2] - a[2];
  const nx = ey1 * ez2 - ez1 * ey2;
  const ny = ez1 * ex2 - ex1 * ez2;
  const nz = ex1 * ey2 - ey1 * ex2;
  const dot = nx * dirX + ny * dirY + nz * dirZ;
  if (dot >= 0) {
    posArr.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    uvArr.push(ua, va, ub, vb, uc, vc);
  } else {
    posArr.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
    uvArr.push(ua, va, uc, vc, ub, vb);
  }
  for (let k = 0; k < 3; k += 1) {
    colArr.push(colRGB[0], colRGB[1], colRGB[2]);
  }
}

function buildSpatialCourseMeshAndSolver(courseDoc, tex) {
  const { coords, faces, sectors, outerEdges, biome, theme } = courseDoc;
  const CELL = 26;
  const cellKey = (x, z) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;

  // 1. Malla visual exacta desde todos los triángulos reales de N64 (surface_data faces)
  const roadPos = [];
  const roadUv = [];
  const roadCol = [];
  const trisBySector = Array.from({ length: sectors.length }, () => []);
  const triGrid = new Map();

  // Mapear cara -> sector usando f0..f1
  const faceToSector = new Int32Array(faces.length).fill(0);
  sectors.forEach((sec) => {
    for (let fi = sec.f0; fi < sec.f1; fi += 1) {
      if (fi >= 0 && fi < faceToSector.length) faceToSector[fi] = sec.id;
    }
  });

  for (let fi = 0; fi < faces.length; fi += 1) {
    const [i0, i1, i2, st] = faces[fi];
    const a = coords[i0];
    const b = coords[i1];
    const c = coords[i2];
    const col = surfaceFaceColor(st, biome);

    // Garantizar normal +Y hacia arriba y guardar normal unitaria real para físicas de pendiente N64
    const ex1 = b[0] - a[0], ey1 = b[1] - a[1], ez1 = b[2] - a[2];
    const ex2 = c[0] - a[0], ey2 = c[1] - a[1], ez2 = c[2] - a[2];
    const ny = ez1 * ex2 - ex1 * ez2;
    const va = a, vb = ny >= 0 ? b : c, vc = ny >= 0 ? c : b;
    const ux1 = vb[0] - va[0], uy1 = vb[1] - va[1], uz1 = vb[2] - va[2];
    const ux2 = vc[0] - va[0], uy2 = vc[1] - va[1], uz2 = vc[2] - va[2];
    const fnx = uy1 * uz2 - uz1 * uy2;
    const fny = uz1 * ux2 - ux1 * uz2;
    const fnz = ux1 * uy2 - uy1 * ux2;
    const fSign = fny >= 0 ? 1 : -1;
    const fInv = 1 / (Math.hypot(fnx, fny, fnz) || 1);

    roadPos.push(va[0], va[1], va[2], vb[0], vb[1], vb[2], vc[0], vc[1], vc[2]);
    roadUv.push(va[0] * 0.045, va[2] * 0.045, vb[0] * 0.045, vb[2] * 0.045, vc[0] * 0.045, vc[2] * 0.045);
    for (let k = 0; k < 3; k += 1) roadCol.push(col.r, col.g, col.b);

    const secId = faceToSector[fi];
    const tri = {
      secId,
      ax: va[0], ay: va[1], az: va[2],
      bx: vb[0], by: vb[1], bz: vb[2],
      cx: vc[0], cy: vc[1], cz: vc[2],
      nx: fnx * fSign * fInv,
      ny: Math.abs(fny) * fInv,
      nz: fnz * fSign * fInv,
      minX: Math.min(va[0], vb[0], vc[0]),
      maxX: Math.max(va[0], vb[0], vc[0]),
      minZ: Math.min(va[2], vb[2], vc[2]),
      maxZ: Math.max(va[2], vb[2], vc[2]),
      st,
    };
    trisBySector[secId]?.push(tri);
    const x0 = Math.floor(tri.minX / CELL);
    const x1 = Math.floor(tri.maxX / CELL);
    const z0 = Math.floor(tri.minZ / CELL);
    const z1 = Math.floor(tri.maxZ / CELL);
    for (let gx = x0; gx <= x1; gx += 1) {
      for (let gz = z0; gz <= z1; gz += 1) {
        const key = `${gx},${gz}`;
        let bucket = triGrid.get(key);
        if (!bucket) {
          bucket = [];
          triGrid.set(key, bucket);
        }
        bucket.push(tri);
      }
    }
  }

  const roadGeo = new THREE.BufferGeometry();
  roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(roadPos, 3));
  roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(roadUv, 2));
  roadGeo.setAttribute('color', new THREE.Float32BufferAttribute(roadCol, 3));
  roadGeo.computeVertexNormals();
  const roadMesh = new THREE.Mesh(
    roadGeo,
    new THREE.MeshLambertMaterial({
      map: tex.road,
      vertexColors: true,
    }),
  );

  // 2. Taludes laterales suaves + falda montañosa en outerEdges + rejilla espacial de colisión
  const wallPos = [];
  const wallUv = [];
  const wallCol = [];
  const edgeGrid = new Map();

  const colLight = [0.95, 0.98, 1.0];
  const colDark = [0.76, 0.84, 0.92];

  outerEdges.forEach((e, idx) => {
    const [x0, y0, z0, x1, y1, z1, nx, nz] = e;
    const ox = -nx, oz = -nz;
    const p0 = [x0, y0, z0];
    const p1 = [x1, y1, z1];
    const b0 = [x0 + ox * 3.6, y0 + 1.35, z0 + oz * 3.6];
    const b1 = [x1 + ox * 3.6, y1 + 1.35, z1 + oz * 3.6];
    const s0 = [x0 + ox * 20, y0 - 22, z0 + oz * 20];
    const s1 = [x1 + ox * 20, y1 - 22, z1 + oz * 20];
    const vU = (idx % 12) / 12;

    // Borde nevado/rocoso hacia adentro y arriba
    pushOrientedTri(wallPos, wallUv, wallCol, p0, b0, p1, 0, vU, 0.35, vU, 0, vU + 0.1, nx, 0.55, nz, colLight);
    pushOrientedTri(wallPos, wallUv, wallCol, b0, b1, p1, 0.35, vU, 0.35, vU + 0.1, 0, vU + 0.1, nx, 0.55, nz, colLight);

    // Falda exterior cayendo hacia el valle
    pushOrientedTri(wallPos, wallUv, wallCol, b0, s0, b1, 0.35, vU, 1.0, vU, 0.35, vU + 0.1, ox, 0.55, oz, colDark);
    pushOrientedTri(wallPos, wallUv, wallCol, s0, s1, b1, 1.0, vU, 1.0, vU + 0.1, 0.35, vU + 0.1, ox, 0.55, oz, colDark);

    const seg = { x0, y0, z0, x1, y1, z1, nx, nz };
    const gx0 = Math.floor(Math.min(x0, x1) / CELL) - 1;
    const gx1 = Math.floor(Math.max(x0, x1) / CELL) + 1;
    const gz0 = Math.floor(Math.min(z0, z1) / CELL) - 1;
    const gz1 = Math.floor(Math.max(z0, z1) / CELL) + 1;
    for (let gx = gx0; gx <= gx1; gx += 1) {
      for (let gz = gz0; gz <= gz1; gz += 1) {
        const key = `${gx},${gz}`;
        let bkt = edgeGrid.get(key);
        if (!bkt) {
          bkt = [];
          edgeGrid.set(key, bkt);
        }
        bkt.push(seg);
      }
    }
  });

  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.Float32BufferAttribute(wallPos, 3));
  wallGeo.setAttribute('uv', new THREE.Float32BufferAttribute(wallUv, 2));
  wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(wallCol, 3));
  wallGeo.computeVertexNormals();
  const wallMesh = new THREE.Mesh(
    wallGeo,
    new THREE.MeshLambertMaterial({
      map: tex.bankWall,
      vertexColors: true,
    }),
  );

  function testPointInTri(px, pz, t) {
    if (px < t.minX - 0.6 || px > t.maxX + 0.6 || pz < t.minZ - 0.6 || pz > t.maxZ + 0.6) return null;
    const v0x = t.cx - t.ax, v0z = t.cz - t.az;
    const v1x = t.bx - t.ax, v1z = t.bz - t.az;
    const v2x = px - t.ax, v2z = pz - t.az;
    const d00 = v0x * v0x + v0z * v0z;
    const d01 = v0x * v1x + v0z * v1z;
    const d11 = v1x * v1x + v1z * v1z;
    const denom = d00 * d11 - d01 * d01;
    if (Math.abs(denom) < 1e-6) return null;
    const d20 = v2x * v0x + v2z * v0z;
    const d21 = v2x * v1x + v2z * v1z;
    const u = (d11 * d20 - d01 * d21) / denom;
    const v = (d00 * d21 - d01 * d20) / denom;
    const w = 1 - u - v;
    if (u >= -0.045 && v >= -0.045 && w >= -0.045) {
      const cu = Math.max(0, Math.min(1, u));
      const cv = Math.max(0, Math.min(1, v));
      const cw = Math.max(0, 1 - cu - cv);
      return {
        y: cw * t.ay + cv * t.by + cu * t.cy,
        st: t.st,
        secId: t.secId,
        nx: t.nx ?? 0,
        ny: t.ny ?? 1,
        nz: t.nz ?? 0,
      };
    }
    return null;
  }

  function sampleGround(x, z, hintSecId) {
    const queue = [];
    const visited = new Set();
    if (hintSecId >= 0 && hintSecId < sectors.length) queue.push(hintSecId);

    // Revisar vecinos 1 y 2 saltos primero (maneja puentes superpuestos y bifurcaciones sin saltos falsos)
    for (let qIdx = 0; qIdx < queue.length && visited.size < 22; qIdx += 1) {
      const sid = queue[qIdx];
      if (visited.has(sid)) continue;
      visited.add(sid);
      const tris = trisBySector[sid] || [];
      for (const tri of tris) {
        const res = testPointInTri(x, z, tri);
        if (res) return res;
      }
      const sec = sectors[sid];
      if (sec) {
        for (const nb of sec.nb) {
          if (nb >= 0 && !visited.has(nb)) queue.push(nb);
        }
      }
    }

    // Fallback: rejilla espacial global
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bkt = triGrid.get(`${gx + dx},${gz + dz}`);
        if (!bkt) continue;
        for (const tri of bkt) {
          const res = testPointInTri(x, z, tri);
          if (res) return res;
        }
      }
    }
    return null;
  }

  function constrainEdges(x, z, yRef) {
    const gx = Math.floor(x / CELL);
    const gz = Math.floor(z / CELL);
    let pushX = 0, pushZ = 0, normX = 0, normZ = 0, hitCount = 0;
    const checked = new Set();
    for (let dx = -1; dx <= 1; dx += 1) {
      for (let dz = -1; dz <= 1; dz += 1) {
        const bkt = edgeGrid.get(`${gx + dx},${gz + dz}`);
        if (!bkt) continue;
        for (const seg of bkt) {
          if (checked.has(seg)) continue;
          checked.add(seg);
          if (Math.abs((seg.y0 + seg.y1) * 0.5 - yRef) > 10) continue;
          const sx = seg.x1 - seg.x0;
          const sz = seg.z1 - seg.z0;
          const len2 = sx * sx + sz * sz;
          if (len2 < 0.01) continue;
          const t = Math.max(0, Math.min(1, ((x - seg.x0) * sx + (z - seg.z0) * sz) / len2));
          const cx = seg.x0 + sx * t;
          const cz = seg.z0 + sz * t;
          const vx = x - cx;
          const vz = z - cz;
          const dist = Math.hypot(vx, vz);
          if (dist < 1.35) {
            const sideDot = vx * seg.nx + vz * seg.nz;
            if (sideDot < 1.25) {
              const pen = 1.25 - sideDot;
              pushX += seg.nx * pen;
              pushZ += seg.nz * pen;
              normX += seg.nx;
              normZ += seg.nz;
              hitCount += 1;
            }
          }
        }
      }
    }
    return hitCount > 0 ? { x: x + pushX / Math.max(1, hitCount * 0.65), z: z + pushZ / Math.max(1, hitCount * 0.65), normX, normZ } : null;
  }

  return { roadMesh, wallMesh, sampleGround, constrainEdges };
}

function buildBiomeScenery(scene, courseDoc, tex) {
  const { sectors, chain, biome, theme, bounds, finish } = courseDoc;
  const animatedProps = [];

  // Suelo amplio del valle debajo de toda la montaña
  const valleyW = Math.max(1600, bounds.span * 2.2);
  const valley = new THREE.Mesh(
    new THREE.PlaneGeometry(valleyW, valleyW),
    new THREE.MeshLambertMaterial({ color: theme.valleyColor || '#dbeafe' }),
  );
  valley.rotation.x = -Math.PI / 2;
  valley.position.set((bounds.minX + bounds.maxX) * 0.5, bounds.minY - 22, (bounds.minZ + bounds.maxZ) * 0.5);
  scene.add(valley);

  // Anillo de montañas/cerros de fondo con tema del bioma
  const peakMat = new THREE.MeshLambertMaterial({ map: tex.bankWall });
  const peakGeo = biome === 'desert_ruins' ? new THREE.ConeGeometry(72, 110, 4) : new THREE.ConeGeometry(62, 130, 6);
  const peaks = new THREE.InstancedMesh(peakGeo, peakMat, 20);
  const dummy = new THREE.Object3D();
  const cxAll = (bounds.minX + bounds.maxX) * 0.5;
  const czAll = (bounds.minZ + bounds.maxZ) * 0.5;
  const ringRad = bounds.span * 0.68 + 130;
  for (let i = 0; i < 20; i += 1) {
    const a = (i / 20) * TAU;
    dummy.position.set(cxAll + Math.cos(a) * ringRad, bounds.minY + 25 + (i % 4) * 14, czAll + Math.sin(a) * ringRad);
    dummy.scale.set(1 + (i % 3) * 0.25, 0.9 + (i % 4) * 0.25, 1 + (i % 2) * 0.25);
    dummy.rotation.y = a;
    dummy.updateMatrix();
    peaks.setMatrixAt(i, dummy.matrix);
  }
  scene.add(peaks);

  // Vegetación o pilares instanciados a los costados de cada pista según bioma
  const propCount = Math.min(120, chain.length);
  if (biome === 'night_city') {
    const poleMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
    const postMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
    const poles = new THREE.InstancedMesh(new THREE.BoxGeometry(0.35, 5.2, 0.35), postMat, propCount);
    const lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(1.1, 0.45, 0.45), poleMat, propCount);
    for (let i = 0; i < propCount; i += 1) {
      const sec = sectors[chain[Math.floor((i / propCount) * chain.length)]];
      const side = i % 2 === 0 ? -1 : 1;
      const rx = -Math.cos(sec.yaw) * side;
      const rz = Math.sin(sec.yaw) * side;
      const px = sec.c[0] + rx * (sec.hw + 2.2);
      const pz = sec.c[2] + rz * (sec.hw + 2.2);
      dummy.position.set(px, sec.c[1] + 2.6, pz);
      dummy.rotation.set(0, sec.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(px - rx * 0.6, sec.c[1] + 5.1, pz - rz * 0.6);
      dummy.updateMatrix();
      lamps.setMatrixAt(i, dummy.matrix);
    }
    scene.add(poles, lamps);
  } else {
    const trunkColor = biome === 'desert_ruins' ? '#a16207' : biome === 'canyon_sunset' ? '#15803d' : '#78350f';
    const crownColor =
      biome === 'ninja_dojo'
        ? '#f472b6'
        : biome === 'canyon_sunset'
          ? '#c2410c'
          : biome === 'amusement_park'
            ? '#ec4899'
            : biome === 'grass_meadow' || biome === 'safari_park'
              ? '#22c55e'
              : '#166534';
    const capColor = biome === 'grass_meadow' || biome === 'ninja_dojo' || biome === 'desert_ruins' ? crownColor : '#e2f2fe';

    const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.42, 0.62, 3.2, 6), new THREE.MeshLambertMaterial({ color: trunkColor }), propCount);
    const crowns = new THREE.InstancedMesh(new THREE.ConeGeometry(2.9, 5.6, 6), new THREE.MeshLambertMaterial({ color: crownColor }), propCount);
    const caps = new THREE.InstancedMesh(new THREE.ConeGeometry(2.05, 3.8, 6), new THREE.MeshLambertMaterial({ color: capColor }), propCount);

    for (let i = 0; i < propCount; i += 1) {
      const sec = sectors[chain[Math.floor((i / propCount) * chain.length)]];
      const side = i % 2 === 0 ? -1 : 1;
      const rx = -Math.cos(sec.yaw) * side;
      const rz = Math.sin(sec.yaw) * side;
      const sc = 0.8 + (i % 4) * 0.22;
      const px = sec.c[0] + rx * (sec.hw + 4.4 + (i % 3) * 1.4);
      const pz = sec.c[2] + rz * (sec.hw + 4.4 + (i % 3) * 1.4);
      const py = sec.c[1] + 0.4;

      dummy.position.set(px, py + 1.5 * sc, pz);
      dummy.rotation.set(0, (i * 1.1) % TAU, 0);
      dummy.scale.set(sc, sc, sc);
      dummy.updateMatrix();
      trunks.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 4.2 * sc, pz);
      dummy.updateMatrix();
      crowns.setMatrixAt(i, dummy.matrix);

      dummy.position.set(px, py + 6.4 * sc, pz);
      dummy.updateMatrix();
      caps.setMatrixAt(i, dummy.matrix);
    }
    scene.add(trunks, crowns, caps);
  }

  // Monumentos y arcos distintivos por pista
  const archPositions = [0.28, 0.56, 0.8];
  archPositions.forEach((frac, idx) => {
    const sec = sectors[chain[Math.min(chain.length - 1, Math.floor(frac * chain.length))]];
    const spanW = Math.max(12, sec.hw * 2.1);
    const g = new THREE.Group();
    g.position.set(sec.c[0], sec.c[1], sec.c[2]);
    g.rotation.y = sec.yaw;

    if (biome === 'ninja_dojo') {
      const toriiMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
      const capMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
      const pL = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 10, 8), toriiMat);
      pL.position.set(-spanW * 0.5, 5, 0);
      const pR = pL.clone();
      pR.position.x = spanW * 0.5;
      const beam = new THREE.Mesh(new THREE.BoxGeometry(spanW + 4, 1.3, 1.2), toriiMat);
      beam.position.set(0, 9.6, 0);
      const roof = new THREE.Mesh(new THREE.BoxGeometry(spanW + 6.4, 0.9, 1.8), capMat);
      roof.position.set(0, 10.6, 0);
      g.add(pL, pR, beam, roof);
    } else if (biome === 'night_city') {
      const neonCol = idx % 2 === 0 ? 0x22d3ee : 0xf43f5e;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spanW * 0.54, 0.65, 8, 20, Math.PI),
        new THREE.MeshBasicMaterial({ color: neonCol }),
      );
      ring.position.set(0, 1.5, 0);
      g.add(ring);
    } else if (biome === 'amusement_park') {
      const hoop = new THREE.Mesh(
        new THREE.TorusGeometry(spanW * 0.56, 0.7, 8, 22, Math.PI),
        new THREE.MeshBasicMaterial({ color: idx % 2 === 0 ? 0xfacc15 : 0xec4899 }),
      );
      hoop.position.set(0, 2, 0);
      g.add(hoop);
    } else if (biome === 'safari_park') {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(spanW * 0.45, 0.6, 8, 22),
        new THREE.MeshBasicMaterial({ color: 0xf59e0b }),
      );
      ring.position.set(0, 7.5, 0);
      g.add(ring);
    } else if (biome === 'canyon_sunset' || biome === 'desert_ruins') {
      const stoneMat = new THREE.MeshLambertMaterial({ color: biome === 'canyon_sunset' ? 0xb45309 : 0xd97706 });
      const rockL = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 11, 6), stoneMat);
      rockL.position.set(-spanW * 0.52, 5.5, 0);
      const rockR = rockL.clone();
      rockR.position.x = spanW * 0.52;
      const bridge = new THREE.Mesh(new THREE.BoxGeometry(spanW + 4, 2.2, 3.2), stoneMat);
      bridge.position.set(0, 10.5, 0);
      g.add(rockL, rockR, bridge);
    }
    scene.add(g);
  });

  // Landmark estrella gigante único según bioma
  const midSec = sectors[chain[Math.floor(chain.length * 0.5)]];
  const sideRx = -Math.cos(midSec.yaw);
  const sideRz = Math.sin(midSec.yaw);
  if (biome === 'snowman') {
    const sm = new THREE.Group();
    sm.position.set(midSec.c[0] + sideRx * (midSec.hw + 22), midSec.c[1] - 2, midSec.c[2] + sideRz * (midSec.hw + 22));
    const snowMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    const b1 = new THREE.Mesh(new THREE.SphereGeometry(14, 14, 12), snowMat);
    b1.position.y = 11;
    const b2 = new THREE.Mesh(new THREE.SphereGeometry(10, 14, 12), snowMat);
    b2.position.y = 28;
    const head = new THREE.Mesh(new THREE.SphereGeometry(7.2, 12, 10), snowMat);
    head.position.y = 40;
    const hat = new THREE.Mesh(new THREE.CylinderGeometry(5.5, 5.5, 7, 10), new THREE.MeshLambertMaterial({ color: 0x0f172a }));
    hat.position.y = 48.5;
    const carrot = new THREE.Mesh(new THREE.ConeGeometry(1.5, 5.5, 8), new THREE.MeshLambertMaterial({ color: 0xf97316 }));
    carrot.rotation.x = Math.PI / 2;
    carrot.position.set(0, 40, 7.5);
    sm.add(b1, b2, head, hat, carrot);
    scene.add(sm);
  } else if (biome === 'amusement_park') {
    const wheel = new THREE.Group();
    wheel.position.set(midSec.c[0] + sideRx * (midSec.hw + 26), midSec.c[1] + 22, midSec.c[2] + sideRz * (midSec.hw + 26));
    wheel.rotation.y = midSec.yaw + Math.PI / 2;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(20, 0.85, 8, 24), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
    wheel.add(rim);
    for (let k = 0; k < 8; k += 1) {
      const a = (k / 8) * TAU;
      const cab = new THREE.Mesh(new THREE.BoxGeometry(3.2, 3.2, 3.2), new THREE.MeshLambertMaterial({ color: k % 2 === 0 ? 0xec4899 : 0x38bdf8 }));
      cab.position.set(Math.cos(a) * 20, Math.sin(a) * 20, 0);
      wheel.add(cab);
    }
    scene.add(wheel);
    animatedProps.push((dt) => { wheel.rotation.z += dt * 0.45; });
  } else if (biome === 'desert_ruins') {
    const pyr = new THREE.Mesh(
      new THREE.ConeGeometry(28, 38, 4),
      new THREE.MeshLambertMaterial({ color: 0xfbbf24 }),
    );
    pyr.position.set(midSec.c[0] + sideRx * (midSec.hw + 28), midSec.c[1] + 16, midSec.c[2] + sideRz * (midSec.hw + 28));
    pyr.rotation.y = Math.PI / 4;
    scene.add(pyr);
  }

  // Arco de Meta y Teleférico al fondo de la pista (finish)
  const finArch = new THREE.Group();
  finArch.position.set(finish.x, finish.y, finish.z);
  finArch.rotation.y = finish.yaw;
  const finSpan = Math.max(12, finish.hw * 1.9);
  const pMat = new THREE.MeshStandardMaterial({ map: tex.wood, roughness: 0.65 });
  const pilL = new THREE.Mesh(new THREE.CylinderGeometry(0.65, 0.8, 10, 8), pMat);
  pilL.position.set(-finSpan, 5, 0);
  const pilR = pilL.clone();
  pilR.position.x = finSpan;
  const banner = new THREE.Mesh(
    new THREE.BoxGeometry(finSpan * 2.1, 3.4, 0.9),
    new THREE.MeshStandardMaterial({ map: tex.finishBanner, roughness: 0.38 }),
  );
  banner.position.set(0, 9.2, 0);
  finArch.add(pilL, pilR, banner);
  scene.add(finArch);

  // Pads de velocidad repartidos a lo largo de la pista
  const boostPads = [0.18, 0.44, 0.66, 0.84].map((frac, idx) => {
    const sec = sectors[chain[Math.min(chain.length - 1, Math.floor(frac * chain.length))]];
    const lat = (idx % 2 === 0 ? -0.35 : 0.35) * sec.hw;
    const px = sec.c[0] - Math.cos(sec.yaw) * lat;
    const pz = sec.c[2] + Math.sin(sec.yaw) * lat;
    const pad = new THREE.Mesh(
      new THREE.PlaneGeometry(4.2, 8.8),
      new THREE.MeshStandardMaterial({
        map: tex.boostPad,
        roughness: 0.3,
        emissive: 0x0284c7,
        emissiveIntensity: 0.35,
      }),
    );
    pad.position.set(px, sec.c[1] + 0.14, pz);
    pad.rotation.order = 'YXZ';
    pad.rotation.y = sec.yaw;
    pad.rotation.x = -Math.PI / 2;
    scene.add(pad);
    return { x: px, z: pz, radius: 3.2 };
  });

  // Nieve o partículas ambientales
  const snowCount = 220;
  const snowPos = new Float32Array(snowCount * 3);
  for (let i = 0; i < snowCount; i += 1) {
    snowPos[i * 3] = (Math.random() - 0.5) * 85;
    snowPos[i * 3 + 1] = Math.random() * 40;
    snowPos[i * 3 + 2] = (Math.random() - 0.5) * 85;
  }
  const snowGeo = new THREE.BufferGeometry();
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const softDotTex = makeCanvasTexture(
    32,
    32,
    (ctx) => {
      const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(0.6, 'rgba(255,255,255,0.65)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 32, 32);
    },
    { srgb: true, repeat: [1, 1], anisotropy: 1 },
  );
  const partColor = biome === 'canyon_sunset' || biome === 'desert_ruins' ? 0xfef3c7 : biome === 'night_city' ? 0x7dd3fc : 0xffffff;
  const snowField = new THREE.Points(
    snowGeo,
    new THREE.PointsMaterial({ size: 0.72, map: softDotTex, color: partColor, transparent: true, opacity: 0.82, depthWrite: false }),
  );
  scene.add(snowField);

  return { boostPads, snowField, snowPos, snowCount, animatedProps };
}

export async function mountSnowboardKidsWebGL({
  canvas,
  bridge,
  session,
  virtualGamepad,
  roster,
  courseDoc,
  character,
  board,
  n64Loader = null,
  n64Layout = null,
  pausedAtSetup = false,
  onProgress,
  onHudUpdate,
  onOpenQuiz,
  onOpenResults,
}) {
  if (!canvas) throw new Error('Canvas no disponible para WebGL.');
  const gl = canvas.getContext('webgl2', { antialias: true, powerPreference: 'high-performance' })
    || canvas.getContext('webgl', { antialias: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('Este navegador no pudo crear un contexto gráfico WebGL.');

  const useN64Original = Boolean(n64Loader && n64Layout && n64Layout.courses?.[courseDoc.key]);
  const n64TexCache = new Map();
  const audio = new ArcadeAudioSynth();

  onProgress(0.28, useN64Original ? `Extrayendo pista N64 ${courseDoc.name}…` : `Inicializando pista 3D ${courseDoc.name}…`);
  await nextFrame();

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setSize(canvas.clientWidth || window.innerWidth, canvas.clientHeight || window.innerHeight, false);
  renderer.toneMapping = useN64Original ? THREE.NoToneMapping : THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = useN64Original ? 1.0 : 1.06;
  renderer.shadowMap.enabled = false;

  const scene = new THREE.Scene();
  const theme = courseDoc.theme || {};
  scene.background = new THREE.Color(theme.skyTop || '#38bdf8');
  scene.fog = useN64Original
    ? new THREE.FogExp2(theme.fogColor || '#bae6fd', (theme.fogDensity || 0.0014) * 0.72)
    : new THREE.FogExp2(theme.fogColor || '#bae6fd', theme.fogDensity || 0.0014);

  const camera = new THREE.PerspectiveCamera(
    62,
    Math.max(1, canvas.clientWidth || window.innerWidth) / Math.max(1, canvas.clientHeight || window.innerHeight),
    0.25,
    useN64Original ? 1600 : 780,
  );

  const maxAniso = renderer.capabilities.getMaxAnisotropy?.() || 4;
  const tex = useN64Original ? { boxRed: null, boxBlue: null, road: null, bankWall: null, skyDome: null, wood: null, boostPad: null, finishBanner: null } : await generateBiomeTextures(courseDoc, maxAniso, onProgress);

  let skyDome = null;
  let n64CourseVisuals = null;
  let n64Collectibles = null;

  onProgress(0.62, useN64Original ? 'Decodificando geometría y texturas originales N64…' : 'Construyendo elevación real N64 y bordes de pista…');
  await nextFrame();

  const world = buildSpatialCourseMeshAndSolver(courseDoc, tex);

  let scenery;
  if (useN64Original) {
    n64CourseVisuals = buildN64CourseVisuals(scene, n64Loader, n64Layout, courseDoc.key, courseDoc, n64TexCache);
    n64Collectibles = buildN64CollectiblesFactory(n64Loader, n64Layout);
    window.__SBK_N64_UI_ICONS__ = n64Collectibles.getHudIconUrls();

    // Partículas sutiles de nieve sólo en pistas nevadas N64
    const snowCount = ['rookie_mountain', 'big_snowman', 'silver_mountain'].includes(courseDoc.key) ? 180 : 0;
    const snowPos = new Float32Array(Math.max(1, snowCount) * 3);
    for (let i = 0; i < snowCount; i += 1) {
      snowPos[i * 3] = (Math.random() - 0.5) * 80;
      snowPos[i * 3 + 1] = Math.random() * 36;
      snowPos[i * 3 + 2] = (Math.random() - 0.5) * 80;
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    const snowField = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ size: 0.42, color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    snowField.visible = snowCount > 0;
    if (snowCount > 0) scene.add(snowField);
    scenery = { boostPads: [], snowField, snowPos, snowCount, animatedProps: [] };
  } else {
    skyDome = new THREE.Mesh(
      new THREE.SphereGeometry(620, 18, 12),
      new THREE.MeshBasicMaterial({ map: tex.skyDome, side: THREE.BackSide, fog: false }),
    );
    scene.add(skyDome);

    const hemiLight = new THREE.HemisphereLight(theme.skyBottom || 0xdbeafe, theme.bankColor || 0x475569, 1.05);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight(0xfffbeb, 1.35);
    sunLight.position.set(120, 220, 90);
    scene.add(sunLight);

    scene.add(world.roadMesh, world.wallMesh);
    scenery = buildBiomeScenery(scene, courseDoc, tex);
  }

  // Cajas educativas reales desde PICKUP_INDICES / courseDoc.pickups
  onProgress(0.82, 'Colocando cajas educativas, monedas y corredores N64…');
  await nextFrame();

  const boxGeo = useN64Original ? null : new THREE.BoxGeometry(2.05, 2.05, 2.05);
  const redBoxMat = useN64Original ? null : new THREE.MeshStandardMaterial({ map: tex.boxRed, roughness: 0.25, emissive: 0x991b1b, emissiveIntensity: 0.32 });
  const blueBoxMat = useN64Original ? null : new THREE.MeshStandardMaterial({ map: tex.boxBlue, roughness: 0.25, emissive: 0x075985, emissiveIntensity: 0.32 });

  const itemBoxes = courseDoc.pickups.map((p, idx) => {
    const gnd = world.sampleGround(p.x, p.z, p.sec);
    const yBase = (gnd ? gnd.y : p.y) + 1.35;
    const mesh = useN64Original
      ? n64Collectibles.createBoxMesh(p.v)
      : new THREE.Mesh(boxGeo, p.v === 0 ? redBoxMat : blueBoxMat);
    mesh.position.set(p.x, yBase, p.z);
    scene.add(mesh);
    return { id: idx, x: p.x, y: yBase, z: p.z, variant: p.v, sec: p.sec, s: p.s, mesh, cooldown: 0 };
  });

  // Monedas coleccionables reales
  const coinGeo = useN64Original ? null : new THREE.CylinderGeometry(0.65, 0.65, 0.16, 12);
  if (coinGeo) coinGeo.rotateX(Math.PI / 2);
  const coinMat = useN64Original ? null : new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0xca8a04, emissiveIntensity: 0.3, roughness: 0.25, metalness: 0.6 });
  const coins = (courseDoc.coins || []).map(([cx, cy, cz]) => {
    const gnd = world.sampleGround(cx, cz, -1);
    const yPos = (gnd ? gnd.y : cy) + 1.05;
    const mesh = useN64Original
      ? n64Collectibles.createCoinSprite()
      : new THREE.Mesh(coinGeo, coinMat);
    mesh.position.set(cx, yPos, cz);
    scene.add(mesh);
    return { x: cx, y: yPos, z: cz, mesh, cooldown: 0 };
  });

  // Corredores: Jugador 0 usa personaje y tabla elegidos; Rivales 1..3 usan alineación real del circuito
  const allChars = roster?.characters || [character];
  const allBoards = roster?.boards || [board];
  let activeCharacter = character || allChars[0];
  let activeBoard = board || allBoards[1] || allBoards[0];

  function resolveBoardTexIdx(charId, boardId) {
    if (boardId < 9) {
      return boardId < 3 && charId < 5 ? charId : boardId % 14;
    }
    return 0;
  }

  function createRacerVisualFor(ch, bd, slotIdx) {
    if (useN64Original) {
      return buildN64RiderVisual(ch.id, bd.id, resolveBoardTexIdx(ch.id, bd.id), n64Loader, n64Layout, n64TexCache);
    }
    return buildRiderMesh(ch, bd);
  }

  const n64Opps = n64Layout?.courses?.[courseDoc.key]?.opponents || [];
  const rivalPool = n64Opps
    .map((id) => allChars.find((c) => c.id === id))
    .filter((c) => c && c.id !== activeCharacter.id);
  const fallbackRivals = allChars.filter((c) => c.id !== activeCharacter.id && !rivalPool.includes(c));
  const orderedRivals = [...rivalPool, ...fallbackRivals];

  const iceCageGeo = new THREE.BoxGeometry(1.15, 1.55, 1.15);
  const iceCageMat = new THREE.MeshBasicMaterial({ color: 0x7dd3fc, transparent: true, opacity: 0.45, depthWrite: false });

  const riders = [];
  for (let index = 0; index < 4; index += 1) {
    const isCpu = index > 0;
    const ch = isCpu ? orderedRivals[(index - 1) % Math.max(1, orderedRivals.length)] || allChars[index % allChars.length] : activeCharacter;
    const bd = isCpu ? allBoards[(index * 2 + 1) % allBoards.length] : activeBoard;
    const visual = createRacerVisualFor(ch, bd, index);
    const iceCage = new THREE.Mesh(iceCageGeo, iceCageMat);
    iceCage.position.y = 0.82;
    iceCage.visible = false;
    visual.leanPivot.add(iceCage);
    visual.iceCage = iceCage;
    scene.add(visual.root);
    riders.push({
      index,
      isCpu,
      character: ch,
      board: bd,
      visual,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vz: 0,
      nx: 0,
      ny: 1,
      nz: 0,
      pitch: 0,
      roll: 0,
      yaw: courseDoc.start.yaw,
      speed: 0,
      lean: 0,
      vy: 0,
      yOffset: 0,
      sectorIdx: 0,
      surfaceType: 0,
      s: 0,
      maxSInLap: 0,
      lap: 1,
      progressTotal: 0,
      rank: index + 1,
      coinScore: 0,
      spinTimer: 0,
      hitMode: 'none',
      hitTimer: 0,
      invulnTimer: 0,
      throwTimer: 0,
      tucking: false,
      jumpCharge: 0,
      wasJumpHeld: false,
      trickClip: 0,
      trickSpin: 0,
      trickYaw: 0,
      trickFlipX: 0,
      animTime: 0,
      prevAnimKey: '1',
      boostTimer: 0,
      ghostTimer: 0,
      freezeTimer: 0,
      shotType: 0,
      shotCount: 0,
      itemType: 0,
      autoItemTimer: 0,
      autoShotTimer: 0,
    });
  }

  const projectiles = [];
  const hazards = [];
  const blastRings = [];

  // HUD y radar minimapa
  const webglHudEl = document.getElementById('webgl-race-hud');
  const webglCourseEl = document.getElementById('webgl-hud-course');
  const webglLapEl = document.getElementById('webgl-hud-lap');
  const webglRankEl = document.getElementById('webgl-hud-rank');
  const webglShotEl = document.getElementById('webgl-hud-shot');
  const webglItemEl = document.getElementById('webgl-hud-item');
  const webglBannerEl = document.getElementById('webgl-race-banner');
  const minimapWrapEl = document.getElementById('webgl-minimap-wrap');
  const minimapCanvas = document.getElementById('webgl-minimap');
  const minimapLabelEl = document.getElementById('webgl-minimap-label');
  if (webglCourseEl) webglCourseEl.textContent = courseDoc.name;
  if (minimapLabelEl) minimapLabelEl.textContent = courseDoc.name;

  let bannerTimeout = null;
  function showBanner(text, ms = 1400) {
    if (!webglBannerEl) return;
    webglBannerEl.textContent = text;
    webglBannerEl.hidden = false;
    clearTimeout(bannerTimeout);
    bannerTimeout = setTimeout(() => {
      webglBannerEl.hidden = true;
    }, ms);
  }

  let paused = false;
  let setupPaused = Boolean(pausedAtSetup);
  let pendingSeq = 0;
  let pendingBoxVariant = 0;
  let countdown = 2.1;
  let countdownStep = 3;
  let raceElapsed = 0;
  let raceEnded = false;
  let rafId = 0;
  let lastTs = performance.now();

  const keys = new Set();
  const onKeyDown = (ev) => {
    audio.unlock();
    keys.add(ev.code);
  };
  const onKeyUp = (ev) => keys.delete(ev.code);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('pointerdown', () => audio.unlock(), { passive: true });

  const onResize = () => {
    const w = Math.max(1, canvas.clientWidth || window.innerWidth);
    const h = Math.max(1, canvas.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  window.addEventListener('resize', onResize);

  function getSettings() {
    const act = bridge.getState().activity;
    return {
      totalQuestions: Math.max(1, Math.min(15, act?.questions?.length || 3)),
      botDifficulty: act?.settings?.botDifficulty || 'normal',
      studentAssist: act?.settings?.studentAssist !== false,
    };
  }

  const AERIAL_TRICK_CLIPS = [21, 22, 23, 24, 25, 26, 27, 28, 35, 36, 37];

  function getRiderPoseKey(r) {
    if (r.hitMode && r.hitMode !== 'none') return `hit:${r.hitMode}`;
    if (r.spinTimer > 0) return 'hit:spinout';
    if (r.yOffset > 0.22) return r.trickClip > 0 ? `trick:${r.trickClip}` : 'air';
    if (r.throwTimer > 0) return 'throw';
    if (r.tucking || r.jumpCharge > 0.04) return 'tuck';
    if (Math.abs(r.lean) > 0.16) return r.lean > 0 ? 'leanR' : 'leanL';
    return 'cruise';
  }

  function triggerRiderHit(r, kind = 'spinout', knockYaw = r.yaw) {
    if (r.ghostTimer > 0 || (r.invulnTimer > 0 && r.hitMode === 'none')) return false;
    r.trickClip = 0;
    r.trickSpin = 0;
    r.trickYaw = 0;
    r.trickFlipX = 0;
    r.tucking = false;
    r.jumpCharge = 0;
    r.animTime = 0;

    if (kind === 'launch') {
      r.hitMode = 'launch_hit';
      r.hitTimer = 0.7;
      r.spinTimer = 1.25;
      r.vy = Math.max(r.vy, 9.8);
      r.yOffset = Math.max(r.yOffset, 0.14);
      r.speed *= 0.42;
      r.vx = r.vx * 0.35 + Math.sin(knockYaw) * 6.5;
      r.vz = r.vz * 0.35 + Math.cos(knockYaw) * 6.5;
      audio.playSpinout();
      return true;
    }
    if (kind === 'crash') {
      r.hitMode = 'crash';
      r.hitTimer = 0.55;
      r.spinTimer = 1.05;
      r.vy = Math.max(r.vy, 6.2);
      r.yOffset = Math.max(r.yOffset, 0.08);
      r.speed *= 0.38;
      r.vx *= 0.35;
      r.vz *= 0.35;
      audio.playSpinout();
      return true;
    }
    r.hitMode = 'spinout';
    r.hitTimer = 0.52;
    r.spinTimer = 1.05;
    r.vy = Math.max(r.vy, 4.2);
    r.yOffset = Math.max(r.yOffset, 0.05);
    r.speed *= 0.48;
    r.vx *= 0.48;
    r.vz *= 0.48;
    audio.playSpinout();
    return true;
  }

  function syncRiderWorldTransform(r) {
    r.visual.root.position.set(r.x, r.y + r.yOffset + 0.06, r.z);
    r.visual.root.rotation.set(0, r.yaw, 0);

    // Mantener la sombra proyectada sobre la nieve aunque el corredor salte alto
    if (r.visual.dropShadow) {
      r.visual.dropShadow.position.y = -r.yOffset + 0.02;
      const shScale = Math.max(0.42, 1 - r.yOffset * 0.08);
      r.visual.dropShadow.scale.setScalar(shScale);
    }

    const fx = Math.sin(r.yaw);
    const fz = Math.cos(r.yaw);
    const rx = Math.cos(r.yaw);
    const rz = -Math.sin(r.yaw);
    const airAtten = r.yOffset > 0.25 ? 0.35 : 1;
    const slopePitch = THREE.MathUtils.clamp((fx * (r.nx || 0) + fz * (r.nz || 0)) * 0.72 * airAtten, -0.45, 0.45);
    const slopeRoll = THREE.MathUtils.clamp((rx * (r.nx || 0) + rz * (r.nz || 0)) * 0.45 * airAtten, -0.32, 0.32);

    if (r.hitMode === 'launch_hit') {
      r.visual.leanPivot.rotation.set(
        -0.65 - Math.min(0.6, r.animTime * 0.8),
        r.animTime * 4.5,
        Math.sin(r.animTime * 8) * 0.42,
      );
    } else if (r.hitMode === 'crash') {
      r.visual.leanPivot.rotation.set(0.68, r.animTime * 2.8, Math.sin(r.animTime * 11) * 0.35);
    } else if (r.hitMode === 'launch_recover' || r.hitMode === 'crash_recover') {
      r.visual.leanPivot.rotation.set(slopePitch * 0.4, 0, Math.sin(r.animTime * 15) * 0.14);
    } else if (r.hitMode === 'spinout') {
      r.visual.leanPivot.rotation.set(slopePitch * 0.35, r.animTime * 12.2, 0.18);
    } else if (r.hitMode === 'stun') {
      r.visual.leanPivot.rotation.set(slopePitch * 0.5, Math.sin(r.animTime * 16) * 0.26, 0);
    } else if (r.spinTimer > 0) {
      r.visual.leanPivot.rotation.set(0, r.spinTimer * 12, 0);
    } else if (r.yOffset > 0.22 && r.trickClip > 0) {
      r.visual.leanPivot.rotation.set(r.trickFlipX, r.trickYaw, r.lean * 0.32);
    } else {
      const targetPitch = slopePitch - r.vy * 0.013 + (r.tucking ? 0.12 : 0);
      const targetRoll = slopeRoll + r.lean * 0.48;
      r.pitch = THREE.MathUtils.lerp(r.pitch || 0, targetPitch, 0.28);
      r.roll = THREE.MathUtils.lerp(r.roll || 0, targetRoll, 0.32);
      r.visual.leanPivot.rotation.set(r.pitch, r.lean * 0.16, r.roll);
    }

    const blinkHide = r.invulnTimer > 0 && r.hitMode === 'none' && Math.floor(r.invulnTimer * 16) % 2 === 1;
    r.visual.leanPivot.visible = !blinkHide;
    if (r.visual.iceCage) r.visual.iceCage.visible = r.freezeTimer > 0;
    r.visual.updatePose?.(r, raceElapsed);
    r.visual.fanGlow.visible = r.boostTimer > 0;
    r.visual.setGhost(r.ghostTimer > 0);
  }

  function updateCamera(dt, snap = false, orbitAngle = 0) {
    const p0 = riders[0];
    if (setupPaused) {
      const dist = 5.4;
      const desiredPos = new THREE.Vector3(
        p0.x + Math.sin(p0.yaw + orbitAngle) * dist,
        p0.y + 2.5,
        p0.z + Math.cos(p0.yaw + orbitAngle) * dist,
      );
      const setupGnd = world.sampleGround(desiredPos.x, desiredPos.z, p0.sectorIdx);
      if (setupGnd && desiredPos.y < setupGnd.y + 1.8) desiredPos.y = setupGnd.y + 1.8;
      camera.position.copy(desiredPos);
      camera.lookAt(p0.x, p0.y + 1.0, p0.z);
      n64CourseVisuals?.updateBackdrop(camera.position);
      if (skyDome) skyDome.position.copy(camera.position);
      return;
    }

    const fx = Math.sin(p0.yaw);
    const fz = Math.cos(p0.yaw);
    const desiredPos = new THREE.Vector3(p0.x - fx * 7.6, p0.y + 3.6 + p0.yOffset * 0.3, p0.z - fz * 7.6);
    const camGround = world.sampleGround(desiredPos.x, desiredPos.z, p0.sectorIdx);
    if (camGround && desiredPos.y < camGround.y + 2.15) {
      desiredPos.y = camGround.y + 2.15;
    }
    const lookPos = new THREE.Vector3(p0.x + fx * 13.5, p0.y + 1.15 + p0.yOffset * 0.25, p0.z + fz * 13.5);
    if (snap) {
      camera.position.copy(desiredPos);
      camera.lookAt(lookPos);
    } else {
      camera.position.lerp(desiredPos, 1 - Math.exp(-dt * 9));
      camera.lookAt(lookPos);
    }
    n64CourseVisuals?.updateBackdrop(camera.position);
    if (skyDome) skyDome.position.copy(camera.position);
  }

  function spawnBombBlast(centerPos, casterIdx, assistOn) {
    audio.playExplosion();
    const blastGeo = new THREE.TorusGeometry(2.6, 0.45, 8, 24);
    blastGeo.rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(
      blastGeo,
      new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.72, depthWrite: false }),
    );
    mesh.position.set(centerPos.x, centerPos.y + 0.35, centerPos.z);
    scene.add(mesh);
    blastRings.push({ mesh, life: 0.48 });

    const blastRadius = 8.8;
    for (const r of riders) {
      // FIX ESCOLAR: Bomba con asistencia activa NO tumba ni daña al Jugador 0
      if (assistOn && casterIdx === 0 && r.index === 0) continue;
      if (r.ghostTimer > 0) continue;
      if (Math.hypot(r.x - centerPos.x, r.z - centerPos.z) <= blastRadius) {
        const blastYaw = Math.atan2(r.x - centerPos.x, r.z - centerPos.z);
        if (triggerRiderHit(r, 'launch', blastYaw) && r.index === 0) {
          session.falls += 1;
          bridge.onRaceProgress({ falls: session.falls, lapsCompleted: session.lapsCompleted });
        }
      }
    }
  }

  function findSightTarget(shooter, requireAhead) {
    let best = null;
    let bestScore = Infinity;
    const fx = Math.sin(shooter.yaw);
    const fz = Math.cos(shooter.yaw);
    for (const other of riders) {
      if (other.index === shooter.index) continue;
      const dx = other.x - shooter.x;
      const dz = other.z - shooter.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 110 || dist < 0.1) continue;
      const dot = (dx * fx + dz * fz) / dist;
      if (requireAhead && dot < 0.25) continue;
      if (dist < bestScore) {
        bestScore = dist;
        best = other;
      }
    }
    return best;
  }

  function spawnShotProjectile(shooter, shotType, assistOn) {
    if (shooter.shotCount <= 0) return false;
    shooter.shotCount -= 1;
    shooter.throwTimer = 0.4;
    shooter.animTime = 0;
    audio.playShotFire();
    const target = findSightTarget(shooter, true);
    const fx = Math.sin(shooter.yaw);
    const fz = Math.cos(shooter.yaw);
    const color = shotType === 2 ? 0x111827 : shotType === 3 ? 0xfbbf24 : shotType === 4 ? 0x38bdf8 : shotType === 5 ? 0xef4444 : 0xe0f2fe;
    const mesh = n64Collectibles
      ? n64Collectibles.createShotSprite(shotType)
      : new THREE.Mesh(
          shotType === 5 ? new THREE.ConeGeometry(0.45, 1.35, 8) : new THREE.SphereGeometry(0.55, 10, 8),
          new THREE.MeshBasicMaterial({ color }),
        );
    mesh.position.set(shooter.x + fx * 1.8, shooter.y + shooter.yOffset + 1.25, shooter.z + fz * 1.8);
    scene.add(mesh);

    const aimDist = target ? Math.hypot(target.x - shooter.x, target.z - shooter.z) : 34;
    const isBomb = shotType === 2;
    const speed = isBomb
      ? THREE.MathUtils.clamp(Math.max(shooter.speed + 14, aimDist * 1.35), 28, 62)
      : shotType === 5
        ? Math.max(shooter.speed + 24, 68)
        : Math.max(shooter.speed + 18, 58);

    projectiles.push({
      mesh,
      type: shotType,
      casterIdx: shooter.index,
      homingTargetIdx: assistOn && target ? target.index : -1,
      yaw: shooter.yaw,
      speed,
      vy: isBomb ? 9.5 : 0,
      bounces: isBomb ? 1 : 0,
      age: 0,
      life: isBomb ? 2.1 : 3.4,
    });
    if (shooter.shotCount <= 0) shooter.shotType = 0;
    onHudUpdate();
    return true;
  }

  function triggerBlueItem(rider, assistOn) {
    if (rider.itemType <= 0) return false;
    const item = rider.itemType;
    rider.itemType = 0;
    rider.throwTimer = 0.34;
    rider.animTime = 0;
    if (item === 1 || item === 3) {
      rider.boostTimer = item === 3 ? 4.0 : 2.6;
      audio.playBoost();
      if (rider.index === 0) showBanner(item === 3 ? '💨 ¡VENTILADOR TURBO!' : '⚡ ¡TURBO TABLA!', 1000);
    } else if (item === 2) {
      rider.ghostTimer = 4.2;
      if (rider.index === 0) showBanner('👻 ¡MODO FANTASMA!', 1000);
    } else if (item === 4) {
      audio.playBoost();
      riders.forEach((other) => {
        if (other.index !== rider.index && other.ghostTimer <= 0) {
          other.freezeTimer = 2.6;
          other.speed *= 0.45;
          other.vx *= 0.45;
          other.vz *= 0.45;
        }
      });
      if (rider.index === 0) showBanner('🧊 ¡RIVALES CONGELADOS!', 1100);
    } else if (item === 5) {
      const fx = Math.sin(rider.yaw);
      const fz = Math.cos(rider.yaw);
      const rockMesh = n64Collectibles
        ? n64Collectibles.createRockSprite()
        : new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), new THREE.MeshLambertMaterial({ color: 0x64748b }));
      rockMesh.position.set(rider.x - fx * 3.0, rider.y + 0.9, rider.z - fz * 3.0);
      scene.add(rockMesh);
      hazards.push({ mesh: rockMesh, x: rockMesh.position.x, z: rockMesh.position.z, ownerIdx: rider.index, assistOn, life: 9.0 });
      if (rider.index === 0) showBanner('🪨 ¡ROCA DEFENSIVA!', 1000);
    }
    onHudUpdate();
    return true;
  }

  function readInputState() {
    const pads = Array.from(navigator.getGamepads?.() || []);
    const pad = pads.find((p) => p && p.connected);
    let steer = 0, tuck = false, manualCarve = false, jumpPressed = false, trickPressed = false, itemPressed = false, shotPressed = false;

    if (keys.has('KeyA') || keys.has('ArrowLeft')) steer -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) steer += 1;
    if (keys.has('KeyW') || keys.has('ArrowUp')) tuck = true;
    if (keys.has('KeyS') || keys.has('ArrowDown')) manualCarve = true;
    if (keys.has('Space')) jumpPressed = true;
    if (keys.has('KeyC') || keys.has('KeyI')) trickPressed = true;
    if (keys.has('ShiftLeft') || keys.has('KeyB')) itemPressed = true;
    if (keys.has('KeyQ') || keys.has('KeyZ')) shotPressed = true;

    if (pad) {
      const ax0 = pad.axes?.[0] || 0;
      const ax1 = pad.axes?.[1] || 0;
      if (Math.abs(ax0) > 0.14) steer = ax0;
      if (pad.buttons?.[14]?.pressed) steer = -1;
      if (pad.buttons?.[15]?.pressed) steer = 1;
      if (ax1 < -0.4) tuck = true;
      if (ax1 > 0.4) manualCarve = true;
      if (pad.buttons?.[0]?.pressed) jumpPressed = true;
      if (pad.buttons?.[3]?.pressed) trickPressed = true;
      if (pad.buttons?.[2]?.pressed) itemPressed = true;
      if (pad.buttons?.[6]?.pressed) shotPressed = true;
    }
    return { steer: THREE.MathUtils.clamp(steer, -1, 1), tuck, manualCarve, jumpPressed, trickPressed, itemPressed, shotPressed };
  }

  function worldToMinimapPx(wx, wz, size) {
    const b = courseDoc.bounds;
    const mx = 8 + ((wx - b.minX + b.padX) / b.span) * 84;
    const mz = 8 + ((wz - b.minZ + b.padZ) / b.span) * 84;
    return [(mx / 100) * size, (mz / 100) * size];
  }

  function updateWebglMinimap() {
    if (!minimapCanvas || setupPaused || raceEnded) return;
    const ctx = minimapCanvas.getContext('2d');
    const size = minimapCanvas.width;
    ctx.clearRect(0, 0, size, size);

    const mm = courseDoc.minimap;
    if (Array.isArray(mm?.extra)) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.5)';
      ctx.lineWidth = 2;
      mm.extra.forEach((seg) => {
        ctx.beginPath();
        ctx.moveTo((seg[0][0] / 100) * size, (seg[0][1] / 100) * size);
        ctx.lineTo((seg[1][0] / 100) * size, (seg[1][1] / 100) * size);
        ctx.stroke();
      });
    }
    if (Array.isArray(mm?.main) && mm.main.length > 1) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      mm.main.forEach((p, idx) => {
        const px = (p[0] / 100) * size;
        const py = (p[1] / 100) * size;
        if (idx === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      });
      ctx.stroke();

      ctx.strokeStyle = theme.roadAccent || '#38bdf8';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    if (Array.isArray(mm?.finish)) {
      ctx.fillStyle = '#facc15';
      ctx.fillRect((mm.finish[0] / 100) * size - 4, (mm.finish[1] / 100) * size - 4, 8, 8);
    }

    itemBoxes.forEach((box) => {
      if (box.cooldown > 0) return;
      const [bx, by] = worldToMinimapPx(box.x, box.z, size);
      ctx.fillStyle = box.variant === 0 ? '#ef4444' : '#38bdf8';
      ctx.fillRect(bx - 2, by - 2, 4, 4);
    });

    for (let i = riders.length - 1; i >= 0; i -= 1) {
      const r = riders[i];
      const [rx, ry] = worldToMinimapPx(r.x, r.z, size);
      ctx.fillStyle = r.index === 0 ? '#ffffff' : r.character?.jacket || '#ef4444';
      ctx.beginPath();
      ctx.arc(rx, ry, r.index === 0 ? 5.2 : 3.6, 0, TAU);
      ctx.fill();
      if (r.index === 0) {
        ctx.strokeStyle = '#0284c7';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
  }

  function updateRanks() {
    const sorted = riders.slice().sort((a, b) => b.progressTotal - a.progressTotal);
    sorted.forEach((r, idx) => { r.rank = idx + 1; });
  }

  let lastHudShotKey = '';
  let lastHudItemKey = '';
  function renderHudSlot(el, label, iconUrl, cacheRef, setCache) {
    if (!el) return;
    const key = `${label}|${iconUrl || ''}`;
    if (key === cacheRef) return;
    setCache(key);
    el.textContent = '';
    if (iconUrl) {
      const img = document.createElement('img');
      img.className = 'webgl-hud-icon';
      img.src = iconUrl;
      img.alt = label;
      el.appendChild(img);
    }
    el.appendChild(document.createTextNode(label));
  }

  function updateWebglHud() {
    const p0 = riders[0];
    const icons = window.__SBK_N64_UI_ICONS__;
    if (webglCourseEl) webglCourseEl.textContent = courseDoc.name;
    if (webglLapEl) webglLapEl.textContent = `Vuelta ${p0.lap}`;
    if (webglRankEl) webglRankEl.textContent = `${p0.rank}.º lugar`;
    if (webglShotEl) {
      const hasShot = p0.shotCount > 0 && p0.shotType > 0;
      const shotText = hasShot ? `${SHOT_LABELS[p0.shotType] || 'Disparo'} ×${p0.shotCount}` : 'Sin disparo';
      renderHudSlot(webglShotEl, shotText, hasShot ? icons?.shots?.[p0.shotType] : '', lastHudShotKey, (k) => { lastHudShotKey = k; });
    }
    if (webglItemEl) {
      const hasItem = p0.itemType > 0;
      const itemText = hasItem ? ITEM_LABELS[p0.itemType] || 'Ítem' : 'Sin ítem';
      renderHudSlot(webglItemEl, itemText, hasItem ? icons?.items?.[p0.itemType] : '', lastHudItemKey, (k) => { lastHudItemKey = k; });
    }
  }

  function grantRewardToPlayer0(variant, assistOn) {
    const p0 = riders[0];
    if (variant === 0) {
      p0.shotType = 1 + Math.floor(Math.random() * 5);
      p0.shotCount = 2;
      p0.autoShotTimer = assistOn ? 0.45 : 0;
      showBanner(`🎯 ${SHOT_LABELS[p0.shotType]} ×2`, 1200);
    } else {
      p0.itemType = 1 + Math.floor(Math.random() * 5);
      p0.autoItemTimer = assistOn ? 0.45 : 0;
      showBanner(`✨ ${ITEM_LABELS[p0.itemType]}`, 1200);
    }
    updateWebglHud();
  }

  function submitQuizOutcome(seq, isCorrect) {
    if (seq !== pendingSeq || !paused) return;
    const settings = getSettings();
    paused = false;
    if (isCorrect) {
      grantRewardToPlayer0(pendingBoxVariant, settings.studentAssist);
    } else {
      riders[0].invulnTimer = 0;
      triggerRiderHit(riders[0], 'spinout');
      session.falls += 1;
      showBanner('❄️ ¡Patinazo! Sin objeto', 1200);
      bridge.onRaceProgress({ falls: session.falls, lapsCompleted: session.lapsCompleted });
    }
  }

  function placeRiderAtSummit(r, indexOffset) {
    const sec0 = courseDoc.sectors[0];
    const lat = -4.2 + indexOffset * 2.8;
    r.sectorIdx = 0;
    r.yaw = courseDoc.start.yaw;
    r.x = courseDoc.start.x - Math.cos(r.yaw) * lat;
    r.z = courseDoc.start.z + Math.sin(r.yaw) * lat;
    const gnd = world.sampleGround(r.x, r.z, 0);
    r.y = gnd ? gnd.y : courseDoc.start.y;
    r.nx = gnd ? gnd.nx : 0;
    r.ny = gnd ? gnd.ny : 1;
    r.nz = gnd ? gnd.nz : 0;
    r.s = sec0.s;
    r.maxSInLap = 0;
    r.yOffset = 0;
    r.vy = 0;
    r.vx = 0;
    r.vz = 0;
  }

  function resetRace() {
    paused = false;
    raceEnded = false;
    countdown = 2.1;
    countdownStep = 3;
    raceElapsed = 0;
    projectiles.splice(0).forEach((p) => scene.remove(p.mesh));
    hazards.splice(0).forEach((h) => scene.remove(h.mesh));
    blastRings.splice(0).forEach((b) => scene.remove(b.mesh));
    itemBoxes.forEach((box) => { box.cooldown = 0; box.mesh.visible = true; });
    coins.forEach((c) => { c.cooldown = 0; c.mesh.visible = true; });
    riders.forEach((r, index) => {
      placeRiderAtSummit(r, index);
      r.speed = 0;
      r.lean = 0;
      r.pitch = 0;
      r.roll = 0;
      r.lap = 1;
      r.progressTotal = 0;
      r.spinTimer = 0;
      r.hitMode = 'none';
      r.hitTimer = 0;
      r.invulnTimer = 0;
      r.throwTimer = 0;
      r.tucking = false;
      r.jumpCharge = 0;
      r.wasJumpHeld = false;
      r.trickClip = 0;
      r.trickSpin = 0;
      r.trickYaw = 0;
      r.trickFlipX = 0;
      r.animTime = 0;
      r.prevAnimKey = 'cruise';
      r.boostTimer = 0;
      r.ghostTimer = 0;
      r.freezeTimer = 0;
      r.shotType = 0;
      r.shotCount = 0;
      r.itemType = 0;
      r.coinScore = 0;
      syncRiderWorldTransform(r);
    });
    updateRanks();
    updateWebglHud();
    updateWebglMinimap();
    updateCamera(0.016, true);
    if (!setupPaused) {
      bridge.onRaceStarted();
    }
  }

  function updateRace(dt, rawDt = dt) {
    const settings = getSettings();
    const assistOn = settings.studentAssist;
    scenery.animatedProps.forEach((fn) => fn(dt));
    n64CourseVisuals?.updateAnimated(dt, raceElapsed);

    if (setupPaused) {
      riders.forEach((r) => syncRiderWorldTransform(r));
      updateCamera(dt, false, performance.now() * 0.0005);
      return;
    }

    if (countdown > 0) {
      countdown = Math.max(0, countdown - Math.min(0.35, rawDt));
      const step = Math.ceil(countdown);
      if (step !== countdownStep) {
        countdownStep = step;
        if (step >= 1 && step <= 3) {
          audio.playCountdown(step);
          showBanner(String(step), 700);
        } else if (step === 0) {
          audio.playCountdown(0);
          showBanner('¡A CORRER!', 850);
        }
      }
      riders.forEach((r) => syncRiderWorldTransform(r));
      updateCamera(dt);
      return;
    }

    raceElapsed += dt;
    const { sectors, chain } = courseDoc;

    itemBoxes.forEach((box) => {
      if (box.cooldown > 0) {
        box.cooldown = Math.max(0, box.cooldown - dt);
        box.mesh.visible = box.cooldown === 0;
      } else {
        box.mesh.visible = true;
        box.mesh.rotation.y += dt * 1.9;
        box.mesh.position.y = box.y + Math.sin(raceElapsed * 3 + box.id) * 0.24;
      }
    });

    const coinTex = n64Collectibles?.updateCoinFrames(raceElapsed);
    coins.forEach((c) => {
      if (c.cooldown > 0) {
        c.cooldown = Math.max(0, c.cooldown - dt);
        c.mesh.visible = c.cooldown === 0;
      } else if (coinTex && c.mesh.isSprite) {
        c.mesh.material.map = coinTex;
      } else {
        c.mesh.rotation.y += dt * 3.1;
      }
    });

    const input = readInputState();
    riders.forEach((r) => { r.visual.lockRing.visible = false; });

    const botFactor = settings.botDifficulty === 'easy' ? 0.78 : settings.botDifficulty === 'hard' ? 1.05 : 0.93;

    for (const r of riders) {
      if (r.spinTimer > 0) r.spinTimer = Math.max(0, r.spinTimer - dt);
      if (r.boostTimer > 0) r.boostTimer = Math.max(0, r.boostTimer - dt);
      if (r.ghostTimer > 0) r.ghostTimer = Math.max(0, r.ghostTimer - dt);
      if (r.freezeTimer > 0) r.freezeTimer = Math.max(0, r.freezeTimer - dt);
      if (r.invulnTimer > 0) r.invulnTimer = Math.max(0, r.invulnTimer - dt);
      if (r.throwTimer > 0) r.throwTimer = Math.max(0, r.throwTimer - dt);

      // Máquina de estados de golpes/caídas fiel a race_player_update.c
      if (r.hitMode !== 'none') {
        r.hitTimer = Math.max(0, r.hitTimer - dt);
        if (r.hitMode === 'launch_hit') {
          if (r.yOffset <= 0.04 && r.vy <= 0 && r.hitTimer <= 0.45) {
            r.hitMode = 'launch_recover';
            r.hitTimer = 0.52;
            r.spinTimer = Math.max(r.spinTimer, 0.52);
            r.animTime = 0;
          } else if (r.hitTimer <= 0) {
            r.hitMode = 'launch_recover';
            r.hitTimer = 0.45;
            r.animTime = 0;
          }
        } else if (r.hitMode === 'crash' && r.hitTimer <= 0) {
          r.hitMode = 'crash_recover';
          r.hitTimer = 0.45;
          r.spinTimer = Math.max(r.spinTimer, 0.45);
          r.animTime = 0;
        } else if (r.hitMode === 'spinout' && r.hitTimer <= 0) {
          r.hitMode = 'stun';
          r.hitTimer = 0.52;
          r.spinTimer = Math.max(r.spinTimer, 0.52);
          r.animTime = 0;
        } else if ((r.hitMode === 'launch_recover' || r.hitMode === 'crash_recover' || r.hitMode === 'stun') && r.hitTimer <= 0) {
          r.hitMode = 'none';
          r.spinTimer = 0;
          r.invulnTimer = 0.85;
          r.animTime = 0;
        }
      }

      const curSec = sectors[r.sectorIdx] || sectors[0];
      const nextSecId = curSec.nb[1] >= 0 ? curSec.nb[1] : r.sectorIdx;
      const aheadSec = sectors[nextSecId] || curSec;
      const sec2Id = aheadSec.nb[1] >= 0 ? aheadSec.nb[1] : aheadSec.id;
      const targetSec = sectors[sec2Id] || aheadSec;

      let steer = 0;
      let tuck = false;
      let manualCarve = false;
      let carvePower = 0.58;
      let wantsJump = false;
      let trickInput = false;

      if (!r.isCpu) {
        steer = input.steer;
        tuck = input.tuck;
        manualCarve = input.manualCarve;
        wantsJump = input.jumpPressed;
        trickInput = input.trickPressed || (wantsJump && !r.wasJumpHeld && r.yOffset > 0.45);
        r.wasJumpHeld = wantsJump;
        if (r.spinTimer <= 0 && r.hitMode === 'none' && Math.abs(steer) > 0.12) {
          carvePower = assistOn || manualCarve ? 1.0 : 0.62;
        }
      } else if (r.spinTimer <= 0 && r.hitMode === 'none') {
        const laneOff = Math.sin(raceElapsed * 0.8 + r.index * 2.1) * Math.min(4.2, targetSec.hw * 0.45);
        const tx = targetSec.c[0] - Math.cos(targetSec.yaw) * laneOff;
        const tz = targetSec.c[2] + Math.sin(targetSec.yaw) * laneOff;
        const desiredYaw = Math.atan2(tx - r.x, tz - r.z);
        const yawErr = wrapAngle(desiredYaw - r.yaw);
        steer = THREE.MathUtils.clamp(-yawErr * 1.4, -0.9, 0.9);
        carvePower = 0.92;
      }

      const charPhys = r.character?.physics || { speedBonus: 1, turnScale: 1, aerialGravityScale: 1 };
      const boardPhys = r.board?.physics || { topSpeed: 34, turnMultiplier: 1, grip: 0.9, gravityScale: 1 };
      const boardId = r.board?.id ?? 1;
      const isFeatherBoard = boardId === 10;
      const isStarBoard = boardId === 9;
      const isIceBoard = boardId === 11;

      const onIce = r.surfaceType === 1 || isIceBoard || boardPhys.grip < 0.5;
      const onSlow = r.surfaceType === 6 || r.surfaceType === 12 || r.surfaceType === 16 || r.surfaceType === 7;
      const onEdge = r.surfaceType === 3 || r.surfaceType === 8;
      const isGrounded = r.yOffset <= 0.05;
      const disabledControl = r.spinTimer > 0 || r.hitMode !== 'none' || r.freezeTimer > 0;

      r.tucking = !disabledControl && isGrounded && tuck && !r.isCpu;
      if (!disabledControl && isGrounded && wantsJump) {
        r.jumpCharge = Math.min(1, r.jumpCharge + dt * 3.5);
      } else if (isGrounded) {
        r.jumpCharge = 0;
      }

      const fx = Math.sin(r.yaw);
      const fz = Math.cos(r.yaw);
      const downhillSlope = fx * (r.nx || 0) + fz * (r.nz || 0);
      const slopeSpeedBias = THREE.MathUtils.clamp(downhillSlope, -0.35, 0.55) * (isStarBoard ? 22 : 16);

      if (r.hitMode !== 'none' || r.spinTimer > 0) {
        r.vx *= Math.exp(-dt * 2.6);
        r.vz *= Math.exp(-dt * 2.6);
        r.speed = Math.hypot(r.vx, r.vz);
        steer = 0;
      } else {
        const activeTuckBoost = r.tucking ? 4.6 : 0;
        const freezeScale = r.freezeTimer > 0 ? 0.52 : 1;
        const baseSpd =
          ((r.isCpu ? 32 * botFactor : boardPhys.topSpeed + charPhys.speedBonus + activeTuckBoost) + slopeSpeedBias) *
          (onIce ? 1.14 : 1) *
          (onSlow ? 0.72 : onEdge ? 0.84 : 1) *
          freezeScale;
        const targetSpd = Math.max(10, r.boostTimer > 0 ? baseSpd + 14.5 : baseSpd);
        r.speed = THREE.MathUtils.lerp(r.speed, targetSpd, dt * (onIce ? 1.85 : isGrounded ? 3.1 : 0.7));

        const turnRate =
          (r.isCpu ? 1.75 : (2.25 * charPhys.turnScale * boardPhys.turnMultiplier * (manualCarve ? 1.18 : 1))) *
          carvePower *
          (isGrounded ? 1 : 0.52);
        r.lean = THREE.MathUtils.lerp(r.lean, steer * carvePower, dt * 10);
        r.yaw = wrapAngle(r.yaw - steer * turnRate * dt);

        if (!r.isCpu && assistOn && Math.abs(steer) < 0.08) {
          const diffYaw = wrapAngle(curSec.yaw - r.yaw);
          r.yaw = wrapAngle(r.yaw + diffYaw * Math.min(1, dt * 1.65));
        } else if (!r.isCpu) {
          const diffFromSec = wrapAngle(r.yaw - curSec.yaw);
          if (Math.abs(diffFromSec) > 1.32) {
            r.yaw = wrapAngle(curSec.yaw + Math.sign(diffFromSec) * 1.32);
          }
        }

        // Vector lateral carve/grip siguiendo lateralDeceleration de race_player_movement.c
        const goalVx = Math.sin(r.yaw) * r.speed;
        const goalVz = Math.cos(r.yaw) * r.speed;
        const gripRate = isGrounded ? (onIce ? 3.2 : (6.5 + boardPhys.grip * 5.2)) : 1.8;
        const blend = 1 - Math.exp(-dt * gripRate);
        r.vx = THREE.MathUtils.lerp(r.vx, goalVx, blend);
        r.vz = THREE.MathUtils.lerp(r.vz, goalVz, blend);
      }

      const prevX = r.x;
      const prevZ = r.z;
      const nextX = prevX + r.vx * dt;
      const nextZ = prevZ + r.vz * dt;

      let gnd = world.sampleGround(nextX, nextZ, r.sectorIdx);
      const wall = world.constrainEdges(nextX, nextZ, r.y);
      let finalX = wall ? wall.x : nextX;
      let finalZ = wall ? wall.z : nextZ;
      if (wall) {
        gnd = world.sampleGround(finalX, finalZ, r.sectorIdx) || gnd;
        const nLen = Math.hypot(wall.normX, wall.normZ) || 1;
        const wnx = wall.normX / nLen;
        const wnz = wall.normZ / nLen;
        const vn = r.vx * wnx + r.vz * wnz;
        if (vn < 0) {
          r.vx -= wnx * vn * 1.25;
          r.vz -= wnz * vn * 1.25;
          if (!assistOn && !r.isCpu && vn < -22 && r.hitMode === 'none') {
            triggerRiderHit(r, 'crash', r.yaw);
          }
        }
        if (assistOn && !r.isCpu) {
          const d = wrapAngle(curSec.yaw - r.yaw);
          r.yaw = wrapAngle(r.yaw + d * Math.min(1, dt * 4.5));
        }
      }

      if (gnd) {
        r.x = finalX;
        r.z = finalZ;
        r.y = gnd.y;
        r.sectorIdx = gnd.secId;
        r.surfaceType = gnd.st;
        r.nx = gnd.nx ?? 0;
        r.ny = gnd.ny ?? 1;
        r.nz = gnd.nz ?? 0;
      } else {
        // Guardrail seguro hacia centro del siguiente sector si salió de todos los triángulos
        r.x = THREE.MathUtils.lerp(nextX, curSec.c[0], 0.35);
        r.z = THREE.MathUtils.lerp(nextZ, curSec.c[2], 0.35);
        r.y = curSec.c[1];
        r.yaw = wrapAngle(r.yaw + wrapAngle(curSec.yaw - r.yaw) * 0.45);
        r.vx = Math.sin(r.yaw) * r.speed * 0.8;
        r.vz = Math.cos(r.yaw) * r.speed * 0.8;
      }

      const secNow = sectors[r.sectorIdx] || curSec;
      r.s = secNow.s;
      r.maxSInLap = Math.max(r.maxSInLap, r.s);
      r.progressTotal = (r.lap - 1) + r.s;

      if (r.surfaceType === 5 && r.boostTimer < 0.7) {
        r.boostTimer = 1.25;
        if (!r.isCpu) audio.playBoost();
      }

      if (isGrounded && wantsJump && !disabledControl) {
        const rampPop = downhillSlope > 0.14 ? 2.2 : 0;
        r.vy = 11.8 + rampPop + r.jumpCharge * 1.4;
        r.yOffset = 0.08;
        r.trickClip = 0;
        r.trickYaw = 0;
        r.trickFlipX = 0;
        r.trickSpin = 0;
        r.animTime = 0;
        if (!r.isCpu) audio.playJump();
      }
      if (!r.isCpu && !disabledControl && r.yOffset > 0.45 && trickInput && r.trickClip === 0) {
        const pickIdx = Math.floor((Math.abs(steer) * 5 + (tuck ? 3 : 0) + r.lap + Math.floor(raceElapsed * 10)) % AERIAL_TRICK_CLIPS.length);
        r.trickClip = AERIAL_TRICK_CLIPS[pickIdx];
        r.trickSpin = steer !== 0 ? Math.sign(steer) * 9.5 : tuck ? 8.5 : 7.5;
        r.animTime = 0;
        audio.playCoin();
      }
      if (r.yOffset > 0 || r.vy > 0) {
        const boardAirGrav = isFeatherBoard ? 0.56 : isStarBoard ? 1.1 : boardPhys.gravityScale;
        r.yOffset += r.vy * dt;
        r.vy -= 25.5 * charPhys.aerialGravityScale * boardAirGrav * dt;
        if (r.trickClip > 0) {
          if (r.trickClip >= 35) {
            r.trickFlipX += r.trickSpin * dt;
          } else {
            r.trickYaw += r.trickSpin * dt;
          }
        }
        if (r.yOffset <= 0) {
          r.yOffset = 0;
          r.vy = 0;
          if (r.trickClip > 0 && r.hitMode === 'none') {
            r.boostTimer = Math.max(r.boostTimer, 0.9);
            r.coinScore += 15;
            if (!r.isCpu) {
              audio.playBoost();
              showBanner('✨ ¡TRUCO LIMPIO!', 850);
            }
          }
          r.trickClip = 0;
          r.trickSpin = 0;
          r.trickYaw = 0;
          r.trickFlipX = 0;
        }
      }

      const poseKey = getRiderPoseKey(r);
      if (poseKey !== r.prevAnimKey) {
        r.prevAnimKey = poseKey;
        r.animTime = 0;
      } else {
        r.animTime += dt;
      }

      for (const bp of scenery.boostPads) {
        if (Math.hypot(r.x - bp.x, r.z - bp.z) <= bp.radius && r.boostTimer < 0.9) {
          r.boostTimer = 1.6;
          if (!r.isCpu) audio.playBoost();
        }
      }

      // Cruce de Meta / Teleférico de vuelta a la cima
      const crossedFinish = r.maxSInLap > 0.6 && (r.sectorIdx === courseDoc.finish.sec || r.s >= 0.975);
      if (crossedFinish) {
        r.lap += 1;
        if (!r.isCpu) {
          session.lapsCompleted = Math.max(session.lapsCompleted, r.lap - 1);
          bridge.onRaceProgress({ falls: session.falls, lapsCompleted: session.lapsCompleted });
          if (session.answeredCount >= settings.totalQuestions && !raceEnded) {
            raceEnded = true;
            audio.playFinish();
            updateRanks();
            onHudUpdate();
            onOpenResults({
              placement: r.rank,
              timeSeconds: Math.round(raceElapsed),
              falls: session.falls,
              boxesCollected: session.answers.length,
              lapsCompleted: session.lapsCompleted,
              score: Math.max(0, (5 - r.rank) * 200 + r.coinScore),
              engineMode: 'webgl',
            });
            return;
          }
          showBanner(`🚡 TELESILLA A LA CIMA · VUELTA ${r.lap}`, 1500);
          itemBoxes.forEach((box) => { box.cooldown = 0; box.mesh.visible = true; });
        }
        placeRiderAtSummit(r, r.index);
        r.progressTotal = r.lap - 1;
      }

      syncRiderWorldTransform(r);

      if (!r.isCpu) {
        for (const c of coins) {
          if (c.cooldown > 0) continue;
          if (Math.hypot(r.x - c.x, r.z - c.z) < 2.2) {
            c.cooldown = 8;
            c.mesh.visible = false;
            r.coinScore += 25;
            audio.playCoin();
          }
        }
      }

      for (const box of itemBoxes) {
        if (box.cooldown > 0) continue;
        if (Math.hypot(r.x - box.x, r.z - box.z) < 2.75) {
          box.cooldown = 4.2;
          box.mesh.visible = false;
          if (!r.isCpu) {
            audio.playBoxBreak();
            if (session.answeredCount < settings.totalQuestions) {
              pendingSeq += 1;
              pendingBoxVariant = box.variant;
              paused = true;
              onOpenQuiz({ seq: pendingSeq, variant: box.variant, answeredCount: session.answeredCount });
              return;
            }
            grantRewardToPlayer0(box.variant, assistOn);
          } else if (settings.botDifficulty !== 'easy' && box.variant === 1 && Math.random() < 0.45) {
            r.boostTimer = 1.6;
          }
          break;
        }
      }

      if (!r.isCpu && r.spinTimer <= 0) {
        if (r.itemType > 0) {
          if (assistOn) {
            r.autoItemTimer = Math.max(0, r.autoItemTimer - dt);
            if (r.autoItemTimer <= 0) triggerBlueItem(r, assistOn);
          } else if (input.itemPressed) {
            triggerBlueItem(r, assistOn);
          }
        }
        if (r.shotCount > 0 && r.shotType > 0) {
          if (assistOn) {
            r.autoShotTimer = Math.max(0, r.autoShotTimer - dt);
            const target = findSightTarget(r, true);
            if (target) {
              target.visual.lockRing.visible = true;
              if (r.autoShotTimer <= 0) {
                spawnShotProjectile(r, r.shotType, true);
                r.autoShotTimer = 0.85;
              }
            }
          } else if (input.shotPressed) {
            spawnShotProjectile(r, r.shotType, false);
          }
        }
      }
    }

    // Separación elástica entre corredores (choques laterales cuerpo a cuerpo)
    for (let a = 0; a < riders.length; a += 1) {
      for (let b = a + 1; b < riders.length; b += 1) {
        const ra = riders[a];
        const rb = riders[b];
        if (ra.ghostTimer > 0 || rb.ghostTimer > 0) continue;
        if (Math.abs(ra.yOffset - rb.yOffset) > 1.4) continue;
        const dx = rb.x - ra.x;
        const dz = rb.z - ra.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.05 && dist < 1.55) {
          const push = (1.55 - dist) * 0.5;
          const nx = dx / dist;
          const nz = dz / dist;
          ra.x -= nx * push;
          ra.z -= nz * push;
          rb.x += nx * push;
          rb.z += nz * push;
          ra.vx -= nx * 3.2;
          ra.vz -= nz * 3.2;
          rb.vx += nx * 3.2;
          rb.vz += nz * 3.2;
        }
      }
    }

    for (let i = projectiles.length - 1; i >= 0; i -= 1) {
      const p = projectiles[i];
      p.life -= dt;
      p.age = (p.age || 0) + dt;
      if (p.homingTargetIdx >= 0) {
        const tgt = riders[p.homingTargetIdx];
        if (tgt) {
          const desired = Math.atan2(tgt.x - p.mesh.position.x, tgt.z - p.mesh.position.z);
          const turnCap = (p.type === 2 ? 2.4 : 4.6) * dt;
          const delta = wrapAngle(desired - p.yaw);
          p.yaw = wrapAngle(p.yaw + THREE.MathUtils.clamp(delta, -turnCap, turnCap));
        }
      }
      p.mesh.position.x += Math.sin(p.yaw) * p.speed * dt;
      p.mesh.position.z += Math.cos(p.yaw) * p.speed * dt;
      const gndP = world.sampleGround(p.mesh.position.x, p.mesh.position.z, -1);

      let hit = false;
      if (p.type === 2) {
        p.vy -= 26 * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.rotation.z += dt * 7;
        if (gndP && p.mesh.position.y <= gndP.y + 0.55) {
          if (p.bounces > 0) {
            p.bounces -= 1;
            p.mesh.position.y = gndP.y + 0.56;
            p.vy = 5.4;
            p.speed *= 0.72;
          } else {
            p.mesh.position.y = gndP.y + 0.5;
            hit = true;
          }
        }
      } else if (gndP) {
        p.mesh.position.y = gndP.y + 1.05;
      }

      if (!hit) {
        for (const r of riders) {
          if (r.index === p.casterIdx) continue;
          if (r.ghostTimer > 0) continue;
          if (Math.hypot(r.x - p.mesh.position.x, r.z - p.mesh.position.z) < 2.45) {
            hit = true;
            if (p.type === 2) {
              spawnBombBlast(p.mesh.position, p.casterIdx, assistOn);
            } else if (p.type === 3) {
              triggerRiderHit(r, 'launch', p.yaw);
            } else if (p.type === 4) {
              r.freezeTimer = 2.6;
              triggerRiderHit(r, 'spinout', p.yaw);
            } else {
              triggerRiderHit(r, 'spinout', p.yaw);
            }
            break;
          }
        }
      } else if (p.type === 2) {
        spawnBombBlast(p.mesh.position, p.casterIdx, assistOn);
      }
      if (hit || p.life <= 0) {
        if (p.type === 2 && !hit) spawnBombBlast(p.mesh.position, p.casterIdx, assistOn);
        scene.remove(p.mesh);
        projectiles.splice(i, 1);
      }
    }

    for (let i = hazards.length - 1; i >= 0; i -= 1) {
      const h = hazards[i];
      h.life -= dt;
      let removed = h.life <= 0;
      for (const r of riders) {
        if (h.assistOn && h.ownerIdx === 0 && r.index === 0) continue;
        if (r.ghostTimer > 0) continue;
        if (Math.hypot(r.x - h.x, r.z - h.z) < 2.2) {
          triggerRiderHit(r, 'launch', r.yaw);
          removed = true;
          break;
        }
      }
      if (removed) {
        scene.remove(h.mesh);
        hazards.splice(i, 1);
      }
    }

    for (let i = blastRings.length - 1; i >= 0; i -= 1) {
      const b = blastRings[i];
      b.life -= dt;
      const prog = 1 - Math.max(0, b.life / 0.48);
      b.mesh.scale.setScalar(0.5 + prog * 2.4);
      b.mesh.material.opacity = Math.max(0, 0.72 * (1 - prog));
      if (b.life <= 0) {
        scene.remove(b.mesh);
        blastRings.splice(i, 1);
      }
    }

    const p0 = riders[0];
    for (let i = 0; i < scenery.snowCount; i += 1) {
      scenery.snowPos[i * 3 + 1] -= dt * 7;
      if (scenery.snowPos[i * 3 + 1] < -4) scenery.snowPos[i * 3 + 1] = 36;
    }
    scenery.snowField.geometry.attributes.position.needsUpdate = true;
    scenery.snowField.position.set(p0.x, p0.y, p0.z);

    updateRanks();
    updateWebglHud();
    updateWebglMinimap();
    updateCamera(dt);
  }

  function publishDebugTelemetry() {
    const settings = getSettings();
    const p0 = riders[0];
    window.__SBK_WEBGL_DEBUG__ = {
      active: true,
      engine: 'webgl',
      n64GraphicsActive: useN64Original,
      n64TextureCount: n64TexCache.size,
      courseKey: courseDoc.key,
      courseName: courseDoc.name,
      characterId: activeCharacter.id,
      characterName: activeCharacter.name,
      boardId: activeBoard.id,
      boardName: activeBoard.name,
      paused,
      setupPaused,
      raceEnded,
      assistEnabled: settings.studentAssist,
      boxesCount: itemBoxes.length,
      coinsCount: coins.length,
      facesCount: courseDoc.faces.length,
      p0: {
        x: p0.x,
        y: p0.y,
        z: p0.z,
        yOffset: p0.yOffset,
        s: p0.s,
        yaw: p0.yaw,
        speed: p0.speed,
        lean: p0.lean,
        lap: p0.lap,
        rank: p0.rank,
        shotType: p0.shotType,
        shotCount: p0.shotCount,
        itemType: p0.itemType,
        spinTimer: p0.spinTimer,
        hitMode: p0.hitMode,
        tucking: p0.tucking,
        trickClip: p0.trickClip,
        throwTimer: p0.throwTimer,
        invulnTimer: p0.invulnTimer,
        boostTimer: p0.boostTimer,
        ghostTimer: p0.ghostTimer,
      },
      rivals: riders.slice(1).map((r) => ({
        index: r.index,
        character: r.character?.name,
        s: r.s,
        spinTimer: r.spinTimer,
        hitMode: r.hitMode,
        rank: r.rank,
      })),
      triggerTestBox: (variant = 0) => {
        if (paused) return false;
        if (session.answeredCount < settings.totalQuestions) {
          pendingSeq += 1;
          pendingBoxVariant = variant;
          paused = true;
          publishDebugTelemetry();
          onOpenQuiz({ seq: pendingSeq, variant, answeredCount: session.answeredCount });
          return true;
        }
        grantRewardToPlayer0(variant, settings.studentAssist);
        publishDebugTelemetry();
        return true;
      },
      triggerTestBombClose: () => {
        const r1 = riders[1];
        r1.x = p0.x + Math.sin(p0.yaw) * 3.0;
        r1.z = p0.z + Math.cos(p0.yaw) * 3.0;
        r1.y = p0.y;
        r1.spinTimer = 0;
        r1.hitMode = 'none';
        r1.invulnTimer = 0;
        r1.ghostTimer = 0;
        syncRiderWorldTransform(r1);
        spawnBombBlast({ x: r1.x, y: r1.y, z: r1.z }, 0, settings.studentAssist);
        return { p0Spin: p0.spinTimer, p0HitMode: p0.hitMode, p1Spin: r1.spinTimer, p1HitMode: r1.hitMode };
      },
      triggerFinishLap: () => {
        session.answeredCount = Math.max(session.answeredCount, settings.totalQuestions);
        p0.sectorIdx = courseDoc.finish.sec;
        p0.x = courseDoc.finish.x;
        p0.y = courseDoc.finish.y;
        p0.z = courseDoc.finish.z;
        p0.yaw = courseDoc.finish.yaw;
        p0.maxSInLap = 0.99;
        p0.s = 0.995;
        p0.speed = 38;
      },
    };
  }

  onProgress(0.94, 'Compilando shaders WebGL en tu dispositivo…');
  await nextFrame();

  resetRace();
  if (webglHudEl) webglHudEl.hidden = setupPaused;
  if (minimapWrapEl) minimapWrapEl.hidden = setupPaused;

  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera);
  } else {
    renderer.compile(scene, camera);
  }
  renderer.render(scene, camera);

  onProgress(1, '¡Pista reconstruida y lista!');
  await nextFrame();
  publishDebugTelemetry();

  const loop = (now) => {
    const rawDt = Math.max(0.001, (now - lastTs) / 1000);
    const dt = Math.min(0.08, rawDt);
    lastTs = now;
    if (!paused && !raceEnded) {
      updateRace(dt, rawDt);
    }
    publishDebugTelemetry();
    renderer.render(scene, camera);
    rafId = requestAnimationFrame(loop);
  };
  rafId = requestAnimationFrame(loop);

  if (virtualGamepad && window.matchMedia?.('(any-pointer: coarse)')?.matches) {
    virtualGamepad.ensureConnected();
  }

  return {
    submitAnswer: submitQuizOutcome,
    reset: () => {
      setupPaused = false;
      if (webglHudEl) webglHudEl.hidden = false;
      if (minimapWrapEl) minimapWrapEl.hidden = false;
      resetRace();
    },
    startRace: () => {
      setupPaused = false;
      if (webglHudEl) webglHudEl.hidden = false;
      if (minimapWrapEl) minimapWrapEl.hidden = false;
      resetRace();
    },
    setPausedForSetup: (val) => {
      setupPaused = Boolean(val);
      if (webglHudEl) webglHudEl.hidden = setupPaused;
      if (minimapWrapEl) minimapWrapEl.hidden = setupPaused;
    },
    setLoadout: ({ character: nextChar, board: nextBoard }) => {
      if (nextChar) activeCharacter = nextChar;
      if (nextBoard) activeBoard = nextBoard;
      const p0 = riders[0];
      if (!p0) return;
      p0.character = activeCharacter;
      p0.board = activeBoard;
      const oldRoot = p0.visual.root;
      const nextVisual = createRacerVisualFor(activeCharacter, activeBoard, 0);
      scene.remove(oldRoot);
      p0.visual.dispose?.();
      p0.visual = nextVisual;
      scene.add(nextVisual.root);
      syncRiderWorldTransform(p0);
      publishDebugTelemetry();
    },
    destroy() {
      cancelAnimationFrame(rafId);
      clearTimeout(bannerTimeout);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('resize', onResize);
      if (webglHudEl) webglHudEl.hidden = true;
      if (minimapWrapEl) minimapWrapEl.hidden = true;
      riders.forEach((r) => r.visual.dispose?.());
      n64TexCache.forEach((t) => t.dispose?.());
      n64TexCache.clear();
      renderer.dispose();
    },
  };
}
