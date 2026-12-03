import React, { useCallback, useEffect, useState } from 'react';
import {
  Cloud,
  CloudUpload,
  Download,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  deleteDriveBackup,
  downloadDriveBackup,
  DriveBackupFile,
  listDriveBackups,
  overwriteDriveBackup,
  signInWithGoogleDrive,
  signOutGoogleDrive,
  subscribeDriveAuth,
  uploadNewDriveBackup,
} from '../cloud/googleDriveSync';
import { SaveData } from '../types/game';

interface GoogleDriveSyncModalProps {
  save: SaveData;
  onRestoreSave: (restored: SaveData) => void;
  onClose: () => void;
}

type PendingAction =
  | { kind: 'overwrite'; file: DriveBackupFile }
  | { kind: 'restore'; file: DriveBackupFile }
  | { kind: 'delete'; file: DriveBackupFile };

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  return `${(bytes / 1024).toFixed(1)} KB`;
}

function formatDate(iso: string): string {
  if (!iso) return 'Unknown date';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

export const GoogleDriveSyncModal: React.FC<GoogleDriveSyncModalProps> = ({
  save,
  onRestoreSave,
  onClose,
}) => {
  const [user, setUser] = useState<User | null>(null);
  const [hasToken, setHasToken] = useState(false);
  const [backups, setBackups] = useState<DriveBackupFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<{
    text: string;
    tone: 'ok' | 'err' | 'info';
  } | null>(null);
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);

  const refreshFiles = useCallback(async () => {
    setLoading(true);
    try {
      const files = await listDriveBackups();
      setBackups(files);
      setStatusMessage(null);
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        setHasToken(false);
        setStatusMessage({
          text: 'Google Drive session expired. Please sign in with Google again to sync.',
          tone: 'info',
        });
      } else {
        setStatusMessage({
          text: err instanceof Error ? err.message : 'Could not list Google Drive backups.',
          tone: 'err',
        });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsub = subscribeDriveAuth((nextUser, tokenPresent) => {
      setUser(nextUser);
      setHasToken(tokenPresent);
      if (nextUser && tokenPresent) {
        void refreshFiles();
      } else if (!nextUser) {
        setBackups([]);
      }
    });
    return unsub;
  }, [refreshFiles]);

  const handleSignIn = async () => {
    setBusyAction('signin');
    setStatusMessage(null);
    try {
      await signInWithGoogleDrive();
      setHasToken(true);
      await refreshFiles();
      setStatusMessage({
        text: 'Connected to Google Drive.',
        tone: 'ok',
      });
    } catch (err) {
      setStatusMessage({
        text:
          err instanceof Error
            ? err.message
            : 'Google Sign-In failed or was cancelled.',
        tone: 'err',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSignOut = async () => {
    setBusyAction('signout');
    try {
      await signOutGoogleDrive();
      setBackups([]);
      setHasToken(false);
      setStatusMessage({
        text: 'Signed out. Your local career save remains active offline.',
        tone: 'info',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateNewBackup = async () => {
    setBusyAction('upload');
    setStatusMessage(null);
    try {
      const created = await uploadNewDriveBackup(save);
      setBackups((prev) => [created, ...prev.filter((f) => f.id !== created.id)]);
      setStatusMessage({
        text: `Saved "${created.name}" to your Google Drive.`,
        tone: 'ok',
      });
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        setHasToken(false);
        setStatusMessage({
          text: 'Google Drive token expired. Sign in again to upload.',
          tone: 'info',
        });
      } else {
        setStatusMessage({
          text: err instanceof Error ? err.message : 'Upload to Google Drive failed.',
          tone: 'err',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction) return;
    const action = pendingAction;
    setPendingAction(null);
    setBusyAction(action.kind);
    setStatusMessage(null);
    try {
      if (action.kind === 'overwrite') {
        const updated = await overwriteDriveBackup(action.file.id, save);
        setBackups((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
        setStatusMessage({
          text: `Updated "${updated.name}" in Google Drive.`,
          tone: 'ok',
        });
      } else if (action.kind === 'restore') {
        const { save: restored } = await downloadDriveBackup(action.file.id);
        onRestoreSave(restored);
        setStatusMessage({
          text: `Restored career & settings from "${action.file.name}".`,
          tone: 'ok',
        });
      } else if (action.kind === 'delete') {
        await deleteDriveBackup(action.file.id);
        setBackups((prev) => prev.filter((f) => f.id !== action.file.id));
        setStatusMessage({
          text: `Deleted "${action.file.name}" from Google Drive.`,
          tone: 'info',
        });
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'SESSION_EXPIRED') {
        setHasToken(false);
        setStatusMessage({
          text: 'Google Drive session expired. Please sign in again.',
          tone: 'info',
        });
      } else {
        setStatusMessage({
          text: err instanceof Error ? err.message : 'Google Drive action failed.',
          tone: 'err',
        });
      }
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Google Drive Cloud Save"
      data-testid="google-drive-modal"
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-6 bg-[#0B0F14]/92 safe-area-inset overflow-y-auto touch-pan-y"
    >
      <div className="w-full max-w-2xl rounded-lg bg-[#111720] border border-slate-700 p-4 sm:p-6 space-y-4 max-h-[92vh] overflow-y-auto touch-pan-y">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-sky-500/15 border border-sky-500/40 flex items-center justify-center shrink-0">
              <Cloud className="w-5 h-5 text-sky-400" />
            </div>
            <div>
              <h2 className="font-display text-lg sm:text-xl font-bold uppercase text-white leading-tight">
                Google Drive Cloud Save
              </h2>
              <p className="text-xs text-slate-400">
                Back up or restore your F1 Dirt Drift career, liveries, upgrades &amp; ghost laps
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Google Drive Cloud Save"
            className="p-2 rounded bg-[#1A222E] hover:bg-[#253041] text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Local Career Summary */}
        <div className="p-3 rounded bg-[#161E29] border border-slate-700 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div>
            <span className="text-slate-400 uppercase font-semibold mr-2">Current Local Save:</span>
            <span className="font-mono-num text-amber-400 font-bold">{save.credits.toLocaleString()} CR</span>
            <span className="text-slate-400 mx-2">·</span>
            <span className="text-white font-semibold">{save.totalWins} Wins</span>
            <span className="text-slate-400 mx-2">·</span>
            <span className="text-slate-300">{save.totalRaces} Races</span>
          </div>
          <span className="text-[11px] text-emerald-400 font-semibold">
            Offline play stays active without sign-in
          </span>
        </div>

        {statusMessage && (
          <div
            role="status"
            className={`px-3.5 py-2.5 rounded border text-xs ${
              statusMessage.tone === 'ok'
                ? 'bg-emerald-950/70 border-emerald-500/60 text-emerald-200'
                : statusMessage.tone === 'err'
                  ? 'bg-rose-950/70 border-rose-500/60 text-rose-200'
                  : 'bg-amber-950/70 border-amber-500/60 text-amber-200'
            }`}
          >
            {statusMessage.text}
          </div>
        )}

        {/* Auth / Signed-In Controls */}
        {!user || !hasToken ? (
          <div className="p-5 rounded-lg bg-[#0E141D] border border-slate-700 flex flex-col items-center text-center gap-3">
            <p className="text-xs sm:text-sm text-slate-300 max-w-md leading-relaxed">
              {user && !hasToken
                ? `Signed in as ${user.email ?? user.displayName ?? 'Google user'}. Re-authenticate to authorize Google Drive access for this session.`
                : 'Sign in with your Google account to save or restore F1 Dirt Drift backups directly in your Google Drive.'}
            </p>
            <button
              type="button"
              data-testid="google-drive-signin-btn"
              disabled={busyAction !== null}
              onClick={() => {
                void handleSignIn();
              }}
              className="gsi-material-button"
              aria-label="Sign in with Google"
            >
              <div className="gsi-material-button-content-wrapper">
                <div className="gsi-material-button-icon">
                  <svg viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                </div>
                <span className="gsi-material-button-contents">
                  {busyAction === 'signin' ? 'Signing in...' : 'Sign in with Google'}
                </span>
              </div>
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Account Bar + Primary Upload Action */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded bg-[#161E29] border border-slate-700">
              <div className="min-w-0">
                <div className="text-xs font-bold text-white truncate">
                  {user.displayName ?? 'Google Account Connected'}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {user.email ?? 'Drive authorized for this session'}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading || busyAction !== null}
                  onClick={() => {
                    void refreshFiles();
                  }}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#0E141D] hover:bg-slate-800 border border-slate-600 text-xs text-slate-200 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleCreateNewBackup();
                  }}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold uppercase text-xs cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  {busyAction === 'upload' ? 'Saving...' : 'Save New Backup'}
                </button>
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => {
                    void handleSignOut();
                  }}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded bg-[#0E141D] hover:bg-rose-950/60 border border-slate-700 text-xs text-slate-300 cursor-pointer"
                  aria-label="Sign out of Google Drive"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Sign Out</span>
                </button>
              </div>
            </div>

            {/* Backup File List */}
            <div className="rounded bg-[#0E141D] border border-slate-800 divide-y divide-slate-800 max-h-60 overflow-y-auto touch-pan-y">
              {loading && backups.length === 0 ? (
                <div className="p-4 text-center text-xs text-slate-400">
                  Loading F1 Dirt Drift backups from Google Drive…
                </div>
              ) : backups.length === 0 ? (
                <div className="p-5 text-center text-xs text-slate-400">
                  No F1 Dirt Drift cloud saves found yet. Click <strong>Save New Backup</strong> to upload your current career.
                </div>
              ) : (
                backups.map((file) => (
                  <div
                    key={file.id}
                    className="p-3 flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white truncate">{file.name}</div>
                      <div className="text-[11px] text-slate-400">
                        {formatDate(file.modifiedTime)} · {formatFileSize(file.sizeBytes)}
                      </div>
                      {file.description && (
                        <div className="text-[10px] text-slate-500 truncate max-w-sm">
                          {file.description}
                        </div>
                      )}
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setPendingAction({ kind: 'overwrite', file })}
                        className="px-2.5 py-1 rounded bg-[#161E29] hover:bg-amber-500/20 border border-slate-600 hover:border-amber-400 text-[11px] font-semibold text-amber-300 cursor-pointer"
                      >
                        Update
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setPendingAction({ kind: 'restore', file })}
                        className="flex items-center gap-1 px-2.5 py-1 rounded bg-sky-600 hover:bg-sky-500 text-[11px] font-bold text-white cursor-pointer"
                      >
                        <Download className="w-3 h-3" />
                        Restore
                      </button>
                      <button
                        type="button"
                        disabled={busyAction !== null}
                        onClick={() => setPendingAction({ kind: 'delete', file })}
                        aria-label={`Delete ${file.name}`}
                        className="p-1.5 rounded bg-[#161E29] hover:bg-rose-950 border border-slate-700 hover:border-rose-500 text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Explicit In-App Confirmation Dialog for Mutating / Destructive Operations */}
        {pendingAction && (
          <div
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm Google Drive operation"
            className="p-4 rounded-lg bg-[#161E29] border-2 border-amber-500 space-y-3"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-slate-200 space-y-1">
                <div className="font-display text-sm font-bold uppercase text-white">
                  {pendingAction.kind === 'overwrite'
                    ? 'Overwrite Google Drive Backup?'
                    : pendingAction.kind === 'restore'
                      ? 'Restore Cloud Save Over Local Progress?'
                      : 'Permanently Delete Backup from Google Drive?'}
                </div>
                <p className="text-slate-300 leading-relaxed">
                  {pendingAction.kind === 'overwrite'
                    ? `This will replace "${pendingAction.file.name}" in your Google Drive with your current local save (${save.credits} CR, ${save.totalWins} wins).`
                    : pendingAction.kind === 'restore'
                      ? `This will replace your current local career save on this device with the backup stored in "${pendingAction.file.name}".`
                      : `This will permanently delete "${pendingAction.file.name}" from your Google Drive.`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingAction(null)}
                className="px-3.5 py-1.5 rounded bg-[#0E141D] hover:bg-slate-800 border border-slate-600 text-xs font-semibold text-slate-200 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void executeConfirmedAction();
                }}
                className={`px-4 py-1.5 rounded font-display font-bold uppercase text-xs cursor-pointer ${
                  pendingAction.kind === 'delete'
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                }`}
              >
                {pendingAction.kind === 'delete'
                  ? 'Confirm Delete'
                  : pendingAction.kind === 'overwrite'
                    ? 'Confirm Update'
                    : 'Confirm Restore'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
