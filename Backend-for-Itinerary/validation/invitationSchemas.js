import * as yup from "yup";
import mongoose from "mongoose";

const objectIdSchema = (fieldName) =>
  yup
    .string()
    .trim()
    .required(`${fieldName} is required`)
    .test("is-object-id", `${fieldName} must be a valid ObjectId`, (value) =>
      mongoose.Types.ObjectId.isValid(value)
    );

const optionalObjectIdSchema = (fieldName) =>
  yup
    .string()
    .trim()
    .transform((value) => (value === "" ? undefined : value))
    .optional()
    .test("is-object-id", `${fieldName} must be a valid ObjectId`, (value) =>
      value ? mongoose.Types.ObjectId.isValid(value) : true
    );

const optionalNumberSchema = () =>
  yup
    .number()
    .transform((value, originalValue) =>
      originalValue === "" || originalValue === undefined ? undefined : value
    )
    .optional();

export const invitationIdParamsSchema = yup.object({
  id: objectIdSchema("Invitation id"),
});

export const searchGuidesQuerySchema = yup.object({
  page: yup.number().integer().min(1).default(1),
  limit: yup.number().integer().min(1).max(100).default(20),
  keyword: yup.string().trim().max(80).optional(),
  minRating: optionalNumberSchema().min(0).max(5),
});

export const issueInvitationBodySchema = yup.object({
  tripId: objectIdSchema("Trip id"),
  guideId: optionalObjectIdSchema("Guide id"),
  message: yup.string().trim().max(1000).optional(),
});

export const listInvitationsQuerySchema = yup.object({
  page: yup.number().integer().min(1).default(1),
  limit: yup.number().integer().min(1).max(100).default(20),
  tripId: optionalObjectIdSchema("Trip id"),
  status: yup
    .string()
    .trim()
    .oneOf(["pending", "active", "completed", "withdrawn"])
    .optional(),
});
