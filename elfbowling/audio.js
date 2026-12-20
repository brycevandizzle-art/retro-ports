const AudioEngine = (() => {
  let ctx = null;
  let muted = false;
  let rollNode = null;
  const customClips = {};

  function init() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (ctx.state === "suspended") ctx.resume();
  }

  function registerClip(name, url) {
    const audio = new Audio(url);
    audio.preload = "auto";
    customClips[name] = audio;
  }

  function setMuted(state) {
    muted = state;
    if (muted) stopRoll();
    if (muted && "speechSynthesis" in window) window.speechSynthesis.cancel();
  }

  function isMuted() { return muted; }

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

  let customRollAudio = null;

  function startRoll() {
    if (muted) return;
    playSfx("thud");
    if (customClips["roll"]) {
      customRollAudio = customClips["roll"];
      customRollAudio.loop = true;
      customRollAudio.currentTime = 0;
      customRollAudio.play().catch(() => {});
      return;
    }
    if (rollNode) return;
    init();
    playTone(115, "sine", 0.22, 0.28, 42);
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
    gain.gain.value = 0.09;
    noise.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    noise.start();
    rollNode = { noise, gain };
  }

  function stopRoll() {
    if (customRollAudio) {
      customRollAudio.pause();
      customRollAudio = null;
    }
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
    init();
    if (name === "click") playTone(520, "square", 0.06, 0.12);
    if (name === "pin") {
      playTone(320, "triangle", 0.18, 0.25, 90);
      playTone(780, "sine", 0.14, 0.15, 1150);
    }
    if (name === "strike") {
      [523, 659, 784, 1046].forEach((n, i) =>
        setTimeout(() => playTone(n, "triangle", 0.25, 0.2), i * 75)
      );
    }
    if (name === "gutter") playTone(160, "sawtooth", 0.45, 0.2, 55);
    if (name === "splash") playTone(400, "sine", 0.35, 0.2, 85);
    if (name === "dodge") playTone(300, "sine", 0.2, 0.2, 720);
  }

  function speak(text, role = "elf") {
    if (muted) return;
    if (role === "santa" && customClips["hoho"]) {
      playSfx("hoho");
      return;
    }
    const taunts = ["taunt1", "taunt2", "taunt3"].filter((k) => customClips[k]);
    if (role === "elf" && taunts.length > 0) {
      playSfx(taunts[Math.floor(Math.random() * taunts.length)]);
      return;
    }
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.pitch = role === "elf" ? 2.0 : 0.5;
    u.rate = role === "elf" ? 1.32 : 0.9;
    u.volume = 0.85;
    window.speechSynthesis.speak(u);
  }


  return { init, registerClip, setMuted, isMuted, startRoll, stopRoll, playSfx, speak };
})();
