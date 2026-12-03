import { getApps, initializeApp, FirebaseApp } from 'firebase/app';
import {
  Auth,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { loadSaveData } from '../storage/saveSystem';
import { SaveData } from '../types/game';

export const GOOGLE_DRIVE_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
] as const;

export interface DriveBackupFile {
  id: string;
  name: string;
  modifiedTime: string;
  sizeBytes: number;
  description?: string;
}

export interface DriveBackupPayload {
  app: 'f1-dirt-drift';
  version: 1;
  exportedAt: string;
  summary: {
    credits: number;
    totalWins: number;
    totalRaces: number;
    selectedCarId: string;
    bestTracksCount: number;
  };
  save: SaveData;
}

const DRIVE_FILES_API = 'https://www.googleapis.com/drive/v3/files';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3/files';

let appInstance: FirebaseApp | null = null;
let authInstance: Auth | null = null;

// Strictly in-memory OAuth access token cache (never persisted to localStorage/sessionStorage)
let cachedAccessToken: string | null = null;

function ensureFirebaseAuth(): Auth {
  if (!appInstance) {
    const existing = getApps();
    appInstance = existing.length > 0 ? existing[0] : initializeApp(firebaseConfig);
  }
  if (!authInstance) {
    authInstance = getAuth(appInstance);
  }
  return authInstance;
}

export function subscribeDriveAuth(
  onUserChange: (user: User | null, hasToken: boolean) => void
): () => void {
  const auth = ensureFirebaseAuth();
  return onAuthStateChanged(auth, (user) => {
    if (!user) {
      cachedAccessToken = null;
    }
    onUserChange(user, Boolean(user && cachedAccessToken));
  });
}

export function getDriveAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentDriveUser(): User | null {
  try {
    return ensureFirebaseAuth().currentUser;
  } catch {
    return null;
  }
}

export async function signInWithGoogleDrive(): Promise<{
  user: User;
  accessToken: string;
}> {
  const auth = ensureFirebaseAuth();
  const provider = new GoogleAuthProvider();
  for (const scope of GOOGLE_DRIVE_SCOPES) {
    provider.addScope(scope);
  }
  provider.setCustomParameters({ prompt: 'select_account' });

  const result = await signInWithPopup(auth, provider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  const accessToken = credential?.accessToken ?? null;
  if (!accessToken) {
    throw new Error(
      'Google Sign-In completed, but no Google Drive access token was issued. Please allow Drive permissions and try again.'
    );
  }
  cachedAccessToken = accessToken;
  return { user: result.user, accessToken };
}

export async function signOutGoogleDrive(): Promise<void> {
  cachedAccessToken = null;
  const auth = ensureFirebaseAuth();
  await signOut(auth);
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!cachedAccessToken) {
    throw new Error('SESSION_EXPIRED');
  }
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${cachedAccessToken}`);
  const resp = await fetch(url, { ...init, headers });
  if (resp.status === 401) {
    cachedAccessToken = null;
    throw new Error('SESSION_EXPIRED');
  }
  if (!resp.ok) {
    let detail = `Google Drive request failed (${resp.status})`;
    try {
      const errJson = (await resp.json()) as { error?: { message?: string } };
      if (errJson?.error?.message) detail = errJson.error.message;
    } catch {
      // Ignore parse error
    }
    throw new Error(detail);
  }
  return resp;
}

function buildPayload(save: SaveData): DriveBackupPayload {
  return {
    app: 'f1-dirt-drift',
    version: 1,
    exportedAt: new Date().toISOString(),
    summary: {
      credits: save.credits,
      totalWins: save.totalWins,
      totalRaces: save.totalRaces,
      selectedCarId: save.selectedCarId,
      bestTracksCount: Object.keys(save.bestLapsByTrack ?? {}).length,
    },
    save,
  };
}

export async function listDriveBackups(): Promise<DriveBackupFile[]> {
  const q = encodeURIComponent(
    "trashed = false and (name contains 'f1-dirt-drift' or appProperties has { key='app' and value='f1-dirt-drift' })"
  );
  const fields = encodeURIComponent('files(id,name,modifiedTime,size,description)');
  const url = `${DRIVE_FILES_API}?q=${q}&orderBy=modifiedTime%20desc&pageSize=20&fields=${fields}`;
  const resp = await driveFetch(url);
  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      modifiedTime?: string;
      size?: string;
      description?: string;
    }>;
  };
  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime ?? '',
    sizeBytes: Number(f.size ?? 0),
    description: f.description,
  }));
}

export async function uploadNewDriveBackup(
  save: SaveData,
  customName?: string
): Promise<DriveBackupFile> {
  const payload = buildPayload(save);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
  const fileName = customName?.trim() || `f1-dirt-drift-save-${stamp}.json`;
  const metadata = {
    name: fileName,
    mimeType: 'application/json',
    description: `F1 Dirt Drift Career Save (${save.credits} CR, ${save.totalWins} Wins, ${save.totalRaces} Races)`,
    appProperties: {
      app: 'f1-dirt-drift',
      version: '1',
    },
  };

  const boundary = `f1dd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  const body =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${JSON.stringify(payload, null, 2)}\r\n` +
    `--${boundary}--`;

  const resp = await driveFetch(
    `${DRIVE_UPLOAD_API}?uploadType=multipart&fields=id,name,modifiedTime,size,description`,
    {
      method: 'POST',
      headers: {
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body,
    }
  );
  const f = (await resp.json()) as {
    id: string;
    name: string;
    modifiedTime?: string;
    size?: string;
    description?: string;
  };
  return {
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime ?? new Date().toISOString(),
    sizeBytes: Number(f.size ?? body.length),
    description: f.description,
  };
}

export async function overwriteDriveBackup(
  fileId: string,
  save: SaveData
): Promise<DriveBackupFile> {
  const payload = buildPayload(save);
  const resp = await driveFetch(
    `${DRIVE_UPLOAD_API}/${encodeURIComponent(fileId)}?uploadType=media&fields=id,name,modifiedTime,size,description`,
    {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify(payload, null, 2),
    }
  );
  const f = (await resp.json()) as {
    id: string;
    name: string;
    modifiedTime?: string;
    size?: string;
    description?: string;
  };
  return {
    id: f.id,
    name: f.name,
    modifiedTime: f.modifiedTime ?? new Date().toISOString(),
    sizeBytes: Number(f.size ?? 0),
    description: f.description,
  };
}

export async function downloadDriveBackup(fileId: string): Promise<{
  save: SaveData;
  exportedAt?: string;
}> {
  const resp = await driveFetch(
    `${DRIVE_FILES_API}/${encodeURIComponent(fileId)}?alt=media`
  );
  const raw = (await resp.json()) as Partial<DriveBackupPayload> & Partial<SaveData>;
  const saveObj =
    raw && typeof raw === 'object' && 'save' in raw && raw.save
      ? raw.save
      : raw;
  if (!saveObj || typeof saveObj !== 'object' || !('selectedCarId' in saveObj)) {
    throw new Error('The selected Drive file is not a valid F1 Dirt Drift save backup.');
  }
  const normalized = loadSaveData({ getItem: () => JSON.stringify(saveObj) });
  return {
    save: normalized,
    exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined,
  };
}

export async function deleteDriveBackup(fileId: string): Promise<void> {
  await driveFetch(`${DRIVE_FILES_API}/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
}
