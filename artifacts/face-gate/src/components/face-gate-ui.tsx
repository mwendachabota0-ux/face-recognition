import { useEffect, useState } from 'react';
import { Aperture, CircleHelp, Fingerprint, ShieldCheck } from 'lucide-react';
import { Link, useLocation } from 'wouter';

export function FaceGateHeader() {
  const [location] = useLocation();
  return (
    <header className="topbar">
      <Link href="/" className="brand" aria-label="Face Gate home" data-testid="link-home">
        <span className="brand-mark"><Aperture size={20} aria-hidden="true" /></span>
        <span>face gate<span style={{ color: 'var(--signal-coral)' }}>.</span></span>
      </Link>
      <nav className="topnav" aria-label="Main navigation">
        <Link href="/" className={location === '/' ? 'active' : ''} data-testid="link-check-in">Check in</Link>
        <Link href="/admin" className={location === '/admin' ? 'active' : ''} data-testid="link-admin">Admin</Link>
      </nav>
    </header>
  );
}

export function PrivacyMark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="privacy-line">
      {compact ? <Fingerprint size={16} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
      <span>{compact ? 'Still image stays on this phone for feature extraction.' : 'One tap, one still. The image stays on this phone; only a compact 128-value descriptor is sent for a match.'}</span>
    </div>
  );
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="empty-state" data-testid="status-empty">
      <div className="empty-mark"><CircleHelp size={23} aria-hidden="true" /></div>
      <h3>{title}</h3>
      <p>{detail}</p>
    </div>
  );
}

export function BlobImage({ blob, alt, className, fallback }: { blob?: Blob; alt: string; className?: string; fallback?: string }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!blob) {
      setUrl('');
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    setUrl(nextUrl);
    return () => URL.revokeObjectURL(nextUrl);
  }, [blob]);

  return url
    ? <img className={className} src={url} alt={alt} />
    : <div className={`${className ?? ''} skeleton`} role="img" aria-label={fallback ?? 'Image loading'} />;
}

export function formatShortDate(date: string) {
  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return 'Date unavailable';
  return new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(parsed);
}

export function formatRemaining(expiresAt: string, now = Date.now()) {
  const remaining = new Date(expiresAt).getTime() - now;
  if (!Number.isFinite(remaining) || remaining <= 0) return 'Expired';
  const hours = Math.floor(remaining / 3_600_000);
  const minutes = Math.floor((remaining % 3_600_000) / 60_000);
  return `${hours}h ${minutes}m remaining`;
}

