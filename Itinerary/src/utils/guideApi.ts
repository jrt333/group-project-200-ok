import axios from "axios";
import { BASE_URL } from "./config";

const client = (token?: string) => {
  const base = typeof BASE_URL === "string" ? BASE_URL.trim() : "";
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return axios.create({
    baseURL: base,
    headers,
    withCredentials: true,
  });
};

/** GET /api/v1/guide/invitations/pending — array of task rows (+ _id) */
export async function fetchPendingInvitations(token?: string): Promise<Record<string, unknown>[]> {
  const { data } = await client(token).get("/guide/invitations/pending");
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

/** PATCH /api/v1/guide/invitations/:id/accept */
export async function acceptInvitationApi(
  invitationId: string,
  token?: string
): Promise<unknown> {
  const { data } = await client(token).patch(
    `/guide/invitations/${encodeURIComponent(invitationId)}/accept`
  );
  return data;
}

/** GET /api/v1/guide/invitations/active */
export async function fetchActiveTrips(token?: string): Promise<Record<string, unknown>[]> {
  const { data } = await client(token).get("/guide/invitations/active");
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}

/** PATCH /api/v1/guide/invitations/:id/complete */
export async function completeTripApi(invitationId: string, token?: string): Promise<unknown> {
  const { data } = await client(token).patch(
    `/guide/invitations/${encodeURIComponent(invitationId)}/complete`
  );
  return data;
}

/** GET /api/v1/guide/invitations/completed */
export async function fetchCompletedTrips(token?: string): Promise<Record<string, unknown>[]> {
  const { data } = await client(token).get("/guide/invitations/completed");
  return Array.isArray(data) ? (data as Record<string, unknown>[]) : [];
}
