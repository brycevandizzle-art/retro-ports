const ArtEngine = (() => {
  const sprites = {};

    // Adjust (sx, sy, sw, sh) to match your downloaded elves.png / santa.png grid
  const SPRITE_FRAMES = {
    elf_idle:    { sheet: "elvesSheet", sx: 4,   sy: 4,  sw: 32, sh: 44 },
    elf_moon:    { sheet: "elvesSheet", sx: 40,  sy: 4,  sw: 32, sh: 44 },
    elf_sign:    { sheet: "elvesSheet", sx: 76,  sy: 4,  sw: 36, sh: 44 },
    elf_knocked: { sheet: "elvesSheet", sx: 116, sy: 4,  sw: 36, sh: 44 },
    santa_idle:  { sheet: "santaSheet", sx: 4,   sy: 4,  sw: 48, sh: 64 }
  };

  function drawSpriteFrame(ctx, frameKey, dx, dy, dw, dh) {
    const f = SPRITE_FRAMES[frameKey];
    if (!f || !hasSprite(f.sheet)) return false;
    ctx.drawImage(sprites[f.sheet], f.sx, f.sy, f.sw, f.sh, dx, dy, dw, dh);
    return true;
  }

  // Future asset hook: ArtEngine.registerSprite("santa", "assets/img/santa.png")
  function registerSprite(key, url) {
    const img = new Image();
    img.src = url;
    sprites[key] = img;
  }

  function hasSprite(key) {
    return sprites[key] && sprites[key].complete && sprites[key].naturalWidth > 0;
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

    if (hasSprite("elf")) {
      ctx.drawImage(sprites.elf, -14, -28, 28, 34);
      ctx.restore();
      return;
    }

    const bob = elf.knocked ? 0 : Math.sin(tick * 0.15 + elf.id) * 2;

    // Shoes
    ctx.fillStyle = "#991b1b";
    ctx.fillRect(-8, -2, 6, 4);
    ctx.fillRect(2, -2, 6, 4);

    if (elf.pose === "moon" && !elf.knocked) {
      // Bent-over mooning gag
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
      // Green tunic
      ctx.fillStyle = elf.team === "dingle" ? "#2563eb" : "#16a34a";
      ctx.fillRect(-7, -18 + bob, 14, 15);
      // Belt
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(-7, -10 + bob, 14, 3);
      ctx.fillStyle = "#facc15";
      ctx.fillRect(-2, -10 + bob, 4, 3);

      // Head
      ctx.fillStyle = "#fed7aa";
      ctx.beginPath();
      ctx.arc(0, -23 + bob, 6, 0, Math.PI * 2);
      ctx.fill();

      // Smug eyes
      ctx.fillStyle = "#0f172a";
      ctx.fillRect(-3, -24 + bob, 2, 2);
      ctx.fillRect(1, -24 + bob, 2, 2);

      // Pointed hat
      ctx.fillStyle = elf.team === "dingle" ? "#eab308" : "#dc2626";
      ctx.beginPath();
      ctx.moveTo(-7, -27 + bob);
      ctx.lineTo(7, -27 + bob);
      ctx.lineTo(0, -39 + bob);
      ctx.closePath();
      ctx.fill();
    }

    // Union picket sign gag
    if (elf.pose === "sign" && !elf.knocked) {
      ctx.fillStyle = "#92400e";
      ctx.fillRect(9, -34 + bob, 2, 26);
      ctx.fillStyle = "#fef9c3";
      ctx.strokeStyle = "#0f172a";
      ctx.lineWidth = 1;
      ctx.fillRect(2, -44 + bob, 26, 12);
      ctx.strokeRect(2, -44 + bob, 26, 12);
      ctx.fillStyle = "#dc2626";
      ctx.font = "bold 7px monospace";
      ctx.textAlign = "center";
      ctx.fillText("STRIKE!", 15, -36 + bob);
    }

    ctx.restore();
  }
  function drawSanta(ctx, x, y, state = "idle", isDingle = false) {
    ctx.save();
    ctx.translate(x, y);

    // Body
    ctx.fillStyle = isDingle ? "#0284c7" : "#dc2626";
    ctx.beginPath();
    ctx.ellipse(0, -18, 18, 22, 0, 0, Math.PI * 2);
    ctx.fill();

    // Belt
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(-17, -16, 34, 5);
    ctx.fillStyle = "#facc15";
    ctx.fillRect(-4, -17, 8, 7);

    // Head & Beard
    ctx.fillStyle = "#fed7aa";
    ctx.beginPath();
    ctx.arc(0, -42, 10, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(0, -37, 11, 0, Math.PI);
    ctx.fill();

    // Hat or Visor
    ctx.fillStyle = isDingle ? "#facc15" : "#dc2626";
    ctx.beginPath();
    ctx.moveTo(-11, -47);
    ctx.lineTo(11, -47);
    ctx.lineTo(6, -60);
    ctx.closePath();
    ctx.fill();

    // Facepalm on gutter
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

    // Trunk
    ctx.fillStyle = "#451a03";
    ctx.fillRect(-5, -10, 10, 14);

    // Three layered pine tiers + snow caps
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

      // Snow dusting on branch tips
      ctx.fillStyle = "#f8fafc";
      ctx.beginPath();
      ctx.moveTo(0, t.top);
      ctx.lineTo(-t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.lineTo(t.w * 0.45, t.top + (t.bot - t.top) * 0.45);
      ctx.closePath();
      ctx.fill();
    });

    if (decorated) {
      // Blinking bulbs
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

      // Star on top
      ctx.fillStyle = "#facc15";
      ctx.beginPath();
      ctx.arc(0, -52, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  
  function drawLane1(ctx, tick) {
    // Snowy backdrop
    ctx.fillStyle = "#1e3a8a";
    ctx.fillRect(0, 0, 640, 480);

    // Snowbanks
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

    // Gutters
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.moveTo(230, 120);
    ctx.lineTo(410, 120);
    ctx.lineTo(530, 480);
    ctx.lineTo(110, 480);
    ctx.fill();

    // Wood Lane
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

    // Lane arrows
    ctx.fillStyle = "#78350f";
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath();
      ctx.moveTo(320 + i * 28, 340);
      ctx.lineTo(315 + i * 28, 355);
      ctx.lineTo(325 + i * 28, 355);
      ctx.fill();
    }

    // Left & right snowbank Christmas trees (with a corridor around y=270 for the reindeer)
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
    
    // Blinking string lights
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
    // Legs
    ctx.fillRect(-14, -4, 4, 10 + step);
    ctx.fillRect(10, -4, 4, 10 - step);
    // Red nose
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(22, -24, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawDeck2(ctx, tick) {
    // Ocean
    ctx.fillStyle = "#0284c7";
    ctx.fillRect(0, 0, 640, 480);

    // Wave sparkles
    ctx.fillStyle = "#bae6fd";
    for (let i = 0; i < 20; i++) {
      const wx = ((i * 97 + tick) % 620) + 10;
      const wy = 90 + ((i * 53) % 370);
      ctx.fillRect(wx, wy, 12, 2);
    }

    // Cruise ship deck
    ctx.fillStyle = "#d97706";
    ctx.beginPath();
    ctx.moveTo(210, 110);
    ctx.lineTo(430, 110);
    ctx.lineTo(520, 480);
    ctx.lineTo(120, 480);
    ctx.fill();

    // Scoring zones (10, 20, 30, 40)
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
