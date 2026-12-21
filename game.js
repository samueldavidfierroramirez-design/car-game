import * as THREE from "three";

const canvas = document.querySelector("#gameCanvas");
const stage = document.querySelector(".game-stage");
const byId = (id) => document.getElementById(id);
const ui = {
  speed: byId("speed"),
  speedBar: byId("speedBar"),
  distance: byId("distance"),
  position: byId("position"),
  progress: byId("raceProgress"),
  status: byId("raceStatus"),
  start: byId("startOverlay"),
  countdown: byId("countdownOverlay"),
  countdownNumber: byId("countdownNumber"),
  pause: byId("pauseOverlay"),
  finish: byId("finishOverlay"),
  crash: byId("crashOverlay"),
  error: byId("gameError"),
};

const RACE_LENGTH = 1500;
const ROAD_WIDTH = 18;
const ROAD_HALF = ROAD_WIDTH / 2;
const PLAYER_Z = 5;
const MAX_SPEED = 245;
const keyState = { left: false, right: false, accelerate: false, brake: false, boost: false };
const rivals = [];
const movingProps = [];
const race = {
  state: "ready",
  speed: 0,
  distance: 0,
  playerX: 0,
  steering: 0,
  boost: 0,
  boostCooldown: 0,
  elapsed: 0,
  spawnTimer: 2,
  passed: 0,
  position: 1,
  topSpeed: 0,
  countdown: 0,
  countdownTimer: 0,
};

let renderer;
let scene;
let camera;
let playerCar;
let clock;
let roadTexture;
let roadMarks = [];
let bestTime = Number(localStorage.getItem("nightRushBestTime") || 0);

if (bestTime) byId("bestTime").innerHTML = `RÉCORD <b>${formatTime(bestTime)}</b>`;

function formatTime(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = (seconds % 60).toFixed(2).padStart(5, "0");
  return `${mins}:${secs}`;
}

function material(color, roughness = 0.75, extra = {}) {
  return new THREE.MeshStandardMaterial({ color, roughness, ...extra });
}

function createAsphaltTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 512;
  textureCanvas.height = 512;
  const context = textureCanvas.getContext("2d");
  context.fillStyle = "#35383a";
  context.fillRect(0, 0, 512, 512);

  let seed = 41;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < 14500; i++) {
    const shade = Math.floor(72 + random() * 62);
    context.fillStyle = `rgba(${shade},${shade},${shade},${random() * 0.14})`;
    const size = random() * 2.4 + 0.4;
    context.fillRect(random() * 512, random() * 512, size, size);
  }
  for (let i = 0; i < 26; i++) {
    context.fillStyle = `rgba(15,17,18,${random() * 0.045})`;
    context.fillRect(random() * 512, random() * 512, random() * 35 + 2, random() * 3 + 1);
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(2, 60);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createWindowTexture() {
  const textureCanvas = document.createElement("canvas");
  textureCanvas.width = 128;
  textureCanvas.height = 256;
  const context = textureCanvas.getContext("2d");
  context.fillStyle = "#303237";
  context.fillRect(0, 0, 128, 256);
  for (let y = 9; y < 250; y += 17) {
    for (let x = 7; x < 124; x += 16) {
      const lit = Math.random() > 0.38;
      context.fillStyle = lit
        ? (Math.random() > 0.73 ? "rgba(228,186,111,.8)" : "rgba(168,196,211,.62)")
        : "rgba(13,20,27,.82)";
      context.fillRect(x, y, 7, 10);
    }
  }
  const texture = new THREE.CanvasTexture(textureCanvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function addBox(parent, name, size, position, mat, cast = false, receive = true) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), mat);
  mesh.name = name;
  mesh.position.set(...position);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

function makeCar(color, isPlayer = false) {
  const car = new THREE.Group();
  if (!isPlayer) {
    const body = material(color, 0.34, { metalness: 0.32 });
    const glass = material(0x1c2a32, 0.22, { metalness: 0.3 });
    const tires = material(0x101112, 0.92);
    addBox(car, "body", [1.95, 0.62, 4.25], [0, 0.62, 0], body);
    addBox(car, "cabin", [1.58, 0.73, 2.03], [0, 1.22, 0.08], body);
    addBox(car, "windscreen", [1.42, 0.49, 0.08], [0, 1.25, -0.75], glass);
    addBox(car, "rear window", [1.4, 0.45, 0.08], [0, 1.25, 0.93], glass);
    const wheels = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.37, 0.37, 0.2, 12), tires, 4);
    const wheelRotation = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
    const transform = new THREE.Matrix4();
    let wheelIndex = 0;
    for (const x of [-0.84, 0.84]) {
      for (const z of [-1.35, 1.35]) {
        transform.compose(new THREE.Vector3(x, 0.44, z), wheelRotation, new THREE.Vector3(1, 1, 1));
        wheels.setMatrixAt(wheelIndex++, transform);
      }
    }
    car.add(wheels);
    const frontLights = material(0xffedc4, 0.3, { emissive: 0xffedc4, emissiveIntensity: 1.2 });
    const rearLights = material(0xd52f28, 0.3, { emissive: 0xd52f28, emissiveIntensity: 1.4 });
    for (const x of [-0.65, 0.65]) {
      addBox(car, "headlight", [0.38, 0.11, 0.045], [x, 0.73, -2.13], frontLights);
      addBox(car, "tail light", [0.4, 0.12, 0.045], [x, 0.73, 2.13], rearLights);
    }
    car.traverse((child) => {
      if (child.isMesh) child.castShadow = false;
    });
    return car;
  }

  const paint = new THREE.MeshPhysicalMaterial({
    color,
    roughness: 0.28,
    metalness: 0.48,
    clearcoat: 0.9,
    clearcoatRoughness: 0.22,
  });
  const darkPaint = material(0x171b1f, 0.3, { metalness: 0.38 });
  const glass = new THREE.MeshPhysicalMaterial({
    color: 0x182833,
    metalness: 0.35,
    roughness: 0.13,
    transparent: true,
    opacity: 0.9,
    clearcoat: 1,
  });
  const rubber = material(0x101112, 0.91);
  const rim = material(0x9ca1a1, 0.29, { metalness: 0.8 });
  const headlight = new THREE.MeshBasicMaterial({ color: 0xfff0cf });
  const taillight = new THREE.MeshBasicMaterial({ color: 0xff3529 });

  const hullShape = new THREE.Shape();
  hullShape.moveTo(-0.72, 2.22);
  hullShape.lineTo(-0.98, 1.35);
  hullShape.lineTo(-1.02, -1.37);
  hullShape.lineTo(-0.75, -2.22);
  hullShape.lineTo(0.75, -2.22);
  hullShape.lineTo(1.02, -1.37);
  hullShape.lineTo(0.98, 1.35);
  hullShape.lineTo(0.72, 2.22);
  hullShape.closePath();
  const hull = new THREE.Mesh(
    new THREE.ExtrudeGeometry(hullShape, { depth: 0.5, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.06, bevelThickness: 0.055 }),
    paint,
  );
  hull.rotation.x = -Math.PI / 2;
  hull.position.y = 0.38;
  hull.castShadow = true;
  car.add(hull);
  addBox(car, "hood", [1.86, 0.18, 1.35], [0, 0.9, -1.25], paint, true);

  const cabinShape = new THREE.Shape();
  cabinShape.moveTo(-0.59, 1.15);
  cabinShape.lineTo(-0.72, 0.75);
  cabinShape.lineTo(-0.7, -0.75);
  cabinShape.lineTo(-0.55, -1.18);
  cabinShape.lineTo(0.55, -1.18);
  cabinShape.lineTo(0.7, -0.75);
  cabinShape.lineTo(0.72, 0.75);
  cabinShape.lineTo(0.59, 1.15);
  cabinShape.closePath();
  const cabin = new THREE.Mesh(
    new THREE.ExtrudeGeometry(cabinShape, { depth: 0.57, bevelEnabled: true, bevelSegments: 2, bevelSize: 0.045, bevelThickness: 0.045 }),
    paint,
  );
  cabin.rotation.x = -Math.PI / 2;
  cabin.position.y = 0.88;
  cabin.castShadow = true;
  car.add(cabin);

  const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.59, 0.58, 0.065), glass);
  windshield.position.set(0, 1.35, -0.83);
  windshield.rotation.x = -0.36;
  car.add(windshield);
  const rearGlass = new THREE.Mesh(new THREE.BoxGeometry(1.54, 0.53, 0.06), glass);
  rearGlass.position.set(0, 1.35, 1.08);
  rearGlass.rotation.x = 0.44;
  car.add(rearGlass);

  for (const x of [-0.82, 0.82]) {
    addBox(car, "side window", [0.035, 0.49, 1.67], [x, 1.36, 0.14], glass);
    addBox(car, "mirror", [0.22, 0.12, 0.24], [x * 1.28, 1.08, -0.72], darkPaint, true);
    const wheel = new THREE.Group();
    wheel.position.set(Math.sign(x) * 0.99, 0.48, -1.4);
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.39, 0.39, 0.22, 24), rubber);
    tire.rotation.z = Math.PI / 2;
    tire.castShadow = true;
    wheel.add(tire);
    const wheelHub = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.235, 16), rim);
    wheelHub.rotation.z = Math.PI / 2;
    wheel.add(wheelHub);
    car.add(wheel);
    wheel.position.z = -1.4;
    car.userData.wheels ??= [];
    car.userData.wheels.push(wheel);
    const rearWheel = wheel.clone(true);
    rearWheel.position.z = 1.42;
    car.add(rearWheel);
    car.userData.wheels.push(rearWheel);
  }

  for (const x of [-0.68, 0.68]) {
    addBox(car, "headlight", [0.47, 0.17, 0.055], [x, 0.76, -2.29], headlight);
    addBox(car, "tail light", [0.52, 0.16, 0.06], [x, 0.79, 2.29], taillight);
    if (isPlayer) {
      const lamp = new THREE.SpotLight(0xffedc4, 115, 82, Math.PI / 8, 0.54, 1.2);
      lamp.position.set(x * 0.73, 0.89, -2);
      lamp.target.position.set(x * 1.5, 0, -28);
      car.add(lamp, lamp.target);
    }
  }
  addBox(car, "front grille", [0.56, 0.13, 0.055], [0, 0.54, -2.3], darkPaint);
  addBox(car, "spoiler", [2.05, 0.09, 0.18], [0, 1.17, 2.08], darkPaint, true);

  if (isPlayer) {
    addBox(car, "underbody glow", [1.65, 0.035, 3.2], [0, 0.31, 0.05], material(0x9b6e38, 0.6, { emissive: 0x7d5428, emissiveIntensity: 0.8 }));
  }
  car.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  return car;
}

function makeBuilding(x, z, side) {
  const group = new THREE.Group();
  const width = 8 + Math.random() * 12;
  const depth = 9 + Math.random() * 13;
  const height = 13 + Math.random() * 46;
  const palette = [0x454647, 0x55514b, 0x373a3d, 0x625a4c, 0x494b4b];
  const facade = material(palette[Math.floor(Math.random() * palette.length)], 0.85);
  const windowTexture = createWindowTexture();
  const windows = new THREE.MeshStandardMaterial({
    map: windowTexture,
    emissive: 0xe7bd7b,
    emissiveMap: windowTexture,
    emissiveIntensity: 0.58,
    roughness: 0.64,
  });

  const building = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), facade);
  building.position.y = height / 2;
  building.castShadow = true;
  building.receiveShadow = true;
  group.add(building);

  const frontWindows = new THREE.Mesh(new THREE.PlaneGeometry(width * 0.82, height * 0.86), windows);
  frontWindows.position.set(0, height / 2, depth / 2 + 0.012);
  group.add(frontWindows);
  const sideWindows = new THREE.Mesh(new THREE.PlaneGeometry(depth * 0.78, height * 0.86), windows);
  sideWindows.position.set(side * (width / 2 + 0.014), height / 2, 0);
  sideWindows.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
  group.add(sideWindows);

  const roof = addBox(group, "roof line", [width + 0.12, 0.35, depth + 0.12], [0, height + 0.17, 0], material(0x222528, 0.83));
  roof.castShadow = true;

  if (Math.random() > 0.55) {
    const sign = addBox(group, "shop sign", [width * 0.65, 1, 0.16], [0, 2.8, -depth / 2 - 0.1], material(0x28251f, 0.48, { emissive: 0xc98d44, emissiveIntensity: 0.46 }));
    sign.position.y = Math.min(4, height * 0.3);
  }

  group.position.set(x, 0, z);
  group.userData.recycleZ = z;
  return group;
}

function makeStreetlight(x, z, side) {
  const group = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.12, 7.7, 8), material(0x4a4b49, 0.62, { metalness: 0.55 }));
  pole.position.y = 3.85;
  group.add(pole);
  const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.09, 0.1), material(0x4a4b49, 0.6, { metalness: 0.48 }));
  arm.position.set(-side * 0.65, 7.58, 0);
  group.add(arm);
  const lampMat = new THREE.MeshBasicMaterial({ color: 0xffdca0 });
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.13, 0.38), lampMat);
  lamp.position.set(-side * 1.25, 7.48, 0);
  group.add(lamp);
  group.position.set(x, 0, z);
  group.userData.recycleZ = z;
  return group;
}

function makeTree(x, z) {
  const group = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.24, 3.2, 8), material(0x514136, 0.95));
  trunk.position.y = 1.6;
  group.add(trunk);
  const leaves = new THREE.Mesh(
    new THREE.IcosahedronGeometry(2.1 + Math.random(), 1),
    material(Math.random() > 0.5 ? 0x344338 : 0x414539, 0.94),
  );
  leaves.position.y = 4.1;
  leaves.scale.set(0.87, 1.2, 0.8);
  leaves.castShadow = true;
  group.add(leaves);
  group.position.set(x, 0, z);
  group.userData.recycleZ = z;
  return group;
}

function createRoad() {
  const asphalt = createAsphaltTexture();
  const road = new THREE.Mesh(
    new THREE.PlaneGeometry(ROAD_WIDTH, 6000),
    new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.93, metalness: 0.02 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(0, 0, -2975);
  road.receiveShadow = true;
  scene.add(road);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(600, 6000),
    material(0x252928, 1),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.19, -2975);
  scene.add(ground);

  const concrete = material(0x77766f, 0.95);
  const curbLight = material(0x999187, 0.88);
  for (const side of [-1, 1]) {
    const sidewalk = new THREE.Mesh(new THREE.BoxGeometry(4.5, 0.32, 6000), concrete);
    sidewalk.position.set(side * (ROAD_HALF + 2.25), 0.02, -225);
    sidewalk.receiveShadow = true;
    scene.add(sidewalk);

    const curb = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.25, 6000), curbLight);
    curb.position.set(side * (ROAD_HALF - 0.12), 0.12, -225);
    scene.add(curb);

    const barrier = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.16, 6000), material(0xd0b779, 0.7, { emissive: 0x251a0d, emissiveIntensity: 0.22 }));
    barrier.position.set(side * (ROAD_HALF - 0.27), 0.17, -225);
    scene.add(barrier);
  }

  const centerLine = material(0xc9c5b7, 0.76, { emissive: 0x28251f, emissiveIntensity: 0.23 });
  roadMarks = [];
  for (const x of [-3, 3]) {
    for (let z = -485; z < 22; z += 13) {
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.105, 0.024, 5.3), centerLine);
      stripe.position.set(x, 0.025, z);
      scene.add(stripe);
      roadMarks.push(stripe);
    }
  }

  const crossingMat = material(0x99968c, 0.85);
  for (let i = 0; i < 5; i++) {
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.03, 0.18), crossingMat);
    stripe.position.set(-7.3 + i * 3.65, 0.03, -100);
    scene.add(stripe);
  }
}

function createCity() {
  for (let side of [-1, 1]) {
    for (let z = -470; z < 20; z += 72 + Math.random() * 18) {
      const x = side * (18 + Math.random() * 20);
      const building = makeBuilding(x, z, side);
      scene.add(building);
      movingProps.push(building);
    }
    for (let z = -470; z < 20; z += 105 + Math.random() * 20) {
      const x = side * (ROAD_HALF + 1.5);
      const lamp = makeStreetlight(x, z, side);
      scene.add(lamp);
      movingProps.push(lamp);
    }
    for (let z = -460; z < 20; z += 112 + Math.random() * 20) {
      if (Math.random() < 0.48) {
        const x = side * (ROAD_HALF + 4.1);
        const tree = makeTree(x, z);
        scene.add(tree);
        movingProps.push(tree);
      }
    }
  }
}

function makeRival() {
  const colors = [0xc84d3f, 0x3e718c, 0xd0a14f, 0x65746c, 0x84708b, 0xd4d0c3];
  const car = makeCar(colors[Math.floor(Math.random() * colors.length)]);
  car.scale.setScalar(0.93);
  car.userData.speed = 84 + Math.random() * 95;
  const lanes = [-4.6, 0, 4.6];
  const openLanes = lanes.filter((lane) => Math.abs(lane - race.playerX) > 2.7);
  const availableLanes = openLanes.length ? openLanes : lanes;
  car.userData.lane = availableLanes[Math.floor(Math.random() * availableLanes.length)];
  car.userData.passed = false;
  car.position.set(car.userData.lane, 0, -90 - Math.random() * 85);
  scene.add(car);
  rivals.push(car);
}

function initScene() {
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "low-power" });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 0.58));
    renderer.shadowMap.enabled = false;
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x45515e);
    scene.fog = new THREE.FogExp2(0x45515e, 0.0031);

    camera = new THREE.PerspectiveCamera(67, 1, 0.1, 650);
    camera.position.set(0, 4.8, 12.5);
    camera.lookAt(0, 1, -8);

    const hemi = new THREE.HemisphereLight(0xc3cfdf, 0x292925, 0.9);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight(0xffe3b2, 2.3);
    sun.position.set(-34, 48, -55);
    sun.castShadow = false;
    scene.add(sun);
    const fill = new THREE.DirectionalLight(0xb9c9df, 1.15);
    fill.position.set(20, 13, 20);
    scene.add(fill);

    createRoad();
    createCity();

    playerCar = makeCar(0xc8a365, true);
    playerCar.position.set(0, 0, PLAYER_Z);
    scene.add(playerCar);
    for (let i = 0; i < 3; i++) makeRival();
    resize();
    clock = new THREE.Clock();
    window.addEventListener("resize", resize);
    requestAnimationFrame(loop);
  } catch (error) {
    showError("No se pudo iniciar el motor 3D. Abre el juego con conexión a internet y usa un navegador compatible con WebGL.");
    console.error("Night Rush initialization failed:", error);
  }
}

function resize() {
  if (!renderer || !camera) return;
  const width = Math.max(1, stage.clientWidth);
  const height = Math.max(1, stage.clientHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.fov = width < 600 ? 73 : 67;
  camera.updateProjectionMatrix();
}

function showError(message) {
  ui.error.textContent = message;
  ui.error.classList.remove("hidden");
}

function resetRace() {
  race.speed = 0;
  race.distance = 0;
  race.playerX = 0;
  race.steering = 0;
  race.boost = 0;
  race.boostCooldown = 0;
  race.elapsed = 0;
  race.spawnTimer = 2.4;
  race.passed = 0;
  race.position = 4;
  race.topSpeed = 0;
  race.state = "countdown";
  race.countdown = 3;
  race.countdownTimer = performance.now() / 1000;
  for (const rival of rivals) {
    rival.position.set(rival.userData.lane, 0, -95 - Math.random() * 110);
    rival.userData.speed = 87 + Math.random() * 92;
    rival.userData.passed = false;
  }
  ui.distance.textContent = "0.00";
  ui.speed.textContent = "0";
  ui.speedBar.style.width = "0%";
  ui.progress.style.width = "0%";
  ui.position.textContent = "1";
  ui.status.textContent = "PREPÁRATE";
  ui.finish.classList.add("hidden");
  ui.crash.classList.add("hidden");
  ui.pause.classList.add("hidden");
  ui.start.classList.add("hidden");
  ui.countdown.classList.remove("hidden");
  ui.countdownNumber.textContent = "3";
}

function pauseRace() {
  if (race.state === "running") {
    race.state = "paused";
    ui.pause.classList.remove("hidden");
  } else if (race.state === "paused") {
    race.state = "running";
    ui.pause.classList.add("hidden");
    clock.getDelta();
  }
}

function finishRace(crashed = false) {
  if (!["running", "countdown"].includes(race.state)) return;
  race.state = crashed ? "crashed" : "finished";
  ui.countdown.classList.add("hidden");
  if (crashed) {
    ui.crash.classList.remove("hidden");
    ui.status.textContent = "COLISIÓN";
    return;
  }
  const elapsed = race.elapsed;
  ui.status.textContent = race.position === 1 ? "¡VICTORIA!" : "META";
  byId("finishKicker").textContent = race.position === 1 ? "VICTORIA · LÍNEA DE META" : "LÍNEA DE META · CARRERA COMPLETA";
  byId("finishTitle").innerHTML = race.position === 1 ? "¡Carrera<br /><em>ganada!</em>" : "Carrera<br /><em>completada.</em>";
  byId("finishMessage").textContent = race.position === 1 ? `Has cruzado la meta en ${formatTime(elapsed)}. La ciudad ya tiene nuevo campeón.` : `Has cruzado la meta en ${formatTime(elapsed)}. Aún hay puestos por conquistar.`;
  byId("finishPosition").textContent = ordinal(race.position);
  byId("topSpeed").textContent = Math.round(race.topSpeed);
  if (!bestTime || elapsed < bestTime) {
    bestTime = elapsed;
    localStorage.setItem("nightRushBestTime", String(bestTime));
    byId("bestTime").innerHTML = `RÉCORD <b>${formatTime(bestTime)}</b>`;
  }
  ui.finish.classList.remove("hidden");
}

function ordinal(n) {
  return `${n}.º`;
}

function updateCountdown() {
  const remaining = Math.ceil(3 - (performance.now() / 1000 - race.countdownTimer));
  if (remaining <= 0) {
    race.speed = 96;
    race.state = "running";
    ui.countdown.classList.add("hidden");
    ui.status.textContent = "CARRERA CALLEJERA";
  } else if (remaining !== race.countdown) {
    race.countdown = remaining;
    ui.countdownNumber.textContent = String(remaining);
  }
}

function updateRace(dt) {
  if (race.state === "countdown") {
    updateCountdown();
    return;
  }
  if (race.state !== "running") return;

  race.elapsed += dt;
  const accelerating = keyState.accelerate || (!keyState.brake && !keyState.accelerate);
  if (accelerating) race.speed += (keyState.accelerate ? 45 : 23) * dt;
  if (keyState.brake) race.speed -= 100 * dt;
  race.boostCooldown = Math.max(0, race.boostCooldown - dt);
  if (keyState.boost && race.boostCooldown === 0) {
    race.boost = 2.7;
    race.boostCooldown = 7;
    keyState.boost = false;
  }
  race.boost = Math.max(0, race.boost - dt);
  const boostSpeed = race.boost > 0 ? 77 : 0;
  race.speed = THREE.MathUtils.clamp(race.speed, 0, MAX_SPEED + boostSpeed);

  const steerInput = Number(keyState.right) - Number(keyState.left);
  race.steering = THREE.MathUtils.damp(race.steering, steerInput, 7.5, dt);
  race.playerX += race.steering * (2.1 + race.speed / 65) * dt;
  race.playerX = THREE.MathUtils.clamp(race.playerX, -ROAD_HALF + 1.35, ROAD_HALF - 1.35);

  const speedRatio = race.speed / 180;
  const worldTravel = race.speed * dt / 3.6;
  race.distance += worldTravel;
  const distanceInScene = worldTravel * 1.35;

  for (const prop of movingProps) {
    prop.position.z += distanceInScene;
    if (prop.position.z > 28) {
      prop.position.z = prop.userData.recycleZ - 500;
      if (prop.userData.recycleZ !== undefined && prop.geometry?.type === "BoxGeometry") {
        prop.position.x *= 1;
      }
    }
  }
  for (const stripe of roadMarks) {
    stripe.position.z += distanceInScene;
    if (stripe.position.z > 24) stripe.position.z -= 507;
  }

  race.spawnTimer -= dt;
  if (race.spawnTimer <= 0) {
    makeRival();
    race.spawnTimer = Math.max(1.05, 1.85 - race.speed / 270) * (0.8 + Math.random() * 0.45);
  }

  for (let i = rivals.length - 1; i >= 0; i--) {
    const rival = rivals[i];
    const relativeSpeed = (race.speed - rival.userData.speed) / 3.6;
    rival.position.z += relativeSpeed * dt * 1.35;
    rival.rotation.y = Math.sin(race.elapsed * 0.7 + i) * 0.012;

    if (Math.abs(rival.position.z - PLAYER_Z) < 3.25 && Math.abs(rival.position.x - race.playerX) < 1.72) {
      finishRace(true);
      return;
    }
    if (rival.position.z > PLAYER_Z + 5 && !rival.userData.passed) {
      rival.userData.passed = true;
      race.passed += 1;
      race.position = Math.max(1, 4 - race.passed);
    }
    if (rival.position.z > 32 || rival.position.z < -260) {
      scene.remove(rival);
      rivals.splice(i, 1);
    }
  }

  race.topSpeed = Math.max(race.topSpeed, race.speed);
  if (Math.abs(race.playerX) > ROAD_HALF - 1.6) race.speed = Math.max(38, race.speed - 33 * dt);

  playerCar.position.x = THREE.MathUtils.damp(playerCar.position.x, race.playerX, 9, dt);
  playerCar.rotation.z = THREE.MathUtils.damp(playerCar.rotation.z, -race.steering * 0.075, 7, dt);
  playerCar.rotation.y = THREE.MathUtils.damp(playerCar.rotation.y, -race.steering * 0.09, 6, dt);
  playerCar.userData.wheels.forEach((wheel) => {
    wheel.rotation.x -= speedRatio * dt * 3;
  });
  camera.position.x = THREE.MathUtils.damp(camera.position.x, race.playerX * 0.34, 2.7, dt);
  camera.position.y = 4.7 + Math.sin(race.elapsed * 18) * 0.018 * speedRatio;
  camera.lookAt(race.playerX * 0.26, 1.12, -9);

  ui.speed.textContent = String(Math.round(race.speed));
  ui.speedBar.style.width = `${Math.min(100, (race.speed / MAX_SPEED) * 100)}%`;
  ui.distance.textContent = (race.distance / 1000).toFixed(2);
  ui.progress.style.width = `${Math.min(100, (race.distance / RACE_LENGTH) * 100)}%`;
  ui.position.textContent = String(race.position);
  if (race.distance >= RACE_LENGTH) finishRace();
}

function render() {
  if (!renderer) return;
  renderer.render(scene, camera);
}

function loop() {
  requestAnimationFrame(loop);
  const dt = Math.min(clock.getDelta(), 0.08);
  updateRace(dt);
  render();
}

function setKey(code, pressed) {
  if (code === "ArrowLeft" || code === "KeyA") keyState.left = pressed;
  if (code === "ArrowRight" || code === "KeyD") keyState.right = pressed;
  if (code === "ArrowUp" || code === "KeyW") keyState.accelerate = pressed;
  if (code === "ArrowDown" || code === "KeyS") keyState.brake = pressed;
  if (code === "Space" && pressed) keyState.boost = true;
}

function bindHold(id, key) {
  const button = byId(id);
  const down = (event) => {
    event.preventDefault();
    keyState[key] = true;
    button.setPointerCapture(event.pointerId);
  };
  const up = () => { keyState[key] = false; };
  button.addEventListener("pointerdown", down);
  button.addEventListener("pointerup", up);
  button.addEventListener("pointercancel", up);
  button.addEventListener("lostpointercapture", up);
}

window.addEventListener("keydown", (event) => {
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Space"].includes(event.code)) event.preventDefault();
  setKey(event.code, true);
  if ((event.code === "Escape" || event.code === "KeyP") && ["running", "paused"].includes(race.state)) pauseRace();
  if (event.code === "Enter" && race.state === "ready") resetRace();
});
window.addEventListener("keyup", (event) => setKey(event.code, false));
window.addEventListener("blur", () => {
  Object.keys(keyState).forEach((key) => { keyState[key] = false; });
  if (race.state === "running") pauseRace();
});

byId("startButton").addEventListener("click", resetRace);
byId("restartButton").addEventListener("click", resetRace);
byId("crashRestartButton").addEventListener("click", resetRace);
byId("resumeButton").addEventListener("click", pauseRace);
byId("pauseButton").addEventListener("click", () => {
  if (["running", "paused"].includes(race.state)) pauseRace();
});

bindHold("leftButton", "left");
bindHold("rightButton", "right");
byId("boostButton").addEventListener("pointerdown", () => { keyState.boost = true; });

initScene();
