import express from "express";
import { getActivities } from "../controllers/activityController.js";

const activityRoute = express.Router();

activityRoute.get("/", getActivities);

export default activityRoute;
