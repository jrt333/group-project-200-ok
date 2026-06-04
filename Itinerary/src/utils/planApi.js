import axios from "axios";
import { BASE_URL } from "./config";

/**
 * POST /api/v1/trips/planning-tasks
 * Creates an async planning task. Returns { taskId, status, createdAt }.
 */
export const createPlanningTask = async (payload, token) => {
  const res = await axios.post(`${BASE_URL}/trips/planning-tasks`, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
};

/**
 * GET /api/v1/trips/planning-tasks/:taskId
 * Polls task status. When status === 2, result contains the full itinerary tree.
 */
export const getPlanningTaskStatus = async (taskId, token) => {
  const res = await axios.get(`${BASE_URL}/trips/planning-tasks/${taskId}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
};

/**
 * GET /api/v1/trips
 * Fetches the current user's trip history.
 */
export const fetchUserTrips = async (token) => {
  const res = await axios.get(`${BASE_URL}/trips`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data;
};
/**
 * GET /api/v1/trips/planning-tasks/running/count
 * Get number of running tasks
 */
export const getRunningTaskCount = async (token) => {
  const res = await axios.get(
    `${BASE_URL}/trips/planning-tasks/running/count`,
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return res.data;
};

/**
 * POST /api/v1/trips/planning-tasks/:taskId/terminate
 * Terminate a running task
 */
export const terminatePlanningTask = async (taskId, token) => {
  const res = await axios.post(
    `${BASE_URL}/trips/planning-tasks/${taskId}/terminate`,
    {},
    {
      headers: { Authorization: `Bearer ${token}` },
    }
  );
  return res.data;
};