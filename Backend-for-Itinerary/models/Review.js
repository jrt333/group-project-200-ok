// Tourist reviews a guide after invitation is completed
// One review per tourist per invitation
// Auto-updates GuideProfile.averageRating on save

import mongoose from 'mongoose'

const ReviewSchema = new mongoose.Schema({
  touristId:    { type: mongoose.Schema.Types.ObjectId, ref: 'User',       required: true },
  guideId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User',       required: true },
  tripId:       { type: mongoose.Schema.Types.ObjectId, ref: 'Trip',       required: true },
  invitationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Invitation', required: true },

  // 4 sub-rating dimensions, each 1–5
  ratings: {
    serviceAttitude:         { type: Number, required: true, min: 1, max: 5 },
    professionalExplanation: { type: Number, required: true, min: 1, max: 5 },
    itineraryControl:        { type: Number, required: true, min: 1, max: 5 },
    professionalism:         { type: Number, required: true, min: 1, max: 5 }
  },

  // auto-calculated as average of the 4 sub-ratings before save
  overallRating: { type: Number, min: 1, max: 5 },

  comment:   { type: String, default: '', maxlength: 300 },
  createdAt: { type: Date, default: Date.now }
})

// prevent duplicate reviews
ReviewSchema.index({ touristId: 1, invitationId: 1 }, { unique: true })
// for guide viewing all their reviews --> sorted newest first
ReviewSchema.index({ guideId: 1, createdAt: -1 })

// auto-calculate overallRating from the 4 sub-ratings before saving
ReviewSchema.pre('save', function(next) {
  const { serviceAttitude, professionalExplanation, itineraryControl, professionalism } = this.ratings
  const avg = (serviceAttitude + professionalExplanation + itineraryControl + professionalism) / 4
  this.overallRating = Math.round(avg * 10) / 10
  next()
})

// (update) recalculate guide's averageRating AND subRatingAverages across all reviews
ReviewSchema.post('save', async function() {
  const GuideProfile = mongoose.model('GuideProfile')

  const stats = await this.constructor.aggregate([
    { $match: { guideId: this.guideId } },
    { $group: {
      _id:                     '$guideId',
      averageRating:           { $avg: '$overallRating' },
      totalReviews:            { $sum: 1 },
      avgServiceAttitude:      { $avg: '$ratings.serviceAttitude' },
      avgProfExplanation:      { $avg: '$ratings.professionalExplanation' },
      avgItineraryControl:     { $avg: '$ratings.itineraryControl' },
      avgProfessionalism:      { $avg: '$ratings.professionalism' }
    }}
  ])

  if (stats.length > 0) {
    const s = stats[0]
    await GuideProfile.findOneAndUpdate(
      { userId: this.guideId },
      {
        averageRating: Math.round(s.averageRating * 10) / 10,
        totalReviews:  s.totalReviews,
        subRatingAverages: {
          serviceAttitude:         Math.round(s.avgServiceAttitude * 10) / 10,
          professionalExplanation: Math.round(s.avgProfExplanation * 10) / 10,
          itineraryControl:        Math.round(s.avgItineraryControl * 10) / 10,
          professionalism:         Math.round(s.avgProfessionalism * 10) / 10
        }
      }
    )
  }
})

export default mongoose.model('Review', ReviewSchema)
