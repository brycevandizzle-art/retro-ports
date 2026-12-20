const ArcadeRouter = (() => {
  let mode = "menu"; // "menu" | "game1" | "game2"
  let hoverMode = null;
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  function setMode(next) {
    AudioEngine.stopRoll();
    AudioEngine.playSfx("click");
    mode = next;
    document.querySelectorAll(".nav-btn").forEach((b) => b.classList.remove("active"));
    const btn = document.getElementById("btn-" + next);
    if (btn) btn.classList.add("active");
    if (mode === "game1") Game1.reset();
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.reset();
    if (mode === "game3" && typeof Game3 !== "undefined") Game3.reset();
    if (mode === "game4" && typeof Game4 !== "undefined") Game4.reset();
  }

  document.getElementById("btn-menu").onclick = () => setMode("menu");
  document.getElementById("btn-game1").onclick = () => setMode("game1");
  document.getElementById("btn-game2").onclick = () => setMode("game2");
  const btn3 = document.getElementById("btn-game3");
  if (btn3) btn3.onclick = () => setMode("game3");
  const btn4 = document.getElementById("btn-game4");
  if (btn4) btn4.onclick = () => setMode("game4");

  document.getElementById("btn-mute").onclick = (e) => {
    const next = !AudioEngine.isMuted();
    AudioEngine.setMuted(next);
    e.target.textContent = next ? "Sound: OFF" : "Sound: ON";
  };

  function getCanvasCoords(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * 640,
      y: ((e.clientY - rect.top) / rect.height) * 480
    };
  }

  canvas.addEventListener("mousemove", (e) => {
    if (mode !== "menu") return;
    const { x, y } = getCanvasCoords(e);
    let nextHover = null;
    if (x >= 8 && x <= 416 && y >= 36 && y <= 189) nextHover = "game1";
    else if (x >= 35 && x <= 395 && y >= 213 && y <= 429) nextHover = "game2";

    if (nextHover && nextHover !== hoverMode) {
      AudioEngine.playHoverTaunt(nextHover === "game2" ? 2 : 1);
    }
    hoverMode = nextHover;
  });

  function handleAction(coords) {
    if (mode === "menu") return;
    if (mode === "game1") Game1.action(coords);
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.action(coords);
    if (mode === "game3" && typeof Game3 !== "undefined") Game3.action(coords);
    if (mode === "game4" && typeof Game4 !== "undefined") Game4.action(coords);
  }

  canvas.addEventListener("click", (e) => {
    const coords = getCanvasCoords(e);
    if (mode === "menu") {
      if (coords.x >= 8 && coords.x <= 416 && coords.y >= 36 && coords.y <= 189) setMode("game1");
      else if (coords.x >= 35 && coords.x <= 395 && coords.y >= 213 && coords.y <= 429) setMode("game2");
      return;
    }
    handleAction(coords);
  });


  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (mode === "menu") setMode("game1");
      else handleAction(null);
    }
    if (mode === "game1") Game1.key(e.code);
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.key(e.code);
  });

  function drawMenu(tick) {
    if (ArtEngine.drawTitleScreen(ctx, tick, hoverMode)) return;
    ArtEngine.drawLane1(ctx, tick);
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(120, 140, 400, 200);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 24px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText("ELF BOWLING 1 & 2", 320, 220);
    ctx.font = "14px Courier New, monospace";
    ctx.fillText("Click Top for Game 1 • Bottom for Game 2", 320, 270);
  }

  let tick = 0;
  function loop() {
    tick++;
    if (mode === "menu") drawMenu(tick);
    if (mode === "game1") Game1.updateAndDraw(ctx, tick);
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.updateAndDraw(ctx, tick);
    if (mode === "game3" && typeof Game3 !== "undefined") Game3.updateAndDraw(ctx, tick);
    if (mode === "game4" && typeof Game4 !== "undefined") Game4.updateAndDraw(ctx, tick);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { setMode };
})();
const Game1 = (() => {
  const TAUNTS = ["Elf, elf, baby!", "Is that all you got?", "Ho-ho-hopeless!", "Overtime pay!", "Missed me!"];
  let phase = "pos"; // "pos" | "aim" | "roll" | "settle" | "gameover"
  let santaX = 320, posDir = 1.45;
  let aimAngle = 0, aimDir = 0.018;
  let ball = { x: 320, y: 430, vx: 0, vy: 0, active: false };
  let elves = [], rolls = [], frame = 1, rollInFrame = 1;
  let bubble = { text: "", timer: 0, x: 320, y: 150 };
  let santaState = "idle", settleTimer = 0;
  let deer = { active: false, x: -40, y: 275, vx: 1.9 };
  let dodged = false;

  function say(text, role = "elf", x = 320, y = 145) {
    bubble = { text, timer: 120, x, y };
    AudioEngine.speak(text, role);
  }

  let headlessUsed = false;
  function spawnRack() {
    elves = [];
    const rows = [
      [{ x: 320, y: 185 }],
      [{ x: 304, y: 168 }, { x: 336, y: 168 }],
      [{ x: 288, y: 151 }, { x: 320, y: 151 }, { x: 352, y: 151 }],
      [{ x: 272, y: 134 }, { x: 304, y: 134 }, { x: 336, y: 134 }, { x: 368, y: 134 }]
    ];
    const allMoonRound = Math.random() < 0.14;
    const headlessPin = !headlessUsed && Math.random() < 0.18 ? Math.floor(Math.random() * 10) + 1 : -1;
    if (headlessPin !== -1) headlessUsed = true;

    let id = 1;
    rows.forEach((row) =>
      row.forEach((p) => {
        let pose = "idle";
        if (id === headlessPin) {
          pose = "headless";
        } else if (allMoonRound) {
          pose = "moon";
        } else {
          const r = Math.random();
          if (r < 0.16) pose = "moon";
          else if (r < 0.30) pose = "sign";
          else if (r < 0.55) pose = "dance";
          else if (r < 0.78) pose = "heckle";
        }
        elves.push({ id: id++, x: p.x, y: p.y, homeX: p.x, knocked: false, vx: 0, vy: 0, spin: 0, pose, headLift: 0 });
      })
    );
    say(TAUNTS[Math.floor(Math.random() * TAUNTS.length)], "elf");
  }

  function reset() {
    rolls = [];
    frame = 1;
    rollInFrame = 1;
    santaState = "idle";
    spawnRack();
    prepShot();
  }

  function prepShot() {
    phase = "pos";
    santaX = 320;
    aimAngle = 0;
    ball.active = false;
    dodged = false;
    deer.active = Math.random() < 0.28;
    deer.x = deer.active && Math.random() < 0.5 ? -30 : 670;
    deer.vx = deer.x < 0 ? 1.9 : -1.9;
  }

  function action(coords) {
    if (phase === "gameover") {
      if (coords && coords.x > 330 && coords.y > 360) {
        return ArcadeRouter.setMode("menu");
      }
      return reset();
    }
    AudioEngine.playSfx("click");
    if (phase === "pos") {
      phase = "aim";
    } else if (phase === "aim") {
      phase = "roll";
      santaState = "throw";
      ball = { x: santaX, y: 425, vx: Math.sin(aimAngle) * 4.8, vy: -Math.cos(aimAngle) * 5.2, active: true };
      AudioEngine.startRoll();
      AudioEngine.speak("Ho ho ho!", "santa");
    }
  }

  function key(code) {
    if (phase === "pos") {
      if (code === "ArrowLeft") santaX = Math.max(185, santaX - 10);
      if (code === "ArrowRight") santaX = Math.min(455, santaX + 10);
    }
  }

  function computeScore() {
    let total = 0, idx = 0;
    for (let f = 1; f <= 10; f++) {
      if (idx >= rolls.length) break;
      if (rolls[idx] === 10) {
        total += 10 + (rolls[idx + 1] || 0) + (rolls[idx + 2] || 0);
        idx += 1;
      } else if ((rolls[idx] || 0) + (rolls[idx + 1] || 0) === 10) {
        total += 10 + (rolls[idx + 2] || 0);
        idx += 2;
      } else {
        total += (rolls[idx] || 0) + (rolls[idx + 1] || 0);
        idx += 2;
      }
    }
    return total;
  }

  function finishShot(knockedNow) {
    AudioEngine.stopRoll();
    rolls.push(knockedNow);
    const standing = elves.filter((e) => !e.knocked).length;

    if (knockedNow === 10 && rollInFrame === 1) {
      AudioEngine.playSfx("strike");
      santaState = "strike";
      say("STRIKE! Take that!", "santa", santaX, 400);
    } else if (knockedNow === 0) {
      AudioEngine.playSfx("gutter");
      santaState = "gutter";
      say("Gutter ball! Ha-ha!", "elf");
    } else if (standing === 0) {
      AudioEngine.playSfx("strike");
      santaState = "strike";
      say("Spare!", "santa", santaX, 400);
    }

    phase = "settle";
    settleTimer = 105;
  }

  function advanceFrame() {
    const standing = elves.filter((e) => !e.knocked).length;
    if (frame < 10) {
      if (rollInFrame === 1 && standing > 0) {
        rollInFrame = 2;
      } else {
        frame++;
        rollInFrame = 1;
        spawnRack();
      }
    } else {
      const f10Start = rolls.length - rollInFrame;
      const r1 = rolls[f10Start] || 0;
      const r2 = rolls[f10Start + 1];
      if (rollInFrame === 1) {
        rollInFrame = 2;
        if (standing === 0) spawnRack();
      } else if (rollInFrame === 2 && (r1 === 10 || r1 + r2 === 10)) {
        rollInFrame = 3;
        if (standing === 0) spawnRack();
      } else {
        phase = "gameover";
        AudioEngine.playSfx("gameover");
        say("Game over! Final score " + computeScore(), "santa", 320, 380);
        return;
      }
    }
    santaState = "idle";
    prepShot();
  }

  function updateAndDraw(ctx, tick) {
    ArtEngine.drawLane1(ctx, tick);

    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.fillRect(10, 8, 620, 44);
    ctx.strokeStyle = "#475569";
    ctx.strokeRect(10, 8, 620, 44);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 15px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`FRAME: ${frame}/10  ROLL: ${rollInFrame}`, 22, 35);
    ctx.textAlign = "right";
    ctx.fillText(`SCORE: ${computeScore()}`, 615, 35);

    if (phase === "pos") {
      santaX += posDir;
      if (santaX > 450 || santaX < 190) posDir *= -1;
    } else if (phase === "aim") {
      aimAngle += aimDir;
      if (aimAngle > 0.36 || aimAngle < -0.36) aimDir *= -1;
    }

    if (deer.active) {
      deer.x += deer.vx;
      if (deer.x < -60 || deer.x > 700) deer.active = false;
      ArtEngine.drawReindeer(ctx, deer.x, deer.y, tick);
    }

    const headElf = elves.find((e) => e.id === 1 && !e.knocked);
    if (phase === "roll" && !dodged && headElf && ball.y < 235 && Math.abs(ball.x - headElf.x) < 16 && Math.random() < 0.16) {
      dodged = true;
      headElf.x -= 26;
      AudioEngine.playSfx("dodge");
      say("Too slow, Santa!", "elf", headElf.x, headElf.y);
    }

    let knockedThisTick = 0;
    [...elves].sort((a, b) => a.y - b.y).forEach((e) => {
      if (e.knocked) {
        e.x += e.vx;
        e.y += e.vy;
        e.spin += 0.22;
      } else if (ball.active && Math.hypot(ball.x - e.x, ball.y - e.y) < 18) {
        e.knocked = true;
        e.vx = (e.x - ball.x) * 0.38 + (Math.random() - 0.5) * 3.5;
        e.vy = -3.8 - Math.random() * 3;
        knockedThisTick++;
        AudioEngine.playSfx("pin");
      }
      ArtEngine.drawElf(ctx, e, tick, ball.active);
    });

    if (knockedThisTick > 0) ball.knockedCount = (ball.knockedCount || 0) + knockedThisTick;

    if (ball.active) {
      ball.x += ball.vx;
      ball.y += ball.vy;
      if (deer.active && Math.hypot(ball.x - deer.x, ball.y - deer.y) < 22) {
        ball.vx += deer.vx * 0.85;
        AudioEngine.playSfx("pin");
      }
      const progress = Math.max(0, Math.min(1, (ball.y - 120) / 360));
      const halfLane = 75 + progress * 100;
      if (Math.abs(ball.x - 320) > halfLane && ball.y > 140) {
        ball.vx = 0;
        ball.x = ball.x < 320 ? 320 - halfLane - 10 : 320 + halfLane + 10;
      }
      const r = 8 + progress * 8;
      ArtEngine.drawBall(ctx, ball.x, ball.y, r);

      if (ball.y < 115) {
        ball.active = false;
        finishShot(ball.knockedCount || 0);
      }
    }

    if (phase === "aim") {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(santaX, 420);
      ctx.lineTo(santaX + Math.sin(aimAngle) * 95, 420 - Math.cos(aimAngle) * 95);
      ctx.stroke();
    }

    ArtEngine.drawSanta(ctx, santaX, 468, santaState);

    if (bubble.timer > 0) {
      bubble.timer--;
      ArtEngine.drawBubble(ctx, bubble.x, bubble.y, bubble.text);
    }

    if (phase === "settle" && --settleTimer <= 0) advanceFrame();

    if (phase === "gameover") {
      if (!ArtEngine.drawEndScreen1(ctx, computeScore())) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
        ctx.fillRect(140, 180, 360, 120);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 22px Courier New, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`FINAL SCORE: ${computeScore()}`, 320, 230);
      }
    }
  }

  return { reset, action, key, updateAndDraw };
})();
