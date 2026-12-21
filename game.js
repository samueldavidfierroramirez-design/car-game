const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreElement = document.getElementById("score");
const bestElement = document.getElementById("best");
const speedElement = document.getElementById("speed");
const startOverlay = document.getElementById("startOverlay");
const gameOverOverlay = document.getElementById("gameOverOverlay");
const finalScore = document.getElementById("finalScore");
const pauseButton = document.getElementById("pauseButton");

const keys = { left: false, right: false };
let best = Number(localStorage.getItem("nightRushBest") || 0);
let state = "idle";
let score = 0;
let distance = 0;
let roadOffset = 0;
let trafficTimer = 0;
let boostTimer = 0;
let lastTime = 0;
let traffic = [];
let boosts = [];
let particles = [];

const player = {
  x: 450,
  y: 500,
  width: 74,
  height: 122,
  speed: 390,
  tilt: 0,
  invulnerable: 0,
};

bestElement.textContent = formatScore(best);

function formatScore(value) {
  return Math.floor(value).toString().padStart(5, "0");
}

function resetGame() {
  score = 0;
  distance = 0;
  roadOffset = 0;
  trafficTimer = 0.5;
  boostTimer = 4;
  traffic = [];
  boosts = [];
  particles = [];
  player.x = 450;
  player.tilt = 0;
  player.invulnerable = 0;
  scoreElement.textContent = "00000";
  gameOverOverlay.classList.add("hidden");
  startOverlay.classList.add("hidden");
  state = "running";
  lastTime = performance.now();
}

function endGame() {
  if (state !== "running") return;
  state = "gameover";
  if (score > best) {
    best = Math.floor(score);
    localStorage.setItem("nightRushBest", best);
  }
  bestElement.textContent = formatScore(best);
  finalScore.textContent = formatScore(score);
  gameOverOverlay.classList.remove("hidden");
}

function togglePause() {
  if (state === "running") {
    state = "paused";
  } else if (state === "paused") {
    state = "running";
    lastTime = performance.now();
  }
}

function spawnTraffic() {
  const laneWidth = 150;
  const lanes = [450 - laneWidth, 450, 450 + laneWidth];
  const lane = lanes[Math.floor(Math.random() * lanes.length)];
  const colors = ["#ff4f72", "#a766ff", "#ffb44a", "#66e6a6"];
  traffic.push({
    x: lane,
    y: -150,
    width: 72,
    height: 118,
    speed: 80 + Math.random() * 90,
    color: colors[Math.floor(Math.random() * colors.length)],
  });
}

function spawnBoost() {
  const laneWidth = 150;
  const lanes = [450 - laneWidth, 450, 450 + laneWidth];
  boosts.push({
    x: lanes[Math.floor(Math.random() * lanes.length)],
    y: -70,
    radius: 15,
  });
}

function rectangleCollision(a, b) {
  return (
    Math.abs(a.x - b.x) * 2 < a.width + b.width &&
    Math.abs(a.y - b.y) * 2 < a.height + b.height
  );
}

function update(dt) {
  if (state !== "running") return;

  distance += dt * (0.24 + score / 50000);
  roadOffset = (roadOffset + dt * (220 + score / 18)) % 120;
  score += dt * (30 + score / 240);
  const speed = 120 + Math.min(180, score / 12);
  speedElement.textContent = Math.floor(speed);
  scoreElement.textContent = formatScore(score);

  if (keys.left) {
    player.x -= player.speed * dt;
    player.tilt = Math.max(-0.12, player.tilt - dt * 1.5);
  } else if (keys.right) {
    player.x += player.speed * dt;
    player.tilt = Math.min(0.12, player.tilt + dt * 1.5);
  } else {
    player.tilt *= Math.pow(0.05, dt);
  }
  player.x = Math.max(300, Math.min(600, player.x));
  player.invulnerable = Math.max(0, player.invulnerable - dt);

  trafficTimer -= dt;
  if (trafficTimer <= 0) {
    spawnTraffic();
    trafficTimer = Math.max(0.48, 1.15 - score / 1800) * (0.75 + Math.random() * 0.5);
  }

  boostTimer -= dt;
  if (boostTimer <= 0) {
    spawnBoost();
    boostTimer = 5 + Math.random() * 5;
  }

  for (const car of traffic) {
    car.y += dt * (260 + car.speed + speed * 0.25);
  }
  traffic = traffic.filter((car) => car.y < 680);

  for (const boost of boosts) {
    boost.y += dt * (220 + speed * 0.25);
  }
  boosts = boosts.filter((boost) => boost.y < 680);

  if (player.invulnerable <= 0) {
    for (const car of traffic) {
      if (rectangleCollision(player, car)) {
        endGame();
        return;
      }
    }
  }

  boosts = boosts.filter((boost) => {
    const dx = player.x - boost.x;
    const dy = player.y - boost.y;
    if (Math.sqrt(dx * dx + dy * dy) < 58) {
      score += 250;
      player.invulnerable = 0.8;
      for (let i = 0; i < 12; i++) {
        particles.push({
          x: boost.x,
          y: boost.y,
          vx: (Math.random() - 0.5) * 180,
          vy: (Math.random() - 0.5) * 180,
          life: 0.5 + Math.random() * 0.4,
          color: "#73e3ff",
        });
      }
      return false;
    }
    return true;
  });

  for (const particle of particles) {
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.life -= dt;
  }
  particles = particles.filter((particle) => particle.life > 0);
}

function drawRoad() {
  ctx.fillStyle = "#101827";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "#080d18";
  ctx.fillRect(0, 0, 275, canvas.height);
  ctx.fillRect(625, 0, 275, canvas.height);

  ctx.fillStyle = "#1a2435";
  ctx.fillRect(275, 0, 350, canvas.height);

  ctx.fillStyle = "rgba(109, 142, 188, 0.16)";
  ctx.fillRect(285, 0, 4, canvas.height);
  ctx.fillRect(611, 0, 4, canvas.height);

  ctx.strokeStyle = "rgba(222, 232, 255, 0.32)";
  ctx.lineWidth = 5;
  ctx.setLineDash([38, 82]);
  ctx.lineDashOffset = roadOffset;
  ctx.beginPath();
  ctx.moveTo(375, 0);
  ctx.lineTo(375, canvas.height);
  ctx.moveTo(525, 0);
  ctx.lineTo(525, canvas.height);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = "rgba(91, 216, 255, 0.08)";
  ctx.fillRect(275, 0, 350, canvas.height);
}

function roundedRect(x, y, width, height, radius) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
}

function drawCar(car, isPlayer = false) {
  ctx.save();
  ctx.translate(car.x, car.y);
  if (isPlayer) ctx.rotate(player.tilt);

  ctx.shadowBlur = isPlayer ? 24 : 12;
  ctx.shadowColor = isPlayer ? "rgba(85, 196, 255, 0.42)" : "rgba(0, 0, 0, 0.7)";

  ctx.fillStyle = "#070a10";
  roundedRect(-car.width / 2 - 5, -car.height / 2 + 18, 10, 28, 4);
  ctx.fill();
  roundedRect(car.width / 2 - 5, -car.height / 2 + 18, 10, 28, 4);
  ctx.fill();
  roundedRect(-car.width / 2 - 5, car.height / 2 - 46, 10, 28, 4);
  ctx.fill();
  roundedRect(car.width / 2 - 5, car.height / 2 - 46, 10, 28, 4);
  ctx.fill();

  const gradient = ctx.createLinearGradient(0, -car.height / 2, 0, car.height / 2);
  gradient.addColorStop(0, isPlayer ? "#85edff" : car.color);
  gradient.addColorStop(0.32, isPlayer ? "#3e9cff" : car.color);
  gradient.addColorStop(1, isPlayer ? "#1750a6" : "#20283a");
  ctx.fillStyle = gradient;
  roundedRect(-car.width / 2, -car.height / 2, car.width, car.height, 18);
  ctx.fill();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "#101827";
  ctx.beginPath();
  ctx.moveTo(-24, -36);
  ctx.lineTo(24, -36);
  ctx.lineTo(29, -8);
  ctx.lineTo(-29, -8);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(170, 225, 255, 0.75)";
  ctx.beginPath();
  ctx.moveTo(-26, 6);
  ctx.lineTo(26, 6);
  ctx.lineTo(21, 36);
  ctx.lineTo(-21, 36);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "#ffedf2";
  roundedRect(-27, -car.height / 2 - 1, 16, 6, 3);
  ctx.fill();
  roundedRect(11, -car.height / 2 - 1, 16, 6, 3);
  ctx.fill();

  ctx.restore();
}

function drawBoost(boost) {
  ctx.save();
  ctx.translate(boost.x, boost.y);
  ctx.rotate(performance.now() * 0.003);
  ctx.shadowBlur = 20;
  ctx.shadowColor = "#73e3ff";
  ctx.strokeStyle = "#73e3ff";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, -22);
  ctx.lineTo(19, 12);
  ctx.lineTo(-19, 12);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = "rgba(115, 227, 255, 0.18)";
  ctx.beginPath();
  ctx.arc(0, 0, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function draw() {
  drawRoad();

  for (const boost of boosts) drawBoost(boost);
  for (const car of traffic) drawCar(car);

  for (const particle of particles) {
    ctx.globalAlpha = Math.min(1, particle.life * 2);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (player.invulnerable <= 0 || Math.floor(player.invulnerable * 12) % 2 === 0) {
    drawCar(player, true);
  }

  if (state === "paused") {
    ctx.fillStyle = "rgba(6, 10, 21, 0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f7f8ff";
    ctx.font = "800 34px Inter, system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("PAUSED", canvas.width / 2, canvas.height / 2);
  }
}

function loop(time) {
  const dt = Math.min(0.033, (time - lastTime) / 1000 || 0);
  lastTime = time;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

document.getElementById("startButton").addEventListener("click", resetGame);
document.getElementById("restartButton").addEventListener("click", resetGame);
pauseButton.addEventListener("click", () => {
  if (state === "running" || state === "paused") togglePause();
});

window.addEventListener("keydown", (event) => {
  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") keys.left = true;
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") keys.right = true;
  if (event.key.toLowerCase() === "p" || event.key === "Escape") togglePause();
  if (event.key.toLowerCase() === "r" && (state === "gameover" || state === "paused")) resetGame();
});

window.addEventListener("keyup", (event) => {
  if (event.key === "ArrowLeft" || event.key.toLowerCase() === "a") keys.left = false;
  if (event.key === "ArrowRight" || event.key.toLowerCase() === "d") keys.right = false;
});

function bindHold(buttonId, direction) {
  const button = document.getElementById(buttonId);
  const setDirection = (pressed) => {
    keys[direction] = pressed;
  };
  button.addEventListener("pointerdown", (event) => {
    button.setPointerCapture(event.pointerId);
    setDirection(true);
  });
  button.addEventListener("pointerup", () => setDirection(false));
  button.addEventListener("pointercancel", () => setDirection(false));
  button.addEventListener("lostpointercapture", () => setDirection(false));
}

bindHold("leftButton", "left");
bindHold("rightButton", "right");

requestAnimationFrame(loop);
