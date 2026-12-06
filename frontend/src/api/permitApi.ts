import { ApiError, apiClient, getToken } from "./client";

export type PermitStatus = "pending" | "approved" | "rejected";

export type Permit = {
  number: string;
  validUntil: string;
  fileName?: string | null;
  hasFile: boolean;
  status: PermitStatus;
  submittedAt: string;
  reviewedAt?: string | null;
};

export type AdminPermit = Permit & {
  userId: string;
  name: string;
  email: string;
};

export type PermitInput = {
  number: string;
  validUntil: string;
  fileName?: string;
  fileData?: string;
};

export const permitApi = {
  mine: () => apiClient.get<{ permit: Permit | null }>("/me/permit"),
  save: (data: PermitInput) =>
    apiClient.put<{ permit: Permit }>("/me/permit", data),
  list: () => apiClient.get<{ permits: AdminPermit[] }>("/admin/permits"),
  review: (userId: string, status: "approved" | "rejected") =>
    apiClient.patch<{ permit: AdminPermit }>(
      `/admin/permits/${encodeURIComponent(userId)}`,
      { status },
    ),
  /** The raw file needs the auth header, so it is fetched as a blob. */
  file: async (userId: string): Promise<Blob> => {
    const token = getToken();
    let response: Response;
    try {
      response = await fetch(
        `/api/admin/permits/${encodeURIComponent(userId)}/file`,
        { headers: token ? { Authorization: `Bearer ${token}` } : {} },
      );
    } catch {
      throw new ApiError("Cannot reach the server. Please try again.", 0);
    }
    if (!response.ok) {
      throw new ApiError(
        response.status === 404
          ? "No file was uploaded for this permit."
          : `Request failed with status ${response.status}`,
        response.status,
      );
    }
    return response.blob();
  },
};
