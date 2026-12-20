const ArtEngine = (() => {
  const sprites = {};
  const keyedCanvases = {};
  const autoBoxes = {};

  // Ruler Mode state (Press R to toggle, 1-5 to switch sheet, drag mouse to measure)
  const ruler = {
    active: false,
    sheetKey: "selectSheet",
    mouseX: 0,
    mouseY: 0,
    dragStart: null,
    lastBox: null
  };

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
      if (
        Math.abs(d[p] - bgR) > 20 ||
        Math.abs(d[p + 1] - bgG) > 20 ||
        Math.abs(d[p + 2] - bgB) > 20
      ) {
        isFg[i] = 1;
      } else {
        d[p + 3] = 0;
      }
    }
    g.putImageData(id, 0, 0);

    const rows = [];
    let inRow = false, rStart = 0;
    for (let y = 0; y < h; y++) {
      let hasPixel = false;
      for (let x = 0; x < w; x++) {
        if (isFg[y * w + x]) { hasPixel = true; break; }
      }
      if (hasPixel && !inRow) { inRow = true; rStart = y; }
      else if (!hasPixel && inRow) {
        inRow = false;
        if (y - rStart >= 18) rows.push({ y0: rStart, y1: y - 1 });
      }
    }

    const slicedRows = rows.map((r) => {
      const cols = [];
      let inCol = false, cStart = 0;
      for (let x = 0; x < w; x++) {
        let hasPixel = false;
        for (let y = r.y0; y <= r.y1; y++) {
          if (isFg[y * w + x]) { hasPixel = true; break; }
        }
        if (hasPixel && !inCol) { inCol = true; cStart = x; }
        else if (!hasPixel && inCol) {
          inCol = false;
          if (x - cStart >= 14) {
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
      const sx = Math.max(0, Math.min(img.naturalWidth, Math.round((cx - 10) / scale)));
      const sy = Math.max(0, Math.min(img.naturalHeight, Math.round((cy - 50) / scale)));
      return { sx, sy };
    };

    window.addEventListener("keydown", (e) => {
      if (e.code === "KeyR") ruler.active = !ruler.active;
      if (!ruler.active) return;
      const map = {
        Digit1: "selectSheet",
        Digit2: "elvesSheet",
        Digit3: "santaSheet",
        Digit4: "endSheet",
        Digit5: "titleSheet"
      };
      if (map[e.code]) {
        ruler.sheetKey = map[e.code];
        ruler.lastBox = null;
      }
    });

    canvas.addEventListener("mousemove", (e) => {
      if (!ruler.active) return;
      const pt = toSheetCoords(e);
      ruler.mouseX = pt.sx;
      ruler.mouseY = pt.sy;
      if (ruler.dragStart) {
        const x0 = Math.min(ruler.dragStart.sx, pt.sx);
        const y0 = Math.min(ruler.dragStart.sy, pt.sy);
        const w = Math.abs(pt.sx - ruler.dragStart.sx);
        const h = Math.abs(pt.sy - ruler.dragStart.sy);
        ruler.lastBox = { sx: x0, sy: y0, sw: w, sh: h };
      }
    });

    canvas.addEventListener("mousedown", (e) => {
      if (!ruler.active) return;
      ruler.dragStart = toSheetCoords(e);
    });

    window.addEventListener("mouseup", () => {
      if (!ruler.active || !ruler.dragStart) return;
      ruler.dragStart = null;
      if (ruler.lastBox && ruler.lastBox.sw > 2 && ruler.lastBox.sh > 2) {
        const b = ruler.lastBox;
        const txt = `{ sx: ${b.sx}, sy: ${b.sy}, sw: ${b.sw}, sh: ${b.sh} }`;
        if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
      }
    });
  }
  window.addEventListener("DOMContentLoaded", bindRulerEvents);
  function drawRulerOverlay(ctx) {
    if (!ruler.active) return false;
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, 640, 480);

    const img = sprites[ruler.sheetKey];
    if (!img || !img.naturalWidth) {
      ctx.fillStyle = "#facc15";
      ctx.font = "14px monospace";
      ctx.fillText("Sheet not loaded: " + ruler.sheetKey, 20, 40);
      return true;
    }

    const scale = Math.min(620 / img.naturalWidth, 420 / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    ctx.drawImage(img, 10, 50, dw, dh);

    // 50px grid lines with source pixel labels
    ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "9px monospace";
    ctx.textAlign = "left";
    for (let x = 0; x <= img.naturalWidth; x += 50) {
      const gx = 10 + x * scale;
      ctx.beginPath(); ctx.moveTo(gx, 50); ctx.lineTo(gx, 50 + dh); ctx.stroke();
      ctx.fillText(String(x), gx + 2, 47);
    }
    for (let y = 0; y <= img.naturalHeight; y += 50) {
      const gy = 50 + y * scale;
      ctx.beginPath(); ctx.moveTo(10, gy); ctx.lineTo(10 + dw, gy); ctx.stroke();
      ctx.fillText(String(y), 12, gy - 2);
    }

    // Live crosshair
    const cx = 10 + ruler.mouseX * scale;
    const cy = 50 + ruler.mouseY * scale;
    ctx.strokeStyle = "#38bdf8";
    ctx.beginPath(); ctx.moveTo(cx, 50); ctx.lineTo(cx, 50 + dh); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(10, cy); ctx.lineTo(10 + dw, cy); ctx.stroke();

    // Dragged selection box
    if (ruler.lastBox) {
      const b = ruler.lastBox;
      ctx.strokeStyle = "#facc15";
      ctx.lineWidth = 2;
      ctx.strokeRect(10 + b.sx * scale, 50 + b.sy * scale, b.sw * scale, b.sh * scale);
      ctx.lineWidth = 1;
    }

    // Top readout bar
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(0, 0, 640, 34);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 12px monospace";
    const boxTxt = ruler.lastBox
      ? `BOX -> sx:${ruler.lastBox.sx} sy:${ruler.lastBox.sy} sw:${ruler.lastBox.sw} sh:${ruler.lastBox.sh} (Copied!)`
      : "Drag mouse to box any sprite";
    ctx.fillText(`[1-5 Sheet: ${ruler.sheetKey}]  Cursor:(${ruler.mouseX},${ruler.mouseY})  ${boxTxt}`, 10, 22);
    return true;
  }

  function drawAutoBox(ctx, sheetKey, rowIdx, colIdx, dx, dy, dw, dh) {
    const sheet = keyedCanvases[sheetKey];
    const rows = autoBoxes[sheetKey];
    if (!sheet || !rows || !rows[rowIdx] || !rows[rowIdx][colIdx]) return false;
    const b = rows[rowIdx][colIdx];
    ctx.drawImage(sheet, b.sx, b.sy, b.sw, b.sh, dx, dy, dw, dh);
    return true;
  }

  function drawBubble(ctx, x, y, text) {
    if (!text) return;
    ctx.save();
    ctx.font = "bold 11px Courier New, monospace";
    const w = ctx.measureText(text).width + 14;
    const h = 22;
    const bx = Math.max(8, Math.min(632 - w, x - w / 2));
    const by = Math.max(48, y - 34);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(bx, by, w, h, 5); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.fillText(text, bx + w / 2, by + 15);
    ctx.restore();
  }

  function drawElf(ctx, elf, tick) {
    ctx.save();
    ctx.translate(elf.x, elf.y);
    if (elf.knocked) { ctx.rotate(elf.spin || 0); ctx.scale(elf.scale || 1, elf.scale || 1); }
    const isGame2 = Boolean(elf.team);
    const anim = Math.floor(tick / 18 + elf.id) % 2;
    const elfSheet = keyedCanvases["elvesSheet"];
    let drawn = false;

    if (isGame2) drawn = drawAutoBox(ctx, "elvesSheet", 10, anim, -15, -40, 30, 42);
    else if (elf.knocked) drawn = drawAutoBox(ctx, "elvesSheet", 7, 2 + anim, -20, -28, 40, 30);
    else if (elf.pose === "moon") drawn = drawAutoBox(ctx, "elvesSheet", 6, 5, -15, -40, 30, 42);
    else if (elf.pose === "sign" && elfSheet) {
      drawn = drawAutoBox(ctx, "elvesSheet", 5, 0, -15, -40, 30, 42);
      ctx.drawImage(elfSheet, 58, 214, 28, 34, 6, -50, 26, 32);
    } else drawn = drawAutoBox(ctx, "elvesSheet", 1, anim, -15, -40, 30, 42);

    if (!drawn) { ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a"; ctx.fillRect(-7, -18, 14, 15); }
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
    ctx.save();
    ctx.translate(x, y);

    let key = "santa1_idle";
    let w = 68, h = 72;
    if (isGame2) {
      w = 84; h = 86;
      if (isDingle) key = state === "throw" ? "dingle_push" : "dingle_idle";
      else key = state === "throw" ? "santa2_push" : "santa2_idle";
    } else {
      if (state === "throw") key = "santa1_throw";
      else if (state === "strike") key = "santa1_cheer";
      else if (state === "gutter") key = "santa1_front";
    }

    const sheet = keyedCanvases["santaSheet"];
    const c = SANTA_CROPS[key];
    if (sheet && c) {
      ctx.drawImage(sheet, c.sx, c.sy, c.sw, c.sh, -w / 2, -h + 8, w, h);
    } else {
      ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626";
      ctx.beginPath(); ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawBall(ctx, x, y, r) {
    const sheet = keyedCanvases["santaSheet"];
    const c = SANTA_CROPS.ball_sprite;
    if (sheet && c) {
      ctx.drawImage(sheet, c.sx, c.sy, c.sw, c.sh, x - r, y - r, r * 2, r * 2);
    } else {
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }


  function drawTitleScreen(ctx, tick, hoverMode) {
    if (drawRulerOverlay(ctx)) return true;
    const rawBg = sprites["selectSheet"];
    if (!rawBg || !rawBg.complete || rawBg.naturalWidth === 0) return false;

    // Top-left 240x160 background scaled 2.6667x horizontally and 3.0x vertically to 640x480
    ctx.drawImage(rawBg, 0, 0, 240, 160, 0, 0, 640, 480);

    const sheet = keyedCanvases["selectSheet"];
    if (sheet) {
      // Dead-flush pink glow overlays matching exact (x, y) positions inside 240x160
      if (hoverMode === "game1") {
        ctx.drawImage(sheet, 0, 190, 153, 51, 42, 63, 408, 153);
      }
      if (hoverMode === "game2") {
        ctx.drawImage(sheet, 154, 169, 135, 73, 48, 221, 360, 216);
      }

      // Game 1: 3 sets of 3 dancing green elves strictly from row y: 300..350
      const g1Frames = [
        { sx: 2,   sy: 300, sw: 58, sh: 51 },
        { sx: 62,  sy: 300, sw: 58, sh: 51 },
        { sx: 122, sy: 300, sw: 58, sh: 51 }
      ];
      const f1 = g1Frames[Math.floor(tick / 14) % g1Frames.length];
      ctx.drawImage(sheet, f1.sx, f1.sy, f1.sw, f1.sh, 460, 100, 148, 122);

      // Game 2: 6 sets of 3 dancing swimsuit elves strictly from row y: 413..472
      const g2Frames = [
        { sx: 2,   sy: 414, sw: 72, sh: 54 },
        { sx: 76,  sy: 414, sw: 72, sh: 54 },
        { sx: 150, sy: 414, sw: 72, sh: 54 },
        { sx: 244, sy: 414, sw: 72, sh: 54 },
        { sx: 322, sy: 414, sw: 72, sh: 54 },
        { sx: 400, sy: 414, sw: 72, sh: 54 }
      ];
      const f2 = g2Frames[Math.floor(tick / 14) % g2Frames.length];
      ctx.drawImage(sheet, f2.sx, f2.sy, f2.sw, f2.sh, 430, 275, 180, 135);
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
    ctx.fillText(String(santaScore), 92, 268);
    ctx.fillText(String(dingleScore), 548, 268);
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
