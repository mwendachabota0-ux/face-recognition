import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Check, Clock3, Database, LockKeyhole, Monitor, RefreshCw, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import {
  getGetFaceGateAdminOverviewQueryKey,
  getGetFaceGateProfilePhotoQueryKey,
  getGetPendingEnrollmentCaptureQueryKey,
  getListFaceGateProfilesQueryKey,
  getListPendingEnrollmentRequestsQueryKey,
  useApproveEnrollmentRequest,
  useGetFaceGateAdminOverview,
  useGetFaceGateProfilePhoto,
  useGetFaceGateRuntime,
  useGetPendingEnrollmentCapture,
  useListFaceGateProfiles,
  useListPendingEnrollmentRequests,
  useRejectEnrollmentRequest,
} from '@workspace/api-client-react';
import type { FaceGateProfile, PendingEnrollmentRequest } from '@workspace/api-client-react';
import { FaceGateHeader, BlobImage, EmptyState, formatRemaining, formatShortDate } from '@/components/face-gate-ui';

function usePhotoUrl(profileId: string, enabled: boolean) {
  return useGetFaceGateProfilePhoto(profileId, {
    query: { queryKey: getGetFaceGateProfilePhotoQueryKey(profileId), enabled, staleTime: 60_000 },
  });
}

function RosterPhoto({ profile }: { profile: FaceGateProfile }) {
  const photoQuery = usePhotoUrl(profile.id, Boolean(profile.id));
  return <span className="avatar" data-testid={`img-profile-${profile.id}`}>
    {photoQuery.data ? <BlobImage blob={photoQuery.data} alt={`${profile.name} profile photo`} /> : <span>{profile.name.slice(0, 2).toUpperCase()}</span>}
  </span>;
}

function ReviewCapture({ requestId, index, selected, disabled, onSelect }: { requestId: string; index: number; selected: boolean; disabled: boolean; onSelect: () => void }) {
  const captureQuery = useGetPendingEnrollmentCapture(requestId, index, {
    query: {
      queryKey: getGetPendingEnrollmentCaptureQueryKey(requestId, index),
      enabled: !disabled,
      staleTime: 60_000,
    },
  });
  return (
    <button type="button" className={`capture-choice ${selected ? 'selected' : ''}`} onClick={() => captureQuery.isError ? void captureQuery.refetch() : onSelect()} disabled={disabled} aria-pressed={selected} aria-label={captureQuery.isError ? `Retry loading capture ${index + 1}` : `Choose capture ${index + 1} as profile photo`} data-testid={`button-select-capture-${requestId}-${index}`}>
      <div className={`capture-preview ${!captureQuery.data ? 'loading' : ''}`}>
        {captureQuery.data
          ? <BlobImage blob={captureQuery.data} alt={`Enrollment capture ${index + 1}`} />
          : captureQuery.isError
            ? <span className="small-note">Capture unavailable · select to retry</span>
            : <div className="skeleton" style={{ aspectRatio: '1.3' }} aria-label="Capture loading" />}
        {selected && <span className="selected-flag"><Check size={11} aria-hidden="true" /> Profile photo</span>}
      </div>
      <span>Capture {String(index + 1).padStart(2, '0')}</span>
    </button>
  );
}

function ReviewCard({ request, onChanged }: { request: PendingEnrollmentRequest; onChanged: () => void }) {
  const queryClient = useQueryClient();
  const approve = useApproveEnrollmentRequest();
  const reject = useRejectEnrollmentRequest();
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [confirmedInPerson, setConfirmedInPerson] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState('');
  const [clock, setClock] = useState(Date.now());
  const expired = new Date(request.expiresAt).getTime() <= clock;
  const isPending = approve.isPending || reject.isPending;

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const invalidateAdminData = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: getGetFaceGateAdminOverviewQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListPendingEnrollmentRequestsQueryKey() }),
      queryClient.invalidateQueries({ queryKey: getListFaceGateProfilesQueryKey() }),
      ...[0, 1, 2, 3].map((index) => queryClient.invalidateQueries({ queryKey: getGetPendingEnrollmentCaptureQueryKey(request.id, index) })),
    ]);
    onChanged();
  };

  const approveRequest = async () => {
    setError('');
    setDone('');
    if (expired) {
      setError('This request has expired. Its images are no longer eligible for review.');
      return;
    }
    if (!confirmedInPerson) {
      setError('Confirm the person and image in person before approving.');
      return;
    }
    try {
      await approve.mutateAsync({ requestId: request.id, data: { selectedCaptureIndex: selectedIndex } });
      setDone(`${request.name} was approved. The selected image is the profile photo; templates are built from all four captures.`);
      await invalidateAdminData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Approval failed. The request is still pending.');
    }
  };

  const rejectRequest = async () => {
    setError('');
    setDone('');
    if (expired) {
      setError('This request has expired and cannot be rejected from this screen.');
      return;
    }
    if (!window.confirm(`Reject ${request.name}'s request and permanently delete its review data?`)) return;
    try {
      await reject.mutateAsync({ requestId: request.id });
      setDone(`${request.name}'s request was rejected and its review data was deleted.`);
      await invalidateAdminData();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Rejection failed. The request is still pending.');
    }
  };

  return (
    <article className="panel request-card" data-testid={`card-request-${request.id}`}>
      <div className="request-head">
        <div>
          <div className="eyebrow">In-person review required</div>
          <h3>{request.name}</h3>
          <p>Received {formatShortDate(request.submittedAt)} · request {request.id.slice(0, 8)}</p>
        </div>
        <span className={`count-chip ${expired ? 'expired-copy' : ''}`} data-testid={`status-expiry-${request.id}`}>
          <Clock3 size={12} aria-hidden="true" /> {formatRemaining(request.expiresAt, clock)}
        </span>
      </div>
      {expired ? (
        <div className="notice error" role="status" data-testid={`status-request-expired-${request.id}`}>
          <strong>Expired.</strong> Unanswered request images expire after six hours. This request is read-only while the server completes cleanup.
        </div>
      ) : (
        <>
          <p className="small-note" style={{ margin: '0 0 12px' }}>Choose one capture as the profile photo. On approval, the server stores templates from all four captures. Select the person and their image in the room; Face Gate does not verify identity.</p>
          <div className="capture-grid" role="group" aria-label={`Four captures for ${request.name}`}>
            {[0, 1, 2, 3].map((index) => (
              <ReviewCapture key={index} requestId={request.id} index={index} selected={selectedIndex === index} disabled={isPending || expired} onSelect={() => setSelectedIndex(index)} />
            ))}
          </div>
          <label className="check-row" style={{ marginTop: 17, color: 'hsl(var(--foreground))' }}>
            <input type="checkbox" checked={confirmedInPerson} onChange={(event) => setConfirmedInPerson(event.target.checked)} disabled={isPending} data-testid={`checkbox-confirm-in-person-${request.id}`} />
            <span>I have confirmed this person and their name in person. This app does not verify identity.</span>
          </label>
          <div className="request-actions">
            <button className="btn btn-quiet" onClick={() => void rejectRequest()} disabled={isPending} data-testid={`button-reject-${request.id}`}><X size={15} aria-hidden="true" />Reject and delete</button>
            <button className="btn btn-primary" onClick={() => void approveRequest()} disabled={isPending || !confirmedInPerson} data-testid={`button-approve-${request.id}`}><Check size={15} aria-hidden="true" />{approve.isPending ? 'Approving…' : `Approve with photo ${selectedIndex + 1}`}</button>
          </div>
        </>
      )}
      {error && <div className="notice error camera-error" role="alert" data-testid={`status-review-error-${request.id}`}>{error}</div>}
      {done && <div className="notice camera-error" role="status" data-testid={`status-review-success-${request.id}`}>{done}</div>}
    </article>
  );
}

export default function AdminPage() {
  const [refreshing, setRefreshing] = useState(false);
  const [newRequestAlert, setNewRequestAlert] = useState(false);
  const previousPendingCount = useRef<number | null>(null);
  const runtimeQuery = useGetFaceGateRuntime();
  const runtime = runtimeQuery.data;
  const localAdmin = runtime?.mode === 'local' && runtime.adminLocalOnly;
  const overview = useGetFaceGateAdminOverview({
    query: { queryKey: getGetFaceGateAdminOverviewQueryKey(), enabled: Boolean(localAdmin), refetchInterval: 15_000 },
  });
  const profiles = useListFaceGateProfiles({
    query: { queryKey: getListFaceGateProfilesQueryKey(), enabled: Boolean(localAdmin), refetchOnWindowFocus: true },
  });
  const pending = useListPendingEnrollmentRequests({
    query: { queryKey: getListPendingEnrollmentRequestsQueryKey(), enabled: Boolean(localAdmin), refetchInterval: 15_000 },
  });
  useEffect(() => {
    if (!pending.data) return;
    const count = pending.data.length;
    if (previousPendingCount.current !== null && count > previousPendingCount.current) {
      setNewRequestAlert(true);
    }
    previousPendingCount.current = count;
  }, [pending.data]);
  const refresh = async () => {
    setRefreshing(true);
    await Promise.all([runtimeQuery.refetch(), overview.refetch(), profiles.refetch(), pending.refetch()]);
    setRefreshing(false);
  };

  if (runtimeQuery.isLoading) {
    return <div className="app-shell"><FaceGateHeader /><main className="restricted"><section className="panel restricted-card"><div className="skeleton" style={{ height: 25, width: '52%', margin: '0 auto 18px' }} /><div className="skeleton" style={{ height: 95 }} role="status" aria-label="Loading local runtime" data-testid="status-admin-loading" /></section></main></div>;
  }
  if (runtimeQuery.isError) {
    return <div className="app-shell"><FaceGateHeader /><main className="restricted"><section className="panel restricted-card error-panel" data-testid="status-admin-runtime-error"><span className="restricted-icon"><LockKeyhole size={25} aria-hidden="true" /></span><h1>Local runtime unavailable</h1><p>Face Gate could not confirm a trusted laptop-local runtime. Admin data and actions remain unavailable.</p><button className="btn btn-primary" style={{ marginTop: 22 }} onClick={() => void runtimeQuery.refetch()} data-testid="button-retry-admin-runtime"><RefreshCw size={15} aria-hidden="true" />Retry runtime check</button></section></main></div>;
  }
  if (!localAdmin) {
    const preview = runtime?.mode === 'preview';
    return (
      <div className="app-shell">
        <FaceGateHeader />
        <main className="restricted">
          <section className="panel restricted-card" data-testid={preview ? 'status-admin-preview-denied' : 'status-admin-denied'}>
            <span className="restricted-icon"><LockKeyhole size={25} aria-hidden="true" /></span>
            <div className="eyebrow">Laptop-local administration</div>
            <h1>{preview ? 'Not available in hosted preview' : 'Admin is restricted'}</h1>
            <p>{preview
              ? 'The Replit hosted preview is not the trusted laptop-local server. Roster data, review images, and admin actions are not loaded here. Open the Admin page in a browser running on the laptop itself.'
              : 'This runtime does not report loopback-only admin access. The server must enforce laptop-local access for every admin API; hiding this page is not a security boundary.'}</p>
            <div className="notice" style={{ textAlign: 'left', marginTop: 24 }}>
              <div className="privacy-line"><Monitor size={17} aria-hidden="true" /><span>No fake sign-in is used. The in-person human confirmation is the identity assumption; Face Gate does not verify who is pictured.</span></div>
            </div>
          </section>
        </main>
      </div>
    );
  }
  if (overview.isError && isForbidden(overview.error)) {
    return (
      <div className="app-shell">
        <FaceGateHeader />
        <main className="restricted">
          <section className="panel restricted-card" data-testid="status-admin-device-denied">
            <span className="restricted-icon"><LockKeyhole size={25} aria-hidden="true" /></span>
            <div className="eyebrow">Laptop-local administration</div>
            <h1>This device is not the admin laptop</h1>
            <p>Admin data and actions are blocked by the server. Open <strong>https://localhost:8080/admin</strong> in a browser on the laptop itself. Phones can use the scan page, but cannot administer the roster.</p>
          </section>
        </main>
      </div>
    );
  }

  const requestList = pending.data ?? [];
  const profileList = profiles.data ?? [];
  const pageError = overview.isError || pending.isError || profiles.isError;

  const retryAdminQueries = async () => {
    await Promise.all([overview.refetch(), pending.refetch(), profiles.refetch()]);
  };

  return (
    <div className="app-shell">
      <FaceGateHeader />
      <div className="admin-wrap">
        <aside className="admin-sidebar">
          <h2>Local console</h2>
          <a className="side-link active" href="#overview" data-testid="link-admin-overview"><Database size={16} aria-hidden="true" />Overview</a>
          <a className="side-link" href="#requests" data-testid="link-admin-requests"><Clock3 size={16} aria-hidden="true" />Review queue {requestList.length > 0 && <span className="count-chip">{requestList.length}</span>}</a>
          <a className="side-link" href="#roster" data-testid="link-admin-roster"><Users size={16} aria-hidden="true" />Roster</a>
        </aside>
        <main className="admin-main">
          <section id="overview">
            <div className="admin-heading">
              <div>
                <div className="eyebrow">Local network · laptop only</div>
                <h1>Roster desk</h1>
                <p>Review people in the room, select a profile photo, and decide. Admin API access is server-gated to loopback; this page is not a sign-in system.</p>
              </div>
              <button className="btn btn-quiet" onClick={() => void refresh()} disabled={refreshing} data-testid="button-refresh-admin"><RefreshCw size={15} aria-hidden="true" />{refreshing ? 'Refreshing…' : 'Refresh'}</button>
            </div>

            <div className="notice" data-testid="status-admin-local-only">
              <div className="privacy-line"><ShieldCheck size={17} aria-hidden="true" /><span><strong>Local access only.</strong> Anyone with access to this laptop browser can administer the roster. Confirm each requester and image in person. The app does not verify identity.</span></div>
            </div>
            {newRequestAlert && (
              <div className="notice new-request-alert" role="status" aria-live="polite" data-testid="status-new-request-alert">
                A new enrollment request arrived while this Admin page was open. Review the captures below and confirm the person in the room.
              </div>
            )}

            <div className="stats-grid" style={{ marginTop: 19 }}>
              <article className="stat-card" data-testid="status-profile-count"><span>Enrolled roster</span><strong>{overview.data?.profileCount ?? profileList.length}</strong></article>
              <article className="stat-card" data-testid="status-pending-count"><span>Awaiting review</span><strong>{overview.data?.pendingRequestCount ?? requestList.length}</strong></article>
            </div>

            <div className="panel status-card">
              <div className="status-top"><h2>Runtime &amp; privacy</h2><span className="status-icon"><LockKeyhole size={16} aria-hidden="true" /></span></div>
              <div className="data-row"><span className="small-note">Runtime mode</span><strong className="mono">{runtime?.mode === 'local' ? 'LOCAL LAPTOP' : runtime?.mode.toUpperCase()}</strong></div>
              <div className="data-row" style={{ marginTop: 12 }}><span className="small-note">Admin boundary</span><strong className="mono">{runtime?.adminLocalOnly ? 'LOOPBACK ONLY' : 'NOT RESTRICTED'}</strong></div>
              <p className="small-note" style={{ marginTop: 14 }}>Pending image sets expire after six hours. Approval creates templates from all four samples and retains only the selected profile photo.</p>
            </div>
            <section className="panel status-card qr-panel" aria-labelledby="scan-qr-heading" data-testid="panel-scan-qr">
              <div className="status-top"><h2 id="scan-qr-heading">Phone scan link</h2><span className="status-icon"><Monitor size={16} aria-hidden="true" /></span></div>
              {runtime?.scanUrls?.length ? (
                <>
                  <p>Scan one code with a phone connected to this laptop’s Wi-Fi. The code opens the single-capture scan page.</p>
                  <div className="qr-grid">
                    {runtime.scanUrls.map((url) => (
                      <div className="qr-item" key={url} data-testid={`qr-scan-${url.replace(/[^a-zA-Z0-9]/g, '-')}`}>
                        <QRCodeSVG value={url} size={112} level="M" includeMargin />
                        <code>{url}</code>
                      </div>
                    ))}
                  </div>
                </>
              ) : (
                <p>QR links are shown after the local server is opened over trusted HTTPS and detects a private Wi-Fi address.</p>
              )}
            </section>
          </section>

          {pageError && <section className="panel error-panel camera-error" role="alert" data-testid="status-admin-query-error">
            <div className="data-row"><div><strong>Admin data could not be loaded.</strong><p className="small-note">The local server may have denied a non-loopback request or may be unavailable.</p></div><button className="btn btn-quiet" onClick={() => void retryAdminQueries()} data-testid="button-retry-admin-data">Retry</button></div>
          </section>}

          <section id="requests">
            <div className="section-title"><h2>Enrollment review</h2><span className="count-chip">{requestList.length} pending</span></div>
            {pending.isLoading ? (
              <div className="panel request-card" role="status" data-testid="status-requests-loading"><div className="skeleton" style={{ height: 26, width: '35%', marginBottom: 20 }} /><div className="capture-grid">{[0, 1, 2, 3].map((item) => <div className="skeleton" style={{ aspectRatio: '1.3' }} key={item} />)}</div></div>
            ) : requestList.length === 0 ? (
              <div className="panel"><EmptyState title="Queue is clear" detail="New requests appear here while this laptop Admin page is open. No phone push alert is sent." /></div>
            ) : (
              <div className="request-list">
                {requestList.map((request) => <ReviewCard key={request.id} request={request} onChanged={() => setNewRequestAlert(false)} />)}
              </div>
            )}
          </section>

          <section id="roster">
            <div className="section-title"><h2>Enrolled roster</h2><span className="count-chip">{profileList.length} people</span></div>
            {profiles.isLoading ? (
              <div className="panel roster" role="status" data-testid="status-roster-loading">{[0, 1, 2].map((item) => <div className="roster-row" key={item}><div className="skeleton" style={{ height: 35, width: '75%' }} /><div className="skeleton" style={{ height: 16 }} /><div className="skeleton" style={{ height: 16 }} /></div>)}</div>
            ) : profileList.length === 0 ? (
              <div className="panel"><EmptyState title="No one enrolled yet" detail="Approved enrollment requests join this local roster. People cannot add themselves directly." /></div>
            ) : (
              <div className="panel roster" role="table" aria-label="Enrolled people" data-testid="table-enrolled-roster">
                <div className="roster-row roster-header" role="row"><span>Person</span><span>Added</span><span>Templates</span></div>
                {profileList.map((profile) => (
                  <div className="roster-row" role="row" key={profile.id} data-testid={`row-profile-${profile.id}`}>
                    <span className="person-cell"><RosterPhoto profile={profile} /><span>{profile.name}</span></span>
                    <span>{formatShortDate(profile.createdAt)}</span>
                    <span className="mono">{profile.templateCount}</span>
                  </div>
                ))}
              </div>
            )}
          </section>
          <footer className="small-note" style={{ marginTop: 26, display: 'flex', gap: 8 }}><UserRound size={14} aria-hidden="true" /> Matching is roster-only. No continuous camera feed, arbitrary stranger search, identity verification, or automatic gate control.</footer>
        </main>
      </div>
    </div>
  );
}

function isForbidden(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    (error as { status?: unknown }).status === 403
  );
}
