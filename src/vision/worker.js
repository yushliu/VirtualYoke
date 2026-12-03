/* global self, URL */
// Served directly as a classic worker. The pinned WASM loader uses importScripts.
let detector;
let epoch;
self.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init') {
      epoch = data.epoch;
      const { FilesetResolver, HandLandmarker } = await import('./vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(new URL('./wasm', self.location.href).href);
      detector = await HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: new URL('./hand_landmarker.task', self.location.href).href,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.6,
      });
      self.postMessage({ kind: 'ready', epoch });
      return;
    }
    if (data.kind === 'frame') {
      try {
        if (data.epoch !== epoch) return;
        const result = detector.detectForVideo(data.frame, data.timestamp);
        const hands = result.landmarks.map((points, i) => ({
          points,
          world: result.worldLandmarks[i],
          label: result.handedness[i]?.[0]?.categoryName,
          score: result.handedness[i]?.[0]?.score,
        }));
        self.postMessage({ kind: 'result', epoch, seq: data.seq, timestamp: data.timestamp, hands });
      } finally {
        data.frame.close();
      }
    }
  } catch (error) {
    self.postMessage({ kind: 'fault', epoch, message: String(error) });
  }
};
