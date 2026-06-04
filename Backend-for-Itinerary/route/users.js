import express from "express";
import {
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
} from "../controllers/userController.js";
// import { verifyAdmin, verifyUser } from "../utils/verifyToken.js";
import { verifyUser } from "../utils/verifyToken.js";
import verifyToken from "../utils/verifyToken.js";

const userRoute = express.Router();

userRoute.get("/me", verifyToken, getCurrentUser);
userRoute.put("/me", verifyToken, updateCurrentUser);
userRoute.get("/me/guide-profile", verifyToken, getCurrentGuideProfile);
userRoute.put("/me/guide-profile", verifyToken, updateCurrentGuideProfile);

userRoute.get("/:id", verifyUser, getUserById);
userRoute.put("/change-password", verifyToken, changePassword);

// userRoute.post("/", verifyAdmin, createUser);

// userRoute.get("/", verifyAdmin, getAllUsers);

// userRoute.get("/:id", verifyUser, getUserById);

// userRoute.put("/:id", verifyUser, updateUser);

// userRoute.delete("/:id", verifyUser, deleteUser);

export default userRoute;
