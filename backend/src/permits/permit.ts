// Disabled-parking permit: what a user submits, how it is validated, and who is entitled.
export const PERMIT_STATUSES = ["pending", "approved", "rejected"] as const;
export type PermitStatus = (typeof PERMIT_STATUSES)[number];

export type PermitInput = {
  number: string;
  validUntil: string; // YYYY-MM-DD
  fileName?: string;
  fileData?: string; // data URL, validated by parsePermitInput
};

// What the API shows. The file itself is never part of it.
export type PermitRecord = {
  userId: string;
  number: string;
  validUntil: string;
  fileName?: string;
  hasFile: boolean;
  status: PermitStatus;
  submittedAt: Date;
  reviewedAt?: Date;
};

export type PermitFile = { fileName?: string; dataUrl: string };

export const MAX_FILE_BYTES = 1.5 * 1024 * 1024;
const MAX_DATA_URL_LENGTH = Math.ceil((MAX_FILE_BYTES * 4) / 3) + 100;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DATA_URL_PATTERN =
  /^data:(image\/jpeg|image\/png|application\/pdf);base64,([A-Za-z0-9+/]+={0,2})$/;
const MAGIC: Record<string, number[]> = {
  "image/jpeg": [0xff, 0xd8, 0xff],
  "image/png": [0x89, 0x50, 0x4e, 0x47],
  "application/pdf": [0x25, 0x50, 0x44, 0x46],
};
const ALLOWED_FIELDS = ["number", "validUntil", "fileName", "fileData"];

export function todayString(now: Date): string {
  return now.toISOString().slice(0, 10);
}

// Entitled to disabled spots: approved and not expired (valid through validUntil).
export function isEntitled(
  permit: Pick<PermitRecord, "status" | "validUntil"> | null,
  now: Date,
): boolean {
  return (
    permit !== null &&
    permit.status === "approved" &&
    permit.validUntil >= todayString(now)
  );
}

type Parsed = { ok: true; value: PermitInput } | { ok: false; error: string };

function isRealDate(value: string): boolean {
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && todayString(date) === value;
}

export function parsePermitInput(body: unknown, now: Date): Parsed {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { ok: false, error: "Send a JSON object" };
  }
  const input = body as Record<string, unknown>;
  const unknown = Object.keys(input).find(
    (key) => !ALLOWED_FIELDS.includes(key),
  );
  if (unknown) return { ok: false, error: `Unknown field: ${unknown}` };

  const number = typeof input.number === "string" ? input.number.trim() : "";
  if (number.length < 1 || number.length > 50) {
    return {
      ok: false,
      error: "Permit number is required (max 50 characters)",
    };
  }
  const validUntil = input.validUntil;
  if (
    typeof validUntil !== "string" ||
    !DATE_PATTERN.test(validUntil) ||
    !isRealDate(validUntil)
  ) {
    return { ok: false, error: "validUntil must be a date (YYYY-MM-DD)" };
  }
  if (validUntil <= todayString(now)) {
    return { ok: false, error: "validUntil must be in the future" };
  }
  const value: PermitInput = { number, validUntil };

  if (input.fileName !== undefined) {
    if (
      typeof input.fileName !== "string" ||
      input.fileName.length > 120 ||
      [...input.fileName].some((char) => char.charCodeAt(0) < 32)
    ) {
      return {
        ok: false,
        error: "fileName must be text of at most 120 characters",
      };
    }
    value.fileName = input.fileName;
  }
  if (input.fileData !== undefined) {
    const error = checkFileData(input.fileData);
    if (error) return { ok: false, error };
    value.fileData = input.fileData as string;
  }
  return { ok: true, value };
}

function checkFileData(data: unknown): string | null {
  const invalid = "fileData must be a JPEG, PNG or PDF data URL (max 1.5 MB)";
  if (typeof data !== "string" || data.length > MAX_DATA_URL_LENGTH) {
    return invalid;
  }
  const parts = splitDataUrl(data);
  if (!parts || parts.base64.length % 4 !== 0) return invalid;
  const { bytes } = parts;
  if (bytes.length === 0 || bytes.length > MAX_FILE_BYTES) return invalid;
  const magic = MAGIC[parts.mime] ?? [];
  if (!magic.every((byte, index) => bytes[index] === byte)) return invalid;
  return null;
}

export function toPublicPermit(permit: PermitRecord) {
  return {
    number: permit.number,
    validUntil: permit.validUntil,
    fileName: permit.fileName,
    hasFile: permit.hasFile,
    status: permit.status,
    submittedAt: permit.submittedAt.toISOString(),
    reviewedAt: permit.reviewedAt?.toISOString(),
  };
}

// Content-Type for the admin file download, taken from the (already validated) data URL.
export function splitDataUrl(dataUrl: string): {
  mime: string;
  base64: string;
  bytes: Buffer;
} | null {
  const match = DATA_URL_PATTERN.exec(dataUrl);
  const [, mime, base64] = match ?? [];
  return mime && base64
    ? { mime, base64, bytes: Buffer.from(base64, "base64") }
    : null;
}
