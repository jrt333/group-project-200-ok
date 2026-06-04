import axios from "axios";
import { BASE_URL } from "./config";
import type {
  GuideReviewsResponse,
  NormalizedGuideReview,
  PageQuery,
  ReviewApiBody,
  ReviewMetrics,
} from "../types/api";

const api = (token?: string) => {
  const base = typeof BASE_URL === "string" ? BASE_URL.trim() : "";
  const headers: Record<string, string> = {};
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return axios.create({
    baseURL: base,
    headers,
    withCredentials: true,
  });
};

/** API doc body: integers 1–5 */
export const mapReviewToApiBody = (review: ReviewMetrics, reviewText?: string): ReviewApiBody => ({
  serviceAttitude: Math.min(5, Math.max(1, Math.round(review.attitude))),
  professionalExplanation: Math.min(5, Math.max(1, Math.round(review.explanation))),
  itineraryControl: Math.min(5, Math.max(1, Math.round(review.control))),
  professionalism: Math.min(5, Math.max(1, Math.round(review.professionalism))),
  comment: reviewText ?? "",
});

export async function postTaskReview(
  taskId: string,
  review: ReviewMetrics,
  reviewText?: string,
  token?: string
): Promise<unknown> {
  const { data } = await api(token).post(
    `/tasks/${encodeURIComponent(taskId)}/reviews`,
    mapReviewToApiBody(review, reviewText)
  );
  return data;
}

export async function fetchTaskReview(taskId: string, token?: string): Promise<unknown> {
  const { data } = await api(token).get(`/tasks/${encodeURIComponent(taskId)}/review`);
  return data;
}

export async function fetchGuideReviews(
  guideId: string,
  { page = 1, limit = 20 }: PageQuery = {},
  token?: string
): Promise<GuideReviewsResponse> {
  const { data } = await api(token).get(`/guides/${encodeURIComponent(guideId)}/reviews`, {
    params: { page, limit },
  });
  return data as GuideReviewsResponse;
}

/** Backend GET /guides/:id/reviews → Review.jsx / TourGuideList shape */
export function normalizeGuideReviewsResponse(
  payload: GuideReviewsResponse
): NormalizedGuideReview | null {
  if (!payload?.guide) {
    return null;
  }
  const g = payload.guide;
  const review =
    g.review ||
    (payload.categoryRatings
      ? {
          overall: g.overallRating ?? 0,
          attitude: payload.categoryRatings.serviceAttitude,
          explanation: payload.categoryRatings.professionalExplanation,
          control: payload.categoryRatings.itineraryControl,
          professionalism: payload.categoryRatings.professionalism,
        }
      : {
          overall: g.overallRating ?? 0,
          attitude: 5,
          explanation: 5,
          control: 5,
          professionalism: 5,
        });

  const reviewList =
    payload.reviewList?.map((item) => ({
      user: item.user,
      score: item.score,
      comment: item.comment,
      avatarUrl: item.avatarUrl,
      createdAt: item.createdAt,
    })) ||
    (payload.reviews || []).map((r) => ({
      user: r.reviewerDisplayName,
      score: r.rating,
      comment: r.comment,
      avatarUrl: r.reviewerAvatarUrl,
      createdAt: r.createdAt,
    }));

  return {
    id: g.id,
    name: g.displayName,
    region: g.region ?? "",
    tags: g.tags ?? [],
    review,
    reviewList,
  };
}
