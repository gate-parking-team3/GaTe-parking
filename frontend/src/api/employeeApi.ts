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

export type ListEmployeesResponse = {
  employees: User[];
};

export const employeeApi = {
  list: () => apiClient.get<ListEmployeesResponse>("/admin/employees"),
  register: (data: RegisterEmployeeRequest) =>
    apiClient.post<RegisterEmployeeResponse>("/admin/employees", data),
};
