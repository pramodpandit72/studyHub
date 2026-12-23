import { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Share2,
  Copy,
  Check,
  Clock,
  Trash2,
  RotateCcw,
  Download,
  AlertCircle,
  ShieldAlert,
  ArrowLeft,
  Code2,
  FileText,
  Eraser,
  Flame,
  Link2,
} from 'lucide-react';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { SEO } from '../components/common/SEO';
import {
  createSharedText,
  retrieveSharedText,
  deleteSharedText,
} from '../services/textShare.api';

const MAX_BYTES = 100 * 1024; // 100 KB (matches backend default)
const CODE_LENGTH = 4;

const getUtf8ByteLength = (text) => {
  try {
    return new TextEncoder().encode(text).length;
  } catch {
    return text.length;
  }
};

const formatCountdown = (seconds) => {
  const safe = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
};

const formatKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

const copyTextToClipboard = async (value) => {
  if (navigator?.clipboard?.writeText) {
    await navigator.clipboard.writeText(value);
    return;
  }
  const helper = document.createElement('textarea');
  helper.value = value;
  helper.setAttribute('readonly', '');
  helper.style.position = 'fixed';
  helper.style.opacity = '0';
  document.body.appendChild(helper);
  helper.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(helper);
  if (!ok) throw new Error('Clipboard unavailable');
};

const getFriendlyErrorMessage = (err, fallback) => {
  if (!err?.response) {
    return 'Unable to reach the server. Please check your internet connection and try again.';
  }
  const status = err.response.status;
  const serverMessage = err.response.data?.message;
  if (status === 400 || status === 403 || status === 404 || status === 410 || status === 413 || status === 429 || status === 503) {
    return serverMessage || fallback;
  }
  return fallback;
};

export const TextShare = () => {
  const { success, error: toastError } = useToast();
  const { t } = useLanguage();
  const [searchParams] = useSearchParams();

  // Sender state
  const [content, setContent] = useState('');
  const [ttlMinutes, setTtlMinutes] = useState(30);
  const [burnAfterRead, setBurnAfterRead] = useState(false);
  const [creating, setCreating] = useState(false);
  const [senderError, setSenderError] = useState('');
  const [shareResult, setShareResult] = useState(null); // { code, expiresAt, deleteToken, burnAfterRead, ttlMinutes }
  const [codeCopied, setCodeCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [senderSecondsLeft, setSenderSecondsLeft] = useState(0);

  // Receiver state (auto-fill from ?code=XXXX share link if present)
  const [codeInput, setCodeInput] = useState(() => {
    const pre = searchParams.get('code') || '';
    return pre.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
  });
  const [retrieving, setRetrieving] = useState(false);
  const [receiverError, setReceiverError] = useState('');
  const [retrieved, setRetrieved] = useState(null); // { code, content, expiresAt, burned }
  const [contentCopied, setContentCopied] = useState(false);
  const [receiverSecondsLeft, setReceiverSecondsLeft] = useState(0);
  const [monoView, setMonoView] = useState(true);

  const codeInputRef = useRef(null);

  const byteLength = useMemo(() => getUtf8ByteLength(content), [content]);
  const remainingBytes = MAX_BYTES - byteLength;
  const isOversized = byteLength > MAX_BYTES;

  // Sender expiration countdown
  useEffect(() => {
    if (!shareResult?.expiresAt) {
      setSenderSecondsLeft(0);
      return undefined;
    }
    const target = new Date(shareResult.expiresAt).getTime();
    const update = () => {
      setSenderSecondsLeft(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [shareResult]);

  // Receiver expiration countdown
  useEffect(() => {
    if (!retrieved?.expiresAt) {
      setReceiverSecondsLeft(0);
      return undefined;
    }
    const target = new Date(retrieved.expiresAt).getTime();
    const update = () => {
      setReceiverSecondsLeft(Math.max(0, Math.ceil((target - Date.now()) / 1000)));
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, [retrieved]);

  const handleGenerate = async (e) => {
    e.preventDefault();
    setSenderError('');

    if (content.trim().length === 0) {
      setSenderError(t('textShare.emptyError'));
      return;
    }

    if (isOversized) {
      setSenderError(t('textShare.oversizedError'));
      return;
    }

    setCreating(true);
    try {
      const data = await createSharedText(content, { ttlMinutes, burnAfterRead });
      setShareResult({
        code: data.sharing_code,
        expiresAt: data.expires_at,
        deleteToken: data.delete_token || null,
        burnAfterRead: Boolean(data.burn_after_read),
        ttlMinutes: data.ttl_minutes || ttlMinutes,
      });
      setCodeCopied(false);
      setLinkCopied(false);
      success(t('textShare.generatedToast'));
    } catch (err) {
      const msg = getFriendlyErrorMessage(err, t('textShare.createFailed'));
      setSenderError(msg);
      toastError(msg);
    } finally {
      setCreating(false);
    }
  };

  const handleClearText = () => {
    setContent('');
    setSenderError('');
  };

  const handleCreateAnother = () => {
    setShareResult(null);
    setContent('');
    setSenderError('');
    setCodeCopied(false);
  };

  const handleCopyCode = async () => {
    if (!shareResult?.code) return;
    try {
      await copyTextToClipboard(shareResult.code);
      setCodeCopied(true);
      success(t('textShare.codeCopiedToast'));
      setTimeout(() => setCodeCopied(false), 2000);
    } catch {
      toastError(t('textShare.copyFailed'));
    }
  };

  const handleCopyShareLink = async () => {
    if (!shareResult?.code) return;
    const shareUrl = `${window.location.origin}/share?code=${shareResult.code}`;
    try {
      await copyTextToClipboard(shareUrl);
      setLinkCopied(true);
      success('Direct share link copied!');
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      toastError(t('textShare.copyFailed'));
    }
  };

  const handleDeleteNow = async () => {
    if (!shareResult?.code || !shareResult?.deleteToken) return;
    setDeleting(true);
    setSenderError('');
    try {
      await deleteSharedText(shareResult.code, shareResult.deleteToken);
      success(t('textShare.deletedToast'));
      setShareResult(null);
      setContent('');
      setCodeCopied(false);
    } catch (err) {
      const msg = getFriendlyErrorMessage(err, t('textShare.deleteFailed'));
      setSenderError(msg);
      toastError(msg);
    } finally {
      setDeleting(false);
    }
  };

  const handleRetrieve = async (e) => {
    e.preventDefault();
    setReceiverError('');

    const normalized = codeInput.trim().toUpperCase();
    if (!/^[A-Z0-9]{4}$/.test(normalized)) {
      setReceiverError(t('textShare.invalidCodeError'));
      return;
    }

    setRetrieving(true);
    try {
      const data = await retrieveSharedText(normalized);
      setRetrieved({
        code: normalized,
        content: data.content,
        expiresAt: data.expires_at,
        burned: Boolean(data.burned),
      });
      setContentCopied(false);
      success(t('textShare.retrievedToast'));
    } catch (err) {
      const msg = getFriendlyErrorMessage(err, t('textShare.retrieveFailed'));
      setReceiverError(msg);
      setRetrieved(null);
    } finally {
      setRetrieving(false);
    }
  };

  const handleCopyContent = async () => {
    if (!retrieved?.content) return;
    try {
      await copyTextToClipboard(retrieved.content);
      setContentCopied(true);
      success(t('textShare.contentCopiedToast'));
      setTimeout(() => setContentCopied(false), 2000);
    } catch {
      toastError(t('textShare.copyFailed'));
    }
  };

  const handleRetrieveAnother = () => {
    setRetrieved(null);
    setCodeInput('');
    setReceiverError('');
    setContentCopied(false);
    setTimeout(() => codeInputRef.current?.focus(), 0);
  };

  const senderExpired = Boolean(shareResult) && senderSecondsLeft === 0;
  const receiverExpired = Boolean(retrieved) && receiverSecondsLeft === 0;

  return (
    <div className="min-h-screen bg-surface-50 dark:bg-surface-900 py-8 sm:py-10 px-4 sm:px-6 lg:px-8 transition-colors">
      <SEO
        title="Temporary Text Sharing — StudyHub"
        description="Share notes, paragraphs, and programming code temporarily using a unique 4-character code. No login required and no database storage."
      />

      <div className="w-full max-w-none space-y-6">
        {/* Page Header */}
        <div className="flex flex-col gap-3">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-text-secondary hover:text-emerald-700 dark:hover:text-emerald-400 w-fit transition-colors"
          >
            <ArrowLeft size={14} />
            <span>{t('textShare.backHome')}</span>
          </Link>

          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-text-primary">
                {t('textShare.pageTitle')}
              </h1>
              <p className="text-sm text-text-secondary max-w-2xl">
                {t('textShare.pageSubtitle')}
              </p>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/60 w-fit">
                <Clock size={13} className="shrink-0" />
                <span>{t('textShare.ttlBadge')}</span>
              </div>
            </div>

            <img
              src="/illustrations/spot-share.svg"
              alt=""
              aria-hidden="true"
              loading="lazy"
              className="hidden sm:block w-52 md:w-56 h-auto shrink-0 select-none"
            />
          </div>
        </div>

        {/* Main 2-Column Workspace */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {/* ==================== SENDER CARD ==================== */}
          <section className="card reading-surface rounded-xl p-5 sm:p-6 shadow-sm border border-border-color">
            <div className="flex items-start gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                <Share2 size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-text-primary">
                  {t('textShare.senderHeading')}
                </h2>
                <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
                  {t('textShare.senderSubtitle')}
                </p>
              </div>
            </div>

            {!shareResult ? (
              <form onSubmit={handleGenerate} className="space-y-4">
                <div>
                  <label htmlFor="share-content-input" className="sr-only">
                    {t('textShare.senderHeading')}
                  </label>
                  <textarea
                    id="share-content-input"
                    value={content}
                    onChange={(e) => {
                      setContent(e.target.value);
                      if (senderError) setSenderError('');
                    }}
                    placeholder={t('textShare.editorPlaceholder')}
                    rows={11}
                    spellCheck={false}
                    className={`input-field min-h-[260px] resize-y font-mono text-sm leading-relaxed ${
                      isOversized ? 'border-red-500 focus:border-red-500' : ''
                    }`}
                  />

                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-text-secondary">
                      {content.length.toLocaleString()} {t('textShare.charsLabel')}
                    </span>
                    <span
                      className={`font-mono font-medium ${
                        isOversized
                          ? 'text-red-600 dark:text-red-400'
                          : remainingBytes < 10 * 1024
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-text-secondary'
                      }`}
                    >
                      {formatKb(byteLength)} / {formatKb(MAX_BYTES)}{' '}
                      {isOversized
                        ? `(${t('textShare.limitExceeded')})`
                        : `(${formatKb(remainingBytes)} ${t('textShare.leftLabel')})`}
                    </span>
                  </div>
                </div>

                {/* Expiry Duration & Burn After Reading Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-surface-100/70 dark:bg-surface-800/50 border border-border-color text-xs">
                  <div className="flex items-center gap-2">
                    <Clock size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <label htmlFor="share-ttl-select" className="font-medium text-text-secondary">
                      Expires in:
                    </label>
                    <select
                      id="share-ttl-select"
                      value={ttlMinutes}
                      onChange={(e) => setTtlMinutes(Number(e.target.value))}
                      className="input-field py-1 px-2 text-xs w-auto h-8"
                    >
                      <option value={10}>10 min</option>
                      <option value={30}>30 min</option>
                      <option value={60}>1 hour</option>
                      <option value={120}>2 hours</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={burnAfterRead}
                      onChange={(e) => setBurnAfterRead(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
                    />
                    <Flame
                      size={14}
                      className={burnAfterRead ? 'text-amber-600 dark:text-amber-400' : 'text-text-tertiary'}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-text-primary">Burn after reading</span>
                  </label>
                </div>

                {senderError && (
                  <div className="error-box" role="alert">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{senderError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5 pt-1">
                  <button
                    type="submit"
                    disabled={creating || content.trim().length === 0 || isOversized}
                    className="btn btn-primary flex-1 sm:flex-initial"
                  >
                    {creating ? (
                      <>
                        <span className="spinner w-4 h-4 border-2" />
                        <span>{t('textShare.generating')}</span>
                      </>
                    ) : (
                      <>
                        <Share2 size={15} />
                        <span>{t('textShare.generateBtn')}</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleClearText}
                    disabled={creating || content.length === 0}
                    className="btn btn-secondary"
                  >
                    <Eraser size={15} />
                    <span>{t('textShare.clearBtn')}</span>
                  </button>
                </div>
              </form>
            ) : (
              <div className="space-y-4">
                <div
                  className={`rounded-lg border p-4 text-center ${
                    senderExpired
                      ? 'bg-red-50/70 border-red-200 dark:bg-red-950/25 dark:border-red-900/50'
                      : 'bg-emerald-50/70 border-emerald-200 dark:bg-emerald-950/25 dark:border-emerald-800/60'
                  }`}
                >
                  <p className="text-[11px] font-semibold uppercase tracking-widest text-text-secondary">
                    {t('textShare.sharingCodeLabel')}
                  </p>
                  <p
                    className="mt-2 font-mono text-3xl sm:text-4xl font-bold tracking-[0.35em] text-emerald-800 dark:text-emerald-300 select-all"
                    aria-live="polite"
                  >
                    {shareResult.code}
                  </p>

                  <div className="mt-3 flex items-center justify-center gap-1.5 text-xs font-medium">
                    <Clock
                      size={13}
                      className={
                        senderExpired
                          ? 'text-red-600 dark:text-red-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }
                    />
                    {senderExpired ? (
                      <span className="text-red-700 dark:text-red-400">
                        {t('textShare.codeExpiredMsg')}
                      </span>
                    ) : (
                      <span className="text-text-secondary">
                        {t('textShare.expiresIn')}{' '}
                        <span className="font-mono font-semibold text-text-primary">
                          {formatCountdown(senderSecondsLeft)}
                        </span>
                      </span>
                    )}
                  </div>
                </div>

                {!senderExpired && (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400 font-medium flex items-center gap-1.5">
                    <Check size={14} className="shrink-0" />
                    <span>{t('textShare.generatedSuccessMsg')}</span>
                  </p>
                )}

                {/* Expiry Duration & Burn After Reading Controls */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-lg bg-surface-100/70 dark:bg-surface-800/50 border border-border-color text-xs">
                  <div className="flex items-center gap-2">
                    <Clock size={14} className="text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
                    <label htmlFor="share-ttl-select" className="font-medium text-text-secondary">
                      Expires in:
                    </label>
                    <select
                      id="share-ttl-select"
                      value={ttlMinutes}
                      onChange={(e) => setTtlMinutes(Number(e.target.value))}
                      className="input-field py-1 px-2 text-xs w-auto h-8"
                    >
                      <option value={10}>10 min</option>
                      <option value={30}>30 min</option>
                      <option value={60}>1 hour</option>
                      <option value={120}>2 hours</option>
                    </select>
                  </div>

                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={burnAfterRead}
                      onChange={(e) => setBurnAfterRead(e.target.checked)}
                      className="w-4 h-4 rounded accent-emerald-700 cursor-pointer"
                    />
                    <Flame
                      size={14}
                      className={burnAfterRead ? 'text-amber-600 dark:text-amber-400' : 'text-text-tertiary'}
                      aria-hidden="true"
                    />
                    <span className="font-medium text-text-primary">Burn after reading</span>
                  </label>
                </div>

                {senderError && (
                  <div className="error-box" role="alert">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{senderError}</span>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    disabled={senderExpired}
                    className="btn btn-primary"
                  >
                    {codeCopied ? <Check size={15} /> : <Copy size={15} />}
                    <span>{codeCopied ? t('textShare.copiedBtn') : t('textShare.copyCodeBtn')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleCopyShareLink}
                    disabled={senderExpired}
                    className="btn btn-secondary"
                  >
                    {linkCopied ? <Check size={15} /> : <Link2 size={15} />}
                    <span>{linkCopied ? 'Link Copied!' : 'Copy Link'}</span>
                  </button>

                  {shareResult.deleteToken && !senderExpired && (
                    <button
                      type="button"
                      onClick={handleDeleteNow}
                      disabled={deleting}
                      className="btn btn-secondary text-red-700 dark:text-red-400"
                    >
                      <Trash2 size={15} />
                      <span>{deleting ? t('textShare.deleting') : t('textShare.deleteBtn')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleCreateAnother}
                    className="btn btn-secondary"
                  >
                    <RotateCcw size={15} />
                    <span>{t('textShare.createAnotherBtn')}</span>
                  </button>
                </div>

                <p className="text-[11px] text-text-secondary flex items-start gap-1.5 pt-1">
                  <ShieldAlert size={13} className="shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                  <span>{t('textShare.accessWarning')}</span>
                </p>
              </div>
            )}
          </section>

          {/* ==================== RECEIVER CARD ==================== */}
          <section className="card reading-surface rounded-xl p-5 sm:p-6 shadow-sm border border-border-color">
            <div className="flex items-start gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 flex items-center justify-center text-emerald-700 dark:text-emerald-400 shrink-0">
                <Download size={18} />
              </div>
              <div>
                <h2 className="text-lg font-bold text-text-primary">
                  {t('textShare.receiverHeading')}
                </h2>
                <p className="text-xs sm:text-sm text-text-secondary mt-0.5">
                  {t('textShare.receiverSubtitle')}
                </p>
              </div>
            </div>

            {!retrieved ? (
              <form onSubmit={handleRetrieve} className="space-y-4">
                <div>
                  <label
                    htmlFor="share-code-input"
                    className="label"
                  >
                    {t('textShare.codeInputLabel')}
                  </label>
                  <input
                    id="share-code-input"
                    ref={codeInputRef}
                    type="text"
                    value={codeInput}
                    onChange={(e) => {
                      const cleaned = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);
                      setCodeInput(cleaned);
                      if (receiverError) setReceiverError('');
                    }}
                    placeholder="A7K9"
                    maxLength={CODE_LENGTH}
                    autoComplete="off"
                    spellCheck={false}
                    className="input-field font-mono text-lg sm:text-xl tracking-[0.35em] text-center uppercase h-12"
                  />
                  <p className="mt-1.5 text-[11px] text-text-secondary">
                    {t('textShare.codeHint')}
                  </p>
                </div>

                {receiverError && (
                  <div className="error-box" role="alert">
                    <AlertCircle size={15} className="shrink-0 mt-0.5" />
                    <span>{receiverError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={retrieving || codeInput.trim().length !== CODE_LENGTH}
                  className="btn btn-primary w-full sm:w-auto"
                >
                  {retrieving ? (
                    <>
                      <span className="spinner w-4 h-4 border-2" />
                      <span>{t('textShare.retrieving')}</span>
                    </>
                  ) : (
                    <>
                      <Download size={15} />
                      <span>{t('textShare.retrieveBtn')}</span>
                    </>
                  )}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold px-2 py-0.5 rounded bg-surface-100 dark:bg-surface-800 border border-border-color text-text-primary">
                      {retrieved.code}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 ${
                        retrieved.burned
                          ? 'text-amber-700 dark:text-amber-400 font-semibold'
                          : receiverExpired
                          ? 'text-red-600 dark:text-red-400 font-medium'
                          : 'text-text-secondary'
                      }`}
                    >
                      {retrieved.burned ? (
                        <>
                          <Flame size={12} />
                          <span>Self-destructed after viewing</span>
                        </>
                      ) : (
                        <>
                          <Clock size={12} />
                          {receiverExpired
                            ? t('textShare.codeExpiredShort')
                            : formatCountdown(receiverSecondsLeft)}
                        </>
                      )}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMonoView((prev) => !prev)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded border border-border-color bg-surface-100 dark:bg-surface-800 text-text-secondary hover:text-text-primary transition-colors cursor-pointer"
                    title={t('textShare.toggleFontTitle')}
                  >
                    {monoView ? <FileText size={12} /> : <Code2 size={12} />}
                    <span>{monoView ? t('textShare.readingFont') : t('textShare.codeFont')}</span>
                  </button>
                </div>

                {/* Rendered strictly as plain text — prevents XSS and script execution */}
                <div className="reading-content rounded-lg border border-border-color bg-surface-100 dark:bg-surface-900 p-4 max-h-[380px] overflow-auto">
                  <pre
                    className={`whitespace-pre-wrap break-words text-sm leading-relaxed text-text-primary ${
                      monoView ? 'font-mono' : 'font-sans'
                    }`}
                  >
                    {retrieved.content}
                  </pre>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    className="btn btn-primary"
                  >
                    {contentCopied ? <Check size={15} /> : <Copy size={15} />}
                    <span>
                      {contentCopied ? t('textShare.copiedBtn') : t('textShare.copyContentBtn')}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRetrieveAnother}
                    className="btn btn-secondary"
                  >
                    <RotateCcw size={15} />
                    <span>{t('textShare.retrieveAnotherBtn')}</span>
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
};
