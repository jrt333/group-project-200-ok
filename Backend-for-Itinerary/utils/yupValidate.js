import { ValidationError } from "yup";

/**
 * Controller-level Yup validation (Approach A).
 * Returns true when validation passes, otherwise writes 400 response and returns false.
 */
export async function validateRequest(res, req, schemas) {
  try {
    if (schemas.params) {
      req.params = await schemas.params.validate(req.params, {
        abortEarly: false,
        stripUnknown: true,
      });
    }
    if (schemas.query) {
      req.query = await schemas.query.validate(req.query, {
        abortEarly: false,
        stripUnknown: true,
      });
    }
    if (schemas.body) {
      req.body = await schemas.body.validate(req.body, {
        abortEarly: false,
        stripUnknown: true,
      });
    }
    return true;
  } catch (error) {
    if (error instanceof ValidationError) {
      res.status(400).json({
        code: 400,
        msg: "Invalid request parameters",
        errors: error.errors,
      });
      return false;
    }
    throw error;
  }
}
