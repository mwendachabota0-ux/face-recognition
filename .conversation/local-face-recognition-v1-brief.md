# Local Face Recognition Gate App — V1 Build Brief

**Version:** 0.11  
**Last updated:** 2026-12-03  
**Status:** Design captured; ready for implementation planning  
**Audience:** Product owner and AI build agent  
**Purpose:** Record the first-version product decisions discussed so far. Confirmed decisions are separated from assumptions and unresolved questions.

### Changelog

| Version | Date | Change |
|---|---|---|
| 0.1 | 2026-12-03 | Initial build brief from the product discussion. |
| 0.2 | 2026-12-03 | Clarified that the admin personally confirms the requester and image in the same room; the app does not verify identity. |
| 0.3 | 2026-12-03 | Confirmed that rejecting an enrollment deletes the full request and all related data immediately. |
| 0.4 | 2026-12-03 | Confirmed that unanswered enrollment requests and all related data are deleted after six hours. |
| 0.5 | 2026-12-03 | Set enrollment to four guided camera captures per request. |
| 0.6 | 2026-12-03 | Made no internet access a V1 runtime requirement; all app and model assets must be served locally. |
| 0.7 | 2026-12-03 | Confirmed HTTPS for the local website so phone browsers can use the camera. |
| 0.8 | 2026-12-03 | Accepted a browser warning for local HTTPS instead of installing a trusted certificate on each phone. |
| 0.9 | 2026-12-03 | Allowed any phone on the local Wi-Fi to use the scan page. |
| 0.10 | 2026-12-03 | Set browser testing order: Android Chrome first, then iPhone Safari. |
| 0.11 | 2026-12-03 | Added retake handling for missing, multiple, or blurry faces. |

## 1. Product goal

Build a mobile-friendly website that lets a guard identify a person against a roster of people who have enrolled. The website is opened on a phone by scanning a QR code while the phone is connected to the same Wi-Fi network as the user's laptop.

The laptop hosts the shared roster and matching service. The phone performs face-feature extraction, sends a compact face template to the laptop for matching, and displays the result. The product is for identifying enrolled people, not identifying arbitrary strangers or continuously monitoring a camera feed.

## 2. People and access

- **Guard / phone user:** Opens the scan page from a QR code, captures one still image per attempt, and sees either a matched person's name and profile photo or an unknown result. A phone user cannot approve enrollment or administer the roster.
- **Phone access:** Any phone connected to the local Wi-Fi may use the scan page and submit an enrollment request; no phone account is required.
- **Person requesting enrollment:** If not recognized, may choose **Request enrollment** and submit camera captures for review. This does not enroll them automatically.
- **Admin:** Uses the Admin page from the laptop only. The admin reviews requests and decides whether to approve or reject them.

### Admin access for V1

- No real sign-in is planned for the first version; do not use a fake login that accepts arbitrary passwords.
- The Admin page and administrative actions must be restricted to the laptop itself, not merely hidden from the phone interface.
- This relies on the laptop and its local browser being trusted. Anyone with access to that laptop/browser can administer the roster.
- The phone scan page and enrollment-request submission remain reachable to any phone on the local Wi-Fi; the Admin page remains laptop-only.

## 3. Confirmed V1 decisions

| Area | Decision |
|---|---|
| App form | Browser-based mobile web app; no phone app installation |
| Local host | User's laptop hosts the site, matching service, and roster |
| Entry point | A QR code opens the phone's scan page over the same Wi-Fi |
| Connectivity | Must work without internet; all application, model, and data services stay on the local network |
| Transport | Use local HTTPS; users may proceed past the browser's certificate warning; no phone certificate installation is planned |
| Scan-page access | Any phone on the local Wi-Fi may scan and submit enrollment requests |
| Browser test order | Test Android Chrome first, then iPhone Safari |
| Scan interaction | One tap captures one still image; no continuous video scanning |
| Capture quality | Ask for a retake if there is no face, more than one face, or an obviously blurry capture |
| Recognition work | Phone creates a face template; laptop compares it with the enrolled roster |
| Normal scan payload | Send the template to the laptop, not the camera image or video |
| Successful result | Show the enrolled person's name and chosen profile photo |
| Unrecognized result | Show **Unknown** and then offer an enrollment request action |
| Enrollment authority | Only the laptop Admin page can approve an enrollment |
| Enrollment capture | Four guided camera captures; no uploading from the phone's photo library |
| Admin notification | Show a new-request alert only while the Admin page is open |
| Pending request expiry | Delete the unanswered request and all related data after **6 hours** |
| Rejected enrollment | Immediately delete the request and all associated data |
| Later feature | Let a person request a profile-photo update later; not part of V1 |

## 4. Main workflows

### A. Identify an enrolled person

1. Guard scans the QR code and opens the scan page on a phone connected to the laptop's Wi-Fi.
2. The browser requests camera permission. The guard taps **Identify** to capture a still image.
3. The phone checks that exactly one face is present and the image is usable. If there is no face, multiple faces, or obvious blur, it asks for a retake.
4. The phone runs the face-processing model and creates a face template from a usable capture.
5. The phone sends the template to the laptop over the local network.
6. The laptop compares it with enrolled templates and returns a confident match or **Unknown**.
7. For a confident match, the phone displays the person's name and stored profile photo. For an uncertain or unmatched result, it displays **Unknown** rather than guessing.

**Privacy rule for ordinary scans:** The captured image is processed on the phone and is not sent to or stored on the laptop. Only the face template needed for matching is sent. Face templates are still sensitive biometric data.

### B. Request enrollment when unknown

1. After an **Unknown** result, the phone offers **Request enrollment**. The person cannot enroll themselves directly.
2. The person takes exactly four guided camera images with some variation in angle or position. Each sample must contain one usable face; if it is missing a face, contains multiple faces, or is obviously blurry, the app asks for a replacement capture. The phone must not offer photo-library uploads.
3. The phone sends the actual captured images to the laptop so the admin can review them. These images are temporarily stored in a pending request; this is an exception to the no-image-upload rule for normal scans.
4. The open Admin page shows a pending-request alert and lets the admin review the submitted images.
5. If approved, the admin chooses one image as the profile photo. The system creates and stores face templates from all submitted captures, including the chosen image. It keeps the chosen image as the profile photo and deletes the other original images.
6. If no decision is made within six hours of submission, delete the entire pending request and all associated data, including images, any derived templates, and request metadata.

**Name and consent:** It is assumed that the requester enters the name they want on the profile and sees a clear notice/consent step before camera capture. These details should be confirmed during implementation planning.

### C. Admin review

- Admin uses the laptop's local browser to view pending submissions and their images.
- Admin can approve or reject a request and select the profile image if approving.
- A new request is signaled in the Admin page only while it is open; no closed-page or phone push alert is planned for V1.
- On rejection, immediately delete the request, all submitted images, any derived templates, and associated request data. Do not retain a rejected profile or request record.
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

No cloud database, external face-recognition service, internet-hosted asset, analytics service, or native phone app is part of the agreed V1 design. All frontend files, model files, APIs, and data must be available from the laptop over the local network.

## 6. Privacy, security, and reliability requirements

- Give a clear notice and obtain consent before capturing enrollment images.
- Treat approved face templates and profile photos as sensitive personal/biometric data; protect laptop storage and restrict administrative access.
- Do not retain ordinary scan images or video.
- Keep pending enrollment data only for review; delete the entire unanswered request and all associated data after six hours.
- On rejection, delete all request data and any derived biometric templates immediately.
- Use a conservative match threshold. A low-confidence, poor-quality, or ambiguous capture should return **Unknown**, not a forced name.
- Reject captures with no face, multiple faces, or obvious blur and prompt for a retake; tune quality thresholds on actual target phones.
- Do not automatically open a gate or make an access decision. The guard sees the result and makes the decision.
- The laptop must be running and reachable on the same Wi-Fi for the service to work.
- Runtime internet access must not be required. The phone and laptop need only be connected to the same working Wi-Fi network.
- Use HTTPS for the phone-facing site. The local certificate may trigger a browser warning; the user is willing to proceed past it, with no phone certificate installation. This may still fail to grant camera access because browsers differ in whether an origin with a certificate error counts as secure. Test camera access on the actual phone browsers before treating this approach as viable.
- Proceeding past an untrusted-certificate warning does not prove the site is the laptop; it weakens protection against a device impersonating the laptop on the Wi-Fi. Use only on a trusted private network. If that is not acceptable or camera access fails, revisit trusted certificate setup or the capture method.
- Any phone on the Wi-Fi can see scan results, including enrolled names and profile photos, and can submit enrollment requests. This exposure is intentional for V1; do not use public or guest Wi-Fi.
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
4. **Camera-only submission:** Given a person requests enrollment, they must take exactly four guided, usable sample images with the camera and cannot select images from phone storage; an invalid sample triggers a retake.
5. **Admin review:** Given a request is submitted while the Admin page is open, the laptop page shows a pending alert and the images for review. Phone users cannot approve or administer profiles.
6. **Approval:** Given the admin approves and chooses a photo, the system stores templates generated from all submitted samples plus the chosen photo as the profile image, and deletes the other original sample images.
7. **Rejected request:** Given the admin rejects a request, the system immediately deletes the request, all submitted images, any derived templates, and associated request data.
8. **Unanswered request:** Given no admin decision is made within six hours of submission, the system deletes the request, images, any derived templates, and associated request data.
9. **Laptop-only admin:** Given a phone tries to access an administrative action over Wi-Fi, the server denies it; administrative actions are available only from the laptop-local Admin page.
10. **Open scan access:** Given any phone is connected to the local Wi-Fi, it can open the scan page and submit enrollment requests but cannot administer the roster.
11. **Admin page closed:** Given the Admin page is closed when a request arrives, no push notification is expected in V1; the request remains pending until review or expiry.
12. **Capture quality:** Given a capture has no face, multiple faces, or obvious blur, the phone asks for a retake and does not send it for matching.
13. **No internet:** Given the phone and laptop are connected to the same Wi-Fi but have no internet access, and the user proceeds past the local certificate warning, the scan page, camera, face model, matching API, enrollment requests, and Admin page still work.
13. **Browser test order:** Verify camera access after warning bypass on Android Chrome first, then iPhone Safari. If Android camera access fails, resolve the certificate or capture approach before treating the design as viable.

## 9. Open questions and recommended defaults

| Open question | Recommended default |
|---|---|
| Will phone browsers allow camera access after the certificate warning is bypassed? | Test on Android Chrome first, then iPhone Safari. If blocked, choose between a trusted certificate setup and a different camera-capture approach. |

## 10. Build handoff

Implement this as a local-network, install-free mobile web app that works without internet access at runtime and serves the phone-facing site over local HTTPS, with the user proceeding past any certificate warning. Any phone on the local Wi-Fi may access the scan page and submit enrollment requests. Serve all frontend and model assets from the laptop. Keep ordinary recognition images on the phone, send only face templates to the laptop for matching, and send raw images only in explicit enrollment requests. Keep the Admin page and all approval actions laptop-local. Ask for a retake when a capture has no face, multiple faces, or obvious blur. Test camera permission after warning bypass on target phones; if it fails, pause and revisit the certificate or capture method. Use **Unknown** for uncertain matches, preserve four guided enrollment captures and the six-hour full-request expiry, and do not add cloud services, fake authentication, continuous scanning, or automatic gate control unless the product owner explicitly changes scope.
