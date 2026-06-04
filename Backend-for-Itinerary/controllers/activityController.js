import Activity from "../models/Activity.js";

/** GET /api/v1/activities — returns all activities from MongoDB */
export const getActivities = async (req, res) => {
  try {
    const docs = await Activity.find().sort({ region: 1, name: 1 }).lean();

    const items = docs.map((doc) => ({
      id: doc._id,
      title: doc.name,
      imageUrl: doc.imageUrl || "",
      region: doc.region,
      category: doc.category,
      description: doc.description,
      rating: doc.rating,
      tags: doc.tags,
      duration: doc.duration,
      estimatedCost: doc.estimatedCost,
      physicalLevel: doc.physicalLevel,
      bestTimeOfDay: doc.bestTimeOfDay,
      location: doc.location,
      type: "image",
    }));

    return res.status(200).json({ items });
  } catch (err) {
    return res.status(500).json({ message: "Failed to fetch activities", error: err.message });
  }
};
