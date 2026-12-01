import type { HistoryRecord } from "../types/history";
import { apiClient } from "./client";

export const historyApi = {
  list: () => apiClient.get<HistoryRecord[]>("/history"),
};
