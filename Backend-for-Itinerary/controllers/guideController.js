/**
 * ZenithNode Guide API — responses aligned with Itinerary tour-guide page demo JSON
 * (PendingTaskList, InProgressTaskList, CompletedTaskList).
 * Base: /api/v1/guide/invitations
 */

/** Matches Itinerary PENDING_TASKS + invitation _id for PATCH …/accept */

import Invitation from '../models/Invitation.js'
import Review from '../models/Review.js'

const getGuideId = (req) => req.user._id

/**
 * Read guide compensation from completed AI plan stored in Trip.itineraryJson
 * (same shape as planAIController: workingHours, salary, result[]).
 */
function parseGuideServiceFromTrip(trip) {
  if (!trip || typeof trip !== 'object') {
    return { workingHours: null, guideServiceFee: null }
  }
  const raw = trip.itineraryJson
  if (raw == null || !String(raw).trim()) {
    return { workingHours: null, guideServiceFee: null }
  }
  let parsed
  try {
    parsed = JSON.parse(String(raw))
  } catch {
    return { workingHours: null, guideServiceFee: null }
  }
  if (!parsed || typeof parsed !== 'object' || parsed._error) {
    return { workingHours: null, guideServiceFee: null }
  }
  if (!Array.isArray(parsed.result)) {
    return { workingHours: null, guideServiceFee: null }
  }
  const wh = Number(parsed.workingHours)
  const salary = Number(parsed.salary)
  const workingHours = Number.isFinite(wh) && wh >= 0 ? Math.round(wh) : null
  const guideServiceFee = Number.isFinite(salary) && salary >= 0
    ? Math.round(salary * 100) / 100
    : null
  return { workingHours, guideServiceFee }
}

/** Trip Mongo _id for /itinerary/result/:taskId — never the invitation _id. */
const tripMongoIdFromInvitation = (inv) => {
  if (typeof inv.populated === 'function') {
    const ref = inv.populated('tripId')
    if (ref != null) {
      return String(ref)
    }
  }
  const trip = inv.tripId
  if (trip == null) {
    return ''
  }
  if (typeof trip === 'object' && trip._id != null) {
    return String(trip._id)
  }
  return String(trip)
}

const formatInvitation = (inv) => {
  const tripIdStr = tripMongoIdFromInvitation(inv)
  const trip = inv.tripId && typeof inv.tripId === 'object' ? inv.tripId : null
  const { workingHours, guideServiceFee } = parseGuideServiceFromTrip(trip)

  return {
    _id: inv._id,
    // Trip _id — aligns with tourist history taskId and GET /trips/planning-tasks/:taskId
    taskId: tripIdStr || String(inv._id),
    touristName: inv.touristId?.username,
    touristAvatar: inv.touristId?.photo,
    region: inv.tripId?.destination,
    startTime: inv.tripId?.startDate?.toISOString().split('T')[0],
    endTime: inv.tripId?.endDate?.toISOString().split('T')[0],
    travelers: inv.tripId?.preferences?.groupSize,
    travelMode: inv.tripId?.preferences?.transport,
    budget: inv.tripId?.preferences?.budget,
    workingHours,
    guideServiceFee,
    type: inv.type,
    message: inv.message,
    status: inv.status,
    tripTitle: inv.tripId?.title,
  }
}

// GET /api/v1/guide/invitations/pending
export const getPendingInvitations = async (req, res) => {
  try {
    const guideId = getGuideId(req)
    const now = new Date()
now.setHours(0, 0, 0, 0)
const invitations = await Invitation.find({
  status: 'pending',
  $or: [
    { type: 'public',   guideId: null    },
    { type: 'specific', guideId: guideId },
  ]
})
  .populate('touristId', 'username photo')
  .populate({
    path: 'tripId',
    match: { startDate: { $gte: now } },
    select: '_id title destination startDate endDate preferences itineraryJson state'
  })
  .sort({ createdAt: -1 })

    const filtered = invitations.filter(inv => inv.tripId != null)
    res.json(filtered.map(formatInvitation))
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
}

// PATCH /api/v1/guide/invitations/:id/accept
export const acceptInvitation = async (req, res) => {
  try {
    const guideId = getGuideId(req)
    const invitation = await Invitation.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'pending',
        $or: [
          { type: 'public',   guideId: null    },
          { type: 'specific', guideId: guideId },
        ]
      },
      { $set: { status: 'active', guideId, acceptedAt: new Date() } },
      { new: true }
    )
      .populate('touristId', 'username photo')
      .populate('tripId', '_id title destination startDate endDate preferences itineraryJson state')

    if (!invitation) {
      return res.status(409).json({
        message: 'Invitation not available — already accepted or not assigned to you'
      })
    }

    res.json({ message: 'Invitation accepted — trip is now active', invitation: formatInvitation(invitation) })
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
}

// GET /api/v1/guide/invitations/active
export const getActiveTrips = async (req, res) => {
  try {
    const guideId = getGuideId(req)
    const invitations = await Invitation.find({ guideId, status: 'active' })
      .populate('touristId', 'username photo')
      .populate('tripId', '_id title destination startDate endDate preferences itineraryJson state')
      .sort({ acceptedAt: -1 })

    res.json(invitations.map(formatInvitation))
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
}

// PATCH /api/v1/guide/invitations/:id/complete
export const completeTrip = async (req, res) => {
  try {
    const guideId = getGuideId(req)
    const invitation = await Invitation.findOneAndUpdate(
      { _id: req.params.id, guideId, status: 'active' },
      { $set: { status: 'completed', completedAt: new Date() } },
      { new: true }
    )
      .populate('touristId', 'username photo')
      .populate('tripId', '_id title destination startDate endDate preferences itineraryJson state')

    if (!invitation) {
      return res.status(404).json({
        message: 'Active trip not found or not assigned to you'
      })
    }

    res.json({ message: 'Trip marked as completed', invitation: formatInvitation(invitation) })
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
}

// GET /api/v1/guide/invitations/completed
export const getCompletedTrips = async (req, res) => {
  try {
    const guideId = getGuideId(req)
    const invitations = await Invitation.find({ guideId, status: 'completed' })
      .populate('touristId', 'username photo')
      .populate('tripId', '_id title destination startDate endDate preferences itineraryJson state')
      .sort({ completedAt: -1 })

    if (invitations.length === 0) {
      return res.json([])
    }

    const idHex = [...new Set(invitations.map((inv) => String(inv._id)))]
    const reviewRows = await Review.find({
      $expr: {
        $and: [
          { $ne: ["$invitationId", null] },
          { $in: [{ $toString: "$invitationId" }, idHex] },
        ],
      },
    })
      .select("invitationId")
      .lean()
    const hasReview = new Set(
      reviewRows.map((r) => (r.invitationId != null ? String(r.invitationId) : ""))
    )

    res.json(
      invitations.map((inv) => ({
        ...formatInvitation(inv),
        hasReview: hasReview.has(String(inv._id)),
      }))
    )
  } catch (error) {
    res.status(500).json({ message: error.message })
  }
}