# Port Nativo de Snowboard Kids N64 (WebAssembly + WebGPU)

La plataforma integra el binario real de Nintendo 64 compilado con `snowboardkids-recomp` + `N64Recomp-browser` (WebAssembly + WebGPU + RT64) y conectado a la actividad educativa **Modo B** en `PAGINA PLATAFORMA ESTUDIANTIL`.

## Arquitectura integrada

1. **Parche nativo en N64 (`games/snowboard-kids-n64/snowboardkids-recomp/patches/edu_quiz.c` y `patches/syms.ld`):**
   - Intercepta el contacto con cajas de disparo (`Z`) e ítem (`B`), pausa la simulación completa de la carrera (`gRaceUpdatePaused = 1`, congelando jugador y bots) y notifica al navegador.
   - Si el alumno acierta la pregunta, otorga el objeto/disparo sorteado; si falla, ejecuta el estado nativo equivalente a no tener monedas (`mode = 4`).
   - Bloquea la finalización en meta mientras `answered < N` (vueltas ilimitadas, hasta 15 reactivos) y activa la secuencia de finalización al cruzar la meta tras responder todas las preguntas.
   - Aplica la dificultad de bots configurada por el docente (`easy`, `normal`, `hard`).
2. **Binario WASM y shaders (`public/games/snowboard-kids/wasm/`):**
   - `SnowboardKidsRecompiled.js`, `SnowboardKidsRecompiled.wasm` y `SnowboardKidsRecompiled.data` compilados en modo `Release`.
   - `games/snowboard-kids-n64/snowboardkids-recomp/src/rt64_shaders.txt` incluye los 30 shaders precompilados (boot, menús y carrera) para evitar tirones iniciales.
3. **Puente web e interfaz (`public/games/snowboard-kids/`):**
   - `sbk-bridge.js`: normaliza las preguntas entrantes (`options` o `answers`), coordina `snowboard-kids:ready` / `snowboard-kids:load` / `snowboard-kids:complete` / `snowboard-kids:saved` / `snowboard-kids:save-error` / `snowboard-kids:close` con `SnowboardKidsFrame.tsx` e invoca `_sbk_edu_configure`, `_sbk_edu_submit_answer` y `_sbk_edu_reset`.
   - `app.js`, `index.html` y `styles.css`: HUD superior, `<dialog>` nativos accesibles sobre WebGPU, controles táctiles para dispositivos móviles y cálculo acotado de puntuación compatible con `buildGameLeaderboard`.
4. **Aislamiento de hilos y WebGPU (`next.config.ts`):**
   - `/games/snowboard-kids/:path*` sirve `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: credentialless`, `Cross-Origin-Resource-Policy: same-origin` y `Document-Isolation-Policy: isolate-and-credentialless` para habilitar `SharedArrayBuffer` y WebGPU incluso dentro del `<iframe sandbox>` de la plataforma.

## Carga privada de ROM y requisitos de navegador

- No se almacena ninguna ROM `.z64` o `.zip` dentro de `public/` ni en Git (`.gitignore` excluye `games/snowboard-kids-n64/`).
- En desarrollo local, `/api/games/snowboard-kids/rom` entrega el archivo desde disco local (`SBK_ROM_PATH` o `games/snowboard-kids-n64/rom/`); en producción/nube (cuando no existe ROM local), genera una URL firmada temporal (`createSignedUrl`) hacia el bucket privado `snowboard-kids-assets` en Supabase Storage solo para sesiones autenticadas.
- Requiere navegador con soporte WebGPU (Chrome/Edge actualizados en Android, Windows o macOS; en Linux desktop Chrome requiere `#enable-vulkan` y `#enable-unsafe-webgpu`).
