import express from "express";
import verifyToken from "../utils/verifyToken.js";
import {
  issueInvitation,
  listTouristInvitations,
  revokeInvitation,
  searchGuides,
} from "../controllers/invitationController.js";

const invitationRoute = express.Router();

invitationRoute.get("/invitations", verifyToken, listTouristInvitations);
invitationRoute.post("/invitations", verifyToken, issueInvitation);
invitationRoute.delete("/invitations/:id", verifyToken, revokeInvitation);
invitationRoute.get("/guides", verifyToken, searchGuides);

export default invitationRoute;
