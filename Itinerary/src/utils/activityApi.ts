import axios from "axios";
import { BASE_URL } from "./config";

const client = () =>
  axios.create({
    baseURL: typeof BASE_URL === "string" ? BASE_URL.trim() : "",
    withCredentials: true,
  });

/** GET /api/v1/activities — { items: [...] } */
export async function fetchActivities(): Promise<unknown> {
  const { data } = await client().get("/activities");
  return data;
}
