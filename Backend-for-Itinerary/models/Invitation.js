// Handles tourist → guide invitations
// One invitation = one tourist-guide pairing for one trip
//
// Flow:
//   tourist sends invitation (pending)
//   → guide accepts first-come → (active)
//       public:   any guide can accept
//       specific: only the named guide can accept
//   → tourist declines the guide → resets to (pending)
//   → guide marks trip done → (completed)


import mongoose from 'mongoose'

const InvitationSchema = new mongoose.Schema(
  {
    touristId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'User',
      required: true
    },

    // null for public invitations until a guide accepts
    // set to guide's _id at creation (specific) or on accept (public)
    guideId: {
      type:    mongoose.Schema.Types.ObjectId,
      ref:     'User',
      default: null
    },

    tripId: {
      type:     mongoose.Schema.Types.ObjectId,
      ref:      'Trip',
      required: true
    },

    // public   = visible to ALL guides, first-come-first-serve
    // specific = only visible to the one named guide
    type: {
      type:     String,
      enum:     ['public', 'specific'],
      required: true
    },

    message: {
      type:    String,
      default: ''
    },

    // pending   = waiting for a guide to accept
    // active    = guide accepted, trip is ongoing
    // completed = guide marked the trip as done
    // withdrawn = tourist cancelled the entire invitation
    status: {
      type:    String,
      enum:    ['pending', 'active', 'completed', 'withdrawn'],
      default: 'pending'
    },

    acceptedAt: {
      type:    Date,
      default: null
    },

    completedAt: {
      type:    Date,
      default: null
    },
    
    // filled by AI after trip completes --> to calculate guide pay
    workingHours: {
      type:    Number,
      default: null
}

  },
  { timestamps: true } // auto-manages createdAt and updatedAt
)

// ── Validation Rules 
// Runs before every save — catches bad data at the model level
InvitationSchema.pre('validate', function () {

  // specific invitations must have a named guide
  if (this.type === 'specific' && !this.guideId) {
    throw new Error('guideId is required for specific invitations')
  }

  // active or completed invitations must have a guide assigned
  if ((this.status === 'active' || this.status === 'completed') && !this.guideId) {
    throw new Error('guideId is required when invitation is active or completed')
  }
})

// ── Indexes ────────────────────────────────────────────────────────
// guide's task list — filter by status
InvitationSchema.index({ guideId: 1, status: 1 })
// tourist's invitation history — filter by status
InvitationSchema.index({ touristId: 1, status: 1 })
// pending list query — filter by status + type together
InvitationSchema.index({ status: 1, type: 1 })

export default mongoose.model('Invitation', InvitationSchema)