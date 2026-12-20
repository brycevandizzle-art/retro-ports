window.addEventListener("DOMContentLoaded", () => {
  // 1. Register ripped sprite sheets (crop coordinates configured in art.js)
  ArtEngine.registerSprite("elvesSheet", "assets/img/elves.png");
  ArtEngine.registerSprite("santaSheet", "assets/img/santa.png");
  ArtEngine.registerSprite("endSheet",   "assets/img/endscreens.png");
  ArtEngine.registerSprite("selectSheet","assets/img/gameselect.png");
  ArtEngine.registerSprite("titleSheet", "assets/img/logos-titlescreen.png");

  // Keep your 85-clip files array and AudioEngine.registerClip loop below this line


  // 2. Register original SFX & voice clips
  const sfxMap = {
    click: "assets/sfx/button.ogg",
    roll: "assets/sfx/Normal roll.ogg",
    thud: "assets/sfx/Ball fall.ogg",
    pin: "assets/sfx/Strike 1.ogg",
    strike: "assets/sfx/Full Strike.ogg",
    gutter: "assets/sfx/Jingle lost.ogg",
    splash: "assets/sfx/Jaws.ogg",
    dodge: "assets/sfx/zoom to Elf.ogg",
    hoho: "assets/sfx/hoho.mp3",
    taunt1: "assets/sfx/taunt1.mp3",
    taunt2: "assets/sfx/taunt2.mp3",
    taunt3: "assets/sfx/taunt3.mp3"
  };

  Object.entries(sfxMap).forEach(([key, path]) => {
    AudioEngine.registerClip(key, path);
  });
});
