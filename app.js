/* ==========================================================================
   Aegis Mouse Application Engine - Core Processing & Interactive Logic
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
    // ----------------------------------------------------------------------
    // DOM Node Selection
    // ----------------------------------------------------------------------
    const videoElement = document.getElementById("webcam-feed");
    const overlayCanvas = document.getElementById("canvas-overlay");
    const overlayCtx = overlayCanvas.getContext("2d");
    const loaderBackdrop = document.getElementById("viewport-loader");
    const statusText = document.getElementById("mp-status");

    // Telemetry DOM nodes
    const valFps = document.getElementById("val-fps");
    const barFps = document.getElementById("bar-fps");
    const valLatency = document.getElementById("val-latency");
    const barLatency = document.getElementById("bar-latency");
    const valConfidence = document.getElementById("val-confidence");
    const barConfidence = document.getElementById("bar-confidence");
    const valCoords = document.getElementById("val-coords");
    const coordBarX = document.getElementById("coord-bar-x");
    const coordBarY = document.getElementById("coord-bar-y");

    // Sensitivity Sliders
    const sliderSmoothing = document.getElementById("slider-smoothing");
    const lblSmoothing = document.getElementById("lbl-smoothing");
    const sliderAcceleration = document.getElementById("slider-acceleration");
    const lblAcceleration = document.getElementById("lbl-acceleration");
    const sliderPinch = document.getElementById("slider-pinch");
    const lblPinch = document.getElementById("lbl-pinch");
    const sliderBoundary = document.getElementById("slider-boundary");
    const lblBoundary = document.getElementById("lbl-boundary");

    // Viewport Controls
    const btnToggleCam = document.getElementById("btn-toggle-cam");
    const btnToggleSkeleton = document.getElementById("btn-toggle-skeleton");

    // Logs Feed
    const logFeed = document.getElementById("log-feed");

    // Sandbox Core Nodes
    const sandboxArea = document.getElementById("sandbox-area");
    const virtualCursor = document.getElementById("virtual-cursor");
    const cursorRipple = document.getElementById("cursor-ripple");
    const sketchCanvas = document.getElementById("canvas-sketch");
    const sketchCtx = sketchCanvas.getContext("2d");
    const btnClearSketch = document.getElementById("btn-clear-sketch");
    const scrollWrapper = document.getElementById("scroll-wrapper");

    // Sandbox Toggles Tiles
    const tileSound = document.getElementById("tile-sound");
    const tileLock = document.getElementById("tile-lock");
    const tilePause = document.getElementById("tile-pause");

    // Bubble Game Core
    const bubbleGameArea = document.getElementById("bubble-game");
    const valScore = document.getElementById("game-score");
    const valTargets = document.getElementById("game-targets");
    const btnResetGame = document.getElementById("btn-reset-game");

    // ----------------------------------------------------------------------
    // State Configuration & Calibration Settings
    // ----------------------------------------------------------------------
    const config = {
        smoothing: parseFloat(sliderSmoothing.value),
        acceleration: parseFloat(sliderAcceleration.value),
        pinchThreshold: parseFloat(sliderPinch.value),
        boundarySize: parseInt(sliderBoundary.value) / 100, // percentage represented as 0.3 - 0.8
        showCamera: true,
        showSkeleton: true,
        isMuted: true,
        isScrollLocked: false,
        isPaused: false
    };

    // Tracking Telemetry variables
    let lastFrameTime = performance.now();
    let lastFrameDt = 1 / 30;
    let fpsHistory = [];
    let latencyHistory = [];
    let detectedHandCount = 0;

    // Filter Coordinates State (One-Euro EMA Implementation)
    let filteredX = 0.5;
    let filteredY = 0.5;
    let velocityX = 0;
    let velocityY = 0;
    let lastRawX = 0.5;
    let lastRawY = 0.5;

    // Sandbox Mouse Emulation State
    let virtualCursorX = 0;
    let virtualCursorY = 0;
    let isPinching = false;
    let isRightClicking = false;
    let pinchStartTime = 0;
    let isDragging = false;
    let lastScrollY = 0.5;
    let isHandFist = false;
    let lastLeftFistState = false;
    let lastRightFistState = false;

    // Fitts' Law game variables
    let gameScore = 0;
    let gameTargetsCleared = 0;
    const maxGameTargets = 10;
    let activeBubbles = [];

    // ----------------------------------------------------------------------
    // Helper Function: Telemetry Event Logging
    // ----------------------------------------------------------------------
    function addLog(message, type = "system-msg") {
        const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        const logEntry = document.createElement("div");
        logEntry.className = `log-entry ${type}`;
        logEntry.innerHTML = `<span style="color:#64748b; font-weight:normal;">[${time}]</span> ${message}`;
        logFeed.appendChild(logEntry);
        logFeed.scrollTop = logFeed.scrollHeight;

        // Cap log list items
        while (logFeed.children.length > 25) {
            logFeed.removeChild(logFeed.firstChild);
        }
    }

    // ----------------------------------------------------------------------
    // Coordinate Smoothing - Adaptive Low-Pass Filter
    // ----------------------------------------------------------------------
    function applyAdaptiveFilter(rawX, rawY, dt) {
        // Compute raw velocity
        const vx = (rawX - lastRawX) / dt;
        const vy = (rawY - lastRawY) / dt;
        lastRawX = rawX;
        lastRawY = rawY;

        // Apply low-pass filter to velocity to smooth spikes
        const velocitySmoothingFactor = 0.6;
        velocityX = velocitySmoothingFactor * vx + (1 - velocitySmoothingFactor) * velocityX;
        velocityY = velocitySmoothingFactor * vy + (1 - velocitySmoothingFactor) * velocityY;

        const currentSpeed = Math.sqrt(velocityX * velocityX + velocityY * velocityY);

        // Adaptive alpha (smoothing factor): 
        // When speed is low, alpha is very small (lots of filtering, precise targets).
        // When speed is high, alpha increases to 1 (minimal lag, rapid sweeps).
        const minAlpha = 1 - config.smoothing; // Base filtering responsiveness (0.01 to 0.9)
        const speedMultiplier = 4.5;
        const alpha = Math.min(1.0, minAlpha + (currentSpeed * speedMultiplier * (1 - config.smoothing)));

        // Interpolate filtered coordinates
        filteredX = alpha * rawX + (1 - alpha) * filteredX;
        filteredY = alpha * rawY + (1 - alpha) * filteredY;

        return { x: filteredX, y: filteredY };
    }

    // ----------------------------------------------------------------------
    // Calibration Slider Dynamic Binding Hookup
    // ----------------------------------------------------------------------
    sliderSmoothing.addEventListener("input", (e) => {
        config.smoothing = parseFloat(e.target.value);
        lblSmoothing.textContent = config.smoothing.toFixed(2);
    });
    sliderAcceleration.addEventListener("input", (e) => {
        config.acceleration = parseFloat(e.target.value);
        lblAcceleration.textContent = config.acceleration.toFixed(1) + "x";
    });
    sliderPinch.addEventListener("input", (e) => {
        config.pinchThreshold = parseFloat(e.target.value);
        lblPinch.textContent = config.pinchThreshold.toFixed(3);
    });
    sliderBoundary.addEventListener("input", (e) => {
        const val = parseInt(e.target.value);
        config.boundarySize = val / 100;
        lblBoundary.textContent = val + "%";
    });

    // ----------------------------------------------------------------------
    // Visualizer Mode Buttons
    // ----------------------------------------------------------------------
    btnToggleCam.addEventListener("click", () => {
        config.showCamera = !config.showCamera;
        btnToggleCam.classList.toggle("active", config.showCamera);
        addLog(config.showCamera ? "Webcam background rendered." : "Camera background disabled.", "system-msg");
    });

    btnToggleSkeleton.addEventListener("click", () => {
        config.showSkeleton = !config.showSkeleton;
        btnToggleSkeleton.classList.toggle("active", config.showSkeleton);
        addLog(config.showSkeleton ? "Skeleton wireframes visible." : "Skeleton wireframes hidden.", "system-msg");
    });

    // ----------------------------------------------------------------------
    // Sandbox UI Action Toggles
    // ----------------------------------------------------------------------
    tileSound.addEventListener("click", () => {
        config.isMuted = !config.isMuted;
        tileSound.classList.toggle("active", !config.isMuted);
        tileSound.querySelector("span").textContent = config.isMuted ? "Sound Muted" : "Sound Enabled";
        const icon = tileSound.querySelector("i");
        if (icon) {
            icon.className = config.isMuted ? "fa-solid fa-volume-xmark" : "fa-solid fa-volume-high";
        }
        addLog(config.isMuted ? "Audio feedback muted." : "Audio feedback active.", "system-msg");
        if (!config.isMuted) playAudioTone(523.25, "sine", 0.08); // C5 Beep
    });

    tileLock.addEventListener("click", () => {
        config.isScrollLocked = !config.isScrollLocked;
        tileLock.classList.toggle("active", config.isScrollLocked);
        tileLock.querySelector("span").textContent = config.isScrollLocked ? "Scroll Locked" : "Lock Scroll";
        addLog(config.isScrollLocked ? "Workspace scroll locked." : "Workspace scroll free.", "system-msg");
    });

    tilePause.addEventListener("click", () => {
        config.isPaused = !config.isPaused;
        tilePause.classList.toggle("active", config.isPaused);
        tilePause.querySelector("span").textContent = config.isPaused ? "Resume App" : "Pause App";
        addLog(config.isPaused ? "Tracking system paused." : "Tracking system active.", config.isPaused ? "warning-msg" : "system-msg");
        if (config.isPaused) {
            statusText.innerHTML = `<span class="status-dot disconnected"></span> Engine Standby`;
        } else {
            statusText.innerHTML = `<span class="status-dot connected"></span> Tracking Active`;
        }
    });

    // ----------------------------------------------------------------------
    // Sketchpad Canvas Hookups
    // ----------------------------------------------------------------------
    function resizeSketchCanvas() {
        const bounds = sketchCanvas.parentElement.getBoundingClientRect();
        sketchCanvas.width = bounds.width;
        sketchCanvas.height = bounds.height - 40; // padding offset
        sketchCtx.strokeStyle = "rgba(0, 242, 254, 0.85)";
        sketchCtx.lineWidth = 4;
        sketchCtx.lineCap = "round";
        sketchCtx.lineJoin = "round";
        sketchCtx.shadowColor = "rgba(0, 242, 254, 0.4)";
        sketchCtx.shadowBlur = 6;
    }
    resizeSketchCanvas();
    window.addEventListener("resize", () => {
        resizeSketchCanvas();
    });

    btnClearSketch.addEventListener("click", () => {
        sketchCtx.clearRect(0, 0, sketchCanvas.width, sketchCanvas.height);
        addLog("Sketchpad canvas cleared.", "system-msg");
    });

    let isDrawingOnCanvas = false;
    let lastSketchX = 0;
    let lastSketchY = 0;

    function drawOnSketchpad(cursorX, cursorY, drawingActive) {
        const canvasRect = sketchCanvas.getBoundingClientRect();
        const desktopRect = sandboxArea.getBoundingClientRect();

        // Convert virtual cursor screen coordinate to Canvas local space
        const relativeX = cursorX - (canvasRect.left - desktopRect.left);
        const relativeY = cursorY - (canvasRect.top - desktopRect.top);

        const insideCanvas = (
            relativeX >= 0 && relativeX <= canvasRect.width &&
            relativeY >= 0 && relativeY <= canvasRect.height
        );

        if (insideCanvas && drawingActive) {
            if (!isDrawingOnCanvas) {
                sketchCtx.beginPath();
                sketchCtx.moveTo(relativeX, relativeY);
                isDrawingOnCanvas = true;
            } else {
                sketchCtx.lineTo(relativeX, relativeY);
                sketchCtx.stroke();
            }
            lastSketchX = relativeX;
            lastSketchY = relativeY;
        } else {
            isDrawingOnCanvas = false;
        }
    }

    // ----------------------------------------------------------------------
    // Fitts' Law Bubble Popping Game
    // ----------------------------------------------------------------------
    function spawnBubble() {
        if (gameTargetsCleared >= maxGameTargets) return;

        // Destroy target bubble element if too many exist
        if (activeBubbles.length >= 2) {
            const oldBubble = activeBubbles.shift();
            if (oldBubble && oldBubble.element) {
                oldBubble.element.remove();
            }
        }

        const size = Math.floor(Math.random() * 20) + 30; // 30px to 50px
        const maxLeft = sandboxArea.clientWidth - size - 20;
        const maxTop = sandboxArea.clientHeight - size - 20;
        const left = Math.max(20, Math.floor(Math.random() * maxLeft));
        const top = Math.max(50, Math.floor(Math.random() * maxTop)); // Offset stats bar

        const bubble = document.createElement("div");
        bubble.className = "bubble-target";
        bubble.style.width = size + "px";
        bubble.style.height = size + "px";
        bubble.style.left = left + "px";
        bubble.style.top = top + "px";

        sandboxArea.appendChild(bubble);
        activeBubbles.push({
            element: bubble,
            x: left + size / 2,
            y: top + size / 2,
            radius: size / 2
        });
    }

    function checkBubbleCollision(cursorX, cursorY, triggeredClick) {
        if (!triggeredClick) return; // Must pinch to pop bubble

        for (let i = 0; i < activeBubbles.length; i++) {
            const bubble = activeBubbles[i];
            const dx = cursorX - bubble.x;
            const dy = cursorY - bubble.y;
            const distance = Math.sqrt(dx * dx + dy * dy);

            // Virtual cursor is inside bubble radius
            if (distance < bubble.radius + 8) {
                // Popping sequence
                bubble.element.classList.add("popping");
                const poppedBubble = bubble.element;
                setTimeout(() => poppedBubble.remove(), 200);

                // Play bubble sound
                playAudioTone(880, "sine", 0.05); // High pop A5 note

                // Update Stats
                gameScore += 100;
                gameTargetsCleared++;
                valScore.textContent = gameScore;
                valTargets.textContent = `${gameTargetsCleared}/${maxGameTargets}`;
                
                addLog(`Bubble Target Popped! (+100 XP)`, "action-msg");

                // Remove from active tracking list
                activeBubbles.splice(i, 1);

                if (gameTargetsCleared >= maxGameTargets) {
                    addLog(`Fitts' Law Round Complete! Final Score: ${gameScore} XP.`, "action-msg");
                    playAudioTone(1046.5, "sine", 0.12); // C6 fanfare note
                } else {
                    // Spawn next bubble
                    setTimeout(spawnBubble, 400);
                }
                break;
            }
        }
    }

    btnResetGame.addEventListener("click", () => {
        gameScore = 0;
        gameTargetsCleared = 0;
        valScore.textContent = 0;
        valTargets.textContent = `0/${maxGameTargets}`;

        // Clear bubbles
        activeBubbles.forEach(b => b.element.remove());
        activeBubbles = [];

        // Spawn starting target
        spawnBubble();
        addLog("Bubble-popping Fitts' Law game reset.", "system-msg");
    });

    // Spawn starting target
    spawnBubble();

    // ----------------------------------------------------------------------
    // Audio Tone Synthesizer for Gesture UI Clicks
    // ----------------------------------------------------------------------
    const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    function playAudioTone(frequency, type = "sine", duration = 0.1) {
        if (config.isMuted) return;
        
        try {
            if (audioCtx.state === "suspended") {
                audioCtx.resume().catch(() => {});
            }
            const osc = audioCtx.createOscillator();
            const gain = audioCtx.createGain();

            osc.type = type;
            osc.frequency.setValueAtTime(frequency, audioCtx.currentTime);
            
            gain.gain.setValueAtTime(0.04, audioCtx.currentTime); // Soft volume
            gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);

            osc.connect(gain);
            gain.connect(audioCtx.destination);
            
            osc.start();
            osc.stop(audioCtx.currentTime + duration);
        } catch (e) {
            console.error("Synthesizer audio trigger failure: ", e);
        }
    }

    // ----------------------------------------------------------------------
    // Hand Classification Helper (Mirrored Labels + Spatial Swap Safeguard)
    // ----------------------------------------------------------------------
    function classifyHands(results) {
        let rightHand = null;
        let leftHand = null;

        if (!results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            return { rightHand, leftHand };
        }

        const numHands = results.multiHandLandmarks.length;
        if (numHands === 1) {
            // Single hand fallback: always treat as physical Right Hand (Dominant pointer)
            rightHand = results.multiHandLandmarks[0];
        } else {
            for (let i = 0; i < Math.min(2, numHands); i++) {
                const landmarks = results.multiHandLandmarks[i];
                const handedness = results.multiHandedness ? results.multiHandedness[i] : null;
                if (handedness && handedness.label === "Left") {
                    rightHand = landmarks;
                } else if (handedness && handedness.label === "Right") {
                    leftHand = landmarks;
                }
            }

            // Fallback if MediaPipe assigns both hands the same label or omits handedness
            if (!rightHand && leftHand) {
                rightHand = results.multiHandLandmarks.find(h => h !== leftHand) || null;
            } else if (!leftHand && rightHand) {
                leftHand = results.multiHandLandmarks.find(h => h !== rightHand) || null;
            } else if (!rightHand && !leftHand) {
                rightHand = results.multiHandLandmarks[0];
                leftHand = results.multiHandLandmarks[1];
            }

            // Spatial safeguard: physical Right hand appears to the left in un-flipped coordinates
            // (so 1 - x is greater for physical Right hand). Swap if labels are inverted.
            if (rightHand && leftHand && (1 - rightHand[0].x) < (1 - leftHand[0].x)) {
                [rightHand, leftHand] = [leftHand, rightHand];
            }
        }

        return { rightHand, leftHand };
    }

    // ----------------------------------------------------------------------
    // Telemetry Statistics Calculator (FPS / Confidence / Coordinate bars)
    // ----------------------------------------------------------------------
    function updateTelemetryIndicators(results, classifiedHands) {
        const currentTime = performance.now();
        const dt = Math.max(0.001, Math.min(0.2, (currentTime - lastFrameTime) / 1000));
        lastFrameDt = dt;
        lastFrameTime = currentTime;

        // Compute current FPS
        const currentFps = Math.round(1 / dt);
        fpsHistory.push(currentFps);
        if (fpsHistory.length > 30) fpsHistory.shift();
        
        const avgFps = Math.min(60, Math.round(fpsHistory.reduce((a, b) => a + b, 0) / fpsHistory.length));
        valFps.innerHTML = `${avgFps} <span class="unit">FPS</span>`;
        barFps.style.width = `${Math.min(100, (avgFps / 60) * 100)}%`;

        // Compute model hand score confidence
        if (results.multiHandedness && results.multiHandedness.length > 0) {
            detectedHandCount = results.multiHandedness.length;
            const score = Math.round(results.multiHandedness[0].score * 100);
            valConfidence.textContent = `${score}%`;
            barConfidence.style.width = `${score}%`;
        } else {
            detectedHandCount = 0;
            valConfidence.textContent = "00%";
            barConfidence.style.width = "0%";
        }

        // Draw coordinate metrics for dominant (Right) hand
        const dominantHand = classifiedHands.rightHand || classifiedHands.leftHand || null;

        if (dominantHand) {
            const indexTip = dominantHand[8];
            valCoords.textContent = `X: ${indexTip.x.toFixed(2)} | Y: ${indexTip.y.toFixed(2)}`;
            coordBarX.style.width = `${indexTip.x * 100}%`;
            coordBarY.style.width = `${indexTip.y * 100}%`;
        } else {
            valCoords.textContent = "X: -- | Y: --";
            coordBarX.style.width = "0%";
            coordBarY.style.width = "0%";
        }
    }

    // ----------------------------------------------------------------------
    // Core Computer Vision Frame Processing Callback
    // ----------------------------------------------------------------------
    function onHandFrameResults(results) {
        const processStart = performance.now();

        // Classify hands once per frame using consistent fallback logic
        const classifiedHands = classifyHands(results);
        const { rightHand, leftHand } = classifiedHands;

        // Calculate and draw skeleton lines onto camera preview canvas
        drawSkeletalOverlay(results, classifiedHands);

        // Update indicators (also updates lastFrameDt cleanly)
        updateTelemetryIndicators(results, classifiedHands);

        // Process virtual mouse emulation if tracking is not paused
        if (config.isPaused) {
            // Process gestures to check if Left hand fist (or single hand fist) resumes tracking
            if (rightHand || leftHand) {
                processHandGestures(rightHand, leftHand, lastFrameDt);
            }
            isRightClicking = false;
            virtualCursor.style.opacity = 0;
            statusText.innerHTML = `<span class="status-dot disconnected"></span> Engine Standby`;
            return;
        }

        // Check hand landmark presence
        if (rightHand || leftHand) {
            virtualCursor.style.opacity = 1;
            statusText.innerHTML = `<span class="status-dot connected"></span> Tracking Active`;
            processHandGestures(rightHand, leftHand, lastFrameDt);
        } else {
            // Hand not detected
            virtualCursor.style.opacity = 0.3; // Low visibility standby
            isPinching = false;
            isRightClicking = false;
            isDragging = false;
            isDrawingOnCanvas = false;
            virtualCursor.className = "virtual-cursor";
            statusText.innerHTML = `<span class="status-dot disconnected"></span> Hand Searching...`;
        }

        // Latency Measurement
        const latency = Math.round(performance.now() - processStart);
        latencyHistory.push(latency);
        if (latencyHistory.length > 30) latencyHistory.shift();
        const avgLatency = Math.round(latencyHistory.reduce((a, b) => a + b, 0) / latencyHistory.length);
        
        valLatency.innerHTML = `${avgLatency} <span class="unit">ms</span>`;
        // Scale bar between 5ms and 60ms
        const latencyPct = Math.max(0, Math.min(100, ((avgLatency - 5) / 55) * 100));
        barLatency.style.width = `${latencyPct}%`;
    }

    // ----------------------------------------------------------------------
    // Gesture Dictionary & Bounding Coordinates Mapping
    // ----------------------------------------------------------------------
    function processHandGestures(rightHand, leftHand, frameDt) {
        const dt = Math.max(0.001, frameDt || lastFrameDt);

        // 1. Process Left Hand (Command) if present
        if (leftHand) {
            // Check Left Hand Fist Standby Pause Trigger
            const leftWrist = leftHand[0];
            const leftFingers = [8, 12, 16, 20];
            let leftTotalDist = 0;
            leftFingers.forEach(idx => {
                const dx = leftHand[idx].x - leftWrist.x;
                const dy = leftHand[idx].y - leftWrist.y;
                leftTotalDist += Math.sqrt(dx*dx + dy*dy);
            });
            const leftAvgDist = leftTotalDist / 4;
            const isLeftFist = leftAvgDist < 0.22;

            if (isLeftFist && !lastLeftFistState) {
                // Toggle config.isPaused
                config.isPaused = !config.isPaused;
                tilePause.classList.toggle("active", config.isPaused);
                tilePause.querySelector("span").textContent = config.isPaused ? "Resume App" : "Pause App";
                addLog(config.isPaused ? "Left hand fist: system paused." : "Left hand fist: system active.", config.isPaused ? "warning-msg" : "system-msg");
                
                if (config.isPaused) {
                    statusText.innerHTML = `<span class="status-dot disconnected"></span> Engine Standby`;
                    playAudioTone(329.63, "triangle", 0.15); // E4 note
                } else {
                    statusText.innerHTML = `<span class="status-dot connected"></span> Tracking Active`;
                    playAudioTone(392.00, "triangle", 0.08); // G4 note
                }
            }
            lastLeftFistState = isLeftFist;

            // If system is paused, don't do any volume or zoom or right hand actions
            if (config.isPaused) {
                virtualCursor.style.opacity = 0;
                return;
            }

            // A. Volume Adjustment: Map Left Wrist Y position to Volume
            // We map leftWrist.y between 0.8 (bottom, 0%) and 0.3 (top, 100%)
            let vol = ((0.8 - leftWrist.y) / 0.5) * 100;
            vol = Math.max(0, Math.min(100, Math.round(vol)));
            
            // Update Telemetry Elements
            const coordBarLeftVol = document.getElementById("coord-bar-left-vol");
            const volumeHudFill = document.getElementById("volume-hud-fill");
            const volumeHudVal = document.getElementById("volume-hud-val");
            const valLeftCoords = document.getElementById("val-left-coords");
            
            if (coordBarLeftVol) coordBarLeftVol.style.width = `${vol}%`;
            if (volumeHudFill) volumeHudFill.style.height = `${vol}%`;
            if (volumeHudVal) volumeHudVal.textContent = `${vol}%`;

            let currentZoomText = document.getElementById("zoom-hud-val")?.textContent || "1.00x";
            if (valLeftCoords) {
                valLeftCoords.textContent = `Vol: ${vol}% | Zoom: ${currentZoomText}`;
            }
        } else {
            lastLeftFistState = false;
        }

        // If system is paused, don't process right hand pointer actions
        if (config.isPaused) {
            virtualCursor.style.opacity = 0;
            return;
        }

        // 2. Process Right Hand (Dominant / pointer) if present
        if (rightHand) {
            virtualCursor.style.opacity = 1;

            const indexTip = rightHand[8];
            const thumbTip = rightHand[4];
            const middleTip = rightHand[12];
            const wrist = rightHand[0];

            // If no Left hand is present, we can use Right hand fist as fallback pause toggle
            if (!leftHand) {
                const rightFingers = [8, 12, 16, 20];
                let rightTotalDist = 0;
                rightFingers.forEach(idx => {
                    const dx = rightHand[idx].x - wrist.x;
                    const dy = rightHand[idx].y - wrist.y;
                    rightTotalDist += Math.sqrt(dx*dx + dy*dy);
                });
                const rightAvgDist = rightTotalDist / 4;
                const isRightFist = rightAvgDist < 0.22;

                if (isRightFist && !lastRightFistState) {
                    config.isPaused = !config.isPaused;
                    tilePause.classList.toggle("active", config.isPaused);
                    tilePause.querySelector("span").textContent = config.isPaused ? "Resume App" : "Pause App";
                    addLog(config.isPaused ? "Right hand fist: system paused." : "Right hand fist: system active.", config.isPaused ? "warning-msg" : "system-msg");
                    
                    if (config.isPaused) {
                        statusText.innerHTML = `<span class="status-dot disconnected"></span> Engine Standby`;
                        playAudioTone(329.63, "triangle", 0.15); // E4 note
                        virtualCursor.style.opacity = 0;
                        lastRightFistState = isRightFist;
                        return;
                    } else {
                        statusText.innerHTML = `<span class="status-dot connected"></span> Tracking Active`;
                        playAudioTone(392.00, "triangle", 0.08); // G4 note
                    }
                }
                lastRightFistState = isRightFist;
            } else {
                lastRightFistState = false;
            }

            // Normal Right Hand Pointer Operations
            // A. Boundary Box Mapping
            const margin = (1 - config.boundarySize) / 2;
            const mirroredX = 1 - indexTip.x;
            let activeX = (mirroredX - margin) / config.boundarySize;
            let activeY = (indexTip.y - margin) / config.boundarySize;

            activeX = Math.max(0.0, Math.min(1.0, activeX));
            activeY = Math.max(0.0, Math.min(1.0, activeY));

            // B. Smoothing
            const smoothCoords = applyAdaptiveFilter(activeX, activeY, dt);

            // C. Acceleration
            const accX = 0.5 + (smoothCoords.x - 0.5) * config.acceleration;
            const accY = 0.5 + (smoothCoords.y - 0.5) * config.acceleration;
            
            const finalNormalizedX = Math.max(0.0, Math.min(1.0, accX));
            const finalNormalizedY = Math.max(0.0, Math.min(1.0, accY));

            const desktopWidth = sandboxArea.clientWidth;
            const desktopHeight = sandboxArea.clientHeight;

            virtualCursorX = finalNormalizedX * desktopWidth;
            virtualCursorY = finalNormalizedY * desktopHeight;

            virtualCursor.style.left = `${virtualCursorX}px`;
            virtualCursor.style.top = `${virtualCursorY}px`;

            // D. Pinch / Click detection
            const dxPinch = thumbTip.x - indexTip.x;
            const dyPinch = thumbTip.y - indexTip.y;
            const dzPinch = thumbTip.z - indexTip.z;
            const pinchDistance = Math.sqrt(dxPinch*dxPinch + dyPinch*dyPinch + dzPinch*dzPinch);

            const isRightPinching = pinchDistance < config.pinchThreshold;

            if (isRightPinching) {
                if (!isPinching) {
                    isPinching = true;
                    pinchStartTime = performance.now();
                    virtualCursor.classList.add("clicking");
                } else {
                    if (!isDragging && (performance.now() - pinchStartTime > 250)) {
                        isDragging = true;
                        virtualCursor.className = "virtual-cursor dragging";
                        addLog("Gesture Action: Drag & Hold Initiated.", "action-msg");
                        playAudioTone(440, "sine", 0.05);
                    }
                }
            } else {
                if (isPinching) {
                    const holdDuration = performance.now() - pinchStartTime;
                    virtualCursor.className = "virtual-cursor";
                    if (holdDuration <= 250) {
                        triggerVirtualLeftClick(virtualCursorX, virtualCursorY);
                    } else {
                        addLog("Gesture Action: Drag Released.", "system-msg");
                    }
                    isPinching = false;
                    isDragging = false;
                }
            }

            drawOnSketchpad(virtualCursorX, virtualCursorY, isDragging);

            // D2. Right-Click detection (Thumb Tip 4 + Middle Tip 12 pinch)
            const dxRightPinch = thumbTip.x - middleTip.x;
            const dyRightPinch = thumbTip.y - middleTip.y;
            const dzRightPinch = thumbTip.z - middleTip.z;
            const rightPinchDistance = Math.sqrt(dxRightPinch*dxRightPinch + dyRightPinch*dyRightPinch + dzRightPinch*dzRightPinch);
            const isMiddlePinching = !isRightPinching && !isPinching && (rightPinchDistance < config.pinchThreshold);

            if (isMiddlePinching && !isRightClicking) {
                isRightClicking = true;
                triggerVirtualRightClick(virtualCursorX, virtualCursorY);
            } else if (!isMiddlePinching) {
                isRightClicking = false;
            }

            // E. Scroll / Zoom Check
            // We check Left Hand pinch to see if Bimanual Zoom is active
            let isLeftPinching = false;
            if (leftHand) {
                const leftIndexTip = leftHand[8];
                const leftThumbTip = leftHand[4];
                const dxLeftPinch = leftThumbTip.x - leftIndexTip.x;
                const dyLeftPinch = leftThumbTip.y - leftIndexTip.y;
                const dzLeftPinch = leftThumbTip.z - leftIndexTip.z;
                const leftPinchDist = Math.sqrt(dxLeftPinch*dxLeftPinch + dyLeftPinch*dyLeftPinch + dzLeftPinch*dzLeftPinch);
                isLeftPinching = leftPinchDist < config.pinchThreshold;
            }

            if (isLeftPinching && isRightPinching) {
                // Both hands are pinching: calculate Euclidean distance between Wrists (0)
                const dxWrists = rightHand[0].x - leftHand[0].x;
                const dyWrists = rightHand[0].y - leftHand[0].y;
                const wristDist = Math.sqrt(dxWrists*dxWrists + dyWrists*dyWrists);

                // Map wrist distance (0.2 to 0.6) to scale (0.8x to 1.5x)
                const minDistance = 0.2;
                const maxDistance = 0.6;
                let zoomFactor = 0.8 + ((wristDist - minDistance) / (maxDistance - minDistance)) * (1.5 - 0.8);
                zoomFactor = Math.max(0.8, Math.min(1.5, zoomFactor));

                // Apply zoom scaling transform to .sandbox-layout
                const sandboxLayout = document.querySelector(".sandbox-layout");
                if (sandboxLayout) {
                    sandboxLayout.style.transform = `scale(${zoomFactor})`;
                }

                // Update Zoom HUD
                const zoomHudVal = document.getElementById("zoom-hud-val");
                if (zoomHudVal) zoomHudVal.textContent = `${zoomFactor.toFixed(2)}x`;

                // Update Left Hand Zoom Telemetry
                const coordBarLeftZoom = document.getElementById("coord-bar-left-zoom");
                if (coordBarLeftZoom) {
                    const zoomPct = ((zoomFactor - 0.8) / 0.7) * 100;
                    coordBarLeftZoom.style.width = `${zoomPct}%`;
                }

                const valLeftCoords = document.getElementById("val-left-coords");
                if (valLeftCoords) {
                    const currentVolText = document.getElementById("volume-hud-val")?.textContent || "0%";
                    valLeftCoords.textContent = `Vol: ${currentVolText} | Zoom: ${zoomFactor.toFixed(2)}x`;
                }
            } else {
                // Normal Scroll check if not bimanual zooming
                const indexMCP = rightHand[5];
                const middleMCP = rightHand[9];
                const isIndexExtended = indexTip.y < indexMCP.y;
                const isMiddleExtended = middleTip.y < middleMCP.y;

                if (!isRightPinching && isIndexExtended && isMiddleExtended) {
                    const scrollDistance = Math.abs(indexTip.x - middleTip.x);
                    if (scrollDistance < 0.12) {
                        const scrollSpeedScaling = 280;
                        const scrollDeltaY = (indexTip.y - lastScrollY) * scrollSpeedScaling;
                        if (Math.abs(scrollDeltaY) > 2) {
                            triggerVirtualScroll(scrollDeltaY);
                        }
                    }
                }
            }
            lastScrollY = indexTip.y;
        }
    }

    // ----------------------------------------------------------------------
    // Virtual Left Click Event Trigger
    // ----------------------------------------------------------------------
    function triggerVirtualLeftClick(cx, cy) {
        addLog(`Gesture Action: Left Click (X: ${cx.toFixed(0)}, Y: ${cy.toFixed(0)})`, "action-msg");
        
        // Sound beep
        playAudioTone(659.25, "sine", 0.05); // E5 Pop Sound
        
        // Trigger ripple ring animation
        cursorRipple.classList.remove("trigger");
        void cursorRipple.offsetWidth; // Force Reflow layout calculation
        cursorRipple.classList.add("trigger");

        // Collision test against bubble targets
        checkBubbleCollision(cx, cy, true);

        // Simulate click targeting against toggles tiles inside workspace
        clickSandboxButtons(cx, cy);
    }

    function triggerVirtualRightClick(cx, cy) {
        addLog(`Gesture Action: Right Click (X: ${cx.toFixed(0)}, Y: ${cy.toFixed(0)})`, "action-msg");
        playAudioTone(493.88, "triangle", 0.06); // B4 crisp click

        cursorRipple.classList.remove("trigger");
        void cursorRipple.offsetWidth;
        cursorRipple.classList.add("trigger");
    }

    function clickSandboxButtons(cx, cy) {
        const desktopRect = sandboxArea.getBoundingClientRect();
        
        // Select interactive toggle tiles and sandbox action buttons
        const targets = [tileSound, tileLock, tilePause, btnClearSketch, btnResetGame].filter(Boolean);
        targets.forEach(target => {
            const rect = target.getBoundingClientRect();
            const relativeLeft = rect.left - desktopRect.left;
            const relativeTop = rect.top - desktopRect.top;

            const inX = cx >= relativeLeft && cx <= (relativeLeft + rect.width);
            const inY = cy >= relativeTop && cy <= (relativeTop + rect.height);

            if (inX && inY) {
                target.click();
            }
        });
    }

    // ----------------------------------------------------------------------
    // Virtual Scrolling Action Trigger
    // ----------------------------------------------------------------------
    function triggerVirtualScroll(deltaY) {
        if (config.isScrollLocked) return;

        // Scroll inside container
        scrollWrapper.scrollBy({
            top: deltaY,
            behavior: "auto"
        });
        
        if (Math.abs(deltaY) > 6) {
            addLog(`Gesture Action: Scrolling (${deltaY > 0 ? "Down" : "Up"})`, "system-msg");
            playAudioTone(1174.66, "sine", 0.02); // D6 short tick sound
        }
    }

    // ----------------------------------------------------------------------
    // Skeletal Rendering Canvas Overlay (Dynamic Overlay)
    // ----------------------------------------------------------------------
    function drawSkeletalOverlay(results, classifiedHands) {
        overlayCtx.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);

        // Render webcam video feed to background of canvas if enabled
        if (config.showCamera) {
            overlayCtx.save();
            // Mirror camera frame horizontally
            overlayCtx.translate(overlayCanvas.width, 0);
            overlayCtx.scale(-1, 1);
            overlayCtx.drawImage(results.image, 0, 0, overlayCanvas.width, overlayCanvas.height);
            overlayCtx.restore();
        } else {
            // Draw gradient background instead
            overlayCtx.fillStyle = "#020306";
            overlayCtx.fillRect(0, 0, overlayCanvas.width, overlayCanvas.height);
        }

        // Draw calibration boundary mapping box
        const boundaryPx = config.boundarySize * overlayCanvas.width;
        const offsetLeft = (overlayCanvas.width - boundaryPx) / 2;
        const offsetTop = (overlayCanvas.height - (config.boundarySize * overlayCanvas.height)) / 2;
        const boundaryPyY = config.boundarySize * overlayCanvas.height;

        overlayCtx.strokeStyle = "rgba(0, 242, 254, 0.25)";
        overlayCtx.lineWidth = 2;
        overlayCtx.setLineDash([6, 4]); // Dotted box
        overlayCtx.strokeRect(offsetLeft, offsetTop, boundaryPx, boundaryPyY);
        
        overlayCtx.fillStyle = "rgba(0, 242, 254, 0.03)";
        overlayCtx.fillRect(offsetLeft, offsetTop, boundaryPx, boundaryPyY);

        overlayCtx.fillStyle = "rgba(0, 242, 254, 0.4)";
        overlayCtx.font = "bold 9px Orbitron";
        overlayCtx.setLineDash([]); // Reset
        overlayCtx.fillText("ACTIVE BOUNDARY MAPPING REGION", offsetLeft + 8, offsetTop + 16);

        // Exit out if skeleton wireframes disabled or no landmarks
        if (!config.showSkeleton || !results.multiHandLandmarks || results.multiHandLandmarks.length === 0) {
            return;
        }

        // Outline connectivity mapping lists
        const connections = [
            // Thumb
            [0, 1], [1, 2], [2, 3], [3, 4],
            // Index
            [0, 5], [5, 6], [6, 7], [7, 8],
            // Middle
            [9, 10], [10, 11], [11, 12],
            // Ring
            [0, 13], [13, 14], [14, 15], [15, 16],
            // Pinky
            [0, 17], [17, 18], [18, 19], [19, 20],
            // Knuckle join lines
            [5, 9], [9, 13], [13, 17]
        ];

        for (let idx = 0; idx < results.multiHandLandmarks.length; idx++) {
            const hand = results.multiHandLandmarks[idx];
            // Match classified hand role so single hand always renders as physical Right (Cyan)
            const isLeftHand = classifiedHands && classifiedHands.leftHand === hand;

            const primaryColor = isLeftHand ? "#FF007F" : "#00F2FE";
            const glowColor = isLeftHand ? "rgba(255, 0, 127, 0.5)" : "rgba(0, 242, 254, 0.5)";
            const secondaryColor = isLeftHand ? "#7f00ff" : "#4facfe";

            // Draw connections lines
            overlayCtx.lineWidth = 3;
            overlayCtx.strokeStyle = primaryColor;
            overlayCtx.shadowColor = glowColor;
            overlayCtx.shadowBlur = 8;

            connections.forEach(conn => {
                const p1 = hand[conn[0]];
                const p2 = hand[conn[1]];

                overlayCtx.beginPath();
                overlayCtx.moveTo(p1.x * overlayCanvas.width, p1.y * overlayCanvas.height);
                overlayCtx.lineTo(p2.x * overlayCanvas.width, p2.y * overlayCanvas.height);
                overlayCtx.stroke();
            });

            // Draw joint node points
            overlayCtx.shadowBlur = 0; // Disable shadow for fast rendering
            for (let i = 0; i < hand.length; i++) {
                const node = hand[i];
                overlayCtx.beginPath();
                overlayCtx.arc(node.x * overlayCanvas.width, node.y * overlayCanvas.height, 4.5, 0, 2 * Math.PI);
                
                // Stylize key finger tip checkpoints
                if ([4, 8, 12, 16, 20].includes(i)) {
                    overlayCtx.fillStyle = "#ffffff";
                    overlayCtx.strokeStyle = primaryColor;
                    overlayCtx.lineWidth = 2.5;
                    overlayCtx.stroke();
                } else if (i === 0) {
                    overlayCtx.fillStyle = isLeftHand ? "#e91e63" : "#00F2FE"; // Reddish Pink or Cyan wrist
                } else {
                    overlayCtx.fillStyle = secondaryColor; // Joint core
                }
                overlayCtx.fill();
            }
        }
    }

    // ----------------------------------------------------------------------
    // MediaPipe Hand Detection Initialization & Camera Stream Launcher
    // ----------------------------------------------------------------------
    addLog("MediaPipe initialization triggered...", "system-msg");
    const handsEngine = new Hands({
        locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`
    });

    handsEngine.setOptions({
        maxNumHands: 2,
        modelComplexity: 1,
        minDetectionConfidence: 0.55,
        minTrackingConfidence: 0.55
    });

    handsEngine.onResults(onHandFrameResults);

    // Stream from integrated webcam feed
    addLog("Initializing local camera sensor pipeline...", "system-msg");
    const camera = new Camera(videoElement, {
        onFrame: async () => {
            await handsEngine.send({ image: videoElement });
        },
        width: 640,
        height: 480
    });

    camera.start()
        .then(() => {
            // Dismiss spinner loaders
            loaderBackdrop.style.display = "none";
            statusText.innerHTML = `<span class="status-dot connected"></span> Camera Active`;
            addLog("System Status: Webcam and computer vision online.", "action-msg");
        })
        .catch(err => {
            console.error("Camera startup failed: ", err);
            loaderBackdrop.innerHTML = `
                <i class="fa-solid fa-triangle-exclamation" style="color:var(--danger); font-size:42px;"></i>
                <p style="margin-top:15px; color:#f8fafc;">Camera Access Blocked</p>
                <span style="font-size:11px; color:#64748b; text-align:center; max-width:80%; margin-top:5px;">
                    Please check browser permissions and verify that your webcam is connected.
                </span>
            `;
            statusText.innerHTML = `<span class="status-dot disconnected"></span> Camera Denied`;
            addLog("Fatal Error: Webcam access denied or hardware locked.", "warning-msg");
        });
});
