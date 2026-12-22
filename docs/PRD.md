# Product Requirement Document (PRD)
## Project Aegis Mouse: Webcam-Based Hand Gesture Cursor & Control System

| Document Version | Date | Status | Author | Target Platform |
| :--- | :--- | :--- | :--- | :--- |
| **v1.0.0** | 2026-05-22 | **Draft for Review** | Antigravity AI | Windows / macOS / Linux / Web |

---

## 1. Executive Summary

### 1.1 Vision
**Aegis Mouse** is a state-of-the-art, zero-hardware, webcam-based hand gesture control system that turns any standard computer camera into an advanced spatial controller. By tracking the maximum points of the human hand (21 3D coordinates per hand) with sub-millisecond fidelity, Aegis Mouse eliminates the need for physical input devices. It brings a futuristic, minority-report-style computer interaction into standard workflows, focusing heavily on **precision, ergonomic comfort, low latency, and a premium visual interface**.

### 1.2 The Problem
*   **Physical Constraints**: Long hours using physical mice cause repetitive strain injuries (RSI) like Carpal Tunnel Syndrome.
*   **Accessibility**: Users with specific physical challenges cannot easily operate physical trackpads or mice.
*   **Immersive Presentations / Smart Displays**: Presenters, designers, and home theater users lack a hands-free, fluid way to control their screens from a distance.
*   **Existing Virtual Mice Limitations**: Most current virtual mouse attempts suffer from high jitter, high latency, poor gesture separation, and high battery/CPU consumption, rendering them useless for daily workflows.

### 1.3 The Solution
Using **Google MediaPipe Hands**, Aegis Mouse tracks **21 distinct joints** on a single hand. By combining this precise coordinate mesh with **One-Euro Filters** (or Double Exponential Smoothing) and **Dynamic Acceleration Curves**, the application translates hand motion into buttery-smooth, pixel-perfect cursor movement. A micro-gesture dictionary maps fine-motor gestures (pinches, index-middle finger movements) to standard OS commands, ensuring low physical strain (eradicating "Gorilla Arm" syndrome by allowing the arm to rest comfortably on a desk or lap).

---

## 2. High-Level Goals & Objectives

1.  **Pixel-Perfect Precision**: The system must support precision selection down to small UI targets (like a window's close button, ~16x16 pixels).
2.  **Ultra-Low Latency**: End-to-end delay (camera capture $\rightarrow$ frame processing $\rightarrow$ cursor action) must remain under **50ms** to feel instantaneous.
3.  **Ergonomics-First Design**: Gestures must require minimal physical effort. Movements should be natural, small-scale finger interactions, rather than broad, exhausting arm sweeps.
4.  **Zero Calibration Friction**: The system must auto-adapt to different lighting, hand sizes, and distances without tedious calibration screens.
5.  **Premium Real-Time Telemetry**: Provide a high-fidelity control dashboard featuring neon hand skeletal visualizers, live performance statistics (FPS, CPU, jitter), and gesture status monitors.

---

## 3. Technology Stack & Architecture

To achieve the best balance of system responsiveness and aesthetic visual feedback, Aegis Mouse can be implemented in two distinct configurations:

### Option A: Desktop Hybrid Client (Recommended for Full OS Control)
*   **Backend / Processing Core**: Python 3.10+ utilizing:
    *   `Mediapipe` for ultra-fast hand tracking via CPU or GPU.
    *   `OpenCV` for webcam frame capture and image processing.
    *   `PyAutoGUI` or `pynput` for cross-platform OS mouse injection.
*   **Frontend GUI / Dashboard**: Electron or a modern web UI styled with Vanilla CSS (Glassmorphism, dark mode, CSS animations) communicating with the Python core via local WebSockets or a lightweight RPC layer.

### Option B: Pure Web Sandbox Prototype (Recommended for Initial WOW & Interactive Demo)
*   **Logic**: Pure JavaScript with MediaPipe's WebAssembly-based Hand Landmarker (`@mediapipe/tasks-vision`).
*   **Render Engine**: HTML5 Canvas with glowing neon vectors for real-time skeleton overlay.
*   **Mouse Emulation**: Controls a simulated, highly interactive desktop canvas inside the browser window. This is highly portable and zero-install, providing immediate user validation.

---

## 4. Hand Coordinate Tracking (Maximum Points)

The core engine tracks **21 coordinates** (landmarks) on each hand, designated as 3D spatial coordinates $(x, y, z)$, where $z$ represents the depth relative to the camera focal plane.

```mermaid
graph TD
    %% Landmarks diagram structure
    0(0: Wrist) --> 1(1: Thumb CMC)
    1 --> 2(2: Thumb MCP)
    2 --> 3(3: Thumb IP)
    3 --> 4(4: Thumb Tip)

    0 --> 5(5: Index MCP)
    5 --> 6(6: Index PIP)
    6 --> 7(7: Index DIP)
    7 --> 8(8: Index Tip)

    0 --> 9(9: Middle MCP)
    9 --> 10(10: Middle PIP)
    10 --> 11(11: Middle DIP)
    11 --> 12(12: Middle Tip)

    0 --> 13(13: Ring MCP)
    13 --> 14(14: Ring PIP)
    14 --> 15(15: Ring DIP)
    15 --> 16(16: Ring Tip)

    0 --> 17(17: Pinky MCP)
    17 --> 18(18: Pinky PIP)
    18 --> 19(19: Pinky DIP)
    19 --> 20(20: Pinky Tip)

    style 0 fill:#9C27B0,stroke:#333,stroke-width:2px,color:#fff
    style 4 fill:#E91E63,stroke:#333,stroke-width:2px,color:#fff
    style 8 fill:#00BCD4,stroke:#333,stroke-width:2px,color:#fff
    style 12 fill:#4CAF50,stroke:#333,stroke-width:2px,color:#fff
    style 16 fill:#FF9800,stroke:#333,stroke-width:2px,color:#fff
    style 20 fill:#FF5722,stroke:#333,stroke-width:2px,color:#fff
```

### 4.1 Key Point Relationships used for Gestures:
*   **Cursor Tracking Anchor**: The centroid of the **Index Finger Tip (8)** or a weighted average of the **Index Tip (8)** and **Middle Tip (12)** to minimize single-finger twitching.
*   **Pinch Threshold**: Euclidean distance between **Thumb Tip (4)** and **Index Tip (8)**.
*   **Right Click Threshold**: Euclidean distance between **Thumb Tip (4)** and **Middle Tip (12)**.
*   **Scroll Pivot**: Angle or vertical coordinate movement of the **Index MCP (5)** relative to **Middle MCP (9)** and **Wrist (0)**.

---

## 5. Gesture Dictionary & Control Mapping

The system supports standard OS mouse functions via comfortable, non-tiring micro-gestures:

| Target Mouse Action | Hand Gesture Description | Algorithmic Trigger Condition |
| :--- | :--- | :--- |
| **Cursor Move** | Index finger extended upwards; other fingers relaxed or curled. | Index Tip (8) distance to Index MCP (5) > threshold. Cursor follows Index Tip (8). |
| **Left Click** | Pinch the tip of your thumb and index finger together, then release. | Distance between Tip 4 and Tip 8 drops below $D_{pinch}$ ($<0.03$ normalized units) and recovers within 300ms. |
| **Left Click & Hold (Drag)** | Pinch the tip of your thumb and index finger together and hold. | Distance between Tip 4 and Tip 8 remains below $D_{pinch}$ for $>400\text{ms}$. |
| **Right Click** | Pinch the tip of your thumb and middle finger together. | Distance between Tip 4 and Tip 12 drops below $D_{pinch}$. |
| **Scroll Up/Down** | Extend both Index and Middle fingers, keeping them parallel, and move them vertically. | Index Tip (8) & Middle Tip (12) extended. Speed calculated by vertical delta ($\Delta y$) over time. |
| **Pause/Sleep Mode** | Close hand into a tight fist (saves CPU, avoids accidental cursor jumps). | Distance from all fingertips (8, 12, 16, 20) to Wrist (0) is below $D_{fist}$. |

---

## 6. Functional & UX Requirements

### 6.1 Real-Time Jitter & Noise Filtering (Non-Negotiable)
Standard webcam hand tracking has minute coordinate jitters due to lighting noise and hand tremors.
*   **Requirement**: A adaptive smoothing filter must be implemented.
    *   *Low Speed*: Maximum smoothing to allow precise pixel targeting (e.g. clicking a small hyperlink).
    *   *High Speed*: Lower smoothing to ensure zero lagging feel when sweeping the cursor across a high-resolution display.
*   **Solution**: **One-Euro Filter** which dynamically tunes its cutoff frequency based on the speed of the hand.

### 6.2 Screen Mapping & Acceleration
*   **Active Box Mapping**: The full webcam resolution should not be mapped directly to the screen (as it would require wide arm movements). Instead, an **Active Box** (e.g. 50% of center viewport) is mapped. Moving the hand within this small box covers the entire screen, promoting ergonomic comfort.
*   **Dynamic Acceleration**: Faster hand movements should scale the cursor step exponentially, allowing quick navigation across multiple screens while preserving micro-precision when slow.

### 6.3 Premium Dashboard UI/UX Specifications
The user interface should be an interactive control center built with high aesthetic standards:
1.  **Chamber Glow/Dark Mode Theme**: Deep indigo background (`#0A0B10`) with vibrant neon overlays (`#00F2FE` for tracking, `#4FACFE` for UI buttons, `#F53803` for clicks).
2.  **Interactive 3D Skeleton Render**: A real-time viewport drawing the 21 tracked joints. The skeleton glows with custom CSS/Canvas drop-shadow filters.
3.  **Active Telemetry Panel**:
    *   Live Framerate counter (e.g. `60 FPS`).
    *   System CPU load gauge.
    *   Real-time line charts showing $X/Y$ coordinate velocity.
    *   Pinch calibration dynamic response slider.
4.  **Gesture Log & Notification Drawer**: Displays a floating, disappearing log when actions are performed (e.g., `* Left Click Detected *`, `* Scrolling... *`).
5.  **Interactive Sandbox**: A digital sandbox where users can practice gestures by popping floating bubbles, clicking virtual tiles, and drawing with their index finger.

---

## 7. Verification & Testing Metrics

To verify Aegis Mouse's performance:
1.  **Fitts' Law Target Acquisition Test**: A built-in testing screen measuring how quickly and accurately a user can click on randomized targets of varying sizes and distances. Target success rate must exceed **95%** with average target acquisition times under **1.2 seconds**.
2.  **FPS Verification**: Frame rate must maintain $\ge 30\text{ FPS}$ on typical integrated webcams.
3.  **CPU Footprint Verification**: The background tracking loop should not exceed **10% CPU usage** on modern multi-core processors (Intel i5/M1 equivalent).
