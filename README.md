# Duck Race – Shake to Win

A lightweight, static browser-based **Duck Race** game built for giveaways and team-building events. Up to **20 players** join a room on their phones via QR code or Room ID, pick an available duck, and shake their phones to paddle faster toward the finish line.

No build step, no backend server, no accounts, and free to host on **GitHub Pages + Firebase Spark Plan**.

---

## Features (MVP v1.0)

- **Host & Player views** in one static web app (`index.html`).
- **QR Code & Room ID joining** (built-in pure-JS QR generator, no external CDN failure risk).
- **Up to 20 players per room** with 20 distinct ducks and live availability tracking.
- **Custom race duration** (`> 0` and `≤ 300` seconds / 5 minutes), validated on UI, game logic, and Firebase rules, and locked once the race begins.
- **Synchronized countdown & live HTML5 Canvas race track** optimized for projectors and TVs.
- **Local `DeviceMotionEvent` shake detection** with iOS permission flow, gravity high-pass filter, configurable threshold/cooldown, energy meter, and clear fallback messaging when unavailable or denied.
- **Confirmed winner rules**:
  1. First duck to cross the finish line wins immediately.
  2. If the timer expires first, the furthest duck wins (tie-breakers: valid shake points, then random among tied leaders).
  3. Result locks immediately upon finish and ignores subsequent shake updates.
- **New Race replay** keeps the room and all participants ready for the next round.
- **Built-in Local Demo Mode**: works immediately across multiple browser tabs without Firebase setup for quick previewing and testing.

---

## Quick Start (Local Demo Mode)

Start the zero-dependency Node.js dev server:

```bash
npm start
```

Then open `http://localhost:8080`:

1. Click **Create Room** on the Host tab.
2. Click **+ Open Test Player Tab** (or open the join URL in another tab).
3. Enter a nickname, pick a duck, and click **Join Room**.
4. Set a race duration (1–300 seconds) on the Host tab and click **Start Race**.
5. Use the **Simulate Phone Shake** button (or press `Space`) on the Player tab to test the full loop on desktop.

---

## Production Setup (Firebase + GitHub Pages)

### 1. Configure Firebase Realtime Database (Free Spark Plan)

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Open **Authentication → Sign-in method** and enable **Anonymous** sign-in.
3. Open **Build → Realtime Database** and create a database.
4. Go to the **Rules** tab and paste the contents of `database.rules.json` (restricts writes to authenticated room hosts and per-player nodes, enforces the 300-second duration limit, and prevents overwriting locked race results).
5. Go to **Project Settings → General → Your apps → Web (`</>`)**, register a web app, and copy the `firebaseConfig` object into `FIREBASE_CONFIG` inside `js/config.js`.

Once `FIREBASE_CONFIG` is populated, the app automatically switches from **Local Demo Mode** to **Live (Firebase)** mode.

### 2. Deploy to GitHub Pages (HTTPS)

Phone motion sensors (`DeviceMotionEvent`) require **HTTPS** (secure context). GitHub Pages provides HTTPS automatically:

1. Push this repository to GitHub.
2. Open **Settings → Pages** in your GitHub repository.
3. Under **Build and deployment**, select **Deploy from a branch**, pick `main` and `/ (root)`, and click **Save**.
4. Open your published `https://<username>.github.io/<repo>/` URL on the Host laptop/projector and scan the QR code from Android and iPhone browsers.

> **Cleanup tip:** Click **Close Room** on the Host screen when your event ends to delete the room node from Firebase Realtime Database.

---

## Project Structure

```text
.
├── index.html            # Landing, Host, and Player views
├── css/
│   ├── style.css         # Shared playful theme and responsive base
│   ├── host.css          # Projector-friendly Host lobby, track, and winner screen
│   └── player.css        # Mobile-first Player join, duck grid, and shake screen
├── js/
│   ├── config.js         # Gameplay constants, 20 duck styles, Firebase config
│   ├── firebase.js       # Firebase RTDB + Anonymous Auth & Local Demo adapter
│   ├── qr.js             # Self-contained ISO/IEC 18004 QR code generator
│   ├── duck-art.js       # Original procedural Canvas & SVG duck artwork
│   ├── sound.js          # Web Audio API synthesized sound effects
│   ├── motion.js         # DeviceMotionEvent permission & shake detector
│   ├── race.js           # Duration validation, physics, winner logic, Canvas renderer
│   ├── room.js           # Room creation, joining, 20-player cap, state transitions
│   ├── host.js           # Host screen controller
│   ├── player.js         # Player screen controller
│   └── app.js            # Entry point and URL routing (?room=XXXXXX)
├── database.rules.json   # Restrictive Firebase Realtime Database Security Rules
├── tests/
│   └── race.test.mjs     # Automated Node unit tests
└── README.md
```

---

## Running Automated Tests

Requires Node.js 18+:

```bash
node --test tests/race.test.mjs
```

---

## Asset Sources & Licenses

- **Duck Graphics (`js/duck-art.js`, `js/race3d.js`)**: Original procedural 2D/3D Canvas, SVG, and Three.js artwork created for this repository. Licensed under MIT.
- **Duck Quack Audio (`assets/sounds/quack.mp3`)**: *"Cartoon - Duck Quack"* by Breviceps on [Freesound (ID 445960)](https://freesound.org/people/Breviceps/sounds/445960/). Licensed under **CC0 1.0 (Public Domain)**.
- **Environmental & UI Sound Effects (`js/sound.js`)**: Synthesized in real time via the browser Web Audio API (ocean surf, forest stream/frogs/birds, desert sandstorm, marimba cues). Licensed under MIT.
- **QR Code Generator (`js/qr.js`)**: Self-contained original implementation of ISO/IEC 18004 Byte-mode QR encoding. Licensed under MIT.
