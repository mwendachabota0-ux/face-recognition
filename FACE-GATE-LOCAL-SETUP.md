# Face Gate local setup

Face Gate stores enrolled templates, profile photos, and pending review images on
the laptop that runs its API. It does not use Replit's database or a cloud face
recognition API.

## Replit preview

The hosted preview deliberately runs in **Preview mode**. Camera capture,
matching, enrollment uploads, profile photos, and admin actions are disabled
there. This is intentional: the preview server is not the trusted laptop on the
same Wi-Fi network, so sending biometric data to it would violate the product's
privacy boundary.

## Run on a Windows PC

1. Put this project on the Windows PC. Install Node.js 24 and pnpm (for example,
   run `npm install --global pnpm@10.26.1` after installing Node.js), then open
   PowerShell in the project folder.
2. Find the PC's Wi-Fi IPv4 address with `ipconfig`. Install `mkcert` for Windows
   (for example, with `winget install --id FiloSottile.mkcert --exact` when that
   package is available). In PowerShell, make a certificate for `localhost` and
   that address:

   ```powershell
   $wifiIp = Read-Host "Enter the PC's private Wi-Fi IPv4 address"
   $certDir = Join-Path $env:LOCALAPPDATA "FaceGate\certs"
   New-Item -ItemType Directory -Force -Path $certDir | Out-Null

   mkcert -install
   mkcert -cert-file (Join-Path $certDir "face-gate.crt") `
     -key-file (Join-Path $certDir "face-gate.key") `
     localhost 127.0.0.1 ::1 $wifiIp
   ```

   Keep both certificate files outside the project. Run `mkcert -CAROOT` to
   find `rootCA.pem`, then install and trust that root certificate on each phone
   that will use the scan page. Never copy `rootCA-key.pem` to a phone. Phone
   browsers need a trusted HTTPS origin to grant camera access over Wi-Fi.
3. Allow inbound TCP port 8080 on **Private networks only** in Windows Defender
   Firewall. If Node.js prompts for network access, allow it on private
   networks and do not enable public-network access.
4. Build the web app and start the local server from the same PowerShell window:

   ```powershell
   pnpm install
   pnpm --filter @workspace/face-gate run build

   $dataDir = Join-Path $env:LOCALAPPDATA "FaceGate\data"
   New-Item -ItemType Directory -Force -Path $dataDir | Out-Null
   $account = whoami
   icacls $dataDir /inheritance:r
   icacls $dataDir /grant:r `
     "${account}:(OI)(CI)F" `
     "*S-1-5-18:(OI)(CI)F" `
     "*S-1-5-32-544:(OI)(CI)F"

   $env:FACE_GATE_DATA_DIR = $dataDir
   $env:FACE_GATE_MODE = "local"
   $env:FACE_GATE_TLS_CERT = Join-Path $certDir "face-gate.crt"
   $env:FACE_GATE_TLS_KEY = Join-Path $certDir "face-gate.key"
   $env:PORT = "8080"
   pnpm --filter @workspace/api-server run dev
   ```

   The ACL grants access to the signed-in account, SYSTEM, and local
   Administrators, and passes down to files and folders created inside the data
   directory. Keep the private certificate key and Face Gate data on the PC;
   enable BitLocker and do not share the Windows account or data folder.

   The frontend build copies the required face model weights from the installed
   `@vladmandic/face-api` package into an ignored local `public/models` folder.
   The weights are served by the PC; camera images and descriptors are not sent
   to a model provider.

5. On the PC, open `https://localhost:8080/admin`. The page displays a QR code
   for each private network address it finds. Scan one with a phone on the same
   Wi-Fi network.
6. If the PC's Wi-Fi address changes, create a new certificate for that address
   and restart the server.

The API launcher and package-install checks use Node.js scripts so they work in
PowerShell without a Unix shell.

## V1 safeguards

- Normal identification sends only the phone-generated face template. The
  captured still image stays on the phone.
- Enrollment sends exactly four camera captures after the requester consents;
  it never offers photo-library upload.
- Pending enrollment images expire after six hours. Rejected and expired
  requests are deleted, including their images and request metadata.
- Admin API requests require local mode, a loopback connection, and a
  localhost origin. Opening the admin page from a phone does not grant access.
- Matching uses a conservative threshold and returns Unknown for a weak or
  ambiguous result. A match is informational only; the app does not unlock a
  gate or make an access decision.
- The admin confirms the requester's name and image in person. Face Gate does
  not independently verify identity.

The recognition model must be available to the phone browser before capture.
The current version does not claim offline-first operation or a particular
recognition accuracy; test the actual phones, lighting, and camera position
before relying on results.
