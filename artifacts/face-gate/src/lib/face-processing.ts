type FaceApi = typeof import('@vladmandic/face-api');

let modelsPromise: Promise<FaceApi> | null = null;

function modelRoot() {
  const base = new URL(import.meta.env.BASE_URL, window.location.origin);
  return new URL('models/', base).toString();
}

async function loadModels() {
  if (!modelsPromise) {
    modelsPromise = import('@vladmandic/face-api')
      .then(async (faceapi) => {
        await Promise.all([
          faceapi.nets.tinyFaceDetector.loadFromUri(modelRoot()),
          faceapi.nets.faceLandmark68Net.loadFromUri(modelRoot()),
          faceapi.nets.faceRecognitionNet.loadFromUri(modelRoot()),
        ]);
        return faceapi;
      })
      .catch((error: unknown) => {
        modelsPromise = null;
        throw new Error(
          `On-device face models could not be loaded. Run the frontend build again to copy the local model files, then reload. No image or descriptor was sent. ${error instanceof Error ? error.message : ''}`,
        );
      });
  }
  return modelsPromise;
}

export async function extractSingleFaceDescriptor(canvas: HTMLCanvasElement): Promise<number[]> {
  const faceapi = await loadModels();
  const detections = await faceapi
    .detectAllFaces(canvas, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.52 }))
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) {
    throw new Error('No face found. Center one face in the frame, improve the light, and try again.');
  }
  if (detections.length > 1) {
    throw new Error('More than one face found. Make sure only one person is in the frame, then try again.');
  }

  const face = detections[0];
  if (face.detection.score < 0.64) {
    throw new Error('The face is not clear enough to compare. Improve the light and try again.');
  }
  if (face.detection.box.width < 64 || face.detection.box.height < 64) {
    throw new Error('Move closer so the face is large enough for a careful comparison.');
  }

  const descriptor = Array.from(face.descriptor);
  if (descriptor.length !== 128 || descriptor.some((value) => !Number.isFinite(value))) {
    throw new Error('The face model returned an unusable descriptor. Please retake the image.');
  }
  return descriptor;
}

export function captureStill(video: HTMLVideoElement): { canvas: HTMLCanvasElement; imageData: string } {
  if (video.videoWidth < 1 || video.videoHeight < 1) {
    throw new Error('The camera is not ready yet. Wait for the preview, then capture.');
  }
  const canvas = document.createElement('canvas');
  const scale = Math.min(1, 1280 / video.videoWidth);
  canvas.width = Math.round(video.videoWidth * scale);
  canvas.height = Math.round(video.videoHeight * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('This browser could not prepare a still image. Try another browser.');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return { canvas, imageData: canvas.toDataURL('image/jpeg', 0.86) };
}
