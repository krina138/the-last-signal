# The Last Signal — A 3D Mystery Escape Game (CS460)

A **third-person and first-person** browser-based 3D mystery escape game built with **Three.js**, **WebGL**, **HTML5**, **CSS3**, and modular **ES6 JavaScript**.

> **CS460 Final Project Overview:** Set inside sealed underground research facility **Sub-Level 4 (*Project Aether*)**, players control **Louise** — switching freely between the default over-the-shoulder **Third-Person Camera** and **First-Person Camera (`[V]`)** — while exploring an upgraded PBR laboratory inhabited by **8 animated Mixamo NPCs**, solving **five interconnected security & engineering puzzles**, experiencing spatial **Web Audio API** soundscapes, and escaping through a real-time **Moonlit Forest Cinematic** into an **Escape Successful** celebration and statistics screen.

---

## Key Features

- **Playable Animated Protagonist (`Louise`):** Full Mixamo skeletal character with smooth `AnimationMixer` transitions (`Standing Idle`, `Walking`, `Running`), directional turning, hand-mounted tactical flashlight, spring-arm wall collision camera, `[V]` camera toggle (Third-Person default / First-Person), and procedural upper-body interactions for opening drawers, picking up keycards, typing on terminals, flipping electrical breakers, and tapping security readers.
- **8 Living Facility NPCs:** 1 patrolling Sector B Security Guard (`Walking`, radio look-around, polite approach turning, `[E]` briefing), 4 failed-escape survivors (seated exhausted researcher, unconscious floor technician, discouraged hallway analyst, worried exit engineer), and 3 Control Room scientists reacting dynamically to power restoration and escape override.
- **Five Multi-Room Interconnected Puzzles:** Progress logically through keycard recovery, high-voltage power bus configuration, cross-sector Caesar cipher signal decoding, emergency escape override authorization, and final Level-5 Master Keycard blast-door clearance.
- **Upgraded PBR Laboratory & Outdoor Forest Environment:** Procedural canvas albedo/bump/roughness maps, `ACESFilmicToneMapping`, `PCFSoftShadowMap`, `FogExp2` atmospheric attenuation, industrial overhead trusses/conduits/pipes, animated oscilloscopes & server rack telemetry, and a winding moonlit pine forest clearing for the ending sequence.
- **Immersive Web Audio Soundscape:** Room-specific `ConvolverNode` reverberation, 3D HRTF positional machinery & NPC ambient cues, synchronized footsteps/foley, `"Comfortable Mystery"` mystery underscore, custom ending fanfare, and Pause Menu sliders.
- **Zero-Build Browser Architecture:** Runs directly in modern desktop browsers using native ES6 modules and Three.js `0.170.0` via CDN import map.

---

## Technologies Used

- **Rendering & 3D Engine:** [Three.js (`r170`)](https://threejs.org/) (`WebGLRenderer`, `PerspectiveCamera`, `PCFSoftShadowMap`, `ACESFilmicToneMapping`, `FogExp2`, `AnimationMixer`, `FBXLoader`, `GLTFLoader`)
- **Language & Modules:** Modular **ES6 JavaScript** (`type="module"` + `<script type="importmap">`)
- **Procedural Materials & UI Graphics:** **HTML5 Canvas** offscreen PBR map generators, **HTML5**, and **CSS3** tactical HUD/modals/confetti/celebration overlays
- **Audio Engine:** **Web Audio API** (`AudioContext`, `PannerNode` HRTF spatialization, `ConvolverNode` room reverb, `DynamicsCompressorNode` limiter)
- **Character Models & Skeletal Animations:** **Adobe Mixamo** rigged `.fbx` models and motion clips

---

## Project Architecture

```text
.
├── .gitignore                        # Excludes local backups/, OS files, IDE files, and temp logs
├── index.html                        # Entry HTML, Import Map (Three.js r170 CDN), HUD & modal markup
├── styles/
│   └── main.css                      # Sci-fi burgundy/gold HUD, start screen, modals & Victory UI
├── README.md                         # Project documentation, guides, deployment & licensing notes
├── assets/
│   ├── audio/                        # Mystery music (.mp3) + 21 normalized PCM .wav SFX & room tones
│   └── characters/
│       ├── louise.fbx                # Playable protagonist rig (~47.4 MB)
│       ├── Standing Idle.fbx         # Shared standing idle clip (Louise & NPCs)
│       ├── Walking.fbx               # Shared walk cycle (Louise & Security Guard)
│       ├── Running.fbx               # Sprint & ending escape cycle (Louise)
│       ├── npc_manifest.json         # Manifest enabling all 8 NPC models and animation slots
│       └── npcs/                     # 8 NPC FBX models + 5 shared NPC animation clips
├── backups/                          # Local pre-upgrade snapshots (git-ignored, not pushed)
└── src/
    ├── main.js                       # Game state machine, character streaming, ending glide & loop
    ├── characters/
    │   ├── CharacterManager.js       # Louise FBXLoader, texture downsampling & upper-body IK
    │   └── NPCManager.js             # Sequential 8-NPC streaming, Mixamo retargeting & patrols
    ├── engine/
    │   ├── GraphicsEngine.js         # WebGLRenderer, PerspectiveCamera, tone mapping & fog
    │   ├── ColliderSystem.js         # 2D XZ circle-vs-AABB collision, dynamic doors & zones
    │   └── InteractionSystem.js      # Dual-pass crosshair + third-person proximity raycasting
    ├── puzzle/
    │   ├── MissingKeycardPuzzle.js   # Puzzle 1: clues, drawer, LVL-2 keycard & Control Room door
    │   ├── RestorePowerPuzzle.js     # Puzzle 2: SOP clues, 640V breakers, sparks & power restore
    │   ├── DecodeSignalPuzzle.js     # Puzzle 3: 3-sector clues, Journal [J], waveform & Caesar cipher
    │   ├── EmergencyEscapePuzzle.js  # Puzzle 4: Override authorization, signs & warning beacons
    │   └── FinalClearancePuzzle.js   # Puzzle 5: LVL-5 Master Keycard vault & blast door clearance
    ├── textures/
    │   └── ProceduralTextures.js     # Offscreen Canvas PBR textures (lab metals, bark, dirt, notes)
    ├── world/
    │   ├── LabProps.js               # Detailed 3D props (microscopes, consoles, blast door, crates)
    │   ├── LabEnvironment.js         # Facility shell, trusses/HVAC, Moonlit Forest & lighting
    │   └── LabLayout.js              # Sector A–E layouts, colliders, furniture & landmarks
    ├── player/
    │   └── FirstPersonController.js  # Pointer Lock look (YXZ Euler), movement, collisions & flashlight
    ├── audio/
    │   └── ProceduralAudio.js        # Spatial HRTF, reverb ConvolverNodes, WAV/MP3 playback & mixer
    └── ui/
        ├── CelebrationManager.js     # Non-blocking golden confetti, sparkles & SVG checkmark banner
        └── HUDManager.js             # Start screen, HUD, modals, Journal [J], Hints [H] & Victory UI
```

---

## Controls

| Input | Action |
| :--- | :--- |
| **W A S D** / **Arrow Keys** | Move Louise |
| **Mouse** | Look / Orbit Camera (Pointer Lock) |
| **Shift** | Sprint |
| **F** | Toggle Flashlight |
| **E** | Interact / Collect Item / Speak with NPCs |
| **V** | Toggle Third-Person (Default) / First-Person Camera |
| **J** | Open / Close Field Research Journal |
| **H** | Request Context-Aware Hint |
| **Esc** / **P** | Open / Close Pause Menu & Audio Mixer |

---

## Installation & Running Locally

Because the game uses native ES6 Modules (`<script type="module">`) and fetches local `.fbx` / `.wav` / `.json` assets, **you must serve it over HTTP** rather than opening `index.html` via `file://`.

### Prerequisites
- Any modern desktop browser with WebGL enabled (**Chrome**, **Edge**, or **Firefox**).
- Active internet connection on first launch so `index.html` can load `three@0.170.0` from `cdn.jsdelivr.net`.

### Option 1 — Python (built-in, recommended)
```bash
git clone <your-repo-url>
cd "The Last Signal"
python -m http.server 8000
```
Open `http://localhost:8000` in your browser.

### Option 2 — VS Code Live Server
Open the project folder in VS Code and click **Go Live** using the *Live Server* extension.

### Option 3 — Node.js (`npx`)
```bash
npx serve .
```

---

## Gameplay Instructions (Five-Puzzle Walkthrough Overview)

1. **Explore & Talk (`[E]`, `[V]`, `[F]`):** Start inside **Sector A (Main Laboratory)**. Toggle your tactical flashlight (`F`) if needed and approach NPCs or highlighted notes/terminals (`[E]` prompt) for lore and guidance. All major clues are archived automatically inside your **Research Journal (`[J]`)**, and **`[H]`** provides progressive hints anytime.
2. **Puzzle 1 — The Missing Keycard:** Read the **Shift Handover** note or **East Diagnostics Terminal** and **Bench Log #14** in the Main Lab. Slide open the West Oscilloscope Workbench drawer (`[E]`), pick up Dr. Vance's **LVL-2 KEYCARD**, and swipe the Sector B → Sector C access reader to open the Control Room door.
3. **Puzzle 2 — Restore the Power:** Inside **Sector C (Control Room)**, read the **POWER SOP (REV.4)** note and inspect the **Control Room Breaker Panel** (`[E]`). Enable the exact combination matching the **`640V`** bus load target (`BUS 1` + `BUS 3` + `BUS 4`, keeping `BUS 2` off) to restore facility lighting and power up command terminals.
4. **Puzzle 3 — Decode the Last Signal:** Collect the three signal clues across **Main Lab** (*Dr. Thorne's Note*), **Hallway** (*Signal Frequency Reference Chart*), and **Control Room** (*Confidential Transmission Log*). Interact with the energized **Main Command Terminal**, tune the receiver to `432.8 MHz`, compute the combined Caesar shift (`Band Base Index + Calibration Offset`), and decode the final transmission.
5. **Puzzle 4 — Emergency Escape Override:** Re-open the **Main Command Terminal** (`[E]`) to authorize the Emergency Escape Override using your archived Sector destination, `432.8 MHz` carrier, 3-digit **Fail-Safe PIN**, and decoded transmission phrase — lighting green evacuation signs and unsealing the **Secondary Security Control Station** vault.
6. **Puzzle 5 — Final Security Clearance & Escape:** Collect the **LVL-5 MASTER KEYCARD** from the Secondary Security Control Station in Sector C, follow the green signs down Sector B Hallway to **Sector E (Exit Airlock)**, tap the card on the final airlock reader (`[E]`), and run through the opening mechanical blast door to trigger the **Moonlit Forest Escape Cinematic**, championship title celebration, and **5/5 Victory Statistics Screen**.

---

## Character & NPC Architecture (`NPCManager` & `CharacterManager`)

Implemented in [CharacterManager.js](src/characters/CharacterManager.js), [NPCManager.js](src/characters/NPCManager.js), and enabled via [npc_manifest.json](assets/characters/npc_manifest.json):

- **Louise (`louise.fbx`):** Loads first on startup with runtime embedded-texture downsampling (`1024 px` cap, `4×` anisotropy) and Mixamo `mixamorigN:` bone retargeting.
- **8 Living NPCs (`assets/characters/npcs/`):**
  1. **Sector B Security Guard (`security_guard.fbx`):** Patrols the main hallway (`Walking.fbx`), stops for radio/look checks (`Looking Around.fbx` / `Standing Idle.fbx`), turns politely toward Louise, and offers `[E]` briefings.
  2. **Four Failed-Escape Survivors (`survivor_1.fbx`–`survivor_4.fbx`):** Exhausted seated researcher against the Main Lab South wall (`Sitting Idle.fbx`), unconscious floor technician grounded via `SkinnedMesh` posed bounds (`Sleeping Idle.fbx`), discouraged seated analyst in Hallway (`Sitting Idle.fbx`), and worried engineer near Sector E Airlock (`Looking Around.fbx`).
  3. **Three Control Room Scientists (`scientist_1.fbx`–`scientist_3.fbx`):** Seated console operator (transitions cleanly from `Sitting Idle.fbx` to `Typing.fbx` once Puzzle 2 restores 640V power), server-rack diagnostics observer (`Looking Around.fbx`), and Secondary Security officer operating the console (`Button Pushing.fbx`).
- **Performance Optimization:** After Louise loads, NPCs stream sequentially one-at-a-time (`65 ms` render yield between models) with runtime canvas texture downsampling (`512 px` cap), shared animation-clip caching, `Hips` proportion scaling + XZ drift locking, and skeletal update throttling beyond `22 m`.

---

## Facility Sectors & Computer Graphics Concepts

- **Sectors:** **Sector A** (*Main Laboratory & Signal Chamber*), **Sector B** (*Connecting Hallway*), **Sector C** (*Control Room & Server Bank*), **Sector D** (*Electrical Substation*), and **Sector E** (*Exit Airlock & Moonlit Forest Clearing* with displaced terrain, curved-trunk pines, ferns, rocks, cratered moon, night sky, mist, and vertex wind sway).
- **Graphics Techniques:** `PerspectiveCamera` (`fov = 68°`, `near = 0.1`, `far = 80`), dual-pass occlusion-checked raycasting, real-time emissive glow highlighting, animated 2D `CanvasTexture` CRT displays, additive particle sparks, procedural canvas albedo/bump/roughness maps (`SRGBColorSpace` vs. linear), `ACESFilmicToneMapping`, tuned `PCFSoftShadowMap`, `FogExp2` Beer–Lambert attenuation, spline tubes & lathe glassware, and gimbal-free `YXZ` camera + circle-vs-AABB collisions.

---

## Audio Architecture & Credits

Implemented in [ProceduralAudio.js](src/audio/ProceduralAudio.js) using the **Web Audio API**:
- Spatialized 3D HRTF machinery hum and subtle NPC footsteps / radio chirps / keyboard typing (unlocked cleanly after first user interaction and protected by a `DynamicsCompressorNode` limiter).
- Zone-based `ConvolverNode` room acoustics across **Main Lab (`0.78s`)**, **Hallway / Airlock (`1.25s`)**, and **Control Room / Substation (`0.40s`)**.
- Independent Pause Menu sliders for **Master (`100%`)**, **Music (`15%`)**, **SFX (`100%`)**, and **Ambience (`25%`)**.

### Third-Party Assets, Attribution & Licenses

| Asset / Library | Source / Author | License & Usage Notes |
| :--- | :--- | :--- |
| **Three.js (`r170`)**, `FBXLoader`, `GLTFLoader` | [threejs.org](https://threejs.org/) (`mrdoob` & contributors) | **MIT License** — Loaded cleanly via jsDelivr CDN import map in `index.html`. |
| **Background Mystery Music** (`music_mystery.mp3`) | **Kevin MacLeod** ([incompetech.com](https://incompetech.com/)) — *"Comfortable Mystery"* | **CC BY 4.0** — https://creativecommons.org/licenses/by/4.0/ |
| **21 Facility & Foley Sound Effects** (`assets/audio/*.wav`) | Original pre-rendered DSP / PCM audio (`ambience_lab`, `ambience_machinery`, `step_walk_1..4`, `step_run_1..4`, `door_open/close`, `drawer_slide`, `paper_rustle`, `keycard_plastic`, `keyboard_click`, `flashlight_click`, `breaker_switch`, `power_startup`, `puzzle_success/fail`) | **CC0 / Public Domain** — Created specifically for this CS460 project. |
| **Protagonist & 8 NPC Models + Animations** (`assets/characters/*.fbx`, `assets/characters/npcs/*.fbx`) | **Adobe Mixamo** (`louise.fbx`, `security_guard.fbx`, `survivor_1..4.fbx`, `scientist_1..3.fbx`, `Standing Idle`, `Walking`, `Running`, `Sitting Idle`, `Sleeping Idle`, `Looking Around`, `Typing`, `Button Pushing`) | **Adobe Mixamo Terms of Use** — *See important licensing note below before public redistribution.* |

### Adobe Mixamo Redistribution Review
Under Adobe's **Mixamo Terms of Use / EULA**, Mixamo characters and animations are royalty-free for personal, educational, portfolio, and commercial games **as part of an interactive application**, **provided the raw 3D character meshes/skeletons/FBX files are not redistributed, resold, or exposed as standalone downloadable assets**.
- **Important Public Deployment Caveat:** Because GitHub Pages serves static repository assets directly over HTTP, hosting a **public** GitHub repository containing raw `.fbx` files allows anyone to download the `.fbx` files directly from the repo or Pages directory.
- **Recommended CS460 Compliance Options:**
  - For **instructor grading / portfolio demonstration**, keep the GitHub repository **Private** (inviting your CS460 instructor/TA as collaborators, or submitting the project zip via your course LMS and running locally via `python -m http.server 8000`), **or**
  - Before making the repository public long-term, review Adobe's current Mixamo Terms and consider replacing or bundling/converting the character assets into an embedded runtime delivery pipeline compliant with asset-extraction restrictions.

---

## AI Development Assistance Acknowledgment

In accordance with CS460 academic transparency standards, AI developer assistants were used during development:
- **Google Antigravity**, **Gemini**, and **ChatGPT** assisted with modular architecture planning, Three.js scene/lighting/shader prototyping, Mixamo bone-retargeting debugging (`mixamorigN:` prefix resolution & `SkinnedMesh` grounding), documentation formatting, and headless WebGL verification scripting.
- All game design, puzzle progression, level assembly, integration decisions, asset curation, and gameplay testing were directed and verified by the project author.

---

## GitHub & GitHub Pages Deployment Notes

All source paths are relative (`./`) and exact-cased for Linux hosting. If pushing raw `.fbx` files directly for course evaluation:
1. Keep `backups/` excluded via `.gitignore` (saves `~67.4 MB`).
2. **Do not enable Git LFS** if serving from standard GitHub Pages, as GitHub Pages serves raw Git LFS pointer text files instead of binary `.fbx` models.
3. Because 5 NPC `.fbx` files are between `50.5 MB` and `83.23 MB` (below GitHub's `100 MB` hard reject limit, above the `50 MB` warning threshold), configure a larger HTTP push buffer before pushing (`git config http.postBuffer 524288000`).
4. In GitHub **Settings → Pages**, set **Source** to **Deploy from a branch** (`main`, `/ (root)`).
