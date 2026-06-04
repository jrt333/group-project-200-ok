import mongoose from 'mongoose'
import bcrypt from 'bcryptjs'
import dotenv from 'dotenv'
import User from './models/User.js'
import Activity from './models/Activity.js'
import GuideProfile from './models/GuideProfile.js'
import Trip from './models/Trip.js'
import Invitation from './models/Invitation.js'
import Review from './models/Review.js'
import Contact from './models/Contact.js'

dotenv.config()

// ════════════════════════════════════════════════════════════════════
//  1. USERS  (10 tourists + 4 guides = 14)
// ════════════════════════════════════════════════════════════════════
const password = await bcrypt.hash('123456', 10)

const usersData = [
  // ── Tourists ──
  { username: 'ydq1',   email: '786086634@qq.com',   password, role: 'tourist' },
 
  // ── Guides ──
  { username: 'yangdongqing',      email: '786086634@qq.com',    password, role: 'guide' },
]

// ════════════════════════════════════════════════════════════════════
//  2. ACTIVITIES  (20 — all NZ South Island / Queenstown area)
// ════════════════════════════════════════════════════════════════════
const activitiesData = [
  // ── Queenstown Adventure ──
  {
    name: 'Shotover Jet',
    description: 'Thrilling jet boat ride through the narrow Shotover River canyons at high speed, with 360° spins. An iconic Queenstown adventure operating since 1965.',
    imageUrl: 'https://www.shotoverjet.com/assets/Uploads/banner__FocusFillWyIwLjAwIiwiMC4wMCIsNzY4LDQzMl0.jpg',
    rating: 4.7, region: 'Queenstown',
    location: { address: 'Shotover Jet Beach, Arthurs Point, Queenstown' },
    category: 'adventure',
    tags: ['#jetboat', '#river', '#thrills', '#iconic'],
    suitableFor: ['couples', 'friends', 'families'],
    physicalLevel: 'easy', duration: 60, estimatedCost: 159, bestTimeOfDay: 'morning',
  },
  {
    name: 'AJ Hackett Kawarau Bridge Bungy',
    description: 'The world\'s first commercial bungy jump site — leap 43 metres from the historic Kawarau Bridge over the stunning turquoise river.',
    imageUrl: 'https://www.bungy.co.nz/webp-images/wp/wp-content/uploads/2023/11/location-queenstown.jpg.webp',
    rating: 4.8, region: 'Queenstown',
    location: { address: 'State Highway 6, Kawarau Gorge, Queenstown' },
    category: 'adventure',
    tags: ['#bungy', '#extreme', '#iconic', '#bridge'],
    suitableFor: ['friends', 'solo', 'thrill-seekers'],
    physicalLevel: 'moderate', duration: 120, estimatedCost: 230, bestTimeOfDay: 'morning',
  },
  {
    name: 'NZONE Skydive Queenstown',
    description: 'Tandem skydive from up to 15,000 feet over Queenstown with breathtaking views of The Remarkables, Lake Wakatipu, and Coronet Peak.',
    imageUrl: 'https://www.nzoneskydive.co.nz/wp-content/uploads/2022/08/NZONE-Skydive-Queenstown-EXIT.jpg',
    rating: 4.9, region: 'Queenstown',
    location: { address: '35 Shotover Street, Queenstown' },
    category: 'adventure',
    tags: ['#skydive', '#freefall', '#extreme', '#views'],
    suitableFor: ['friends', 'solo', 'thrill-seekers'],
    physicalLevel: 'moderate', duration: 210, estimatedCost: 399, bestTimeOfDay: 'morning',
  },
  {
    name: 'Ziptrek Ecotours',
    description: 'Zipline through native forest canopy high above Queenstown. Eco-guided tours combine adrenaline with environmental education and stunning lake views.',
    imageUrl: 'https://www.ziptrek.co.nz/assets/Uploads/Kea_Something-for-Everyone_v2__FillWzgwMCw4MDBd.jpg',
    rating: 4.6, region: 'Queenstown',
    location: { address: 'Brecon Street, Queenstown' },
    category: 'adventure',
    tags: ['#zipline', '#eco', '#forest', '#views'],
    suitableFor: ['families', 'friends', 'couples'],
    physicalLevel: 'moderate', duration: 180, estimatedCost: 169, bestTimeOfDay: 'afternoon',
  },
  {
    name: 'Shotover Canyon Swing',
    description: 'The world\'s highest canyon swing — 109 metres of freefall over the Shotover River canyon with multiple jump styles to choose from.',
    imageUrl: 'https://www.canyonswing.co.nz/wp-content/uploads/sites/14/2021/01/Scenic-Banner-scaled.jpg',
    rating: 4.8, region: 'Queenstown',
    location: { address: 'Shotover Canyon, Arthurs Point, Queenstown' },
    category: 'adventure',
    tags: ['#swing', '#canyon', '#extreme', '#freefall'],
    suitableFor: ['friends', 'solo', 'thrill-seekers'],
    physicalLevel: 'moderate', duration: 120, estimatedCost: 249, bestTimeOfDay: 'morning',
  },
  {
    name: 'Hydro Attack Shark Ride',
    description: 'Ride a semi-submersible shark-shaped vessel at 80 kph on Lake Wakatipu — dive underwater and burst back through the surface.',
    imageUrl: 'https://i.ytimg.com/vi/tfhkpJbeOlk/maxresdefault.jpg',
    rating: 4.5, region: 'Queenstown',
    location: { address: 'Main Town Pier, Marine Parade, Queenstown' },
    category: 'adventure',
    tags: ['#shark', '#lake', '#unique', '#speed'],
    suitableFor: ['friends', 'solo', 'thrill-seekers'],
    physicalLevel: 'easy', duration: 30, estimatedCost: 149, bestTimeOfDay: 'afternoon',
  },
  {
    name: 'The Remarkables Ski Area',
    description: 'Alpine ski resort just 45 minutes from Queenstown, with terrain for beginners to experts including freestyle parks and freeride zones.',
    imageUrl: 'https://www.nzski.com/media/6781/00347539-nzski-re-brand-campaign3840-x-1990.jpg',
    rating: 4.5, region: 'Queenstown',
    location: { address: 'The Remarkables Ski Area Access Road, Queenstown' },
    category: 'adventure',
    tags: ['#skiing', '#snowboard', '#alpine', '#winter'],
    suitableFor: ['families', 'friends', 'couples'],
    physicalLevel: 'moderate', duration: 360, estimatedCost: 159, bestTimeOfDay: 'morning',
  },

  // ── Queenstown Nature ──
  {
    name: 'Ben Lomond Track',
    description: 'Challenging full-day hike from Queenstown to the 1,748 m summit with 1,438 m elevation gain. Panoramic views of Lake Wakatipu and surrounding mountains.',
    imageUrl: 'https://www.doc.govt.nz/thumbs/hero/contentassets/2d4f3ebd4b9245ed9908d4696012bfcd/ben-lomond-track1920.jpg',
    rating: 4.7, region: 'Queenstown',
    location: { address: 'Ben Lomond Track, Queenstown Hill' },
    category: 'nature',
    tags: ['#hiking', '#summit', '#views', '#alpine'],
    suitableFor: ['solo', 'friends', 'fitness-lovers'],
    physicalLevel: 'hard', duration: 480, estimatedCost: 0, bestTimeOfDay: 'morning',
  },
  {
    name: 'Queenstown Trail Cycling',
    description: 'A 130 km network of walking and cycling trails connecting Queenstown, Arrowtown, and Gibbston Valley through stunning river gorges and vineyard scenery.',
    imageUrl: 'https://www.arrowtown.com/wp-content/uploads/2024/09/biking-web.jpg',
    rating: 4.6, region: 'Queenstown',
    location: { address: 'Queenstown Trail, various access points' },
    category: 'nature',
    tags: ['#cycling', '#trail', '#scenic', '#outdoors'],
    suitableFor: ['families', 'couples', 'friends'],
    physicalLevel: 'moderate', duration: 240, estimatedCost: 75, bestTimeOfDay: 'morning',
  },
  {
    name: 'Dart River Wilderness Jet',
    description: 'Jet boat adventure deep into Mount Aspiring National Park along the pristine Dart River, through ancient beech forest and past glacier-fed waterfalls.',
    imageUrl: 'https://dartriver.co.nz/assets/Uploads/McLennan_Dart_Sep19_006__ScaleWidthWzkwMF0.jpeg',
    rating: 4.7, region: 'Queenstown',
    location: { address: '45 Mull Street, Glenorchy' },
    category: 'nature',
    tags: ['#wilderness', '#jetboat', '#glacier', '#forest'],
    suitableFor: ['families', 'couples', 'friends'],
    physicalLevel: 'easy', duration: 480, estimatedCost: 299, bestTimeOfDay: 'morning',
  },

  // ── Queenstown Food & Wine ──
  {
    name: 'Fergburger',
    description: 'Queenstown\'s legendary burger joint, famous worldwide for its gourmet burgers. Expect queues — it\'s worth the wait. Operating since 2001.',
    imageUrl: 'https://assets.simpleviewinc.com/simpleview/image/upload/crm/queenstownnz/Fergburger-main-image_81af517f-5056-a36a-0c514e2c8577c0a9.jpg',
    rating: 4.5, region: 'Queenstown',
    location: { address: '42 Shotover Street, Queenstown' },
    category: 'food',
    tags: ['#burgers', '#iconic', '#gourmet', '#latenight'],
    suitableFor: ['families', 'friends', 'solo', 'couples'],
    physicalLevel: 'easy', duration: 60, estimatedCost: 25, bestTimeOfDay: 'anytime',
  },
  {
    name: 'Gibbston Valley Winery Tour',
    description: 'Award-winning winery in the Gibbston wine region. Explore New Zealand\'s largest wine cave, taste premium Pinot Noir, and dine at the on-site restaurant.',
    imageUrl: 'https://www.gibbstonvalley.com/assets/Banner/Early-Morning-Drone-over-Glenlee.jpg',
    rating: 4.6, region: 'Queenstown',
    location: { address: '1820 State Highway 6, Gibbston' },
    category: 'food',
    tags: ['#wine', '#pinot', '#vineyard', '#tasting'],
    suitableFor: ['couples', 'friends', 'adults'],
    physicalLevel: 'easy', duration: 150, estimatedCost: 55, bestTimeOfDay: 'afternoon',
  },
  {
    name: 'Amisfield Winery & Bistro',
    description: 'Elegant vineyard dining with lake and mountain views. Known for the "Trust the Chef" tasting menu and award-winning Central Otago wines.',
    imageUrl: 'https://amisfield.co.nz/cdn/shop/files/Vineyard_shoot_-_Sam_Stewart_Photography_-_26.jpg?v=1739239761&width=3840',
    rating: 4.7, region: 'Queenstown',
    location: { address: '10 Lake Hayes Road, Queenstown' },
    category: 'food',
    tags: ['#wine', '#finedining', '#tasting', '#views'],
    suitableFor: ['couples', 'friends', 'adults'],
    physicalLevel: 'easy', duration: 150, estimatedCost: 95, bestTimeOfDay: 'afternoon',
  },

  // ── Queenstown Chill & Romance ──
  {
    name: 'Onsen Hot Pools',
    description: 'Private cedar-lined hot pools perched above the Shotover River canyon with panoramic alpine views. Luxury spa treatments also available.',
    imageUrl: 'https://www.onsen.co.nz/wp-content/uploads/2025/05/onsen-by-lantern.jpg',
    rating: 4.8, region: 'Queenstown',
    location: { address: '160 Arthurs Point Road, Arthurs Point' },
    category: 'romance',
    tags: ['#hotpools', '#spa', '#relaxation', '#luxury'],
    suitableFor: ['couples', 'friends', 'solo'],
    physicalLevel: 'easy', duration: 90, estimatedCost: 130, bestTimeOfDay: 'evening',
  },
  {
    name: 'Queenstown Ice Arena',
    description: 'Indoor ice skating with lake and mountain views nearby. Offers all-day skate pass, ice bumper cars, and a cosy café with a fireplace.',
    imageUrl: 'https://images.squarespace-cdn.com/content/v1/5e347daa64f9aa0a90182f52/3076f0f1-5278-4dc6-9ac6-73471a6a1000/_DSC2240.jpg',
    rating: 4.3, region: 'Queenstown',
    location: { address: '29 Park Street, Queenstown' },
    category: 'chill',
    tags: ['#iceskating', '#indoor', '#family', '#fun'],
    suitableFor: ['families', 'friends', 'couples'],
    physicalLevel: 'easy', duration: 120, estimatedCost: 30, bestTimeOfDay: 'afternoon',
  },

  // ── Queenstown Culture ──
  {
    name: 'Arrowtown Historic Village',
    description: 'Charming gold-mining town established in 1862. Wander tree-lined avenues, visit the Lakes District Museum, and explore the Chinese Settlement heritage area.',
    imageUrl: 'https://www.arrowtown.com/wp-content/uploads/2024/11/Arrowtown-Main-Street-Photo-Credit-Martin-Sliva-high-res-scaled-1.jpg',
    rating: 4.5, region: 'Queenstown',
    location: { address: 'Buckingham Street, Arrowtown' },
    category: 'culture',
    tags: ['#history', '#goldmining', '#heritage', '#village'],
    suitableFor: ['families', 'couples', 'solo', 'seniors'],
    physicalLevel: 'easy', duration: 180, estimatedCost: 0, bestTimeOfDay: 'morning',
  },

  // ── Milford Sound ──
  {
    name: 'Milford Sound Nature Cruise',
    description: 'Scenic two-hour cruise through the iconic Milford Sound fiord. Spot seals, dolphins, and penguins beneath towering Mitre Peak and cascading waterfalls.',
    imageUrl: 'https://www.southerndiscoveries.co.nz/webp-images/wp/wp-content/uploads/2020/05/Getting-under-Stirling-Falls-in-Milford-Sound-1.jpg.webp',
    rating: 4.8, region: 'Milford Sound',
    location: { address: 'Milford Sound Visitor Terminal, Milford Sound' },
    category: 'wildlife',
    tags: ['#fiord', '#cruise', '#wildlife', '#waterfalls'],
    suitableFor: ['families', 'couples', 'seniors', 'solo'],
    physicalLevel: 'easy', duration: 150, estimatedCost: 179, bestTimeOfDay: 'morning',
  },

  // ── Wanaka ──
  {
    name: 'Puzzling World Wanaka',
    description: 'Mind-bending entertainment with illusion rooms, a giant outdoor maze, and interactive puzzle challenges. Fun for all ages in the heart of Wanaka.',
    imageUrl: 'https://dynamic-media-cdn.tripadvisor.com/media/photo-o/12/f8/13/cb/the-tumbling-towers-puzzling.jpg?w=1200&h=-1&s=1',
    rating: 4.4, region: 'Wanaka',
    location: { address: '188 Wanaka-Luggate Highway, Wanaka' },
    category: 'culture',
    tags: ['#puzzles', '#illusions', '#maze', '#family'],
    suitableFor: ['families', 'friends', 'couples'],
    physicalLevel: 'easy', duration: 120, estimatedCost: 25, bestTimeOfDay: 'afternoon',
  },
  {
    name: 'Cardrona Alpine Resort',
    description: 'NZ\'s biggest alpine playground near Wanaka. Ski and snowboard across diverse terrain for all skill levels, with stunning Southern Alps scenery.',
    imageUrl: 'https://images.ctfassets.net/2atbvuhykqrn/5dj6PpHkRGS9oP1kAb7oY/5aaee96ee3feb04aad39c3a4cf7e4de4/Queenstown-ski-holiday-cardrona-soho.webp',
    rating: 4.6, region: 'Wanaka',
    location: { address: 'Cardrona Valley Road, Cardrona' },
    category: 'adventure',
    tags: ['#skiing', '#snowboard', '#alpine', '#winter'],
    suitableFor: ['families', 'friends', 'couples'],
    physicalLevel: 'moderate', duration: 360, estimatedCost: 169, bestTimeOfDay: 'morning',
  },

  // ── Photography ──
  {
    name: 'Queenstown Sunrise at Lake Wakatipu',
    description: 'Photograph the mirror-like reflections of The Remarkables mountain range on Lake Wakatipu at dawn. Best from Queenstown Gardens foreshore.',
    imageUrl: 'https://live.staticflickr.com/7927/33423091458_29d439fb8c_b.jpg',
    rating: 4.9, region: 'Queenstown',
    location: { address: 'Queenstown Gardens, Park Street, Queenstown' },
    category: 'photography',
    tags: ['#sunrise', '#lake', '#mountains', '#reflections'],
    suitableFor: ['solo', 'couples', 'photographers'],
    physicalLevel: 'easy', duration: 90, estimatedCost: 0, bestTimeOfDay: 'morning',
  },
]

// ════════════════════════════════════════════════════════════════════
//  3. CONTACTS  (5 enquiries)
// ════════════════════════════════════════════════════════════════════
const contactsData = [
  {
    name: 'Alice Johnson',
    email: 'alice@example.com',
    phone: '+64 21 123 4567',
    message: 'Hi, I would like to know if you offer custom multi-day itinerary planning for Queenstown.',
  },
  {
    name: 'Bob Smith',
    email: 'bob@example.com',
    phone: '+64 22 234 5678',
    message: 'Can you recommend a guide who speaks Mandarin for a Milford Sound trip?',
  },
  {
    name: 'Charlie Brown',
    email: 'charlie@example.com',
    phone: '+64 21 345 6789',
    message: 'I am interested in a winter ski package around Queenstown. What options do you have?',
  },
  {
    name: 'Diana Lee',
    email: 'diana@example.com',
    phone: '+64 27 456 7890',
    message: 'We are a group of 8 foodies visiting Queenstown. Can a guide take us on a wine trail?',
  },
  {
    name: 'Frank Wilson',
    email: 'frank@example.com',
    phone: '+64 22 567 8901',
    message: 'Is there a photography-focused tour around Lake Wakatipu at sunrise?',
  },
]

// ════════════════════════════════════════════════════════════════════
//  SEED FUNCTION
// ════════════════════════════════════════════════════════════════════
async function seed() {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    })
    console.log('Connected to MongoDB\n')

    // ── Clear all collections ──
    await Promise.all([
      User.deleteMany({}),
      Activity.deleteMany({}),
      GuideProfile.deleteMany({}),
      Trip.deleteMany({}),
      Invitation.deleteMany({}),
      Review.deleteMany({}),
      Contact.deleteMany({}),
    ])
    console.log('Cleared all collections')

    // ── 1. Users ──
    const users = await User.insertMany(usersData)
    console.log(`Seeded ${users.length} users`)

    const tourists = users.filter(u => u.role === 'tourist')
    const guides   = users.filter(u => u.role === 'guide')

    // ── 2. Activities ──
    const activities = await Activity.insertMany(activitiesData)
    console.log(`Seeded ${activities.length} activities`)

    // ── 3. Guide Profiles ──
    const guideProfilesData = [
      {
        userId: guides[0]._id,
        bio: 'Born and raised in Queenstown. 10 years of guiding experience across adventure sports, hiking, and scenic tours.',
        region: 'Queenstown',
        languages: ['English', 'Maori'],
        isAvailable: true,
        avatarUrl: '',
      },
      {
        userId: guides[1]._id,
        bio: 'Passionate about Southland nature and wildlife. Specialise in Milford Sound cruises and Te Anau glow-worm caves.',
        region: 'Milford Sound',
        languages: ['English', 'Mandarin'],
        isAvailable: true,
        avatarUrl: '',
      },
      {
        userId: guides[2]._id,
        bio: 'Trail running enthusiast and certified mountain guide. I know every track from Queenstown to Wanaka.',
        region: 'Wanaka',
        languages: ['English', 'German'],
        isAvailable: true,
        avatarUrl: '',
      },
      {
        userId: guides[3]._id,
        bio: 'Food and wine expert based in Queenstown. Let me show you the best cellar doors, restaurants, and hidden gems.',
        region: 'Queenstown',
        languages: ['English', 'French', 'Japanese'],
        isAvailable: false,
        avatarUrl: '',
      },
    ]
    const guideProfiles = await GuideProfile.insertMany(guideProfilesData)
    console.log(`Seeded ${guideProfiles.length} guide profiles`)

    // ── 4. Trips ──
    const tripsData = [
      {
        userId: tourists[0]._id,
        title: 'Queenstown Adventure Week',
        destination: 'Queenstown',
        startDate: new Date('2026-05-10'),
        endDate:   new Date('2026-05-16'),
        duration: 7,
        preferences: {
          budget: 3000, groupSize: 2, transport: 'rental car',
          categories: ['adventure', 'nature'], physicalLevel: 'moderate',
        },
        itineraryJson: '',
        state: 'idle',
        isFavourited: true,
      },
      {
        userId: tourists[1]._id,
        title: 'Milford Sound & Fiordland Explorer',
        destination: 'Milford Sound',
        startDate: new Date('2026-06-01'),
        endDate:   new Date('2026-06-04'),
        duration: 4,
        preferences: {
          budget: 2000, groupSize: 4, transport: 'tour bus',
          categories: ['wildlife', 'nature'], physicalLevel: 'easy',
        },
        itineraryJson: '',
        state: 'completed',
        isFavourited: false,
      },
      {
        userId: tourists[2]._id,
        title: 'Queenstown Hiking Trip',
        destination: 'Queenstown',
        startDate: new Date('2026-04-20'),
        endDate:   new Date('2026-04-25'),
        duration: 6,
        preferences: {
          budget: 1500, groupSize: 1, transport: 'public bus',
          categories: ['nature', 'photography'], physicalLevel: 'hard',
        },
        itineraryJson: '',
        state: 'completed',
        isFavourited: true,
      },
      {
        userId: tourists[3]._id,
        title: 'Wine & Dine Queenstown',
        destination: 'Queenstown',
        startDate: new Date('2026-07-10'),
        endDate:   new Date('2026-07-13'),
        duration: 4,
        preferences: {
          budget: 2500, groupSize: 2, transport: 'rental car',
          categories: ['food', 'romance'], physicalLevel: 'easy',
        },
        itineraryJson: '',
        state: 'generating',
        isFavourited: false,
      },
      {
        userId: tourists[4]._id,
        title: 'Wanaka Winter Escape',
        destination: 'Wanaka',
        startDate: new Date('2026-08-01'),
        endDate:   new Date('2026-08-05'),
        duration: 5,
        preferences: {
          budget: 3500, groupSize: 3, transport: 'rental car',
          categories: ['adventure', 'chill'], physicalLevel: 'moderate',
        },
        itineraryJson: '',
        state: 'idle',
        isFavourited: false,
      },
      {
        userId: tourists[5]._id,
        title: 'South Island Photography Tour',
        destination: 'Queenstown',
        startDate: new Date('2026-05-20'),
        endDate:   new Date('2026-05-27'),
        duration: 8,
        preferences: {
          budget: 4000, groupSize: 1, transport: 'rental car',
          categories: ['photography', 'nature'], physicalLevel: 'moderate',
        },
        itineraryJson: '',
        state: 'completed',
        isFavourited: true,
      },
      {
        userId: tourists[6]._id,
        title: 'Family Fun Queenstown',
        destination: 'Queenstown',
        startDate: new Date('2026-09-15'),
        endDate:   new Date('2026-09-20'),
        duration: 6,
        preferences: {
          budget: 5000, groupSize: 5, transport: 'rental car',
          categories: ['culture', 'chill', 'food'], physicalLevel: 'easy',
        },
        itineraryJson: '',
        state: 'idle',
        isFavourited: false,
      },
      {
        userId: tourists[7]._id,
        title: 'Budget Backpacker Queenstown',
        destination: 'Queenstown',
        startDate: new Date('2026-06-10'),
        endDate:   new Date('2026-06-17'),
        duration: 8,
        preferences: {
          budget: 800, groupSize: 1, transport: 'public bus',
          categories: ['adventure', 'nature'], physicalLevel: 'hard',
        },
        itineraryJson: '',
        state: 'completed',
        isFavourited: false,
      },
    ]
    const trips = await Trip.insertMany(tripsData)
    console.log(`Seeded ${trips.length} trips`)

    // ── 5. Invitations ──
    // trips[1] (bob, completed), trips[2] (charlie, completed),
    // trips[5] (frank, completed), trips[7] (henry, completed) → completed invitations
    // trips[0] (alice) → active, trips[3] (diana) → pending, trips[4] (emma) → pending
    const invitationsData = [
      {
        touristId: tourists[0]._id, guideId: guides[0]._id, tripId: trips[0]._id,
        type: 'specific', message: 'Hi Mike, keen for an adventure week with a local!',
        status: 'active', acceptedAt: new Date('2026-04-08'),
      },
      {
        touristId: tourists[1]._id, guideId: guides[1]._id, tripId: trips[1]._id,
        type: 'specific', message: 'We need a Mandarin-speaking guide for Milford Sound.',
        status: 'completed', acceptedAt: new Date('2026-05-25'), completedAt: new Date('2026-06-04'),
      },
      {
        touristId: tourists[2]._id, guideId: guides[2]._id, tripId: trips[2]._id,
        type: 'public', message: 'Looking for a hiking buddy who knows the trails.',
        status: 'completed', acceptedAt: new Date('2026-04-15'), completedAt: new Date('2026-04-25'),
      },
      {
        touristId: tourists[3]._id, guideId: null, tripId: trips[3]._id,
        type: 'public', message: 'Any food-lover guide available for a wine & dine tour?',
        status: 'pending',
      },
      {
        touristId: tourists[4]._id, guideId: guides[2]._id, tripId: trips[4]._id,
        type: 'specific', message: 'Tom, can you guide us around Wanaka ski fields?',
        status: 'pending',
      },
      {
        touristId: tourists[5]._id, guideId: guides[0]._id, tripId: trips[5]._id,
        type: 'specific', message: 'Need someone who knows the best photo spots around Queenstown.',
        status: 'completed', acceptedAt: new Date('2026-05-15'), completedAt: new Date('2026-05-27'),
      },
      {
        touristId: tourists[7]._id, guideId: guides[2]._id, tripId: trips[7]._id,
        type: 'public', message: 'Budget trip but happy to pay for a solid guide.',
        status: 'completed', acceptedAt: new Date('2026-06-05'), completedAt: new Date('2026-06-17'),
      },
    ]
    const invitations = await Invitation.insertMany(invitationsData)
    console.log(`Seeded ${invitations.length} invitations`)

    // ── 6. Reviews (for completed invitations) ──
    // Use save() one-by-one so the post('save') hook recalculates GuideProfile ratings
    const reviewsData = [
      {
        touristId: tourists[1]._id, guideId: guides[1]._id,
        tripId: trips[1]._id, invitationId: invitations[1]._id,
        ratings: { serviceAttitude: 5, professionalExplanation: 5, itineraryControl: 4, professionalism: 5 },
        comment: 'Sara was amazing! Her Mandarin was perfect and the Milford Sound cruise was unforgettable.',
      },
      {
        touristId: tourists[2]._id, guideId: guides[2]._id,
        tripId: trips[2]._id, invitationId: invitations[2]._id,
        ratings: { serviceAttitude: 4, professionalExplanation: 5, itineraryControl: 5, professionalism: 4 },
        comment: 'Tom knows every trail like the back of his hand. Ben Lomond summit was epic!',
      },
      {
        touristId: tourists[5]._id, guideId: guides[0]._id,
        tripId: trips[5]._id, invitationId: invitations[5]._id,
        ratings: { serviceAttitude: 5, professionalExplanation: 4, itineraryControl: 5, professionalism: 5 },
        comment: 'Mike took me to the best sunrise spots. My photos turned out incredible.',
      },
      {
        touristId: tourists[7]._id, guideId: guides[2]._id,
        tripId: trips[7]._id, invitationId: invitations[6]._id,
        ratings: { serviceAttitude: 4, professionalExplanation: 4, itineraryControl: 3, professionalism: 4 },
        comment: 'Great value for a budget trip. Tom kept costs low and still showed me awesome spots.',
      },
    ]

    for (const data of reviewsData) {
      const review = new Review(data)
      await review.save() // triggers overallRating calc + GuideProfile update
    }
    console.log(`Seeded ${reviewsData.length} reviews (with guide rating recalculation)`)

    // ── 7. Contacts ──
    const contacts = await Contact.insertMany(contactsData)
    console.log(`Seeded ${contacts.length} contacts`)

    // ── Summary ──
    console.log('\n══════════════════════════════════')
    console.log('  Seed completed successfully!')
    console.log('══════════════════════════════════')
    console.log(`  Users:          ${users.length} (${tourists.length} tourists, ${guides.length} guides)`)
    console.log(`  Activities:     ${activities.length}`)
    console.log(`  Guide Profiles: ${guideProfiles.length}`)
    console.log(`  Trips:          ${trips.length}`)
    console.log(`  Invitations:    ${invitations.length}`)
    console.log(`  Reviews:        ${reviewsData.length}`)
    console.log(`  Contacts:       ${contacts.length}`)
    console.log('══════════════════════════════════')
    console.log('  All passwords:  Password123')
    console.log('══════════════════════════════════\n')
  } catch (err) {
    console.error('Seed failed:', err)
  } finally {
    await mongoose.disconnect()
  }
}

seed()
