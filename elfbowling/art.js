const ArtEngine = (() => {
  const sprites = {};
  const keyedCanvases = {};
  const spriteStatus = {};

  function buildTransparentSheet(img) {
    try {
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (!w || !h) return img;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      g.drawImage(img, 0, 0);
      const id = g.getImageData(0, 0, w, h);
      const d = id.data;
      const bgR = d[0], bgG = d[1], bgB = d[2];
      for (let i = 0; i < d.length; i += 4) {
        if (
          Math.abs(d[i] - bgR) < 24 &&
          Math.abs(d[i + 1] - bgG) < 24 &&
          Math.abs(d[i + 2] - bgB) < 24
        ) {
          d[i + 3] = 0;
        }
      }
      g.putImageData(id, 0, 0);
      return c;
    } catch (e) {
      return img;
    }
  }

  function registerSprite(key, url) {
    spriteStatus[key] = "LOADING";
    const img = new Image();
    img.onload = () => {
      spriteStatus[key] = `OK (${img.naturalWidth}x${img.naturalHeight})`;
      keyedCanvases[key] = buildTransparentSheet(img);
    };
    img.onerror = () => {
      spriteStatus[key] = "FAILED: " + url;
    };
    img.src = url;
    sprites[key] = img;
  }

  function getSheet(key, raw = false) {
    if (!raw && keyedCanvases[key]) return keyedCanvases[key];
    const img = sprites[key];
    if (img && img.complete && (img.naturalWidth > 0 || img.width > 0)) return img;
    return null;
  }

  const CROPS = {
    // elves.png (623x956)
    eb1_idle:     { sheet: "elvesSheet", sx: 4,   sy: 18,  sw: 28,  sh: 38 },
    eb1_taunt:    { sheet: "elvesSheet", sx: 36,  sy: 18,  sw: 28,  sh: 38 },
    eb1_moon:     { sheet: "elvesSheet", sx: 4,   sy: 112, sw: 28,  sh: 38 },
    eb1_sign:     { sheet: "elvesSheet", sx: 64,  sy: 204, sw: 34,  sh: 42 },
    eb1_knocked:  { sheet: "elvesSheet", sx: 132, sy: 300, sw: 42,  sh: 34 },
    eb2_idle:     { sheet: "elvesSheet", sx: 128, sy: 416, sw: 28,  sh: 38 },
    eb2_wave:     { sheet: "elvesSheet", sx: 10,  sy: 468, sw: 28,  sh: 38 },

    // santa.png (287x294)
    santa1_idle:  { sheet: "santaSheet", sx: 4,   sy: 16,  sw: 56,  sh: 58 },
    santa1_throw: { sheet: "santaSheet", sx: 64,  sy: 16,  sw: 66,  sh: 58 },
    santa1_cheer: { sheet: "santaSheet", sx: 134, sy: 12,  sw: 58,  sh: 62 },
    santa1_front: { sheet: "santaSheet", sx: 196, sy: 16,  sw: 64,  sh: 58 },
    ball_sprite:  { sheet: "santaSheet", sx: 266, sy: 54,  sw: 18,  sh: 18 },
    santa2_idle:  { sheet: "santaSheet", sx: 4,   sy: 90,  sw: 74,  sh: 78 },
    santa2_push:  { sheet: "santaSheet", sx: 82,  sy: 90,  sw: 84,  sh: 78 },
    dingle_idle:  { sheet: "santaSheet", sx: 4,   sy: 172, sw: 82,  sh: 80 },
    dingle_push:  { sheet: "santaSheet", sx: 90,  sy: 172, sw: 92,  sh: 80 },

    // gameselect.png & endscreens.png
    select_bg:    { sheet: "selectSheet", sx: 0,   sy: 0,   sw: 240, sh: 160, raw: true },
    logo_eb1_hi:  { sheet: "selectSheet", sx: 2,   sy: 192, sw: 150, sh: 48 },
    logo_eb2_hi:  { sheet: "selectSheet", sx: 154, sy: 172, sw: 134, sh: 68 },
    dance_g1_a:   { sheet: "selectSheet", sx: 6,   sy: 284, sw: 46,  sh: 44 },
    dance_g1_b:   { sheet: "selectSheet", sx: 64,  sy: 284, sw: 46,  sh: 44 },
    dance_g2_a:   { sheet: "selectSheet", sx: 6,   sy: 416, sw: 58,  sh: 50 },
    dance_g2_b:   { sheet: "selectSheet", sx: 76,  sy: 416, sw: 58,  sh: 50 },
    end_eb1:      { sheet: "endSheet",    sx: 0,   sy: 0,   sw: 240, sh: 160, raw: true },
    end_eb2:      { sheet: "endSheet",    sx: 0,   sy: 194, sw: 240, sh: 160, raw: true }
  };

  function drawCrop(ctx, key, dx, dy, dw, dh) {
    const c = CROPS[key];
    if (!c) return false;
    const src = getSheet(c.sheet, Boolean(c.raw));
    if (!src) return false;
    ctx.drawImage(src, c.sx, c.sy, c.sw, c.sh, dx, dy, dw, dh);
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
    let key = "eb1_idle";
    if (isGame2) {
      key = Math.floor(tick / 18 + elf.id) % 2 === 0 ? "eb2_idle" : "eb2_wave";
    } else if (elf.knocked) {
      key = "eb1_knocked";
    } else if (elf.pose === "moon") {
      key = "eb1_moon";
    } else if (elf.pose === "sign") {
      key = "eb1_sign";
    } else if (Math.floor(tick / 24 + elf.id) % 2 === 1) {
      key = "eb1_taunt";
    }

    if (drawCrop(ctx, key, -16, -38, 32, 42)) {
      ctx.restore();
      return;
    }

    ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a";
    ctx.fillRect(-7, -18, 14, 15);
    ctx.restore();
  }

  function drawSanta(ctx, x, y, state = "idle", isDingle = false, isGame2 = false) {
    ctx.save();
    ctx.translate(x, y);

    let key = "santa1_idle";
    let w = 68, h = 72;
    if (isGame2) {
      w = 82; h = 84;
      if (isDingle) key = state === "throw" ? "dingle_push" : "dingle_idle";
      else key = state === "throw" ? "santa2_push" : "santa2_idle";
    } else {
      if (state === "throw") key = "santa1_throw";
      else if (state === "strike") key = "santa1_cheer";
      else if (state === "gutter") key = "santa1_front";
    }

    if (drawCrop(ctx, key, -w / 2, -h + 8, w, h)) {
      ctx.restore();
      return;
    }

    ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626";
    ctx.beginPath();
    ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawBall(ctx, x, y, r) {
    if (drawCrop(ctx, "ball_sprite", x - r, y - r, r * 2, r * 2)) return;
    ctx.fillStyle = "#0f172a";
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawTitleScreen(ctx, tick, hoverMode) {
    if (drawCrop(ctx, "select_bg", 0, 0, 640, 480)) {
      if (hoverMode === "game1") drawCrop(ctx, "logo_eb1_hi", 6, 48, 396, 138);
      if (hoverMode === "game2") drawCrop(ctx, "logo_eb2_hi", 18, 168, 345, 195);

      const f1 = Math.floor(tick / 16) % 2 === 0 ? "dance_g1_a" : "dance_g1_b";
      const f2 = Math.floor(tick / 16) % 2 === 0 ? "dance_g2_a" : "dance_g2_b";
      drawCrop(ctx, f1, 445, 85, 110, 105);
      drawCrop(ctx, f2, 430, 235, 135, 115);

      ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
      ctx.fillRect(140, 412, 360, 32);
      ctx.fillStyle = "#facc15";
      ctx.font = "bold 14px Courier New, monospace";
      ctx.textAlign = "center";
      ctx.fillText("CLICK A LOGO TO PLAY!", 320, 433);
      return true;
    }
    return false;
  }

  function drawEndScreen1(ctx, score) {
    if (!drawCrop(ctx, "end_eb1", 0, 0, 640, 480)) return false;
    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 36px Courier New, monospace";
    ctx.textAlign = "center";
    ctx.fillText(String(score), 422, 186);
    ctx.fillStyle = "#facc15";
    ctx.fillText(String(score), 420, 184);
    return true;
  }

  function drawEndScreen2(ctx, santaScore, dingleScore) {
    if (!drawCrop(ctx, "end_eb2", 0, 0, 640, 480)) return false;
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
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 640, 480);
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

    const entries = Object.entries(spriteStatus);
    if (entries.some(([, v]) => !v.startsWith("OK"))) {
      ctx.fillStyle = "rgba(0,0,0,0.8)";
      ctx.fillRect(10, 56, 380, 16 + entries.length * 14);
      ctx.fillStyle = "#facc15";
      ctx.font = "11px monospace";
      ctx.textAlign = "left";
      entries.forEach(([k, v], i) => ctx.fillText(`${k}: ${v}`, 16, 70 + i * 14));
    }
  }

  function drawReindeer(ctx, x, y, tick) {
    ctx.save();
    ctx.translate(x, y);
    const step = Math.sin(tick * 0.3) * 4;
    ctx.fillStyle = "#78350f";
    ctx.fillRect(-16, -18, 32, 14);
    ctx.fillRect(10, -28, 10, 12);
    ctx.fillRect(-14, -4, 4, 10 + step);
    ctx.fillRect(10, -4, 4, 10 - step);
    ctx.fillStyle = "#ef4444";
    ctx.beginPath(); ctx.arc(22, -24, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  function drawDeck2(ctx) {
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(0, 0, 640, 480);
    ctx.fillStyle = "#d97706";
    ctx.beginPath(); ctx.moveTo(210, 110); ctx.lineTo(430, 110); ctx.lineTo(520, 480); ctx.lineTo(120, 480); ctx.fill();
    [
      { y: 120, h: 35, color: "#ef4444", label: "40" },
      { y: 155, h: 35, color: "#f59e0b", label: "30" },
      { y: 190, h: 40, color: "#10b981", label: "20" },
      { y: 230, h: 45, color: "#3b82f6", label: "10" }
    ].forEach((z) => {
      ctx.fillStyle = z.color;
      ctx.globalAlpha = 0.75;
      ctx.fillRect(230, z.y, 180, z.h);
      ctx.globalAlpha = 1;
      ctx.strokeStyle = "#fff";
      ctx.strokeRect(230, z.y, 180, z.h);
      ctx.fillStyle = "#fff";
      ctx.font = "bold 14px monospace";
      ctx.textAlign = "center";
      ctx.fillText(z.label, 320, z.y + z.h / 2 + 5);
    });
  }

  return {
    registerSprite, drawBubble, drawElf, drawSanta, drawBall,
    drawTitleScreen, drawEndScreen1, drawEndScreen2,
    drawLane1, drawReindeer, drawDeck2
  };
})();
