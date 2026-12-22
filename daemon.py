# ==============================================================================
# Aegis Mouse Desktop Daemon - Native Windows OS Cursor Controller
# ==============================================================================
# Dependencies: pip install -r requirements.txt
# Press 'q' on the visual overlay window to terminate the script safely.
# ==============================================================================

import cv2
import mediapipe as mp
import pyautogui
import math
import time

# Keep PyAutoGUI fail-safe enabled: moving cursor to a screen corner aborts safely
pyautogui.FAILSAFE = True

class AegisMouseDaemon:
    def __init__(self):
        # 1. Initialize MediaPipe Hands pipeline
        self.mp_hands = mp.solutions.hands
        self.hands = self.mp_hands.Hands(
            max_num_hands=2,
            model_complexity=1,
            min_detection_confidence=0.6,
            min_tracking_confidence=0.6
        )
        self.mp_draw = mp.solutions.drawing_utils

        # Get actual screen dimensions for mouse injection
        self.screen_width, self.screen_height = pyautogui.size()
        print(f"[Aegis] Native screen resolution discovered: {self.screen_width}x{self.screen_height}")

        # 2. Calibration Parameters
        self.smoothing = 0.82       # Low-pass filter weight (0.0 to 0.99)
        self.pinch_threshold = 0.035 # Normalized distance threshold for finger click mapping
        self.active_box_pct = 0.60  # Percentage of center viewport mapped to screen resolution
        self.scroll_scaling = 8     # Scroll sensitivity multiplier
        
        # 3. Filter Coordinate States (EMA Low-Pass)
        self.smooth_x = self.screen_width / 2
        self.smooth_y = self.screen_height / 2
        self.last_raw_x = 0.5
        self.last_raw_y = 0.5
        self.vel_x = 0
        self.vel_y = 0

        # 4. Gesture Tracking states
        self.is_pinched = False
        self.is_right_pinched = False
        self.pinch_start_time = 0
        self.is_dragging = False
        self.last_scroll_y = 0.5

        # 5. Dual hand & Standby states
        self.is_paused = False
        self.last_left_fist_state = False
        self.last_right_fist_state = False
        self.last_volume = None

    def check_fist(self, hand_landmarks):
        """
        Calculates average 2D distance from fingertips (8, 12, 16, 20) to wrist (0).
        If below 0.22, the hand is classified as a curled fist.
        """
        wrist = hand_landmarks.landmark[0]
        total_dist = 0
        for idx in [8, 12, 16, 20]:
            tip = hand_landmarks.landmark[idx]
            dx = tip.x - wrist.x
            dy = tip.y - wrist.y
            total_dist += math.sqrt(dx*dx + dy*dy)
        avg_dist = total_dist / 4
        return avg_dist < 0.22

    def apply_adaptive_filter(self, raw_x, raw_y, dt):
        """
        Calculates hand velocity and adjusts smoothing factor on-the-fly.
        High speeds lower the filter strength (instant tracking); low speeds smooth jitter.
        """
        # Calculate raw speed
        vx = (raw_x - self.last_raw_x) / dt
        vy = (raw_y - self.last_raw_y) / dt
        self.last_raw_x = raw_x
        self.last_raw_y = raw_y

        # Smooth velocity
        self.vel_x = 0.6 * vx + 0.4 * self.vel_x
        self.vel_y = 0.6 * vy + 0.4 * self.vel_y
        speed = math.sqrt(self.vel_x**2 + self.vel_y**2)

        # Compute adaptive alpha
        min_alpha = 1 - self.smoothing
        alpha = min(1.0, min_alpha + (speed * 4.0 * (1 - self.smoothing)))

        # Linear interpolation
        self.smooth_x = alpha * raw_x + (1 - alpha) * self.smooth_x
        self.smooth_y = alpha * raw_y + (1 - alpha) * self.smooth_y
        return self.smooth_x, self.smooth_y

    def run(self):
        # Initialize video sensor grabber
        cap = cv2.VideoCapture(0, cv2.CAP_DSHOW) # Fast startup on Windows DirectShow
        if not cap.isOpened():
            print("[Error] Failed to bind local camera channel. Verify that your camera is connected and free.")
            return

        cap.set(cv2.CAP_PROP_FRAME_WIDTH, 640)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 480)
        
        print("[Aegis] Camera connection succeeded. System is online.")
        print("[Aegis] Press 'q' on the camera display overlay to shutdown daemon.")

        last_time = time.time()

        try:
            while cap.isOpened():
                success, frame = cap.read()
                if not success:
                    print("[Warning] Blank frame intercepted from camera sensor. Retrying...")
                    continue

                current_time = time.time()
                dt = max(0.001, current_time - last_time)
                last_time = current_time

                # Mirror frame horizontally so movements feel natural
                frame = cv2.flip(frame, 1)
                h, w, c = frame.shape

                # Convert BGR frame to RGB for MediaPipe models
                rgb_frame = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                results = self.hands.process(rgb_frame)

                # Draw the Active Bounding Box boundary frame in green
                margin_x = int(w * (1 - self.active_box_pct) / 2)
                margin_y = int(h * (1 - self.active_box_pct) / 2)
                cv2.rectangle(
                    frame, 
                    (margin_x, margin_y), 
                    (w - margin_x, h - margin_y), 
                    (254, 242, 0), # Electric Cyan (BGR)
                    2, 
                    lineType=cv2.LINE_AA
                )
                cv2.putText(
                    frame, 
                    "ACTIVE BOUNDARY REGION", 
                    (margin_x + 10, margin_y - 10), 
                    cv2.FONT_HERSHEY_SIMPLEX, 
                    0.45, 
                    (254, 242, 0), 
                    1, 
                    cv2.LINE_AA
                )

                # Draw HUD status text if paused
                if self.is_paused:
                    overlay = frame.copy()
                    cv2.rectangle(overlay, (0, 0), (w, h), (10, 10, 20), -1)
                    cv2.addWeighted(overlay, 0.75, frame, 0.25, 0, frame)
                    cv2.putText(
                        frame, 
                        "AEGIS MOUSE - ENGINE STANDBY", 
                        (80, int(h / 2) - 20), 
                        cv2.FONT_HERSHEY_SIMPLEX, 
                        0.65, 
                        (127, 0, 255), # Neon Magenta
                        2, 
                        cv2.LINE_AA
                    )
                    cv2.putText(
                        frame, 
                        "Fist to Resume Control", 
                        (150, int(h / 2) + 20), 
                        cv2.FONT_HERSHEY_SIMPLEX, 
                        0.55, 
                        (254, 242, 0), # Electric Cyan
                        1, 
                        cv2.LINE_AA
                    )

                if results.multi_hand_landmarks and results.multi_handedness:
                    right_hand = None
                    left_hand = None
                    num_hands = len(results.multi_hand_landmarks)

                    if num_hands == 1:
                        # Single hand fallback: always treat as physical Right hand (Dominant pointer)
                        right_hand = results.multi_hand_landmarks[0]
                    elif num_hands >= 2:
                        # Find anatomical Left (physical Right) and anatomical Right (physical Left)
                        for i in range(min(2, num_hands)):
                            label = results.multi_handedness[i].classification[0].label
                            if label == "Left":
                                right_hand = results.multi_hand_landmarks[i]
                            elif label == "Right":
                                left_hand = results.multi_hand_landmarks[i]

                        # Robust fallback: if both hands got classified as the same label
                        if right_hand is None and left_hand is not None:
                            for i in range(min(2, num_hands)):
                                if results.multi_hand_landmarks[i] is not left_hand:
                                    right_hand = results.multi_hand_landmarks[i]
                                    break
                        elif left_hand is None and right_hand is not None:
                            for i in range(min(2, num_hands)):
                                if results.multi_hand_landmarks[i] is not right_hand:
                                    left_hand = results.multi_hand_landmarks[i]
                                    break
                        elif right_hand is None and left_hand is None:
                            right_hand = results.multi_hand_landmarks[0]
                            left_hand = results.multi_hand_landmarks[1]

                    # Ensure right_hand (physical Right) is to the right of left_hand (physical Left) in flipped frame
                    if right_hand and left_hand:
                        if right_hand.landmark[0].x < left_hand.landmark[0].x:
                            right_hand, left_hand = left_hand, right_hand

                    # Fist Pause Toggling logic
                    is_left_fist = False
                    is_right_fist = False
                    if left_hand:
                        is_left_fist = self.check_fist(left_hand)
                    if right_hand:
                        is_right_fist = self.check_fist(right_hand)

                    # Check for standby toggles
                    if left_hand:
                        if is_left_fist and not self.last_left_fist_state:
                            self.is_paused = not self.is_paused
                            print(f"[Aegis] Standby Pause toggled via Left Hand Fist. Pause State: {self.is_paused}")
                            if self.is_paused:
                                if self.is_dragging:
                                    pyautogui.mouseUp(button='left')
                                    self.is_dragging = False
                                self.is_pinched = False
                                self.is_right_pinched = False
                                self.last_volume = None
                        self.last_left_fist_state = is_left_fist
                        self.last_right_fist_state = False
                    elif right_hand:
                        # Single hand fallback: use right hand fist
                        if is_right_fist and not self.last_right_fist_state:
                            self.is_paused = not self.is_paused
                            print(f"[Aegis] Standby Pause toggled via Single Hand Fist. Pause State: {self.is_paused}")
                            if self.is_paused:
                                if self.is_dragging:
                                    pyautogui.mouseUp(button='left')
                                    self.is_dragging = False
                                self.is_pinched = False
                                self.is_right_pinched = False
                                self.last_volume = None
                        self.last_right_fist_state = is_right_fist
                        self.last_left_fist_state = False

                    # Draw skeletal overlays
                    if right_hand:
                        self.mp_draw.draw_landmarks(
                            frame, 
                            right_hand, 
                            self.mp_hands.HAND_CONNECTIONS,
                            self.mp_draw.DrawingSpec(color=(254, 242, 0), thickness=2, circle_radius=2), # Electric Cyan (BGR)
                            self.mp_draw.DrawingSpec(color=(254, 242, 0), thickness=2)
                        )
                    if left_hand:
                        self.mp_draw.draw_landmarks(
                            frame, 
                            left_hand, 
                            self.mp_hands.HAND_CONNECTIONS,
                            self.mp_draw.DrawingSpec(color=(127, 0, 255), thickness=2, circle_radius=2), # Neon Magenta (BGR)
                            self.mp_draw.DrawingSpec(color=(127, 0, 255), thickness=2)
                        )

                    # Process hand gestures ONLY if system is not paused
                    if not self.is_paused:
                        # A. Process Left Hand features (Volume control)
                        if left_hand:
                            left_wrist = left_hand.landmark[0]
                            # Map leftWrist.y between 0.8 (bottom, 0%) and 0.3 (top, 100%)
                            vol = int(((0.8 - left_wrist.y) / 0.5) * 100)
                            vol = max(0, min(100, vol))

                            if self.last_volume is None:
                                self.last_volume = vol
                                print(f"[Aegis] Left Hand volume tracker initialized at {vol}%")
                            else:
                                diff = vol - self.last_volume
                                if abs(diff) >= 4:
                                    presses = int(abs(diff) / 2)
                                    if presses > 0:
                                        if diff > 0:
                                            pyautogui.press('volumeup', presses=presses)
                                            print(f"[Aegis] Native Volume UP by {presses} steps ({self.last_volume}% -> {vol}%)")
                                        else:
                                            pyautogui.press('volumedown', presses=presses)
                                            print(f"[Aegis] Native Volume DOWN by {presses} steps ({self.last_volume}% -> {vol}%)")
                                        self.last_volume = vol

                        # B. Process Right Hand features (Pointer cursor tracking, clicks, drag, scroll)
                        if right_hand:
                            # Extract critical coordinates
                            index_tip = right_hand.landmark[8]
                            thumb_tip = right_hand.landmark[4]
                            middle_tip = right_hand.landmark[12]

                            # Bounding box coordinates mapping
                            norm_x = (index_tip.x - (1 - self.active_box_pct) / 2) / self.active_box_pct
                            norm_y = (index_tip.y - (1 - self.active_box_pct) / 2) / self.active_box_pct

                            norm_x = max(0.0, min(1.0, norm_x))
                            norm_y = max(0.0, min(1.0, norm_y))

                            # Smooth coordinates using adaptive low-pass filter
                            sm_x, sm_y = self.apply_adaptive_filter(norm_x, norm_y, dt)

                            # Map coordinates directly to system mouse coordinates
                            screen_x = int(sm_x * self.screen_width)
                            screen_y = int(sm_y * self.screen_height)

                            # Update cursor placement
                            pyautogui.moveTo(screen_x, screen_y)

                            # Detect Pinch Gesture (Thumb tip to Index tip distance)
                            pinch_dist = math.sqrt(
                                (thumb_tip.x - index_tip.x)**2 + 
                                (thumb_tip.y - index_tip.y)**2 + 
                                (thumb_tip.z - index_tip.z)**2
                            )

                            if pinch_dist < self.pinch_threshold:
                                if not self.is_pinched:
                                    self.is_pinched = True
                                    self.pinch_start_time = time.time()
                                else:
                                    # Hold drag detection
                                    if not self.is_dragging and (time.time() - self.pinch_start_time > 0.25):
                                        pyautogui.mouseDown(button='left')
                                        self.is_dragging = True
                                        print("[Aegis] Native Left Drag Initiated")
                            else:
                                if self.is_pinched:
                                    hold_time = time.time() - self.pinch_start_time
                                    if self.is_dragging:
                                        pyautogui.mouseUp(button='left')
                                        self.is_dragging = False
                                        print("[Aegis] Native Drag Released")
                                    else:
                                        # Quick click trigger
                                        pyautogui.click()
                                        print("[Aegis] Native Left Click Executed")
                                    self.is_pinched = False

                            # Right-Click Gesture Detection (Thumb tip 4 to Middle tip 12 pinch)
                            right_pinch_dist = math.sqrt(
                                (thumb_tip.x - middle_tip.x)**2 +
                                (thumb_tip.y - middle_tip.y)**2 +
                                (thumb_tip.z - middle_tip.z)**2
                            )
                            if not self.is_pinched and not self.is_dragging and right_pinch_dist < self.pinch_threshold:
                                if not self.is_right_pinched:
                                    self.is_right_pinched = True
                                    pyautogui.rightClick()
                                    print("[Aegis] Native Right Click Executed")
                            else:
                                self.is_right_pinched = False

                            # Scroll Gesture Detection
                            is_index_extended = index_tip.y < right_hand.landmark[5].y
                            is_middle_extended = middle_tip.y < right_hand.landmark[9].y

                            if not self.is_pinched and is_index_extended and is_middle_extended:
                                scroll_dist = abs(index_tip.x - middle_tip.x)
                                if scroll_dist < 0.12:
                                    scroll_dy = (index_tip.y - self.last_scroll_y) * self.scroll_scaling
                                    if abs(scroll_dy) > 0.05:
                                        scroll_ticks = int(-scroll_dy * 15)
                                        pyautogui.scroll(scroll_ticks)
                            self.last_scroll_y = index_tip.y
                else:
                    self.last_left_fist_state = False
                    self.last_right_fist_state = False

                # Render camera feedback frame
                cv2.imshow("Aegis Mouse Skeletal Overlay", frame)

                # Press 'q' to break loop
                if cv2.waitKey(5) & 0xFF == ord('q'):
                    break
        except pyautogui.FailSafeException:
            print("[Aegis] PyAutoGUI fail-safe triggered (cursor hit screen corner). Shutting down safely.")
        except KeyboardInterrupt:
            print("[Aegis] Interrupted by user. Shutting down safely.")
        finally:
            if self.is_dragging:
                try:
                    pyautogui.mouseUp(button='left')
                except Exception:
                    pass
            # Terminate windows and free sensors
            cap.release()
            cv2.destroyAllWindows()
            print("[Aegis] Daemon safely disconnected. Desktop control offline.")

if __name__ == "__main__":
    daemon = AegisMouseDaemon()
    daemon.run()
