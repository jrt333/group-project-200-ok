// Stores AI-generated itinerary for a tourist's trip
// itineraryJson holds the full AI output as a raw JSON string 
// state tracks the AI agent's generation lifecycle

import mongoose from 'mongoose'

const TripSchema = new mongoose.Schema({

  userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

  // trip overview
  title:       { type: String, required: true },
  destination: { type: String, required: true },
  startDate:   { type: Date,   required: true },
  endDate:     { type: Date,   required: true },
  duration:    { type: Number, required: true }, // number of days

  // tourist's form input
  preferences: {
    budget:        Number,   
    groupSize:     Number,
    transport:     String,   
    categories:    [String], 
    physicalLevel: String,
    /** Free-text trip note from planner (same as API remark); stable across itineraryJson rewrites */
    userNote:      { type: String, default: "" },
  },

  // full AI-generated itinerary stored as a raw JSON string 
  itineraryJson: { type: String, default: '' },

  // tracks the AI agent generation lifecycle:
  // idle                 --> planning task created; waiting for a concurrency slot (when capped)
  // generating           --> pipeline running; not finished validation yet
  // userInputValidation  --> DeepSeek validation result stored in itineraryJson (valid true/false)
  // draft                --> run.py plan stored; check_revise_loop may be running
  // completed            --> final plan after check/revise in itineraryJson
  // failed               --> pipeline error
  // terminated           --> user-cancelled / slot removed while pipeline running
  state: {
    type: String,
    enum: ['idle', 'generating', 'userInputValidation', 'draft', 'completed', 'failed', 'terminated'],
    default: 'idle'
  },

  isFavourited: { type: Boolean, default: false },

  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
})

TripSchema.pre('save', function(next) {
  this.updatedAt = Date.now()
  next()
})

// for tourist's trip history --> newest first
TripSchema.index({ userId: 1, createdAt: -1 })
// for filtering tourist's favourites page
TripSchema.index({ userId: 1, isFavourited: 1 })
// FIFO dequeue when planning concurrency is capped
TripSchema.index({ state: 1, createdAt: 1 })

export default mongoose.model('Trip', TripSchema)
