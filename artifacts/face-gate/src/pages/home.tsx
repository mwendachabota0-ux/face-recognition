import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Aperture, Camera, Check, CircleAlert, Clock3, LockKeyhole, PowerOff, RotateCcw, ScanFace, ShieldCheck, UserRoundPlus, Wifi } from 'lucide-react';
import {
  useCreateEnrollmentRequest,
  getGetFaceGateProfilePhotoQueryKey,
  useGetFaceGateRuntime,
  useGetFaceGateProfilePhoto,
  useIdentifyFaceGatePerson,
  getGetFaceGateAdminOverviewQueryKey,
  getListPendingEnrollmentRequestsQueryKey,
} from '@workspace/api-client-react';
import type { EnrollmentCaptureInput, FaceMatchResult, FaceGateRuntime } from '@workspace/api-client-react';
import { BlobImage, FaceGateHeader, PrivacyMark } from '@/components/face-gate-ui';
import { captureStill, extractSingleFaceDescriptor } from '@/lib/face-processing';

type EnrollmentSample = EnrollmentCaptureInput;
const enrollmentPrompts = [
  'Look straight ahead.',
  'Turn slightly to your left.',
  'Turn slightly to your right.',
  'Return to a forward-facing pose.',
];

function MatchedProfilePhoto({ profileId, name }: { profileId: string; name: string }) {
  const photo = useGetFaceGateProfilePhoto(profileId, {
    query: { queryKey: getGetFaceGateProfilePhotoQueryKey(profileId), enabled: Boolean(profileId), staleTime: 60_000 },
  });
  if (photo.isError) return <div className="camera-placeholder"><p>Roster photo unavailable</p></div>;
  return photo.data
    ? <BlobImage blob={photo.data} alt={`${name} profile`} className="capture-image" />
    : <div className="skeleton" role="img" aria-label={`${name} profile photo loading`} style={{ width: '100%', height: '100%' }} />;
}

function isLocalCaptureAvailable(runtime?: FaceGateRuntime) {
  return runtime?.mode === 'local' && runtime.cameraCaptureEnabled;
}

export default function HomePage() {
  const queryClient = useQueryClient();
  const runtimeQuery = useGetFaceGateRuntime();
  const runtime = runtimeQuery.data;
  const identify = useIdentifyFaceGatePerson();
  const enrollmentMutation = useCreateEnrollmentRequest();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState('');
  const [operationError, setOperationError] = useState('');
  const [result, setResult] = useState<FaceMatchResult | null>(null);
  const [working, setWorking] = useState(false);
  const [enrollmentOpen, setEnrollmentOpen] = useState(false);
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [samples, setSamples] = useState<EnrollmentSample[]>([]);
  const [receipt, setReceipt] = useState<{ requestId: string; expiresAt: string } | null>(null);
  const [clock, setClock] = useState(Date.now());
  const available = isLocalCaptureAvailable(runtime);
  const previewMode = runtime?.mode === 'preview';

  useEffect(() => {
    if (videoRef.current) videoRef.current.srcObject = stream;
  }, [stream]);

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => () => stream?.getTracks().forEach((track) => track.stop()), [stream]);

  const startCamera = async () => {
    setCameraError('');
    setOperationError('');
    if (!available) {
      setCameraError('Camera capture is disabled in this runtime. Open Face Gate from the trusted laptop-local server.');
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('This browser cannot access a camera. Use a supported browser on the local HTTPS address.');
      return;
    }
    try {
      const nextStream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      });
      setStream(nextStream);
    } catch (error) {
      setCameraError(error instanceof Error ? `Camera permission was not granted: ${error.message}` : 'Camera permission was not granted.');
    }
  };

  const capture = () => {
    const video = videoRef.current;
    if (!video) throw new Error('Enable the camera before capturing.');
    return captureStill(video);
  };

  const stopCamera = () => {
    stream?.getTracks().forEach((track) => track.stop());
    setStream(null);
    setCameraError('');
  };

  const identifyStill = async () => {
    setOperationError('');
    setResult(null);
    if (!available || runtime?.mode !== 'local') {
      setOperationError('Identification is disabled here. No face data was sent.');
      return;
    }
    setWorking(true);
    try {
      const still = capture();
      stream?.getTracks().forEach((track) => track.stop());
      setStream(null);
      const descriptor = await extractSingleFaceDescriptor(still.canvas);
      const match = await identify.mutateAsync({ data: { descriptor } });
      setResult(match);
      setEnrollmentOpen(match.status === 'unknown');
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : 'Could not identify this capture. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const captureEnrollmentSample = async () => {
    setOperationError('');
    if (!available || runtime?.mode !== 'local') {
      setOperationError('Enrollment capture is disabled in this runtime. No image or descriptor was sent.');
      return;
    }
    if (!name.trim() || !consent) {
      setOperationError('Enter a name and give consent before taking enrollment captures.');
      return;
    }
    if (samples.length >= 4) return;
    setWorking(true);
    try {
      const still = capture();
      const descriptor = await extractSingleFaceDescriptor(still.canvas);
      setSamples((current) => current.length < 4
        ? [...current, { imageData: still.imageData, descriptor }]
        : current);
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : 'Could not use this capture. Please try again.');
    } finally {
      setWorking(false);
    }
  };

  const removeLastSample = () => {
    setSamples((current) => current.slice(0, -1));
    setOperationError('');
  };

  const submitEnrollment = async () => {
    setOperationError('');
    if (!available || runtime?.mode !== 'local') {
      setOperationError('Enrollment requests are disabled in this runtime. Nothing was sent.');
      return;
    }
    if (!name.trim() || !consent || samples.length !== 4) {
      setOperationError('A name, explicit consent, and exactly four camera captures are required.');
      return;
    }
    try {
      const response = await enrollmentMutation.mutateAsync({
        data: { name: name.trim(), consent: true, captures: samples },
      });
      setReceipt({ requestId: response.requestId, expiresAt: response.expiresAt });
      setSamples([]);
      setEnrollmentOpen(false);
      setResult(null);
      setName('');
      setConsent(false);
      stream?.getTracks().forEach((track) => track.stop());
      setStream(null);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: getGetFaceGateAdminOverviewQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getListPendingEnrollmentRequestsQueryKey() }),
      ]);
    } catch (error) {
      setOperationError(error instanceof Error ? error.message : 'The request could not be submitted. Your four captures remain on this phone.');
    }
  };

  const resetScan = () => {
    setResult(null);
    setReceipt(null);
    setOperationError('');
    setEnrollmentOpen(false);
    setName('');
    setConsent(false);
    setSamples([]);
  };

  const runtimeLabel = runtimeQuery.isLoading
    ? 'Checking runtime'
    : runtimeQuery.isError
      ? 'Runtime unavailable'
      : available
        ? 'Laptop-local · camera ready'
        : 'Hosted preview · biometric actions off';

  return (
    <div className="app-shell">
      <FaceGateHeader />
      <main className="scan-layout">
        <div className="scan-head">
          <div>
            <div className="eyebrow">A considered check-in</div>
            <h1>One person.<br /><span>One clear answer.</span></h1>
            <p>Compare a single still against the consent-based local roster. A result informs the guard; Face Gate never opens a gate or makes an access decision.</p>
          </div>
          <div className="runtime-pill" data-testid="status-runtime">
            <span className={`dot ${available ? 'ready' : ''}`} />
            {runtimeLabel}
          </div>
        </div>

        {runtimeQuery.isError && (
          <section className="notice error camera-error" role="alert" data-testid="status-runtime-error">
            <div className="data-row">
              <span>Could not read runtime capabilities. Capture and matching stay disabled until the local server is reachable.</span>
              <button className="btn btn-quiet" onClick={() => void runtimeQuery.refetch()} data-testid="button-retry-runtime">Retry</button>
            </div>
          </section>
        )}
        {previewMode && (
          <section className="notice camera-error" role="status" data-testid="status-preview-disabled">
            <div className="privacy-line">
              <LockKeyhole size={17} aria-hidden="true" />
              <span><strong>Hosted preview — biometric operations are off.</strong> This Replit preview is not the trusted laptop-local server. Camera capture, face processing, matching, and enrollment are disabled. No face image or descriptor will be sent from here.</span>
            </div>
          </section>
        )}
        {!runtimeQuery.isLoading && !runtimeQuery.isError && runtime?.mode === 'local' && !runtime.cameraCaptureEnabled && (
          <section className="notice camera-error" role="status" data-testid="status-camera-disabled">
            <div className="privacy-line"><CircleAlert size={17} aria-hidden="true" /><span>Local camera capture is currently disabled by the server. Identification and enrollment are unavailable.</span></div>
          </section>
        )}

        <div className="scan-grid">
          <section className="panel camera-panel" aria-label="Single still capture">
            <div className="camera-stage" data-testid="status-camera">
              {stream && available
                ? <video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview. No continuous scanning." />
                : <div className="camera-placeholder">
                    <span className="status-icon"><ScanFace size={22} aria-hidden="true" /></span>
                    <strong>{previewMode ? 'Camera unavailable in preview' : 'Ready when you are'}</strong>
                    <p>{available ? 'The camera is used only after you enable it. Face Gate processes one still for each tap.' : 'Open this page from the laptop-local server to use camera and matching.'}</p>
                  </div>}
              {stream && <div className="frame-corners" aria-hidden="true" />}
            </div>
            <div className="camera-meta">
              <span>{stream ? 'Live preview · no scan running' : 'Still capture only'}</span>
              <span>{stream ? 'Camera on' : 'Camera off'}</span>
            </div>
            <div className="actions">
              {!stream
                ? <button className="btn btn-secondary full" onClick={() => void startCamera()} disabled={!available || runtimeQuery.isLoading} data-testid="button-enable-camera"><Camera size={17} aria-hidden="true" />Enable camera</button>
                : <>
                    <button className="btn btn-primary full" onClick={() => void identifyStill()} disabled={!available || working || identify.isPending} data-testid="button-identify"><ScanFace size={17} aria-hidden="true" />{working || identify.isPending ? 'Checking this still…' : 'Identify this person'}</button>
                    <button className="btn btn-quiet" onClick={stopCamera} disabled={working} aria-label="Turn camera off" data-testid="button-stop-camera"><PowerOff size={16} aria-hidden="true" /></button>
                  </>}
            </div>
            <div className="camera-meta">
              <PrivacyMark compact />
              <span className="mono">128 values · no photo</span>
            </div>
            {cameraError && <div className="notice error camera-error" role="alert" data-testid="status-camera-error">{cameraError}</div>}
            {(working || identify.isPending) && <div className="camera-busy" role="status" data-testid="status-processing">Processing this still on this phone…</div>}
            {operationError && <div className="notice error camera-error" role="alert" data-testid="status-operation-error">{operationError}</div>}
          </section>

          <aside className="side-stack">
            <section className="panel status-card" aria-live="polite">
              <div className="status-top">
                <h2>Check-in result</h2>
                <span className="status-icon"><Aperture size={17} aria-hidden="true" /></span>
              </div>
              {result?.status === 'recognized' && result.profile ? (
                <div className="result" data-testid="status-match">
                  <div className="result-photo">
                    <MatchedProfilePhoto profileId={result.profile.id} name={result.profile.name} />
                  </div>
                  <div className="result-copy">
                    <div className="eyebrow">Confident roster match</div>
                    <h3>{result.profile.name}</h3>
                    <p>Review the match and make the check-in decision yourself. Face Gate does not control the gate.</p>
                  </div>
                </div>
              ) : result?.status === 'unknown' ? (
                <div className="toast-line" data-testid="status-unknown">
                  <h3>Unknown</h3>
                  <p>No confident match in this roster. We will not guess. The captured still was not sent; only its compact descriptor was used for matching.</p>
                </div>
              ) : (
                <div>
                  <h3>Waiting for a still</h3>
                  <p>Tap Identify when one person is framed. Low-confidence or ambiguous results are always shown as Unknown.</p>
                </div>
              )}
              {result?.distance !== null && result?.distance !== undefined && (
                <div className="camera-meta" data-testid="status-confidence">
                  <span>Match distance</span><span className="mono">{result.distance.toFixed(3)} / {result.threshold.toFixed(3)} max</span>
                </div>
              )}
              {result && <button className="btn btn-quiet full" onClick={resetScan} data-testid="button-new-scan"><RotateCcw size={15} aria-hidden="true" />Clear result</button>}
            </section>

            {result?.status === 'unknown' && !receipt && (
              <section className="panel status-card" data-testid="panel-enrollment">
                <div className="status-top">
                  <h2>Request enrollment</h2>
                  <span className="status-icon"><UserRoundPlus size={17} aria-hidden="true" /></span>
                </div>
                {!enrollmentOpen ? (
                  <>
                    <p>Unknown is not enrollment. A person may request review with four camera captures and explicit consent.</p>
                    <button className="btn btn-secondary full" onClick={() => setEnrollmentOpen(true)} disabled={!available} data-testid="button-open-enrollment"><UserRoundPlus size={16} aria-hidden="true" />Start a request</button>
                  </>
                ) : (
                  <div className="enroll-form">
                    <label className="field-label" htmlFor="enrollment-name">
                      Name for the roster
                      <input id="enrollment-name" value={name} maxLength={100} onChange={(event) => setName(event.target.value)} autoComplete="name" placeholder="Enter your name" disabled={samples.length > 0} data-testid="input-enrollment-name" />
                    </label>
                    <label className="check-row">
                      <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} data-testid="checkbox-enrollment-consent" />
                      <span>I consent to sending exactly four camera-only captures and their descriptors to the laptop for admin review. If unanswered, the request and images expire after six hours. Approval is not automatic.</span>
                    </label>
                    <div className="capture-count" aria-label={`${samples.length} of 4 captures complete`} data-testid="status-capture-count">
                      {[0, 1, 2, 3].map((index) => <span key={index} className={`capture-step ${index < samples.length ? 'filled' : ''}`} />)}
                    </div>
                    {samples.length < 4 && <div className="notice capture-guidance" role="status" data-testid="status-capture-guidance">Sample {samples.length + 1} of 4 · {enrollmentPrompts[samples.length]}</div>}
                    <div className="data-row"><span className="small-note">Camera captures · {samples.length} of 4</span><span className="mono small-note">{samples.length === 4 ? 'READY TO SEND' : 'SIX-HOUR EXPIRY'}</span></div>
                    {samples.length < 4 ? (
                      <button className="btn btn-primary full" onClick={() => void captureEnrollmentSample()} disabled={!available || !stream || working || !name.trim() || !consent} data-testid="button-capture-enrollment">
                        <Camera size={16} aria-hidden="true" />Capture sample {samples.length + 1} of 4
                      </button>
                    ) : (
                      <div className="notice" role="status" data-testid="status-four-captures">
                        <strong>Four captures complete.</strong> These are the only images submitted. An admin will choose one photo and review your request in person.
                      </div>
                    )}
                    {samples.length > 0 && samples.length < 4 && <button className="btn btn-quiet full" onClick={removeLastSample} disabled={working} data-testid="button-retake-last">Retake last sample</button>}
                    {samples.length === 4 && <button className="btn btn-primary full" onClick={() => void submitEnrollment()} disabled={!available || !consent || !name.trim() || enrollmentMutation.isPending} data-testid="button-submit-enrollment"><Check size={16} aria-hidden="true" />{enrollmentMutation.isPending ? 'Sending request…' : 'Send for admin review'}</button>}
                    <button className="btn btn-quiet full" onClick={() => { setEnrollmentOpen(false); setSamples([]); setConsent(false); setName(''); setOperationError(''); stopCamera(); }} data-testid="button-cancel-enrollment">Cancel request</button>
                  </div>
                )}
              </section>
            )}

            {receipt && (
              <section className="panel status-card toast-line" data-testid="status-enrollment-receipt">
                <div className="status-top"><h2>Request received</h2><span className="status-icon"><Check size={18} aria-hidden="true" /></span></div>
                {new Date(receipt.expiresAt).getTime() <= clock ? (
                  <>
                    <h3 className="expired-copy">Request expired</h3>
                    <p>The unanswered request reached its six-hour limit. Its review images should no longer be available. A new request can be made after another Unknown result.</p>
                  </>
                ) : (
                  <>
                    <h3>Awaiting review</h3>
                    <p>Your four captures were sent for admin review. Enrollment only happens if the laptop admin approves; there is no automatic gate action.</p>
                    <div className="notice" style={{ marginTop: 14 }}><Clock3 size={15} aria-hidden="true" /> {formatExpiry(receipt.expiresAt, clock)} · images expire after six hours.</div>
                  </>
                )}
                <button className="btn btn-quiet full" style={{ marginTop: 14 }} onClick={resetScan} data-testid="button-close-receipt">Back to check-in</button>
              </section>
            )}

            <section className="panel steps" aria-label="How Face Gate works">
              <div className="step"><span className="step-number">01</span><div><strong>One still per tap</strong><span>No continuous scan, recording, or background camera use.</span></div></div>
              <div className="step"><span className="step-number">02</span><div><strong>Features stay on-device</strong><span>The roster receives a 128-value descriptor, not the normal scan image.</span></div></div>
              <div className="step"><span className="step-number">03</span><div><strong>Unknown means unknown</strong><span>Uncertain matches are never promoted to a name.</span></div></div>
            </section>

            <section className="notice" data-testid="status-network">
              <div className="privacy-line"><Wifi size={16} aria-hidden="true" /><span>{runtime?.scanUrls?.length ? `Local scan address${runtime.scanUrls.length > 1 ? 'es' : ''}: ${runtime.scanUrls.join(' · ')}` : 'The laptop-local server must be reachable on the same trusted network.'}</span></div>
            </section>
          </aside>
        </div>
        <footer className="small-note" style={{ marginTop: 24, maxWidth: 760 }}><ShieldCheck size={14} aria-hidden="true" /> Face descriptors are sensitive biometric data. Face Gate checks an enrolled roster only; it does not search for strangers, verify identity, or make access decisions.</footer>
      </main>
    </div>
  );
}

function formatExpiry(expiresAt: string, now: number) {
  const remaining = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return 'Expired';
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m remaining`;
}

