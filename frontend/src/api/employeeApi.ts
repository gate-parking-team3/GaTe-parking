import type { User } from "../types/auth";
import { apiClient } from "./client";

export type RegisterEmployeeRequest = {
  name: string;
  email: string;
};

export type RegisterEmployeeResponse = {
  employee: User;
  /** One-time activation token; the server cannot show it again. */
  invitation: { token: string; expiresAt: string };
};

export type EmployeeChanges = Partial<Pick<User, "role" | "status">>;

export type NewInvitationResponse = {
  invitation: { token: string; expiresAt: string };
};

export type ListEmployeesResponse = {
  employees: User[];
};

export const employeeApi = {
  list: () => apiClient.get<ListEmployeesResponse>("/admin/employees"),
  update: (id: string, changes: EmployeeChanges) =>
    apiClient.patch<{ employee: User }>(
      `/admin/employees/${encodeURIComponent(id)}`,
      changes,
    ),
  remove: (id: string) =>
    apiClient.delete(`/admin/employees/${encodeURIComponent(id)}`),
  newInvitation: (id: string) =>
    apiClient.post<NewInvitationResponse>(
      `/admin/employees/${encodeURIComponent(id)}/invitation`,
      {},
    ),
  register: (data: RegisterEmployeeRequest) =>
    apiClient.post<RegisterEmployeeResponse>("/admin/employees", data),
};
