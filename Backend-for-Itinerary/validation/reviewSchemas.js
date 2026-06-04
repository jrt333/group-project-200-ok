import * as yup from "yup";

const idSchema = yup.string().trim().required();

export const taskIdParamsSchema = yup.object({
  taskId: idSchema,
});

export const guideIdParamsSchema = yup.object({
  guide_id: idSchema,
});

export const pageQuerySchema = yup.object({
  page: yup.number().integer().min(1).default(1),
  limit: yup.number().integer().min(1).max(100).default(20),
});

export const createTaskReviewBodySchema = yup.object({
  serviceAttitude: yup.number().integer().min(1).max(5).optional(),
  professionalExplanation: yup.number().integer().min(1).max(5).optional(),
  itineraryControl: yup.number().integer().min(1).max(5).optional(),
  professionalism: yup.number().integer().min(1).max(5).optional(),
  comment: yup.string().optional(),
});
