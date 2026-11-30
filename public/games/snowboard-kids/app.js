(function () {
  const statusEl = document.getElementById('status');
  const shadersEl = document.getElementById('shaders');
  const gpuEl = document.getElementById('gpu');
  const gpuCloseBtn = document.getElementById('gpu-close');
  const canvasEl = document.getElementById('canvas');

  const hudQuestionsEl = document.getElementById('hud-questions');
  const hudHitsEl = document.getElementById('hud-hits');
  const hudDifficultyEl = document.getElementById('hud-difficulty');
  const hudAssistEl = document.getElementById('hud-assist');
  const hudObjectiveEl = document.getElementById('hud-objective');

  const btnTouchToggle = document.getElementById('btn-touch-toggle');
  const btnGuide = document.getElementById('btn-guide');
  const btnGuideClose = document.getElementById('btn-guide-close');
  const guidePanel = document.getElementById('guide-panel');
  const activityTitleEl = document.getElementById('activity-title');
  const btnExit = document.getElementById('btn-exit');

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
  const btnResultsClose = document.getElementById('btn-results-close');

  const isCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
  let touchOverlayVisible = isCoarsePointer;
  let shaderTimer = null;

  // --- Diagnóstico WebGPU / Aislamiento COOP+COEP ---
  function failBoot(message) {
    statusEl.textContent = message;
    statusEl.className = 'failed';
  }

  if (!window.crossOriginIsolated) {
    failBoot(
      'Esta página requiere aislamiento cross-origin para ejecutar los hilos WebAssembly de N64.\nRecarga una vez o revisa los encabezados COOP/COEP del servidor.',
    );
  } else if (!navigator.gpu) {
    failBoot(
      'Este navegador no soporta WebGPU.\nUsa Google Chrome o Microsoft Edge actualizado (en escritorio o Android) para jugar Snowboard Kids N64 en 3D.',
    );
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
  function shaderProgress(done, count, fraction) {
    if (done >= count) {
      if (shaderTimer) {
        clearTimeout(shaderTimer.show);
        clearInterval(shaderTimer.tick);
      }
      shadersEl.hidden = true;
      shaderTimer = null;
      return;
    }
    if (!shaderTimer) {
      shaderTimer = {
        start: performance.now(),
        show: setTimeout(() => {
          shadersEl.hidden = false;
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
      if (!statusEl.className) {
        statusEl.textContent = '';
      }
      window.SBKBridge?.markWasmReady();
    },
    gameStarted() {
      window.Module.gameRunning = true;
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
      const suffix = err?.message ? ' (' + err.message.replace(/\.$/, '') + ')' : '';
      failBoot('Se detuvieron los gráficos WebGPU' + suffix + '.\nRecarga la página para continuar.');
      const reloadBtn = document.createElement('button');
      reloadBtn.type = 'button';
      reloadBtn.textContent = 'Recargar juego';
      reloadBtn.onclick = () => location.reload();
      statusEl.append(document.createElement('br'), reloadBtn);
    },
    onAbort(reason) {
      const msg = String(reason || '');
      if (msg.includes('No WebGPU adapter')) {
        failBoot(
          'Tu navegador expone WebGPU pero no detectó un adaptador gráfico compatible.\nEn Chrome de Linux habilita Vulkan/WebGPU o usa Chrome/Edge con aceleración por hardware.',
        );
        return;
      }
      failBoot('El emulador se detuvo: ' + reason);
    },
    rt64ShaderProgress: shaderProgress,
    rt64LearnedShaders: learnedShaders,
    rt64ShaderMissed: shaderMissed,
  };

  // Mantener resize del canvas WebGPU sincronizado con el layout o contenedor React
  new ResizeObserver(() => window.dispatchEvent(new Event('resize'))).observe(canvasEl);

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
    const show = touchOverlayVisible && !quizDialog.open && !resultsDialog.open && guidePanel.hidden;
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
    activityTitleEl.textContent = activity?.title || 'Snowboard Kids · Reto N64';
    btnExit.hidden = !bridgeState.isEmbedded;
    saveStatusEl.textContent = bridgeState.saveStatus;
    renderLeaderboard(bridgeState.leaderboard);

    if (!session.inRace) {
      hudObjectiveEl.textContent = window.Module.gameRunning
        ? 'Elige personaje, mapa y tabla para comenzar'
        : 'Iniciando Snowboard Kids N64…';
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
      engineMode: 'wasm',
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

  window.SBKBridge.subscribe(() => {
    updateHud();
  });
  window.SBKBridge.notifyReady();

  // Pre-carga automática de ROM alojada de forma privada en el servidor escolar (sin pedir .z64/.zip al alumno)
  let autoRomInFlight = false;
  window.__sbkRequestAutoRom = async () => {
    if (autoRomInFlight || window.Module?.gameRunning) return;
    autoRomInFlight = true;
    try {
      if (!statusEl.className) {
        statusEl.textContent = 'Preparando Snowboard Kids N64…';
      }
      const res = await fetch('/api/games/snowboard-kids/rom', { credentials: 'same-origin', redirect: 'error' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if (!res.ok || res.redirected) {
        if (!statusEl.className) statusEl.textContent = '';
        return;
      }

      let buf = null;
      if (contentType.includes('application/octet-stream')) {
        buf = await res.arrayBuffer();
      } else if (contentType.includes('application/json')) {
        const payload = await res.json().catch(() => null);
        const signedUrl = typeof payload?.url === 'string' ? payload.url : '';
        if (!/^https?:\/\//i.test(signedUrl)) {
          if (!statusEl.className) statusEl.textContent = '';
          return;
        }
        const romRes = await fetch(signedUrl, { credentials: 'omit', mode: 'cors', redirect: 'error' });
        if (!romRes.ok || romRes.redirected) {
          if (!statusEl.className) statusEl.textContent = '';
          return;
        }
        buf = await romRes.arrayBuffer();
      } else {
        if (!statusEl.className) statusEl.textContent = '';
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
        return;
      }
      const ptr = mod._sbk_auto_rom_alloc(buf.byteLength);
      if (!ptr) {
        if (!statusEl.className) statusEl.textContent = '';
        return;
      }
      mod.HEAPU8.set(new Uint8Array(buf), ptr);
      mod._sbk_auto_rom_commit(ptr, buf.byteLength);
      if (!statusEl.className) statusEl.textContent = '';
    } catch {
      if (!statusEl.className) statusEl.textContent = '';
    } finally {
      autoRomInFlight = false;
    }
  };

  // Cargar ejecutable WASM N64 solo si el navegador tiene aislamiento y adaptador WebGPU real
  if (window.crossOriginIsolated && navigator.gpu) {
    Promise.resolve(navigator.gpu.requestAdapter?.())
      .then((adapter) => {
        if (!adapter) {
          failBoot(
            'Tu navegador expone WebGPU pero no detectó un adaptador gráfico compatible.\nEn Chrome de Linux abre chrome://flags/#enable-vulkan (Vulkan) y chrome://flags/#enable-unsafe-webgpu (Unsafe WebGPU Support), pon ambas en Enabled y cierra todas las ventanas de Chrome antes de volver a abrirlo.',
          );
          return;
        }
        const isSoftwareFallback =
          String(adapter.info?.architecture || '').toLowerCase() === 'swiftshader' ||
          adapter.info?.isFallbackAdapter === true;
        if (isSoftwareFallback) {
          failBoot(
            'WebGPU inició en modo software (SwiftShader), demasiado lento para N64 3D.\nEn Chrome de Linux activa también chrome://flags/#enable-vulkan (Vulkan) además de chrome://flags/#enable-unsafe-webgpu y cierra todas las ventanas de Chrome antes de reabrir.',
          );
          return;
        }
        const script = document.createElement('script');
        script.src = '/games/snowboard-kids/wasm/SnowboardKidsRecompiled.js';
        script.async = true;
        document.body.appendChild(script);
      })
      .catch(() => {
        failBoot(
          'No fue posible inicializar WebGPU en este navegador.\nUsa Chrome o Edge actualizado con aceleración por hardware habilitada.',
        );
      });
  }
})();
