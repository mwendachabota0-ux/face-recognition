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

## Run on the laptop

1. Install Node.js 24 and pnpm, then open this project on the laptop.
2. Create a trusted HTTPS certificate for `localhost` and the laptop's current
   private Wi-Fi address. For example, with `mkcert` installed:

   ```sh
   mkdir -p "$HOME/.config/face-gate"
   mkcert -install
   mkcert -cert-file "$HOME/.config/face-gate/face-gate.crt" \
     -key-file "$HOME/.config/face-gate/face-gate.key" \
     localhost 127.0.0.1 ::1 192.168.1.25
   ```

   Replace `192.168.1.25` with the laptop's Wi-Fi address. Keep the certificate
   and private key outside the project. Run `mkcert -CAROOT` to find the
   `rootCA.pem` file, then install and trust that root certificate on each phone
   that will use the scan page. Never copy `rootCA-key.pem` to a phone. Phone
   browsers need a trusted HTTPS origin to grant camera access over Wi-Fi.
3. Build the web app and start the laptop server:

   ```sh
   pnpm install
   pnpm --filter @workspace/face-gate run build
   FACE_GATE_MODE=local \
     FACE_GATE_TLS_CERT="$HOME/.config/face-gate/face-gate.crt" \
     FACE_GATE_TLS_KEY="$HOME/.config/face-gate/face-gate.key" \
     PORT=8080 \
     pnpm --filter @workspace/api-server run dev
   ```

   The build copies the required face model weights from the installed
   `@vladmandic/face-api` package into an ignored local `public/models` folder.
   The weights are served by the laptop; camera images and descriptors are not
   sent to a model provider.

4. On the laptop, open `https://localhost:8080/admin`. The page displays a QR
   code for each private network address it finds. Scan one with a phone on the
   same Wi-Fi network.
5. If the laptop's Wi-Fi address changes, create a new certificate for that
   address and restart the server.

Local data is stored in `~/.face-gate` by default with owner-only directory and
file permissions. The app relies on the laptop's operating-system account and
disk protection; do not share the laptop account or its data folder.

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
