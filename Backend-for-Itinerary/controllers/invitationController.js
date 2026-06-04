import Invitation from "../models/Invitation.js";
import GuideProfile from "../models/GuideProfile.js";
import Review from "../models/Review.js";
import User from "../models/User.js";
import Trip from "../models/Trip.js";
import { validateRequest } from "../utils/yupValidate.js";
import {
  invitationIdParamsSchema,
  issueInvitationBodySchema,
  listInvitationsQuerySchema,
  searchGuidesQuerySchema,
} from "../validation/invitationSchemas.js";

const formatPagination = (totalCount, page, limit, itemCount) => ({
  totalCount,
  page,
  limit,
  hasNext: page * limit < totalCount,
  hasPrev: page > 1,
  hasMore: (page - 1) * limit + itemCount < totalCount,
});

const formatInvitation = (invitation) => ({
  _id: invitation._id,
  id: invitation._id,
  touristId: invitation.touristId,
  guideId: invitation.guideId?._id || invitation.guideId || null,
  guideName: invitation.guideId?.username || "",
  guideEmail: invitation.guideId?.email || "",
  guidePhone: invitation.guideId?.phone || "",
  guidePhoto: invitation.guideId?.photo || "",
  tripId: invitation.tripId?._id || invitation.tripId,
  tripTitle: invitation.tripId?.title || "",
  region: invitation.tripId?.destination || "",
  type: invitation.type,
  message: invitation.message,
  status: invitation.status,
  acceptedAt: invitation.acceptedAt,
  completedAt: invitation.completedAt,
  createdAt: invitation.createdAt,
  updatedAt: invitation.updatedAt,
});

/**
 * Creates or updates a tourist invitation for one trip.
 * body: { tripId, guideId?, message? }; missing guideId creates a public invitation.
 * success: 201 for new invitation, 200 for pending invitation update; failure: 400/401/403/404/409.
 */
export const issueInvitation = async (req, res) => {
  try {
    const isValid = await validateRequest(res, req, {
      body: issueInvitationBodySchema,
    });
    if (!isValid) {
      return;
    }

    const touristId = req.user?._id;
    if (!touristId) {
      return res.status(401).json({ code: 401, msg: "Unauthorized" });
    }
    if (req.user.role !== "tourist") {
      return res.status(403).json({ code: 403, msg: "Only tourists can publish invitations" });
    }

    const { tripId, guideId, message = "" } = req.body;
    const trip = await Trip.findOne({ _id: tripId, userId: touristId }).lean();
    if (!trip) {
      return res.status(404).json({ code: 404, msg: "Trip not found for current tourist" });
    }

    if (guideId) {
      const guide = await User.findOne({ _id: guideId, role: "guide" }).lean();
      const profile = await GuideProfile.findOne({ userId: guideId }).lean();
      if (!guide || !profile) {
        return res.status(404).json({ code: 404, msg: "Guide not found" });
      }
    }

    const activeInvitation = await Invitation.findOne({
      touristId,
      tripId,
      status: "active",
    });
    if (activeInvitation) {
      return res.status(409).json({
        code: 409,
        msg: "This trip already has an accepted guide invitation",
      });
    }

    const existingPending = await Invitation.findOne({
      touristId,
      tripId,
      status: "pending",
    });

    if (existingPending) {
      existingPending.guideId = guideId || null;
      existingPending.type = guideId ? "specific" : "public";
      existingPending.message = message;
      await existingPending.save();

      const populated = await Invitation.findById(existingPending._id)
        .populate("guideId", "username email phone photo")
        .populate("tripId", "title destination")
        .lean();

      return res.status(200).json({
        message: "Invitation updated successfully",
        invitation: formatInvitation(populated),
      });
    }

    const invitation = await Invitation.create({
      touristId,
      guideId: guideId || null,
      tripId,
      type: guideId ? "specific" : "public",
      message: message || "",
      status: "pending",
    });

    const populated = await Invitation.findById(invitation._id)
      .populate("guideId", "username email phone photo")
      .populate("tripId", "title destination")
      .lean();

    return res.status(201).json({
      message: "Invitation created successfully",
      invitation: formatInvitation(populated),
    });
  } catch (err) {
    return res.status(500).json({
      code: 500,
      msg: "Failed to create invitation",
      error: err.message,
    });
  }
};

/**
 * Withdraws a pending invitation owned by the current tourist.
 * params: { id }; success: status becomes withdrawn; failure: 400/401/404/409.
 */
export const revokeInvitation = async (req, res) => {
  try {
    const isValid = await validateRequest(res, req, {
      params: invitationIdParamsSchema,
    });
    if (!isValid) {
      return;
    }

    const touristId = req.user?._id;
    if (!touristId) {
      return res.status(401).json({ code: 401, msg: "Unauthorized" });
    }

    const { id } = req.params;
    const invitation = await Invitation.findOne({ _id: id, touristId });
    if (!invitation) {
      return res.status(404).json({ code: 404, msg: "Invitation not found" });
    }
    if (invitation.status !== "pending") {
      return res.status(409).json({
        code: 409,
        msg: "Only pending invitations can be withdrawn",
      });
    }

    invitation.status = "withdrawn";
    await invitation.save();

    return res.status(200).json({
      message: "Invitation successfully revoked.",
      invitation: formatInvitation(invitation.toObject()),
    });
  } catch (err) {
    return res.status(500).json({
      code: 500,
      msg: "Failed to revoke invitation",
      error: err.message,
    });
  }
};

/**
 * Lists current tourist's invitations.
 * query: { tripId?, status?, page?, limit? }; success: invitations + pagination.
 */
export const listTouristInvitations = async (req, res) => {
  try {
    const isValid = await validateRequest(res, req, {
      query: listInvitationsQuerySchema,
    });
    if (!isValid) {
      return;
    }

    const touristId = req.user?._id;
    if (!touristId) {
      return res.status(401).json({ code: 401, msg: "Unauthorized" });
    }

    const page = req.query.page || 1;
    const limit = req.query.limit || 20;
    const skip = (page - 1) * limit;
    const filter = { touristId };

    if (req.query.tripId) {
      filter.tripId = req.query.tripId;
    }
    if (req.query.status) {
      filter.status = req.query.status;
    }

    const totalCount = await Invitation.countDocuments(filter);
    const invitations = await Invitation.find(filter)
      .populate("guideId", "username email phone photo")
      .populate("tripId", "title destination")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    return res.status(200).json({
      invitations: invitations.map(formatInvitation),
      pagination: formatPagination(totalCount, page, limit, invitations.length),
    });
  } catch (err) {
    return res.status(500).json({
      code: 500,
      msg: "Failed to fetch invitations",
      error: err.message,
    });
  }
};

/**
 * Searches available guides for tourist invitation publishing.
 * query: { keyword?, minRating?, page?, limit? }; keyword matches guide name, region, or language.
 */
export const searchGuides = async (req, res) => {
  try {
    const isValid = await validateRequest(res, req, {
      query: searchGuidesQuerySchema,
    });
    if (!isValid) {
      return;
    }

    const page = req.query.page || 1;
    const limit = req.query.limit || 20;
    const skip = (page - 1) * limit;
    const keyword = req.query.keyword || "";
    const minRating = req.query.minRating;
    const profileQuery = {};

    if (typeof minRating === "number") {
      profileQuery.averageRating = { $gte: minRating };
    }

    if (keyword) {
      const regex = new RegExp(keyword.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const guideUsers = await User.find({ role: "guide", username: regex })
        .select("_id")
        .lean();
      profileQuery.$or = [
        { userId: { $in: guideUsers.map((guide) => guide._id) } },
        { region: regex },
        { languages: regex },
      ];
    }

    const totalCount = await GuideProfile.countDocuments(profileQuery);
    const profiles = await GuideProfile.find(profileQuery)
      .populate("userId", "username email phone photo")
      .sort({ averageRating: -1, totalReviews: -1, updatedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean();

    const guides = await Promise.all(
      profiles.map(async (profile) => {
        const guideUser = profile.userId;
        const reviews = guideUser
          ? await Review.find({ guideId: guideUser._id })
              .populate("touristId", "username photo")
              .sort({ createdAt: -1 })
              .limit(10)
              .lean()
          : [];

        const reviewList = reviews.map((r) => ({
          user: r.touristId?.username || "Anonymous",
          score: r.overallRating,
          comment: r.comment,
          avatarUrl: r.touristId?.photo || "",
          createdAt: r.createdAt,
        }));

        return {
          id: guideUser?._id,
          _id: guideUser?._id,
          name: guideUser?.username || "Unknown Guide",
          displayName: guideUser?.username || "Unknown Guide",
          email: guideUser?.email || "",
          phone: guideUser?.phone || "",
          avatarUrl: profile.avatarUrl || guideUser?.photo || "",
          region: profile.region || "N/A",
          tags: profile.languages || [],
          languages: profile.languages || [],
          totalReviews: profile.totalReviews || 0,
          overallRating: profile.averageRating || 0,
          isAvailable: profile.isAvailable,
          review: {
            overall: profile.averageRating || 0,
            attitude: profile.subRatingAverages?.serviceAttitude || 0,
            explanation: profile.subRatingAverages?.professionalExplanation || 0,
            control: profile.subRatingAverages?.itineraryControl || 0,
            professionalism: profile.subRatingAverages?.professionalism || 0,
          },
          reviewList,
        };
      })
    );

    return res.status(200).json({
      guides,
      pagination: formatPagination(totalCount, page, limit, guides.length),
    });
  } catch (err) {
    return res.status(500).json({
      code: 500,
      msg: "Failed to fetch guides",
      error: err.message,
    });
  }
};
