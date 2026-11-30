(function () {
  const statusEl = document.getElementById('status');
  const shadersEl = document.getElementById('shaders');
  const gpuEl = document.getElementById('gpu');
  const gpuCloseBtn = document.getElementById('gpu-close');
  let canvasEl = document.getElementById('canvas');

  const hudQuestionsEl = document.getElementById('hud-questions');
  const hudHitsEl = document.getElementById('hud-hits');
  const hudDifficultyEl = document.getElementById('hud-difficulty');
  const hudAssistEl = document.getElementById('hud-assist');
  const hudObjectiveEl = document.getElementById('hud-objective');
  const hudEngineBadgeEl = document.getElementById('hud-engine-badge');

  const preloaderEl = document.getElementById('preloader');
  const preloaderBadgeEl = document.getElementById('preloader-badge');
  const preloaderTitleEl = document.getElementById('preloader-title');
  const preloaderPhaseEl = document.getElementById('preloader-phase');
  const preloaderProgressEl = document.getElementById('preloader-progress');
  const preloaderBarFillEl = document.getElementById('preloader-bar-fill');
  const preloaderPctEl = document.getElementById('preloader-pct');
  const preloaderBytesEl = document.getElementById('preloader-bytes');
  const preloaderNoteEl = document.getElementById('preloader-note');
  const preloaderExitBtn = document.getElementById('preloader-exit');
  const btnSwitchWebglEl = document.getElementById('btn-switch-webgl');
  const turnEl = document.getElementById('turn');
  const turnCloseBtn = document.getElementById('turn-close');

  const btnCustomize = document.getElementById('btn-customize');
  const btnTouchToggle = document.getElementById('btn-touch-toggle');
  const btnGuide = document.getElementById('btn-guide');
  const btnGuideClose = document.getElementById('btn-guide-close');
  const guidePanel = document.getElementById('guide-panel');
  const activityTitleEl = document.getElementById('activity-title');
  const btnExit = document.getElementById('btn-exit');

  const setupScreenEl = document.getElementById('setup-screen');
  const setupGridCoursesEl = document.getElementById('setup-grid-courses');
  const setupGridCharactersEl = document.getElementById('setup-grid-characters');
  const setupGridBoardsEl = document.getElementById('setup-grid-boards');
  const setupMapCanvasEl = document.getElementById('setup-map-canvas');
  const setupPreviewNameEl = document.getElementById('setup-preview-name');
  const setupPreviewTagEl = document.getElementById('setup-preview-tag');
  const setupPreviewDescEl = document.getElementById('setup-preview-desc');
  const setupPillCourseEl = document.getElementById('setup-pill-course');
  const setupPillCharEl = document.getElementById('setup-pill-char');
  const setupPillBoardEl = document.getElementById('setup-pill-board');
  const btnStartRaceEl = document.getElementById('btn-start-race');
  const statBarSpeedEl = document.getElementById('stat-bar-speed');
  const statBarControlEl = document.getElementById('stat-bar-control');
  const statBarTrickEl = document.getElementById('stat-bar-trick');
  const statValSpeedEl = document.getElementById('stat-val-speed');
  const statValControlEl = document.getElementById('stat-val-control');
  const statValTrickEl = document.getElementById('stat-val-trick');

  const touchControlsEl = document.getElementById('touch-controls');
  const stickZoneEl = document.getElementById('stick-zone');
  const stickKnobEl = document.getElementById('stick-knob');

  const quizDialog = document.getElementById('quiz-dialog');
  const quizBoxBadgeEl = document.getElementById('quiz-box-badge');
  const quizCounterEl = document.getElementById('quiz-counter');
  const quizPromptEl = document.getElementById('quiz-prompt');
  const quizOptionsEl = document.getElementById('quiz-options');
  const quizFeedbackWrapEl = document.getElementById('quiz-feedback-wrap');
  const quizFeedbackEl = document.getElementById('quiz-feedback');
  const quizContinueBtn = document.getElementById('quiz-continue');

  const resultsDialog = document.getElementById('results-dialog');
  const resultsPlacementEl = document.getElementById('results-placement');
  const resHitsEl = document.getElementById('res-hits');
  const resGradeEl = document.getElementById('res-grade');
  const resFallsEl = document.getElementById('res-falls');
  const resTimeEl = document.getElementById('res-time');
  const saveStatusEl = document.getElementById('save-status');
  const leaderboardWrapEl = document.getElementById('leaderboard-wrap');
  const leaderboardBodyEl = document.getElementById('results-leaderboard');
  const btnReplay = document.getElementById('btn-replay');
  const btnResultsCustomize = document.getElementById('btn-results-customize');
  const btnResultsClose = document.getElementById('btn-results-close');

  const isCoarsePointer = window.matchMedia('(any-pointer: coarse)').matches;
  const hasTouchInput = isCoarsePointer || (navigator.maxTouchPoints || 0) > 0;
  const isAppleMobile =
    /\b(iPad|iPhone|iPod)\b/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
  const isAndroidMobile = /\bAndroid\b/i.test(navigator.userAgent);
  const isLowMemDevice = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory > 0 && navigator.deviceMemory < 6;
  const preferOriginalWebGL = isAppleMobile || isAndroidMobile || isLowMemDevice;
  const urlEnginePref = new URLSearchParams(window.location.search).get('engine');
  let touchOverlayVisible = hasTouchInput;
  let shaderTimer = null;
  let activeEngineMode = null; // 'wasm' | 'webgl'
  let abortedToWebgl = false;
  let preloaderDone = false;
  let webglHandle = null;
  let webglModule = null;
  let rosterData = null;
  let n64LayoutData = null;
  let n64AssetLoader = null;
  const courseDocCache = new Map();
  let mountedCourseKey = null;
  let userManualCoursePick = false;
  let activeSetupTab = 'courses';
  const userSelection = {
    courseKey: window.SBKBridge?.resolveCourseKey?.(window.SBKBridge?.getState()?.activity?.settings?.course) || 'rookie_mountain',
    characterId: 0,
    boardId: 1,
  };
  let prefetchedRomBuffer = null;
  let wasmShadersBuilt = false;
  let wasmRomHandled = false;

  // --- Pantalla bloqueante de precarga y utilidades de caché ---
  function formatMb(bytes) {
    return (Math.max(0, bytes) / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function setPreloaderProgress(fraction, phaseText, bytesText, badgeText) {
    const pct = Math.max(0, Math.min(100, Math.round((fraction || 0) * 100)));
    if (preloaderProgressEl) preloaderProgressEl.setAttribute('aria-valuenow', String(pct));
    if (preloaderBarFillEl) preloaderBarFillEl.style.width = `${pct}%`;
    if (preloaderPctEl) preloaderPctEl.textContent = `${pct}%`;
    if (preloaderBytesEl && typeof bytesText === 'string') preloaderBytesEl.textContent = bytesText;
    if (preloaderPhaseEl && phaseText) preloaderPhaseEl.textContent = phaseText;
    if (preloaderBadgeEl && badgeText) preloaderBadgeEl.textContent = badgeText;
  }

  function finishPreloader() {
    if (preloaderDone) return;
    preloaderDone = true;
    setPreloaderProgress(1, '¡Todo listo para competir!', preloaderBytesEl?.textContent || '');
    window.__sbkPreloaderDone = true;
    setTimeout(() => {
      if (preloaderEl) {
        preloaderEl.hidden = true;
        preloaderEl.setAttribute('aria-busy', 'false');
      }
      if (hasTouchInput && activeEngineMode === 'webgl') {
        virtualGamepad.ensureConnected();
        syncTouchControlsVisibility();
      }
    }, 120);
  }

  turnCloseBtn?.addEventListener('click', () => {
    if (turnEl) turnEl.dataset.dismissed = 'true';
  });

  if (preloaderExitBtn) {
    preloaderExitBtn.hidden = !window.SBKBridge?.isEmbedded;
    preloaderExitBtn.addEventListener('click', () => window.SBKBridge?.notifyClose());
  }

  async function fetchCachedStream(url, { cacheName = 'sbk-assets-v1', expectedSize = 0, storeInCache = true, onBytes } = {}) {
    let cache = null;
    if (storeInCache && typeof caches !== 'undefined') {
      try {
        cache = await caches.open(cacheName);
        const cached = await cache.match(url);
        if (cached && cached.ok) {
          const buf = await cached.arrayBuffer();
          onBytes?.(buf.byteLength, buf.byteLength || expectedSize);
          return buf;
        }
      } catch {
        cache = null;
      }
    }

    const res = await fetch(url, { credentials: storeInCache ? 'same-origin' : 'omit', redirect: 'error' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} al descargar ${url}`);
    }
    const headerLen = Number(res.headers.get('content-length')) || 0;
    const total = headerLen || expectedSize || 0;

    if (storeInCache && cache) {
      try {
        void cache.put(url, res.clone());
      } catch {
        // Ignore quota restrictions on mobile Safari
      }
    }

    if (!res.body || typeof res.body.getReader !== 'function') {
      const buf = await res.arrayBuffer();
      onBytes?.(buf.byteLength, total || buf.byteLength);
      return buf;
    }

    const reader = res.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        loaded += value.byteLength;
        onBytes?.(loaded, Math.max(total, loaded));
      }
    }
    const merged = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return merged.buffer;
  }

  // --- Diagnóstico WebGPU / Aislamiento COOP+COEP ---
  function failBoot(message) {
    if (preloaderEl) {
      preloaderEl.hidden = true;
      preloaderEl.setAttribute('aria-busy', 'false');
    }
    statusEl.textContent = message;
    statusEl.className = 'failed';
  }

  // Aviso específico Firefox Windows + Intel GPU (como en shell.html upstream)
  const intelGraphics = () => {
    try {
      const gl = document.createElement('canvas').getContext('webgl');
      if (!gl) return false;
      const renderer = String(gl.getParameter(gl.RENDERER));
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return /\bIntel\b/i.test(renderer) && !/\bArc\b/i.test(renderer);
    } catch {
      return false;
    }
  };
  if (
    navigator.gpu &&
    /Firefox\//.test(navigator.userAgent) &&
    /Windows/.test(navigator.userAgent) &&
    intelGraphics()
  ) {
    gpuEl.hidden = false;
  }
  gpuCloseBtn.addEventListener('click', () => {
    gpuEl.hidden = true;
  });

  // --- Progreso y caché de shaders RT64 ---
  function maybeFinishWasmPreloader() {
    if (activeEngineMode !== 'wasm' || abortedToWebgl) return;
    if (wasmShadersBuilt && (wasmRomHandled || window.Module?.gameRunning)) {
      finishPreloader();
    }
  }

  function shaderProgress(done, count, fraction) {
    if (abortedToWebgl) return;
    if (activeEngineMode === 'wasm' && !preloaderDone && count > 0) {
      const f = Math.max(0, Math.min(1, fraction || done / count));
      setPreloaderProgress(
        0.78 + f * 0.21,
        `Compilando shaders WebGPU (${done}/${count})…`,
        preloaderBytesEl?.textContent || '',
        'N64 3D · WebGPU',
      );
    }
    if (done >= count) {
      wasmShadersBuilt = true;
      if (shaderTimer) {
        clearTimeout(shaderTimer.show);
        clearInterval(shaderTimer.tick);
      }
      shadersEl.hidden = true;
      shaderTimer = null;
      maybeFinishWasmPreloader();
      return;
    }
    if (!shaderTimer) {
      shaderTimer = {
        start: performance.now(),
        show: setTimeout(() => {
          if (preloaderDone) shadersEl.hidden = false;
        }, 900),
        tick: setInterval(() => shaderTimer?.render(), 450),
        render() {
          const elapsedSec = (performance.now() - this.start) / 1000;
          const pct = Math.floor(100 * this.fraction);
          const eta =
            this.fraction >= 0.1
              ? ' · ~' + Math.max(1, Math.round((elapsedSec * (1 - this.fraction)) / this.fraction)) + ' s'
              : '';
          shadersEl.querySelector('.figures').textContent = `${pct}%${eta}`;
        },
      };
    }
    shaderTimer.done = done;
    shaderTimer.count = count;
    shaderTimer.fraction = fraction;
    shaderTimer.render();
  }

  const learnedKey = (name) => 'rt64-learned-shaders ' + location.pathname + ' ' + name;
  function learnedShaders(name) {
    try {
      return JSON.parse(localStorage.getItem(learnedKey(name)) ?? '[]');
    } catch {
      return [];
    }
  }
  function shaderMissed(name, desc) {
    const list = learnedShaders(name);
    if (list.length >= 1000 || list.some((entry) => entry.join() === desc.join())) return;
    list.push(desc);
    try {
      const prefix = learnedKey('');
      for (let i = localStorage.length - 1; i >= 0; i -= 1) {
        const key = localStorage.key(i);
        if (key && key.startsWith(prefix) && key !== learnedKey(name)) {
          localStorage.removeItem(key);
        }
      }
      localStorage.setItem(learnedKey(name), JSON.stringify(list));
    } catch {
      // Ignore quota errors
    }
  }

  // --- Gamepad virtual estándar para pantallas táctiles / móviles ---
  const TOUCH_KEY_FALLBACK = {
    0: 'Space',
    2: 'ShiftLeft',
    3: 'ArrowUp',
    6: 'KeyQ',
    7: 'KeyR',
    9: 'Enter',
    14: 'KeyA',
    15: 'KeyD',
  };

  function createVirtualGamepadController() {
    const nativeGetGamepads = navigator.getGamepads ? navigator.getGamepads.bind(navigator) : () => [];
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 }));
    const axes = [0, 0, 0, 0];
    let connected = false;
    let padIndex = 0;

    const virtualPad = {
      id: 'SnowboardKids Virtual Controller (STANDARD GAMEPAD)',
      index: 0,
      connected: true,
      mapping: 'standard',
      axes,
      buttons,
      timestamp: performance.now(),
    };

    function pickPadIndex() {
      const pads = Array.from(nativeGetGamepads() || []);
      let idx = 0;
      while (pads[idx]) idx += 1;
      return idx;
    }

    function ensureConnected() {
      if (connected) return;
      connected = true;
      padIndex = pickPadIndex();
      virtualPad.index = padIndex;
      virtualPad.timestamp = performance.now();
      const ev = new Event('gamepadconnected');
      Object.defineProperty(ev, 'gamepad', { value: virtualPad });
      window.dispatchEvent(ev);
    }

    function touchTimestamp() {
      virtualPad.timestamp = performance.now();
    }

    try {
      Object.defineProperty(navigator, 'getGamepads', {
        configurable: true,
        value: () => {
          const list = Array.from(nativeGetGamepads() || []);
          if (connected) {
            list[padIndex] = virtualPad;
          }
          return list;
        },
      });
    } catch {
      // If browser disallows overriding getGamepads, keyboard fallback below still fires.
    }

    function fireKey(code, type) {
      const target = document.activeElement === canvasEl ? canvasEl : window;
      const key =
        code === 'Space'
          ? ' '
          : code === 'Enter'
            ? 'Enter'
            : code === 'ShiftLeft'
              ? 'Shift'
              : code.startsWith('Key')
                ? code.slice(3).toLowerCase()
                : code;
      target.dispatchEvent(
        new KeyboardEvent(type, {
          code,
          key,
          bubbles: true,
          cancelable: true,
        }),
      );
    }

    return {
      ensureConnected,
      setButton(index, pressed) {
        ensureConnected();
        const btn = buttons[index];
        if (!btn || btn.pressed === pressed) return;
        btn.pressed = pressed;
        btn.touched = pressed;
        btn.value = pressed ? 1 : 0;
        touchTimestamp();
        const fallbackCode = TOUCH_KEY_FALLBACK[index];
        if (fallbackCode) {
          fireKey(fallbackCode, pressed ? 'keydown' : 'keyup');
        }
        if (index === 14 || index === 15) {
          const leftHeld = Boolean(buttons[14]?.pressed);
          const rightHeld = Boolean(buttons[15]?.pressed);
          axes[0] = leftHeld && !rightHeld ? -1 : rightHeld && !leftHeld ? 1 : 0;
        }
      },
      setAxes(x, y) {
        ensureConnected();
        const leftHeld = Boolean(buttons[14]?.pressed);
        const rightHeld = Boolean(buttons[15]?.pressed);
        axes[0] =
          x === 0 && (leftHeld || rightHeld)
            ? (leftHeld && !rightHeld ? -1 : rightHeld && !leftHeld ? 1 : 0)
            : Math.max(-1, Math.min(1, x));
        axes[1] = Math.max(-1, Math.min(1, y));
        touchTimestamp();
      },
      clearAll() {
        buttons.forEach((btn, idx) => {
          if (btn.pressed) {
            const fallbackCode = TOUCH_KEY_FALLBACK[idx];
            if (fallbackCode) fireKey(fallbackCode, 'keyup');
          }
          btn.pressed = false;
          btn.touched = false;
          btn.value = 0;
        });
        axes[0] = 0;
        axes[1] = 0;
        axes[2] = 0;
        axes[3] = 0;
        if (stickKnobEl) {
          stickKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
        }
        touchTimestamp();
      },
    };
  }

  const virtualGamepad = createVirtualGamepadController();

  // --- Configuración de Module Emscripten + RT64 ---
  window.Module = {
    canvas: canvasEl,
    locateFile(path) {
      return '/games/snowboard-kids/wasm/' + path;
    },
    setStatus(text) {
      if (!statusEl.className) {
        statusEl.textContent = text;
      }
    },
    onRuntimeInitialized() {
      if (abortedToWebgl) return;
      if (!statusEl.className) {
        statusEl.textContent = '';
      }
      window.SBKBridge?.markWasmReady();
    },
    gameStarted() {
      if (abortedToWebgl) return;
      window.Module.gameRunning = true;
      wasmShadersBuilt = true;
      finishPreloader();
      if (!statusEl.className) {
        statusEl.textContent = '';
      }
      window.SBKBridge?.configureWasm();
      updateHud();
      if (touchOverlayVisible) {
        virtualGamepad.ensureConnected();
        syncTouchControlsVisibility();
      }
    },
    plumeWebGPUDeviceLostForGood(err) {
      document.exitPointerLock?.();
      if (!session.inRace && activeEngineMode !== 'webgl') {
        void startWebGLMode('WebGPU se detuvo; iniciando modo 3D WebGL universal…');
        return;
      }
      const suffix = err?.message ? ' (' + err.message.replace(/\.$/, '') + ')' : '';
      failBoot('Se detuvieron los gráficos WebGPU' + suffix + '.\nCambia al modo WebGL universal o recarga la página.');
      const fallbackBtn = document.createElement('button');
      fallbackBtn.type = 'button';
      fallbackBtn.textContent = 'Usar modo WebGL universal';
      fallbackBtn.onclick = () => {
        statusEl.className = '';
        statusEl.textContent = '';
        void startWebGLMode('Cambiando a modo 3D WebGL universal…');
      };
      statusEl.append(document.createElement('br'), fallbackBtn);
    },
    onAbort(reason) {
      if (abortedToWebgl) return;
      if (!session.inRace && activeEngineMode !== 'webgl') {
        void startWebGLMode('Motor N64 no compatible aquí; activando modo 3D WebGL universal…');
        return;
      }
      const msg = String(reason || '');
      if (msg.includes('No WebGPU adapter')) {
        void startWebGLMode('Sin adaptador WebGPU; activando modo 3D WebGL universal…');
        return;
      }
      failBoot('El motor N64 se detuvo: ' + msg);
    },
    rt64ShaderProgress: shaderProgress,
    rt64LearnedShaders: learnedShaders,
    rt64ShaderMissed: shaderMissed,
  };

  // Mantener resize del canvas sincronizado con el layout o contenedor React
  const canvasResizeObserver = new ResizeObserver(() => window.dispatchEvent(new Event('resize')));
  canvasResizeObserver.observe(canvasEl);

  // PointerLock limpio como shell.html upstream
  if (Element.prototype.requestPointerLock) {
    const origRequestPointerLock = Element.prototype.requestPointerLock;
    Element.prototype.requestPointerLock = function (opts) {
      const p = origRequestPointerLock.call(this, { unadjustedMovement: true, ...opts })?.catch((err) => {
        if (err?.name !== 'NotSupportedError') throw err;
        return origRequestPointerLock.call(this, opts);
      });
      return p?.catch(() => undefined);
    };
  }

  // En móviles solicitar pantalla horizontal en el primer toque
  window.addEventListener(
    'pointerup',
    () => {
      if (isCoarsePointer && !document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement
          .requestFullscreen()
          .then(() => screen.orientation?.lock?.('landscape'))
          .catch(() => undefined);
      }
    },
    { capture: true },
  );

  // --- Controles táctiles multi-touch ---
  function syncTouchControlsVisibility() {
    const setupOpen = Boolean(setupScreenEl && !setupScreenEl.hidden);
    const show = touchOverlayVisible && !quizDialog.open && !resultsDialog.open && guidePanel.hidden && !setupOpen;
    touchControlsEl.hidden = !show;
    btnTouchToggle.textContent = touchOverlayVisible ? '🎮 Ocultar táctil' : '🎮 Controles';
  }

  btnTouchToggle.addEventListener('click', () => {
    touchOverlayVisible = !touchOverlayVisible;
    if (touchOverlayVisible) virtualGamepad.ensureConnected();
    syncTouchControlsVisibility();
  });

  // Stick analógico izquierdo
  let stickPointerId = null;
  const maxStickRadius = 38;
  stickZoneEl.addEventListener('pointerdown', (ev) => {
    ev.preventDefault();
    stickPointerId = ev.pointerId;
    stickZoneEl.setPointerCapture(ev.pointerId);
    updateStick(ev);
  });
  stickZoneEl.addEventListener('pointermove', (ev) => {
    if (ev.pointerId !== stickPointerId) return;
    ev.preventDefault();
    updateStick(ev);
  });
  const endStick = (ev) => {
    if (ev.pointerId !== stickPointerId) return;
    stickPointerId = null;
    stickKnobEl.style.transform = 'translate3d(0px, 0px, 0px)';
    virtualGamepad.setAxes(0, 0);
  };
  stickZoneEl.addEventListener('pointerup', endStick);
  stickZoneEl.addEventListener('pointercancel', endStick);

  function updateStick(ev) {
    const rect = stickZoneEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = ev.clientX - cx;
    const dy = ev.clientY - cy;
    const dist = Math.hypot(dx, dy);
    const scale = dist > maxStickRadius ? maxStickRadius / dist : 1;
    const clampedX = dx * scale;
    const clampedY = dy * scale;
    stickKnobEl.style.transform = `translate3d(${clampedX.toFixed(1)}px, ${clampedY.toFixed(1)}px, 0px)`;
    const normX = Math.abs(clampedX) < 5 ? 0 : clampedX / maxStickRadius;
    const normY = Math.abs(clampedY) < 5 ? 0 : clampedY / maxStickRadius;
    virtualGamepad.setAxes(normX, normY);
  }

  // Botones A / B / Z / R / C / START
  touchControlsEl.querySelectorAll('[data-btn]').forEach((btnEl) => {
    const buttonIndex = Number(btnEl.getAttribute('data-btn'));
    const pointerIds = new Set();
    btnEl.addEventListener('pointerdown', (ev) => {
      ev.preventDefault();
      pointerIds.add(ev.pointerId);
      btnEl.setPointerCapture(ev.pointerId);
      btnEl.classList.add('active');
      virtualGamepad.setButton(buttonIndex, true);
    });
    const release = (ev) => {
      pointerIds.delete(ev.pointerId);
      if (pointerIds.size === 0) {
        btnEl.classList.remove('active');
        virtualGamepad.setButton(buttonIndex, false);
      }
    };
    btnEl.addEventListener('pointerup', release);
    btnEl.addEventListener('pointercancel', release);
  });

  // --- Estado de sesión educativa Modo B ---
  const session = {
    inRace: false,
    answeredCount: 0,
    hits: 0,
    wrongAttempts: 0,
    falls: 0,
    lapsCompleted: 0,
    questionCursor: 0,
    answers: [],
    activeQuestion: null, // { seq, question, submitted, isCorrect }
  };

  function getTotalQuestions() {
    const bridgeState = window.SBKBridge.getState();
    const list = bridgeState.activity?.questions || [];
    return Math.max(1, Math.min(15, list.length));
  }

  function updateHud() {
    const bridgeState = window.SBKBridge.getState();
    const activity = bridgeState.activity;
    const total = getTotalQuestions();

    hudQuestionsEl.textContent = `${session.answeredCount} / ${total}`;
    hudHitsEl.textContent = `${session.hits}`;
    hudDifficultyEl.textContent = window.SBKBridge.difficultyLabel(activity?.settings?.botDifficulty);
    if (hudAssistEl) {
      hudAssistEl.textContent = activity?.settings?.studentAssist !== false ? 'Activa' : 'Manual';
    }
    activityTitleEl.textContent = activity?.title || 'Snowboard Kids · Reto 3D';
    btnExit.hidden = !bridgeState.isEmbedded;
    if (preloaderExitBtn) preloaderExitBtn.hidden = !bridgeState.isEmbedded;
    if (hudEngineBadgeEl) {
      hudEngineBadgeEl.textContent = activeEngineMode === 'webgl' ? '3D WebGL' : 'N64 3D';
    }
    saveStatusEl.textContent = bridgeState.saveStatus;
    renderLeaderboard(bridgeState.leaderboard);

    if (!session.inRace) {
      hudObjectiveEl.textContent =
        activeEngineMode === 'webgl'
          ? 'Preparando pista 3D universal…'
          : window.Module.gameRunning
            ? 'Elige personaje, mapa y tabla para comenzar'
            : 'Iniciando Snowboard Kids 3D…';
    } else if (session.answeredCount < total) {
      const rem = total - session.answeredCount;
      hudObjectiveEl.textContent = `Faltan ${rem} ${rem === 1 ? 'pregunta' : 'preguntas'} en cajas antes de la meta`;
    } else {
      hudObjectiveEl.textContent = '¡Todas respondidas! Cruza la meta en la siguiente vuelta';
    }
  }

  function renderLeaderboard(board) {
    if (!board || !Array.isArray(board.entries) || board.entries.length === 0) {
      leaderboardWrapEl.hidden = true;
      leaderboardBodyEl.innerHTML = '';
      return;
    }
    leaderboardWrapEl.hidden = false;
    leaderboardBodyEl.innerHTML = '';
    board.entries.slice(0, 8).forEach((entry, index) => {
      const tr = document.createElement('tr');
      if (entry.isCurrentStudent) tr.className = 'is-me';
      tr.innerHTML = `
        <td>${index + 1}</td>
        <td></td>
        <td>${entry.hits ?? 0}/${entry.total ?? 0}</td>
        <td>${entry.score ?? 0}</td>
      `;
      tr.children[1].textContent = entry.name || 'Estudiante';
      leaderboardBodyEl.appendChild(tr);
    });
  }

  function pickQuestion(seq) {
    const bridgeState = window.SBKBridge.getState();
    const pool = bridgeState.activity?.questions || [];
    if (pool.length === 0) {
      return {
        id: 'fallback-' + seq,
        prompt: 'Pregunta de práctica',
        options: ['Verdadero', 'Falso'],
        correctIndex: 0,
        feedback: 'Respuesta registrada.',
      };
    }
    const idx = session.questionCursor % pool.length;
    session.questionCursor += 1;
    return pool[idx];
  }

  function openQuizModal({ seq, variant, answeredCount }) {
    document.exitPointerLock?.();
    virtualGamepad.clearAll();

    const total = getTotalQuestions();
    const q = pickQuestion(seq);
    session.activeQuestion = { seq, question: q, submitted: false, isCorrect: false };

    const isShot = variant === 0;
    quizBoxBadgeEl.textContent = isShot ? 'Caja de Disparo (Z)' : 'Caja de Ítem (B)';
    quizBoxBadgeEl.className = isShot ? 'badge badge-shot' : 'badge badge-item';
    quizCounterEl.textContent = `Pregunta ${Math.min(total, answeredCount + 1)} de ${total}`;
    quizPromptEl.textContent = q.prompt;
    quizOptionsEl.innerHTML = '';
    quizFeedbackWrapEl.hidden = true;
    quizFeedbackEl.textContent = '';

    (q.options || []).forEach((label, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'quiz-option';
      btn.innerHTML = `<span class="quiz-key">${idx + 1}</span><span></span>`;
      btn.querySelector('span:last-child').textContent = label;
      btn.addEventListener('click', () => handleAnswerSelection(idx));
      quizOptionsEl.appendChild(btn);
    });

    if (!quizDialog.open) {
      quizDialog.showModal();
    }
    syncTouchControlsVisibility();
  }

  function handleAnswerSelection(selectedIdx) {
    const active = session.activeQuestion;
    if (!active || active.submitted) return;
    active.submitted = true;

    const q = active.question;
    const isCorrect = selectedIdx === q.correctIndex;
    active.isCorrect = isCorrect;

    session.answeredCount += 1;
    if (isCorrect) {
      session.hits += 1;
    } else {
      session.wrongAttempts += 1;
    }

    session.answers.push({
      questionId: String(q.id || `q-${session.answeredCount}`),
      prompt: q.prompt,
      selectedAnswer: q.options?.[selectedIdx] ?? '',
      correctAnswer: q.options?.[q.correctIndex] ?? '',
      isCorrect,
      attemptNumber: session.answeredCount,
    });

    const showFeedback = window.SBKBridge.getState().activity?.settings?.showFeedback !== false;
    const buttons = Array.from(quizOptionsEl.querySelectorAll('.quiz-option'));
    buttons.forEach((btn, idx) => {
      btn.disabled = true;
      if (!showFeedback) {
        if (idx === selectedIdx) btn.classList.add('is-selected');
        return;
      }
      if (idx === q.correctIndex) {
        btn.classList.add('is-correct');
      } else if (idx === selectedIdx && !isCorrect) {
        btn.classList.add('is-wrong');
      }
    });

    if (showFeedback) {
      const prefix = isCorrect
        ? '¡Correcto! Recibes el objeto de la caja.'
        : 'Respuesta incorrecta. Patinarás sin objeto.';
      quizFeedbackEl.textContent = q.feedback ? `${prefix} ${q.feedback}` : prefix;
    } else {
      quizFeedbackEl.textContent = 'Respuesta registrada. Continúa la carrera.';
    }
    quizFeedbackWrapEl.hidden = false;
    updateHud();
    quizContinueBtn.focus();
  }

  function closeQuizAndResume() {
    const active = session.activeQuestion;
    if (!active || !active.submitted) return;
    session.activeQuestion = null;
    if (quizDialog.open) {
      quizDialog.close();
    }
    window.SBKBridge.submitWasmAnswer(active.seq, active.isCorrect);
    syncTouchControlsVisibility();
    canvasEl.focus();
  }

  quizContinueBtn.addEventListener('click', closeQuizAndResume);

  // Reglas modern-web-guidance: evitar Escape accidental y limpiar returnValue al cerrar
  quizDialog.addEventListener('cancel', (ev) => {
    ev.preventDefault();
  });
  quizDialog.addEventListener('close', () => {
    quizDialog.returnValue = '';
    syncTouchControlsVisibility();
  });

  resultsDialog.addEventListener('cancel', (ev) => {
    if (window.SBKBridge.getState().isEmbedded) {
      ev.preventDefault();
    }
  });
  resultsDialog.addEventListener('close', () => {
    resultsDialog.returnValue = '';
    syncTouchControlsVisibility();
  });

  // Atajos de teclado 1-4 / Enter dentro del modal de pregunta
  window.addEventListener('keydown', (ev) => {
    if (!quizDialog.open) return;
    const active = session.activeQuestion;
    if (!active) return;

    if (!active.submitted) {
      const num = Number(ev.key);
      if (num >= 1 && num <= 4) {
        const btns = quizOptionsEl.querySelectorAll('.quiz-option');
        if (btns[num - 1]) {
          ev.preventDefault();
          handleAnswerSelection(num - 1);
        }
      }
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      closeQuizAndResume();
    }
  });

  function formatDuration(sec) {
    const s = Math.max(0, Math.round(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  function openResultsModal(nativeSummary) {
    document.exitPointerLock?.();
    virtualGamepad.clearAll();
    session.inRace = false;

    const total = getTotalQuestions();
    const hits = session.hits;
    const grade10 = ((hits / total) * 10).toFixed(1);
    const falls = Math.max(session.falls, nativeSummary?.falls ?? 0);
    const timeSec = Math.max(1, nativeSummary?.timeSeconds ?? 0);
    const laps = Math.max(session.lapsCompleted, nativeSummary?.lapsCompleted ?? 1);
    const boxes = Math.max(session.answers.length, nativeSummary?.boxesCollected ?? session.answers.length);
    const placement = Math.max(1, nativeSummary?.placement ?? 1);
    const placementBonus = placement === 1 ? 500 : placement === 2 ? 350 : placement === 3 ? 200 : 100;
    const coinBonus = Math.min(300, Math.max(0, Math.round((nativeSummary?.score ?? 0) / 10)));
    const maxLeaderboardScore = total * 100 + 800;
    const gameScore = Math.max(0, Math.min(maxLeaderboardScore, hits * 100 + placementBonus + coinBonus - falls * 25));

    resultsPlacementEl.textContent = `${placement}.º Lugar`;
    resHitsEl.textContent = `${hits} / ${total}`;
    resGradeEl.textContent = `${grade10} / 10`;
    resFallsEl.textContent = String(falls);
    resTimeEl.textContent = formatDuration(timeSec);

    if (!resultsDialog.open) {
      resultsDialog.showModal();
    }
    syncTouchControlsVisibility();

    window.SBKBridge.reportComplete({
      hits,
      total,
      wrongAttempts: session.wrongAttempts,
      time: timeSec,
      falls,
      boxesCollected: boxes,
      lapsCompleted: laps,
      placement,
      score: gameScore,
      engineMode: activeEngineMode === 'webgl' ? 'webgl' : 'wasm',
      answers: session.answers.slice(),
      answersTruncated: false,
    });
  }

  // Registro de eventos N64 -> Web
  window.SBKBridge.registerNativeHooks({
    onRaceStarted() {
      session.inRace = true;
      session.answeredCount = 0;
      session.hits = 0;
      session.wrongAttempts = 0;
      session.falls = 0;
      session.lapsCompleted = 0;
      session.questionCursor = 0;
      session.answers = [];
      session.activeQuestion = null;
      guidePanel.hidden = true;
      if (resultsDialog.open) resultsDialog.close();
      if (quizDialog.open) quizDialog.close();
      updateHud();
      syncTouchControlsVisibility();
    },
    onItemBoxTriggered(data) {
      openQuizModal(data);
    },
    onRaceProgress(data) {
      session.falls = Math.max(session.falls, data?.falls ?? 0);
      session.lapsCompleted = Math.max(session.lapsCompleted, data?.lapsCompleted ?? 0);
      updateHud();
    },
    onRaceComplete(data) {
      openResultsModal(data);
    },
  });

  // Botones UI
  btnGuide.addEventListener('click', () => {
    guidePanel.hidden = !guidePanel.hidden;
    syncTouchControlsVisibility();
  });
  btnGuideClose.addEventListener('click', () => {
    guidePanel.hidden = true;
    syncTouchControlsVisibility();
  });
  btnExit.addEventListener('click', () => window.SBKBridge.notifyClose());
  btnResultsClose.addEventListener('click', () => {
    if (resultsDialog.open) resultsDialog.close();
    if (window.SBKBridge.getState().isEmbedded) {
      window.SBKBridge.notifyClose();
    }
  });
  btnReplay.addEventListener('click', () => {
    if (resultsDialog.open) resultsDialog.close();
    window.SBKBridge.resetWasm();
    updateHud();
    canvasEl.focus();
  });

  btnCustomize?.addEventListener('click', () => {
    if (activeEngineMode === 'webgl') {
      openSetupScreen();
    }
  });
  btnResultsCustomize?.addEventListener('click', () => {
    if (resultsDialog.open) resultsDialog.close();
    if (activeEngineMode === 'webgl') {
      openSetupScreen();
    }
  });

  window.SBKBridge.subscribe((st) => {
    const configuredKey = window.SBKBridge?.resolveCourseKey?.(st?.activity?.settings?.course);
    if (configuredKey && !userManualCoursePick && activeEngineMode !== 'wasm') {
      userSelection.courseKey = configuredKey;
      if (rosterData && setupScreenEl && !setupScreenEl.hidden) {
        renderSetupScreen();
      }
    }
    updateHud();
  });
  window.SBKBridge.notifyReady();

  // Pre-carga automática de ROM alojada de forma privada en el servidor escolar (sin pedir .z64/.zip al alumno)
  let autoRomInFlight = false;
  async function loadPrivateRomBuffer({ onBytes } = {}) {
    if (prefetchedRomBuffer) {
      onBytes?.(prefetchedRomBuffer.byteLength, prefetchedRomBuffer.byteLength);
      return prefetchedRomBuffer;
    }
    const res = await fetch('/api/games/snowboard-kids/rom', { credentials: 'same-origin', redirect: 'error' });
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    if (!res.ok || res.redirected) {
      return null;
    }
    const ROM_CACHE_KEY = '/games/snowboard-kids/__auth_rom_z64_v1.bin';
    if (contentType.includes('application/octet-stream')) {
      const total = Number(res.headers.get('content-length')) || 8388608;
      if (!res.body || typeof res.body.getReader !== 'function') {
        const buf = await res.arrayBuffer();
        onBytes?.(buf.byteLength, total || buf.byteLength);
        return buf;
      }
      const reader = res.body.getReader();
      const chunks = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          onBytes?.(loaded, Math.max(total, loaded));
        }
      }
      const merged = new Uint8Array(loaded);
      let off = 0;
      for (const c of chunks) {
        merged.set(c, off);
        off += c.byteLength;
      }
      prefetchedRomBuffer = merged.buffer;
      return merged.buffer;
    }
    if (contentType.includes('application/json')) {
      const payload = await res.json().catch(() => null);
      const signedUrl = typeof payload?.url === 'string' ? payload.url : '';
      if (!/^https?:\/\//i.test(signedUrl)) {
        return null;
      }
      if ('caches' in window) {
        try {
          const cache = await caches.open('sbk-rom-v1');
          const hit = await cache.match(ROM_CACHE_KEY);
          if (hit) {
            const cachedBuf = await hit.arrayBuffer();
            if (cachedBuf.byteLength >= 4194304) {
              prefetchedRomBuffer = cachedBuf;
              onBytes?.(cachedBuf.byteLength, cachedBuf.byteLength);
              return cachedBuf;
            }
          }
        } catch {
          // Ignore cache read error
        }
      }
      const downloaded = await fetchCachedStream(signedUrl, {
        expectedSize: 8388608,
        storeInCache: false,
        onBytes,
      });
      prefetchedRomBuffer = downloaded;
      if ('caches' in window && downloaded && downloaded.byteLength >= 4194304) {
        try {
          const cache = await caches.open('sbk-rom-v1');
          await cache.put(ROM_CACHE_KEY, new Response(downloaded.slice(0), { headers: { 'content-type': 'application/octet-stream' } }));
        } catch {
          // Ignore quota error
        }
      }
      return downloaded;
    }
    return null;
  }

  window.__sbkRequestAutoRom = async () => {
    if (autoRomInFlight || window.Module?.gameRunning || abortedToWebgl) return;
    autoRomInFlight = true;
    try {
      if (!statusEl.className && preloaderDone) {
        statusEl.textContent = 'Preparando Snowboard Kids N64…';
      }
      const buf = prefetchedRomBuffer || (await loadPrivateRomBuffer());
      prefetchedRomBuffer = null;
      if (!buf) {
        if (!statusEl.className) statusEl.textContent = '';
        wasmRomHandled = true;
        maybeFinishWasmPreloader();
        return;
      }
      const mod = window.Module;
      if (
        !mod ||
        typeof mod._sbk_auto_rom_alloc !== 'function' ||
        typeof mod._sbk_auto_rom_commit !== 'function' ||
        !mod.HEAPU8
      ) {
        if (!statusEl.className) statusEl.textContent = '';
        wasmRomHandled = true;
        maybeFinishWasmPreloader();
        return;
      }
      const ptr = mod._sbk_auto_rom_alloc(buf.byteLength);
      if (!ptr) {
        if (!statusEl.className) statusEl.textContent = '';
        wasmRomHandled = true;
        maybeFinishWasmPreloader();
        return;
      }
      mod.HEAPU8.set(new Uint8Array(buf), ptr);
      mod._sbk_auto_rom_commit(ptr, buf.byteLength);
      if (!statusEl.className) statusEl.textContent = '';
      wasmRomHandled = true;
      maybeFinishWasmPreloader();
    } catch {
      if (!statusEl.className) statusEl.textContent = '';
      wasmRomHandled = true;
      maybeFinishWasmPreloader();
    } finally {
      autoRomInFlight = false;
    }
  };

  function decodeJsonBuffer(buf) {
    return JSON.parse(new TextDecoder('utf-8').decode(buf));
  }

  async function loadWebglCourseDoc(courseKey, onBytes) {
    const resolved = window.SBKBridge?.resolveCourseKey?.(courseKey) || 'rookie_mountain';
    if (courseDocCache.has(resolved)) {
      return courseDocCache.get(resolved);
    }
    const url = `/games/snowboard-kids/courses/${resolved}.json`;
    const buf = await fetchCachedStream(url, {
      cacheName: 'sbk-webgl-courses-v2',
      expectedSize: 85000,
      storeInCache: true,
      onBytes,
    });
    const doc = decodeJsonBuffer(buf);
    courseDocCache.set(resolved, doc);
    return doc;
  }

  function buildMinimapSvg(minimap, accent) {
    const svgNS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(svgNS, 'svg');
    svg.setAttribute('viewBox', '0 0 100 100');
    svg.classList.add('setup-mini-svg');

    if (Array.isArray(minimap?.extra)) {
      minimap.extra.forEach((seg) => {
        if (!Array.isArray(seg) || seg.length < 2) return;
        const line = document.createElementNS(svgNS, 'line');
        line.setAttribute('x1', seg[0][0]);
        line.setAttribute('y1', seg[0][1]);
        line.setAttribute('x2', seg[1][0]);
        line.setAttribute('y2', seg[1][1]);
        line.setAttribute('stroke', 'rgba(250, 204, 21, 0.5)');
        line.setAttribute('stroke-width', '2.5');
        line.setAttribute('stroke-linecap', 'round');
        svg.appendChild(line);
      });
    }

    if (Array.isArray(minimap?.main) && minimap.main.length > 1) {
      const poly = document.createElementNS(svgNS, 'polyline');
      poly.setAttribute('points', minimap.main.map((p) => `${p[0]},${p[1]}`).join(' '));
      poly.setAttribute('fill', 'none');
      poly.setAttribute('stroke', accent || '#38bdf8');
      poly.setAttribute('stroke-width', '4.2');
      poly.setAttribute('stroke-linecap', 'round');
      poly.setAttribute('stroke-linejoin', 'round');
      svg.appendChild(poly);
    }

    if (Array.isArray(minimap?.start)) {
      const c = document.createElementNS(svgNS, 'circle');
      c.setAttribute('cx', minimap.start[0]);
      c.setAttribute('cy', minimap.start[1]);
      c.setAttribute('r', '4.5');
      c.setAttribute('fill', '#4ade80');
      svg.appendChild(c);
    }
    if (Array.isArray(minimap?.finish)) {
      const r = document.createElementNS(svgNS, 'rect');
      r.setAttribute('x', minimap.finish[0] - 4);
      r.setAttribute('y', minimap.finish[1] - 4);
      r.setAttribute('width', '8');
      r.setAttribute('height', '8');
      r.setAttribute('rx', '1.5');
      r.setAttribute('fill', '#facc15');
      svg.appendChild(r);
    }
    return svg;
  }

  function drawSetupMapPreview(courseSummary) {
    if (!setupMapCanvasEl || !courseSummary?.minimap) return;
    const ctx = setupMapCanvasEl.getContext('2d');
    const w = setupMapCanvasEl.width;
    const h = setupMapCanvasEl.height;
    ctx.clearRect(0, 0, w, h);

    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, courseSummary.skyTop || '#0f172a');
    grad.addColorStop(1, '#040a16');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const padX = (w - h * 0.9) * 0.5;
    const scale = h * 0.9;
    const tx = (px) => padX + (px / 100) * scale;
    const ty = (py) => h * 0.05 + (py / 100) * scale;

    const mm = courseSummary.minimap;
    if (Array.isArray(mm.extra) && mm.extra.length > 0) {
      ctx.strokeStyle = 'rgba(250, 204, 21, 0.55)';
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      mm.extra.forEach((seg) => {
        if (!Array.isArray(seg) || seg.length < 2) return;
        ctx.beginPath();
        ctx.moveTo(tx(seg[0][0]), ty(seg[0][1]));
        ctx.lineTo(tx(seg[1][0]), ty(seg[1][1]));
        ctx.stroke();
      });
    }

    if (Array.isArray(mm.main) && mm.main.length > 1) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.75)';
      ctx.lineWidth = 9;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      mm.main.forEach((p, idx) => {
        if (idx === 0) ctx.moveTo(tx(p[0]), ty(p[1]));
        else ctx.lineTo(tx(p[0]), ty(p[1]));
      });
      ctx.stroke();

      ctx.strokeStyle = courseSummary.accent || '#38bdf8';
      ctx.lineWidth = 4.5;
      ctx.stroke();
    }

    if (Array.isArray(mm.start)) {
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.arc(tx(mm.start[0]), ty(mm.start[1]), 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('Inicio', tx(mm.start[0]) + 8, ty(mm.start[1]) + 3);
    }
    if (Array.isArray(mm.finish)) {
      const fx = tx(mm.finish[0]);
      const fy = ty(mm.finish[1]);
      ctx.fillStyle = '#facc15';
      ctx.fillRect(fx - 5, fy - 5, 10, 10);
      ctx.fillStyle = '#fef08a';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText('Meta', fx + 8, fy + 3);
    }
  }

  function setSetupTab(tabName) {
    activeSetupTab = tabName;
    document.querySelectorAll('.setup-tab').forEach((btn) => {
      const active = btn.getAttribute('data-setup-tab') === tabName;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    if (setupGridCoursesEl) setupGridCoursesEl.hidden = tabName !== 'courses';
    if (setupGridCharactersEl) setupGridCharactersEl.hidden = tabName !== 'characters';
    if (setupGridBoardsEl) setupGridBoardsEl.hidden = tabName !== 'boards';
  }

  document.querySelectorAll('.setup-tab').forEach((btn) => {
    btn.addEventListener('click', () => {
      setSetupTab(btn.getAttribute('data-setup-tab') || 'courses');
    });
  });

  function renderSetupScreen() {
    if (!rosterData || !setupScreenEl) return;
    const teacherCourseKey = window.SBKBridge?.resolveCourseKey?.(window.SBKBridge?.getState()?.activity?.settings?.course) || 'rookie_mountain';
    const selCourse = rosterData.courses.find((c) => c.key === userSelection.courseKey) || rosterData.courses[0];
    const selChar = rosterData.characters.find((c) => c.id === userSelection.characterId) || rosterData.characters[0];
    const selBoard = rosterData.boards.find((b) => b.id === userSelection.boardId) || rosterData.boards[1];

    userSelection.courseKey = selCourse.key;
    userSelection.characterId = selChar.id;
    userSelection.boardId = selBoard.id;

    if (setupPillCourseEl) setupPillCourseEl.textContent = `🗺️ ${selCourse.name}`;
    if (setupPillCharEl) setupPillCharEl.textContent = `🏂 ${selChar.name}`;
    if (setupPillBoardEl) setupPillBoardEl.textContent = `🛹 ${selBoard.name}`;

    if (setupPreviewNameEl) setupPreviewNameEl.textContent = selCourse.name;
    if (setupPreviewTagEl) {
      const stars = '★'.repeat(selCourse.difficultyStars || 1) + '☆'.repeat(Math.max(0, 5 - (selCourse.difficultyStars || 1)));
      setupPreviewTagEl.textContent = `${Math.round(selCourse.lengthMeters)} m · ${stars}`;
    }
    if (setupPreviewDescEl) setupPreviewDescEl.textContent = `${selCourse.subtitle}. Corredor: ${selChar.name} · ${selBoard.name}.`;
    drawSetupMapPreview(selCourse);

    const combinedSpd = Math.min(10, Math.max(2, Math.round((selChar.stats.speed + selBoard.stats.speed) * 0.52)));
    const combinedCtrl = Math.min(10, Math.max(1, Math.round((selChar.stats.control + selBoard.stats.control) * 0.52)));
    const combinedTrk = Math.min(10, Math.max(2, Math.round((selChar.stats.trick + selBoard.stats.trick) * 0.52)));
    if (statBarSpeedEl) statBarSpeedEl.style.width = `${combinedSpd * 10}%`;
    if (statBarControlEl) statBarControlEl.style.width = `${combinedCtrl * 10}%`;
    if (statBarTrickEl) statBarTrickEl.style.width = `${combinedTrk * 10}%`;
    if (statValSpeedEl) statValSpeedEl.textContent = String(combinedSpd);
    if (statValControlEl) statValControlEl.textContent = String(combinedCtrl);
    if (statValTrickEl) statValTrickEl.textContent = String(combinedTrk);

    if (setupGridCoursesEl) {
      setupGridCoursesEl.innerHTML = '';
      rosterData.courses.forEach((course) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `setup-card-item${course.key === selCourse.key ? ' is-selected' : ''}`;
        btn.setAttribute('data-course-key', course.key);

        const top = document.createElement('div');
        top.className = 'setup-item-top';
        const title = document.createElement('span');
        title.className = 'setup-item-title';
        title.textContent = course.name;
        const badge = document.createElement('span');
        const isTeacherPick = course.key === teacherCourseKey;
        badge.className = `setup-item-badge${isTeacherPick ? ' is-teacher' : ''}`;
        badge.textContent = isTeacherPick ? 'Sugerida' : `${Math.round(course.lengthMeters)}m`;
        top.append(title, badge);

        const svg = buildMinimapSvg(course.minimap, course.accent);
        const sub = document.createElement('span');
        sub.className = 'setup-item-sub';
        sub.textContent = course.subtitle;

        btn.append(top, svg, sub);
        btn.addEventListener('click', () => {
          userManualCoursePick = true;
          userSelection.courseKey = course.key;
          renderSetupScreen();
        });
        setupGridCoursesEl.appendChild(btn);
      });
    }

    if (setupGridCharactersEl) {
      setupGridCharactersEl.innerHTML = '';
      rosterData.characters.forEach((ch) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `setup-card-item${ch.id === selChar.id ? ' is-selected' : ''}`;
        btn.setAttribute('data-char-id', String(ch.id));

        const top = document.createElement('div');
        top.className = 'setup-item-top';
        const swRow = document.createElement('div');
        swRow.className = 'setup-swatch-row';
        const portraitUrl = window.__SBK_N64_UI_ICONS__?.portraits?.[ch.id];
        if (portraitUrl) {
          const img = document.createElement('img');
          img.className = 'setup-portrait-thumb';
          img.src = portraitUrl;
          img.alt = ch.name;
          swRow.append(img);
        } else {
          const sw = document.createElement('span');
          sw.className = 'setup-swatch';
          sw.style.background = `linear-gradient(135deg, ${ch.jacket}, ${ch.trim})`;
          swRow.append(sw);
        }
        const title = document.createElement('span');
        title.className = 'setup-item-title';
        title.textContent = ch.name;
        swRow.append(title);

        const badge = document.createElement('span');
        badge.className = 'setup-item-badge';
        badge.textContent = ch.id === 5 ? 'Secreto' : `Vel ${ch.stats.speed}`;
        top.append(swRow, badge);

        const sub = document.createElement('span');
        sub.className = 'setup-item-sub';
        sub.textContent = `${ch.role} (Ctrl ${ch.stats.control} · Truco ${ch.stats.trick})`;

        btn.append(top, sub);
        btn.addEventListener('click', () => {
          userSelection.characterId = ch.id;
          renderSetupScreen();
          webglHandle?.setLoadout?.({ character: ch, board: selBoard });
        });
        setupGridCharactersEl.appendChild(btn);
      });
    }

    if (setupGridBoardsEl) {
      setupGridBoardsEl.innerHTML = '';
      rosterData.boards.forEach((bd) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `setup-card-item${bd.id === selBoard.id ? ' is-selected' : ''}`;
        btn.setAttribute('data-board-id', String(bd.id));

        const top = document.createElement('div');
        top.className = 'setup-item-top';
        const swRow = document.createElement('div');
        swRow.className = 'setup-swatch-row';
        const sw = document.createElement('span');
        sw.className = 'setup-swatch';
        sw.style.background = `linear-gradient(135deg, ${bd.primary}, ${bd.secondary})`;
        const title = document.createElement('span');
        title.className = 'setup-item-title';
        title.textContent = bd.name;
        swRow.append(sw, title);

        const badge = document.createElement('span');
        badge.className = 'setup-item-badge';
        badge.textContent = bd.tag;
        top.append(swRow, badge);

        const sub = document.createElement('span');
        sub.className = 'setup-item-sub';
        sub.textContent = `${bd.desc} (Vel ${bd.stats.speed} · Ctrl ${bd.stats.control})`;

        btn.append(top, sub);
        btn.addEventListener('click', () => {
          userSelection.boardId = bd.id;
          renderSetupScreen();
          webglHandle?.setLoadout?.({ character: selChar, board: bd });
        });
        setupGridBoardsEl.appendChild(btn);
      });
    }
  }

  function openSetupScreen() {
    if (!setupScreenEl || !rosterData) return;
    webglHandle?.setPausedForSetup?.(true);
    guidePanel.hidden = true;
    setupScreenEl.hidden = false;
    setSetupTab(activeSetupTab || 'courses');
    renderSetupScreen();
    syncTouchControlsVisibility();
  }

  async function mountOrStartConfiguredWebgl(startImmediately) {
    if (!rosterData || !webglModule) return;
    const courseKey = userSelection.courseKey || 'rookie_mountain';
    const selChar = rosterData.characters.find((c) => c.id === userSelection.characterId) || rosterData.characters[0];
    const selBoard = rosterData.boards.find((b) => b.id === userSelection.boardId) || rosterData.boards[1];

    if (!webglHandle || mountedCourseKey !== courseKey) {
      const needsDownload = !courseDocCache.has(courseKey);
      if (needsDownload && preloaderEl && startImmediately) {
        preloaderDone = false;
        preloaderEl.hidden = false;
        preloaderEl.setAttribute('aria-busy', 'true');
        setPreloaderProgress(0.25, `Cargando pista ${courseKey}…`, 'Descargando mapa 3D…', '3D WebGL Universal');
      }
      const courseDoc = await loadWebglCourseDoc(courseKey);
      if (webglHandle) {
        webglHandle.destroy?.();
        webglHandle = null;
      }
      mountedCourseKey = courseDoc.key;
      webglHandle = await webglModule.mountSnowboardKidsWebGL({
        canvas: canvasEl,
        bridge: window.SBKBridge,
        session,
        virtualGamepad,
        roster: rosterData,
        courseDoc,
        character: selChar,
        board: selBoard,
        n64Loader: n64AssetLoader,
        n64Layout: n64LayoutData,
        pausedAtSetup: !startImmediately,
        onProgress: (frac, label) => {
          setPreloaderProgress(frac, label, `${courseDoc.name}`, n64AssetLoader ? 'N64 Original · WebGL2' : '3D WebGL Universal');
        },
        onHudUpdate: updateHud,
        onOpenQuiz: openQuizModal,
        onOpenResults: openResultsModal,
      });
      window.SBKBridge.registerEngineController(webglHandle);
      window.SBKBridge.markWasmReady();
      if (preloaderEl && !preloaderEl.hidden) {
        finishPreloader();
      }
    } else {
      webglHandle.setLoadout?.({ character: selChar, board: selBoard });
      if (startImmediately) {
        webglHandle.startRace?.();
      }
    }

    if (startImmediately && setupScreenEl) {
      setupScreenEl.hidden = true;
      if (hasTouchInput) virtualGamepad.ensureConnected();
      syncTouchControlsVisibility();
      canvasEl.focus();
    }
    updateHud();
  }

  btnStartRaceEl?.addEventListener('click', () => {
    void mountOrStartConfiguredWebgl(true);
  });

  window.addEventListener('keydown', (ev) => {
    if (
      activeEngineMode === 'webgl' &&
      setupScreenEl &&
      !setupScreenEl.hidden &&
      !quizDialog.open &&
      !resultsDialog.open &&
      (ev.key === 'Enter' || ev.key === ' ')
    ) {
      ev.preventDefault();
      void mountOrStartConfiguredWebgl(true);
    }
  });

  async function startWebGLMode(reasonText) {
    if (activeEngineMode === 'webgl' && webglHandle) return;
    abortedToWebgl = true;
    activeEngineMode = 'webgl';
    window.__sbkEngineMode = 'webgl';
    statusEl.className = '';
    statusEl.textContent = '';
    shadersEl.hidden = true;
    if (btnSwitchWebglEl) btnSwitchWebglEl.hidden = true;
    if (btnCustomize) btnCustomize.hidden = false;
    if (btnResultsCustomize) btnResultsCustomize.hidden = false;
    if (preloaderTitleEl) preloaderTitleEl.textContent = 'Cargando Snowboard Kids N64…';
    if (preloaderNoteEl) {
      preloaderNoteEl.textContent =
        'Compatible con iPad, iPhone, Android y PC con los gráficos originales de N64. Descargando pistas, personajes y texturas…';
    }
    if (preloaderEl) {
      preloaderDone = false;
      preloaderEl.hidden = false;
      preloaderEl.setAttribute('aria-busy', 'true');
    }
    setPreloaderProgress(
      0.03,
      reasonText || 'Descargando gráficos originales N64…',
      '0.0 / 10.7 MB',
      'N64 Original · WebGL2',
    );
    updateHud();

    try {
      const initialCourseKey =
        window.SBKBridge?.resolveCourseKey?.(window.SBKBridge?.getState()?.activity?.settings?.course) ||
        userSelection.courseKey ||
        'rookie_mountain';
      userSelection.courseKey = initialCourseKey;

      const assets = [
        { key: 'core', url: '/games/snowboard-kids/vendor/three.core.js', expected: 1560000, cacheName: 'sbk-webgl-v4' },
        { key: 'three', url: '/games/snowboard-kids/vendor/three.module.js', expected: 660000, cacheName: 'sbk-webgl-v4' },
        { key: 'decoder', url: '/games/snowboard-kids/n64-rom-decoder.js', expected: 21000, cacheName: 'sbk-webgl-v4' },
        { key: 'builder', url: '/games/snowboard-kids/n64-scene-builder.js', expected: 13000, cacheName: 'sbk-webgl-v4' },
        { key: 'layout', url: '/games/snowboard-kids/n64-rom-layout.json', expected: 9000, cacheName: 'sbk-webgl-v4' },
        { key: 'game', url: '/games/snowboard-kids/webgl-game.js', expected: 74000, cacheName: 'sbk-webgl-v4' },
        { key: 'roster', url: '/games/snowboard-kids/roster-data.json', expected: 28000, cacheName: 'sbk-webgl-v4' },
        { key: 'course', url: `/games/snowboard-kids/courses/${initialCourseKey}.json`, expected: 85000, cacheName: 'sbk-webgl-courses-v2' },
      ];
      const totalExpected = assets.reduce((sum, a) => sum + a.expected, 0) + 8388608;
      let completedBytes = 0;

      for (const item of assets) {
        const buf = await fetchCachedStream(item.url, {
          cacheName: item.cacheName,
          expectedSize: item.expected,
          storeInCache: true,
          onBytes: (loaded, fileTotal) => {
            const cur = completedBytes + loaded;
            const tot = Math.max(cur, totalExpected - item.expected + fileTotal);
            const frac = Math.min(1, cur / Math.max(1, tot));
            setPreloaderProgress(
              0.04 + frac * 0.34,
              'Descargando motor 3D y datos N64…',
              `${formatMb(cur)} / ${formatMb(tot)}`,
              'N64 Original · WebGL2',
            );
          },
        });
        completedBytes += buf.byteLength || item.expected;
        if (item.key === 'roster') {
          rosterData = decodeJsonBuffer(buf);
        } else if (item.key === 'layout') {
          n64LayoutData = decodeJsonBuffer(buf);
        } else if (item.key === 'course') {
          const doc = decodeJsonBuffer(buf);
          courseDocCache.set(initialCourseKey, doc);
        }
      }

      // Obtener y guardar en caché el paquete ROM privado del alumno para decodificar modelos/texturas originales N64
      try {
        const romBuf = await loadPrivateRomBuffer({
          onBytes: (got, fileTot) => {
            const cur = completedBytes + got;
            const tot = Math.max(cur, totalExpected);
            setPreloaderProgress(
              0.38 + Math.min(1, got / Math.max(1, fileTot || 8388608)) * 0.24,
              'Descargando modelos y texturas originales N64…',
              `${formatMb(cur)} / ${formatMb(tot)}`,
              'N64 Original · WebGL2',
            );
          },
        });
        if (romBuf && n64LayoutData) {
          const decoderMod = await import('/games/snowboard-kids/n64-rom-decoder.js');
          n64AssetLoader = new decoderMod.N64AssetLoader(romBuf, n64LayoutData);
        }
      } catch {
        n64AssetLoader = null;
      }

      // Si WebGPU ya había tocado el <canvas>, crear uno limpio para obtener contexto WebGL2/WebGL
      const glProbe = canvasEl.getContext('webgl2') || canvasEl.getContext('webgl');
      if (!glProbe) {
        const fresh = document.createElement('canvas');
        fresh.id = 'canvas';
        fresh.tabIndex = -1;
        fresh.setAttribute('oncontextmenu', 'event.preventDefault()');
        canvasEl.replaceWith(fresh);
        canvasEl = fresh;
        window.Module.canvas = fresh;
        canvasResizeObserver.observe(fresh);
      }

      webglModule = await import('/games/snowboard-kids/webgl-game.js');
      await mountOrStartConfiguredWebgl(false);
      window.Module.gameRunning = true;
      openSetupScreen();
      updateHud();
      finishPreloader();

      // Precarga en segundo plano del resto de las 10 pistas en Cache API para uso sin cortes en iPad/móvil
      void (async () => {
        for (const c of rosterData?.courses || []) {
          if (!courseDocCache.has(c.key)) {
            try {
              await loadWebglCourseDoc(c.key);
            } catch {
              // Ignorar fallos opcionales de fondo
            }
          }
        }
      })();
    } catch (err) {
      failBoot(
        'No se pudo inicializar ningún motor 3D compatible en este navegador (' +
          (err instanceof Error ? err.message : 'WebGL no disponible') +
          ').',
      );
    }
  }

  async function startWasmMode() {
    activeEngineMode = 'wasm';
    window.__sbkEngineMode = 'wasm';
    if (btnSwitchWebglEl) {
      btnSwitchWebglEl.hidden = false;
      btnSwitchWebglEl.onclick = () => {
        void startWebGLMode('Cambiando a modo 3D WebGL universal…');
      };
    }

    try {
      const adapter = await Promise.resolve(navigator.gpu?.requestAdapter?.());
      if (!adapter) {
        await startWebGLMode('Sin adaptador WebGPU; usando modo 3D WebGL universal…');
        return;
      }
      const isSoftwareFallback =
        String(adapter.info?.architecture || '').toLowerCase() === 'swiftshader' ||
        adapter.info?.isFallbackAdapter === true;
      if (isSoftwareFallback) {
        await startWebGLMode('Gráficos por software detectados; usando modo 3D WebGL universal…');
        return;
      }
      if (abortedToWebgl) return;

      setPreloaderProgress(0.03, 'Descargando motor N64 WebGPU y texturas…', '0.0 / 26.2 MB', 'N64 3D · WebGPU');
      const wasmFiles = [
        { key: 'SnowboardKidsRecompiled.wasm', url: '/games/snowboard-kids/wasm/SnowboardKidsRecompiled.wasm', mime: 'application/wasm', expected: 11300000 },
        { key: 'SnowboardKidsRecompiled.data', url: '/games/snowboard-kids/wasm/SnowboardKidsRecompiled.data', mime: 'application/octet-stream', expected: 6410000 },
      ];
      const totalExpected = 11300000 + 6410000 + 8388608;
      let loadedAcc = 0;
      const blobUrls = {};

      for (const wf of wasmFiles) {
        if (abortedToWebgl) return;
        const buf = await fetchCachedStream(wf.url, {
          cacheName: 'sbk-wasm-v2',
          expectedSize: wf.expected,
          storeInCache: true,
          onBytes: (got, fileTot) => {
            if (abortedToWebgl) return;
            const cur = loadedAcc + got;
            setPreloaderProgress(
              0.03 + Math.min(1, cur / totalExpected) * 0.45,
              'Descargando y guardando motor N64 WebAssembly…',
              `${formatMb(cur)} / ${formatMb(totalExpected)}`,
              'N64 3D · WebGPU',
            );
          },
        });
        loadedAcc += buf.byteLength || wf.expected;
        blobUrls[wf.key] = URL.createObjectURL(new Blob([buf], { type: wf.mime }));
      }

      if (abortedToWebgl) return;
      try {
        prefetchedRomBuffer = await loadPrivateRomBuffer({
          onBytes: (got) => {
            if (abortedToWebgl) return;
            const cur = loadedAcc + got;
            setPreloaderProgress(
              0.48 + Math.min(1, got / 8388608) * 0.28,
              'Cargando datos y mundo 3D…',
              `${formatMb(cur)} / ${formatMb(totalExpected)}`,
              'N64 3D · WebGPU',
            );
          },
        });
      } catch {
        prefetchedRomBuffer = null;
      }

      if (abortedToWebgl) return;
      const origLocate = window.Module.locateFile;
      window.Module.locateFile = (p) => blobUrls[p] || origLocate(p);
      setPreloaderProgress(0.78, 'Inicializando WebGPU y shaders N64…', `${formatMb(totalExpected)} listos`, 'N64 3D · WebGPU');

      const script = document.createElement('script');
      script.src = '/games/snowboard-kids/wasm/SnowboardKidsRecompiled.js';
      script.async = true;
      script.onerror = () => {
        if (!abortedToWebgl) void startWebGLMode('Error al cargar WebAssembly; cambiando a modo WebGL…');
      };
      document.body.appendChild(script);
    } catch {
      if (!abortedToWebgl) {
        await startWebGLMode('Activando modo 3D WebGL universal…');
      }
    }
  }

  const onWasmCrashFallback = () => {
    if (activeEngineMode === 'wasm' && !abortedToWebgl && !window.Module?.gameRunning) {
      void startWebGLMode('Cambiando a gráficos originales N64 en WebGL2…');
    }
  };
  window.addEventListener('error', (ev) => {
    const msg = String(ev?.message || '');
    if (/WebAssembly|Out of memory|could not allocate|SharedArrayBuffer|RT64/i.test(msg)) {
      onWasmCrashFallback();
    }
  });
  window.addEventListener('unhandledrejection', (ev) => {
    const msg = String(ev?.reason?.message || ev?.reason || '');
    if (/WebAssembly|Out of memory|could not allocate|WebGPU|GPUAdapter/i.test(msg)) {
      onWasmCrashFallback();
    }
  });

  const canTryWasm =
    urlEnginePref !== 'webgl' &&
    window.crossOriginIsolated &&
    Boolean(navigator.gpu) &&
    (!preferOriginalWebGL || urlEnginePref === 'wasm');

  if (canTryWasm) {
    void startWasmMode();
  } else {
    void startWebGLMode(
      isAppleMobile
        ? 'iPad/iPhone detectado: cargando gráficos originales N64 en WebGL2…'
        : isAndroidMobile
          ? 'Móvil Android detectado: cargando gráficos originales N64 en WebGL2…'
          : urlEnginePref === 'webgl'
            ? 'Iniciando gráficos originales N64 en WebGL2…'
            : 'Cargando gráficos originales N64 en WebGL2 compatible…',
    );
  }
})();
