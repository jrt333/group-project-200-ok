import express from "express";
import verifyToken from "../utils/verifyToken.js";

import {
  getPendingInvitations,
  acceptInvitation,
  getActiveTrips,
  completeTrip,
  getCompletedTrips,
} from "../controllers/guideController.js";

const guideRoute = express.Router();

guideRoute.get("/pending", verifyToken, getPendingInvitations);
guideRoute.patch("/:id/accept", verifyToken, acceptInvitation);
guideRoute.get("/active", verifyToken, getActiveTrips);
guideRoute.patch("/:id/complete", verifyToken, completeTrip);
guideRoute.get("/completed", verifyToken, getCompletedTrips);

export default guideRoute;
