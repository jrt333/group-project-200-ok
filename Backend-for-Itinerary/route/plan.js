import express from "express";
import {
  createPlanningTask,
  getMyRunningPlanningTaskCount,
  getPlanningTaskStatus,
  terminatePlanningTask,
} from "../controllers/planAIController.js";
import { getUserTrips, toggleFavourite} from "../controllers/planController.js";
import verifyToken from "../utils/verifyToken.js";

const planRoute = express.Router();

planRoute.get("/", verifyToken, getUserTrips);
planRoute.post("/planning-tasks", verifyToken, createPlanningTask);
planRoute.get("/planning-tasks/running/count", verifyToken, getMyRunningPlanningTaskCount);
planRoute.post("/planning-tasks/:taskId/terminate", verifyToken, terminatePlanningTask);
planRoute.get("/planning-tasks/:taskId", verifyToken, getPlanningTaskStatus);
planRoute.patch("/:tripId/favourite", verifyToken, toggleFavourite);

export default planRoute;
