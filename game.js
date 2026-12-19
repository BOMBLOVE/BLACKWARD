(() => {
  "use strict";

  // =========================================================================
  // 3-STAGE CAMPAIGN STATE & DYNAMIC MAP DATA (loaded from stages.js)
  // =========================================================================
  const STAGES = window.HORROR_STAGES;
  let selectedStartStage = 0;
  let currentStageIndex = 0;
  let currentStage = STAGES[0];

  let MAP_ROWS = currentStage.map;
  let MAP_H = MAP_ROWS.length;
  let MAP_W = MAP_ROWS[0].length;
  let ROOM_LABELS = currentStage.roomLabels;
  let NOTES_DATA = currentStage.notes;

  let campaignElapsedTime = 0;
  let campaignNotesFound = 0;
  let campaignNotesTotal = 0;
  let campaignStagesCleared = 0;

  const CELL_SIZE = 3.5;
  const WALL_H = 3.55;
  const STAND_EYE_H = 1.65;
  const CROUCH_EYE_H = 1.02;
  const PLAYER_RADIUS = 0.4;

  function loadStageConfig(index) {
    currentStageIndex = Math.max(0, Math.min(STAGES.length - 1, index));
    currentStage = STAGES[currentStageIndex];
    MAP_ROWS = currentStage.map;
    MAP_H = MAP_ROWS.length;
    MAP_W = MAP_ROWS[0].length;
    ROOM_LABELS = currentStage.roomLabels;
    NOTES_DATA = currentStage.notes;
  }

  function shuffleArray(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i];
      a[i] = a[j];
      a[j] = tmp;
    }
    return a;
  }

  // =========================================================================
  // DOM REFERENCES
  // =========================================================================
  const container = document.getElementById("game-container");
  const hud = document.getElementById("hud");
  const stageBadgeEl = document.getElementById("stage-badge");
  const objectiveText = document.getElementById("objective-text");
  const fuseCountEl = document.getElementById("fuse-count");
  const fuseTotalEl = document.getElementById("fuse-total");
  const powerStatusEl = document.getElementById("power-status");
  const cardStatusEl = document.getElementById("card-status");
  const noteCountEl = document.getElementById("note-count");
  const noteTotalEl = document.getElementById("note-total");
  const fpsCounterEl = document.getElementById("fps-counter");
  const stanceBadgeEl = document.getElementById("stance-badge");
  const watcherBadgeEl = document.getElementById("watcher-badge");
  const gameoverReasonEl = document.getElementById("gameover-reason");

  const crosshair = document.getElementById("crosshair");
  const interactPrompt = document.getElementById("interact-prompt");
  const toastEl = document.getElementById("toast-message");
  const dangerOverlay = document.getElementById("danger-overlay");
  const staticOverlay = document.getElementById("static-overlay");
  const jumpscareOverlay = document.getElementById("jumpscare-overlay");
  const jumpscareImg = document.getElementById("jumpscare-img");
  const bodycamFrame = document.getElementById("bodycam-frame");
  const recTimeEl = document.getElementById("rec-time");
  const lockerOverlay = document.getElementById("locker-overlay");

  const batteryBar = document.getElementById("battery-bar");
  const batteryPct = document.getElementById("battery-pct");
  const staminaBar = document.getElementById("stamina-bar");
  const staminaPct = document.getElementById("stamina-pct");

  const titleScreen = document.getElementById("title-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const noteModal = document.getElementById("note-modal");
  const noteTitleEl = document.getElementById("note-title");
  const noteIndexEl = document.getElementById("note-index");
  const noteBodyEl = document.getElementById("note-body");
  const mapModal = document.getElementById("map-modal");
  const mapModalTitleEl = document.getElementById("map-modal-title");
  const mapCanvas = document.getElementById("map-canvas");
  const notesListEl = document.getElementById("notes-list");
  const gameoverScreen = document.getElementById("gameover-screen");
  const gameoverStats = document.getElementById("gameover-stats");
  const stageClearScreen = document.getElementById("stage-clear-screen");
  const stageClearSubEl = document.getElementById("stage-clear-sub");
  const stageClearTitleEl = document.getElementById("stage-clear-title");
  const stageClearTextEl = document.getElementById("stage-clear-text");
  const stageClearStatsEl = document.getElementById("stage-clear-stats");
  const victoryScreen = document.getElementById("victory-screen");
  const victoryStoryEl = document.getElementById("victory-story");
  const victoryStats = document.getElementById("victory-stats");

  // =========================================================================
  // ENGINE & GRAPHICS QUALITY STATE
  // =========================================================================
  const audio = new HorrorAudio();

  let scene, camera, renderer, clock;
  let ambientLight, flashlight, flashlightTarget, fillLight, envLight;
  let heldFlashlight = null;
  let dustPoints = null;
  let textures = null;

  let qualityMode = "medium"; // low | medium | high
  let lookSensitivity = 1.0; // 0.3 .. 2.5
  let godMode = false;
  try {
    const params = new URLSearchParams(window.location.search);
    if (params.get("god") === "1") godMode = true;
    const savedQ = localStorage.getItem("blackward_quality");
    if (savedQ === "low" || savedQ === "medium" || savedQ === "high") {
      qualityMode = savedQ;
    }
    const savedSens = parseFloat(localStorage.getItem("blackward_sens"));
    if (!Number.isNaN(savedSens)) {
      lookSensitivity = Math.max(0.3, Math.min(2.5, savedSens));
    }
  } catch (_) { }

  function toggleGodMode(forceState) {
    godMode = typeof forceState === "boolean" ? forceState : !godMode;
    if (godMode) {
      player.stamina = 100;
      player.exhausted = false;
      player.battery = 100;
      enemy.spottedLocker = false;
      enemy.rippingLockerTimer = 0;
    }
    showToast(godMode ? "🛡 無敵モード ON（無敵・スタミナ/電池無限・敵位置表示）" : "無敵モード OFF", 2.8);
  }

  let gameState = "title"; // title | playing | paused | note | map | jumpscare | gameover | victory
  let isPointerLocked = false;

  const player = {
    pos: new THREE.Vector3(),
    eyeY: STAND_EYE_H,
    yaw: Math.PI,
    pitch: 0,
    crouching: false,
    hiding: false,
    currentLocker: null,
    preHidePos: new THREE.Vector3(),
    lockerBaseYaw: 0,
    stamina: 100,
    exhausted: false,
    battery: 100,
    flashlightOn: true,
    bobPhase: 0,
    lastStepSign: 0,
    fuses: 0,
    powerRestored: false,
    hasKeycard: false,
    collectedNotes: [],
    elapsedTime: 0,
  };

  const keys = {};
  let explored = [];

  // Mobile / Touch Controls State
  const touchControlsEl = document.getElementById("touch-controls");
  const touchLookZone = document.getElementById("touch-look-zone");
  const touchJoystick = document.getElementById("touch-joystick");
  const joyKnob = document.getElementById("joy-knob");
  const tbtnInteract = document.getElementById("tbtn-interact");
  const tbtnSprint = document.getElementById("tbtn-sprint");
  const tbtnCrouch = document.getElementById("tbtn-crouch");
  const tbtnLight = document.getElementById("tbtn-light");
  const tbtnMap = document.getElementById("tbtn-map");
  const tbtnPause = document.getElementById("tbtn-pause");

  let isTouchDevice =
    "ontouchstart" in window ||
    (navigator.maxTouchPoints && navigator.maxTouchPoints > 0) ||
    window.matchMedia("(pointer: coarse)").matches;

  const touchState = {
    moveX: 0,
    moveY: 0,
    sprint: false,
    joyId: null,
    lookId: null,
    lastLookX: 0,
    lastLookY: 0,
  };

  function enableTouchMode() {
    isTouchDevice = true;
    document.body.classList.add("is-touch");
    if (gameState === "playing" && touchControlsEl) {
      touchControlsEl.classList.remove("hidden");
    }
  }
  if (isTouchDevice) {
    document.body.classList.add("is-touch");
  }

  // World objects
  let worldGroup = null;
  let worldMaterials = []; // Tracked so quality toggles can toggle bump/specular live!
  let isSoftwareRenderer = false;
  let interactables = [];
  let doors = [];
  let lockers = [];
  let ceilingLamps = [];
  let propColliders = []; // { x, z, r }
  let walkableCells = [];

  let exitDoorObj = null;
  let exitSignMat = null;
  let electronicDoor = null;
  let breakerLedMat = null;

  // Enemy ("Patient 09")
  const enemy = {
    group: null,
    pos: new THREE.Vector3(),
    yaw: 0,
    state: "patrol", // patrol | investigate | chase
    path: [],
    pathTimer: 0,
    targetCell: null,
    lastSeenPos: null,
    alertCooldown: 0,
    animTime: 0,
    stepTimer: 0,
    breathTimer: 2,
    doorPauseTimer: 0,
    sawPlayerHide: false,
    leftArm: null,
    rightArm: null,
    head: null,
    torso: null,
  };

  let heartbeatTimer = 0;
  let creakTimer = 9;
  let whisperTimer = 18;
  let hallucinationTimer = 26;
  let hallucinationMesh = null;
  let hallucinationActive = 0;
  let blackoutTimer = 0;
  let toastTimer = 0;
  let jumpscareTimer = 0;
  let currentInteractable = null;

  // FPS tracking
  let fpsFrames = 0;
  let fpsAccum = 0;

  // =========================================================================
  // HELPERS
  // =========================================================================
  function cellToWorld(gx, gz) {
    return new THREE.Vector3((gx + 0.5) * CELL_SIZE, 0, (gz + 0.5) * CELL_SIZE);
  }

  function worldToCell(x, z) {
    return { gx: Math.floor(x / CELL_SIZE), gz: Math.floor(z / CELL_SIZE) };
  }

  function isWallCell(gx, gz) {
    if (gx < 0 || gz < 0 || gx >= MAP_W || gz >= MAP_H) return true;
    return MAP_ROWS[gz][gx] === "#";
  }

  function isBlockedForPlayer(gx, gz) {
    if (isWallCell(gx, gz)) return true;
    for (const d of doors) {
      if (!d.isOpen && d.gx === gx && d.gz === gz) return true;
    }
    return false;
  }

  function showToast(msg, duration = 3.2) {
    toastEl.textContent = msg;
    toastEl.classList.remove("hidden");
    toastTimer = duration;
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${m}分${String(s).padStart(2, "0")}秒`;
  }

  function formatRecTime(sec) {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = Math.floor(sec % 60);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function computeStereoPan(sourcePos) {
    const dx = sourcePos.x - player.pos.x;
    const dz = sourcePos.z - player.pos.z;
    const len = Math.hypot(dx, dz) || 1;
    // Camera right vector on XZ plane: (cos(yaw), -sin(yaw))
    const rightX = Math.cos(player.yaw);
    const rightZ = -Math.sin(player.yaw);
    return (dx * rightX + dz * rightZ) / len;
  }

  function resolveAABB(pos, radius, minX, maxX, minZ, maxZ) {
    const closestX = Math.max(minX, Math.min(pos.x, maxX));
    const closestZ = Math.max(minZ, Math.min(pos.z, maxZ));
    const distX = pos.x - closestX;
    const distZ = pos.z - closestZ;
    const distSq = distX * distX + distZ * distZ;
    if (distSq < radius * radius) {
      if (distSq < 0.000001) {
        // Center is inside AABB -> push out along shortest axis cleanly
        const dl = Math.abs(pos.x - minX);
        const dr = Math.abs(maxX - pos.x);
        const dt = Math.abs(pos.z - minZ);
        const db = Math.abs(maxZ - pos.z);
        const m = Math.min(dl, dr, dt, db);
        if (m === dl) pos.x = minX - radius;
        else if (m === dr) pos.x = maxX + radius;
        else if (m === dt) pos.z = minZ - radius;
        else pos.z = maxZ + radius;
      } else {
        const dist = Math.sqrt(distSq);
        const overlap = radius - dist;
        pos.x += (distX / dist) * overlap;
        pos.z += (distZ / dist) * overlap;
      }
    }
  }

  function resolveWallCollisionsOnly(pos, radius) {
    const cx = Math.floor(pos.x / CELL_SIZE);
    const cz = Math.floor(pos.z / CELL_SIZE);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const gx = cx + dx;
        const gz = cz + dz;
        if (!isWallCell(gx, gz)) continue;
        resolveAABB(
          pos,
          radius,
          gx * CELL_SIZE,
          (gx + 1) * CELL_SIZE,
          gz * CELL_SIZE,
          (gz + 1) * CELL_SIZE
        );
      }
    }
  }

  function resolveCollision(pos, radius) {
    // 2 passes with props/doors FIRST and solid walls LAST so a prop or door can NEVER push player into a wall!
    for (let pass = 0; pass < 2; pass++) {
      // 1. Static 3D props (beds/tables/carts)
      for (const c of propColliders) {
        const dx = pos.x - c.x;
        const dz = pos.z - c.z;
        const minD = radius + c.r;
        const dSq = dx * dx + dz * dz;
        if (dSq < minD * minD) {
          const d = Math.sqrt(dSq) || 0.001;
          const push = minD - d;
          pos.x += (dx / d) * push;
          pos.z += (dz / d) * push;
        }
      }

      // 2. Thin doorway wall frames & closed door slabs
      for (const d of doors) {
        const halfThick = 0.18;
        const halfCell = CELL_SIZE / 2;
        const halfDoor = 0.62;
        if (d.horizontal) {
          if (!d.isOpen) {
            resolveAABB(pos, radius, d.pos.x - halfCell, d.pos.x + halfCell, d.pos.z - halfThick, d.pos.z + halfThick);
          } else {
            resolveAABB(pos, radius, d.pos.x - halfCell, d.pos.x - halfDoor, d.pos.z - halfThick, d.pos.z + halfThick);
            resolveAABB(pos, radius, d.pos.x + halfDoor, d.pos.x + halfCell, d.pos.z - halfThick, d.pos.z + halfThick);
          }
        } else {
          if (!d.isOpen) {
            resolveAABB(pos, radius, d.pos.x - halfThick, d.pos.x + halfThick, d.pos.z - halfCell, d.pos.z + halfCell);
          } else {
            resolveAABB(pos, radius, d.pos.x - halfThick, d.pos.x + halfThick, d.pos.z - halfCell, d.pos.z - halfDoor);
            resolveAABB(pos, radius, d.pos.x - halfThick, d.pos.x + halfThick, d.pos.z + halfDoor, d.pos.z + halfCell);
          }
        }
      }

      // 3. Solid map walls (#) ALWAYS enforced last!
      resolveWallCollisionsOnly(pos, radius);
    }
  }

  function hasLineOfSight(a, b) {
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const dist = Math.hypot(dx, dz);
    const steps = Math.ceil(dist / 0.4);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const c = worldToCell(a.x + dx * t, a.z + dz * t);
      if (isBlockedForPlayer(c.gx, c.gz)) return false;
    }
    return true;
  }

  function findPathBFS(startCell, endCell) {
    if (startCell.gx === endCell.gx && startCell.gz === endCell.gz) return [];
    const queue = [startCell];
    const visited = new Set([`${startCell.gx},${startCell.gz}`]);
    const parent = new Map();
    const dirs = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ];

    let found = false;
    while (queue.length > 0) {
      const cur = queue.shift();
      if (cur.gx === endCell.gx && cur.gz === endCell.gz) {
        found = true;
        break;
      }
      for (const [dx, dz] of dirs) {
        const nx = cur.gx + dx;
        const nz = cur.gz + dz;
        const key = `${nx},${nz}`;
        if (visited.has(key) || isWallCell(nx, nz)) continue;
        // Monster cannot pass the locked electronic door before power is restored
        if (electronicDoor && !electronicDoor.unlocked && electronicDoor.gx === nx && electronicDoor.gz === nz) {
          continue;
        }
        visited.add(key);
        parent.set(key, cur);
        queue.push({ gx: nx, gz: nz });
      }
    }

    if (!found) return [];
    const path = [];
    let cur = endCell;
    while (cur && !(cur.gx === startCell.gx && cur.gz === startCell.gz)) {
      path.push(cur);
      cur = parent.get(`${cur.gx},${cur.gz}`);
    }
    path.reverse();
    return path;
  }

  // =========================================================================
  // THREE.JS SETUP & QUALITY SETTINGS
  // =========================================================================
  function getRenderScale() {
    if (qualityMode === "low") return 0.52;
    if (qualityMode === "medium") return isSoftwareRenderer ? 0.58 : 0.72;
    return 1.0;
  }

  function resizeRenderer() {
    if (!camera || !renderer) return;
    const scale = getRenderScale();
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(1);
    renderer.setSize(
      Math.max(320, Math.floor(window.innerWidth * scale)),
      Math.max(180, Math.floor(window.innerHeight * scale)),
      false
    );
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
  }

  function applyQualitySettings() {
    if (!renderer) return;
    const isHigh = qualityMode === "high";
    const isLow = qualityMode === "low";

    renderer.shadowMap.enabled = isHigh;
    renderer.toneMapping = isHigh ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    if (flashlight) flashlight.castShadow = isHigh;
    if (fillLight) fillLight.visible = isHigh;
    if (envLight) envLight.visible = isHigh;
    if (dustPoints) dustPoints.visible = !isLow;
    if (heldFlashlight && heldFlashlight.beamCone) {
      heldFlashlight.beamCone.visible = !isLow && player.flashlightOn;
    }

    // Toggle expensive per-pixel bumpMap / specularMap & anisotropy live
    const aniso = isHigh ? Math.min(4, renderer.capabilities.getMaxAnisotropy() || 1) : 1;
    for (const entry of worldMaterials) {
      entry.mat.bumpMap = isHigh ? entry.bumpMap : null;
      entry.mat.specularMap = isHigh ? entry.specularMap : null;
      if (entry.mat.map) {
        entry.mat.map.anisotropy = aniso;
        entry.mat.map.needsUpdate = true;
      }
      entry.mat.needsUpdate = true;
    }

    resizeRenderer();
    try {
      localStorage.setItem("blackward_quality", qualityMode);
    } catch (_) { }
  }

  async function initThree() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x010203);
    scene.fog = new THREE.FogExp2(0x010304, 0.135);

    camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.08, 22);
    scene.add(camera);

    renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: "high-performance",
      stencil: false,
    });
    renderer.shadowMap.type = THREE.BasicShadowMap;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);

    // Detect CPU software WebGL (SwiftShader / llvmpipe) to auto-optimize!
    try {
      const gl = renderer.getContext();
      const dbg = gl.getExtension("WEBGL_debug_renderer_info");
      if (dbg) {
        const gpuName = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || "");
        if (/SwiftShader|llvmpipe|Software|Microsoft Basic Render/i.test(gpuName)) {
          isSoftwareRenderer = true;
        }
      }
    } catch (_) { }

    // Very dim stage ambient (updated per stage in buildWorld)
    ambientLight = new THREE.AmbientLight(0x10161b, 0.42);
    scene.add(ambientLight);

    // 1. Primary LED Flashlight SpotLight (sole active light on Low/Medium -> 3x faster shader!)
    flashlight = new THREE.SpotLight(0xfff5e4, 4.4, 21, Math.PI / 5.2, 0.62, 1.35);
    flashlight.shadow.mapSize.width = 512;
    flashlight.shadow.mapSize.height = 512;
    flashlight.shadow.camera.near = 0.4;
    flashlight.shadow.camera.far = 20;
    scene.add(flashlight);

    flashlightTarget = new THREE.Object3D();
    scene.add(flashlightTarget);
    flashlight.target = flashlightTarget;

    // 2 & 3. Extra fill/env lights (enabled on High quality only)
    fillLight = new THREE.PointLight(0xcfd4cc, 0.42, 4.8, 1.9);
    scene.add(fillLight);

    envLight = new THREE.PointLight(0x9abdb2, 0.8, 9.0, 1.8);
    scene.add(envLight);

    // Load photorealistic textures (anisotropy starts at 1 for max speed)
    textures = await HorrorTextures.loadAllAssets(MAP_W, MAP_H, 1);

    if (window.HORROR_ASSETS && window.HORROR_ASSETS.jumpscare && jumpscareImg) {
      jumpscareImg.src = window.HORROR_ASSETS.jumpscare;
    }

    // Held 3D Flashlight + subtle volumetric light cone
    buildHeldFlashlight();

    // Floating dust motes in the dark air
    buildDustParticles();

    applyQualitySettings();
    clock = new THREE.Clock();

    window.addEventListener("resize", resizeRenderer);
    window.addEventListener("orientationchange", () => {
      setTimeout(resizeRenderer, 150);
      setTimeout(resizeRenderer, 400);
    });
  }

  function buildHeldFlashlight() {
    const group = new THREE.Group();
    const metalMat = new THREE.MeshPhongMaterial({ color: 0x1b1e21, specular: 0x3a3e42, shininess: 35 });
    const gripMat = new THREE.MeshPhongMaterial({ color: 0x111214, shininess: 8 });
    const rimMat = new THREE.MeshPhongMaterial({ color: 0x262a2e, specular: 0x50555a, shininess: 40 });

    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.022, 0.24, 12), gripMat);
    body.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.026, 0.07, 12), metalMat);
    head.rotation.x = Math.PI / 2;
    head.position.z = -0.14;
    const bezel = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.004, 8, 14), rimMat);
    bezel.position.z = -0.175;
    const lens = new THREE.Mesh(
      new THREE.CircleGeometry(0.032, 12),
      new THREE.MeshBasicMaterial({ color: 0xfff0c8 })
    );
    lens.position.z = -0.174;
    lens.rotation.y = Math.PI;

    // Subtle volumetric light cone cutting through dusty air
    const coneGeo = new THREE.ConeGeometry(0.82, 4.4, 16, 1, true);
    coneGeo.translate(0, -2.2, 0);
    coneGeo.rotateX(Math.PI / 2);
    const coneMat = new THREE.MeshBasicMaterial({
      color: 0xdce6dc,
      transparent: true,
      opacity: 0.032,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    const beamCone = new THREE.Mesh(coneGeo, coneMat);
    beamCone.position.z = -0.18;

    group.add(body, head, bezel, lens, beamCone);
    group.position.set(0.24, -0.22, -0.36);
    camera.add(group);
    heldFlashlight = { group, lensMat: lens.material, beamCone };
  }

  function repositionDustParticles() {
    if (!dustPoints) return;
    const attr = dustPoints.geometry.getAttribute("position");
    const arr = attr.array;
    const totalW = MAP_W * CELL_SIZE;
    const totalH = MAP_H * CELL_SIZE;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i] = Math.random() * totalW;
      arr[i + 1] = 0.25 + Math.random() * (WALL_H - 0.5);
      arr[i + 2] = Math.random() * totalH;
    }
    attr.needsUpdate = true;
  }

  function buildDustParticles() {
    const count = 300;
    const positions = new Float32Array(count * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      size: 0.07,
      map: textures.dust,
      transparent: true,
      opacity: 0.36,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    dustPoints = new THREE.Points(geo, mat);
    repositionDustParticles();
    scene.add(dustPoints);
  }

  // =========================================================================
  // BUILD OPTIMIZED 3D HOSPITAL WORLD (InstancedMesh + Randomized Spawns)
  // =========================================================================
  function buildWorld() {
    if (worldGroup) scene.remove(worldGroup);
    worldGroup = new THREE.Group();
    scene.add(worldGroup);

    // Apply current stage atmosphere (fog, ambient light, texture tiling, dust bounds)
    scene.background.setHex(currentStage.fogColor);
    scene.fog.color.setHex(currentStage.fogColor);
    scene.fog.density = currentStage.fogDensity;
    if (ambientLight) {
      ambientLight.color.setHex(currentStage.ambientColor);
      ambientLight.intensity = currentStage.ambientIntensity;
    }
    [textures.floor.map, textures.floor.bumpMap, textures.floor.specularMap].forEach((t) => {
      if (t) {
        t.repeat.set(MAP_W, MAP_H);
        t.needsUpdate = true;
      }
    });
    [textures.ceiling.map, textures.ceiling.bumpMap].forEach((t) => {
      if (t) {
        t.repeat.set(MAP_W, MAP_H);
        t.needsUpdate = true;
      }
    });
    repositionDustParticles();

    worldMaterials = [];
    interactables = [];
    doors = [];
    lockers = [];
    ceilingLamps = [];
    propColliders = [];
    walkableCells = [];
    electronicDoor = null;

    const regMat = (mat, texPack) => {
      worldMaterials.push({
        mat,
        bumpMap: texPack ? texPack.bumpMap : null,
        specularMap: texPack ? texPack.specularMap : null,
      });
      return mat;
    };

    explored = Array.from({ length: MAP_H }, () => Array(MAP_W).fill(false));

    const totalW = MAP_W * CELL_SIZE;
    const totalH = MAP_H * CELL_SIZE;

    // Floor (Photorealistic wet hospital tiles)
    const floorMat = regMat(
      new THREE.MeshPhongMaterial({
        map: textures.floor.map,
        color: currentStage.wallTint || 0xffffff,
        bumpScale: 0.055,
        specular: new THREE.Color(0x707a75),
        shininess: 36,
      }),
      textures.floor
    );
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(totalW, totalH), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(totalW / 2, 0, totalH / 2);
    floor.receiveShadow = true;
    worldGroup.add(floor);

    // Ceiling (Photorealistic stained drop ceiling tiles)
    const ceilMat = regMat(
      new THREE.MeshPhongMaterial({
        map: textures.ceiling.map,
        color: currentStage.wallTint || 0xffffff,
        bumpScale: 0.04,
        shininess: 6,
      }),
      textures.ceiling
    );
    const ceil = new THREE.Mesh(new THREE.PlaneGeometry(totalW, totalH), ceilMat);
    ceil.rotation.x = Math.PI / 2;
    ceil.position.set(totalW / 2, WALL_H, totalH / 2);
    worldGroup.add(ceil);

    // Count walls & corridor cells for InstancedMesh + collect randomized item candidates
    const wallCoords = [];
    const pipeCoords = [];
    const fuseCandidates = [];
    const batteryCandidates = [];

    let noteIdx = 0;

    for (let gz = 0; gz < MAP_H; gz++) {
      for (let gx = 0; gx < MAP_W; gx++) {
        const ch = MAP_ROWS[gz][gx];
        if (ch === "#") {
          wallCoords.push({ gx, gz });
        } else {
          walkableCells.push({ gx, gz });
          if ((gx + gz) % 2 === 0) pipeCoords.push({ gx, gz });

          const wPos = cellToWorld(gx, gz);
          if (ch === "S") {
            player.pos.set(wPos.x, STAND_EYE_H, wPos.z);
            player.yaw = Math.PI;
            player.pitch = 0;
          } else if (ch === "E") {
            createExitDoor(gx, gz);
          } else if (ch === "P") {
            createBreakerPanel(gx, gz);
          } else if (ch === "f" || ch === "F") {
            fuseCandidates.push({ x: wPos.x, z: wPos.z });
          } else if (ch === "C") {
            createKeycardPickup(wPos.x, wPos.z);
          } else if (ch === "H") {
            createLocker(gx, gz);
          } else if (ch === "D") {
            createRoomDoor(gx, gz, false);
          } else if (ch === "X") {
            createRoomDoor(gx, gz, true);
          } else if (ch === "N") {
            createNotePickup(wPos.x, wPos.z, noteIdx++);
          } else if (ch === "b" || ch === "B") {
            batteryCandidates.push({ x: wPos.x, z: wPos.z });
          } else if (ch === "L") {
            createCeilingLamp(wPos.x, wPos.z);
          } else if (ch === "G") {
            createHospitalBed(wPos.x, wPos.z);
          } else if (ch === "M") {
            buildEnemy(wPos.x, wPos.z);
          }
        }
      }
    }

    // Randomized Fuse Placement (picks fusesNeeded from shuffled candidate locations each run!)
    const chosenFuses = shuffleArray(fuseCandidates).slice(0, currentStage.fusesNeeded);
    chosenFuses.forEach((pos, idx) => {
      createFusePickup(pos.x, pos.z, idx);
    });

    // Randomized Battery Placement (picks batteriesCount from shuffled candidate locations!)
    const chosenBatteries = shuffleArray(batteryCandidates).slice(0, currentStage.batteriesCount);
    chosenBatteries.forEach((pos) => {
      createBatteryPickup(pos.x, pos.z);
    });

    // 1 SINGLE InstancedMesh for ALL photorealistic walls
    const wallGeo = new THREE.BoxGeometry(CELL_SIZE, WALL_H, CELL_SIZE);
    const wallMat = regMat(
      new THREE.MeshPhongMaterial({
        map: textures.wall.map,
        color: currentStage.wallTint || 0xffffff,
        bumpScale: 0.08,
        specular: new THREE.Color(0x282e2b),
        shininess: 12,
      }),
      textures.wall
    );
    const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, wallCoords.length);
    wallInst.frustumCulled = false; // CRITICAL: prevent Three.js from hiding all walls when origin leaves view!
    wallInst.castShadow = true;
    wallInst.receiveShadow = true;
    const dummy = new THREE.Object3D();
    wallCoords.forEach(({ gx, gz }, idx) => {
      const p = cellToWorld(gx, gz);
      dummy.position.set(p.x, WALL_H / 2, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      wallInst.setMatrixAt(idx, dummy.matrix);
    });
    wallInst.instanceMatrix.needsUpdate = true;
    worldGroup.add(wallInst);

    // 1 SINGLE InstancedMesh for architectural corridor columns/ribs (breaks boxy look!)
    const pillarPositions = [];
    for (const { gx, gz } of walkableCells) {
      if ((gx + gz) % 3 === 0) {
        const p = cellToWorld(gx, gz);
        if (isWallCell(gx - 1, gz)) pillarPositions.push({ x: p.x - CELL_SIZE / 2 + 0.08, z: p.z });
        else if (isWallCell(gx + 1, gz)) pillarPositions.push({ x: p.x + CELL_SIZE / 2 - 0.08, z: p.z });
      }
    }
    if (pillarPositions.length > 0) {
      const pillarGeo = new THREE.BoxGeometry(0.18, WALL_H, 0.24);
      const pillarMat = new THREE.MeshPhongMaterial({ color: 0x262b29, shininess: 10 });
      const pillarInst = new THREE.InstancedMesh(pillarGeo, pillarMat, pillarPositions.length);
      pillarInst.frustumCulled = false;
      pillarPositions.forEach((pos, idx) => {
        dummy.position.set(pos.x, WALL_H / 2, pos.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        pillarInst.setMatrixAt(idx, dummy.matrix);
      });
      pillarInst.instanceMatrix.needsUpdate = true;
      worldGroup.add(pillarInst);
    }

    // Mounted Japanese hospital ward plaques above key doors (stage-specific)
    (currentStage.plaques || []).forEach((pl) => {
      const p = cellToWorld(pl.gx, pl.gz);
      const signMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.95, 0.34, 0.04),
        new THREE.MeshPhongMaterial({
          map: HorrorTextures.createHospitalSignTexture(pl.title, pl.sub),
          shininess: 12,
        })
      );
      signMesh.position.set(p.x, 2.95, p.z + (pl.dz || 0));
      signMesh.rotation.y = pl.rotY || 0;
      worldGroup.add(signMesh);
    });

    // Hallucination apparition mesh (matches current stage's enemy!)
    const hallTexSet = textures.getEnemyTextureSet(currentStage.enemyType || "patient09");
    const hallMat = new THREE.MeshBasicMaterial({
      map: hallTexSet.entity,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    hallucinationMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 2.35), hallMat);
    hallucinationMesh.visible = false;
    worldGroup.add(hallucinationMesh);

    // 1 SINGLE InstancedMesh for industrial ceiling pipes (realistic depth!)
    const pipeGeo = new THREE.CylinderGeometry(0.055, 0.055, CELL_SIZE, 6);
    const pipeMat = new THREE.MeshPhongMaterial({ color: 0x2b3033, specular: 0x555555, shininess: 28 });
    const pipeInst = new THREE.InstancedMesh(pipeGeo, pipeMat, pipeCoords.length);
    pipeInst.frustumCulled = false;
    pipeCoords.forEach(({ gx, gz }, idx) => {
      const p = cellToWorld(gx, gz);
      dummy.position.set(p.x + 0.65, WALL_H - 0.14, p.z);
      dummy.rotation.set(Math.PI / 2, 0, (gx % 2 === 0) ? 0 : Math.PI / 2);
      dummy.updateMatrix();
      pipeInst.setMatrixAt(idx, dummy.matrix);
    });
    pipeInst.instanceMatrix.needsUpdate = true;
    worldGroup.add(pipeInst);

    // Photorealistic wet & coagulated blood splatter decals on floor (stage-specific)
    const bloodMat = new THREE.MeshPhongMaterial({
      map: textures.bloodDecal,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      specular: new THREE.Color(0x6b1414), // Wet blood catches flashlight sheen!
      shininess: 85,
    });
    (currentStage.bloodSpots || []).forEach((b) => {
      const p = cellToWorld(b.gx, b.gz);
      const decal = new THREE.Mesh(new THREE.PlaneGeometry(b.size, b.size), bloodMat);
      decal.rotation.x = -Math.PI / 2;
      decal.rotation.z = b.rot;
      decal.position.set(p.x + b.ox, 0.012, p.z + b.oz);
      worldGroup.add(decal);
    });

    // Apply current quality settings to freshly created materials
    applyQualitySettings();
  }

  function createExitDoor(gx, gz) {
    const wPos = cellToWorld(gx, gz);
    const doorX = gx * CELL_SIZE + 0.09;
    const group = new THREE.Group();
    group.position.set(doorX, 0, wPos.z);

    const doorMat = new THREE.MeshPhongMaterial({
      map: textures.door.map,
      specular: 0x444444,
      shininess: 22,
    });
    const doorMesh = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.44, 1.36), doorMat);
    doorMesh.position.set(0, 1.22, 0);
    group.add(doorMesh);

    const frameMat = new THREE.MeshPhongMaterial({ color: 0x1d2123, shininess: 22 });
    const fL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 0.08), frameMat);
    fL.position.set(0, 1.24, -0.71);
    const fR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 2.48, 0.08), frameMat);
    fR.position.set(0, 1.24, 0.71);
    const fTop = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.09, 1.5), frameMat);
    fTop.position.set(0, 2.48, 0);
    group.add(fL, fR, fTop);

    exitSignMat = new THREE.MeshBasicMaterial({ map: HorrorTextures.createExitSignTexture("off") });
    const sign = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.34, 0.92), exitSignMat);
    sign.position.set(0.08, 2.86, 0);
    group.add(sign);

    worldGroup.add(group);

    exitDoorObj = {
      type: "exit",
      mesh: group,
      pos: new THREE.Vector3(doorX + 0.4, 1.35, wPos.z),
      label: "[E] 非常口（電源OFF・カードキー必要）",
      collected: false,
    };
    interactables.push(exitDoorObj);
  }

  function createBreakerPanel(gx, gz) {
    const wPos = cellToWorld(gx, gz);
    // Mount on North wall of (gx, gz)
    const zPos = gz * CELL_SIZE + 0.14;
    const group = new THREE.Group();
    group.position.set(wPos.x, 1.48, zPos);

    const sideMat = new THREE.MeshPhongMaterial({
      map: textures.rustedMetal,
      specular: 0x555555,
      shininess: 28,
    });
    const frontMat = new THREE.MeshPhongMaterial({
      map: textures.breakerPanel,
      specular: 0x626b6e,
      shininess: 32,
    });

    // Main steel cabinet with crisp high-detail electrical front panel
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.96, 1.16, 0.22),
      [sideMat, sideMat, sideMat, sideMat, frontMat, sideMat]
    );
    // Mounting flange behind box
    const flange = new THREE.Mesh(
      new THREE.BoxGeometry(1.04, 1.24, 0.04),
      new THREE.MeshPhongMaterial({ color: 0x1a1e20, shininess: 18 })
    );
    flange.position.z = -0.1;

    // Brushed steel conduit pipes running cleanly up to ceiling
    const pipeMat = new THREE.MeshPhongMaterial({ map: textures.brushedSteel, specular: 0x777777, shininess: 40 });
    const pipeGeo = new THREE.CylinderGeometry(0.03, 0.03, WALL_H - 2.0, 10);
    [-0.26, 0, 0.26].forEach((px) => {
      const p = new THREE.Mesh(pipeGeo, pipeMat);
      p.position.set(px, 0.58 + (WALL_H - 2.0) / 2, -0.02);
      group.add(p);
    });

    // Heavy red T-handle main breaker lever (right side)
    const leverPivot = new THREE.Group();
    leverPivot.position.set(0.26, -0.06, 0.12);
    const stalk = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.26, 8), pipeMat);
    stalk.position.y = -0.1;
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.2, 10),
      new THREE.MeshPhongMaterial({ color: 0xa61e1e, specular: 0x552222, shininess: 38 })
    );
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0, -0.22, 0.04);
    leverPivot.add(stalk, handle);

    // Status LED bezel + glowing indicator
    const ledBezel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.05, 0.04, 12),
      new THREE.MeshPhongMaterial({ color: 0x1b1e20, shininess: 30 })
    );
    ledBezel.rotation.x = Math.PI / 2;
    ledBezel.position.set(0.26, 0.12, 0.12);
    breakerLedMat = new THREE.MeshBasicMaterial({ color: 0xff2828 });
    const led = new THREE.Mesh(new THREE.SphereGeometry(0.032, 10, 10), breakerLedMat);
    led.position.set(0.26, 0.12, 0.14);

    group.add(box, flange, leverPivot, ledBezel, led);
    worldGroup.add(group);

    interactables.push({
      type: "breaker",
      mesh: group,
      lever: leverPivot,
      pos: new THREE.Vector3(wPos.x, 1.48, zPos + 0.28),
      label: `[E] 配電盤を調べる（ヒューズ 0/${currentStage.fusesNeeded}）`,
      collected: false,
    });
  }

  function createFusePickup(x, z, idx) {
    // Detailed high-voltage glass fuse with visible inner copper filament & brass caps
    const group = new THREE.Group();
    group.position.set(x, 0.94, z);

    const glass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.046, 0.046, 0.24, 14),
      new THREE.MeshPhongMaterial({
        color: 0xdceeff,
        transparent: true,
        opacity: 0.45,
        specular: 0xffffff,
        shininess: 90,
      })
    );
    glass.rotation.z = Math.PI / 2;
    const filament = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.014, 0.22, 8),
      new THREE.MeshPhongMaterial({ color: 0xffb830, emissive: 0x804c05, shininess: 80 })
    );
    filament.rotation.z = Math.PI / 2;
    const capMat = new THREE.MeshPhongMaterial({ color: 0xd6b55c, specular: 0xfff0b0, shininess: 85 });
    const cap1 = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.06, 14), capMat);
    cap1.rotation.z = Math.PI / 2;
    cap1.position.x = -0.14;
    const cap2 = cap1.clone();
    cap2.position.x = 0.14;
    group.add(glass, filament, cap1, cap2);

    // Clean brushed stainless-steel 2-tier surgical hospital trolley with raised tray rims & props
    const cart = new THREE.Group();
    cart.position.set(x, 0, z);
    const steelMat = new THREE.MeshPhongMaterial({
      map: textures.brushedSteel,
      specular: 0x9aa4a8,
      shininess: 52,
    });
    const darkRubber = new THREE.MeshPhongMaterial({ color: 0x15171a, shininess: 12 });

    const buildTray = (ty) => {
      const tray = new THREE.Group();
      tray.position.y = ty;
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.03, 0.56), steelMat);
      const lipF = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.055, 0.02), steelMat);
      lipF.position.set(0, 0.025, 0.28);
      const lipB = lipF.clone();
      lipB.position.z = -0.28;
      const lipL = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.055, 0.56), steelMat);
      lipL.position.set(-0.43, 0.025, 0);
      const lipR = lipL.clone();
      lipR.position.x = 0.43;
      tray.add(base, lipF, lipB, lipL, lipR);
      return tray;
    };
    cart.add(buildTray(0.8), buildTray(0.28));

    // 4 smooth tubular chrome legs + caster wheels
    const legGeo = new THREE.CylinderGeometry(0.017, 0.017, 0.8, 10);
    const wheelGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.026, 12);
    [[-0.4, -0.25], [0.4, -0.25], [-0.4, 0.25], [0.4, 0.25]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, steelMat);
      leg.position.set(lx, 0.45, lz);
      const wheel = new THREE.Mesh(wheelGeo, darkRubber);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(lx, 0.042, lz);
      cart.add(leg, wheel);
    });
    // Curved push handles on both ends
    [-0.44, 0.44].forEach((hx) => {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.52, 8), steelMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(hx, 0.9, 0);
      cart.add(bar);
    });

    // Small amber medicine bottles & surgical steel dish on lower shelf
    const bottleMat = new THREE.MeshPhongMaterial({ color: 0x5c3416, specular: 0xaa7744, shininess: 70 });
    [[-0.22, 0.08, 0.13], [-0.12, -0.05, 0.1]].forEach(([bx, bz, bh]) => {
      const btl = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.03, bh, 10), bottleMat);
      btl.position.set(bx, 0.3 + bh / 2, bz);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.022, 8), darkRubber);
      cap.position.set(bx, 0.3 + bh + 0.01, bz);
      cart.add(btl, cap);
    });
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.08, 0.035, 14), steelMat);
    dish.scale.set(1.2, 1, 0.7);
    dish.position.set(0.18, 0.315, 0.02);
    cart.add(dish);

    worldGroup.add(cart);
    propColliders.push({ x, z, r: 0.48 });

    worldGroup.add(group);
    interactables.push({
      type: "fuse",
      mesh: group,
      pos: new THREE.Vector3(x, 0.94, z),
      label: `[E] 高圧ヒューズ #${idx + 1} を拾う`,
      collected: false,
    });
  }

  function createKeycardPickup(x, z) {
    // Detailed Director's executive desk with green leather blotter, lamp, files & swivel chair
    const desk = new THREE.Group();
    desk.position.set(x, 0, z);
    const woodMat = new THREE.MeshPhongMaterial({
      map: textures.agedWood,
      specular: 0x453425,
      shininess: 22,
    });
    const topMat = new THREE.MeshPhongMaterial({
      map: textures.deskTop,
      specular: 0x3b3528,
      shininess: 26,
    });
    const brassMat = new THREE.MeshPhongMaterial({ color: 0xa68d4b, specular: 0xffe699, shininess: 70 });

    const desktop = new THREE.Mesh(
      new THREE.BoxGeometry(1.6, 0.065, 0.82),
      [woodMat, woodMat, topMat, woodMat, woodMat, woodMat]
    );
    desktop.position.y = 0.76;

    // Left & right drawer pedestals with recessed panel trim & brass pulls
    [-0.53, 0.53].forEach((px) => {
      const ped = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.72, 0.74), woodMat);
      ped.position.set(px, 0.36, 0);
      desk.add(ped);
      [0.18, 0.39, 0.59].forEach((py) => {
        const face = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.16, 0.02), woodMat);
        face.position.set(px, py, 0.375);
        const pull = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.022, 0.03), brassMat);
        pull.position.set(px, py, 0.395);
        desk.add(face, pull);
      });
    });
    const backModesty = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.56, 0.05), woodMat);
    backModesty.position.set(0, 0.44, -0.33);
    desk.add(desktop, backModesty);

    // Classic vintage banker's desk lamp (brass stand + dark emerald shade)
    const lamp = new THREE.Group();
    lamp.position.set(0.55, 0.795, -0.18);
    const lBase = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.095, 0.03, 14), brassMat);
    const lStem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.32, 8), brassMat);
    lStem.position.y = 0.16;
    const lShade = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.075, 0.22, 12),
      new THREE.MeshPhongMaterial({ color: 0x164a2e, specular: 0x66aa80, shininess: 65 })
    );
    lShade.rotation.z = Math.PI / 2;
    lShade.position.set(0, 0.32, 0.03);
    lamp.add(lBase, lStem, lShade);
    desk.add(lamp);

    // Stack of medical charts + porcelain mug
    const folderMat = new THREE.MeshPhongMaterial({ color: 0x998766, shininess: 6 });
    [0, 0.022, 0.044].forEach((fy, idx) => {
      const f = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.018, 0.35), folderMat);
      f.position.set(-0.52, 0.805 + fy, 0.04);
      f.rotation.y = 0.18 + idx * 0.12;
      desk.add(f);
    });
    const mug = new THREE.Mesh(
      new THREE.CylinderGeometry(0.042, 0.038, 0.095, 12),
      new THREE.MeshPhongMaterial({ color: 0xc9c2b4, specular: 0xffffff, shininess: 50 })
    );
    mug.position.set(0.36, 0.84, 0.14);
    desk.add(mug);

    // Executive dark-leather office chair tucked behind desk
    const chair = new THREE.Group();
    chair.position.set(0.05, 0, -0.68);
    chair.rotation.y = 0.22;
    const leatherMat = new THREE.MeshPhongMaterial({ color: 0x221b18, specular: 0x4a3d36, shininess: 32 });
    const chromeMat = new THREE.MeshPhongMaterial({ map: textures.brushedSteel, specular: 0xaaaaaa, shininess: 60 });
    const cPost = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.032, 0.42, 10), chromeMat);
    cPost.position.y = 0.24;
    const cBase1 = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.035, 0.045), chromeMat);
    cBase1.position.y = 0.05;
    const cBase2 = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.035, 0.54), chromeMat);
    cBase2.position.y = 0.05;
    const cSeat = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.08, 0.48), leatherMat);
    cSeat.position.y = 0.46;
    const cBack = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.62, 0.08), leatherMat);
    cBack.position.set(0, 0.78, -0.22);
    cBack.rotation.x = -0.1;
    chair.add(cPost, cBase1, cBase2, cSeat, cBack);
    desk.add(chair);

    worldGroup.add(desk);
    propColliders.push({ x, z, r: 0.66 });

    // Printed Security Master Keycard
    const group = new THREE.Group();
    group.position.set(x, 0.86, z);
    const cardMat = new THREE.MeshPhongMaterial({
      map: textures.keycard,
      emissive: new THREE.Color(0x0d2833),
      specular: 0x99e0ff,
      shininess: 85,
    });
    const card = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.012, 0.15), cardMat);
    group.add(card);
    worldGroup.add(group);

    interactables.push({
      type: "keycard",
      mesh: group,
      pos: new THREE.Vector3(x, 0.88, z),
      label: "[E] 非常口マスターカードキーを拾う",
      collected: false,
    });
  }

  function createNotePickup(x, z, idx) {
    // Detailed hospital bedside wooden cabinet (drawer + lower compartment + trim)
    const stand = new THREE.Group();
    stand.position.set(x, 0, z);
    const woodMat = new THREE.MeshPhongMaterial({ map: textures.agedWood, specular: 0x3b2c20, shininess: 16 });
    const pullMat = new THREE.MeshPhongMaterial({ color: 0x8d8266, specular: 0xdddddd, shininess: 55 });

    const top = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.045, 0.62), woodMat);
    top.position.y = 0.76;
    const upperBox = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.24, 0.56), woodMat);
    upperBox.position.y = 0.62;
    const drawerFace = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.17, 0.025), woodMat);
    drawerFace.position.set(0, 0.62, 0.285);
    const drawerPull = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.022, 0.03), pullMat);
    drawerPull.position.set(0, 0.62, 0.305);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.035, 0.52), woodMat);
    shelf.position.y = 0.22;
    stand.add(top, upperBox, drawerFace, drawerPull, shelf);

    const legGeo = new THREE.BoxGeometry(0.05, 0.74, 0.05);
    [[-0.27, -0.24], [0.27, -0.24], [-0.27, 0.24], [0.27, 0.24]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, woodMat);
      leg.position.set(lx, 0.37, lz);
      stand.add(leg);
    });

    worldGroup.add(stand);
    propColliders.push({ x, z, r: 0.4 });

    // Handwritten stained medical note sheet
    const group = new THREE.Group();
    group.position.set(x, 0.79, z);
    const paperMat = new THREE.MeshPhongMaterial({
      map: textures.notePaper,
      emissive: new THREE.Color(0x1f1b14),
      shininess: 6,
    });
    const paper = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.01, 0.38), paperMat);
    paper.rotation.y = (Math.random() - 0.5) * 0.7;
    group.add(paper);
    worldGroup.add(group);

    const noteData = NOTES_DATA[idx % NOTES_DATA.length];
    interactables.push({
      type: "note",
      mesh: group,
      pos: new THREE.Vector3(x, 0.84, z),
      label: `[E] メモを読む「${noteData.title}」`,
      data: { ...noteData, index: idx + 1 },
      collected: false,
    });
  }

  function createBatteryPickup(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0.14, z);

    const body = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.21, 14),
      new THREE.MeshPhongMaterial({
        map: textures.battery,
        emissive: new THREE.Color(0x1a1408),
        specular: 0x888888,
        shininess: 55,
      })
    );
    body.rotation.z = Math.PI / 2;
    const cap = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.026, 0.026, 12),
      new THREE.MeshPhongMaterial({ color: 0xe2c76d, specular: 0xffffff, shininess: 85 })
    );
    cap.rotation.z = Math.PI / 2;
    cap.position.x = 0.115;
    group.add(body, cap);
    worldGroup.add(group);

    interactables.push({
      type: "battery",
      mesh: group,
      pos: new THREE.Vector3(x, 0.22, z),
      label: "[E] 乾電池を拾う（ライト+45%）",
      collected: false,
    });
  }

  function createHospitalBed(x, z) {
    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const enamelMat = new THREE.MeshPhongMaterial({
      map: textures.brushedSteel,
      color: 0xbec7c4,
      specular: 0x889496,
      shininess: 48,
    });
    const chromeMat = new THREE.MeshPhongMaterial({
      map: textures.brushedSteel,
      specular: 0xcccccc,
      shininess: 68,
    });
    const wheelMat = new THREE.MeshPhongMaterial({ color: 0x121315, shininess: 10 });
    const mattressMat = new THREE.MeshPhongMaterial({
      map: textures.mattress,
      shininess: 6,
    });
    const blanketMat = new THREE.MeshPhongMaterial({
      map: textures.mattress,
      color: 0x5c6e66, // Aged institutional hospital blanket teal-gray
      shininess: 4,
    });

    // Base steel bed deck + undercarriage crossbars + 4 legs with rubber casters
    const deck = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.075, 2.02), enamelMat);
    deck.position.y = 0.52;
    const underBar = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.04, 1.55), enamelMat);
    underBar.position.y = 0.26;
    group.add(deck, underBar);

    const legGeo = new THREE.CylinderGeometry(0.024, 0.024, 0.48, 10);
    const wheelGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.032, 12);
    [[-0.48, -0.96], [0.48, -0.96], [-0.48, 0.96], [0.48, 0.96]].forEach(([lx, lz]) => {
      const leg = new THREE.Mesh(legGeo, enamelMat);
      leg.position.set(lx, 0.29, lz);
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(lx, 0.055, lz);
      group.add(leg, wheel);
    });

    // Tubular barred headboard & footboard with curved corner elbows
    const buildEndRail = (zPos, height) => {
      const postGeo = new THREE.CylinderGeometry(0.024, 0.024, height, 10);
      const postL = new THREE.Mesh(postGeo, enamelMat);
      postL.position.set(-0.48, 0.52 + height / 2, zPos);
      const postR = new THREE.Mesh(postGeo, enamelMat);
      postR.position.set(0.48, 0.52 + height / 2, zPos);
      const topBar = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.96, 10), enamelMat);
      topBar.rotation.z = Math.PI / 2;
      topBar.position.set(0, 0.52 + height, zPos);
      const cornerGeo = new THREE.SphereGeometry(0.025, 8, 8);
      const cL = new THREE.Mesh(cornerGeo, enamelMat);
      cL.position.set(-0.48, 0.52 + height, zPos);
      const cR = new THREE.Mesh(cornerGeo, enamelMat);
      cR.position.set(0.48, 0.52 + height, zPos);
      group.add(postL, postR, topBar, cL, cR);

      const barGeo = new THREE.CylinderGeometry(0.012, 0.012, height - 0.04, 8);
      [-0.32, -0.16, 0, 0.16, 0.32].forEach((bx) => {
        const bar = new THREE.Mesh(barGeo, chromeMat);
        bar.position.set(bx, 0.52 + height / 2, zPos);
        group.add(bar);
      });
    };
    buildEndRail(-0.98, 0.68);
    buildEndRail(0.98, 0.44);

    // Chrome side safety rail with double horizontal bars
    [0.78, 0.92].forEach((ry) => {
      const sBar = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 1.18, 8), chromeMat);
      sBar.rotation.x = Math.PI / 2;
      sBar.position.set(-0.53, ry, -0.16);
      group.add(sBar);
    });
    [-0.68, -0.16, 0.36].forEach((sz) => {
      const strut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 8), chromeMat);
      strut.position.set(-0.53, 0.72, sz);
      group.add(strut);
    });

    // Soft rounded-edge stained mattress (core + rounded side bolsters)
    const mattress = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.19, 1.88), mattressMat);
    mattress.position.y = 0.655;
    const edgeGeo = new THREE.CylinderGeometry(0.095, 0.095, 1.88, 10);
    const edgeL = new THREE.Mesh(edgeGeo, mattressMat);
    edgeL.rotation.x = Math.PI / 2;
    edgeL.position.set(-0.46, 0.655, 0);
    const edgeR = edgeL.clone();
    edgeR.position.x = 0.46;
    group.add(mattress, edgeL, edgeR);

    // Draped blanket wrapping smoothly over top and hanging down both sides
    const blanketTop = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.045, 1.05), blanketMat);
    blanketTop.position.set(0, 0.765, 0.36);
    const blanketSideL = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.3, 1.04), blanketMat);
    blanketSideL.position.set(-0.515, 0.62, 0.36);
    blanketSideL.rotation.z = 0.06;
    const blanketSideR = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.32, 1.04), blanketMat);
    blanketSideR.position.set(0.515, 0.61, 0.36);
    blanketSideR.rotation.z = -0.06;
    group.add(blanketTop, blanketSideL, blanketSideR);

    // Plump rounded pillow (squashed sphere -> zero blocky corners!)
    const pillow = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), mattressMat);
    pillow.scale.set(1.05, 0.28, 0.62);
    pillow.position.set(-0.03, 0.81, -0.66);
    pillow.rotation.set(0.14, 0.12, -0.04);
    group.add(pillow);

    // Detailed stainless IV drip stand with 4-spoke wheeled base, hooks & translucent saline bottle
    const iv = new THREE.Group();
    iv.position.set(0.74, 0, -0.58);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 2.02, 10), chromeMat);
    pole.position.y = 1.06;
    const base1 = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.028, 0.036), chromeMat);
    base1.position.y = 0.07;
    const base2 = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.028, 0.46), chromeMat);
    base2.position.y = 0.07;
    const hookBar = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.34, 8), chromeMat);
    hookBar.rotation.z = Math.PI / 2;
    hookBar.position.y = 2.06;

    // Hanging saline bottle + drip chamber + thin IV tube
    const bottle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.055, 0.055, 0.2, 12),
      new THREE.MeshPhongMaterial({
        color: 0xcbe3dc,
        transparent: true,
        opacity: 0.58,
        specular: 0xffffff,
        shininess: 80,
      })
    );
    bottle.position.set(-0.13, 1.9, 0);
    const tube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.005, 0.005, 0.92, 6),
      new THREE.MeshPhongMaterial({ color: 0xbcc4c0, transparent: true, opacity: 0.7 })
    );
    tube.position.set(-0.13, 1.35, 0.04);
    tube.rotation.z = -0.1;
    iv.add(pole, base1, base2, hookBar, bottle, tube);
    group.add(iv);

    worldGroup.add(group);
    propColliders.push({ x, z, r: 0.78 });
  }

  function createLocker(gx, gz) {
    const wPos = cellToWorld(gx, gz);
    // Find adjacent wall so locker snaps neatly against it facing outward
    let wallDir = { dx: 0, dz: -1, rotY: 0 }; // default: north wall, face south (+Z)
    if (isWallCell(gx - 1, gz)) wallDir = { dx: -1, dz: 0, rotY: Math.PI / 2 }; // west wall -> face +X
    else if (isWallCell(gx + 1, gz)) wallDir = { dx: 1, dz: 0, rotY: -Math.PI / 2 }; // east wall -> face -X
    else if (isWallCell(gx, gz - 1)) wallDir = { dx: 0, dz: -1, rotY: 0 }; // north wall -> face +Z
    else if (isWallCell(gx, gz + 1)) wallDir = { dx: 0, dz: 1, rotY: Math.PI }; // south wall -> face -Z

    const offset = CELL_SIZE / 2 - 0.38;
    const lx = wPos.x + wallDir.dx * offset;
    const lz = wPos.z + wallDir.dz * offset;

    const group = new THREE.Group();
    group.position.set(lx, 0, lz);
    group.rotation.y = wallDir.rotY;

    const W = 0.96;
    const H = 2.26;
    const D = 0.68;
    const wallT = 0.045;

    const rustedMat = new THREE.MeshPhongMaterial({
      map: textures.rustedMetal,
      specular: 0x454c4f,
      shininess: 22,
    });
    const insideMat = new THREE.MeshPhongMaterial({ color: 0x0d1012, shininess: 6 });
    const frontMat = new THREE.MeshPhongMaterial({
      map: textures.locker.map,
      specular: 0x525a5c,
      shininess: 28,
    });

    // Hollow 3D cabinet shell (back, left, right, top, bottom + interior shelf)
    const back = new THREE.Mesh(new THREE.BoxGeometry(W, H, wallT), rustedMat);
    back.position.set(0, H / 2, -D / 2 + wallT / 2);
    const leftSide = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, D), rustedMat);
    leftSide.position.set(-W / 2 + wallT / 2, H / 2, 0);
    const rightSide = new THREE.Mesh(new THREE.BoxGeometry(wallT, H, D), rustedMat);
    rightSide.position.set(W / 2 - wallT / 2, H / 2, 0);
    const topCap = new THREE.Mesh(new THREE.BoxGeometry(W + 0.04, 0.07, D + 0.04), rustedMat);
    topCap.position.set(0, H + 0.02, 0);
    const bottomCap = new THREE.Mesh(new THREE.BoxGeometry(W, 0.08, D), rustedMat);
    bottomCap.position.set(0, 0.08, 0);
    const innerShelf = new THREE.Mesh(new THREE.BoxGeometry(W - 0.08, 0.03, D - 0.1), insideMat);
    innerShelf.position.set(0, H - 0.36, -0.02);

    // 4 short steel corner feet
    const footGeo = new THREE.BoxGeometry(0.07, 0.06, 0.07);
    [[-W / 2 + 0.06, -D / 2 + 0.06], [W / 2 - 0.06, -D / 2 + 0.06], [-W / 2 + 0.06, D / 2 - 0.06], [W / 2 - 0.06, D / 2 - 0.06]].forEach(([fx, fz]) => {
      const foot = new THREE.Mesh(footGeo, rustedMat);
      foot.position.set(fx, 0.03, fz);
      group.add(foot);
    });

    // Real swinging hinged 3D Locker Door (opens when entering/exiting or ripped open by enemy!)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-W / 2 + 0.04, 0.12, D / 2 - 0.02);
    const doorW = W - 0.08;
    const doorH = H - 0.14;
    const doorPanel = new THREE.Mesh(
      new THREE.BoxGeometry(doorW, doorH, 0.04),
      [rustedMat, rustedMat, rustedMat, rustedMat, frontMat, insideMat]
    );
    doorPanel.position.set(doorW / 2, doorH / 2, 0);

    // 3D metallic handle latch on right edge of locker door
    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.16, 0.05),
      new THREE.MeshPhongMaterial({ color: 0x7c8488, specular: 0xcccccc, shininess: 50 })
    );
    handle.position.set(doorW - 0.09, doorH * 0.48, 0.035);
    doorPivot.add(doorPanel, handle);

    group.add(back, leftSide, rightSide, topCap, bottomCap, innerShelf, doorPivot);
    worldGroup.add(group);

    // Compute facing vector (away from wall)
    const outX = -wallDir.dx;
    const outZ = -wallDir.dz;
    const baseYaw = Math.atan2(-outX, -outZ);

    const lockerObj = {
      type: "locker",
      gx,
      gz,
      mesh: group,
      doorPivot,
      doorAngle: 0,
      doorTargetAngle: 0,
      pos: new THREE.Vector3(lx + outX * 0.48, 1.3, lz + outZ * 0.48),
      insidePos: new THREE.Vector3(lx + outX * 0.24, STAND_EYE_H, lz + outZ * 0.24),
      exitPos: new THREE.Vector3(lx + outX * 0.96, STAND_EYE_H, lz + outZ * 0.96),
      baseYaw,
      label: "[E] ロッカーに隠れる",
      collected: false,
    };
    lockers.push(lockerObj);
    interactables.push(lockerObj);
  }

  function createRoomDoor(gx, gz, isElectronic) {
    const wPos = cellToWorld(gx, gz);
    // Determine orientation: if walls on left & right, door spans X axis
    const horizontal = isWallCell(gx - 1, gz) && isWallCell(gx + 1, gz);

    const pivot = new THREE.Group();
    const doorW = 1.28; // Realistic single hospital door width (~1.28m)
    const doorH = 2.42; // Realistic single hospital door height (~2.42m)
    const wallThick = 0.28;
    const sideW = (CELL_SIZE - doorW) / 2;

    if (horizontal) {
      pivot.position.set(wPos.x - doorW / 2, 0, wPos.z);
    } else {
      pivot.position.set(wPos.x, 0, wPos.z - doorW / 2);
      pivot.rotation.y = -Math.PI / 2;
    }

    const doorMat = new THREE.MeshPhongMaterial({
      map: textures.door.map,
      color: isElectronic ? 0x9aa4a8 : 0xc8c5be,
      shininess: 18,
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(doorW, doorH, 0.09), doorMat);
    panel.position.set(doorW / 2, doorH / 2, 0);
    pivot.add(panel);

    // Wall surround material matching the hospital corridor walls
    const surroundMat = new THREE.MeshPhongMaterial({
      map: textures.wall.map,
      color: currentStage.wallTint || 0xffffff,
      specular: new THREE.Color(0x282c2a),
      shininess: 10,
    });
    const frameMat = new THREE.MeshPhongMaterial({
      color: 0x1f2426,
      specular: 0x3b4042,
      shininess: 22,
    });

    const surroundGroup = new THREE.Group();
    surroundGroup.position.set(wPos.x, 0, wPos.z);
    if (!horizontal) surroundGroup.rotation.y = -Math.PI / 2;

    // Left & right side wall segments flanking the door
    const leftWall = new THREE.Mesh(new THREE.BoxGeometry(sideW, WALL_H, wallThick), surroundMat);
    leftWall.position.set(-(doorW / 2 + sideW / 2), WALL_H / 2, 0);
    const rightWall = new THREE.Mesh(new THREE.BoxGeometry(sideW, WALL_H, wallThick), surroundMat);
    rightWall.position.set(doorW / 2 + sideW / 2, WALL_H / 2, 0);

    // Top transom wall above the door
    const transomH = WALL_H - doorH;
    const transom = new THREE.Mesh(new THREE.BoxGeometry(doorW, transomH, wallThick), surroundMat);
    transom.position.set(0, doorH + transomH / 2, 0);

    // Dark steel doorframe (left jamb, right jamb, top lintel)
    const jambL = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH, wallThick + 0.04), frameMat);
    jambL.position.set(-doorW / 2 - 0.03, doorH / 2, 0);
    const jambR = new THREE.Mesh(new THREE.BoxGeometry(0.08, doorH, wallThick + 0.04), frameMat);
    jambR.position.set(doorW / 2 + 0.03, doorH / 2, 0);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(doorW + 0.14, 0.09, wallThick + 0.04), frameMat);
    lintel.position.set(0, doorH + 0.04, 0);

    surroundGroup.add(leftWall, rightWall, transom, jambL, jambR, lintel);
    worldGroup.add(surroundGroup);

    let ledMat = null;
    if (isElectronic) {
      ledMat = new THREE.MeshBasicMaterial({ color: 0xff2828 });
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, wallThick + 0.08), ledMat);
      led.position.set(wPos.x, doorH + 0.22, wPos.z);
      worldGroup.add(led);
    }

    worldGroup.add(pivot);

    const closedAngle = horizontal ? 0 : -Math.PI / 2;
    const openAngle = closedAngle + Math.PI * 0.48;

    const doorObj = {
      type: "door",
      gx,
      gz,
      horizontal,
      pivot,
      closedAngle,
      openAngle,
      currentAngle: closedAngle,
      isOpen: false,
      isElectronic,
      unlocked: !isElectronic,
      ledMat,
      pos: new THREE.Vector3(wPos.x, 1.35, wPos.z),
      label: isElectronic ? `[E] ${currentStage.directorRoomName}（電子ロック：電源OFF）` : "[E] 扉を開ける",
      collected: false,
    };

    if (isElectronic) electronicDoor = doorObj;
    doors.push(doorObj);
    interactables.push(doorObj);
  }

  function createCeilingLamp(x, z) {
    const fixture = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.08, 0.22),
      new THREE.MeshPhongMaterial({ color: 0x2b2e30 })
    );
    fixture.position.set(x, WALL_H - 0.05, z);
    worldGroup.add(fixture);

    const bulbMat = new THREE.MeshBasicMaterial({ color: currentStage.lampBulbHex || 0xb7cfc4 });
    const bulb = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.14), bulbMat);
    bulb.position.set(x, WALL_H - 0.1, z);
    worldGroup.add(bulb);

    ceilingLamps.push({
      pos: new THREE.Vector3(x, WALL_H - 0.35, z),
      bulbMat,
      phase: Math.random() * 100,
    });
  }

  // =========================================================================
  // ENEMY BUILDER (3 DISTINCT HORROR ARCHETYPES: patient09 | watcher | blind)
  // =========================================================================
  function buildEnemy(x, z) {
    const eType = currentStage.enemyType || "patient09";
    const texSet = textures.getEnemyTextureSet(eType);

    const group = new THREE.Group();
    group.position.set(x, 0, z);

    const planeW = eType === "patient09" ? 1.56 : 1.74;
    const planeH = eType === "patient09" ? 2.34 : 2.48;
    const planeGeo = new THREE.PlaneGeometry(planeW, planeH);

    const emissiveHex = eType === "watcher" ? 0x16242c : eType === "blind" ? 0x220808 : 0x141010;

    // 1. Front 4-frame cross-fade group
    const frontGroup = new THREE.Group();
    const frontMatA = new THREE.MeshPhongMaterial({
      map: texSet.frontFrames[0],
      transparent: true,
      opacity: 1,
      depthWrite: false,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(emissiveHex),
      shininess: 8,
    });
    const frontMatB = new THREE.MeshPhongMaterial({
      map: texSet.frontFrames[1],
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(emissiveHex),
      shininess: 8,
    });
    const frontMeshA = new THREE.Mesh(planeGeo, frontMatA);
    frontMeshA.position.y = planeH / 2;
    const frontMeshB = new THREE.Mesh(planeGeo, frontMatB);
    frontMeshB.position.set(0, planeH / 2, 0.008);
    frontGroup.add(frontMeshA, frontMeshB);
    group.add(frontGroup);

    // 2. Skeletal 3-layer rig for smooth 60fps Side & Back walking (Upper Body + Hinged Legs)
    const rigGroup = new THREE.Group();
    const hipY = planeH * 0.34;

    const mkLayerMat = (tex) =>
      new THREE.MeshPhongMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.05,
        side: THREE.DoubleSide,
        emissive: new THREE.Color(emissiveHex),
        shininess: 8,
      });

    const initRig = texSet.rigs.back;
    const torsoMat = mkLayerMat(initRig.torso);
    const legLMat = mkLayerMat(initRig.legL);
    const legRMat = mkLayerMat(initRig.legR);

    const torsoMesh = new THREE.Mesh(planeGeo, torsoMat);
    torsoMesh.position.set(0, planeH / 2, 0.015);
    rigGroup.add(torsoMesh);

    const legLPivot = new THREE.Group();
    legLPivot.position.set(0, hipY, -0.01);
    const legLMesh = new THREE.Mesh(planeGeo, legLMat);
    legLMesh.position.set(0, planeH / 2 - hipY, 0);
    legLPivot.add(legLMesh);

    const legRPivot = new THREE.Group();
    legRPivot.position.set(0, hipY, 0.0);
    const legRMesh = new THREE.Mesh(planeGeo, legRMat);
    legRMesh.position.set(0, planeH / 2 - hipY, 0);
    legRPivot.add(legRMesh);

    rigGroup.add(legLPivot, legRPivot);
    rigGroup.visible = false;
    group.add(rigGroup);

    // Subtle swirling dark smoke / spectral mist / crimson blood aura
    const smokeCount = 16;
    const smokePos = new Float32Array(smokeCount * 3);
    for (let i = 0; i < smokeCount; i++) {
      smokePos[i * 3] = (Math.random() - 0.5) * 0.85;
      smokePos[i * 3 + 1] = 0.25 + Math.random() * 1.85;
      smokePos[i * 3 + 2] = (Math.random() - 0.5) * 0.55;
    }
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute("position", new THREE.BufferAttribute(smokePos, 3));
    const smokeMat = new THREE.PointsMaterial({
      size: 0.85,
      map: textures.smoke,
      color: eType === "watcher" ? 0x80b5cc : eType === "blind" ? 0x9c1818 : 0xffffff,
      transparent: true,
      opacity: eType === "blind" ? 0.62 : 0.5,
      depthWrite: false,
    });
    const smoke = new THREE.Points(smokeGeo, smokeMat);
    group.add(smoke);

    worldGroup.add(group);

    enemy.type = eType;
    enemy.texSet = texSet;
    enemy.group = group;
    enemy.pos.set(x, 0, z);
    enemy.vx = 0;
    enemy.vz = 0;
    enemy.yaw = 0;
    enemy.viewMode = "front";
    enemy.state = "patrol";
    enemy.path = [];
    enemy.pathTimer = 0;
    enemy.targetCell = null;
    enemy.lastSeenPos = null;
    enemy.alertCooldown = 0;
    enemy.animTime = 0;
    enemy.lastStepHalf = 0;
    enemy.breathTimer = 2.5;
    enemy.doorPauseTimer = 0;
    enemy.sawPlayerHide = false;
    enemy.spottedLocker = false;
    enemy.rippingLockerTimer = 0;
    enemy.lockerLingerTimer = 0;
    enemy.avoidLockerTimer = 0;
    enemy.avoidLockerPos = null;
    enemy.lostSightTimer = 0;
    enemy.chaseDuration = 0;
    enemy.releaseCooldown = 0;
    enemy.wasWatched = false;
    enemy.watcherEngaged = false;
    enemy.unfreezeDelay = 0;
    enemy.frozenTilt = 0;
    enemy.frozenFrame = 0;
    enemy.frontGroup = frontGroup;
    enemy.frontMatA = frontMatA;
    enemy.frontMatB = frontMatB;
    enemy.rigGroup = rigGroup;
    enemy.torsoMesh = torsoMesh;
    enemy.torsoMat = torsoMat;
    enemy.legLMat = legLMat;
    enemy.legRMat = legRMat;
    enemy.legLPivot = legLPivot;
    enemy.legRPivot = legRPivot;
    enemy.planeH = planeH;
    enemy.smoke = smoke;
  }

  // Notify auditory-sensitive enemies (especially Stage 3 Blind Stalker!) when doors open/close or loud noises occur
  function notifyEnemyOfNoise(noisePos, maxRange, loudToast = "") {
    if (!enemy.group) return;
    const d = Math.hypot(noisePos.x - enemy.pos.x, noisePos.z - enemy.pos.z);
    if (d > maxRange) return;
    if (enemy.type === "blind") {
      const pan = computeStereoPan(enemy.pos);
      if (enemy.alertCooldown <= 0) {
        audio.playBlindRoar(d, pan);
        enemy.alertCooldown = 4.5;
        if (loudToast) showToast(loudToast, 2.5);
      }
      enemy.state = "chase";
      enemy.lastSeenPos = noisePos.clone();
      enemy.lostSightTimer = 0;
      enemy.pathTimer = 0;
    } else if (enemy.type === "patient09" && enemy.state === "patrol" && d < maxRange * 0.65) {
      enemy.state = "investigate";
      enemy.lastSeenPos = noisePos.clone();
      enemy.pathTimer = 0;
    }
  }

  function pickRandomPatrolCell(avoidPos = null, minDist = 0) {
    if (avoidPos && minDist > 0) {
      const farCells = walkableCells.filter((c) => {
        const w = cellToWorld(c.gx, c.gz);
        return Math.hypot(w.x - avoidPos.x, w.z - avoidPos.z) >= minDist;
      });
      if (farCells.length > 0) {
        return farCells[Math.floor(Math.random() * farCells.length)];
      }
    }
    return walkableCells[Math.floor(Math.random() * walkableCells.length)];
  }

  function updateEnemy(dt) {
    if (!enemy.group) return;

    const dx = player.pos.x - enemy.pos.x;
    const dz = player.pos.z - enemy.pos.z;
    const dist = Math.hypot(dx, dz);
    const pan = computeStereoPan(enemy.pos);

    // Detection logic (stealth-aware!)
    const isMoving = isPlayerMoving();
    const sprinting = !player.hiding && !player.crouching && (keys["ShiftLeft"] || keys["ShiftRight"] || touchState.sprint) && !player.exhausted && isMoving;

    // If currently ripping open the player's locker (Ao Oni moment!)
    if (enemy.rippingLockerTimer > 0) {
      enemy.rippingLockerTimer -= dt;
      enemy.group.lookAt(player.pos.x, enemy.group.position.y, player.pos.z);
      if (enemy.frontGroup && enemy.rigGroup) {
        enemy.frontGroup.visible = true;
        enemy.rigGroup.visible = false;
      }
      if (enemy.rippingLockerTimer <= 0) {
        if (player.hiding) exitLocker(true);
        triggerJumpScare();
      }
      return;
    }

    // =========================================================================
    // STAGE 2 SPECIAL ENEMY: "THE WATCHER" (だるまさんがころんだ / Weeping Angel)
    // Freezes solid while illuminated in player's sightline; rushes at terrifying
    // speed the instant you look away or turn off the flashlight!
    // =========================================================================
    if (enemy.type === "watcher") {
      const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const toWatcher = new THREE.Vector3(
        enemy.pos.x - camera.position.x,
        1.35 - camera.position.y,
        enemy.pos.z - camera.position.z
      ).normalize();
      const viewDot = camDir.dot(toWatcher);
      const isWatched =
        !player.hiding &&
        player.flashlightOn &&
        player.battery > 0 &&
        dist < 16.5 &&
        viewDot > 0.58 &&
        hasLineOfSight(player.pos, enemy.pos);

      if (watcherBadgeEl) watcherBadgeEl.classList.toggle("hidden", !isWatched);

      if (isWatched) {
        if (!enemy.wasWatched) {
          enemy.wasWatched = true;
          enemy.watcherEngaged = true;
          enemy.frozenTilt = (Math.random() - 0.5) * 0.24;
          enemy.frozenFrame = Math.floor(Math.random() * 4);
          audio.playWatcherFreeze(pan);
          if (enemy.alertCooldown <= 0) {
            enemy.alertCooldown = 8.0;
            showToast("被験体14が視界で静止した……！ライトを当てたまま後退しろ！", 3.2);
          }
        }
        enemy.unfreezeDelay = 0.2;
        enemy.vx = 0;
        enemy.vz = 0;
        enemy.state = "chase";
        enemy.lastSeenPos = player.pos.clone();
        enemy.lostSightTimer = 0;

        // Completely frozen uncanny pose staring directly at player!
        enemy.group.position.set(enemy.pos.x, 0, enemy.pos.z);
        enemy.group.lookAt(player.pos.x, 0, player.pos.z);
        enemy.frontGroup.visible = true;
        enemy.rigGroup.visible = false;
        const frames = enemy.texSet.frontFrames;
        const fTex = frames[enemy.frozenFrame % frames.length];
        if (enemy.frontMatA.map !== fTex) {
          enemy.frontMatA.map = fTex;
          enemy.frontMatA.needsUpdate = true;
        }
        enemy.frontMatA.opacity = 1;
        enemy.frontMatB.opacity = 0;
        enemy.frontGroup.rotation.z = enemy.frozenTilt;
        enemy.frontGroup.rotation.x = 0.04;

        // Subtle icy tension heartbeat while locking eyes
        const dangerW = Math.max(0, 1 - dist / 14);
        dangerOverlay.style.visibility = dangerW > 0.05 ? "visible" : "hidden";
        dangerOverlay.style.opacity = (dangerW * dangerW * 0.55).toFixed(3);
        if (staticOverlay) {
          const sLvl = 0.08 + dangerW * 0.22 * Math.random();
          staticOverlay.style.visibility = "visible";
          staticOverlay.style.opacity = sLvl.toFixed(3);
        }
        if (dangerW > 0.14) {
          heartbeatTimer -= dt;
          if (heartbeatTimer <= 0) {
            audio.playHeartbeat(dangerW * 0.85);
            heartbeatTimer = Math.max(0.36, 1.15 - dangerW * 0.72);
          }
        }
        // Only kills while frozen if player literally walks straight into its body
        if (!godMode && dist < 0.72) {
          triggerJumpScare();
        }
        return;
      }

      // Not watched anymore -> brief 0.2s grace then RUSH!
      enemy.wasWatched = false;
      if (enemy.unfreezeDelay > 0) {
        enemy.unfreezeDelay -= dt;
        enemy.vx = 0;
        enemy.vz = 0;
        return;
      }
    } else if (watcherBadgeEl) {
      watcherBadgeEl.classList.add("hidden");
    }

    let canDetect = false;
    if (player.hiding && player.currentLocker) {
      // Ao Oni rule: Blind Stalker cannot see flashlight leak (only hears climbing in right next to it!)
      const lockerFront = player.currentLocker.exitPos;
      const distToLocker = Math.hypot(lockerFront.x - enemy.pos.x, lockerFront.z - enemy.pos.z);
      const seesLightLeak =
        enemy.type !== "blind" &&
        player.flashlightOn &&
        distToLocker < 10.5 &&
        hasLineOfSight(enemy.pos, lockerFront);

      if (enemy.sawPlayerHide || seesLightLeak) {
        if (!enemy.spottedLocker) {
          enemy.spottedLocker = true;
          audio.playAlertSting();
          showToast(
            seesLightLeak
              ? "ロッカーから光が漏れた……！奴が扉を開けに来る！"
              : "ロッカーに入る瞬間を察知された……！",
            2.4
          );
        }
      }
      canDetect = enemy.spottedLocker;
    } else if (enemy.type === "watcher") {
      enemy.spottedLocker = false;
      // Watcher aggressively hunts whenever you aren't looking at it within range!
      const los = hasLineOfSight(enemy.pos, player.pos);
      const detectRange = enemy.watcherEngaged ? 18.5 : 13.5;
      canDetect = (dist < detectRange && (los || enemy.watcherEngaged)) || dist < 6.0;
      if (canDetect) enemy.watcherEngaged = true;
    } else if (enemy.type === "blind") {
      enemy.spottedLocker = false;
      // Blind Stalker ignores flashlight completely; reacts ONLY to sound or physical contact!
      const coolMult = enemy.releaseCooldown > 0 ? 0.7 : 1.0;
      const hearRange = (sprinting ? 16.5 : player.crouching ? 1.35 : isMoving ? 7.8 : 1.35) * coolMult;
      canDetect = dist < hearRange;
    } else {
      enemy.spottedLocker = false;
      // Patient 09: Forward 150-degree Vision Cone + normal sound detection
      const angleToPlayerNow = Math.atan2(dx, dz);
      let viewDiff = angleToPlayerNow - enemy.yaw;
      while (viewDiff > Math.PI) viewDiff -= Math.PI * 2;
      while (viewDiff < -Math.PI) viewDiff += Math.PI * 2;
      const inFrontFOV = Math.abs(viewDiff) < 1.32; // ~75 deg each side

      const coolMult = enemy.releaseCooldown > 0 ? 0.65 : 1.0;
      const sightRange = (player.flashlightOn ? 12.0 : player.crouching ? 3.2 : 5.0) * coolMult;
      const hearRange = (sprinting ? 9.0 : player.crouching ? 1.4 : isMoving ? 2.8 : 1.4) * coolMult;

      const canSee = dist < sightRange && (inFrontFOV || dist < 3.4) && hasLineOfSight(enemy.pos, player.pos);
      const canHear = dist < hearRange;
      canDetect = canSee || canHear;
    }

    if (enemy.releaseCooldown > 0) enemy.releaseCooldown -= dt;

    if (canDetect) {
      enemy.lostSightTimer = 0;
      enemy.chaseDuration += dt;
      if (enemy.state !== "chase" && enemy.alertCooldown <= 0 && !player.hiding) {
        if (enemy.type === "blind") {
          audio.playBlindRoar(dist, pan);
          enemy.alertCooldown = 6.0;
          showToast("被験体00が足音を聞きつけた！すぐしゃがんで [C] 逆方向へ離れろ！", 3.0);
        } else if (enemy.type === "watcher") {
          audio.playAlertSting();
          enemy.alertCooldown = 7.5;
          showToast("背後から被験体14が迫ってくる！振り返ってライトを当てろ！", 2.8);
        } else {
          audio.playAlertSting();
          enemy.alertCooldown = 7.5;
          showToast("患者09に見つかった！走れ、またはロッカーに隠れろ！", 2.6);
        }
      }
      enemy.state = "chase";
      enemy.lastSeenPos = player.hiding && player.currentLocker
        ? player.currentLocker.exitPos.clone()
        : player.pos.clone();
    } else if (enemy.state === "chase") {
      // Blind Stalker immediately switches to charging the LAST HEARD noise spot if you go silent!
      enemy.lostSightTimer += dt;
      const giveUpTime =
        enemy.type === "blind"
          ? 0.35
          : enemy.type === "watcher"
            ? 2.8
            : enemy.chaseDuration > 14
              ? 1.4
              : 2.3;
      if (enemy.lostSightTimer >= giveUpTime) {
        enemy.state = "investigate";
        enemy.lostSightTimer = 0;
        if (enemy.type === "watcher" && dist > 18) {
          enemy.watcherEngaged = false;
        }
      }
    } else {
      enemy.chaseDuration = Math.max(0, enemy.chaseDuration - dt * 2);
    }

    if (enemy.alertCooldown > 0) enemy.alertCooldown -= dt;
    if (enemy.avoidLockerTimer > 0) enemy.avoidLockerTimer -= dt;

    // Anti-camping logic: if player is safely hidden (unseen & light OFF), monster sniffs briefly then leaves!
    if (player.hiding && !enemy.spottedLocker) {
      if (dist < 5.5) {
        enemy.lockerLingerTimer += dt;
        if (enemy.lockerLingerTimer >= 2.0) {
          enemy.lockerLingerTimer = 0;
          enemy.state = "patrol";
          enemy.lastSeenPos = null;
          enemy.avoidLockerPos = player.pos.clone();
          enemy.avoidLockerTimer = 10.0;
          const eCellNow = worldToCell(enemy.pos.x, enemy.pos.z);
          enemy.targetCell = pickRandomPatrolCell(enemy.avoidLockerPos, 15.0);
          enemy.path = findPathBFS(eCellNow, enemy.targetCell);
          enemy.pathTimer = 1.0;
        }
      } else {
        enemy.lockerLingerTimer = Math.max(0, enemy.lockerLingerTimer - dt);
      }
    } else {
      enemy.lockerLingerTimer = 0;
    }

    // Catch check (normal OR Ao Oni locker rip-open!) — disabled in secret God Mode
    if (!godMode) {
      if (player.hiding && player.currentLocker) {
        if (enemy.spottedLocker) {
          const front = player.currentLocker.exitPos;
          const distFront = Math.hypot(front.x - enemy.pos.x, front.z - enemy.pos.z);
          if (distFront < 0.92) {
            // Reveal 3D locker door and rip it violently open right in front of the player!
            if (player.currentLocker.doorPivot) player.currentLocker.doorPivot.visible = true;
            player.currentLocker.doorAngle = 0;
            player.currentLocker.doorTargetAngle = Math.PI * 0.72;
            lockerOverlay.classList.add("hidden");
            audio.playDoorSlam(0, 0);
            enemy.rippingLockerTimer = 0.28;
            enemy.vx = 0;
            enemy.vz = 0;
            return;
          }
        }
      } else if (dist < 1.15) {
        triggerJumpScare();
        return;
      }
    }

    // If paused slamming open a closed door
    if (enemy.doorPauseTimer > 0) {
      enemy.doorPauseTimer -= dt;
      return;
    }

    // Check if enemy is pushing against a closed room door -> slam it open!
    const eCell = worldToCell(enemy.pos.x, enemy.pos.z);
    for (const d of doors) {
      if (!d.isOpen && d.unlocked) {
        const dDist = Math.hypot(d.pos.x - enemy.pos.x, d.pos.z - enemy.pos.z);
        if (dDist < 1.55) {
          d.isOpen = true;
          d.label = "[E] 扉を閉める";
          audio.playDoorSlam(dist, pan);
          enemy.doorPauseTimer = enemy.type === "watcher" ? 0.95 : 0.65; // Closing a door buys precious time!
          if (dist < 14) showToast("どこかで扉が乱暴に蹴り開けられた……！", 2.0);
          return;
        }
      }
    }

    // Recompute BFS path periodically
    enemy.pathTimer -= dt;
    if (enemy.pathTimer <= 0) {
      enemy.pathTimer = enemy.type === "watcher" ? 0.22 : 0.35;
      if (enemy.state === "chase") {
        // Blind Stalker tracks last heard noise position if player went silent!
        const chasePos = enemy.type === "blind" && !canDetect && enemy.lastSeenPos ? enemy.lastSeenPos : player.pos;
        enemy.path = findPathBFS(eCell, worldToCell(chasePos.x, chasePos.z));
      } else if (enemy.state === "investigate" && enemy.lastSeenPos) {
        const dest = worldToCell(enemy.lastSeenPos.x, enemy.lastSeenPos.z);
        const distToDest = Math.hypot(enemy.lastSeenPos.x - enemy.pos.x, enemy.lastSeenPos.z - enemy.pos.z);
        if ((eCell.gx === dest.gx && eCell.gz === dest.gz) || distToDest < 1.8) {
          enemy.state = "patrol";
          enemy.sawPlayerHide = false;
          enemy.watcherEngaged = false;
          enemy.lastSeenPos = null;
          enemy.chaseDuration = 0;
          // Give player breathing room (tension & release): roam to a far wing!
          enemy.releaseCooldown = 8.5;
          const avoid = player.pos;
          enemy.targetCell = pickRandomPatrolCell(avoid, 14.5);
          enemy.path = findPathBFS(eCell, enemy.targetCell);
        } else {
          enemy.path = findPathBFS(eCell, dest);
        }
      } else {
        if (
          !enemy.targetCell ||
          (eCell.gx === enemy.targetCell.gx && eCell.gz === enemy.targetCell.gz) ||
          enemy.path.length === 0
        ) {
          const avoid = enemy.avoidLockerTimer > 0 ? enemy.avoidLockerPos : null;
          enemy.targetCell = pickRandomPatrolCell(avoid, avoid ? 12.0 : 0);
          enemy.path = findPathBFS(eCell, enemy.targetCell);
        }
      }
    }

    const powerBoost = player.powerRestored ? 0.25 : 0;
    const spCfg = currentStage.enemySpeed || { patrol: 2.15, investigate: 2.8, chase: 3.8 };
    const speed =
      enemy.state === "chase"
        ? spCfg.chase + powerBoost
        : enemy.state === "investigate"
          ? spCfg.investigate
          : spCfg.patrol;

    // Smooth corner look-ahead: if next+1 cell is directly visible, steer smoothly around the corner!
    let targetWorld = null;
    if (enemy.state === "chase" && canDetect) {
      if (player.hiding && player.currentLocker) {
        // Walk directly up to the locker door when spotted (Ao Oni style!)
        const front = player.currentLocker.exitPos;
        if (hasLineOfSight(enemy.pos, front)) {
          targetWorld = new THREE.Vector3(front.x, 0, front.z);
        }
      } else {
        targetWorld = new THREE.Vector3(player.pos.x, 0, player.pos.z);
      }
    }
    if (!targetWorld && enemy.path.length > 0) {
      let nextCell = enemy.path[0];
      targetWorld = cellToWorld(nextCell.gx, nextCell.gz);
      if (Math.hypot(targetWorld.x - enemy.pos.x, targetWorld.z - enemy.pos.z) < 0.55) {
        enemy.path.shift();
        if (enemy.path.length > 0) {
          nextCell = enemy.path[0];
          targetWorld = cellToWorld(nextCell.gx, nextCell.gz);
        }
      }
      // Safe corner rounding: only cut toward path[1] if diagonal cells are NOT walls (prevents wall clipping!)
      if (enemy.path.length > 1) {
        const c0 = worldToCell(enemy.pos.x, enemy.pos.z);
        const c1 = enemy.path[1];
        const diagClear = !isWallCell(c1.gx, c0.gz) && !isWallCell(c0.gx, c1.gz);
        if (diagClear) {
          const peekPos = cellToWorld(c1.gx, c1.gz);
          if (hasLineOfSight(enemy.pos, peekPos)) {
            targetWorld = peekPos;
          }
        }
      }
    }

    // Inertial smooth velocity steering + strict solid wall collision (ZERO enemy wall clipping!)
    let desiredVx = 0;
    let desiredVz = 0;
    if (targetWorld) {
      const dirX = targetWorld.x - enemy.pos.x;
      const dirZ = targetWorld.z - enemy.pos.z;
      const len = Math.hypot(dirX, dirZ);
      if (len > 0.05) {
        desiredVx = (dirX / len) * speed;
        desiredVz = (dirZ / len) * speed;
      }
    }
    const accel = Math.min(1, dt * 8.0);
    enemy.vx += (desiredVx - enemy.vx) * accel;
    enemy.vz += (desiredVz - enemy.vz) * accel;
    enemy.pos.x += enemy.vx * dt;
    enemy.pos.z += enemy.vz * dt;
    resolveWallCollisionsOnly(enemy.pos, 0.48);

    const currentSpeed = Math.hypot(enemy.vx, enemy.vz);
    if (currentSpeed > 0.2) {
      const desiredYaw = Math.atan2(enemy.vx, enemy.vz);
      let diff = desiredYaw - enemy.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      enemy.yaw += diff * Math.min(1, dt * 6.5);
    }

    // Gait phase driven smoothly by ACTUAL movement speed
    const isChasing = enemy.state === "chase";
    const speedFactor = Math.min(1.5, currentSpeed / 2.2);
    enemy.animTime += dt * (currentSpeed > 0.15 ? 4.4 * speedFactor : 1.1);

    const strideSin = Math.sin(enemy.animTime);
    const stepHalf = Math.floor(enemy.animTime / Math.PI);

    // Sync spatialized footsteps to exact footfalls when actually moving
    if (currentSpeed > 0.35 && stepHalf !== enemy.lastStepHalf) {
      enemy.lastStepHalf = stepHalf;
      if (enemy.type === "watcher" && isChasing) {
        audio.playWatcherRushStep(dist, pan);
      } else {
        audio.playMonsterStep(dist, pan);
      }
    }

    // 4-Directional Facing with Hysteresis
    const angleToPlayer = Math.atan2(dx, dz);
    let relAngle = angleToPlayer - enemy.yaw;
    while (relAngle > Math.PI) relAngle -= Math.PI * 2;
    while (relAngle < -Math.PI) relAngle += Math.PI * 2;
    const absRel = Math.abs(relAngle);

    const frontThresh = enemy.viewMode === "front" ? 1.08 : 0.86;
    const backThresh = enemy.viewMode === "back" ? 2.06 : 2.28;
    let nextMode = enemy.viewMode;
    if (absRel <= frontThresh) {
      nextMode = "front";
    } else if (absRel >= backThresh) {
      nextMode = "back";
    } else {
      nextMode = relAngle < 0 ? "sideRight" : "sideLeft";
    }
    enemy.viewMode = nextMode;

    const bobAmp = currentSpeed > 0.2 ? (isChasing ? 0.065 : 0.036) * Math.min(1.2, speedFactor) : 0.012;
    const bobY = (0.5 - 0.5 * Math.cos(enemy.animTime * 2)) * bobAmp;

    enemy.group.position.set(enemy.pos.x, bobY, enemy.pos.z);
    enemy.group.lookAt(player.pos.x, enemy.group.position.y, player.pos.z);

    if (nextMode === "front" && !enemy.texSet.useRigForFront) {
      enemy.frontGroup.visible = true;
      enemy.rigGroup.visible = false;

      const frames = enemy.texSet.frontFrames;
      const cyclePos = ((enemy.animTime / (Math.PI * 2)) % 1 + 1) % 1;
      const fFloat = cyclePos * 4;
      const idxA = Math.floor(fFloat) % 4;
      const idxB = (idxA + 1) % 4;
      const t = fFloat - Math.floor(fFloat);
      const blend = t * t * (3 - 2 * t);

      if (enemy.frontMatA.map !== frames[idxA]) {
        enemy.frontMatA.map = frames[idxA];
        enemy.frontMatA.needsUpdate = true;
      }
      if (enemy.frontMatB.map !== frames[idxB]) {
        enemy.frontMatB.map = frames[idxB];
        enemy.frontMatB.needsUpdate = true;
      }
      enemy.frontMatA.opacity = 1 - blend * 0.72;
      enemy.frontMatB.opacity = blend;

      enemy.frontGroup.rotation.z = strideSin * (isChasing ? 0.038 : 0.02);
      enemy.frontGroup.rotation.x = isChasing ? 0.06 : 0.015;
    } else {
      enemy.frontGroup.visible = false;
      enemy.rigGroup.visible = true;

      const rig = enemy.texSet.rigs[nextMode] || enemy.texSet.rigs.front;
      if (enemy.torsoMat.map !== rig.torso) {
        enemy.torsoMat.map = rig.torso;
        enemy.legLMat.map = rig.legL;
        enemy.legRMat.map = rig.legR;
        enemy.torsoMat.needsUpdate = true;
        enemy.legLMat.needsUpdate = true;
        enemy.legRMat.needsUpdate = true;
      }

      const amp = currentSpeed > 0.2 ? (isChasing ? 1.15 : 0.78) : 0.06;
      const isSide = nextMode === "sideRight" || nextMode === "sideLeft";

      enemy.torsoMesh.rotation.z = -strideSin * 0.03 * amp;
      enemy.torsoMesh.position.x = strideSin * 0.028 * amp;
      enemy.rigGroup.rotation.x = isChasing ? 0.055 : 0.015;

      if (isSide) {
        const swingAngle = strideSin * 0.24 * amp;
        enemy.legLPivot.rotation.z = swingAngle;
        enemy.legRPivot.rotation.z = -swingAngle;
        enemy.legLPivot.position.y = enemy.planeH * 0.34 + Math.max(0, strideSin) * 0.05 * amp;
        enemy.legRPivot.position.y = enemy.planeH * 0.34 + Math.max(0, -strideSin) * 0.05 * amp;
        enemy.legLPivot.position.z = -0.012;
        enemy.legRPivot.position.z = 0.004;
      } else {
        enemy.legLPivot.rotation.z = strideSin * 0.045 * amp;
        enemy.legRPivot.rotation.z = -strideSin * 0.045 * amp;
        enemy.legLPivot.position.y = enemy.planeH * 0.34 + Math.max(0, strideSin) * 0.075 * amp;
        enemy.legRPivot.position.y = enemy.planeH * 0.34 + Math.max(0, -strideSin) * 0.075 * amp;
        enemy.legLPivot.position.z = strideSin * 0.09 * amp;
        enemy.legRPivot.position.z = -strideSin * 0.09 * amp;
      }
    }

    if (enemy.smoke) {
      enemy.smoke.rotation.y += dt * 0.9;
    }

    enemy.breathTimer -= dt;
    if (enemy.breathTimer <= 0) {
      audio.playMonsterBreath(dist, pan);
      enemy.breathTimer = 2.5 + Math.random() * 2.1;
    }

    // Proximity heartbeat, blood vignette & camera static interference
    const danger = Math.max(0, 1 - dist / 14);
    const dangerOp = danger * danger * 0.88;
    dangerOverlay.style.visibility = dangerOp > 0.01 ? "visible" : "hidden";
    dangerOverlay.style.opacity = dangerOp.toFixed(3);
    if (staticOverlay) {
      const staticLvl = enemy.state === "chase"
        ? Math.min(0.55, 0.14 + danger * 0.45 * (0.6 + Math.random() * 0.4))
        : danger > 0.35
          ? (danger - 0.35) * 0.32 * Math.random()
          : 0;
      staticOverlay.style.visibility = staticLvl > 0.01 ? "visible" : "hidden";
      staticOverlay.style.opacity = staticLvl.toFixed(3);
    }

    // Subtle adrenaline FOV tightening when chased
    const targetFov = enemy.state === "chase" && danger > 0.3 ? 72 + danger * 6 : 72;
    if (Math.abs(camera.fov - targetFov) > 0.1) {
      camera.fov += (targetFov - camera.fov) * Math.min(1, dt * 4);
      camera.updateProjectionMatrix();
    }

    if (danger > 0.14) {
      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        audio.playHeartbeat(danger);
        heartbeatTimer = Math.max(0.3, 1.12 - danger * 0.82);
      }
    }
  }

  // =========================================================================
  // PLAYER MOVEMENT, CROUCH, LOCKER HIDING & FLASHLIGHT
  // =========================================================================
  function isPlayerMoving() {
    return !!(
      keys["KeyW"] || keys["KeyS"] || keys["KeyA"] || keys["KeyD"] ||
      keys["ArrowUp"] || keys["ArrowDown"] || keys["ArrowLeft"] || keys["ArrowRight"] ||
      Math.hypot(touchState.moveX, touchState.moveY) > 0.12
    );
  }

  function enterLocker(locker) {
    // Ao Oni rule: sighted enemies see you climb in; Blind Stalker only hears the locker clank if very close!
    const dist = Math.hypot(player.pos.x - enemy.pos.x, player.pos.z - enemy.pos.z);
    if (enemy.type === "blind") {
      enemy.sawPlayerHide = dist < 5.5;
    } else {
      enemy.sawPlayerHide = enemy.state === "chase" && dist < 8.5 && hasLineOfSight(enemy.pos, player.pos);
    }
    enemy.spottedLocker = enemy.sawPlayerHide;
    enemy.rippingLockerTimer = 0;
    enemy.lockerLingerTimer = 0;

    player.hiding = true;
    player.crouching = false;
    player.currentLocker = locker;
    player.preHidePos.copy(player.pos);
    player.pos.copy(locker.insidePos);
    player.lockerBaseYaw = locker.baseYaw;
    player.yaw = locker.baseYaw;
    player.pitch = 0;

    // Hide 3D door while peeking through the interior vent slats overlay so view isn't blocked!
    if (locker.doorPivot) locker.doorPivot.visible = false;
    locker.doorAngle = 0;
    locker.doorTargetAngle = 0;

    audio.playLockerClank();
    lockerOverlay.classList.remove("hidden");
    stanceBadgeEl.classList.add("hidden");
    if (watcherBadgeEl) watcherBadgeEl.classList.add("hidden");
    if (heldFlashlight) heldFlashlight.group.visible = false;
  }

  function exitLocker(silent = false) {
    if (!player.hiding || !player.currentLocker) return;
    const prevLocker = player.currentLocker;
    player.pos.copy(prevLocker.exitPos);
    player.hiding = false;
    player.currentLocker = null;
    enemy.sawPlayerHide = false;
    enemy.spottedLocker = false;
    enemy.rippingLockerTimer = 0;

    if (prevLocker.doorPivot) prevLocker.doorPivot.visible = true;
    if (!silent) {
      prevLocker.doorAngle = Math.PI * 0.45;
      prevLocker.doorTargetAngle = 0;
      audio.playLockerClank();
    }
    resolveCollision(player.pos, PLAYER_RADIUS);
    lockerOverlay.classList.add("hidden");
    if (heldFlashlight) heldFlashlight.group.visible = true;
  }

  function updateExploredMap() {
    const c = worldToCell(player.pos.x, player.pos.z);
    for (let dz = -2; dz <= 2; dz++) {
      for (let dx = -2; dx <= 2; dx++) {
        const gx = c.gx + dx;
        const gz = c.gz + dz;
        if (gx >= 0 && gz >= 0 && gx < MAP_W && gz < MAP_H) {
          explored[gz][gx] = true;
        }
      }
    }
  }

  function updatePlayer(dt, elapsed) {
    player.elapsedTime += dt;
    updateExploredMap();

    let moving = false;
    let sprinting = false;

    if (!player.hiding) {
      let moveF = 0;
      let moveR = 0;
      if (keys["KeyW"] || keys["ArrowUp"]) moveF += 1;
      if (keys["KeyS"] || keys["ArrowDown"]) moveF -= 1;
      if (keys["KeyD"] || keys["ArrowRight"]) moveR += 1;
      if (keys["KeyA"] || keys["ArrowLeft"]) moveR -= 1;

      if (Math.hypot(touchState.moveX, touchState.moveY) > 0.12) {
        moveR += touchState.moveX;
        moveF += touchState.moveY;
      }

      moving = Math.hypot(moveF, moveR) > 0.08;
      const wantsSprint = !!(keys["ShiftLeft"] || keys["ShiftRight"] || touchState.sprint);
      if (wantsSprint && player.crouching) {
        player.crouching = false;
        syncTouchButtons();
      }

      sprinting = moving && wantsSprint && !player.exhausted && player.stamina > 0;
      if (godMode) {
        player.stamina = 100;
        player.exhausted = false;
      } else if (sprinting) {
        player.stamina = Math.max(0, player.stamina - 13.5 * dt);
        if (player.stamina <= 0) {
          player.exhausted = true;
          touchState.sprint = false;
          syncTouchButtons();
        }
      } else {
        player.stamina = Math.min(100, player.stamina + (moving ? 16 : 26) * dt);
        if (player.exhausted && player.stamina >= 20) player.exhausted = false;
      }

      const speed = sprinting ? 6.3 : player.crouching ? 2.2 : 3.8;

      if (moving) {
        const rawLen = Math.hypot(moveF, moveR);
        const clampedLen = Math.min(1, rawLen);
        const nf = (moveF / rawLen) * clampedLen;
        const nr = (moveR / rawLen) * clampedLen;
        const sinY = Math.sin(player.yaw);
        const cosY = Math.cos(player.yaw);

        const stepDx = (-sinY * nf + cosY * nr) * speed * dt;
        const stepDz = (-cosY * nf - sinY * nr) * speed * dt;
        // Substep movement so sprinting or frame drops can NEVER tunnel through thin doors or walls
        const substeps = Math.max(1, Math.ceil(Math.hypot(stepDx, stepDz) / 0.16));
        for (let s = 0; s < substeps; s++) {
          player.pos.x += stepDx / substeps;
          player.pos.z += stepDz / substeps;
          resolveCollision(player.pos, PLAYER_RADIUS);
        }

        const bobSpeed = sprinting ? 12.5 : player.crouching ? 5.5 : 8.0;
        player.bobPhase += dt * bobSpeed;
        const stepSin = Math.sin(player.bobPhase);
        if (stepSin < -0.75 && player.lastStepSign >= -0.75) {
          audio.playFootstep(sprinting ? "sprint" : player.crouching ? "crouch" : "walk");
        }
        player.lastStepSign = stepSin;
      } else {
        player.bobPhase = 0;
      }

      const targetEyeY = player.crouching ? CROUCH_EYE_H : STAND_EYE_H;
      player.eyeY += (targetEyeY - player.eyeY) * Math.min(1, dt * 10);
      stanceBadgeEl.classList.toggle("hidden", !player.crouching);
    } else {
      player.stamina = Math.min(100, player.stamina + 26 * dt);
      player.eyeY = STAND_EYE_H;
    }

    const bobY = moving ? Math.sin(player.bobPhase) * (sprinting ? 0.08 : 0.045) : Math.sin(elapsed * 1.4) * 0.012;
    const bobX = moving ? Math.cos(player.bobPhase * 0.5) * 0.025 : 0;

    camera.position.set(
      player.pos.x + Math.cos(player.yaw) * bobX,
      player.eyeY + bobY,
      player.pos.z - Math.sin(player.yaw) * bobX
    );
    camera.rotation.order = "YXZ";
    camera.rotation.y = player.yaw;
    camera.rotation.x = player.pitch;

    // Held 3D flashlight organic sway
    if (heldFlashlight && !player.hiding) {
      const swayX = moving ? Math.cos(player.bobPhase * 0.5) * 0.015 : Math.sin(elapsed * 1.2) * 0.004;
      const swayY = moving ? Math.abs(Math.sin(player.bobPhase)) * 0.016 : Math.cos(elapsed * 1.5) * 0.004;
      heldFlashlight.group.position.set(0.24 + swayX, -0.22 - swayY, -0.36);
      heldFlashlight.group.rotation.x = sprinting ? -0.18 : 0;
    }

    // Battery & horror flicker
    if (godMode) {
      player.battery = 100;
    } else if (player.flashlightOn && player.battery > 0) {
      player.battery = Math.max(0, player.battery - 0.95 * dt);
      if (player.battery <= 0) {
        player.flashlightOn = false;
        showToast("懐中電灯の電池が切れた……！乾電池を探せ", 3.2);
      }
    }

    const distToEnemy = enemy.group ? Math.hypot(player.pos.x - enemy.pos.x, player.pos.z - enemy.pos.z) : 99;
    let flicker = 1.0;
    if (blackoutTimer > 0) {
      blackoutTimer -= dt;
      flicker = Math.random() < 0.12 ? 0.35 : 0;
    }
    if (player.flashlightOn && player.battery > 0 && flicker > 0) {
      if (distToEnemy < 11.0 && Math.random() < (1 - distToEnemy / 11.0) * 0.38) {
        flicker = Math.random() * 0.22;
      } else if (player.battery < 18 && Math.random() < 0.14) {
        flicker = 0.25 + Math.random() * 0.5;
      }
      flashlight.intensity = 4.2 * flicker;
      fillLight.intensity = 0.48 * flicker;
      if (heldFlashlight) {
        heldFlashlight.lensMat.color.setHex(flicker > 0.3 ? 0xfff0c8 : 0x443a25);
        if (heldFlashlight.beamCone) heldFlashlight.beamCone.visible = qualityMode !== "low" && flicker > 0.25;
      }
    } else {
      flashlight.intensity = 0;
      fillLight.intensity = 0.08;
      if (heldFlashlight) {
        heldFlashlight.lensMat.color.setHex(0x1b1b1b);
        if (heldFlashlight.beamCone) heldFlashlight.beamCone.visible = false;
      }
    }

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(camera.quaternion);
    flashlight.position.copy(camera.position).addScaledVector(right, 0.18).add(new THREE.Vector3(0, -0.14, 0));
    flashlightTarget.position.copy(camera.position).addScaledVector(forward, 10);
    fillLight.position.copy(camera.position).addScaledVector(forward, 0.35);

    batteryBar.style.width = `${player.battery.toFixed(1)}%`;
    batteryPct.textContent = `${Math.ceil(player.battery)}%`;
    staminaBar.style.width = `${player.stamina.toFixed(1)}%`;
    staminaPct.textContent = `${Math.ceil(player.stamina)}%`;
  }

  // =========================================================================
  // INTERACTABLES, DOORS & POOLED LIGHTING
  // =========================================================================
  function updateWorldDynamics(dt, elapsed) {
    // Animate doors & 3D locker doors smoothly
    for (const d of doors) {
      const target = d.isOpen ? d.openAngle : d.closedAngle;
      d.currentAngle += (target - d.currentAngle) * Math.min(1, dt * 8);
      d.pivot.rotation.y = d.currentAngle;
    }
    for (const lk of lockers) {
      if (!lk.doorPivot) continue;
      lk.doorAngle += (lk.doorTargetAngle - lk.doorAngle) * Math.min(1, dt * 11);
      lk.doorPivot.rotation.y = -lk.doorAngle;
    }

    // Float collectibles gently
    for (const item of interactables) {
      if (item.collected) continue;
      if (item.type === "fuse" || item.type === "keycard") {
        item.mesh.rotation.y += dt * 1.4;
        item.mesh.position.y = (item.type === "fuse" ? 0.9 : 0.87) + Math.sin(elapsed * 2.5) * 0.04;
      }
    }

    // Gently drift dust motes
    if (dustPoints && dustPoints.visible) {
      dustPoints.position.y = Math.sin(elapsed * 0.45) * 0.18;
    }

    // Pooled nearest ceiling lamp light (only 1 PointLight for all lamps = 60 FPS!)
    let nearestLamp = null;
    let nearestDist = Infinity;
    const lampBulbOn = player.powerRestored ? currentStage.poweredBulbHex : currentStage.lampBulbHex;
    const lampLightCol = player.powerRestored ? currentStage.poweredLampColor : currentStage.lampColor;
    for (const lamp of ceilingLamps) {
      const n = Math.sin(elapsed * 7.2 + lamp.phase) * Math.sin(elapsed * 18.5 + lamp.phase * 0.6);
      const on = player.powerRestored ? n > -0.75 : n > -0.35;
      lamp.bulbMat.color.setHex(on ? lampBulbOn : 0x222625);
      const d = lamp.pos.distanceToSquared(player.pos);
      if (d < nearestDist) {
        nearestDist = d;
        nearestLamp = { lamp, on };
      }
    }
    if (nearestLamp) {
      envLight.position.copy(nearestLamp.lamp.pos);
      envLight.color.setHex(lampLightCol);
      envLight.intensity = nearestLamp.on ? 0.9 : 0.08;
    }

    // Crosshair interact detection
    if (player.hiding) {
      currentInteractable = null;
      crosshair.classList.remove("active");
      interactPrompt.classList.add("hidden");
      if (tbtnInteract) {
        tbtnInteract.classList.add("ready");
        tbtnInteract.textContent = "🚪 ロッカーから出る";
      }
      return;
    }

    const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    let best = null;
    let bestScore = -1;
    for (const item of interactables) {
      if (item.collected) continue;
      const toItem = new THREE.Vector3().subVectors(item.pos, camera.position);
      const dist = toItem.length();
      if (dist > 2.65) continue;
      toItem.normalize();
      const dot = camDir.dot(toItem);
      if (dot > 0.8 && dot > bestScore) {
        bestScore = dot;
        best = item;
      }
    }

    currentInteractable = best;
    if (best) {
      crosshair.classList.add("active");
      interactPrompt.textContent = best.label;
      interactPrompt.classList.remove("hidden");
      if (tbtnInteract) {
        tbtnInteract.classList.add("ready");
        tbtnInteract.textContent = "✋ " + best.label.replace(/^\[E\]\s*/, "");
      }
    } else {
      crosshair.classList.remove("active");
      interactPrompt.classList.add("hidden");
      if (tbtnInteract) {
        tbtnInteract.classList.remove("ready");
        tbtnInteract.textContent = "✋ 調べる";
      }
    }
  }

  function updateObjectiveHUD() {
    const needed = currentStage.fusesNeeded;
    const dirRoom = currentStage.directorRoomName;
    const exitBase = currentStage.exitLabelBase;

    if (stageBadgeEl) {
      stageBadgeEl.textContent = `${currentStage.code} / ${STAGES.length} ― ${currentStage.name}`;
    }
    fuseCountEl.textContent = String(player.fuses);
    if (fuseTotalEl) fuseTotalEl.textContent = String(needed);
    powerStatusEl.textContent = player.powerRestored ? "ON" : "OFF";
    powerStatusEl.className = player.powerRestored ? "status-on" : "status-off";
    cardStatusEl.textContent = player.hasKeycard ? "所持" : "未入手";
    cardStatusEl.className = player.hasKeycard ? "status-on" : "status-off";
    noteCountEl.textContent = String(player.collectedNotes.length);
    if (noteTotalEl) noteTotalEl.textContent = String(NOTES_DATA.length);

    if (!player.powerRestored) {
      if (player.fuses < needed) {
        objectiveText.textContent = `目標: ヒューズを${needed}本探し、配電盤で非常電源を復旧せよ（現在 ${player.fuses}/${needed}）`;
      } else {
        objectiveText.textContent = "目標: 配電盤へ向かい、非常電源を復旧せよ！";
      }
    } else if (!player.hasKeycard) {
      objectiveText.textContent = `目標: 通電した北東の「${dirRoom}」でカードキーを入手せよ！`;
    } else {
      objectiveText.textContent = `目標: 準備完了！西側の「${exitBase}」から脱出せよ！`;
    }

    // Update breaker & exit prompt labels dynamically
    const breaker = interactables.find((i) => i.type === "breaker");
    if (breaker && !player.powerRestored) {
      breaker.label = player.fuses >= needed
        ? "[E] ヒューズを装着し非常電源を起動する！"
        : `[E] 配電盤（ヒューズ不足: ${player.fuses}/${needed}）`;
    }
    if (exitDoorObj) {
      if (player.powerRestored && player.hasKeycard) {
        exitDoorObj.label = `[E] カードキーを使って「${exitBase}」から脱出する！`;
      } else if (player.powerRestored) {
        exitDoorObj.label = `[E] ${exitBase}（${dirRoom}のカードキーが必要）`;
      } else {
        exitDoorObj.label = `[E] ${exitBase}（電源OFF・配電盤で復旧が必要）`;
      }
    }
  }

  function performInteract() {
    if (gameState !== "playing") return;
    if (player.hiding) {
      exitLocker();
      return;
    }
    if (!currentInteractable) return;
    const item = currentInteractable;

    if (item.type === "locker") {
      enterLocker(item);
    } else if (item.type === "door") {
      if (!item.unlocked) {
        audio.playDoorLocked();
        showToast("電子ロックがかかっている。先に配電室で非常電源を復旧させよう。", 3.2);
      } else {
        item.isOpen = !item.isOpen;
        item.label = item.isOpen ? "[E] 扉を閉める" : "[E] 扉を開ける";
        audio.playDoorCreak(item.isOpen);
        notifyEnemyOfNoise(item.pos, 15.0, "扉の開閉音に被験体00が反応した！しゃがんで離れろ！");
      }
    } else if (item.type === "fuse") {
      item.collected = true;
      item.mesh.visible = false;
      player.fuses++;
      const needed = currentStage.fusesNeeded;
      audio.playItemPickup();
      updateObjectiveHUD();
      if (player.fuses === 1) {
        // Scripted psychological scare: bulb shatters + brief blackout!
        blackoutTimer = 1.35;
        audio.playBulbShatter((Math.random() - 0.5) * 1.4);
        audio.playStaticBurst(0.75);
        showToast(`高圧ヒューズを手に入れた（1 / ${needed}）――どこかで蛍光灯が割れた！`, 3.8);
      } else if (player.fuses < needed) {
        showToast(`高圧ヒューズを手に入れた（${player.fuses} / ${needed}）――あと${needed - player.fuses}本だ！`, 3.2);
      } else {
        showToast(`ヒューズが${needed}本すべて揃った！配電盤へ向かえ！`, 3.5);
      }
    } else if (item.type === "breaker") {
      if (player.powerRestored) return;
      const needed = currentStage.fusesNeeded;
      if (player.fuses < needed) {
        audio.playDoorLocked();
        showToast(`ヒューズが足りない（${player.fuses}/${needed}）。フロア内の医療ワゴンを探そう。`, 3.2);
      } else {
        player.powerRestored = true;
        item.collected = true;
        if (item.lever) item.lever.rotation.x = 0.7;
        if (breakerLedMat) breakerLedMat.color.setHex(0x4cff88);
        if (electronicDoor) {
          electronicDoor.unlocked = true;
          electronicDoor.label = `[E] ${currentStage.directorRoomName}の扉を開ける`;
          if (electronicDoor.ledMat) electronicDoor.ledMat.color.setHex(0x4cff88);
        }
        if (exitSignMat) {
          exitSignMat.map = HorrorTextures.createExitSignTexture("powered");
          exitSignMat.needsUpdate = true;
        }
        audio.playPowerRestore();
        updateObjectiveHUD();
        showToast(`非常電源が復旧した！「${currentStage.directorRoomName}」のロックが解除――しかし起動音に奴が反応した！`, 4.5);

        // Alert enemy to the breaker room!
        enemy.state = "investigate";
        enemy.lastSeenPos = player.pos.clone();
        enemy.pathTimer = 0;
      }
    } else if (item.type === "keycard") {
      item.collected = true;
      item.mesh.visible = false;
      player.hasKeycard = true;
      audio.playKeycardPickup();
      if (exitSignMat) {
        exitSignMat.map = HorrorTextures.createExitSignTexture("unlocked");
        exitSignMat.needsUpdate = true;
      }
      updateObjectiveHUD();
      showToast(`マスターカードキーを入手！西の「${currentStage.exitLabelBase}」から脱出しろ！`, 4.2);
    } else if (item.type === "battery") {
      item.collected = true;
      item.mesh.visible = false;
      player.battery = Math.min(100, player.battery + 45);
      audio.playItemPickup();
      showToast("乾電池を拾った（ライト残量 +45%）", 2.4);
    } else if (item.type === "note") {
      item.collected = true;
      item.mesh.visible = false;
      player.collectedNotes.push(item.data);
      updateObjectiveHUD();
      audio.playPaperRustle();
      openNoteModal(item.data);
    } else if (item.type === "exit") {
      if (player.powerRestored && player.hasKeycard) {
        audio.playDoorUnlock();
        triggerVictory();
      } else {
        audio.playDoorLocked();
        showToast(
          !player.powerRestored
            ? "電源が落ちている。まず配電盤で非常電源を復旧させろ。"
            : `電子ロック解除には「${currentStage.directorRoomName}」のカードキーが必要だ。`,
          3.2
        );
      }
    }
  }

  // =========================================================================
  // HAND-DRAWN FLOOR MAP RENDERER
  // =========================================================================
  function renderFloorMap() {
    const ctx = mapCanvas.getContext("2d");
    const W = mapCanvas.width;
    const H = mapCanvas.height;
    const pad = 16;
    const cellPx = (W - pad * 2) / MAP_W;

    ctx.fillStyle = "#171511";
    ctx.fillRect(0, 0, W, H);

    // Subtle blueprint grid
    ctx.strokeStyle = "rgba(180, 165, 130, 0.06)";
    ctx.lineWidth = 1;
    for (let i = 0; i <= MAP_W; i++) {
      const p = pad + i * cellPx;
      ctx.beginPath();
      ctx.moveTo(p, pad);
      ctx.lineTo(p, H - pad);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(pad, p);
      ctx.lineTo(W - pad, p);
      ctx.stroke();
    }

    // Draw explored floor & walls
    for (let gz = 0; gz < MAP_H; gz++) {
      for (let gx = 0; gx < MAP_W; gx++) {
        if (!explored[gz][gx]) continue;
        const ch = MAP_ROWS[gz][gx];
        const x = pad + gx * cellPx;
        const y = pad + gz * cellPx;

        if (ch === "#") {
          ctx.fillStyle = "#3a352b";
          ctx.fillRect(x, y, cellPx, cellPx);
        } else {
          ctx.fillStyle = "#26231c";
          ctx.fillRect(x + 0.5, y + 0.5, cellPx - 1, cellPx - 1);
          if (ch === "H") {
            ctx.fillStyle = "#5aa3c9";
            ctx.beginPath();
            ctx.arc(x + cellPx / 2, y + cellPx / 2, 3.8, 0, Math.PI * 2);
            ctx.fill();
          } else if (ch === "P" || ch === "E" || ch === "C") {
            ctx.fillStyle = "#f0c254";
            ctx.beginPath();
            ctx.arc(x + cellPx / 2, y + cellPx / 2, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // Room labels
    ctx.font = "11px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const r of ROOM_LABELS) {
      const rgx = Math.floor(r.gx);
      const rgz = Math.floor(r.gz);
      if (!r.alwaysShow && !(explored[rgz] && explored[rgz][rgx])) continue;
      const rx = pad + (r.gx + 0.5) * cellPx;
      const ry = pad + (r.gz + 0.5) * cellPx;
      ctx.fillStyle = "rgba(10,10,10,0.72)";
      ctx.fillRect(rx - 32, ry - 8, 64, 15);
      ctx.fillStyle = "#dfd5be";
      ctx.fillText(r.name, rx, ry);
    }

    // In God Mode, also reveal Patient 09's live position on the floor map as a red dot!
    if (godMode && enemy.group) {
      const ex = pad + (enemy.pos.x / CELL_SIZE) * cellPx;
      const ey = pad + (enemy.pos.z / CELL_SIZE) * cellPx;
      ctx.fillStyle = "#ff3838";
      ctx.beginPath();
      ctx.arc(ex, ey, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player marker & direction
    const px = pad + (player.pos.x / CELL_SIZE) * cellPx;
    const py = pad + (player.pos.z / CELL_SIZE) * cellPx;
    ctx.fillStyle = "#6ce096";
    ctx.beginPath();
    ctx.arc(px, py, 5, 0, Math.PI * 2);
    ctx.fill();

    const dirX = -Math.sin(player.yaw);
    const dirZ = -Math.cos(player.yaw);
    ctx.strokeStyle = "#6ce096";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + dirX * 11, py + dirZ * 11);
    ctx.stroke();
  }

  // =========================================================================
  // STATE TRANSITIONS & MODALS
  // =========================================================================
  function requestLock() {
    if (isTouchDevice) return; // Mobile uses touch look instead of Pointer Lock
    if (renderer && renderer.domElement && renderer.domElement.requestPointerLock) {
      renderer.domElement.requestPointerLock();
    }
  }

  function setTouchControlsVisible(visible) {
    if (!touchControlsEl) return;
    if (visible && isTouchDevice) {
      touchControlsEl.classList.remove("hidden");
    } else {
      touchControlsEl.classList.add("hidden");
      resetTouchInput();
    }
  }

  function resetTouchInput() {
    touchState.moveX = 0;
    touchState.moveY = 0;
    touchState.joyId = null;
    touchState.lookId = null;
    if (joyKnob) joyKnob.style.transform = "translate(-50%, -50%)";
  }

  function syncTouchButtons() {
    if (tbtnSprint) tbtnSprint.classList.toggle("active", touchState.sprint);
    if (tbtnCrouch) tbtnCrouch.classList.toggle("active", player.crouching);
    if (tbtnLight) tbtnLight.classList.toggle("active", player.flashlightOn && player.battery > 0);
  }

  function exitLock() {
    if (document.pointerLockElement && document.exitPointerLock) {
      document.exitPointerLock();
    }
  }

  function resetGame() {
    player.eyeY = STAND_EYE_H;
    player.crouching = false;
    player.hiding = false;
    player.currentLocker = null;
    player.stamina = 100;
    player.exhausted = false;
    player.battery = 100;
    player.flashlightOn = true;
    player.bobPhase = 0;
    player.fuses = 0;
    player.powerRestored = false;
    player.hasKeycard = false;
    player.collectedNotes = [];
    player.elapsedTime = 0;

    lockerOverlay.classList.add("hidden");
    stanceBadgeEl.classList.add("hidden");
    if (watcherBadgeEl) watcherBadgeEl.classList.add("hidden");
    if (heldFlashlight) heldFlashlight.group.visible = true;
    dangerOverlay.style.opacity = "0";
    toastEl.classList.add("hidden");

    buildWorld();
    updateObjectiveHUD();
  }

  function startCampaignFrom(stageIdx) {
    campaignElapsedTime = 0;
    campaignNotesFound = 0;
    campaignNotesTotal = 0;
    campaignStagesCleared = 0;
    loadStageConfig(stageIdx);
    startCurrentStage();
  }

  function startCurrentStage() {
    audio.init();
    audio.startAmbient();
    resetGame();

    titleScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    gameoverScreen.classList.add("hidden");
    if (stageClearScreen) stageClearScreen.classList.add("hidden");
    victoryScreen.classList.add("hidden");
    noteModal.classList.add("hidden");
    mapModal.classList.add("hidden");
    hud.classList.remove("hidden");
    if (bodycamFrame) bodycamFrame.classList.remove("hidden");
    if (jumpscareOverlay) jumpscareOverlay.classList.add("hidden");
    if (staticOverlay) staticOverlay.style.opacity = "0";

    touchState.sprint = false;
    syncTouchButtons();
    gameState = "playing";
    setTouchControlsVisible(true);
    clock.getDelta();
    requestLock();
    showToast(`${currentStage.code}「${currentStage.name}」― ${currentStage.enemyName}：${currentStage.enemyHint}`, 4.8);
  }

  function returnToTitle() {
    gameState = "title";
    setTouchControlsVisible(false);
    exitLock();
    audio.stopAmbient();
    hud.classList.add("hidden");
    if (bodycamFrame) bodycamFrame.classList.add("hidden");
    if (jumpscareOverlay) jumpscareOverlay.classList.add("hidden");
    if (staticOverlay) staticOverlay.style.opacity = "0";
    dangerOverlay.style.opacity = "0";
    pauseScreen.classList.add("hidden");
    gameoverScreen.classList.add("hidden");
    if (stageClearScreen) stageClearScreen.classList.add("hidden");
    victoryScreen.classList.add("hidden");
    noteModal.classList.add("hidden");
    mapModal.classList.add("hidden");
    loadStageConfig(selectedStartStage);
    resetGame();
    titleScreen.classList.remove("hidden");
  }

  function openNoteModal(noteData) {
    gameState = "note";
    setTouchControlsVisible(false);
    exitLock();
    noteTitleEl.textContent = noteData.title;
    noteIndexEl.textContent = `${player.collectedNotes.length} / ${NOTES_DATA.length}`;
    noteBodyEl.textContent = noteData.body;
    noteModal.classList.remove("hidden");
  }

  function closeNoteModal() {
    noteModal.classList.add("hidden");
    gameState = "playing";
    setTouchControlsVisible(true);
    clock.getDelta();
    requestLock();
  }

  function openMapModal() {
    gameState = "map";
    setTouchControlsVisible(false);
    exitLock();
    pauseScreen.classList.add("hidden");
    if (mapModalTitleEl) {
      mapModalTitleEl.textContent = `${currentStage.code}: ${currentStage.name} 見取り図 ＆ 記録`;
    }
    renderFloorMap();

    notesListEl.innerHTML = "";
    if (player.collectedNotes.length === 0) {
      notesListEl.innerHTML = `<p class="muted">まだメモを拾っていない。</p>`;
    } else {
      player.collectedNotes.forEach((n) => {
        const div = document.createElement("div");
        div.className = "note-archive-item";
        div.innerHTML = `<h4>${n.title}</h4><p>${n.body}</p>`;
        notesListEl.appendChild(div);
      });
    }
    mapModal.classList.remove("hidden");
  }

  function closeMapModal() {
    mapModal.classList.add("hidden");
    gameState = "playing";
    setTouchControlsVisible(true);
    clock.getDelta();
    requestLock();
  }

  function triggerJumpScare() {
    gameState = "jumpscare";
    setTouchControlsVisible(false);
    jumpscareTimer = 1.05;
    audio.playJumpScare();
    dangerOverlay.style.opacity = "0.95";
    hud.classList.add("hidden");
    lockerOverlay.classList.add("hidden");
    if (watcherBadgeEl) watcherBadgeEl.classList.add("hidden");
    if (bodycamFrame) bodycamFrame.classList.add("hidden");
    if (jumpscareImg) {
      if (enemy.texSet && enemy.texSet.jumpscareSrc) {
        jumpscareImg.src = enemy.texSet.jumpscareSrc;
      }
      jumpscareImg.style.filter =
        enemy.type === "watcher"
          ? "contrast(1.45) saturate(0.85)"
          : enemy.type === "blind"
            ? "contrast(1.38) saturate(1.15)"
            : "contrast(1.35) saturate(0.75)";
    }
    if (jumpscareOverlay) jumpscareOverlay.classList.remove("hidden");
  }

  function finishGameOver() {
    gameState = "gameover";
    setTouchControlsVisible(false);
    exitLock();
    audio.stopAmbient();
    if (jumpscareOverlay) jumpscareOverlay.classList.add("hidden");
    if (staticOverlay) staticOverlay.style.opacity = "0";
    if (gameoverReasonEl) {
      gameoverReasonEl.textContent = currentStage.enemyDeathText || `暗闇の「${currentStage.enemyName}」に捕まった――`;
    }
    gameoverStats.innerHTML =
      `${currentStage.code}：${currentStage.name}　｜　生存時間: ${formatTime(player.elapsedTime)}<br>` +
      `ヒューズ: ${player.fuses}/${currentStage.fusesNeeded}　｜　非常電源: ${player.powerRestored ? "復旧済" : "未復旧"}　｜　メモ: ${player.collectedNotes.length}/${NOTES_DATA.length}`;
    gameoverScreen.classList.remove("hidden");
  }

  function triggerVictory() {
    setTouchControlsVisible(false);
    exitLock();
    audio.stopAmbient();
    hud.classList.add("hidden");
    if (bodycamFrame) bodycamFrame.classList.add("hidden");
    if (staticOverlay) staticOverlay.style.opacity = "0";
    dangerOverlay.style.opacity = "0";

    campaignElapsedTime += player.elapsedTime;
    campaignNotesFound += player.collectedNotes.length;
    campaignNotesTotal += NOTES_DATA.length;
    campaignStagesCleared++;

    if (currentStageIndex < STAGES.length - 1 && stageClearScreen) {
      gameState = "stageclear";
      const nextSt = STAGES[currentStageIndex + 1];
      if (stageClearSubEl) stageClearSubEl.textContent = `${currentStage.name} ― 突破`;
      if (stageClearTitleEl) stageClearTitleEl.textContent = currentStage.clearTitle || `${currentStage.code} CLEAR`;
      if (stageClearTextEl) stageClearTextEl.textContent = currentStage.clearText || "";
      if (stageClearStatsEl) {
        stageClearStatsEl.innerHTML =
          `クリアタイム: ${formatTime(player.elapsedTime)}　｜　メモ: ${player.collectedNotes.length}/${NOTES_DATA.length}<br>` +
          `次のフロア: <strong>${nextSt.code}「${nextSt.name}」</strong>（ヒューズ ${nextSt.fusesNeeded}本）<br>` +
          `出現する脅威: <strong>${nextSt.enemyName}</strong>`;
      }
      const nextBtn = document.getElementById("btn-next-stage");
      if (nextBtn) nextBtn.textContent = `${nextSt.code}「${nextSt.name}」へ進む`;
      stageClearScreen.classList.remove("hidden");
      return;
    }

    gameState = "victory";
    if (victoryStoryEl) {
      victoryStoryEl.textContent = currentStage.clearText || "正面玄関の防火シャッターが開き、あなたは封鎖病棟09から完全に生還した。";
    }
    if (campaignStagesCleared > 1) {
      victoryStats.innerHTML =
        `最終ステージタイム: ${formatTime(player.elapsedTime)}<br>` +
        `通算脱出タイム（${campaignStagesCleared}ステージ）: <strong>${formatTime(campaignElapsedTime)}</strong><br>` +
        `通算メモ回収: ${campaignNotesFound} / ${campaignNotesTotal}`;
    } else {
      victoryStats.innerHTML =
        `${currentStage.code}（${currentStage.name}）脱出タイム: ${formatTime(player.elapsedTime)}<br>` +
        `回収したメモ: ${player.collectedNotes.length} / ${NOTES_DATA.length}`;
    }
    victoryScreen.classList.remove("hidden");
  }

  // =========================================================================
  // INPUT & SETTINGS LISTENERS
  // =========================================================================
  document.addEventListener("pointerlockchange", () => {
    isPointerLocked = document.pointerLockElement === renderer.domElement;
    if (!isTouchDevice && !isPointerLocked && gameState === "playing") {
      gameState = "paused";
      pauseScreen.classList.remove("hidden");
    }
  });

  // Auto-enable touch controls if user touches screen on hybrid devices
  window.addEventListener("touchstart", () => {
    if (!isTouchDevice) enableTouchMode();
  }, { passive: true, once: true });

  // Virtual Analog Joystick (multi-touch isolated by identifier)
  if (touchJoystick) {
    const updateJoy = (t) => {
      const rect = touchJoystick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.42;
      let dx = t.clientX - cx;
      let dy = t.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      touchState.moveX = dx / maxR;
      touchState.moveY = -dy / maxR; // screen up = move forward (+1)
      if (joyKnob) {
        joyKnob.style.transform = `translate(calc(-50% + ${dx.toFixed(1)}px), calc(-50% + ${dy.toFixed(1)}px))`;
      }
    };

    touchJoystick.addEventListener("touchstart", (e) => {
      e.preventDefault();
      if (touchState.joyId !== null) return;
      const t = e.changedTouches[0];
      touchState.joyId = t.identifier;
      updateJoy(t);
    }, { passive: false });

    touchJoystick.addEventListener("touchmove", (e) => {
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.joyId) {
          updateJoy(e.changedTouches[i]);
          break;
        }
      }
    }, { passive: false });

    const endJoy = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.joyId) {
          touchState.joyId = null;
          touchState.moveX = 0;
          touchState.moveY = 0;
          if (joyKnob) joyKnob.style.transform = "translate(-50%, -50%)";
          break;
        }
      }
    };
    touchJoystick.addEventListener("touchend", endJoy);
    touchJoystick.addEventListener("touchcancel", endJoy);
  }

  // Touch Camera Look Zone (drag anywhere outside joystick/buttons)
  if (touchLookZone) {
    touchLookZone.addEventListener("touchstart", (e) => {
      if (gameState !== "playing") return;
      e.preventDefault();
      if (touchState.lookId !== null) return;
      const t = e.changedTouches[0];
      touchState.lookId = t.identifier;
      touchState.lastLookX = t.clientX;
      touchState.lastLookY = t.clientY;
    }, { passive: false });

    touchLookZone.addEventListener("touchmove", (e) => {
      if (gameState !== "playing") return;
      e.preventDefault();
      for (let i = 0; i < e.changedTouches.length; i++) {
        const t = e.changedTouches[i];
        if (t.identifier === touchState.lookId) {
          const dx = t.clientX - touchState.lastLookX;
          const dy = t.clientY - touchState.lastLookY;
          touchState.lastLookX = t.clientX;
          touchState.lastLookY = t.clientY;

          const touchSens = 0.0046 * lookSensitivity;
          player.yaw -= dx * touchSens;
          player.pitch -= dy * touchSens;

          if (player.hiding) {
            let rel = player.yaw - player.lockerBaseYaw;
            while (rel > Math.PI) rel -= Math.PI * 2;
            while (rel < -Math.PI) rel += Math.PI * 2;
            rel = Math.max(-0.55, Math.min(0.55, rel));
            player.yaw = player.lockerBaseYaw + rel;
            player.pitch = Math.max(-0.35, Math.min(0.35, player.pitch));
          } else {
            player.pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, player.pitch));
          }
          break;
        }
      }
    }, { passive: false });

    const endLook = (e) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === touchState.lookId) {
          touchState.lookId = null;
          break;
        }
      }
    };
    touchLookZone.addEventListener("touchend", endLook);
    touchLookZone.addEventListener("touchcancel", endLook);
  }

  // Mobile Action Buttons
  const bindTouchBtn = (el, handler) => {
    if (!el) return;
    el.addEventListener("touchstart", (e) => {
      e.preventDefault();
      e.stopPropagation();
      handler();
    }, { passive: false });
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      if (!isTouchDevice) handler();
    });
  };

  bindTouchBtn(tbtnInteract, () => {
    performInteract();
  });
  bindTouchBtn(tbtnLight, () => {
    if (gameState !== "playing") return;
    if (player.battery > 0) {
      player.flashlightOn = !player.flashlightOn;
      audio.playFlashlightClick();
    } else {
      audio.playFlashlightClick();
      showToast("電池が切れている……", 1.8);
    }
    syncTouchButtons();
  });
  bindTouchBtn(tbtnSprint, () => {
    if (gameState !== "playing" || player.hiding) return;
    touchState.sprint = !touchState.sprint;
    if (touchState.sprint) player.crouching = false;
    syncTouchButtons();
  });
  bindTouchBtn(tbtnCrouch, () => {
    if (gameState !== "playing" || player.hiding) return;
    player.crouching = !player.crouching;
    if (player.crouching) touchState.sprint = false;
    syncTouchButtons();
  });
  bindTouchBtn(tbtnMap, () => {
    if (gameState === "playing") openMapModal();
  });
  bindTouchBtn(tbtnPause, () => {
    if (gameState === "playing") {
      gameState = "paused";
      setTouchControlsVisible(false);
      pauseScreen.classList.remove("hidden");
    }
  });

  document.addEventListener("mousemove", (e) => {
    if (!isPointerLocked || gameState !== "playing") return;
    const sens = 0.0022 * lookSensitivity;
    // Clamp abnormal Pointer Lock spikes that can snap camera 180 degrees
    const mx = Math.max(-120, Math.min(120, e.movementX || 0));
    const my = Math.max(-120, Math.min(120, e.movementY || 0));
    player.yaw -= mx * sens;
    player.pitch -= my * sens;

    if (player.hiding) {
      // Constrain head peek angle inside locker
      let rel = player.yaw - player.lockerBaseYaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      rel = Math.max(-0.55, Math.min(0.55, rel));
      player.yaw = player.lockerBaseYaw + rel;
      player.pitch = Math.max(-0.35, Math.min(0.35, player.pitch));
    } else {
      player.pitch = Math.max(-Math.PI / 2.2, Math.min(Math.PI / 2.2, player.pitch));
    }
  });

  let secretBuf = "";
  let titleTapCount = 0;
  let titleTapTimer = 0;
  const gameTitleEl = document.querySelector(".game-title");
  if (gameTitleEl) {
    const onTitleTap = () => {
      const now = Date.now();
      if (now - titleTapTimer > 1600) titleTapCount = 0;
      titleTapTimer = now;
      titleTapCount++;
      if (titleTapCount >= 5) {
        titleTapCount = 0;
        toggleGodMode();
        const jp = document.querySelector(".jp-title");
        if (jp) jp.textContent = godMode ? "― 封鎖病棟 09 [GOD MODE] ―" : "― 封鎖病棟 09 ―";
      }
    };
    gameTitleEl.addEventListener("click", onTitleTap);
  }

  document.addEventListener("keydown", (e) => {
    keys[e.code] = true;

    // Secret God Mode triggers: F9 OR typing "god"
    if (e.code === "F9") {
      e.preventDefault();
      toggleGodMode();
      return;
    }
    if (e.key && e.key.length === 1) {
      secretBuf = (secretBuf + e.key.toLowerCase()).slice(-3);
      if (secretBuf === "god") {
        secretBuf = "";
        toggleGodMode();
      }
    }

    if (e.code === "Tab") {
      e.preventDefault();
      if (gameState === "playing") openMapModal();
      else if (gameState === "map") closeMapModal();
      return;
    }

    if (gameState === "note") {
      if (e.code === "KeyE" || e.code === "Space" || e.code === "Escape") {
        e.preventDefault();
        closeNoteModal();
      }
      return;
    }

    if (gameState === "playing") {
      if (e.code === "KeyF") {
        if (player.battery > 0) {
          player.flashlightOn = !player.flashlightOn;
          audio.playFlashlightClick();
        } else {
          audio.playFlashlightClick();
          showToast("電池が切れている……", 1.8);
        }
      } else if (e.code === "KeyE") {
        performInteract();
      } else if (e.code === "KeyC" || e.code === "ControlLeft") {
        if (!player.hiding) player.crouching = !player.crouching;
      } else if (e.code === "KeyM") {
        const isMuted = audio.toggleMute();
        syncVolumeUI();
        showToast(
          isMuted
            ? "🔇 ミュート ON"
            : `🔊 BGM ${Math.round(audio.bgmVolume * 100)}% / SE ${Math.round(audio.sfxVolume * 100)}%`,
          1.8
        );
      }
    }
  });

  document.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  document.addEventListener("mousedown", (e) => {
    if (e.button !== 0 || isTouchDevice) return;
    if (gameState === "playing") {
      if (!isPointerLocked) requestLock();
      else performInteract();
    }
  });

  // Synced BGM & SE Volume Controls
  const bgmSliders = document.querySelectorAll("[data-bgm-slider]");
  const bgmValues = document.querySelectorAll("[data-bgm-value]");
  const sfxSliders = document.querySelectorAll("[data-sfx-slider]");
  const sfxValues = document.querySelectorAll("[data-sfx-value]");
  const muteButtons = document.querySelectorAll("[data-mute-btn]");

  function syncVolumeUI() {
    const bgmPct = Math.round(audio.bgmVolume * 100);
    const sfxPct = Math.round(audio.sfxVolume * 100);
    const maxPct = Math.max(bgmPct, sfxPct);
    const icon = audio.muted || maxPct === 0 ? "🔇" : maxPct < 45 ? "🔉" : "🔊";

    bgmSliders.forEach((s) => { s.value = String(audio.muted ? 0 : bgmPct); });
    bgmValues.forEach((el) => { el.textContent = audio.muted ? "OFF" : `${bgmPct}%`; });
    sfxSliders.forEach((s) => { s.value = String(audio.muted ? 0 : sfxPct); });
    sfxValues.forEach((el) => { el.textContent = audio.muted ? "OFF" : `${sfxPct}%`; });
    muteButtons.forEach((btn) => { btn.textContent = icon; });
  }

  bgmSliders.forEach((slider) => {
    slider.addEventListener("input", (e) => {
      audio.setBgmVolume(Number(e.target.value) / 100);
      syncVolumeUI();
    });
  });

  sfxSliders.forEach((slider) => {
    slider.addEventListener("input", (e) => {
      audio.setSfxVolume(Number(e.target.value) / 100);
      syncVolumeUI();
    });
  });

  muteButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      audio.toggleMute();
      syncVolumeUI();
    });
  });

  // Synced Look Sensitivity Controls (PC Mouse & Mobile Touch)
  const sensSliders = document.querySelectorAll("[data-sens-slider]");
  const sensValues = document.querySelectorAll("[data-sens-value]");
  function syncSensitivityUI() {
    const pct = Math.round(lookSensitivity * 100);
    sensSliders.forEach((s) => { s.value = String(pct); });
    sensValues.forEach((el) => { el.textContent = `${pct}%`; });
  }
  sensSliders.forEach((slider) => {
    slider.addEventListener("input", (e) => {
      lookSensitivity = Math.max(0.3, Math.min(2.5, Number(e.target.value) / 100));
      try {
        localStorage.setItem("blackward_sens", String(lookSensitivity));
      } catch (_) { }
      syncSensitivityUI();
    });
  });

  // Synced Graphics Quality Controls
  const qualityButtons = document.querySelectorAll("[data-quality]");
  function syncQualityUI() {
    qualityButtons.forEach((b) => {
      b.classList.toggle("active", b.dataset.quality === qualityMode);
    });
  }
  qualityButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      qualityMode = btn.dataset.quality;
      applyQualitySettings();
      syncQualityUI();
    });
  });

  // Synced Fullscreen Toggle
  const fullscreenButtons = document.querySelectorAll("[data-fullscreen-btn]");
  function syncFullscreenUI() {
    const isFs = !!document.fullscreenElement;
    fullscreenButtons.forEach((btn) => {
      btn.textContent = isFs ? "⛶ フルスクリーン解除" : "⛶ フルスクリーン";
      btn.classList.toggle("active", isFs);
    });
  }
  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      const el = document.documentElement;
      if (el.requestFullscreen) {
        el.requestFullscreen()
          .then(() => {
            if (isTouchDevice && screen.orientation && screen.orientation.lock) {
              screen.orientation.lock("landscape").catch(() => { });
            }
          })
          .catch(() => { });
      }
    } else {
      if (document.exitFullscreen) document.exitFullscreen().catch(() => { });
    }
  }
  fullscreenButtons.forEach((btn) => {
    btn.addEventListener("click", toggleFullscreen);
  });
  document.addEventListener("fullscreenchange", () => {
    syncFullscreenUI();
    resizeRenderer();
  });

  // Stage Select Buttons on Title Screen (live 3D background preview!)
  const stageButtons = document.querySelectorAll("[data-stage]");
  function syncStageSelectUI() {
    stageButtons.forEach((b) => {
      b.classList.toggle("active", Number(b.dataset.stage) === selectedStartStage);
    });
  }
  stageButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedStartStage = Number(btn.dataset.stage) || 0;
      syncStageSelectUI();
      if (gameState === "title" && textures) {
        loadStageConfig(selectedStartStage);
        resetGame();
      }
    });
  });

  syncVolumeUI();
  syncSensitivityUI();
  syncQualityUI();
  syncFullscreenUI();
  syncStageSelectUI();

  // Buttons
  document.getElementById("btn-start").addEventListener("click", () => startCampaignFrom(selectedStartStage));
  document.getElementById("btn-resume").addEventListener("click", () => {
    pauseScreen.classList.add("hidden");
    gameState = "playing";
    setTouchControlsVisible(true);
    clock.getDelta();
    requestLock();
  });
  document.getElementById("btn-open-map").addEventListener("click", openMapModal);
  document.getElementById("btn-restart-pause").addEventListener("click", startCurrentStage);
  document.getElementById("btn-close-note").addEventListener("click", closeNoteModal);
  document.getElementById("btn-close-map").addEventListener("click", closeMapModal);
  document.getElementById("btn-retry").addEventListener("click", startCurrentStage);
  document.getElementById("btn-next-stage").addEventListener("click", () => {
    loadStageConfig(currentStageIndex + 1);
    startCurrentStage();
  });
  document.getElementById("btn-play-again").addEventListener("click", () => {
    selectedStartStage = 0;
    syncStageSelectUI();
    startCampaignFrom(0);
  });
  ["btn-title-pause", "btn-title-gameover", "btn-title-stageclear", "btn-title-victory"].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", returnToTitle);
  });

  // =========================================================================
  // MAIN LOOP
  // =========================================================================
  let elapsed = 0;

  function animate() {
    requestAnimationFrame(animate);
    const dt = Math.min(clock.getDelta(), 0.05);
    elapsed += dt;

    // FPS counter
    fpsFrames++;
    fpsAccum += dt;
    if (fpsAccum >= 0.5) {
      fpsCounterEl.textContent = `${Math.round(fpsFrames / fpsAccum)} FPS`;
      fpsFrames = 0;
      fpsAccum = 0;
    }

    if (gameState === "playing") {
      updatePlayer(dt, elapsed);
      updateEnemy(dt);
      updateWorldDynamics(dt, elapsed);

      if (recTimeEl) recTimeEl.textContent = formatRecTime(player.elapsedTime);

      creakTimer -= dt;
      if (creakTimer <= 0) {
        audio.playRandomCreak();
        creakTimer = 11 + Math.random() * 14;
      }

      // Psychological horror: eerie directional whisper right beside your ear
      whisperTimer -= dt;
      if (whisperTimer <= 0) {
        const side = Math.random() > 0.5 ? 0.88 : -0.88;
        audio.playWhisper(side);
        whisperTimer = 22 + Math.random() * 20;
      }

      // Psychological horror: fleeting corridor hallucination glimpse
      if (hallucinationActive > 0) {
        hallucinationActive -= dt;
        if (hallucinationMesh) {
          hallucinationMesh.lookAt(camera.position.x, hallucinationMesh.position.y, camera.position.z);
          hallucinationMesh.visible = Math.random() > 0.25;
        }
        if (staticOverlay && enemy.state !== "chase") {
          staticOverlay.style.visibility = "visible";
          staticOverlay.style.opacity = (0.26 * Math.random()).toFixed(3);
        }
        if (hallucinationActive <= 0 && hallucinationMesh) {
          hallucinationMesh.visible = false;
          if (staticOverlay && enemy.state !== "chase") {
            staticOverlay.style.opacity = "0";
            staticOverlay.style.visibility = "hidden";
          }
        }
      } else {
        hallucinationTimer -= dt;
        if (hallucinationTimer <= 0 && !player.hiding && enemy.state !== "chase") {
          hallucinationTimer = 26 + Math.random() * 22;
          const fwd = new THREE.Vector3(-Math.sin(player.yaw), 0, -Math.cos(player.yaw));
          const testPos = new THREE.Vector3(
            player.pos.x + fwd.x * 7.2,
            1.18,
            player.pos.z + fwd.z * 7.2
          );
          const tc = worldToCell(testPos.x, testPos.z);
          if (!isWallCell(tc.gx, tc.gz) && hasLineOfSight(player.pos, testPos) && hallucinationMesh) {
            hallucinationMesh.position.copy(testPos);
            hallucinationMesh.visible = true;
            hallucinationActive = 0.62;
            audio.playStaticBurst(0.65);
          }
        }
      }

      if (toastTimer > 0) {
        toastTimer -= dt;
        if (toastTimer <= 0) toastEl.classList.add("hidden");
      }
    } else if (gameState === "jumpscare") {
      jumpscareTimer -= dt;
      if (jumpscareTimer <= 0) finishGameOver();
    } else if (gameState === "title") {
      camera.position.set(player.pos.x, STAND_EYE_H + Math.sin(elapsed * 0.8) * 0.035, player.pos.z);
      camera.rotation.order = "YXZ";
      camera.rotation.y = Math.PI + Math.sin(elapsed * 0.35) * 0.14;
      camera.rotation.x = -0.04;
      flashlight.position.copy(camera.position);
      const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      flashlightTarget.position.copy(camera.position).addScaledVector(fwd, 10);
      flashlight.intensity = 3.2 + Math.sin(elapsed * 9) * 0.18;
      updateWorldDynamics(dt, elapsed);
    }

    renderer.render(scene, camera);
  }

  // Boot (async photorealistic asset initialization)
  (async () => {
    await initThree();
    resetGame();
    animate();
  })();
})();
