// Guide's public profile —-> tourists can browse
// Created automatically when a guide registers
// averageRating is auto-updated by Review model

import mongoose from 'mongoose'

const GuideProfileSchema = new mongoose.Schema({
  userId:      { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
  bio:         { type: String, default: '' },
  region: {
  type: String,
  default: '',
  enum: [
    'Queenstown', 'Christchurch', 'Wanaka', 'Dunedin',
    'Te Anau', 'Milford Sound', 'Kaikoura', 'Nelson', 'Franz Josef', ''
  ]
}, 
  languages:   [String],  //can add multiple langs to the []
  isAvailable: { type: Boolean, default: true },
  avatarUrl:   { type: String, default: '' }, 

  // auto-recalculate --> when Review.post('save')
  averageRating: { type: Number, default: 0 }, // avg of all per-review overallRatings (headline score)
  totalReviews:  { type: Number, default: 0 },

  // per-dimension averages across all reviews --> for breakdown display on profile page
  subRatingAverages: {
    serviceAttitude:         { type: Number, default: 0 },
    professionalExplanation: { type: Number, default: 0 },
    itineraryControl:        { type: Number, default: 0 },
    professionalism:         { type: Number, default: 0 }
  },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
})

// for frontend show the guide last update
GuideProfileSchema.pre('save', function(next) {
  this.updatedAt = Date.now()
  next()
})

// tourists can filter guides by region and availability
GuideProfileSchema.index({ region: 1, isAvailable: 1 })

// sort --> from highest to lowest rating guides
GuideProfileSchema.index({ averageRating: -1 })

export default mongoose.model('GuideProfile', GuideProfileSchema)

// phone and email are stored on the User model (userId ref)