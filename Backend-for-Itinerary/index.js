import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import mongoose from "mongoose";
import cookieParser from "cookie-parser";
import mongoSanitize from "express-mongo-sanitize";
import xss from "xss";
import authRoute from "./route/auth.js";
import userRoute from "./route/users.js";
import contactRoute from "./route/contact.js";
import { taskReviewRoute, guideReviewRoute } from "./route/review.js";
import planRoute from "./route/plan.js";
import guideRoute from "./route/guide.js";
import invitationRoute from "./route/invitation.js";
import activityRoute from "./route/activity.js";
import { startPlanningSlotReconciler } from "./utils/planningConcurrency.js";
import { startMetricsAlertWorker } from "./workers/metricsAlertWorker.js";
import User from "./models/User.js";
dotenv.config();
const app = express();
const port = process.env.PORT || 8000;

app.get('/', (req, res) => {
  res.send('Hello, world!');
});

mongoose.set("strictQuery", false);

async function connect() {
  try {
    await mongoose.connect(process.env.MONGO_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    // Sync indexes: drops old indexes no longer in schema and creates new ones
    await User.syncIndexes();
    console.log("MongoDB Database Connected");
    startPlanningSlotReconciler();
    startMetricsAlertWorker();
  } catch (err) {
    console.log("MongoDB Database Connection Failed:", err.message);
  }
}

const defaultAllowedOrigins = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5173",
  "http://trip-planner-zenithnode.s3-website-ap-southeast-2.amazonaws.com",
  "https://trip-planner-zenithnode.s3-website-ap-southeast-2.amazonaws.com",
];

const configuredAllowedOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
  : [];

const allowedOrigins = [...new Set([...defaultAllowedOrigins, ...configuredAllowedOrigins])];

const corsOptions = {
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }

    return callback(new Error(`Not allowed by CORS: ${origin}`));
  },
  credentials: true,
};

// ========== Security: XSS Sanitizer ==========
const sanitizeXSS = (obj) => {
  if (typeof obj === 'string') {
    return xss(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(sanitizeXSS);
  }
  if (obj && typeof obj === 'object') {
    const sanitized = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        sanitized[key] = sanitizeXSS(obj[key]);
      }
    }
    return sanitized;
  }
  return obj;
};

const xssMiddleware = (req, res, next) => {
  if (req.body) req.body = sanitizeXSS(req.body);
  if (req.query) req.query = sanitizeXSS(req.query);
  if (req.params) req.params = sanitizeXSS(req.params);
  next();
};

// ========== Middleware Stack ==========
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ limit: '10mb', extended: true }));
app.use(cors(corsOptions));
app.use(cookieParser());

// Prevent NoSQL injection: remove `$` and `.` from user input
app.use(mongoSanitize());

// Prevent XSS: sanitize all incoming strings
app.use(xssMiddleware);

// ========== Routes ==========
app.use("/api/v1/auth", authRoute);
app.use("/api/v1/users", userRoute);
app.use("/api/v1/contact", contactRoute);
app.use("/api/v1/tasks", taskReviewRoute);
app.use("/api/v1/guides", guideReviewRoute);
app.use("/api/v1/trips", planRoute);
app.use("/api/v1/guide/invitations", guideRoute);
app.use("/api/v1/tourist", invitationRoute);
app.use("/api/v1/activities", activityRoute);

app.listen(port, () => {
  connect();
  console.log("Server is listening on port", port);
});
