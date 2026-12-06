import type { PermitFile, PermitRecord } from "./permit.js";
import type { PermitStore } from "./permit.store.js";

// In-memory PermitStore for tests.
export function memoryPermitStore(): PermitStore {
  const permits = new Map<
    string,
    { record: PermitRecord; file?: PermitFile }
  >();
  return {
    async get(userId) {
      return permits.get(userId)?.record ?? null;
    },
    async put(userId, input, now) {
      const record: PermitRecord = {
        userId,
        number: input.number,
        validUntil: input.validUntil,
        fileName: input.fileName,
        hasFile: input.fileData !== undefined,
        status: "pending",
        submittedAt: now,
      };
      permits.set(userId, {
        record,
        file: input.fileData
          ? { fileName: input.fileName, dataUrl: input.fileData }
          : undefined,
      });
      return record;
    },
    async list() {
      return [...permits.values()]
        .map((entry) => entry.record)
        .filter((record) => record.status !== "rejected")
        .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
    },
    async getFile(userId) {
      return permits.get(userId)?.file ?? null;
    },
    async review(userId, status, now) {
      const entry = permits.get(userId);
      if (!entry) return null;
      entry.record = { ...entry.record, status, reviewedAt: now };
      return entry.record;
    },
  };
}
