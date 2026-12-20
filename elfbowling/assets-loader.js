window.addEventListener("DOMContentLoaded", () => {
  ArtEngine.registerSprite("elvesSheet",  "assets/img/elves.png");
  ArtEngine.registerSprite("santaSheet",  "assets/img/santa.png");
  ArtEngine.registerSprite("endSheet",    "assets/img/endscreens.png");
  ArtEngine.registerSprite("selectSheet", "assets/img/gameselect.png");
  ArtEngine.registerSprite("titleSheet",  "assets/img/logos-titlescreen.png");

  const files = [
    "sfx-ahead-1.mp3", "sfx-bback-1.mp3", "sfx-bdrop-1.mp3", "sfx-bell-1.mp3",
    "sfx-booya-1.mp3", "sfx-boss-1.mp3", "sfx-bounce-1.mp3", "sfx-butt-1.mp3",
    "sfx-buy-1.mp3", "sfx-buzzer-1.mp3", "sfx-cdeck-1.mp3", "sfx-cmon-1.mp3",
    "sfx-crabs-1.mp3", "sfx-crack-1.mp3", "sfx-daddy-1.mp3", "sfx-ebaby-1.mp3",
    "sfx-embar-1.mp3", "sfx-eout-1.mp3", "sfx-escream-1.mp3", "sfx-escream-1-1.mp3",
    "sfx-fart-1.mp3", "sfx-fartd-1.mp3", "sfx-fat-1.mp3", "sfx-fcroak-1.mp3",
    "sfx-fewer-1.mp3", "sfx-fgood-1.mp3", "sfx-frogu-1.mp3", "sfx-gbye-1.mp3",
    "sfx-giveme-1.mp3", "sfx-gong-1.mp3", "sfx-good-1.mp3", "sfx-gover-1.mp3",
    "sfx-guter-1.mp3", "sfx-guter2-1.mp3", "sfx-hdeck-1.mp3", "sfx-hdeck2-1.mp3",
    "sfx-heycr-1.mp3", "sfx-hfart-1.mp3", "sfx-hit-1.mp3", "sfx-hoho-1.mp3",
    "sfx-hpop-1.mp3", "sfx-hsanta-1.mp3", "sfx-laugh-1.mp3", "sfx-laugh-1-1.mp3",
    "sfx-leigh-1.mp3", "sfx-life-1.mp3", "sfx-lookme-1.mp3", "sfx-loser-1.mp3",
    "sfx-lout-1.mp3", "sfx-meat-1.mp3", "sfx-missme-1.mp3", "sfx-nboo-1.mp3",
    "sfx-no-1.mp3", "sfx-ohno-1.mp3", "sfx-par-1.mp3", "sfx-pee-1.mp3",
    "sfx-pins-1.mp3", "sfx-rasp-1.mp3", "sfx-rpins-1.mp3", "sfx-rpins2-1.mp3",
    "sfx-s100-1.mp3", "sfx-s200-1.mp3", "sfx-s300-1.mp3", "sfx-s400-1.mp3",
    "sfx-sass-1.mp3", "sfx-scray-1.mp3", "sfx-sell-1.mp3", "sfx-sfall-1.mp3",
    "sfx-shrek-1.mp3", "sfx-slurp-1.mp3", "sfx-smoke-1.mp3", "sfx-stdude-1.mp3",
    "sfx-stfall-1.mp3", "sfx-taunt1-1.mp3", "sfx-taunt2-1.mp3", "sfx-taunt3-1.mp3",
    "sfx-tbub-1.mp3", "sfx-thud-1.mp3", "sfx-twice-1.mp3", "sfx-usuck-1.mp3",
    "sfx-wasyou-1.mp3", "sfx-wdaddy-1.mp3", "sfx-wedgie-1.mp3", "sfx-whoo-1.mp3",
    "sfx-yea-1.mp3"
  ];

  files.forEach((file) => {
    const key = file.replace(/^sfx-/, "").replace(/\.mp3$/, "");
    AudioEngine.registerClip(key, `assets/sfx/${file}`);
  });
});
