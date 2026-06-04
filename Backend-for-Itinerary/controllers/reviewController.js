import mongoose from "mongoose";
import Review from "../models/Review.js";
import Invitation from "../models/Invitation.js";
import User from "../models/User.js";
import { validateRequest } from "../utils/yupValidate.js";
import {
  createTaskReviewBodySchema,
  guideIdParamsSchema,
  pageQuerySchema,
  taskIdParamsSchema,
} from "../validation/reviewSchemas.js";

/**
 * POST /api/v1/tasks/:taskId/reviews
 * Create a review for a completed invitation.
 * params: taskId (invitationId)
 * body: serviceAttitude, professionalExplanation, itineraryControl, professionalism (1-5), comment (optional)
 * success: 201 — returns the newly created review
 * failure: 400 invalid input | 403 not owner or invitation not completed | 404 invitation not found | 409 review already exists | 500 server error
 */
export const createTaskReview = async (req, res) => {
  const ok = await validateRequest(res, req, {
    params: taskIdParamsSchema,
    body: createTaskReviewBodySchema,
  });
  if (!ok) return;

  const { taskId } = req.params;
  const touristId = req.user._id;

  try {
    // 1. Find the invitation
    const invitation = await Invitation.findById(taskId);
    if (!invitation) {
      return res.status(404).json({ code: 404, msg: "Invitation not found." });
    }

    // 2. Only the tourist who owns this invitation can submit a review
    if (invitation.touristId.toString() !== touristId.toString()) {
      return res.status(403).json({ code: 403, msg: "You are not the owner of this invitation." });
    }

    // 3. Invitation must be in completed status
    if (invitation.status !== "completed") {
      return res.status(403).json({ code: 403, msg: "You can only review a completed invitation." });
    }

    // 4. Prevent duplicate reviews for the same invitation
    const existing = await Review.findOne({ invitationId: taskId });
    if (existing) {
      return res.status(409).json({
        code: 409,
        msg: "A review for this invitation has already been submitted.",
      });
    }

    // 5. Ensure all four rating fields are provided
    const { serviceAttitude, professionalExplanation, itineraryControl, professionalism, comment } =
      req.body;
    const missingFields = [];
    if (!serviceAttitude) missingFields.push("serviceAttitude");
    if (!professionalExplanation) missingFields.push("professionalExplanation");
    if (!itineraryControl) missingFields.push("itineraryControl");
    if (!professionalism) missingFields.push("professionalism");
    if (missingFields.length > 0) {
      return res.status(400).json({
        code: 400,
        msg: `Missing required rating fields: ${missingFields.join(", ")}.`,
      });
    }

    // 6. Create the review document
    const review = await Review.create({
      invitationId: taskId,
      tripId: invitation.tripId,
      touristId,
      guideId: invitation.guideId,
      ratings: { serviceAttitude, professionalExplanation, itineraryControl, professionalism },
      comment: comment || "",
    });

    // 7. Fetch guide and tourist info for the response
    const guide = await User.findById(invitation.guideId).select("username photo");
    const tourist = await User.findById(touristId).select("username photo");

    return res.status(201).json({
      reviewId: review._id,
      taskId,
      guideId: invitation.guideId,
      guideDisplayName: guide?.username || null,
      guideAvatarUrl: guide?.photo || null,
      reviewerDisplayName: tourist?.username || null,
      reviewerAvatarUrl: tourist?.photo || null,
      overallRating: review.overallRating,
      createdAt: review.createdAt,
    });
  } catch (err) {
    console.error("createTaskReview error:", err);
    return res.status(500).json({ code: 500, msg: "Unexpected server failure." });
  }
};

/**
 * GET /api/v1/tasks/:taskId/review
 * Retrieve the review submitted for a specific completed invitation.
 * params: taskId (invitationId)
 * success: 200 — returns review detail
 * failure: 404 review not found | 500 server error
 */
export const getTaskReview = async (req, res) => {
  const ok = await validateRequest(res, req, { params: taskIdParamsSchema });
  if (!ok) return;

  const { taskId } = req.params;

  try {
    const review = await Review.findOne({ invitationId: taskId })
      .populate("touristId", "username photo")
      .populate("guideId", "username photo");

    if (!review) {
      return res.status(404).json({
        code: 404,
        msg: "No review has been found for the requested invitation.",
      });
    }

    return res.status(200).json({
      taskId,
      reviewId: review._id,
      tourist: {
        userId: review.touristId._id,
        username: review.touristId.username,
        avatarUrl: review.touristId.photo || null,
      },
      guide: {
        userId: review.guideId._id,
        username: review.guideId.username,
        avatarUrl: review.guideId.photo || null,
      },
      ratings: review.ratings,
      overallRating: review.overallRating,
      comment: review.comment,
      createdAt: review.createdAt,
    });
  } catch (err) {
    console.error("getTaskReview error:", err);
    return res.status(500).json({ code: 500, msg: "Unexpected server failure." });
  }
};

/**
 * GET /api/v1/guides/:guide_id/reviews
 * Retrieve aggregated ratings and paginated review list for a specific guide.
 * params: guide_id
 * query: page (default 1), limit (default 20, max 100)
 * success: 200 — returns guide rating summary + review list + pagination
 * failure: 404 guide not found | 500 server error
 */
export const getGuideReviews = async (req, res) => {
  const ok = await validateRequest(res, req, {
    params: guideIdParamsSchema,
    query: pageQuerySchema,
  });
  if (!ok) return;

  const { guide_id } = req.params;
  const page = req.query.page;
  const limit = req.query.limit;
  const skip = (page - 1) * limit;

  try {
    // 1. Check the guide exists
    const guide = await User.findById(guide_id).select("username photo");
    if (!guide) {
      return res.status(404).json({ code: 404, msg: "Guide not found." });
    }

    // 2. Aggregate overall and sub-category averages
    const aggregation = await Review.aggregate([
      { $match: { guideId: new mongoose.Types.ObjectId(guide_id) } },
      {
        $group: {
          _id: null,
          totalCount: { $sum: 1 },
          averageRating: { $avg: "$overallRating" },
          avgServiceAttitude: { $avg: "$ratings.serviceAttitude" },
          avgProfessionalExplanation: { $avg: "$ratings.professionalExplanation" },
          avgItineraryControl: { $avg: "$ratings.itineraryControl" },
          avgProfessionalism: { $avg: "$ratings.professionalism" },
        },
      },
    ]);

    const stats = aggregation[0] || {
      totalCount: 0,
      averageRating: 0,
      avgServiceAttitude: 0,
      avgProfessionalExplanation: 0,
      avgItineraryControl: 0,
      avgProfessionalism: 0,
    };

    const round1 = (n) => Math.round(n * 10) / 10;

    // 3. Fetch paginated reviews with tourist info
    const reviews = await Review.find({ guideId: guide_id })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate("touristId", "username photo");

    const formattedReviews = reviews.map((r) => ({
      id: r._id,
      reviewerDisplayName: r.touristId?.username || null,
      reviewerAvatarUrl: r.touristId?.photo || null,
      rating: r.overallRating,
      comment: r.comment,
      createdAt: r.createdAt,
    }));

    return res.status(200).json({
      guide: {
        id: guide._id,
        displayName: guide.username,
        avatarUrl: guide.photo || null,
        overallRating: round1(stats.averageRating),
      },
      categoryRatings: {
        serviceAttitude: round1(stats.avgServiceAttitude),
        professionalExplanation: round1(stats.avgProfessionalExplanation),
        itineraryControl: round1(stats.avgItineraryControl),
        professionalism: round1(stats.avgProfessionalism),
      },
      reviews: formattedReviews,
      pagination: {
        totalCount: stats.totalCount,
        page,
        limit,
        hasNext: skip + formattedReviews.length < stats.totalCount,
        hasPrev: page > 1,
      },
    });
  } catch (err) {
    console.error("getGuideReviews error:", err);
    return res.status(500).json({ code: 500, msg: "Unexpected server failure." });
  }
};