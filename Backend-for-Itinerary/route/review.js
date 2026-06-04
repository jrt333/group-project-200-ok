import express from "express";
import verifyToken from "../utils/verifyToken.js";
import {
  createTaskReview,
  getTaskReview,
  getGuideReviews,
} from "../controllers/reviewController.js";

const taskReviewRoute = express.Router();
taskReviewRoute.post("/:taskId/reviews", verifyToken, createTaskReview);
taskReviewRoute.get("/:taskId/review", verifyToken, getTaskReview);

const guideReviewRoute = express.Router();
guideReviewRoute.get("/:guide_id/reviews", verifyToken, getGuideReviews);

export { taskReviewRoute, guideReviewRoute };