import Trip from "../models/Trip.js";
import Invitation from "../models/Invitation.js";
import { readTripPlannerRemark } from "../utils/tripUserRemark.js";

/** GET /api/v1/trips — returns current user's trip history from MongoDB */
export const getUserTrips = async (req, res) => {
  try {
    const user = req.user;
    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    // Tourists see only their own trips; guides see all published trips
    const query = user.role === "tourist" ? { userId: user._id } : {};
    const trips = await Trip.find(query)
      .sort({ createdAt: -1 })
      .lean();

    // For each trip, check if there's a completed invitation with a review
    const items = await Promise.all(
      trips.map(async (trip) => {
        const invitation = await Invitation.findOne({ tripId: trip._id, status: "completed" })
          .populate("guideId", "username")
          .lean();

        let guideReview = null;
        if (invitation) {
          const Review = (await import("../models/Review.js")).default;
          const review = await Review.findOne({ invitationId: invitation._id }).lean();
          const guideDoc = invitation.guideId;
          const guideIdStr =
            guideDoc && typeof guideDoc === "object" && guideDoc._id != null
              ? String(guideDoc._id)
              : guideDoc != null
                ? String(guideDoc)
                : "";
          guideReview = {
            invitationId: String(invitation._id),
            guideId: guideIdStr,
            name: invitation.guideId?.username || "Unknown Guide",
            reviewed: Boolean(review),
            review: review
              ? {
                  overall: review.overallRating,
                  attitude: review.ratings.serviceAttitude,
                  explanation: review.ratings.professionalExplanation,
                  control: review.ratings.itineraryControl,
                  professionalism: review.ratings.professionalism,
                }
              : { overall: 0, attitude: 0, explanation: 0, control: 0, professionalism: 0 },
            reviewText: review?.comment || "",
          };
        }

        return {
          taskId: trip._id,
          startTime: trip.startDate ? trip.startDate.toISOString() : "",
          endTime: trip.endDate ? trip.endDate.toISOString() : "",
          travelers: trip.preferences?.groupSize || 1,
          travelMode: trip.preferences?.transport || "car",
          budget: trip.preferences?.budget ? String(trip.preferences.budget) : "",
          region: trip.destination || "",
          title: trip.title,
          isFavorite: trip.isFavourited || false,
          state: trip.state,
          remark: readTripPlannerRemark(trip),
          guideReview,
        };
      })
    );

    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ message: "Failed to fetch trips", error: err.message });
  }
}

  export const toggleFavourite = async (req, res) => {
  try {
    const trip = await Trip.findOne({ _id: req.params.tripId, userId: req.user._id });
    if (!trip) return res.status(404).json({ message: "Trip not found" });

    trip.isFavourited = !trip.isFavourited;
    await trip.save();

    res.json({ isFavourited: trip.isFavourited });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
