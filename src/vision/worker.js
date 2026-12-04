/* global self, URL */
// Served directly as a classic worker. The pinned WASM loader uses importScripts.
let detector, body;
let epoch;
self.onmessage = async ({ data }) => {
  try {
    if (data.kind === 'init') {
      epoch = data.epoch;
      const { FilesetResolver, HandLandmarker, PoseLandmarker } = await import('./vision_bundle.mjs');
      const files = await FilesetResolver.forVisionTasks(new URL('./wasm', self.location.href).href);
      detector = await HandLandmarker.createFromOptions(files, {
        baseOptions: {
          modelAssetPath: new URL('./hand_landmarker.task', self.location.href).href,
          delegate: 'CPU',
        },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
      body = await PoseLandmarker.createFromOptions(files, {
        baseOptions: { modelAssetPath: new URL('./pose_landmarker_lite.task', self.location.href).href, delegate: 'CPU' },
        runningMode: 'VIDEO', numPoses: 1, outputSegmentationMasks: false,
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
        // Both measurements refer to the same exposure in unmirrored camera coordinates.
        let leftShoulder = null;
        body.detectForVideo(data.frame, data.timestamp, (pose) => {
          const point = pose.landmarks[0]?.[11];
          if (point && point.visibility >= 0.5 && point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1)
            leftShoulder = { x: point.x, y: point.y };
        });
        self.postMessage({ kind: 'result', epoch, seq: data.seq, timestamp: data.timestamp, hands, leftShoulder });
      } finally {
        data.frame.close();
      }
    }
  } catch (error) {
    self.postMessage({ kind: 'fault', epoch, message: String(error) });
  }
};
