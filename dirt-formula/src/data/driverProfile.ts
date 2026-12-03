export const DEFAULT_DRIVER_NAME = 'YOU';
export const DRIVER_NAME_LIMIT = 24;

export function normalizeDriverName(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_DRIVER_NAME;
  const cleaned = value.normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/gu, '')
    .trim();
  return Array.from(cleaned).slice(0, DRIVER_NAME_LIMIT).join('').trimEnd() || DEFAULT_DRIVER_NAME;
}
