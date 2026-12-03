import { copyFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const artifactDir = path.resolve(scriptDir, "..");
const sourceDir = path.join(
  artifactDir,
  "node_modules",
  "@vladmandic",
  "face-api",
  "model",
);
const destinationDir = path.join(artifactDir, "public", "models");
const files = [
  "tiny_face_detector_model-weights_manifest.json",
  "tiny_face_detector_model.bin",
  "face_landmark_68_model-weights_manifest.json",
  "face_landmark_68_model.bin",
  "face_recognition_model-weights_manifest.json",
  "face_recognition_model.bin",
];

await mkdir(destinationDir, { recursive: true });
for (const file of files) {
  await copyFile(path.join(sourceDir, file), path.join(destinationDir, file));
}
