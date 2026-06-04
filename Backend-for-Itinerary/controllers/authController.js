import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import GuideProfile from '../models/GuideProfile.js';

// Register a new user
export const registerUser = async (req, res) => {
  const { username, email, password, photo, role } = req.body;

  try {
    // Check if the username already exists
    const existingUsername = await User.findOne({ username });
    if (existingUsername) {
      return res.status(400).json({ message: 'Username already exists' });
    }

    // Check if the email + role combination already exists
    const existingUser = await User.findOne({ email, role });
    if (existingUser) {
      return res.status(400).json({ message: `A ${role} account with this email already exists` });
    }

    // Hash the password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create a new user
    const newUser = new User({
      username,
      email,
      password: hashedPassword,
      photo: photo || '',
      role: role || 'tourist'
    });

    await newUser.save();

    // Auto-create GuideProfile for new guides
    if (role === 'guide') {
      await GuideProfile.create({
        userId: newUser._id,
        bio: '',
        region: '',
        languages: [],
        isAvailable: true,
        avatarUrl: photo || '',
        averageRating: 0,
        totalReviews: 0,
        subRatingAverages: {
          serviceAttitude: 0,
          professionalExplanation: 0,
          itineraryControl: 0,
          professionalism: 0
        }
      });
    }

    res.status(201).json({ message: 'User registered successfully' });
  } catch (error) {
    console.error('Register error:', error);
    // Handle MongoDB duplicate key errors gracefully
    if (error.code === 11000) {
      const dupField = Object.keys(error.keyValue || {})[0];
      return res.status(400).json({ message: `${dupField || 'Field'} already exists`, error: error.message });
    }
    res.status(500).json({ message: 'Failed to register user', error: error.message });
  }
};

// Login user
export const loginUser = async (req, res) => {
  const { email, password, role } = req.body;

  try {
    // Find all users with this email or username
    let users = await User.find({ email });
    if (users.length === 0) {
      users = await User.find({ username: email });
    }
    if (users.length === 0) {
      return res.status(404).json({ message: 'User not found' });
    }

    // If multiple roles exist and no role specified, return list of roles
    if (users.length > 1 && !role) {
      return res.status(200).json({
        multiRole: true,
        roles: users.map(u => ({
          role: u.role,
          username: u.username,
          photo: u.photo
        }))
      });
    }

    // Find the specific user (by role if provided, otherwise the only one)
    const user = role
      ? users.find(u => u.role === role)
      : users[0];

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Compare the password
    const isPasswordCorrect = await bcrypt.compare(password, user.password);
    if (!isPasswordCorrect) {
      return res.status(401).json({ message: 'Password is incorrect' });
    }

    // Generate a JWT token
    const token = jwt.sign(
      { _id: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: '15d' }
    );

    res.status(200).json({
      id: user._id,
      username: user.username,
      email: user.email,
      role: user.role,
      photo: user.photo,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
      token,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to login' });
  }
};

// Check what roles exist for an email
export const checkUserRoles = async (req, res) => {
  const { email } = req.body;
  try {
    let users = await User.find({ email }).select('role username photo');
    if (users.length === 0) {
      users = await User.find({ username: email }).select('role username photo');
    }
    res.status(200).json({
      exists: users.length > 0,
      roles: users.map(u => ({ role: u.role, username: u.username, photo: u.photo }))
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ message: 'Failed to check roles' });
  }
};

export default { registerUser, loginUser, checkUserRoles };
