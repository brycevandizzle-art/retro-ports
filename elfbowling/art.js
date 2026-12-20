const ArtEngine = (() => {
  const sprites = {};
  const keyedCanvases = {};
  const autoBoxes = {};
  let verifyMode = false;

  // Scans any sprite sheet and finds exact tight pixel bounding boxes per row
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
        d[p + 3] = 0; // Make background transparent
      }
    }
    g.putImageData(id, 0, 0);

    // Find horizontal bands (rows of sprites)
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

    // Within each row band, slice individual sprite columns cleanly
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

  window.addEventListener("keydown", (e) => {
    if (e.code === "KeyV") verifyMode = !verifyMode;
  });

  function drawAutoBox(ctx, sheetKey, rowIdx, colIdx, dx, dy, dw, dh) {
    const sheet = keyedCanvases[sheetKey];
    const rows = autoBoxes[sheetKey];
    if (!sheet || !rows || !rows[rowIdx] || !rows[rowIdx][colIdx]) return false;
    const b = rows[rowIdx][colIdx];
    ctx.drawImage(sheet, b.sx, b.sy, b.sw, b.sh, dx, dy, dw, dh);
    if (verifyMode) {
      ctx.strokeStyle = "#22c55e";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(dx, dy, dw, dh);
    }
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
    ctx.beginPath();
    ctx.roundRect(bx, by, w, h, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    ctx.fillText(text, bx + w / 2, by + 15);
    ctx.restore();
  }

  function drawElf(ctx, elf, tick) {
    ctx.save();
    ctx.translate(elf.x, elf.y);
    if (elf.knocked) {
      ctx.rotate(elf.spin || 0);
      ctx.scale(elf.scale || 1, elf.scale || 1);
    }

    const isGame2 = Boolean(elf.team);
    const anim = Math.floor(tick / 18 + elf.id) % 2;
    let drawn = false;

    if (isGame2) {
      // Row 10 of elves.png = swimsuit standing/waving elves
      drawn = drawAutoBox(ctx, "elvesSheet", 10, anim, -15, -40, 30, 42);
    } else if (elf.knocked) {
      // Row 7 of elves.png = knocked-out flat elves
      drawn = drawAutoBox(ctx, "elvesSheet", 7, 2 + anim, -20, -28, 40, 30);
    } else if (elf.pose === "moon") {
      // Row 6, col 5 of elves.png = bent-over mooning elf
      drawn = drawAutoBox(ctx, "elvesSheet", 6, 5, -15, -40, 30, 42);
    } else if (elf.pose === "sign") {
      // Row 5, col 0 = elf + Row 5, col 2 = "SANTA SUX!" sign held in right hand
      drawn = drawAutoBox(ctx, "elvesSheet", 5, 0, -15, -40, 30, 42);
      drawAutoBox(ctx, "elvesSheet", 5, 2, 8, -48, 24, 32);
    } else {
      // Row 1 of elves.png = idle/taunting green elves
      drawn = drawAutoBox(ctx, "elvesSheet", 1, anim, -15, -40, 30, 42);
    }

    if (!drawn) {
      ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a";
      ctx.fillRect(-7, -18, 14, 15);
    }
    ctx.restore();
  }

  function drawSanta(ctx, x, y, state = "idle", isDingle = false, isGame2 = false) {
    ctx.save();
    ctx.translate(x, y);

    let row = 1, col = 0, w = 68, h = 72;
    if (isGame2) {
      w = 82; h = 84;
      row = isDingle ? 3 : 2;
      col = state === "throw" ? 1 : 0;
    } else {
      row = 1;
      if (state === "throw") col = 1;
      else if (state === "strike") col = 2;
      else if (state === "gutter") col = 3;
    }

    if (!drawAutoBox(ctx, "santaSheet", row, col, -w / 2, -h + 8, w, h)) {
      ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626";
      ctx.beginPath(); ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawBall(ctx, x, y, r) {
    if (!drawAutoBox(ctx, "santaSheet", 1, 4, x - r, y - r, r * 2, r * 2)) {
      ctx.fillStyle = "#0f172a";
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawTitleScreen(ctx, tick, hoverMode) {
    const rawBg = sprites["selectSheet"];
    if (!rawBg || !rawBg.complete || rawBg.naturalWidth === 0) return false;

    ctx.drawImage(rawBg, 0, 0, 240, 160, 0, 0, 640, 480);
    const sheet = keyedCanvases["selectSheet"];
    if (sheet) {
      if (hoverMode === "game1") ctx.drawImage(sheet, 2, 190, 152, 50, 6, 46, 402, 144);
      if (hoverMode === "game2") ctx.drawImage(sheet, 154, 168, 134, 72, 18, 166, 350, 204);
    }

    // Row 4 = assembled dancing green elves; Row 6 = assembled dancing swimsuit elves
    const step = Math.floor(tick / 16) % 4;
    drawAutoBox(ctx, "selectSheet", 4, step, 435, 82, 125, 110);
    drawAutoBox(ctx, "selectSheet", 6, step, 420, 232, 150, 120);

    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(140, 412, 360, 32);
    ctx.fillStyle = "#facc15";
    ctx.font = "bold 14px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText("CLICK A LOGO TO PLAY!", 320, 433);
    return true;
  }

  function drawEndScreen1(ctx, score) {
    const raw = sprites["endSheet"];
    if (!raw || !raw.complete || raw.naturalWidth === 0) return false;
    ctx.drawImage(raw, 0, 0, 240, 160, 0, 0, 640, 480);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 36px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(score), 422, 186);
    ctx.fillStyle = "#facc15";
    ctx.fillText(String(score), 420, 184);
    return true;
  }

  function drawEndScreen2(ctx, santaScore, dingleScore) {
    const raw = sprites["endSheet"];
    if (!raw || !raw.complete || raw.naturalWidth === 0) return false;
    ctx.drawImage(raw, 0, 194, 240, 160, 0, 0, 640, 480);
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 24px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(santaScore), 92, 268);
    ctx.fillText(String(dingleScore), 548, 268);
    return true;
  }

  function drawTree(ctx, x, y, scale, decorated) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.fillStyle = "#451a03";
    ctx.fillRect(-5, -10, 10, 14);
    [
      { top: -48, bot: -26, w: 18 },
      { top: -36, bot: -14, w: 24 },
      { top: -22, bot: -4, w: 30 }
    ].forEach((t) => {
      ctx.fillStyle = "#14532d";
      ctx.beginPath();
      ctx.moveTo(0, t.top); ctx.lineTo(-t.w, t.bot); ctx.lineTo(t.w, t.bot);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(0, t.top);
      ctx.lineTo(-t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.lineTo(t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.closePath(); ctx.fill();
    });
    if (decorated) {
      ctx.fillStyle = "#facc15";
      ctx.beginPath(); ctx.arc(0, -52, 4.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }

  function drawLane1(ctx) {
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
    ctx.save(); ctx.translate(x, y);
    const step = Math.sin(tick * 0.3) * 4;
    ctx.fillStyle = "#78350f";
    ctx.fillRect(-16, -18, 32, 14); ctx.fillRect(10, -28, 10, 12);
    ctx.fillRect(-14, -4, 4, 10 + step); ctx.fillRect(10, -4, 4, 10 - step);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.arc(22, -24, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDeck2(ctx) {
    ctx.fillStyle = "#0284c7"; ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#d97706";
    ctx.beginPath(); ctx.moveTo(210, 110); ctx.lineTo(430, 110); ctx.lineTo(520, 480); ctx.lineTo(120, 480); ctx.fill();
    [
      { y: 120, h: 35, color: "#ef4444", label: "40" },
      { y: 155, h: 35, color: "#f59e0b", label: "30" },
      { y: 190, h: 40, color: "#10b981", label: "20" },
      { y: 230, h: 45, color: "#3b82f6", label: "10" }
    ].forEach((z) => {
      ctx.fillStyle = z.color; ctx.globalAlpha = 0.75;
      ctx.fillRect(230, z.y, 180, z.h); ctx.globalAlpha = 1;
      ctx.strokeStyle = "#fff"; ctx.strokeRect(230, z.y, 180, z.h);
      ctx.fillStyle = "#fff"; ctx.font = "bold 14px monospace";
      ctx.textAlign = "center"; ctx.fillText(z.label, 320, z.y + z.h / 2 + 5);
    });
  }

  return {
    registerSprite, drawBubble, drawElf, drawSanta, drawBall,
    drawTitleScreen, drawEndScreen1, drawEndScreen2,
    drawLane1, drawReindeer, drawDeck2
  };
})();
