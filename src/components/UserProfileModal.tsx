import React, { useRef, useState } from 'react';
import { Camera, Eye, EyeOff, KeyRound, Trash2, X } from 'lucide-react';
import { useWms } from '../context/WmsContext';
import { resolveUserWorkspaceScope } from '../data/initialData';
import { isSafeAvatarDataUrl } from '../utils/crypto';

interface UserProfileModalProps {
  onClose: () => void;
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const AVATAR_SIZE_PX = 160;

async function resizeImageToSquareDataUrl(file: File): Promise<string> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('load-failed'));
      el.src = objectUrl;
    });

    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE_PX;
    canvas.height = AVATAR_SIZE_PX;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('canvas-unavailable');
    }

    const srcSize = Math.min(img.naturalWidth || img.width, img.naturalHeight || img.height);
    const sx = Math.max(0, ((img.naturalWidth || img.width) - srcSize) / 2);
    const sy = Math.max(0, ((img.naturalHeight || img.height) - srcSize) / 2);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);
    ctx.drawImage(img, sx, sy, srcSize, srcSize, 0, 0, AVATAR_SIZE_PX, AVATAR_SIZE_PX);

    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function UserProfileModal({ onClose }: UserProfileModalProps) {
  const { currentUser, updateOwnAvatar, changeOwnPassword, t } = useWms();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarMsg, setAvatarMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [processingPhoto, setProcessingPhoto] = useState(false);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [pwMsg, setPwMsg] = useState<{ ok: boolean; text: string } | null>(null);

  if (!currentUser) return null;

  const initials = currentUser.username.slice(0, 2).toUpperCase();
  const scope = resolveUserWorkspaceScope(currentUser);
  const safeAvatarUrl = isSafeAvatarDataUrl(currentUser.avatarDataUrl)
    ? currentUser.avatarDataUrl
    : null;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      setAvatarMsg({ ok: false, text: t.profile.avatarInvalidType });
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setAvatarMsg({ ok: false, text: t.profile.avatarTooLarge });
      return;
    }

    setProcessingPhoto(true);
    setAvatarMsg(null);
    try {
      const dataUrl = await resizeImageToSquareDataUrl(file);
      const res = updateOwnAvatar(dataUrl);
      setAvatarMsg({ ok: res.ok, text: res.message });
    } catch {
      setAvatarMsg({ ok: false, text: t.profile.avatarProcessError });
    } finally {
      setProcessingPhoto(false);
    }
  };

  const handleRemoveAvatar = () => {
    const res = updateOwnAvatar(null);
    setAvatarMsg({ ok: res.ok, text: res.message });
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = changeOwnPassword(currentPw, newPw, confirmPw);
    setPwMsg({ ok: res.ok, text: res.message });
    if (res.ok) {
      setCurrentPw('');
      setNewPw('');
      setConfirmPw('');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t.profile.title}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-y-auto rounded-md bg-light-surface-container-lowest border border-light-outline-variant shadow-xl flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <header className="px-5 py-4 border-b border-light-outline-variant flex items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              {t.profile.title}
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {t.profile.subtitle}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.profile.close}
            className="p-1.5 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </header>

        <div className="p-5 flex flex-col gap-5">
          {/* Avatar Section */}
          <section className="rounded-DEFAULT border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-3">
            <div className="flex items-center gap-4 flex-wrap">
              <div className="w-20 h-20 rounded-full overflow-hidden border-2 border-light-primary/40 bg-light-primary/15 text-light-primary flex items-center justify-center font-headline text-headline-md shrink-0">
                {safeAvatarUrl ? (
                  <img
                    src={safeAvatarUrl}
                    alt={currentUser.username}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span>{initials}</span>
                )}
              </div>

              <div className="flex-1 min-w-[180px] flex flex-col gap-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-headline text-title-md text-light-on-surface">
                    {currentUser.username}
                  </span>
                  <span className="px-2 py-0.5 rounded-sm bg-light-primary/15 text-light-primary font-mono text-[11px] font-semibold">
                    {currentUser.role} · {scope}
                  </span>
                </div>
                <p className="font-body text-label-sm text-light-on-surface-variant">
                  {t.profile.avatarHint}
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={processingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {safeAvatarUrl
                        ? t.profile.changePhoto
                        : t.profile.uploadPhoto}
                    </span>
                  </button>
                  {safeAvatarUrl && (
                    <button
                      type="button"
                      disabled={processingPhoto}
                      onClick={handleRemoveAvatar}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-DEFAULT border border-light-error/40 bg-light-surface-container-lowest text-light-error font-label text-label-sm hover:bg-light-error-container/40 disabled:opacity-50"
                    >
                      <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>{t.profile.removePhoto}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            {avatarMsg && (
              <div
                role="alert"
                className={`rounded-sm px-3 py-2 font-body text-label-sm ${
                  avatarMsg.ok
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {avatarMsg.text}
              </div>
            )}
          </section>

          {/* Self-Service Password Reset Section */}
          <form
            onSubmit={handlePasswordSubmit}
            className="rounded-DEFAULT border border-light-outline-variant bg-light-surface p-4 flex flex-col gap-3"
          >
            <div className="flex items-center gap-2 font-headline text-title-sm text-light-on-surface">
              <KeyRound className="w-4 h-4 text-light-primary shrink-0" aria-hidden="true" />
              <h3>{t.profile.passwordSectionTitle}</h3>
            </div>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.profile.currentPassword}
              </span>
              <div className="relative flex items-center">
                <input
                  type={showCurrent ? 'text' : 'password'}
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                  autoComplete="current-password"
                  placeholder={t.profile.currentPasswordPlaceholder}
                  className="w-full pl-3 pr-10 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCurrent((v) => !v)}
                  aria-label={showCurrent ? t.login.hidePassword : t.login.showPassword}
                  className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.profile.newPassword}
              </span>
              <div className="relative flex items-center">
                <input
                  type={showNew ? 'text' : 'password'}
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                  autoComplete="new-password"
                  maxLength={128}
                  placeholder={t.profile.newPasswordPlaceholder}
                  className="w-full pl-3 pr-10 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowNew((v) => !v)}
                  aria-label={showNew ? t.login.hidePassword : t.login.showPassword}
                  className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface">
                {t.profile.confirmPassword}
              </span>
              <div className="relative flex items-center">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  autoComplete="new-password"
                  maxLength={128}
                  placeholder={t.profile.confirmPasswordPlaceholder}
                  className="w-full pl-3 pr-10 py-2 rounded-DEFAULT bg-light-surface-container-lowest border border-light-outline-variant text-light-on-surface font-body text-body-sm placeholder:text-light-outline focus:border-light-primary focus:ring-2 focus:ring-light-primary/20 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? t.login.hidePassword : t.login.showPassword}
                  className="absolute right-2 inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:bg-light-surface-container-low"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </label>

            {pwMsg && (
              <div
                role="alert"
                className={`rounded-sm px-3 py-2 font-body text-label-sm ${
                  pwMsg.ok
                    ? 'bg-success-container text-on-success-container'
                    : 'bg-light-error-container text-light-on-error-container'
                }`}
              >
                {pwMsg.text}
              </div>
            )}

            <div className="flex justify-end pt-1">
              <button
                type="submit"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-DEFAULT bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
              >
                <KeyRound className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{t.profile.savePassword}</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
