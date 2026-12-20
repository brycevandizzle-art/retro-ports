const ArtEngine = (() => {
  const sprites = {};
  const keyedCanvases = {};
  const autoBoxes = {};

  const ruler = { active: false, sheetKey: "elvesSheet", mouseX: 0, mouseY: 0, dragStart: null, lastBox: null };

  function scanSpriteRows(img, bgR, bgG, bgB) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    const id = g.getImageData(0, 0, w, h);
    const d = id.data;

    const isFg = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      if (Math.abs(d[p] - bgR) > 20 || Math.abs(d[p + 1] - bgG) > 20 || Math.abs(d[p + 2] - bgB) > 20) {
        isFg[i] = 1;
      } else {
        d[p + 3] = 0;
      }
    }
    g.putImageData(id, 0, 0);

    // Filter out short text headers (< 22px tall) so Row 0 is the actual first sprite row
    const rows = [];
    let inRow = false, rStart = 0;
    for (let y = 0; y < h; y++) {
      let hasPixel = false;
      for (let x = 0; x < w; x++) { if (isFg[y * w + x]) { hasPixel = true; break; } }
      if (hasPixel && !inRow) { inRow = true; rStart = y; }
      else if (!hasPixel && inRow) {
        inRow = false;
        if (y - rStart >= 22) rows.push({ y0: rStart, y1: y - 1 });
      }
    }

    const slicedRows = rows.map((r) => {
      const cols = [];
      let inCol = false, cStart = 0;
      for (let x = 0; x < w; x++) {
        let hasPixel = false;
        for (let y = r.y0; y <= r.y1; y++) { if (isFg[y * w + x]) { hasPixel = true; break; } }
        if (hasPixel && !inCol) { inCol = true; cStart = x; }
        else if (!hasPixel && inCol) {
          inCol = false;
          if (x - cStart >= 12) {
            cols.push({ sx: cStart, sy: r.y0, sw: x - cStart, sh: r.y1 - r.y0 + 1 });
          }
        }
      }
      return cols;
    });

    return { canvas: c, rows: slicedRows };
  }

  function registerSprite(key, url) {
    const img = new Image();
    img.onload = () => {
      try {
        const tmp = document.createElement("canvas");
        tmp.width = 2; tmp.height = 2;
        const tg = tmp.getContext("2d");
        tg.drawImage(img, 0, 0);
        const bg = tg.getImageData(0, 0, 1, 1).data;
        const scanned = scanSpriteRows(img, bg[0], bg[1], bg[2]);
        keyedCanvases[key] = scanned.canvas;
        autoBoxes[key] = scanned.rows;
      } catch (e) {
        keyedCanvases[key] = img;
      }
    };
    img.src = url;
    sprites[key] = img;
  }

  function bindRulerEvents() {
    const canvas = document.getElementById("gameCanvas");
    if (!canvas) return;
    const toSheetCoords = (e) => {
      const rect = canvas.getBoundingClientRect();
      const cx = ((e.clientX - rect.left) / rect.width) * 640;
      const cy = ((e.clientY - rect.top) / rect.height) * 480;
      const img = sprites[ruler.sheetKey];
      if (!img || !img.naturalWidth) return { sx: 0, sy: 0 };
      const scale = Math.min(620 / img.naturalWidth, 420 / img.naturalHeight);
      return {
        sx: Math.max(0, Math.min(img.naturalWidth, Math.round((cx - 10) / scale))),
        sy: Math.max(0, Math.min(img.naturalHeight, Math.round((cy - 50) / scale)))
      };
    };
    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyR") ruler.active = !ruler.active;
      if (!ruler.active) return;
      const map = { Digit1: "selectSheet", Digit2: "elvesSheet", Digit3: "santaSheet", Digit4: "endSheet", Digit5: "titleSheet" };
      if (map[e.code]) { ruler.sheetKey = map[e.code]; ruler.lastBox = null; }
    });
    canvas.addEventListener("mousemove", (e) => {
      if (!ruler.active) return;
      const pt = toSheetCoords(e);
      ruler.mouseX = pt.sx; ruler.mouseY = pt.sy;
      if (ruler.dragStart) {
        ruler.lastBox = {
          sx: Math.min(ruler.dragStart.sx, pt.sx),
          sy: Math.min(ruler.dragStart.sy, pt.sy),
          sw: Math.abs(pt.sx - ruler.dragStart.sx),
          sh: Math.abs(pt.sy - ruler.dragStart.sy)
        };
      }
    });
    canvas.addEventListener("mousedown", (e) => { if (ruler.active) ruler.dragStart = toSheetCoords(e); });
    window.addEventListener("mouseup", () => {
      if (!ruler.active || !ruler.dragStart) return;
      ruler.dragStart = null;
      if (ruler.lastBox && ruler.lastBox.sw > 2 && ruler.lastBox.sh > 2 && navigator.clipboard) {
        const b = ruler.lastBox;
        navigator.clipboard.writeText(`{ sx: ${b.sx}, sy: ${b.sy}, sw: ${b.sw}, sh: ${b.sh} }`).catch(() => {});
      }
    });
  }
  window.addEventListener("DOMContentLoaded", bindRulerEvents);
  function drawRulerOverlay(ctx) {
    if (!ruler.active) return false;
    ctx.fillStyle = "#0f172a"; ctx.fillRect(0, 0, 640, 480);
    const img = sprites[ruler.sheetKey];
    if (!img || !img.naturalWidth) return true;
    const scale = Math.min(620 / img.naturalWidth, 420 / img.naturalHeight);
    ctx.drawImage(img, 10, 50, img.naturalWidth * scale, img.naturalHeight * scale);
    if (ruler.lastBox) {
      const b = ruler.lastBox;
      ctx.strokeStyle = "#facc15"; ctx.lineWidth = 2;
      ctx.strokeRect(10 + b.sx * scale, 50 + b.sy * scale, b.sw * scale, b.sh * scale);
    }
    ctx.fillStyle = "#1e293b"; ctx.fillRect(0, 0, 640, 34);
    ctx.fillStyle = "#facc15"; ctx.font = "bold 12px monospace"; ctx.textAlign = "left";
    const boxTxt = ruler.lastBox ? `BOX -> sx:${ruler.lastBox.sx} sy:${ruler.lastBox.sy} sw:${ruler.lastBox.sw} sh:${ruler.lastBox.sh}` : "Drag to box sprite";
    ctx.fillText(`[1-5: ${ruler.sheetKey}] (${ruler.mouseX},${ruler.mouseY}) ${boxTxt}`, 10, 22);
    return true;
  }

  function drawRowSprite(ctx, sheetKey, rowIdx, colIdx, dx, dy, dw, dh) {
    const sheet = keyedCanvases[sheetKey];
    const rows = autoBoxes[sheetKey];
    if (!sheet || !rows || !rows[rowIdx] || !rows[rowIdx][colIdx]) return false;
    const b = rows[rowIdx][colIdx];
    ctx.drawImage(sheet, b.sx, b.sy, b.sw, b.sh, dx, dy, dw, dh);
    return true;
  }

  function drawBubble(ctx, x, y, text) {
    if (!text) return;
    ctx.save(); ctx.font = "bold 11px Courier New, monospace";
    const w = ctx.measureText(text).width + 14;
    const bx = Math.max(8, Math.min(632 - w, x - w / 2));
    const by = Math.max(48, y - 34);
    ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#0f172a"; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx, by, w, 22, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#0f172a"; ctx.textAlign = "center";
    ctx.fillText(text, bx + w / 2, by + 15); ctx.restore();
  }

  function drawElf(ctx, elf, tick, ballActive = false) {
    ctx.save();
    ctx.translate(elf.x, elf.y);
    if (elf.knocked) { ctx.rotate(elf.spin || 0); ctx.scale(elf.scale || 1, elf.scale || 1); }

    const isGame2 = Boolean(elf.team);
    const t = Math.floor(tick / 14 + elf.id);
    let drawn = false;

    if (isGame2) {
      drawn = drawRowSprite(ctx, "elvesSheet", 9, t % 4, -15, -40, 30, 42);
    } else if (elf.knocked) {
      // Row 7 (index 6): cols 2..5 = 4 knocked-out tumble frames
      drawn = drawRowSprite(ctx, "elvesSheet", 6, 2 + (Math.floor(tick / 6) % 4), -20, -28, 40, 30);
    } else if (elf.pose === "headless") {
      // Row 3 (index 2): cols 0..1 = headless blood-gush flip; col 3 = pinsetter with stuck head lifting up
      drawn = drawRowSprite(ctx, "elvesSheet", 2, Math.floor(tick / 10) % 2, -15, -40, 30, 42);
      if (elf.headLift < 90) {
        elf.headLift = (elf.headLift || 0) + 1.2;
        drawRowSprite(ctx, "elvesSheet", 2, 3, -15, -62 - elf.headLift, 30, 38);
      }
    } else if (ballActive) {
      // Row 7 (index 6): cols 0..1 = panicked/scared turn-around while ball is rolling
      drawn = drawRowSprite(ctx, "elvesSheet", 6, Math.floor(tick / 8) % 2, -15, -40, 30, 42);
    } else if (elf.pose === "moon") {
      // Row 6 (index 5): cols 2..5 = turn -> drop pants -> alternating butt smack (cols 4 & 5)
      const seq = [2, 3, 4, 5, 4, 5, 4, 5];
      const col = seq[Math.floor((tick + elf.id * 5) / 10) % seq.length];
      drawn = drawRowSprite(ctx, "elvesSheet", 5, col, -15, -40, 30, 42);
    } else if (elf.pose === "sign") {
      // Row 5 (index 4): col 0/1 = sign holder + col 2 = full unclipped "SANTA SUX!" picket sign
      drawn = drawRowSprite(ctx, "elvesSheet", 4, t % 2, -15, -40, 30, 42);
      drawRowSprite(ctx, "elvesSheet", 4, 2, 7, -54, 22, 42);
    } else if (elf.pose === "dance") {
      // Row 2 (index 1): cols 0..3 = dancing elves
      drawn = drawRowSprite(ctx, "elvesSheet", 1, t % 4, -15, -40, 30, 42);
    } else if (elf.pose === "heckle") {
      // Row 4 (index 3): cols 0..6 = blink, sway, blush, smoke/yell
      drawn = drawRowSprite(ctx, "elvesSheet", 3, t % 7, -15, -40, 30, 42);
    } else {
      // Row 1 (index 0): cols 0..3 = standing / hopping elves
      drawn = drawRowSprite(ctx, "elvesSheet", 0, t % 4, -15, -40, 30, 42);
    }

    if (!drawn) {
      ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a";
      ctx.fillRect(-7, -18, 14, 15);
    }
    ctx.restore();
  }

  const SANTA_CROPS = {
    santa1_idle:  { sx: 4,   sy: 17,  sw: 55, sh: 56 },
    santa1_throw: { sx: 64,  sy: 17,  sw: 64, sh: 56 },
    santa1_cheer: { sx: 132, sy: 11,  sw: 56, sh: 62 },
    santa1_front: { sx: 194, sy: 16,  sw: 63, sh: 57 },
    ball_sprite:  { sx: 263, sy: 53,  sw: 22, sh: 22 },
    santa2_idle:  { sx: 4,   sy: 90,  sw: 73, sh: 77 },
    santa2_push:  { sx: 81,  sy: 90,  sw: 84, sh: 77 },
    dingle_idle:  { sx: 4,   sy: 172, sw: 81, sh: 79 },
    dingle_push:  { sx: 90,  sy: 172, sw: 89, sh: 79 }
  };

  function drawSanta(ctx, x, y, state = "idle", isDingle = false, isGame2 = false) {
    ctx.save(); ctx.translate(x, y);
    let key = "santa1_idle", w = 68, h = 72;
    if (isGame2) {
      w = 84; h = 86;
      key = isDingle ? (state === "throw" ? "dingle_push" : "dingle_idle") : (state === "throw" ? "santa2_push" : "santa2_idle");
    } else {
      if (state === "throw") key = "santa1_throw";
      else if (state === "strike") key = "santa1_cheer";
      else if (state === "gutter") key = "santa1_front";
    }
    const sheet = keyedCanvases["santaSheet"], c = SANTA_CROPS[key];
    if (sheet && c) ctx.drawImage(sheet, c.sx, c.sy, c.sw, c.sh, -w / 2, -h + 8, w, h);
    else { ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626"; ctx.beginPath(); ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  function drawBall(ctx, x, y, r) {
    const sheet = keyedCanvases["santaSheet"], c = SANTA_CROPS.ball_sprite;
    if (sheet && c) ctx.drawImage(sheet, c.sx, c.sy, c.sw, c.sh, x - r, y - r, r * 2, r * 2);
    else { ctx.fillStyle = "#0f172a"; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
  }

  const TITLE_LAYOUT = {
    logo1:  { dx: 8,   dy: 36,  dw: 408, dh: 153 },
    logo2:  { dx: 35,  dy: 213, dw: 360, dh: 216 },
    elves1: { dx: 432, dy: 68,  dw: 148, dh: 128 },
    elves2: { dx: 412, dy: 232, dw: 180, dh: 144 }
  };
  let titleTuner = false, tuneTarget = "logo1";
  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyT") titleTuner = !titleTuner;
    if (!titleTuner) return;
    if (e.code === "Digit1") tuneTarget = "logo1";
    if (e.code === "Digit2") tuneTarget = "logo2";
    if (e.code === "Digit3") tuneTarget = "elves1";
    if (e.code === "Digit4") tuneTarget = "elves2";
    const step = e.shiftKey ? 5 : 1, it = TITLE_LAYOUT[tuneTarget];
    if (e.code === "ArrowLeft") it.dx -= step;
    if (e.code === "ArrowRight") it.dx += step;
    if (e.code === "ArrowUp") it.dy -= step;
    if (e.code === "ArrowDown") it.dy += step;
  });

  function drawTitleScreen(ctx, tick, hoverMode) {
    if (drawRulerOverlay(ctx)) return true;
    const rawBg = sprites["selectSheet"];
    if (!rawBg || !rawBg.complete || rawBg.naturalWidth === 0) return false;
    ctx.drawImage(rawBg, 0, 0, 240, 160, 0, 0, 640, 480);
    const sheet = keyedCanvases["selectSheet"];
    if (sheet) {
      const L1 = TITLE_LAYOUT.logo1, L2 = TITLE_LAYOUT.logo2, E1 = TITLE_LAYOUT.elves1, E2 = TITLE_LAYOUT.elves2;
      if (hoverMode === "game1" || (titleTuner && tuneTarget === "logo1")) ctx.drawImage(sheet, 0, 187, 153, 54, L1.dx, L1.dy, L1.dw, L1.dh);
      if (hoverMode === "game2" || (titleTuner && tuneTarget === "logo2")) ctx.drawImage(sheet, 154, 166, 135, 75, L2.dx, L2.dy, L2.dw, L2.dh);
      const g1Frames = [{ sx: 2, sy: 300, sw: 58, sh: 51 }, { sx: 62, sy: 300, sw: 58, sh: 51 }, { sx: 122, sy: 300, sw: 58, sh: 51 }];
      const f1 = g1Frames[Math.floor(tick / 14) % g1Frames.length];
      ctx.drawImage(sheet, f1.sx, f1.sy, f1.sw, f1.sh, E1.dx, E1.dy, E1.dw, E1.dh);
      const g2Frames = [
        { sx: 2, sy: 414, sw: 72, sh: 58 }, { sx: 76, sy: 414, sw: 72, sh: 58 }, { sx: 150, sy: 414, sw: 72, sh: 58 },
        { sx: 244, sy: 414, sw: 72, sh: 58 }, { sx: 322, sy: 414, sw: 72, sh: 58 }, { sx: 400, sy: 414, sw: 72, sh: 58 }
      ];
      const f2 = g2Frames[Math.floor(tick / 14) % g2Frames.length];
      ctx.drawImage(sheet, f2.sx, f2.sy, f2.sw, f2.sh, E2.dx, E2.dy, E2.dw, E2.dh);
    }
    if (titleTuner) {
      const it = TITLE_LAYOUT[tuneTarget];
      ctx.fillStyle = "rgba(15, 23, 42, 0.9)"; ctx.fillRect(0, 448, 640, 32);
      ctx.fillStyle = "#facc15"; ctx.font = "bold 12px monospace"; ctx.textAlign = "left";
      ctx.fillText(`[T:Exit | 1-4:${tuneTarget} | Arrows:Move] -> dx:${it.dx} dy:${it.dy}`, 10, 468);
    }
    return true;
  }

  function drawEndScreen1(ctx, score) {
    if (drawRulerOverlay(ctx)) return true;
    const raw = sprites["endSheet"];
    if (!raw || !raw.complete || raw.naturalWidth === 0) return false;
    ctx.drawImage(raw, 0, 0, 240, 160, 0, 0, 640, 480);
    ctx.fillStyle = "#facc15"; ctx.font = "bold 36px Courier New, monospace"; ctx.textAlign = "center";
    ctx.fillText(String(score), 420, 184);
    return true;
  }

  function drawEndScreen2(ctx, santaScore, dingleScore) {
    if (drawRulerOverlay(ctx)) return true;
    const raw = sprites["endSheet"];
    if (!raw || !raw.complete || raw.naturalWidth === 0) return false;
    ctx.drawImage(raw, 0, 194, 240, 160, 0, 0, 640, 480);
    ctx.fillStyle = "#0f172a"; ctx.font = "bold 24px Courier New, monospace"; ctx.textAlign = "center";
    ctx.fillText(String(santaScore), 92, 268); ctx.fillText(String(dingleScore), 548, 268);
    return true;
  }

  function drawTree(ctx, x, y, scale, decorated) {
    ctx.save(); ctx.translate(x, y); ctx.scale(scale, scale);
    ctx.fillStyle = "#451a03"; ctx.fillRect(-5, -10, 10, 14);
    [{ top: -48, bot: -26, w: 18 }, { top: -36, bot: -14, w: 24 }, { top: -22, bot: -4, w: 30 }].forEach((t) => {
      ctx.fillStyle = "#14532d"; ctx.beginPath(); ctx.moveTo(0, t.top); ctx.lineTo(-t.w, t.bot); ctx.lineTo(t.w, t.bot); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#f8fafc"; ctx.beginPath(); ctx.moveTo(0, t.top); ctx.lineTo(-t.w * 0.45, t.top + (t.bot - t.top) * 0.45); ctx.lineTo(t.w * 0.45, t.top + (t.bot - t.top) * 0.45); ctx.closePath(); ctx.fill();
    });
    if (decorated) { ctx.fillStyle = "#facc15"; ctx.beginPath(); ctx.arc(0, -52, 4.5, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  }

  function drawLane1(ctx) {
    if (drawRulerOverlay(ctx)) return;
    ctx.fillStyle = "#1e3a8a"; ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#f1f5f9";
    ctx.beginPath(); ctx.moveTo(0, 120); ctx.lineTo(230, 120); ctx.lineTo(110, 480); ctx.lineTo(0, 480); ctx.fill();
    ctx.beginPath(); ctx.moveTo(640, 120); ctx.lineTo(410, 120); ctx.lineTo(530, 480); ctx.lineTo(640, 480); ctx.fill();
    ctx.fillStyle = "#334155";
    ctx.beginPath(); ctx.moveTo(230, 120); ctx.lineTo(410, 120); ctx.lineTo(530, 480); ctx.lineTo(110, 480); ctx.fill();
    const grad = ctx.createLinearGradient(0, 120, 0, 480);
    grad.addColorStop(0, "#b45309"); grad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(245, 120); ctx.lineTo(395, 120); ctx.lineTo(495, 480); ctx.lineTo(145, 480); ctx.fill();
    [
      { x: 165, y: 175, s: 0.72, dec: true }, { x: 120, y: 235, s: 0.85, dec: false },
      { x: 85, y: 335, s: 1.0, dec: true }, { x: 48, y: 425, s: 1.15, dec: false },
      { x: 475, y: 175, s: 0.72, dec: false }, { x: 520, y: 235, s: 0.85, dec: true },
      { x: 555, y: 335, s: 1.0, dec: false }, { x: 592, y: 425, s: 1.15, dec: true }
    ].forEach((t) => drawTree(ctx, t.x, t.y, t.s, t.dec));
  }

  function drawReindeer(ctx, x, y, tick) {
    if (ruler.active) return;
    ctx.save(); ctx.translate(x, y);
    const step = Math.sin(tick * 0.3) * 4;
    ctx.fillStyle = "#78350f"; ctx.fillRect(-16, -18, 32, 14); ctx.fillRect(10, -28, 10, 12);
    ctx.fillRect(-14, -4, 4, 10 + step); ctx.fillRect(10, -4, 4, 10 - step);
    ctx.fillStyle = "#ef4444"; ctx.beginPath(); ctx.arc(22, -24, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDeck2(ctx) {
    if (drawRulerOverlay(ctx)) return;
    ctx.fillStyle = "#0284c7"; ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#d97706";
    ctx.beginPath(); ctx.moveTo(210, 110); ctx.lineTo(430, 110); ctx.lineTo(520, 480); ctx.lineTo(120, 480); ctx.fill();
    [
      { y: 120, h: 35, color: "#ef4444", label: "40" },
      { y: 155, h: 35, color: "#f59e0b", label: "30" },
      { y: 190, h: 40, color: "#10b981", label: "20" },
      { y: 230, h: 45, color: "#3b82f6", label: "10" }
    ].forEach((z) => {
      ctx.fillStyle = z.color; ctx.globalAlpha = 0.75; ctx.fillRect(230, z.y, 180, z.h); ctx.globalAlpha = 1;
      ctx.strokeStyle = "#fff"; ctx.strokeRect(230, z.y, 180, z.h);
      ctx.fillStyle = "#fff"; ctx.font = "bold 14px monospace"; ctx.textAlign = "center";
      ctx.fillText(z.label, 320, z.y + z.h / 2 + 5);
    });
  }

  return {
    registerSprite, drawBubble, drawElf, drawSanta, drawBall,
    drawTitleScreen, drawEndScreen1, drawEndScreen2,
    drawLane1, drawReindeer, drawDeck2
  };
})();
