# Walkthrough Guide - Project Aegis Mouse

This walkthrough outlines the architecture, code deliverables, and how to run and verify both the frontend Web Sandbox and the native Windows background daemon.

---

## 1. Project Directory Structure
All core project files are located in the repository root:
```text
gesture-mouse/
├── docs/
│   ├── PRD.md              <-- Full Product Specifications
│   └── walkthrough.md      <-- This walkthrough guide
├── .github/workflows/
│   └── pages.yml           <-- Automated GitHub Pages deployment
├── index.html              <-- Glassmorphic Dashboard UI Shell
├── style.css               <-- Futuristic Dark Theme CSS
├── app.js                  <-- Web MediaPipe WASM Logic & Core Simulator
├── daemon.py               <-- Native Python Windows Mouse Controller
├── requirements.txt        <-- Pinned Python dependencies for daemon.py
├── run.bat                 <-- One-click Installer & Daemon Launcher
└── start-web.bat           <-- One-click Web Server Launcher
```

---

## 2. Walkthrough: The Premium Web Sandbox

The Web Sandbox is a zero-install, browser-based demonstration engine. It runs the MediaPipe Hand Landmarker via Google's WebAssembly CDN, processing camera input fully on the client-side at $30+$ FPS.

### How to Launch the Web App
1. Run `start-web.bat` (or `npx -y http-server -p 8080`) from the project directory so the browser loads over `http://localhost:8080`.
2. Open `http://localhost:8080` in any modern web browser (Google Chrome, Microsoft Edge, or Firefox).
3. Click "Allow" when the browser requests access to your webcam.
4. Once loaded, the loading screen will dismiss, and you will see the full neon glassmorphic dashboard!

### Dynamic Web UI Features & Controls
* **Live Telemetry & Diagnostics**: Real-time stats panels display actual frame-rate (FPS), calculated processing latency (ms), model signal quality, and live coordinate charts.
* **Sensitivity Sliders**: Fine-tune filters dynamically:
  * *Smoothing*: Adjust the adaptive low-pass filter strength to eliminate coordinate hand tremors.
  * *Acceleration*: Scale cursor movement step size for rapid, ergonomic sweeping.
  * *Pinch Sensitivity*: Adjust the physical thumb-to-index distance threshold required to register click events.
  * *Active Boundary*: Adjust the center camera box size mapped to your viewport.
* **Interactive Sandbox Modules**:
  * **Fitts' Law Bubble Game**: Practice clicking by popping floating bubbles. Pop bubbles using a pinch gesture. The dashboard tracks your target counts.
  * **Hover Sketch Pad**: Pinch index and thumb to draw glowing colored shapes. Hover without pinching to move the brush.
  * **Gesture Scroller**: Keep your Index and Middle fingers raised and parallel to scroll the mock feeds up and down.
  * **Tile Controls**: Click virtual toggles (Mute Sound, Lock Scroll, Pause App) to change spatial settings.

---

## 3. Walkthrough: The Native Windows OS Controller

To inject actual, hardware-level cursor actions and system volume controls into Windows, we created `daemon.py`. This script runs a background computer vision thread to intercept camera frames, extract joint structures, and emulate physical system events via PyAutoGUI.

### Bimanual Control Architecture
* **Dominant Hand (Physical Right)**: Draws a glowing **Electric Cyan** skeletal tracker. Handles cursor navigation, pinch-clicks, drag-and-hold gestures, and scrolling.
* **Command Hand (Physical Left)**: Draws a glowing **Neon Magenta** skeletal tracker. Handles system-level absolute volume controls and global pause/standby triggers.
* **Robust Single-Hand Fallback**: If only one hand is visible in the webcam's field of view, the system automatically routes all control signals to the Dominant Hand (physical Right) to prevent cursor dropouts.
* **Mirrored Hand Classification**: In standard webcam frames, hands are mirrored. Anatomical `Left` classifications map to your physical `Right Hand` (Dominant); anatomical `Right` classifications map to your physical `Left Hand` (Command). A self-correcting coordinate test verifies relative horizontal positions to swap hands if MediaPipe misclassifies under tracking noise.

### Native OS Volume Control
* **Absolute Mapping**: The vertical height of your physical Left Wrist (joint 0) maps directly to the system volume. Moving your hand from $0.8$ coordinate height (bottom, near chest) to $0.3$ coordinate height (top, near face) scales volume from $0\%$ to $100\%$.
* **Adaptive Dead-zone Filtering**: To prevent volume adjustment keypress floods, adjustments are debounced. Changes only fire native `volumeup`/`volumedown` keypress events if the calculated target deviates by at least $4\%$ from the previous level. It also lazily initializes when the left hand first enters the frame to avoid volume jumps.

### Prerequisites & Installation
Ensure you have Python 3.10–3.12 installed and added to `PATH`. Open a PowerShell terminal in the repository root and run:
```powershell
python -m pip install -r requirements.txt
```

### Running the OS Controller
1. Close browser tabs utilizing your camera to free up the hardware channel.
2. In your terminal, execute the daemon:
   ```powershell
   python daemon.py
   ```
3. A skeletal overlay preview window will appear. Move your hands to watch the tracking.
4. Move your physical Right Hand's index finger to navigate your native mouse! Pinch thumb + index to click, double-click, or drag files.
5. Raise your physical Left Hand to dynamically adjust the operating system's master volume.
6. Make a tight fist with your physical Left Hand to toggle **Engine Standby Pause** mode, freezing cursor movement. Make a fist again to resume. If only your Right Hand is visible, a Right Hand fist functions as a fallback toggle!
7. Press **`q`** on the visualizer window to shutdown the daemon safely.

---

## 4. Gestures Cheat-Sheet

| Hand | Gesture Action | Visual Overlay | Algorithmic Trigger | Target System Action |
| :--- | :--- | :--- | :--- | :--- |
| **Right Hand** | **Cursor Hover** | Electric Cyan skeleton | Index Tip (8) extended. | Tracks Tip (8) to move the system pointer. |
| **Right Hand** | **Left Click** | Cyan pinch indicator | Tip 4 to Tip 8 distance $< 0.035$. | Fires standard native Left Mouse Click. |
| **Right Hand** | **Right Click** | Ripple indicator (Web) | Tip 4 to Tip 12 distance $< 0.035$. | Fires native Right Mouse Click (`daemon.py`) / feedback (`app.js`). |
| **Right Hand** | **Drag & Hold** | Drag state glow | Pinch held below threshold for $> 250\text{ms}$. | Holds native Left Mouse Down for dragging. |
| **Right Hand** | **Vertical Scroll** | Dual-finger line | Tip 8 & Tip 12 raised ($<0.12$ apart). | Emulates scrolling speed relative to movement. |
| **Left Hand** | **OS Volume Control** | Neon Magenta skeleton | Left Wrist (0) vertical height position. | Mapped absolute height percentage ($0.8 - 0.3$) maps to native Windows Volume. |
| **Left Hand** | **Bimanual Zoom** | Spatial connecting track | Both index-thumbs pinching. | Maps wrist distance ($0.2-0.6$) to CSS zoom scale ($0.8x-1.5x$, Web Sandbox only). |
| **Either Hand**| **Standby Sleep Toggle**| Blurred visual mask | Closed fist (avg fingertip-wrist dist $<0.22$).| Toggles system tracking pause. (Left Hand preferred, Right Hand fallback). |
