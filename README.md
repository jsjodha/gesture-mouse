# Aegis Mouse

Webcam-based hand-gesture mouse and spatial interface powered by **MediaPipe Hands**.

Aegis Mouse ships as two standalone components:
1. **Web Sandbox** (`index.html`, `style.css`, `app.js`) — zero-install, client-side browser dashboard running MediaPipe Hands via WebAssembly. Great for hosting on **GitHub Pages**.
2. **Native Windows OS Daemon** (`daemon.py`, `run.bat`) — local Python script using OpenCV, MediaPipe, and PyAutoGUI to drive the real Windows cursor and system volume.

> **Note:** Both tools use the webcam exclusively—close one before starting the other.

---

## Project Structure

```text
gesture-mouse/
├── index.html                  # Web Sandbox dashboard UI
├── style.css                   # Dark glassmorphic theme
├── app.js                      # MediaPipe Hands WASM engine & sandbox logic
├── start-web.bat               # Local HTTP server launcher (port 8080)
├── daemon.py                   # Native Windows cursor/volume controller
├── run.bat                     # Dependency check + Windows daemon launcher
├── requirements.txt            # Pinned Python dependencies for daemon.py
├── .github/workflows/pages.yml # Automated GitHub Pages deployment
└── docs/
    ├── PRD.md                  # Product requirements document
    └── walkthrough.md          # Detailed usage walkthrough
```

---

## Quick Start: Web Sandbox

### Local
Run `start-web.bat` (requires Node.js / `npx`), or serve the folder over localhost:

```powershell
npx -y http-server -p 8080
```

Then open `http://localhost:8080` and grant webcam permission.

### GitHub Pages Deployment
The Web Sandbox is 100% static HTML/CSS/JS and works directly on GitHub Pages (which provides HTTPS required for browser webcam access):

1. Push this repository to GitHub on branch `main`.
2. In your GitHub repo, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Source: GitHub Actions**.
4. The workflow in `.github/workflows/pages.yml` automatically stages `index.html`, `style.css`, `app.js`, and `.nojekyll` and publishes the live site.

---

## Quick Start: Native Windows OS Daemon

### Prerequisites
- Windows 10/11
- Python 3.10–3.12 installed and added to `PATH`
- Webcam

### Run
Double-click `run.bat` or run manually:

```powershell
python -m pip install -r requirements.txt
python daemon.py
```

Press **`q`** in the OpenCV preview window (or slam the cursor into a screen corner to trigger the PyAutoGUI fail-safe) to stop the daemon cleanly.

> **Dependency note:** `requirements.txt` pins `mediapipe<0.10.30` because newer MediaPipe releases removed the legacy `mp.solutions` Python API used by `daemon.py`.

---

## Gesture Reference

| Hand | Gesture | Trigger | Action |
| :--- | :--- | :--- | :--- |
| **Right (Dominant)** | Move pointer | Index tip (8) | Moves cursor inside active boundary box |
| **Right (Dominant)** | Left Click | Thumb (4) + Index (8) quick pinch | Left click |
| **Right (Dominant)** | Drag & Hold | Thumb (4) + Index (8) hold > 250ms | Left mouse down / sketchpad draw |
| **Right (Dominant)** | Right Click | Thumb (4) + Middle (12) pinch | Right click (native in daemon, feedback in sandbox) |
| **Right (Dominant)** | Scroll | Index (8) + Middle (12) extended together | Vertical scroll |
| **Left (Command)** | Volume | Wrist (0) vertical height | Native Windows volume (`daemon.py`) / HUD (`app.js`) |
| **Both Hands** | Zoom | Both hands pinching, move wrists apart | CSS sandbox zoom (Web Sandbox only) |
| **Either Hand** | Pause / Resume | Closed fist | Toggles Engine Standby mode (Left hand preferred) |

---

## Documentation
- [Product Requirements Document](docs/PRD.md)
- [Walkthrough Guide](docs/walkthrough.md)
