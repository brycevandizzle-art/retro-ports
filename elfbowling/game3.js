const Game3 = (() => {
  const BOARD_X = 152, BOARD_Y = 76, TILE = 42;
  let board = []; // 8x8: null or { team: "santa"|"dingle", king: bool, id: num }
  let turn = "santa";
  let selected = null;
  let validMoves = [];
  let vsAi = true;
  let aiTimer = 0;
  let santaAnim = 0, dingleAnim = 0;
  let flyingElves = [];
  let bubble = { text: "", timer: 0, x: 320, y: 65 };
  let winner = null;

  function say(text, role = "santa", x = 80, y = 260) {
    bubble = { text, timer: 110, x, y };
    AudioEngine.speak(text, role);
  }

  function reset() {
    board = Array.from({ length: 8 }, () => Array(8).fill(null));
    let id = 1;
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if ((r + c) % 2 === 1) {
          if (r < 3) board[r][c] = { team: "dingle", king: false, id: id++ };
          else if (r > 4) board[r][c] = { team: "santa", king: false, id: id++ };
        }
      }
    }
    turn = "santa";
    selected = null;
    validMoves = [];
    flyingElves = [];
    santaAnim = 0;
    dingleAnim = 0;
    winner = null;
    say("Your move! Red elves go up!", "santa", 90, 260);
  }

  function getPieceMoves(r, c, jumpsOnly = false) {
    const p = board[r][c];
    if (!p) return [];
    const dirs = [];
    if (p.team === "santa" || p.king) dirs.push([-1, -1], [-1, 1]);
    if (p.team === "dingle" || p.king) dirs.push([1, -1], [1, 1]);

    const moves = [];
    dirs.forEach(([dr, dc]) => {
      const nr = r + dr, nc = c + dc;
      const jr = r + dr * 2, jc = c + dc * 2;
      if (jr >= 0 && jr < 8 && jc >= 0 && jc < 8 && board[nr][nc] && board[nr][nc].team !== p.team && !board[jr][jc]) {
        moves.push({ fromR: r, fromC: c, toR: jr, toC: jc, capR: nr, capC: nc });
      } else if (!jumpsOnly && nr >= 0 && nr < 8 && nc >= 0 && nc < 8 && !board[nr][nc]) {
        moves.push({ fromR: r, fromC: c, toR: nr, toC: nc, capR: null, capC: null });
      }
    });
    return moves;
  }

  function getAllTeamMoves(team) {
    let jumps = [], steps = [];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        if (board[r][c] && board[r][c].team === team) {
          getPieceMoves(r, c).forEach((m) => (m.capR !== null ? jumps.push(m) : steps.push(m)));
        }
      }
    }
    return jumps.length > 0 ? jumps : steps;
  }

  function executeMove(m) {
    const piece = board[m.fromR][m.fromC];
    board[m.fromR][m.fromC] = null;
    board[m.toR][m.toC] = piece;

    if (piece.team === "santa") santaAnim = 42;
    else dingleAnim = 42;

    if (m.capR !== null) {
      const victim = board[m.capR][m.capC];
      board[m.capR][m.capC] = null;
      flyingElves.push({
        ...victim,
        x: BOARD_X + m.capC * TILE + TILE / 2,
        y: BOARD_Y + m.capR * TILE + TILE - 4,
        vx: (Math.random() - 0.5) * 6,
        vy: -5.5,
        spin: 0,
        knocked: true
      });
      AudioEngine.playSfx("pin");
    } else {
      AudioEngine.playSfx("click");
    }

    // Check King promotion
    let promoted = false;
    if (!piece.king && ((piece.team === "santa" && m.toR === 0) || (piece.team === "dingle" && m.toR === 7))) {
      piece.king = true;
      promoted = true;
      AudioEngine.playSfx("strike");
      say("KING ME! Ho ho ho!", piece.team === "santa" ? "santa" : "elf", piece.team === "santa" ? 90 : 550, 260);
    }

    // Chain multi-jump if available
    if (m.capR !== null && !promoted) {
      const nextJumps = getPieceMoves(m.toR, m.toC, true);
      if (nextJumps.length > 0) {
        selected = { r: m.toR, c: m.toC };
        validMoves = nextJumps;
        if (turn === "dingle" && vsAi) aiTimer = 28;
        return;
      }
    }

    selected = null;
    validMoves = [];
    turn = turn === "santa" ? "dingle" : "santa";

    const nextMoves = getAllTeamMoves(turn);
    if (nextMoves.length === 0) {
      winner = turn === "santa" ? "DINGLE KRINGLE" : "SANTA CLAUS";
      AudioEngine.playSfx("gameover");
    } else if (turn === "dingle" && vsAi) {
      aiTimer = 38;
    }
  }
  function action(coords) {
    if (winner) return reset();
    if (!coords) return;

    // Top HUD mode toggle button (1P vs CPU / 2P Local)
    if (coords.x >= 235 && coords.x <= 405 && coords.y >= 12 && coords.y <= 44) {
      vsAi = !vsAi;
      AudioEngine.playSfx("click");
      if (vsAi && turn === "dingle") aiTimer = 25;
      return;
    }

    if (vsAi && turn === "dingle") return;

    const c = Math.floor((coords.x - BOARD_X) / TILE);
    const r = Math.floor((coords.y - BOARD_Y) / TILE);
    if (r < 0 || r >= 8 || c < 0 || c >= 8) return;

    // Check if clicked square is a valid destination for selected piece
    const chosenMove = validMoves.find((m) => m.toR === r && m.toC === c);
    if (chosenMove) {
      executeMove(chosenMove);
      return;
    }

    // Select own piece (enforcing mandatory jump rule if any jump exists)
    const clickedPiece = board[r][c];
    if (clickedPiece && clickedPiece.team === turn) {
      const teamMoves = getAllTeamMoves(turn);
      const pieceMoves = teamMoves.filter((m) => m.fromR === r && m.fromC === c);
      if (pieceMoves.length > 0) {
        selected = { r, c };
        validMoves = pieceMoves;
        AudioEngine.playSfx("click");
      } else {
        say("You must take the jump!", turn === "santa" ? "santa" : "elf", turn === "santa" ? 90 : 550, 260);
      }
    }
  }

  function key() {}

  function updateAndDraw(ctx, tick) {
    // Split North Pole (left) vs Paradise Ocean (right) backdrop
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 320, 480);
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(320, 0, 320, 480);

    // Snow & Sand floors under Santa and Dingle
    ctx.fillStyle = "#f1f5f9";
    ctx.fillRect(0, 340, 320, 140);
    ctx.fillStyle = "#fde68a";
    ctx.fillRect(320, 340, 320, 140);

    // Top HUD
    ctx.fillStyle = "rgba(15, 23, 42, 0.9)";
    ctx.fillRect(10, 8, 620, 42);
    ctx.strokeStyle = "#475569";
    ctx.strokeRect(10, 8, 620, 42);

    ctx.fillStyle = turn === "santa" ? "#4ade80" : "#94a3b8";
    ctx.font = "bold 14px Courier New, monospace";
    ctx.textAlign = "left";
    ctx.fillText("RED: SANTA", 22, 34);

    // Mode toggle pill
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(235, 13, 170, 30);
    ctx.strokeStyle = "#facc15";
    ctx.strokeRect(235, 13, 170, 30);
    ctx.fillStyle = "#facc15";
    ctx.textAlign = "center";
    ctx.fillText(vsAi ? "MODE: 1P vs CPU" : "MODE: 2P LOCAL", 320, 33);

    ctx.fillStyle = turn === "dingle" ? "#38bdf8" : "#94a3b8";
    ctx.textAlign = "right";
    ctx.fillText("BLUE: DINGLE", 618, 34);

    // Handle Dingle AI turn
    if (!winner && vsAi && turn === "dingle" && --aiTimer <= 0) {
      const moves = validMoves.length > 0 ? validMoves : getAllTeamMoves("dingle");
      if (moves.length > 0) {
        const pick = moves[Math.floor(Math.random() * moves.length)];
        executeMove(pick);
      }
    }

    // Board frame
    ctx.fillStyle = "#451a03";
    ctx.fillRect(BOARD_X - 8, BOARD_Y - 8, TILE * 8 + 16, TILE * 8 + 16);

    // 8x8 Checkerboard squares
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const x = BOARD_X + c * TILE;
        const y = BOARD_Y + r * TILE;
        const isDark = (r + c) % 2 === 1;
        ctx.fillStyle = isDark ? "#78350f" : "#fef3c7";
        ctx.fillRect(x, y, TILE, TILE);

        if (selected && selected.r === r && selected.c === c) {
          ctx.fillStyle = "rgba(250, 204, 21, 0.45)";
          ctx.fillRect(x, y, TILE, TILE);
        }
        if (validMoves.some((m) => m.toR === r && m.toC === c)) {
          ctx.fillStyle = "rgba(34, 197, 94, 0.55)";
          ctx.fillRect(x + 4, y + 4, TILE - 8, TILE - 8);
        }
      }
    }

    // Draw Elf Checker Pieces (top-to-bottom for clean overlap)
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        const p = board[r][c];
        if (!p) continue;
        const px = BOARD_X + c * TILE + TILE / 2;
        const py = BOARD_Y + r * TILE + TILE - 4;

        // Team pedestal disc
        ctx.fillStyle = p.team === "santa" ? "#dc2626" : "#2563eb";
        ctx.beginPath();
        ctx.ellipse(px, py - 2, 15, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = p.king ? "#facc15" : "#ffffff";
        ctx.lineWidth = p.king ? 2 : 1;
        ctx.stroke();

        // Elf sprite (Green for Santa, Swimsuit for Dingle; Kings hold sign or wear crown)
        const elfObj = {
          id: p.id,
          x: px,
          y: py,
          team: p.team === "dingle" ? "dingle" : null,
          pose: p.king && p.team === "santa" ? "sign" : "dance"
        };
        ArtEngine.drawElf(ctx, elfObj, tick, false);

        if (p.king) {
          ctx.fillStyle = "#facc15";
          ctx.font = "bold 11px monospace";
          ctx.textAlign = "center";
          ctx.fillText("★", px, py - 38);
        }
      }
    }

    // Captured flying elves
    flyingElves.forEach((f) => {
      f.x += f.vx;
      f.y += f.vy;
      f.vy += 0.25;
      f.spin += 0.25;
      ArtEngine.drawElf(ctx, f, tick, false);
    });
    flyingElves = flyingElves.filter((f) => f.y < 520);

    // Side hosts: Red Santa on Left, Blue Dingle on Right
    if (santaAnim > 0) santaAnim--;
    if (dingleAnim > 0) dingleAnim--;
    if (ArtEngine.drawCheckersHost) {
      ArtEngine.drawCheckersHost(ctx, "santa", 74, 345, santaAnim, tick);
      ArtEngine.drawCheckersHost(ctx, "dingle", 566, 345, dingleAnim, tick);
    }

    if (bubble.timer > 0) {
      bubble.timer--;
      ArtEngine.drawBubble(ctx, bubble.x, bubble.y, bubble.text);
    }

    if (winner) {
      ctx.fillStyle = "rgba(15, 23, 42, 0.88)";
      ctx.fillRect(140, 185, 360, 110);
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.strokeRect(140, 185, 360, 110);
      ctx.fillStyle = "#facc15";
      ctx.font = "bold 20px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText(`${winner} WINS!`, 320, 230);
      ctx.fillStyle = "#fff";
      ctx.font = "13px Courier New, monospace";
      ctx.fillText("Click Anywhere to Play Again", 320, 265);
    }
  }

  return { reset, action, key, updateAndDraw };
})();
