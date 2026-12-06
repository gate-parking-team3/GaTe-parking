import type { User } from "../types/auth";
import { apiClient } from "./client";

type LoginRequest = { email: string; password: string };
type LoginResponse = { token: string; user: User };
type MeResponse = { user: User };
type ActivateRequest = { token: string; password: string };
type ActivateResponse = { user: User };

type RegisterRequest = { name: string; email: string; password: string };
type RegisterResponse = { user: User };

export const authApi = {
  register: (data: RegisterRequest) =>
    apiClient.post<RegisterResponse>("/auth/register", data),
  login: (credentials: LoginRequest) =>
    apiClient.post<LoginResponse>("/auth/login", credentials),
  me: () => apiClient.get<MeResponse>("/auth/me"),
  activate: (data: ActivateRequest) =>
    apiClient.post<ActivateResponse>("/auth/activate", data),
};
