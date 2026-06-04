import express from 'express';
import {
  registerUser,
  loginUser,
  checkUserRoles,
} from "../controllers/authController.js"

const authRoute = express.Router();

// Register a new user
authRoute.post('/register', registerUser);

// Login user
authRoute.post('/login', loginUser);

// Check roles for an email
authRoute.post('/check-roles', checkUserRoles);

export default authRoute;
