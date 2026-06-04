// userController.js

import User from "../models/User.js";
import GuideProfile from "../models/GuideProfile.js";

// Create a new user
// export const createUser = async (req, res) => {
//   try {
//     const newUser = new User(req.body);
//     const savedUser = await newUser.save();
//     res.status(201).json({
//       success: true,
//       message: "User created successfully",
//       data: savedUser,
//     });
//   } catch (error) {
//     console.error(error);
//     res.status(500).json({ success: false, message: "Failed to create user" });
//   }
// };

export const createUser = async (req, res) => {
  try {
    const newUser = new User(req.body);
    const savedUser = await newUser.save();
    res.status(201).json({
      success: true,
      message: "User created successfully",
      data: savedUser,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to create user" });
  }
};

// Get all users
export const getAllUsers = async (req, res) => {
  try {
    const users = await User.find();
    res.status(200).json({
      success: true,
      message: "Users retrieved successfully",
      data: users,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to get users" });
  }
};

// Get a single user by ID
export const getUserById = async (req, res) => {
  const userId = req.params.id;
  try {
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }
    res.status(200).json({
      success: true,
      message: "User retrieved successfully",
      data: user,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to get user" });
  }
};

// Update a user
export const updateUser = async (req, res) => {
  const userId = req.params.id;
  try {
    const updatedUser = await User.findByIdAndUpdate(
      userId,
      { $set: req.body },
      { new: true }
    );
    res.status(200).json({
      success: true,
      message: "User updated successfully",
      data: updatedUser,
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to update user" });
  }
};

// Delete a user
export const deleteUser = async (req, res) => {
  const userId = req.params.id;
  try {
    await User.findByIdAndDelete(userId);
    res.status(200).json({
      success: true,
      message: "User deleted successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to delete user" });
  }
};

export const getCurrentUser = async (req, res) => {
  try {
    const user = await User.findById(req.user._id).select("-password");
    if (!user) {
      return res.status(404).json({ success: false, message: "User not found" });
    }
    res.status(200).json({ success: true, data: user });
  } catch (error) {
    res.status(500).json({ success: false, message: "Failed to get user info" });
  }
};

// 更新当前登录用户的个人信息
export const updateCurrentUser = async (req, res) => {
  try {
    const userId = req.user._id;

    // 只允许更新白名单内的字段，防止注入
    const allowedFields = ['username', 'phone', 'bio', 'photo', 'age', 'interests', 'region', 'languages'];
    const updateData = {};
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      updateData,
      { new: true, runValidators: true }
    ).select("-password");

    if (!updatedUser) {
      return res.status(404).json({ message: "User not found" });
    }

    res.status(200).json({
      success: true,
      message: "Profile updated successfully",
      data: updatedUser
    });
  } catch (err) {
    console.error('Update profile error:', err);
    if (err.code === 11000 && err.keyPattern && err.keyPattern.username) {
      return res.status(409).json({ message: "Username already exists, please choose another name" });
    }
    res.status(500).json({ message: "Failed to update profile", error: err.message });
  }
};
export const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body;
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    const bcrypt = await import('bcrypt');
    const isMatch = await bcrypt.default.compare(currentPassword, user.password);
    if (!isMatch) {
      return res.status(400).json({ message: "Current password is wrong" });
    }

    const hashedPassword = await bcrypt.default.hash(newPassword, 10);
    user.password = hashedPassword;
    await user.save();

    res.json({ success: true, message: "Password changed" });
  } catch (err) {
    res.status(500).json({ message: "Failed to change password" });
  }
};

// Get current guide's GuideProfile (auto-create if missing)
export const getCurrentGuideProfile = async (req, res) => {
  try {
    let guideProfile = await GuideProfile.findOne({ userId: req.user._id });
    if (!guideProfile) {
      guideProfile = await GuideProfile.create({
        userId: req.user._id,
        bio: '',
        region: '',
        languages: [],
        isAvailable: true,
        avatarUrl: req.user.photo || '',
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
    res.status(200).json({ success: true, data: guideProfile });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to get guide profile" });
  }
};

// Update current guide's GuideProfile (auto-create if missing)
export const updateCurrentGuideProfile = async (req, res) => {
  try {
    const allowedFields = ['bio', 'region', 'languages', 'isAvailable', 'avatarUrl'];
    const updateData = {};
    allowedFields.forEach((field) => {
      if (req.body[field] !== undefined) {
        updateData[field] = req.body[field];
      }
    });

    let guideProfile = await GuideProfile.findOneAndUpdate(
      { userId: req.user._id },
      updateData,
      { new: true, runValidators: true }
    );

    // Auto-create if not exists
    if (!guideProfile) {
      guideProfile = await GuideProfile.create({
        userId: req.user._id,
        bio: '',
        region: updateData.region || '',
        languages: updateData.languages || [],
        isAvailable: updateData.isAvailable !== undefined ? updateData.isAvailable : true,
        avatarUrl: updateData.avatarUrl || req.user.photo || '',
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

    res.status(200).json({ success: true, message: "Guide profile updated", data: guideProfile });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: "Failed to update guide profile" });
  }
};

export default {
  createUser,
  getAllUsers,
  getUserById,
  updateUser,
  deleteUser,
  getCurrentUser,
  changePassword,
  updateCurrentUser,
  getCurrentGuideProfile,
  updateCurrentGuideProfile
};
