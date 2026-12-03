import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { homedir, networkInterfaces } from "node:os";
import path from "node:path";
import type {
  EnrollmentRequestInput,
  FaceGateProfile,
  PendingEnrollmentRequest,
} from "@workspace/api-zod";
import { logger } from "./logger";

const DATA_DIR = path.resolve(
  process.env.FACE_GATE_DATA_DIR ?? path.join(homedir(), ".face-gate"),
);
const REQUESTS_DIR = path.join(DATA_DIR, "requests");
const PROFILES_DIR = path.join(DATA_DIR, "profiles");
const STORE_FILE = path.join(DATA_DIR, "store.json");
const REQUEST_LIFETIME_MS = 6 * 60 * 60 * 1000;
export const MATCH_THRESHOLD = 0.42;
const AMBIGUITY_MARGIN = 0.055;

export function isLocalModeEnabled(): boolean {
  return (
    process.env.FACE_GATE_MODE === "local" &&
    !process.env.REPL_ID &&
    !process.env.REPLIT_DEV_DOMAIN &&
    !process.env.REPLIT_DOMAINS
  );
}

interface StoredCapture {
  descriptor: number[];
  filename: string;
}

interface StoredRequest {
  id: string;
  name: string;
  submittedAt: string;
  expiresAt: string;
  captures: StoredCapture[];
}

interface StoredProfile {
  id: string;
  name: string;
  createdAt: string;
  photoFile: string;
  descriptors: number[][];
}

interface StoreData {
  requests: StoredRequest[];
  profiles: StoredProfile[];
}

let cachedStore: StoreData | undefined;
let operationTail: Promise<void> = Promise.resolve();

function serialize<T>(operation: () => Promise<T>): Promise<T> {
  const result = operationTail.then(operation, operation);
  operationTail = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function ensureDirectories(): Promise<void> {
  await mkdir(DATA_DIR, { recursive: true, mode: 0o700 });
  await mkdir(REQUESTS_DIR, { recursive: true, mode: 0o700 });
  await mkdir(PROFILES_DIR, { recursive: true, mode: 0o700 });
}

async function loadStore(): Promise<StoreData> {
  if (cachedStore) return cachedStore;

  await ensureDirectories();
  try {
    const raw = await readFile(STORE_FILE, "utf8");
    const parsed: unknown = JSON.parse(raw);
    if (
      parsed === null ||
      typeof parsed !== "object" ||
      !Array.isArray((parsed as StoreData).profiles) ||
      !Array.isArray((parsed as StoreData).requests)
    ) {
      throw new Error("The local Face Gate data file has an invalid shape.");
    }
    cachedStore = parsed as StoreData;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    cachedStore = { profiles: [], requests: [] };
    await saveStore(cachedStore);
  }
  return cachedStore;
}

async function saveStore(store: StoreData): Promise<void> {
  await ensureDirectories();
  const tempFile = `${STORE_FILE}.${randomUUID()}.tmp`;
  await writeFile(tempFile, JSON.stringify(store), { mode: 0o600 });
  await rename(tempFile, STORE_FILE);
}

function requestDirectory(requestId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(requestId)) {
    throw new Error("Invalid enrollment request identifier.");
  }
  return path.join(REQUESTS_DIR, requestId);
}

function profileImagePath(profile: StoredProfile): string {
  const filename = path.basename(profile.photoFile);
  if (filename !== profile.photoFile) {
    throw new Error("Invalid local profile photo path.");
  }
  return path.join(PROFILES_DIR, filename);
}

function jpegDataUrlToBuffer(imageData: string): Buffer {
  const match = /^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/.exec(imageData);
  if (!match) throw new Error("Enrollment captures must be JPEG camera images.");
  const image = Buffer.from(match[1], "base64");
  if (
    image.length < 4 ||
    image.length > 1_875_000 ||
    image[0] !== 0xff ||
    image[1] !== 0xd8
  ) {
    throw new Error("An enrollment capture is not a valid JPEG image.");
  }
  return image;
}

async function removeExpiredRequests(store: StoreData): Promise<boolean> {
  const now = Date.now();
  const expired = store.requests.filter(
    (request) => Date.parse(request.expiresAt) <= now,
  );
  if (expired.length === 0) return false;

  const expiredIds = new Set(expired.map((request) => request.id));
  store.requests = store.requests.filter(
    (request) => !expiredIds.has(request.id),
  );
  await Promise.all(
    expired.map((request) =>
      rm(requestDirectory(request.id), { recursive: true, force: true }),
    ),
  );
  return true;
}

async function readWithExpiry<T>(
  operation: (store: StoreData) => Promise<T> | T,
): Promise<T> {
  return serialize(async () => {
    const store = await loadStore();
    if (await removeExpiredRequests(store)) await saveStore(store);
    return operation(store);
  });
}

async function updateStore<T>(
  operation: (store: StoreData) => Promise<T>,
): Promise<T> {
  return serialize(async () => {
    const store = await loadStore();
    await removeExpiredRequests(store);
    const result = await operation(store);
    await saveStore(store);
    return result;
  });
}

function publicProfile(profile: StoredProfile): FaceGateProfile {
  return {
    id: profile.id,
    name: profile.name,
    createdAt: new Date(profile.createdAt),
    photoUrl: `/api/face-gate/profiles/${profile.id}/photo`,
    templateCount: profile.descriptors.length,
  };
}

function publicRequest(request: StoredRequest): PendingEnrollmentRequest {
  return {
    id: request.id,
    name: request.name,
    submittedAt: new Date(request.submittedAt),
    expiresAt: new Date(request.expiresAt),
    captures: request.captures.map((_capture, index) => ({
      index,
      imageUrl: `/api/face-gate/admin/enrollment-requests/${request.id}/captures/${index}`,
    })),
  };
}

export async function listProfiles(): Promise<FaceGateProfile[]> {
  return readWithExpiry((store) =>
    store.profiles.map(publicProfile).sort((a, b) => a.name.localeCompare(b.name)),
  );
}

export async function listPendingRequests(): Promise<PendingEnrollmentRequest[]> {
  return readWithExpiry((store) =>
    store.requests
      .map(publicRequest)
      .sort((a, b) => a.submittedAt.getTime() - b.submittedAt.getTime()),
  );
}

export async function createPendingRequest(
  input: EnrollmentRequestInput,
): Promise<{ requestId: string; submittedAt: Date; expiresAt: Date }> {
  return updateStore(async (store) => {
    const id = randomUUID();
    const submittedAt = new Date();
    const expiresAt = new Date(submittedAt.getTime() + REQUEST_LIFETIME_MS);
    const directory = requestDirectory(id);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const captures: StoredCapture[] = [];

    try {
      for (const [index, capture] of input.captures.entries()) {
        const filename = `capture-${index}.jpg`;
        await writeFile(
          path.join(directory, filename),
          jpegDataUrlToBuffer(capture.imageData),
          { mode: 0o600, flag: "wx" },
        );
        captures.push({
          descriptor: capture.descriptor,
          filename,
        });
      }
    } catch (error) {
      await rm(directory, { recursive: true, force: true });
      throw error;
    }

    store.requests.push({
      id,
      name: input.name.trim(),
      submittedAt: submittedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
      captures,
    });

    return { requestId: id, submittedAt, expiresAt };
  });
}

export async function countPendingRequests(): Promise<number> {
  return readWithExpiry((store) => store.requests.length);
}

export async function getPendingCapture(
  requestId: string,
  captureIndex: number,
): Promise<Buffer | null> {
  return readWithExpiry(async (store) => {
    const request = store.requests.find((item) => item.id === requestId);
    const capture = request?.captures[captureIndex];
    if (!request || !capture) return null;
    return readFile(path.join(requestDirectory(requestId), capture.filename));
  });
}

export async function getProfilePhoto(profileId: string): Promise<Buffer | null> {
  return readWithExpiry(async (store) => {
    const profile = store.profiles.find((item) => item.id === profileId);
    if (!profile) return null;
    return readFile(profileImagePath(profile));
  });
}

export async function approvePendingRequest(
  requestId: string,
  selectedCaptureIndex: number,
): Promise<FaceGateProfile | null> {
  return updateStore(async (store) => {
    const requestIndex = store.requests.findIndex(
      (request) => request.id === requestId,
    );
    if (requestIndex < 0) return null;

    const request = store.requests[requestIndex];
    const selectedCapture = request.captures[selectedCaptureIndex];
    if (!selectedCapture) return null;

    const profileId = randomUUID();
    const photoFile = `${profileId}.jpg`;
    const sourcePath = path.join(
      requestDirectory(requestId),
      selectedCapture.filename,
    );
    const destinationPath = path.join(PROFILES_DIR, photoFile);
    const photo = await readFile(sourcePath);
    await writeFile(destinationPath, photo, { mode: 0o600, flag: "wx" });

    const profile: StoredProfile = {
      id: profileId,
      name: request.name,
      createdAt: new Date().toISOString(),
      photoFile,
      descriptors: request.captures.map((capture) => capture.descriptor),
    };
    store.profiles.push(profile);
    store.requests.splice(requestIndex, 1);

    try {
      await saveStore(store);
    } catch (error) {
      await rm(destinationPath, { force: true });
      store.profiles.pop();
      store.requests.splice(requestIndex, 0, request);
      throw error;
    }

    await rm(requestDirectory(requestId), { recursive: true, force: true });
    return publicProfile(profile);
  });
}

export async function rejectPendingRequest(requestId: string): Promise<boolean> {
  return updateStore(async (store) => {
    const index = store.requests.findIndex((request) => request.id === requestId);
    if (index < 0) return false;
    store.requests.splice(index, 1);
    await rm(requestDirectory(requestId), { recursive: true, force: true });
    return true;
  });
}

export async function matchDescriptor(
  descriptor: number[],
): Promise<{
  profile: FaceGateProfile | null;
  distance: number | null;
}> {
  return readWithExpiry((store) => {
    const ranked = store.profiles
      .map((profile) => {
        const distance = Math.min(
          ...profile.descriptors.map((enrolled) =>
            Math.sqrt(
              enrolled.reduce((sum, value, index) => {
                const difference = value - descriptor[index];
                return sum + difference * difference;
              }, 0),
            ),
          ),
        );
        return { profile, distance };
      })
      .sort((left, right) => left.distance - right.distance);

    const best = ranked[0];
    const next = ranked[1];
    if (
      !best ||
      best.distance > MATCH_THRESHOLD ||
      (next !== undefined && next.distance - best.distance < AMBIGUITY_MARGIN)
    ) {
      return { profile: null, distance: best?.distance ?? null };
    }
    return { profile: publicProfile(best.profile), distance: best.distance };
  });
}

export async function purgeExpiredRequests(): Promise<void> {
  await readWithExpiry(() => undefined);
}

export function startExpirationCleanup(): void {
  if (!isLocalModeEnabled()) return;
  const timer = setInterval(() => {
    void purgeExpiredRequests().catch((error: unknown) => {
      logger.error({ err: error }, "Could not remove expired enrollment data");
    });
  }, 60_000);
  timer.unref();
}

export function getPrivateLanAddresses(): string[] {
  const privateIPv4 = (address: string): boolean => {
    const octets = address.split(".").map(Number);
    if (octets.length !== 4 || octets.some((octet) => octet < 0 || octet > 255)) {
      return false;
    }
    return (
      octets[0] === 10 ||
      (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
      (octets[0] === 192 && octets[1] === 168)
    );
  };

  return [
    ...new Set(
      Object.values(networkInterfaces())
        .flatMap((items) => items ?? [])
        .filter(
          (item) =>
            !item.internal &&
            item.family === "IPv4" &&
            privateIPv4(item.address),
        )
        .map((item) => item.address),
    ),
  ];
}

