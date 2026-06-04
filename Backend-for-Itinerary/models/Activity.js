// NZ South Island activity catalogue — pre-seeded via seed.js
// AI filters activities from this catalogue based on user preferences
// Initial phase: no map pinpoints, coordinates removed

import mongoose from 'mongoose'

const ActivitySchema = new mongoose.Schema({

  // display info
  name:        { type: String, required: true },
  description: { type: String, required: true },
  imageUrl:    { type: String, default: '' },
  rating:      { type: Number, default: 0 }, 

  // region filter for map display and AI matching
  region: {
    type: String, required: true,
    enum: [
      'Queenstown', 'Christchurch', 'Wanaka', 'Dunedin',
      'Te Anau', 'Milford Sound', 'Kaikoura', 'Nelson', 'Franz Josef'
    ]
  },

  // address only for display (no map coordinates in initial phase)
  location: {
    address: { type: String, default: '' }
  },

  // AI filters by these fields to match tourist preferences
  category: {
    type: String, required: true,
    enum: ['adventure', 'nature', 'culture', 'food',
           'romance', 'chill', 'wildlife', 'photography']
  },
  tags:          [String],  // hashtag-style labels #..
  suitableFor:   [String],  // target groups
  physicalLevel: { type: String, enum: ['easy', 'moderate', 'hard'], default: 'easy' },

  // AI uses these to build daily schedule
  duration:      { type: Number, required: true }, // minutes
  estimatedCost: { type: Number, required: true }, // NZD per person
  bestTimeOfDay: { type: String, default: 'anytime' },

  createdAt: { type: Date, default: Date.now }
})

// for AI queries and map filtering by region + category
ActivitySchema.index({ region: 1, category: 1 })

export default mongoose.model('Activity', ActivitySchema)
