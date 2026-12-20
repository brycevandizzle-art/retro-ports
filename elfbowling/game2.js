const Game2 = (() => {
  const TARGET_SCORE = 100;
  const QUIPS = [
    "Watch out for sharks!",
    "Dingle's gonna win!",
    "Wax the deck!",
    "Don't sink me!",
    "Sunburn incoming!"
  ];

  let phase = "pos"; // "pos" | "aim" | "power" | "slide" | "ai_wait" | "round_end" | "gameover"
  let turn = "santa"; // "santa" | "dingle"
  let shooterX = 320, posDir = 1.5;
  let aimAngle = 0, aimDir = 0.018;
  let power = 0.5, powerDir = 0.016;
  let pucks = [];
  let activePuck = null;
  let santaScore = 0, dingleScore = 0;
  let shotsLeft = { santa: 3, dingle: 3 };
  let bubble = { text: "", timer: 0, x: 320, y: 150 };
  let waitTimer = 0;

  function say(text, role = "elf", x = 320, y = 140) {
    bubble = { text, timer: 115, x, y };
    AudioEngine.speak(text, role);
  }

  function reset() {
    santaScore = 0;
    dingleScore = 0;
    startRound();
  }

  function startRound() {
    pucks = [];
    shotsLeft = { santa: 3, dingle: 3 };
    turn = "santa";
    prepTurn();
    say(QUIPS[Math.floor(Math.random() * QUIPS.length)], "elf");
  }

  function prepTurn() {
    shooterX = 320;
    aimAngle = 0;
    power = 0.35;
    activePuck = null;
    if (turn === "santa") {
      phase = "pos";
    } else {
      phase = "ai_wait";
      waitTimer = 55;
    }
  }

  function launchPuck(team, x, angle, pwr) {
    const speed = 4.2 + pwr * 4.8;
    const puck = {
      id: Date.now() + Math.random(),
      team,
      x,
      y: 420,
      vx: Math.sin(angle) * speed,
      vy: -Math.cos(angle) * speed,
      knocked: false,
      sunk: false,
      pose: "idle"
    };
    pucks.push(puck);
    activePuck = puck;
    phase = "slide";
    AudioEngine.startRoll();
    if (team === "santa") AudioEngine.speak("Ho ho ho!", "santa");
  }

  function action(coords) {
    if (phase === "gameover") {
      if (coords && coords.x > 330 && coords.y > 360) {
        return ArcadeRouter.setMode("menu");
      }
      return reset();
    }
    if (phase === "round_end") return startRound();
    if (turn !== "santa") return;

    AudioEngine.playSfx("click");
    if (phase === "pos") phase = "aim";
    else if (phase === "aim") phase = "power";
    else if (phase === "power") launchPuck("santa", shooterX, aimAngle, power);
  }

  function key(code) {
    if (turn === "santa" && phase === "pos") {
      if (code === "ArrowLeft") shooterX = Math.max(170, shooterX - 10);
      if (code === "ArrowRight") shooterX = Math.min(470, shooterX + 10);
    }
  }

  function zonePoints(y, sunk) {
    if (sunk) return -10;
    if (y >= 120 && y < 155) return 40;
    if (y >= 155 && y < 190) return 30;
    if (y >= 190 && y < 230) return 20;
    if (y >= 230 && y <= 275) return 10;
    return 0;
  }

  function tallyRound() {
    let sRound = 0, dRound = 0;
    pucks.forEach((p) => {
      const pts = zonePoints(p.y, p.sunk);
      if (p.team === "santa") sRound += pts;
      else dRound += pts;
    });
    santaScore = Math.max(0, santaScore + sRound);
    dingleScore = Math.max(0, dingleScore + dRound);

    if (santaScore >= TARGET_SCORE || dingleScore >= TARGET_SCORE) {
      phase = "gameover";
      AudioEngine.playSfx("gameover");
      const won = santaScore >= dingleScore;
      say(won ? "Santa wins the cruise!" : "Dingle Kringle takes it!", "santa", 320, 360);
    } else {
      phase = "round_end";
      say(`Round over! Santa +${sRound}, Dingle +${dRound}`, "elf", 320, 160);
    }
  }
  function resolvePuckPhysics() {
    let anyMoving = false;

    for (let i = 0; i < pucks.length; i++) {
      const p = pucks[i];
      if (p.sunk) continue;

      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.978;
      p.vy *= 0.978;

      if (Math.hypot(p.vx, p.vy) > 0.08) {
        anyMoving = true;
      } else {
        p.vx = 0;
        p.vy = 0;
      }

      const progress = Math.max(0, Math.min(1, (p.y - 110) / 370));
      const halfDeck = 110 + progress * 90;
      if (Math.abs(p.x - 320) > halfDeck || p.y < 108) {
        p.sunk = true;
        p.vx = 0;
        p.vy = 0;
        AudioEngine.playSfx("splash");
        say("Man overboard! -10!", "elf", Math.max(120, Math.min(520, p.x)), Math.max(130, p.y));
      }

      for (let j = i + 1; j < pucks.length; j++) {
        const q = pucks[j];
        if (q.sunk) continue;
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 0 && dist < 24) {
          const nx = dx / dist, ny = dy / dist;
          const overlap = 24 - dist;
          p.x -= nx * overlap * 0.5;
          p.y -= ny * overlap * 0.5;
          q.x += nx * overlap * 0.5;
          q.y += ny * overlap * 0.5;

          const pDot = p.vx * nx + p.vy * ny;
          const qDot = q.vx * nx + q.vy * ny;
          const impulse = (pDot - qDot) * 0.85;
          p.vx -= impulse * nx;
          p.vy -= impulse * ny;
          q.vx += impulse * nx;
          q.vy += impulse * ny;
          AudioEngine.playSfx("cdeck-1");
          anyMoving = true;
        }
      }
    }

    if (!anyMoving) {
      AudioEngine.stopRoll();
      if (shotsLeft.santa === 0 && shotsLeft.dingle === 0) {
        tallyRound();
      } else {
        turn = turn === "santa" ? "dingle" : "santa";
        prepTurn();
      }
    }
  }

  function updateAndDraw(ctx, tick) {
    ArtEngine.drawDeck2(ctx, tick);

    ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
    ctx.fillRect(10, 8, 620, 44);
    ctx.strokeStyle = "#475569";
    ctx.strokeRect(10, 8, 620, 44);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 14px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText(`SANTA: ${santaScore} (${shotsLeft.santa} left)`, 20, 35);
    ctx.textAlign = "center";
    ctx.fillStyle = "#38bdf8";
    ctx.fillText(`GOAL: ${TARGET_SCORE}`, 320, 35);
    ctx.textAlign = "right";
    ctx.fillStyle = "#f87171";
    ctx.fillText(`DINGLE: ${dingleScore} (${shotsLeft.dingle} left)`, 618, 35);

    if (phase === "pos") {
      shooterX += posDir;
      if (shooterX > 460 || shooterX < 180) posDir *= -1;
    } else if (phase === "aim") {
      aimAngle += aimDir;
      if (aimAngle > 0.36 || aimAngle < -0.36) aimDir *= -1;
    } else if (phase === "power") {
      power += powerDir;
      if (power > 1 || power < 0.15) powerDir *= -1;
    } else if (phase === "ai_wait") {
      shooterX = 320 + Math.sin(tick * 0.08) * 65;
      if (--waitTimer <= 0) {
        shotsLeft.dingle--;
        const aiAngle = (Math.random() - 0.5) * 0.24;
        const aiPower = 0.58 + Math.random() * 0.24;
        launchPuck("dingle", shooterX, aiAngle, aiPower);
      }
    } else if (phase === "slide") {
      resolvePuckPhysics();
    }

      [...pucks].sort((a, b) => a.y - b.y).forEach((p) => {
      if (p.sunk) return;
      ctx.fillStyle = p.team === "santa" ? "#dc2626" : "#2563eb";
      ctx.beginPath();
      ctx.ellipse(p.x, p.y, 13, 7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ArtEngine.drawElf(ctx, p, tick);
    });

    if (turn === "santa" && (phase === "aim" || phase === "power")) {
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(shooterX, 420);
      ctx.lineTo(shooterX + Math.sin(aimAngle) * 95, 420 - Math.cos(aimAngle) * 95);
      ctx.stroke();
    }
    if (turn === "santa" && phase === "power") {
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(575, 250, 22, 150);
      ctx.fillStyle = power > 0.8 ? "#ef4444" : "#22c55e";
      const h = power * 146;
      ctx.fillRect(577, 398 - h, 18, h);
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(575, 250, 22, 150);
    }

    if (phase === "slide" && activePuck && activePuck.team === "santa" && !activePuck.counted) {
      activePuck.counted = true;
      shotsLeft.santa--;
    }

    const shooterState = phase === "slide" ? "throw" : "idle";
    ArtEngine.drawSanta(ctx, shooterX, 468, shooterState, turn === "dingle", true);

    if (bubble.timer > 0) {
      bubble.timer--;
      ArtEngine.drawBubble(ctx, bubble.x, bubble.y, bubble.text);
    }

    if (phase === "gameover") {
      if (!ArtEngine.drawEndScreen2(ctx, santaScore, dingleScore)) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
        ctx.fillRect(130, 180, 380, 120);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 20px Courier New, monospace";
        ctx.textAlign = "center";
        ctx.fillText(`FINAL: SANTA ${santaScore} - DINGLE ${dingleScore}`, 320, 228);
      }
    } else if (phase === "round_end") {
      ctx.fillStyle = "rgba(15, 23, 42, 0.86)";
      ctx.fillRect(130, 180, 380, 120);
      ctx.strokeStyle = "#facc15";
      ctx.strokeRect(130, 180, 380, 120);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 20px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText("ROUND COMPLETE!", 320, 228);
      ctx.font = "14px Courier New, monospace";
      ctx.fillText("Click or Space for Next Round", 320, 266);
    }
  }

  return { reset, action, key, updateAndDraw };
})();
