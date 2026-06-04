import axios from "axios";
import { BASE_URL } from "./config";
import type {
  GuideSearchQuery,
  InvitationBody,
  PageQuery,
  TouristGuideListResponse,
  TouristInvitationListResponse,
  TouristInvitationResponse,
} from "../types/api";

/** Tourist routes 挂在 /api/v1/tourist（REACT_APP_BASE_URL 默认是 /api/v1） */
export function getTouristApiBase(): string {
  const b = typeof BASE_URL === "string" ? BASE_URL.trim() : "";
  if (!b) {
    return "";
  }
  if (b.includes("/api/v1")) {
    return b.replace(/\/api\/v1\/?$/, "/api/v1/tourist");
  }
  return `${b.replace(/\/$/, "")}/api/v1/tourist`;
}

const client = (token?: string) => {
  const base = getTouristApiBase();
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

/** GET /api/v1/tourist/guides */
export async function fetchTouristGuides(
  params: GuideSearchQuery = {},
  token?: string
): Promise<TouristGuideListResponse> {
  const { data } = await client(token).get("/guides", { params });
  return data as TouristGuideListResponse;
}

/** GET /api/v1/tourist/invitations — current tourist invitations */
export async function fetchTouristInvitations(
  params: PageQuery & { tripId?: string; status?: string } = {},
  token?: string
): Promise<TouristInvitationListResponse> {
  const { data } = await client(token).get("/invitations", { params });
  return data as TouristInvitationListResponse;
}

/** POST /api/v1/tourist/invitations — body: { tripId, guideId?, message? } */
export async function postInvitation(
  body: InvitationBody,
  token?: string
): Promise<TouristInvitationResponse> {
  const { data } = await client(token).post("/invitations", body);
  return data as TouristInvitationResponse;
}

/** DELETE /api/v1/tourist/invitations/:id */
export async function deleteInvitation(
  invitationId: string,
  token?: string
): Promise<TouristInvitationResponse> {
  const { data } = await client(token).delete(
    `/invitations/${encodeURIComponent(invitationId)}`
  );
  return data as TouristInvitationResponse;
}
