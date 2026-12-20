const ArtEngine = (() => {
  const sprites = {};
  const keyedCanvases = {};

  // Automatically removes the solid light-blue background color from ripped sheets
  function buildTransparentSheet(img) {
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const g = c.getContext("2d");
    g.drawImage(img, 0, 0);
    try {
      const id = g.getImageData(0, 0, c.width, c.height);
      const d = id.data;
      const bgR = d[0], bgG = d[1], bgB = d[2];
      for (let i = 0; i < d.length; i += 4) {
        if (
          Math.abs(d[i] - bgR) < 18 &&
          Math.abs(d[i + 1] - bgG) < 18 &&
          Math.abs(d[i + 2] - bgB) < 18
        ) {
          d[i + 3] = 0;
        }
      }
      g.putImageData(id, 0, 0);
    } catch (e) {
      // Fallback if browser blocks pixel read on file://
      return img;
    }
    return c;
  }

  function registerSprite(key, url) {
    const img = new Image();
    img.onload = () => {
      keyedCanvases[key] = buildTransparentSheet(img);
    };
    img.src = url;
    sprites[key] = img;
  }

  function getSheet(key) {
    if (keyedCanvases[key]) return keyedCanvases[key];
    if (sprites[key] && sprites[key].complete && sprites[key].naturalWidth > 0) {
      return sprites[key];
    }
    return null;
  }

  // Exact pixel regions measured for your 623x956 A.J. Nitro elves.png sheet
  const ELF_FRAMES = {
    // Elf Bowling 1 (Green tunic rows 1-7)
    eb1_idle:    { sx: 4,   sy: 18,  sw: 28, sh: 38 },
    eb1_taunt:   { sx: 36,  sy: 18,  sw: 28, sh: 38 },
    eb1_moon:    { sx: 4,   sy: 112, sw: 28, sh: 38 },
    eb1_sign:    { sx: 64,  sy: 204, sw: 34, sh: 42 },
    eb1_knocked: { sx: 132, sy: 300, sw: 42, sh: 34 },
    // Elf Bowling 2 (Swimsuit rows)
    eb2_idle:    { sx: 128, sy: 416, sw: 28, sh: 38 },
    eb2_wave:    { sx: 10,  sy: 468, sw: 28, sh: 38 },
    eb2_flat:    { sx: 6,   sy: 418, sw: 40, sh: 28 },
    eb2_shark:   { sx: 318, sy: 760, sw: 46, sh: 36 }
  };

  function drawElfSprite(ctx, frameKey, dx, dy, dw, dh) {
    const sheet = getSheet("elvesSheet");
    const f = ELF_FRAMES[frameKey];
    if (!sheet || !f) return false;
    ctx.drawImage(sheet, f.sx, f.sy, f.sw, f.sh, dx, dy, dw, dh);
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

    // Pick matching sprite frame for Game 1 vs Game 2
    const isGame2 = Boolean(elf.team);
    let key = "eb1_idle";
    if (isGame2) {
      key = Math.floor(tick / 20 + elf.id) % 2 === 0 ? "eb2_idle" : "eb2_wave";
    } else if (elf.knocked) {
      key = "eb1_knocked";
    } else if (elf.pose === "moon") {
      key = "eb1_moon";
    } else if (elf.pose === "sign") {
      key = "eb1_sign";
    } else if (Math.floor(tick / 25 + elf.id) % 2 === 1) {
      key = "eb1_taunt";
    }

    if (drawElfSprite(ctx, key, -16, -38, 32, 42)) {
      ctx.restore();
      return;
    }

    // Procedural fallback if elves.png is not loaded yet
    const bob = elf.knocked ? 0 : Math.sin(tick * 0.15 + elf.id) * 2;
    ctx.fillStyle = "#991b1b";
    ctx.fillRect(-8, -2, 6, 4);
    ctx.fillRect(2, -2, 6, 4);

    if (elf.pose === "moon" && !elf.knocked) {
      ctx.fillStyle = "#16a34a";
      ctx.beginPath();
      ctx.ellipse(0, -11, 10, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#fde68a";
      ctx.beginPath();
      ctx.arc(-3, -11, 4.5, 0, Math.PI * 2);
      ctx.arc(3, -11, 4.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a";
      ctx.fillRect(-7, -18 + bob, 14, 15);
      ctx.fillStyle = "#fed7aa";
      ctx.beginPath();
      ctx.arc(0, -23 + bob, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = elf.team === "dingle" ? "#eab308" : "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-7, -27 + bob);
      ctx.lineTo(7, -27 + bob);
      ctx.lineTo(0, -39 + bob);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  function drawSanta(ctx, x, y, state = "idle", isDingle = false) {
    ctx.save();
    ctx.translate(x, y);

    ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626";
    ctx.beginPath();
    ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-17, -16, 34, 5);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-4, -17, 8, 7);

    ctx.fillStyle = "#fed7aa";
    ctx.beginPath();
    ctx.arc(0, -42, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, -37, 11, 0, Math.PI);
    ctx.fill();

    ctx.fillStyle = isDingle ? "#facc15" : "#dc2626";
    ctx.beginPath();
    ctx.moveTo(-11, -47);
    ctx.lineTo(11, -47);
    ctx.lineTo(6, -60);
    ctx.closePath();
    ctx.fill();

    if (state === "gutter") {
      ctx.fillStyle = "#fed7aa";
      ctx.fillRect(-6, -46, 12, 8);
    }
    ctx.restore();
  }

  function drawTree(ctx, x, y, scale, decorated, tick) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);

    ctx.fillStyle = "#451a03";
    ctx.fillRect(-5, -10, 10, 14);

    const tiers = [
      { top: -48, bot: -26, w: 18 },
      { top: -36, bot: -14, w: 24 },
      { top: -22, bot: -4, w: 30 }
    ];
    tiers.forEach((t) => {
      ctx.fillStyle = "#14532d";
      ctx.beginPath();
      ctx.moveTo(0, t.top);
      ctx.lineTo(-t.w, t.bot);
      ctx.lineTo(t.w, t.bot);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(0, t.top);
      ctx.lineTo(-t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.lineTo(t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.closePath();
      ctx.fill();
    });

    if (decorated) {
      const bulbs = [
        { bx: -8, by: -20, c: "#ef4444" },
        { bx: 9, by: -18, c: "#38bdf8" },
        { bx: -12, by: -8, c: "#facc15" },
        { bx: 11, by: -7, c: "#f472b6" },
        { bx: 0, by: -28, c: "#ef4444" }
      ];
      bulbs.forEach((b, idx) => {
        ctx.fillStyle = (Math.floor(tick / 18) + idx) % 2 === 0 ? b.c : "#ffffff";
        ctx.beginPath();
        ctx.arc(b.bx, b.by, 2.5, 0, Math.PI * 2);
        ctx.fill();
      });

      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(0, -52, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLane1(ctx, tick) {
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 640, 480);

    ctx.fillStyle = "#f1f5f9";
    ctx.beginPath();
    ctx.moveTo(0, 120);
    ctx.lineTo(230, 120);
    ctx.lineTo(110, 480);
    ctx.lineTo(0, 480);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(640, 120);
    ctx.lineTo(410, 120);
    ctx.lineTo(530, 480);
    ctx.lineTo(640, 480);
    ctx.fill();

    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(230, 120);
    ctx.lineTo(410, 120);
    ctx.lineTo(530, 480);
    ctx.lineTo(110, 480);
    ctx.fill();

    const grad = ctx.createLinearGradient(0, 120, 0, 480);
    grad.addColorStop(0, "#b45309");
    grad.addColorStop(1, "#f59e0b");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(245, 120);
    ctx.lineTo(395, 120);
    ctx.lineTo(495, 480);
    ctx.lineTo(145, 480);
    ctx.fill();

    ctx.fillStyle = "#78350f";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(320 + i * 28, 340);
      ctx.lineTo(315 + i * 28, 355);
      ctx.lineTo(325 + i * 28, 355);
      ctx.fill();
    }

    const trees = [
      { x: 165, y: 175, s: 0.72, dec: true },
      { x: 120, y: 235, s: 0.85, dec: false },
      { x: 85,  y: 335, s: 1.0,  dec: true },
      { x: 48,  y: 425, s: 1.15, dec: false },
      { x: 475, y: 175, s: 0.72, dec: false },
      { x: 520, y: 235, s: 0.85, dec: true },
      { x: 555, y: 335, s: 1.0,  dec: false },
      { x: 592, y: 425, s: 1.15, dec: true }
    ];
    trees.forEach((t) => drawTree(ctx, t.x, t.y, t.s, t.dec, tick));

    const colors = ["#ef4444", "#22c55e", "#facc15", "#38bdf8"];
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = colors[(i + Math.floor(tick / 15)) % colors.length];
      ctx.beginPath();
      ctx.arc(20 + i * 40, 112 + Math.sin(i) * 4, 4, 0, Math.PI * 2);
      ctx.fill();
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
    ctx.beginPath();
    ctx.arc(22, -24, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDeck2(ctx, tick) {
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(0, 0, 640, 480);

    ctx.fillStyle = "#bae6fd";
    for (let i = 0; i < 20; i++) {
      const wx = ((i * 97 + tick) % 620) + 10;
      const wy = 90 + ((i * 53) % 370);
      ctx.fillRect(wx, wy, 12, 2);
    }

    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.moveTo(210, 110);
    ctx.lineTo(430, 110);
    ctx.lineTo(520, 480);
    ctx.lineTo(120, 480);
    ctx.fill();

    const zones = [
      { y: 120, h: 35, color: "#ef4444", label: "40" },
      { y: 155, h: 35, color: "#f59e0b", label: "30" },
      { y: 190, h: 40, color: "#10b981", label: "20" },
      { y: 230, h: 45, color: "#3b82f6", label: "10" }
    ];
    zones.forEach((z) => {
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
    registerSprite,
    drawBubble,
    drawElf,
    drawSanta,
    drawLane1,
    drawReindeer,
    drawDeck2
  };
})();
