# Local Face Recognition Gate App — V1 Build Brief

**Version:** 0.2  
**Last updated:** 2026-12-03  
**Status:** Design captured; ready for implementation planning  
**Audience:** Product owner and AI build agent  
**Purpose:** Record the first-version product decisions discussed so far. Confirmed decisions are separated from assumptions and unresolved questions.

### Changelog

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-03 | Initial build brief from the product discussion. |
| 0.2 | 2026-12-03 | Clarified that the admin personally confirms the requester and image in the same room; the app does not verify identity. |

## 1. Product goal

Build a mobile-friendly website that lets a guard identify a person against a roster of people who have enrolled. The website is opened on a phone by scanning a QR code while the phone is connected to the same Wi-Fi network as the user's laptop.

The laptop hosts the shared roster and matching service. The phone performs face-feature extraction, sends a compact face template to the laptop for matching, and displays the result. The product is for identifying enrolled people, not identifying arbitrary strangers or continuously monitoring a camera feed.

## 2. People and access

- **Guard / phone user:** Opens the scan page from a QR code, captures one still image per attempt, and sees either a matched person's name and profile photo or an unknown result. A phone user cannot approve enrollment or administer the roster.
- **Person requesting enrollment:** If not recognized, may choose **Request enrollment** and submit camera captures for review. This does not enroll them automatically.
- **Admin:** Uses the Admin page from the laptop only. The admin reviews requests and decides whether to approve or reject them.

### Admin access for V1

- No real sign-in is planned for the first version; do not use a fake login that accepts arbitrary passwords.
- The Admin page and administrative actions must be restricted to the laptop itself, not merely hidden from the phone interface.
- This relies on the laptop and its local browser being trusted. Anyone with access to that laptop/browser can administer the roster.
- The phone scan page and enrollment-request submission remain reachable over the local Wi-Fi.

## 3. Confirmed V1 decisions

| Area | Decision |
|---|---|
| App form | Browser-based mobile web app; no phone app installation |
| Local host | User's laptop hosts the site, matching service, and roster |
| Entry point | A QR code opens the phone's scan page over the same Wi-Fi |
| Scan interaction | One tap captures one still image; no continuous video scanning |
| Recognition work | Phone creates a face template; laptop compares it with the enrolled roster |
| Normal scan payload | Send the template to the laptop, not the camera image or video |
| Successful result | Show the enrolled person's name and chosen profile photo |
| Unrecognized result | Show **Unknown** and then offer an enrollment request action |
| Enrollment authority | Only the laptop Admin page can approve an enrollment |
| Enrollment capture | Camera-only captures; no uploading from the phone's photo library |
| Admin notification | Show a new-request alert only while the Admin page is open |
| Pending request expiry | Delete photos from an unanswered request after **6 hours** |
| Later feature | Let a person request a profile-photo update later; not part of V1 |

## 4. Main workflows

### A. Identify an enrolled person

1. Guard scans the QR code and opens the scan page on a phone connected to the laptop's Wi-Fi.
2. The browser requests camera permission. The guard taps **Identify** to capture a still image.
3. The phone runs the face-processing model and creates a face template from the capture.
4. The phone sends the template to the laptop over the local network.
5. The laptop compares it with enrolled templates and returns a confident match or **Unknown**.
6. For a confident match, the phone displays the person's name and stored profile photo. For an uncertain or unmatched result, it displays **Unknown** rather than guessing.

**Privacy rule for ordinary scans:** The captured image is processed on the phone and is not sent to or stored on the laptop. Only the face template needed for matching is sent. Face templates are still sensitive biometric data.

### B. Request enrollment when unknown

1. After an **Unknown** result, the phone offers **Request enrollment**. The person cannot enroll themselves directly.
2. The person takes a small set of guided camera images. The exact number is still to be decided; the phone must not offer photo-library uploads.
3. The phone sends the actual captured images to the laptop so the admin can review them. These images are temporarily stored in a pending request; this is an exception to the no-image-upload rule for normal scans.
4. The open Admin page shows a pending-request alert and lets the admin review the submitted images.
5. If approved, the admin chooses one image as the profile photo. The system creates and stores face templates from all submitted captures, including the chosen image. It keeps the chosen image as the profile photo and deletes the other original images.
6. If no decision is made within six hours, the pending request's photos are deleted. Whether non-image request metadata is also removed has not yet been decided.

**Name and consent:** It is assumed that the requester enters the name they want on the profile and sees a clear notice/consent step before camera capture. These details should be confirmed during implementation planning.

### C. Admin review

- Admin uses the laptop's local browser to view pending submissions and their images.
- Admin can approve or reject a request and select the profile image if approving.
- A new request is signaled in the Admin page only while it is open; no closed-page or phone push alert is planned for V1.
- What happens to uploaded images immediately after rejection is not yet confirmed. Recommended default: delete the rejected request's images immediately.
- **V1 identity assumption:** The requester and admin are in the same room. The admin knows the requester by name and confirms the submitted image in person. The app does not independently verify identity; approval is the admin's responsibility.

## 5. System outline

```text
NORMAL IDENTIFICATION
Phone camera → on-phone face model → compact face template
             → laptop roster comparison → name + profile photo OR Unknown

ENROLLMENT REQUEST
Unknown result → camera-only sample captures → laptop pending review
               → admin approval → stored templates + chosen profile photo
               → other original captures deleted
```

### Responsibilities

- **Laptop:** Host the local website/API, enrolled-person records, face templates, matching logic, pending enrollment requests, and profile photos.
- **Phone browser:** Request camera permission, capture still images, run face-feature extraction, send templates for normal matching, and send camera images only for enrollment requests.
- **Admin browser on laptop:** Review pending requests and approve/reject them. Administrative operations must be enforced as laptop-local at the server/API level, not only by hiding buttons.

No cloud database, external face-recognition service, or native phone app is part of the agreed V1 design.

## 6. Privacy, security, and reliability requirements

- Give a clear notice and obtain consent before capturing enrollment images.
- Treat approved face templates and profile photos as sensitive personal/biometric data; protect laptop storage and restrict administrative access.
- Do not retain ordinary scan images or video.
- Keep pending enrollment images only for review; delete unanswered-request images after six hours.
- Use a conservative match threshold. A low-confidence, poor-quality, or ambiguous capture should return **Unknown**, not a forced name.
- Do not automatically open a gate or make an access decision. The guard sees the result and makes the decision.
- The laptop must be running and reachable on the same Wi-Fi for the service to work.
- Phone browsers generally require a secure HTTPS origin for camera access. A plain local HTTP address may not allow camera use, so trusted HTTPS for the laptop's local address is a technical prerequisite to resolve.
- Recognition accuracy will depend on the chosen model, enrollment samples, camera quality, lighting, pose, and the threshold. No perfect-accuracy claim is made; test with the real phone and gate conditions before relying on results.

## 7. V1 exclusions

- Native iOS or Android app installation.
- Continuous video scanning or background camera use.
- Identifying people who are not enrolled in the roster.
- Automatic self-enrollment without admin approval.
- Notifications when the Admin page is closed.
- Profile-photo updates by the person; reserved for a later version.
- Automatic gate unlocking or other access-control actions.

## 8. Acceptance criteria

1. **Known person:** Given a person has an approved profile and the capture is usable, when the guard taps **Identify**, the phone sends a face template—not the image—to the laptop and displays the matched name and profile photo when the match passes the threshold.
2. **Unknown or uncertain face:** Given the capture has no confident roster match, when matching completes, the phone displays **Unknown** and does not invent a name.
3. **Enrollment entry point:** Given the result is **Unknown**, the phone offers **Request enrollment**; the option is not shown for a confident known-person match.
4. **Camera-only submission:** Given a person requests enrollment, they can take the configured sample images with the camera, but cannot select images from phone storage.
5. **Admin review:** Given a request is submitted while the Admin page is open, the laptop page shows a pending alert and the images for review. Phone users cannot approve or administer profiles.
6. **Approval:** Given the admin approves and chooses a photo, the system stores templates generated from all submitted samples plus the chosen photo as the profile image, and deletes the other original sample images.
7. **Unanswered request:** Given no admin decision is made within six hours, the pending request's photos are deleted.
8. **Laptop-only admin:** Given a phone tries to access an administrative action over Wi-Fi, the server denies it; administrative actions are available only from the laptop-local Admin page.
9. **Admin page closed:** Given the Admin page is closed when a request arrives, no push notification is expected in V1; the request remains pending until review or expiry.

## 9. Open questions and recommended defaults

| Open question | Recommended default |
|---|---|
| How many enrollment captures are required? | Start with a small guided set (for example, 4 varied captures); validate against the actual camera and environment. |
| What happens to images after rejection? | Delete them immediately when the request is rejected. |
| Is request metadata kept after the six-hour image expiry? | Delete the whole unanswered request unless a minimal audit record is explicitly needed. |
| What if no face, multiple faces, or a poor-quality image is detected? | Ask for a retake and do not offer enrollment until a single face can be processed. |
| Should the site work without internet, or only without cloud storage? | Decide before implementation; local matching can be LAN-hosted, but HTTPS/certificate setup and browser behavior must be tested. |
| Who may use the phone scan page on the Wi-Fi? | V1 has no phone sign-in specified. Decide whether the Wi-Fi itself is trusted or whether scan access needs an additional control. |

## 10. Build handoff

Implement this as a local-network, install-free mobile web app. Keep ordinary recognition images on the phone, send only face templates to the laptop for matching, and send raw images only in explicit enrollment requests. Keep the Admin page and all approval actions laptop-local. Use **Unknown** for uncertain matches, preserve the six-hour pending-image expiry, and do not add cloud services, fake authentication, continuous scanning, or automatic gate control unless the product owner explicitly changes scope.
