const Game4 = (() => {
  // 3v3 ElfMon Squads using your authentic sprite poses & 85-clip sound bank
  const ROSTER_TEMPLATES = {
    picket: {
      name: "PICKET ELF",
      maxHp: 100,
      pose: "sign",
      team: null,
      moves: [
        { name: "SIGN SLAM",   dmg: [18, 25], sfx: "hit-1",    anim: "attack", msg: "whacks with SANTA SUX!" },
        { name: "UNION RANT",  dmg: [12, 18], sfx: "taunt1-1", anim: "taunt",  heal: 12, msg: "demands overtime (+12 HP)!" },
        { name: "FULL MOON",   dmg: [22, 30], sfx: "fart-1",   anim: "moon",   msg: "moons & blasts toxic gas!" },
        { name: "STRIKE BOWL", dmg: [28, 36], sfx: "stdude-1", anim: "attack", msg: "lands a devastating strike!" }
      ]
    },
    mooner: {
      name: "CHEEKY ELF",
      maxHp: 95,
      pose: "moon",
      team: null,
      moves: [
        { name: "BUTT SMACK",  dmg: [16, 24], sfx: "butt-1",   anim: "moon",   msg: "smacks bare cheeks!" },
        { name: "RIPPER FART", dmg: [24, 32], sfx: "fartd-1",  anim: "moon",   msg: "unleashes a silent-but-deadly!" },
        { name: "EGGNOG CHUG", dmg: [0, 0],   sfx: "slurp-1",  anim: "dance",  heal: 26, msg: "chugs eggnog (+26 HP)!" },
        { name: "HEADLESS GAG",dmg: [26, 35], sfx: "escream-1",anim: "headless", msg: "pops head off in horror!" }
      ]
    },
    heckler: {
      name: "SMOKER ELF",
      maxHp: 105,
      pose: "heckle",
      team: null,
      moves: [
        { name: "SMOKE COUGH", dmg: [17, 23], sfx: "smoke-1",  anim: "heckle", msg: "blows secondhand smoke!" },
        { name: "TRASH TALK",  dmg: [14, 20], sfx: "ebaby-1",  anim: "dance",  heal: 14, msg: "sings Elf Elf Baby (+14 HP)!" },
        { name: "WEDGIE PULL", dmg: [23, 31], sfx: "wedgie-1", anim: "attack", msg: "gives an atomic wedgie!" },
        { name: "BOOYA BLAST", dmg: [27, 36], sfx: "booya-1",  anim: "attack", msg: "shouts BOOYA!" }
      ]
    },
    surfer: {
      name: "SURFER ELF",
      maxHp: 100,
      pose: "dance",
      team: "dingle",
      moves: [
        { name: "DECK SLIDE",  dmg: [18, 24], sfx: "cdeck-1",  anim: "attack", msg: "slides across the waxed deck!" },
        { name: "SHARK BAIT",  dmg: [24, 33], sfx: "crabs-1",  anim: "attack", msg: "summons hungry sharks!" },
        { name: "TROPIC NAP",  dmg: [0, 0],   sfx: "whoo-1",   anim: "dance",  heal: 24, msg: "soaks up sun (+24 HP)!" },
        { name: "OVERBOARD",   dmg: [28, 36], sfx: "sfall-1",  anim: "attack", msg: "tosses foe overboard!" }
      ]
    }
  };

  let playerTeam = [], enemyTeam = [];
  let pIdx = 0, eIdx = 0;
  let phase = "choose"; // "choose" | "anim" | "enemy_wait" | "gameover"
  let battleLog = "A wild Dingle Kringle squad appears!";
  let animState = { who: null, type: null, timer: 0 };
  let enemyTimer = 0;
  let winner = null;

  function cloneMon(tplKey, id) {
    const t = ROSTER_TEMPLATES[tplKey];
    return { ...t, id, hp: t.maxHp, knocked: false, spin: 0 };
  }

  function reset() {
    playerTeam = [cloneMon("picket", 1), cloneMon("mooner", 2), cloneMon("heckler", 3)];
    enemyTeam  = [cloneMon("surfer", 4), cloneMon("mooner", 5), cloneMon("picket", 6)];
    enemyTeam.forEach((m) => (m.team = "dingle"));
    pIdx = 0;
    eIdx = 0;
    phase = "choose";
    winner = null;
    battleLog = `Go! ${playerTeam[0].name}! Choose an attack!`;
    AudioEngine.speak("Ho ho ho!", "santa");
  }

  function runMove(attacker, defender, move, isPlayer) {
    const dmg = move.dmg[1] > 0
      ? Math.floor(move.dmg[0] + Math.random() * (move.dmg[1] - move.dmg[0] + 1))
      : 0;
    defender.hp = Math.max(0, defender.hp - dmg);
    if (move.heal) attacker.hp = Math.min(attacker.maxHp, attacker.hp + move.heal);

    AudioEngine.playSfx(move.sfx);
    animState = { who: isPlayer ? "player" : "enemy", type: move.anim, timer: 48 };
    battleLog = `${attacker.name} ${move.msg}${dmg > 0 ? ` (-${dmg} HP)` : ""}`;

    if (defender.hp === 0) {
      defender.knocked = true;
      AudioEngine.playSfx("escream-1");
    }
  }

  function advanceTurn(justPlayedPlayer) {
    const pMon = playerTeam[pIdx];
    const eMon = enemyTeam[eIdx];

    if (eMon.hp === 0) {
      const nextE = enemyTeam.findIndex((m) => m.hp > 0);
      if (nextE === -1) {
        winner = "SANTA CLAUS";
        phase = "gameover";
        battleLog = "Dingle Kringle is out of elves! Santa wins!";
        AudioEngine.playSfx("strike");
        return;
      }
      eIdx = nextE;
      battleLog = `Dingle sends out ${enemyTeam[eIdx].name}!`;
      phase = "choose";
      return;
    }

    if (pMon.hp === 0) {
      const nextP = playerTeam.findIndex((m) => m.hp > 0);
      if (nextP === -1) {
        winner = "DINGLE KRINGLE";
        phase = "gameover";
        battleLog = "All your elves fainted! Dingle wins!";
        AudioEngine.playSfx("gameover");
        return;
      }
      pIdx = nextP;
      battleLog = `Go! ${playerTeam[pIdx].name}!`;
      phase = "choose";
      return;
    }

    if (justPlayedPlayer) {
      phase = "enemy_wait";
      enemyTimer = 45;
    } else {
      phase = "choose";
    }
  }
  function action(coords) {
    if (phase === "gameover") return reset();
    if (phase !== "choose" || !coords) return;

    const pMon = playerTeam[pIdx];
    const eMon = enemyTeam[eIdx];

    // Swap ElfMon button (top-right of command box: x: 465..620, y: 344..376)
    if (coords.x >= 465 && coords.x <= 620 && coords.y >= 344 && coords.y <= 376) {
      const nextAlive = playerTeam.findIndex((m, idx) => idx !== pIdx && m.hp > 0);
      if (nextAlive !== -1) {
        pIdx = nextAlive;
        AudioEngine.playSfx("click");
        battleLog = `Santa swapped in ${playerTeam[pIdx].name}!`;
        phase = "enemy_wait";
        enemyTimer = 42;
      } else {
        battleLog = "No other healthy elves left to swap!";
      }
      return;
    }

    // 2x2 Move Buttons inside bottom command panel (y: 382..468)
    const btns = [
      { idx: 0, x: 20,  y: 384, w: 292, h: 38 },
      { idx: 1, x: 328, y: 384, w: 292, h: 38 },
      { idx: 2, x: 20,  y: 428, w: 292, h: 38 },
      { idx: 3, x: 328, y: 428, w: 292, h: 38 }
    ];
    const hit = btns.find(
      (b) => coords.x >= b.x && coords.x <= b.x + b.w && coords.y >= b.y && coords.y <= b.y + b.h
    );
    if (hit) {
      phase = "anim";
      runMove(pMon, eMon, pMon.moves[hit.idx], true);
    }
  }

  function key(code) {
    if (phase === "gameover" && (code === "Space" || code === "Enter")) return reset();
    if (phase !== "choose") return;
    const keyMap = { Digit1: 0, Digit2: 1, Digit3: 2, Digit4: 3 };
    if (code in keyMap) {
      phase = "anim";
      runMove(playerTeam[pIdx], enemyTeam[eIdx], playerTeam[pIdx].moves[keyMap[code]], true);
    }
  }

  function drawHpBox(ctx, x, y, mon, teamList) {
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(x, y, 235, 64);
    ctx.strokeStyle = "#facc15";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, 235, 64);

    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText(mon.name, x + 12, y + 20);

    // Remaining squad pokeball/elf dots
    teamList.forEach((m, i) => {
      ctx.fillStyle = m.hp > 0 ? "#22c55e" : "#ef4444";
      ctx.beginPath();
      ctx.arc(x + 190 + i * 14, y + 15, 4.5, 0, Math.PI * 2);
      ctx.fill();
    });

    // HP Bar
    const pct = Math.max(0, mon.hp / mon.maxHp);
    ctx.fillStyle = "#334155";
    ctx.fillRect(x + 12, y + 30, 210, 12);
    ctx.fillStyle = pct > 0.5 ? "#22c55e" : pct > 0.2 ? "#facc15" : "#ef4444";
    ctx.fillRect(x + 12, y + 30, 210 * pct, 12);
    ctx.strokeStyle = "#94a3b8";
    ctx.strokeRect(x + 12, y + 30, 210, 12);

    ctx.fillStyle = "#cbd5e1";
    ctx.font = "11px Courier New, monospace";
    ctx.fillText(`HP: ${mon.hp} / ${mon.maxHp}`, x + 12, y + 56);
  }

  function updateAndDraw(ctx, tick) {
    // Classic split-sky / snowy arena backdrop
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 640, 210);
    ctx.fillStyle = "#e2e8f0";
    ctx.fillRect(0, 210, 640, 130);

    // Battle platforms
    ctx.fillStyle = "#94a3b8";
    ctx.beginPath();
    ctx.ellipse(455, 195, 85, 24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(195, 305, 95, 28, 0, 0, Math.PI * 2);
    ctx.fill();

    // Update animation & enemy AI timers
    if (phase === "anim") {
      if (--animState.timer <= 0) {
        const wasPlayer = animState.who === "player";
        animState = { who: null, type: null, timer: 0 };
        advanceTurn(wasPlayer);
      }
    } else if (phase === "enemy_wait") {
      if (--enemyTimer <= 0) {
        const eMon = enemyTeam[eIdx];
        const pick = eMon.moves[Math.floor(Math.random() * eMon.moves.length)];
        phase = "anim";
        runMove(eMon, playerTeam[pIdx], pick, false);
      }
    }

    const pMon = playerTeam[pIdx];
    const eMon = enemyTeam[eIdx];

    // Trainers in corners (Dingle top-right, Santa bottom-left)
    if (ArtEngine.drawCheckersHost) {
      ArtEngine.drawCheckersHost(ctx, "dingle", 585, 165, animState.who === "enemy" ? animState.timer : 0, tick);
      ArtEngine.drawCheckersHost(ctx, "santa", 62, 330, animState.who === "player" ? animState.timer : 0, tick);
    }

    // Draw Enemy ElfMon (Top-Right Platform, scaled 1.6x)
    const eLungeX = animState.who === "enemy" && animState.type === "attack" ? -35 : 0;
    const eLungeY = animState.who === "enemy" && animState.type === "attack" ? 25 : 0;
    const eDraw = {
      ...eMon,
      x: 455 + eLungeX,
      y: 192 + eLungeY,
      pose: animState.who === "enemy" && animState.type !== "attack" ? animState.type : eMon.pose,
      spin: eMon.knocked ? tick * 0.25 : 0
    };
    ctx.save();
    ctx.translate(eDraw.x, eDraw.y);
    ctx.scale(1.6, 1.6);
    ArtEngine.drawElf(ctx, { ...eDraw, x: 0, y: 0 }, tick, false);
    ctx.restore();

    // Draw Player ElfMon (Bottom-Left Platform, scaled 1.85x)
    const pLungeX = animState.who === "player" && animState.type === "attack" ? 40 : 0;
    const pLungeY = animState.who === "player" && animState.type === "attack" ? -25 : 0;
    const pDraw = {
      ...pMon,
      x: 195 + pLungeX,
      y: 302 + pLungeY,
      pose: animState.who === "player" && animState.type !== "attack" ? animState.type : pMon.pose,
      spin: pMon.knocked ? tick * 0.25 : 0
    };
    ctx.save();
    ctx.translate(pDraw.x, pDraw.y);
    ctx.scale(1.85, 1.85);
    ArtEngine.drawElf(ctx, { ...pDraw, x: 0, y: 0 }, tick, false);
    ctx.restore();

    // HP Status Boxes
    drawHpBox(ctx, 22, 18, eMon, enemyTeam);
    drawHpBox(ctx, 382, 260, pMon, playerTeam);

    // Bottom Battle Log & Command Panel
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 336, 640, 144);
    ctx.strokeStyle = "#475569";
    ctx.lineWidth = 2;
    ctx.strokeRect(2, 338, 636, 140);

    ctx.fillStyle = "#facc15";
    ctx.font = "bold 13px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText(battleLog, 20, 364);

    if (phase === "choose") {
      // Swap Elf button
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(465, 344, 155, 30);
      ctx.strokeStyle = "#38bdf8";
      ctx.strokeRect(465, 344, 155, 30);
      ctx.fillStyle = "#38bdf8";
      ctx.font = "bold 12px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText("SWAP ELF [TAB]", 542, 363);

      // 4 Move Buttons
      const btns = [
        { idx: 0, x: 20,  y: 384, w: 292, h: 38 },
        { idx: 1, x: 328, y: 384, w: 292, h: 38 },
        { idx: 2, x: 20,  y: 428, w: 292, h: 38 },
        { idx: 3, x: 328, y: 428, w: 292, h: 38 }
      ];
      btns.forEach((b) => {
        const mv = pMon.moves[b.idx];
        ctx.fillStyle = "#1e293b";
        ctx.fillRect(b.x, b.y, b.w, b.h);
        ctx.strokeStyle = "#f8fafc";
        ctx.strokeRect(b.x, b.y, b.w, b.h);
        ctx.fillStyle = "#fff";
        ctx.font = "bold 13px Courier New, monospace";
        ctx.textAlign = "left";
        ctx.fillText(`[${b.idx + 1}] ${mv.name}`, b.x + 12, b.y + 23);
        ctx.fillStyle = "#94a3b8";
        ctx.font = "11px Courier New, monospace";
        ctx.textAlign = "right";
        const tag = mv.heal ? `+${mv.heal} HP` : `${mv.dmg[0]}-${mv.dmg[1]} DMG`;
        ctx.fillText(tag, b.x + b.w - 10, b.y + 23);
      });
    } else if (phase === "gameover") {
      ctx.fillStyle = "#16a34a";
      ctx.fillRect(180, 396, 280, 52);
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(180, 396, 280, 52);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 15px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${winner} WINS! CLICK TO REMATCH`, 320, 427);
    }
  }

  return { reset, action, key, updateAndDraw };
})();
