import {
  ApproveEnrollmentRequestBody,
  ApproveEnrollmentRequestParams,
  ApproveEnrollmentRequestResponse,
  CreateEnrollmentRequestBody,
  CreateEnrollmentRequestResponse,
  GetFaceGateAdminOverviewResponse,
  GetFaceGateProfilePhotoParams,
  GetFaceGateRuntimeResponse,
  GetPendingEnrollmentCaptureParams,
  IdentifyFaceGatePersonBody,
  IdentifyFaceGatePersonResponse,
  ListFaceGateProfilesResponse,
  ListPendingEnrollmentRequestsResponse,
  RejectEnrollmentRequestParams,
  RejectEnrollmentRequestResponse,
} from "@workspace/api-zod";
import { Router, type IRouter, type Request, type Response } from "express";
import {
  approvePendingRequest,
  countPendingRequests,
  createPendingRequest,
  getPendingCapture,
  getPrivateLanAddresses,
  getProfilePhoto,
  isLocalModeEnabled,
  listPendingRequests,
  listProfiles,
  MATCH_THRESHOLD,
  matchDescriptor,
  rejectPendingRequest,
} from "../lib/face-gate-store";

const router: IRouter = Router();
const LOCAL_MODE = isLocalModeEnabled();

function isLoopback(address: string | undefined): boolean {
  return (
    address === "::1" ||
    address === "127.0.0.1" ||
    address?.startsWith("::ffff:127.") === true
  );
}

function isLocalhost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  return host === "localhost" || host === "127.0.0.1" || host === "::1";
}

function isPrivateLanClient(req: Request): boolean {
  const remoteAddress = req.socket.remoteAddress;
  if (isLoopback(remoteAddress)) return true;
  const address = remoteAddress?.startsWith("::ffff:")
    ? remoteAddress.slice("::ffff:".length)
    : remoteAddress;
  if (!address) return false;
  const octets = address.split(".").map(Number);
  if (
    octets.length !== 4 ||
    octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)
  ) {
    return false;
  }
  return (
    octets[0] === 10 ||
    (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) ||
    (octets[0] === 192 && octets[1] === 168)
  );
}

function isAdminRequest(req: Request): boolean {
  if (!LOCAL_MODE || !isLoopback(req.socket.remoteAddress) || !isLocalhost(req.hostname)) {
    return false;
  }

  const origin = req.get("origin");
  if (!origin) return true;
  try {
    return isLocalhost(new URL(origin).hostname);
  } catch {
    return false;
  }
}

function denyLocalOnly(res: Response): void {
  res.status(403).json({
    error: "This feature is available only when Face Gate runs locally on the trusted laptop.",
  });
}

function publicRuntime(req: Request) {
  const secureOrLocalhost = req.secure || isLocalhost(req.hostname);
  const port = process.env.PORT ?? "8080";
  const scanUrls =
    LOCAL_MODE && req.secure
      ? getPrivateLanAddresses().map(
          (address) => `https://${address}:${port}/`,
        )
      : [];

  return GetFaceGateRuntimeResponse.parse({
    mode: LOCAL_MODE ? "local" : "preview",
    cameraCaptureEnabled: LOCAL_MODE && secureOrLocalhost,
    scanUrls,
    adminLocalOnly: true,
  });
}

router.get("/face-gate/runtime", (req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json(publicRuntime(req));
});

router.post("/face-gate/identify", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!LOCAL_MODE || !isPrivateLanClient(req)) {
    denyLocalOnly(res);
    return;
  }

  const parsed = IdentifyFaceGatePersonBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  const values = parsed.data.descriptor;
  if (values.some((value) => Math.abs(value) > 2)) {
    res.status(400).json({ error: "The face template contains invalid values." });
    return;
  }

  const match = await matchDescriptor(values);
  const response = IdentifyFaceGatePersonResponse.parse({
    status: match.profile ? "recognized" : "unknown",
    profile: match.profile,
    distance: match.distance,
    threshold: MATCH_THRESHOLD,
  });
  res.json(response);
});

router.post("/face-gate/enrollment-requests", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!LOCAL_MODE || !isPrivateLanClient(req)) {
    denyLocalOnly(res);
    return;
  }

  const parsed = CreateEnrollmentRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.name.trim().length === 0) {
    res.status(400).json({ error: "Enter the name to use for this profile." });
    return;
  }

  if (
    parsed.data.captures.some((capture) =>
      capture.descriptor.some((value) => Math.abs(value) > 2),
    )
  ) {
    res.status(400).json({ error: "A face template contains invalid values." });
    return;
  }

  try {
    const receipt = await createPendingRequest(parsed.data);
    res.status(201).json(
      CreateEnrollmentRequestResponse.parse({
        ...receipt,
        status: "pending",
      }),
    );
  } catch (error) {
    req.log.warn({ err: error }, "Enrollment request was rejected");
    res.status(400).json({
      error: error instanceof Error ? error.message : "Invalid enrollment images.",
    });
  }
});

router.get("/face-gate/admin/overview", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!isAdminRequest(req)) {
    denyLocalOnly(res);
    return;
  }

  const [profiles, pendingRequestCount] = await Promise.all([
    listProfiles(),
    countPendingRequests(),
  ]);
  res.json(
    GetFaceGateAdminOverviewResponse.parse({
      profileCount: profiles.length,
      pendingRequestCount,
      runtime: publicRuntime(req),
    }),
  );
});

router.get("/face-gate/admin/profiles", async (req, res): Promise<void> => {
  res.setHeader("Cache-Control", "no-store");
  if (!isAdminRequest(req)) {
    denyLocalOnly(res);
    return;
  }
  res.json(ListFaceGateProfilesResponse.parse(await listProfiles()));
});

router.get(
  "/face-gate/admin/enrollment-requests",
  async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!isAdminRequest(req)) {
      denyLocalOnly(res);
      return;
    }
    res.json(
      ListPendingEnrollmentRequestsResponse.parse(await listPendingRequests()),
    );
  },
);

router.get(
  "/face-gate/admin/enrollment-requests/:requestId/captures/:captureIndex",
  async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!isAdminRequest(req)) {
      denyLocalOnly(res);
      return;
    }
    const parsed = GetPendingEnrollmentCaptureParams.safeParse(req.params);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.message });
      return;
    }
    const image = await getPendingCapture(
      parsed.data.requestId,
      parsed.data.captureIndex,
    );
    if (!image) {
      res.status(404).json({ error: "Enrollment capture not found or expired." });
      return;
    }
    res.type("image/jpeg").send(image);
  },
);

router.post(
  "/face-gate/admin/enrollment-requests/:requestId/approve",
  async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!isAdminRequest(req)) {
      denyLocalOnly(res);
      return;
    }
    const params = ApproveEnrollmentRequestParams.safeParse(req.params);
    const body = ApproveEnrollmentRequestBody.safeParse(req.body);
    if (!params.success) {
      res.status(400).json({
        error: params.error.message,
      });
      return;
    }
    if (!body.success) {
      res.status(400).json({
        error: body.error.message,
      });
      return;
    }

    const profile = await approvePendingRequest(
      params.data.requestId,
      body.data.selectedCaptureIndex,
    );
    if (!profile) {
      res.status(404).json({ error: "Enrollment request not found or expired." });
      return;
    }
    res.status(201).json(ApproveEnrollmentRequestResponse.parse(profile));
  },
);

router.post(
  "/face-gate/admin/enrollment-requests/:requestId/reject",
  async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!isAdminRequest(req)) {
      denyLocalOnly(res);
      return;
    }
    const params = RejectEnrollmentRequestParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    if (!(await rejectPendingRequest(params.data.requestId))) {
      res.status(404).json({ error: "Enrollment request not found or expired." });
      return;
    }
    res.json(RejectEnrollmentRequestResponse.parse({ deleted: true }));
  },
);

router.get(
  "/face-gate/profiles/:profileId/photo",
  async (req, res): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    if (!LOCAL_MODE || !isPrivateLanClient(req)) {
      denyLocalOnly(res);
      return;
    }
    const params = GetFaceGateProfilePhotoParams.safeParse(req.params);
    if (!params.success) {
      res.status(400).json({ error: params.error.message });
      return;
    }
    const image = await getProfilePhoto(params.data.profileId);
    if (!image) {
      res.status(404).json({ error: "Profile photo not found." });
      return;
    }
    res.type("image/jpeg").send(image);
  },
);

export default router;
