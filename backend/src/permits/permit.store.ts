import mongoose from "mongoose";
import { UserModel } from "../users/user.model.js";
import type {
  PermitFile,
  PermitInput,
  PermitRecord,
  PermitStatus,
} from "./permit.js";

// Storage boundary for permits, so routes can be tested without MongoDB.
export interface PermitStore {
  get(userId: string): Promise<PermitRecord | null>;
  // Saves the permit as pending, replacing any earlier one (also an approved one).
  put(userId: string, input: PermitInput, now: Date): Promise<PermitRecord>;
  // Pending and approved permits, newest submission first.
  list(): Promise<PermitRecord[]>;
  getFile(userId: string): Promise<PermitFile | null>;
  review(
    userId: string,
    status: "approved" | "rejected",
    now: Date,
  ): Promise<PermitRecord | null>;
}

type PermitDoc = {
  number?: string;
  validUntil?: string;
  fileName?: string;
  fileData?: string;
  status?: PermitStatus;
  submittedAt?: Date;
  reviewedAt?: Date;
};

function toRecord(
  userId: string,
  permit: PermitDoc | undefined | null,
  hasFile: boolean,
): PermitRecord | null {
  if (!permit?.status || !permit.number || !permit.validUntil) return null;
  return {
    userId,
    number: permit.number,
    validUntil: permit.validUntil,
    fileName: permit.fileName ?? undefined,
    hasFile,
    status: permit.status,
    submittedAt: permit.submittedAt ?? new Date(0),
    reviewedAt: permit.reviewedAt ?? undefined,
  };
}

// fileData is never selected by default; hasFile comes from a separate flag.
export const mongoPermitStore: PermitStore = {
  async get(userId) {
    if (!mongoose.isValidObjectId(userId)) return null;
    const doc = await UserModel.findById(userId).select("permit");
    return toRecord(
      userId,
      doc?.permit as PermitDoc,
      Boolean(doc?.permit?.hasFile),
    );
  },
  async put(userId, input, now) {
    const permit = {
      number: input.number,
      validUntil: input.validUntil,
      fileName: input.fileName,
      fileData: input.fileData,
      hasFile: input.fileData !== undefined,
      status: "pending" as const,
      submittedAt: now,
    };
    const doc = await UserModel.findByIdAndUpdate(
      userId,
      { $set: { permit } },
      { returnDocument: "after", runValidators: true },
    ).select("permit");
    const record = toRecord(userId, doc?.permit as PermitDoc, permit.hasFile);
    if (!record) throw new Error("Permit could not be saved");
    return record;
  },
  async list() {
    const docs = await UserModel.find({
      "permit.status": { $in: ["pending", "approved"] },
    }).select("permit");
    return docs
      .map((doc) =>
        toRecord(
          doc.id as string,
          doc.permit as PermitDoc,
          Boolean(doc.permit?.hasFile),
        ),
      )
      .filter((record): record is PermitRecord => record !== null)
      .sort((a, b) => b.submittedAt.getTime() - a.submittedAt.getTime());
  },
  async getFile(userId) {
    if (!mongoose.isValidObjectId(userId)) return null;
    const doc = await UserModel.findById(userId).select("+permit.fileData");
    const permit = doc?.permit as PermitDoc | undefined;
    return permit?.fileData
      ? { fileName: permit.fileName ?? undefined, dataUrl: permit.fileData }
      : null;
  },
  async review(userId, status, now) {
    if (!mongoose.isValidObjectId(userId)) return null;
    const doc = await UserModel.findOneAndUpdate(
      { _id: userId, "permit.status": { $exists: true } },
      { $set: { "permit.status": status, "permit.reviewedAt": now } },
      { returnDocument: "after" },
    ).select("permit");
    return toRecord(
      userId,
      doc?.permit as PermitDoc,
      Boolean(doc?.permit?.hasFile),
    );
  },
};
