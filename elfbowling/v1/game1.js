const ArcadeRouter = (() => {
  let mode = "menu"; // "menu" | "game1" | "game2"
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
  }

  document.getElementById("btn-menu").onclick = () => setMode("menu");
  document.getElementById("btn-game1").onclick = () => setMode("game1");
  document.getElementById("btn-game2").onclick = () => setMode("game2");
  document.getElementById("btn-mute").onclick = (e) => {
    const next = !AudioEngine.isMuted();
    AudioEngine.setMuted(next);
    e.target.textContent = next ? "Sound: OFF" : "Sound: ON";
  };

  function handleAction() {
    if (mode === "menu") return;
    if (mode === "game1") Game1.action();
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.action();
  }

  canvas.addEventListener("click", (e) => {
    if (mode === "menu") {
      const rect = canvas.getBoundingClientRect();
      const y = ((e.clientY - rect.top) / rect.height) * 480;
      if (y >= 220 && y <= 290) setMode("game1");
      if (y >= 310 && y <= 380) setMode("game2");
      return;
    }
    handleAction();
  });

  window.addEventListener("keydown", (e) => {
    if (e.code === "Space" || e.code === "Enter") {
      e.preventDefault();
      if (mode === "menu") setMode("game1");
      else handleAction();
    }
    if (mode === "game1") Game1.key(e.code);
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.key(e.code);
  });

  function drawMenu(tick) {
    ArtEngine.drawLane1(ctx, tick);
    ctx.fillStyle = "rgba(15, 23, 42, 0.78)";
    ctx.fillRect(60, 50, 520, 380);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 3;
    ctx.strokeRect(60, 50, 520, 380);

    ctx.fillStyle = "#ef4444";
    ctx.font = "bold 36px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText("ELF BOWLING 1 & 2", 320, 115);

    ctx.fillStyle = "#f8fafc";
    ctx.font = "14px Courier New, monospace";
    ctx.fillText("1999 NStorm Holiday Classic • HTML5 Edition", 320, 148);

    // Button 1
    ctx.fillStyle = "#16a34a";
    ctx.fillRect(150, 220, 340, 65);
    ctx.strokeStyle = "#fff";
    ctx.strokeRect(150, 220, 340, 65);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 20px Courier New, monospace";
    ctx.fillText("PLAY ELF BOWLING 1", 320, 250);
    ctx.font = "12px Courier New, monospace";
    ctx.fillText("Classic 10-Frame North Pole Lane", 320, 270);

    // Button 2
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(150, 310, 340, 65);
    ctx.strokeRect(150, 310, 340, 65);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 20px Courier New, monospace";
    ctx.fillText("PLAY ELF BOWLING 2", 320, 340);
    ctx.font = "12px Courier New, monospace";
    ctx.fillText("Elves in Paradise Cruise Shuffleboard", 320, 360);
  }

  let tick = 0;
  function loop() {
    tick++;
    if (mode === "menu") drawMenu(tick);
    if (mode === "game1") Game1.updateAndDraw(ctx, tick);
    if (mode === "game2" && typeof Game2 !== "undefined") Game2.updateAndDraw(ctx, tick);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);

  return { setMode };
})();
const Game1 = (() => {
  const TAUNTS = ["Elf, elf, baby!", "Fewer toys, Higher wages!", "Geez Santa, You're slower than Christmas!", "Is that all you got?", "Ho-ho-hopeless!", "Overtime pay!", "Missed me!"];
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

  function spawnRack() {
    elves = [];
    const rows = [
      [{ x: 320, y: 185 }],
      [{ x: 304, y: 168 }, { x: 336, y: 168 }],
      [{ x: 288, y: 151 }, { x: 320, y: 151 }, { x: 352, y: 151 }],
      [{ x: 272, y: 134 }, { x: 304, y: 134 }, { x: 336, y: 134 }, { x: 368, y: 134 }]
    ];
    let id = 1;
    rows.forEach((row) =>
      row.forEach((p) => {
        const r = Math.random();
        const pose = r < 0.18 ? "moon" : r < 0.34 ? "sign" : "idle";
        elves.push({ id: id++, x: p.x, y: p.y, homeX: p.x, knocked: false, vx: 0, vy: 0, spin: 0, pose });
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

  function action() {
    if (phase === "gameover") return reset();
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
      say("STRIKE! Take that!", "santa", santaX, 400);
    } else if (knockedNow === 0) {
      AudioEngine.playSfx("gutter");
      santaState = "gutter";
      say("Gutter ball! Ha-ha!", "elf");
    } else if (standing === 0) {
      AudioEngine.playSfx("strike");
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
        say("Game over! Final score " + computeScore(), "santa", 320, 380);
        return;
      }
    }
    santaState = "idle";
    prepShot();
  }

  function updateAndDraw(ctx, tick) {
    ArtEngine.drawLane1(ctx, tick);

    // HUD Scoreboard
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

    // Head-pin dodge gag
    const headElf = elves.find((e) => e.id === 1 && !e.knocked);
    if (phase === "roll" && !dodged && headElf && ball.y < 235 && Math.abs(ball.x - headElf.x) < 16 && Math.random() < 0.16) {
      dodged = true;
      headElf.x -= 26;
      AudioEngine.playSfx("dodge");
      say("Too slow, Santa!", "elf", headElf.x, headElf.y);
    }

    let knockedThisTick = 0;
    elves.forEach((e) => {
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
      ArtEngine.drawElf(ctx, e, tick);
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
      const r = 7 + progress * 7;
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, r, 0, Math.PI * 2);
      ctx.fill();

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
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fillRect(140, 180, 360, 120);
      ctx.strokeStyle = "#facc15";
      ctx.strokeRect(140, 180, 360, 120);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 22px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`FINAL SCORE: ${computeScore()}`, 320, 230);
      ctx.font = "14px Courier New, monospace";
      ctx.fillText("Click or Press Space to Bowl Again", 320, 268);
    }
  }

  return { reset, action, key, updateAndDraw };
})();
