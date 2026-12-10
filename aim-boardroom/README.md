# Retro AIM Virtual Desktop & Educational Simulator

A lightweight, high-performance HTML5 simulation engine that emulates the classic late-90s AOL Instant Messenger (AIM) interface. Built entirely with **native vanilla web technologies**, this self-contained educational framework is specifically designed to be safe, portable, and appropriate for K-12 learning environments.

🚀 **[Click Here to Live Preview This Project on GitHub Pages](https://github.io)**

---

## 🎮 Features Included

- **Dynamic Synthetic Audio Engine:** Generates vintage 56k dial-up sounds, system notifications ("You've Got Mail"), and door chimes using the browser's native **Web Audio API**. Zero external audio files required!
- **Multi-Channel Experience:** Seamlessly toggle between chat environments without losing the local game state or re-triggering browser audio blockers:
  - 🌐 **BoardRoom 4:** General ambient historical and technical developer bot chatter.
  - 🧮 **Math Whiz 101:** A speed arithmetic mini-game where users race against typing bot algorithms to solve multiplication challenges.
  - ⚔️ **MUD Adventure Lobby:** A text-based Choose-Your-Own-Adventure RPG loop driven by a classic local string parser.
- **K-12 Content Safety Layer:** Built-in automated chat moderation filter that catches restricted language, issues safety warnings, and dynamically updates an on-screen "Warn Meter".

---

## 🛠️ Codebase Architecture & Modularity

This application is engineered as a **Single-Page Virtual OS**, optimized specifically for static web servers like GitHub Pages. Keeping all systems centralized ensures the browser doesn't wipe variables from memory or disrupt audio context between channel transitions.

The engine is divided into cleanly separated, highly configurable modules:

```javascript
// Data-Driven Architecture: Easily scale, edit, or translate rooms:
const CHAT_ROOMS = {
    lobby: {
        title: "BoardRoom 4 (General Chat)",
        bots: ["sk8r_boi99", "X_cyber_goth_X", "MatrixNeo2001"],
        description: "The classic hangout room..."
    }
};
```

---

## 📈 Extension Guide: How to Customize

This template was intentionally designed for modular development. You can extend it locally by adjusting small config dictionaries:

### 1. Adding a New Chat Room
To add a new learning channel, append a new configuration key to the global `CHAT_ROOMS` object, and add its matching navigational `<li>` tag within the Buddy List structure in your layout files.

### 2. Updating Content Moderation
To widen or narrow safety parameters for specific grade levels, simply append new targeted strings directly into the `RESTRICTED_WORDS` array inside the script framework.

---

## 📜 Development Philosophy & Good Habits
- **No External Dependencies:** Keeps the code completely immune to broken third-party links, trackers, or script deprecations.
- **DRY Principle:** Core strings and bot arrays are isolated, serving as a single source of truth.
- **Accessible & Performance Oriented:** Stripped of heavy frameworks, meaning it loads instantly even on legacy hardware or low-end school Chromebooks.
