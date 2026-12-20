const AudioEngine = (() => {
  let ctx = null;
  let muted = false;
  let rollNode = null;
  let hoverBusy = false;
  const customClips = {};

  const POOLS = {
    click: ["bell-1", "buy-1"],
    thud: ["thud-1", "bdrop-1"],
    pin: ["pins-1", "hit-1", "escream-1", "escream-1-1", "crack-1"],
    strike: ["stdude-1", "booya-1", "whoo-1", "yea-1", "fgood-1", "good-1"],
    gutter: ["guter-1", "guter2-1", "laugh-1", "laugh-1-1", "loser-1", "usuck-1", "nboo-1"],
    dodge: ["missme-1", "sass-1", "rasp-1", "fart-1", "fartd-1"],
    splash: ["sfall-1", "stfall-1", "ohno-1", "crabs-1", "frogu-1"],
    gameover: ["gover-1", "gbye-1", "lout-1"],
    hoho: ["hoho-1", "hsanta-1", "cmon-1"],
    hover1: ["fewer-1", "ebaby-1", "daddy-1", "taunt3-1"],
    hover2: ["fewer-1", "ebaby-1", "daddy-1", "taunt3-1", "fat-1"],
    taunt: [
      "ebaby-1", "daddy-1", "wdaddy-1", "fat-1", "butt-1", "lookme-1",
      "taunt1-1", "taunt2-1", "taunt3-1", "wedgie-1", "boss-1", "heycr-1"
    ]
  };

  function init() {
    if (!ctx) ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (ctx.state === "suspended") ctx.resume();
  }

  function registerClip(name, url) {
    const audio = new Audio(url);
    audio.preload = "auto";
    audio.addEventListener("error", () => { delete customClips[name]; });
    customClips[name] = audio;
  }

  function setMuted(state) {
    muted = state;
    if (muted) stopRoll();
    if (muted && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  function isMuted() { return muted; }

  function playRandomFromPool(poolName) {
    const list = (POOLS[poolName] || []).filter((k) => customClips[k]);
    if (list.length === 0) return false;
    const pick = list[Math.floor(Math.random() * list.length)];
    const clip = customClips[pick];
    clip.currentTime = 0;
    clip.play().catch(() => {});
    return true;
  }

  function playHoverTaunt(gameNum) {
    if (muted || hoverBusy) return;
    const poolName = gameNum === 2 ? "hover2" : "hover1";
    const list = (POOLS[poolName] || []).filter((k) => customClips[k]);
    if (list.length === 0) return;
    const pick = list[Math.floor(Math.random() * list.length)];
    const clip = customClips[pick];
    hoverBusy = true;
    const unlock = () => {
      hoverBusy = false;
      clip.removeEventListener("ended", unlock);
      clip.removeEventListener("error", unlock);
    };
    clip.addEventListener("ended", unlock);
    clip.addEventListener("error", unlock);
    clip.currentTime = 0;
    clip.play().catch(() => { hoverBusy = false; });
  }

  function playTone(freq, type, duration, vol = 0.2, slideTo = null) {
    if (muted) return;
    init();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ctx.currentTime + duration);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + duration);
  }

  function startRoll() {
    if (muted) return;
    if (!playRandomFromPool("thud")) playTone(115, "sine", 0.22, 0.28, 42);
    if (rollNode) return;
    init();
    const bufSize = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, bufSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufSize; i++) data[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 95;
    const gain = ctx.createGain();
    gain.gain.value = 0.08;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    rollNode = { noise, gain };
  }

  function stopRoll() {
    if (rollNode) {
      try { rollNode.noise.stop(); } catch (e) {}
      rollNode = null;
    }
  }

  function playSfx(name) {
    if (muted) return;
    if (customClips[name]) {
      customClips[name].currentTime = 0;
      customClips[name].play().catch(() => {});
      return;
    }
    if (playRandomFromPool(name)) return;
    if (name === "click") playTone(520, "square", 0.06, 0.12);
    if (name === "pin") playTone(320, "triangle", 0.18, 0.25, 90);
    if (name === "gutter") playTone(160, "sawtooth", 0.45, 0.2, 55);
    if (name === "splash") playTone(400, "sine", 0.35, 0.2, 85);
    if (name === "dodge") playTone(300, "sine", 0.2, 0.2, 720);
  }

  function speak(text, role = "elf") {
    if (muted) return;
    if (role === "santa" && playRandomFromPool("hoho")) return;
    if (role !== "santa" && playRandomFromPool("taunt")) return;
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = role === "elf" ? 2.0 : 0.5;
    u.rate = role === "elf" ? 1.32 : 0.9;
    u.volume = 0.85;
    window.speechSynthesis.speak(u);
  }

  return { init, registerClip, setMuted, isMuted, playHoverTaunt, startRoll, stopRoll, playSfx, speak };
})();
