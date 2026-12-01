// Builds Three.js WebGL2 geometry, textures, backdrops, riders, boxes, coins & sprites
// from decoded N64 ROM assets (n64-rom-decoder.js).

import * as THREE from '/games/snowboard-kids/vendor/three.module.js';
import { computeCharacterPoseMatrices } from '/games/snowboard-kids/n64-rom-decoder.js';

const TAU = Math.PI * 2;
const ANGLE_TO_RAD = TAU / 4096;

function srgbChannelToLinear(c) {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function wrapToThree(mode) {
  if (mode & 2) return THREE.ClampToEdgeWrapping;
  if (mode & 1) return THREE.MirroredRepeatWrapping;
  return THREE.RepeatWrapping;
}

/**
 * Converts a decoded N64 { width, height, rgba } bitmap into a WebGL2 DataTexture.
 */
export function rgbaToDataTexture(spr, { flipY = true, filter = THREE.LinearFilter, cms = 2, cmt = 2 } = {}) {
  const tex = new THREE.DataTexture(spr.rgba, spr.width, spr.height, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.flipY = flipY;
  tex.magFilter = filter;
  tex.minFilter = filter;
  tex.wrapS = wrapToThree(cms);
  tex.wrapT = wrapToThree(cmt);
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a decoded N64 sprite to an inline PNG data URL for crisp HUD / roster badges.
 */
export function rgbaToDataUrl(spr) {
  if (!spr) return '';
  const cvs = document.createElement('canvas');
  cvs.width = spr.width;
  cvs.height = spr.height;
  const ctx = cvs.getContext('2d');
  const img = new ImageData(new Uint8ClampedArray(spr.rgba), spr.width, spr.height);
  ctx.putImageData(img, 0, 0);
  return cvs.toDataURL('image/png');
}

function getOrCreateN64Texture(texInfo, texCache, forceWrap = false) {
  if (!texInfo) return null;
  const cacheKey = forceWrap ? `${texInfo.key}:scroll` : texInfo.key;
  if (texCache.has(cacheKey)) return texCache.get(cacheKey);
  const threeTex = rgbaToDataTexture(texInfo, {
    flipY: false,
    filter: THREE.LinearFilter,
    cms: forceWrap ? 0 : texInfo.cms,
    cmt: forceWrap ? 0 : texInfo.cmt,
  });
  texCache.set(cacheKey, threeTex);
  return threeTex;
}

/**
 * Converts decoded F3DEX batches into a Three.js Group using N64 linear-calibrated vertex colors.
 */
export function buildThreeGroupFromN64(decoded, { scale = 1, texCache, fog = true, forceWrap = false } = {}) {
  const group = new THREE.Group();
  if (!decoded || !Array.isArray(decoded.batches)) return group;
  if (scale !== 1) group.scale.setScalar(scale);

  for (const batch of decoded.batches) {
    if (!batch.positions || batch.positions.length === 0) continue;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(batch.positions, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(batch.uvs, 2));

    const vCount = batch.positions.length / 3;
    const rgb = new Float32Array(vCount * 3);
    for (let i = 0; i < vCount; i++) {
      rgb[i * 3] = srgbChannelToLinear(batch.colors[i * 4]);
      rgb[i * 3 + 1] = srgbChannelToLinear(batch.colors[i * 4 + 1]);
      rgb[i * 3 + 2] = srgbChannelToLinear(batch.colors[i * 4 + 2]);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));

    const map = batch.tex ? getOrCreateN64Texture(batch.tex, texCache, forceWrap) : null;
    const mat = new THREE.MeshBasicMaterial({
      map,
      vertexColors: true,
      side: THREE.DoubleSide,
      fog,
      alphaTest: batch.cutout ? 0.35 : 0,
      transparent: batch.translucent,
      depthWrite: !batch.translucent,
    });
    const mesh = new THREE.Mesh(geo, mat);
    if (map && forceWrap) {
      mesh.userData.scrollMap = map;
    }
    group.add(mesh);
  }
  return group;
}

/**
 * Mounts original N64 course terrain, skybox backdrop, scenery, props, and animated textures.
 */
export function buildN64CourseVisuals(scene, n64Loader, layout, courseKey, courseDoc, texCache) {
  const worldScale = layout.worldToWebgl || 0.05;
  const courseAssets = n64Loader.getCourseAssets(courseKey);
  const courseMeta = layout.courses[courseKey];

  const mainGroup = buildThreeGroupFromN64(courseAssets.main, {
    scale: worldScale,
    texCache,
    fog: true,
  });
  scene.add(mainGroup);

  const backdropGroup = new THREE.Group();
  for (const bdDecoded of courseAssets.backdrops) {
    backdropGroup.add(buildThreeGroupFromN64(bdDecoded, { scale: worldScale, texCache, fog: false }));
  }
  scene.add(backdropGroup);

  const scrollMaps = [];
  for (const scDecoded of courseAssets.scrolling || []) {
    const g = buildThreeGroupFromN64(scDecoded, { scale: worldScale, texCache, fog: true, forceWrap: true });
    g.traverse((o) => {
      if (o.userData?.scrollMap) scrollMaps.push(o.userData.scrollMap);
    });
    scene.add(g);
  }

  const animatedProps = [];
  const allPlaced = [...(courseMeta.scenery || []), ...(courseMeta.props || [])];
  for (let i = 0; i < allPlaced.length; i++) {
    const [modelIdx, x, y, z, rot] = allPlaced[i];
    const decoded = courseAssets.sceneryMeshes.get(modelIdx);
    if (!decoded) continue;
    const instance = buildThreeGroupFromN64(decoded, { scale: worldScale, texCache, fog: true });
    instance.position.set(x, y, z);
    instance.rotation.y = rot * ANGLE_TO_RAD;
    scene.add(instance);

    // Subtle faithful animation for Dizzy-Land attractions (carousel/ferris wheel) & penguins
    if (courseKey === 'dizzy_land' && (modelIdx === 13 || modelIdx === 15 || modelIdx === 16)) {
      animatedProps.push((dt) => { instance.rotation.y += dt * 0.55; });
    } else if (courseKey === 'dizzy_land' && modelIdx === 14) {
      animatedProps.push((dt) => { instance.rotation.z += dt * 0.35; });
    } else if (modelIdx === 18) {
      const baseY = y;
      animatedProps.push((_dt, elapsed) => { instance.position.y = baseY + Math.abs(Math.sin(elapsed * 3.2 + i)) * 0.16; });
    }
  }

  return {
    boostPads: [],
    updateBackdrop(cameraPos) {
      backdropGroup.position.copy(cameraPos);
    },
    updateAnimated(dt, elapsed) {
      for (const map of scrollMaps) {
        map.offset.y = (map.offset.y - dt * 0.45) % 1;
      }
      for (const fn of animatedProps) fn(dt, elapsed);
    },
  };
}

/**
 * Builds an articulated 14-joint N64 character + snowboard mesh driven by real *_RACE_ANIMATIONS frames.
 */
export function buildN64RiderVisual(charId, boardId, texIdx, n64Loader, layout, texCache) {
  const charData = n64Loader.getCharacterAssets(charId);
  const boardDecoded = n64Loader.getSnowboardMesh(boardId, texIdx);
  const modelScale = layout.playerModelScale || 0.0125;

  const root = new THREE.Group();
  const leanPivot = new THREE.Group();
  root.add(leanPivot);

  const jointNodes = new Array(14);
  for (let i = 0; i < 14; i++) {
    jointNodes[i] = new THREE.Group();
    leanPivot.add(jointNodes[i]);
  }

  const boardMesh = buildThreeGroupFromN64(boardDecoded, { scale: modelScale, texCache, fog: true });
  jointNodes[0].add(boardMesh);

  for (let p = 0; p < charData.parts.length && p < 13; p++) {
    const partGroup = buildThreeGroupFromN64(charData.parts[p], { scale: modelScale, texCache, fog: true });
    jointNodes[p + 1].add(partGroup);
  }

  const fanGlow = new THREE.Mesh(
    new THREE.TorusGeometry(0.75, 0.07, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.8 }),
  );
  fanGlow.rotation.x = Math.PI / 2;
  fanGlow.position.y = 0.18;
  fanGlow.visible = false;
  leanPivot.add(fanGlow);

  const lockRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.4, 0.07, 8, 20),
    new THREE.MeshBasicMaterial({ color: 0xfef08a }),
  );
  lockRing.position.y = 1.65;
  lockRing.visible = false;
  root.add(lockRing);

  const dropShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.72, 16),
    new THREE.MeshBasicMaterial({ color: 0x0f172a, transparent: true, opacity: 0.28, depthWrite: false }),
  );
  dropShadow.rotation.x = -Math.PI / 2;
  dropShadow.position.y = 0.03;
  root.add(dropShadow);

  const basisMat = new THREE.Matrix4();
  const vX = new THREE.Vector3();
  const vY = new THREE.Vector3();
  const vZ = new THREE.Vector3();
  const materials = [];
  leanPivot.traverse((obj) => {
    if (obj.isMesh && obj !== fanGlow && obj.material) {
      materials.push({ mat: obj.material, baseTransparent: obj.material.transparent, baseOpacity: obj.material.opacity });
    }
  });

  function resolveClipAndFrame(rider, elapsed) {
    const t = Math.max(0, rider.animTime ?? elapsed);
    if (rider.hitMode === 'launch_hit') return { clipIdx: 19, t, loop: false, fps: 22 };
    if (rider.hitMode === 'launch_recover') return { clipIdx: 20, t, loop: false, fps: 24 };
    if (rider.hitMode === 'crash') return { clipIdx: 30, t, loop: false, fps: 24 };
    if (rider.hitMode === 'crash_recover') return { clipIdx: 31, t, loop: false, fps: 24 };
    if (rider.hitMode === 'spinout') return { clipIdx: 14, t, loop: false, fps: 24 };
    if (rider.hitMode === 'stun') return { clipIdx: 15, t, loop: true, fps: 22 };
    if (rider.spinTimer > 0) return { clipIdx: 14, t, loop: true, fps: 22 };

    if (rider.yOffset > 0.22) {
      if (rider.trickClip > 0 && charData.anims[rider.trickClip]?.length) {
        return { clipIdx: rider.trickClip, t, loop: false, fps: 24 };
      }
      return { clipIdx: 5, t, loop: true, fps: 20 };
    }
    if (rider.throwTimer > 0 && charData.anims[34]?.length) {
      return { clipIdx: 34, t, loop: false, fps: 26 };
    }
    if ((rider.tucking || rider.jumpCharge > 0.04) && charData.anims[4]?.length) {
      return { clipIdx: 4, t, loop: false, fps: 24 };
    }
    if (Math.abs(rider.lean) > 0.16) {
      return { clipIdx: rider.lean > 0 ? 3 : 2, t: elapsed, loop: true, fps: 18 };
    }
    return { clipIdx: 1, t: elapsed, loop: true, fps: 18 };
  }

  function updatePose(rider, elapsed) {
    const spec = resolveClipAndFrame(rider, elapsed);
    const fallbackClip =
      spec.clipIdx >= 14 && spec.clipIdx <= 31 && charData.anims[30]?.length
        ? charData.anims[30]
        : charData.anims[1];
    const clip = charData.anims[spec.clipIdx]?.length ? charData.anims[spec.clipIdx] : fallbackClip;
    const rawStep = Math.floor(spec.t * spec.fps + (spec.loop ? rider.index * 3 : 0));
    const frameIdx =
      clip && clip.length > 0
        ? spec.loop
          ? ((rawStep % clip.length) + clip.length) % clip.length
          : Math.min(clip.length - 1, Math.max(0, rawStep))
        : 0;
    const frame = clip?.[frameIdx];
    const pose = computeCharacterPoseMatrices(
      charData.meta.partPositions,
      layout.parentParts,
      frame,
      rider.lean || 0,
    );

    for (let k = 0; k < 14; k++) {
      const m = pose.rotMats[k];
      const t = pose.translations[k];
      const node = jointNodes[k];
      node.position.set(t[0] * modelScale, t[1] * modelScale, t[2] * modelScale);
      vX.set(m[0], m[1], m[2]);
      vY.set(m[3], m[4], m[5]);
      vZ.set(m[6], m[7], m[8]);
      basisMat.makeBasis(vX, vY, vZ);
      node.quaternion.setFromRotationMatrix(basisMat);
    }
  }

  // Apply initial clip pose immediately
  updatePose({ spinTimer: 0, yOffset: 0, lean: 0, index: 0 }, 0);

  return {
    root,
    leanPivot,
    fanGlow,
    lockRing,
    dropShadow,
    updatePose,
    setGhost(active) {
      for (const item of materials) {
        item.mat.transparent = active || item.baseTransparent;
        item.mat.opacity = active ? 0.44 : item.baseOpacity;
      }
    },
    dispose() {
      leanPivot.traverse((obj) => {
        if (obj.isMesh && obj.geometry) obj.geometry.dispose();
      });
    },
  };
}

/**
 * Builds original N64 pickup cubes (Red shot / Blue item) + spinning coin sprite factories.
 */
export function buildN64CollectiblesFactory(n64Loader, layout) {
  const redSideSpr = n64Loader.getEffectSprite(32);
  const blueSideSpr = n64Loader.getEffectSprite(33);
  const lidSpr = n64Loader.getEffectSprite(34);

  const redSideTex = rgbaToDataTexture(redSideSpr, { flipY: true, cms: 2, cmt: 2 });
  const blueSideTex = rgbaToDataTexture(blueSideSpr, { flipY: true, cms: 2, cmt: 2 });
  const lidTex = rgbaToDataTexture(lidSpr, { flipY: true, cms: 2, cmt: 2 });

  const matRedSide = new THREE.MeshBasicMaterial({ map: redSideTex });
  const matBlueSide = new THREE.MeshBasicMaterial({ map: blueSideTex });
  const matLid = new THREE.MeshBasicMaterial({ map: lidTex });

  // N64 top box: side walls + lid + bottom (matches gRacePickupTopVertices scaled for readability)
  const boxGeo = new THREE.BoxGeometry(1.9, 1.9, 1.9);
  const redMats = [matRedSide, matRedSide, matLid, matLid, matRedSide, matRedSide];
  const blueMats = [matBlueSide, matBlueSide, matLid, matLid, matBlueSide, matBlueSide];

  const coinFrames = [];
  for (let i = 4; i <= 9; i++) {
    const spr = n64Loader.getEffectSprite(i);
    if (spr) coinFrames.push(rgbaToDataTexture(spr, { flipY: true, cms: 2, cmt: 2 }));
  }

  // Shot projectiles (RACE_ITEM_SPRITES: 0=slapstick, 1=parachute, 2=freeze, 3=snowman, 4=bomb) & Rock (RACE_EFFECT_SPRITES: 2)
  const shotTextures = {
    1: rgbaToDataTexture(n64Loader.getItemSprite(3), { flipY: true, cms: 2, cmt: 2 }), // Bola/Snowman
    2: rgbaToDataTexture(n64Loader.getItemSprite(4), { flipY: true, cms: 2, cmt: 2 }), // Bomba
    3: rgbaToDataTexture(n64Loader.getItemSprite(0), { flipY: true, cms: 2, cmt: 2 }), // Mano / Slapstick
    4: rgbaToDataTexture(n64Loader.getItemSprite(1), { flipY: true, cms: 2, cmt: 2 }), // Paracaidas
    5: rgbaToDataTexture(n64Loader.getItemSprite(2), { flipY: true, cms: 2, cmt: 2 }), // Cohete/Freeze
  };
  const rockTex = rgbaToDataTexture(n64Loader.getEffectSprite(2), { flipY: true, cms: 2, cmt: 2 });

  return {
    createBoxMesh(variant) {
      return new THREE.Mesh(boxGeo, variant === 0 ? redMats : blueMats);
    },
    createCoinSprite() {
      const mat = new THREE.SpriteMaterial({ map: coinFrames[0], transparent: true, alphaTest: 0.35 });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(1.55, 1.55, 1);
      return sp;
    },
    updateCoinFrames(elapsed) {
      if (coinFrames.length === 0) return null;
      return coinFrames[Math.floor(elapsed * 12) % coinFrames.length];
    },
    createShotSprite(shotType) {
      const tex = shotTextures[shotType] || shotTextures[1];
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, alphaTest: 0.3 }));
      sp.scale.set(2.0, 2.0, 1);
      return sp;
    },
    createRockSprite() {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: rockTex, transparent: true, alphaTest: 0.3 }));
      sp.scale.set(2.1, 2.1, 1);
      return sp;
    },
    getHudIconUrls() {
      const shots = {
        1: rgbaToDataUrl(n64Loader.getUiSprite(14)),
        2: rgbaToDataUrl(n64Loader.getUiSprite(17)),
        3: rgbaToDataUrl(n64Loader.getUiSprite(5)),
        4: rgbaToDataUrl(n64Loader.getUiSprite(8)),
        5: rgbaToDataUrl(n64Loader.getUiSprite(11)),
      };
      const items = {
        1: rgbaToDataUrl(n64Loader.getUiSprite(20)),
        2: rgbaToDataUrl(n64Loader.getUiSprite(21)),
        3: rgbaToDataUrl(n64Loader.getUiSprite(22)),
        4: rgbaToDataUrl(n64Loader.getUiSprite(23)),
        5: rgbaToDataUrl(n64Loader.getUiSprite(24)),
      };
      const portraits = {};
      for (let i = 0; i < 6; i++) {
        portraits[i] = rgbaToDataUrl(n64Loader.getUiSprite(65 + i));
      }
      return { shots, items, portraits };
    },
  };
}
