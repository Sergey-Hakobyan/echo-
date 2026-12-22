import { useEffect, useRef } from "react";
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";

function grabPoint(hand) {
  return { x: (hand[4].x + hand[8].x + hand[12].x) / 3, y: (hand[4].y + hand[8].y + hand[12].y) / 3, z: (hand[4].z + hand[8].z + hand[12].z) / 3 };
}

export default function HandTracker({ onOpennessChange, onScroll, onError }) {
  const videoRef = useRef(null);
  useEffect(() => {
    let cancelled = false;
    let animationId;
    let stream;
    let landmarker;
    async function start() {
      try {
        const vision = await FilesetResolver.forVisionTasks(new URL("./wasm", document.baseURI).href);
        if (cancelled) return;
        landmarker = await HandLandmarker.createFromOptions(vision, {
          baseOptions: { modelAssetPath: new URL("./hand_landmarker.task", document.baseURI).href },
          runningMode: "VIDEO", numHands: 2,
        });
        if (cancelled) { landmarker.close(); return; }
        stream = await navigator.mediaDevices.getUserMedia({ video: true });
        if (cancelled) { stream.getTracks().forEach((track) => track.stop()); landmarker.close(); return; }
        const video = videoRef.current;
        video.srcObject = stream;
        await video.play();
        if (cancelled) return;
        let lastY;
        let lastVideoTime = -1;
        function detect() {
          if (cancelled) return;
          if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
            lastVideoTime = video.currentTime;
            const results = landmarker.detectForVideo(video, performance.now());
            if (results.landmarks.length === 2) {
              lastY = undefined;
              const a = grabPoint(results.landmarks[0]);
              const b = grabPoint(results.landmarks[1]);
              const distance = Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
              onOpennessChange(Math.max(0, Math.min(1, (distance - 0.25) / 0.55)));
            } else if (results.landmarks.length === 1 && onScroll) {
              const y = results.landmarks[0][9].y;
              if (lastY !== undefined) {
                const dy = y - lastY;
                if (Math.abs(dy) < 0.18 && Math.abs(dy) > 0.005) {
                  onScroll(-dy * 1700);
                  lastY = y;
                } else if (Math.abs(dy) >= 0.18) lastY = y;
              } else lastY = y;
            } else lastY = undefined;
          }
          animationId = requestAnimationFrame(detect);
        }
        detect();
      } catch (error) {
        if (!cancelled) { console.error("Camera / MediaPipe error:", error); onError?.(); }
      }
    }
    start();
    return () => { cancelled = true; cancelAnimationFrame(animationId); stream?.getTracks().forEach((track) => track.stop()); landmarker?.close(); };
  }, [onOpennessChange, onScroll, onError]);
  return <video ref={videoRef} autoPlay playsInline muted style={{ display: "none" }} />;
}
