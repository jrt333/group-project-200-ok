export interface PageQuery {
  page?: number;
  limit?: number;
}

export interface GuideSearchQuery extends PageQuery {
  keyword?: string;
  minRating?: number;
}

export interface TouristGuidePagination {
  totalCount: number;
  page: number;
  limit: number;
  hasNext?: boolean;
  hasPrev?: boolean;
  hasMore: boolean;
}

export interface TouristGuide {
  id?: string;
  _id?: string;
  name?: string;
  displayName?: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  region?: string;
  tags?: string[];
  languages?: string[];
  overallRating?: number;
  totalReviews?: number;
  [key: string]: unknown;
}

export interface TouristGuideListResponse {
  guides: TouristGuide[];
  pagination: TouristGuidePagination;
}

export interface InvitationBody {
  tripId: string;
  guideId?: string;
  message?: string;
}

export interface TouristInvitation {
  _id: string;
  id?: string;
  tripId: string;
  tripTitle?: string;
  guideId?: string | null;
  guideName?: string;
  guideEmail?: string;
  guidePhone?: string;
  guidePhoto?: string;
  region?: string;
  type: "public" | "specific";
  message?: string;
  status: "pending" | "active" | "completed" | "withdrawn";
  createdAt?: string;
  updatedAt?: string;
  acceptedAt?: string | null;
  completedAt?: string | null;
}

export interface TouristInvitationResponse {
  message?: string;
  invitation: TouristInvitation;
}

export interface TouristInvitationListResponse {
  invitations: TouristInvitation[];
  pagination: TouristGuidePagination;
}

export interface ReviewMetrics {
  overall?: number;
  attitude: number;
  explanation: number;
  control: number;
  professionalism: number;
}

export interface ReviewApiBody {
  serviceAttitude: number;
  professionalExplanation: number;
  itineraryControl: number;
  professionalism: number;
  comment: string;
}

export interface GuideReviewListItem {
  user: string;
  score: number;
  comment: string;
  avatarUrl?: string | null;
  createdAt?: string | Date;
}

export interface GuideReviewSummary {
  overall: number;
  attitude: number;
  explanation: number;
  control: number;
  professionalism: number;
}

export interface GuideInfo {
  id: string;
  displayName: string;
  avatarUrl?: string | null;
  region?: string;
  tags?: string[];
  overallRating?: number;
  review?: GuideReviewSummary;
}

export interface CategoryRatings {
  serviceAttitude: number;
  professionalExplanation: number;
  itineraryControl: number;
  professionalism: number;
}

export interface GuideReviewsPagination {
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  hasNext: boolean;
  hasPrev: boolean;
}

export interface GuideReviewItem {
  reviewerDisplayName: string;
  rating: number;
  comment: string;
  reviewerAvatarUrl?: string | null;
  createdAt?: string | Date;
}

export interface GuideReviewsResponse {
  guide?: GuideInfo;
  categoryRatings?: CategoryRatings;
  reviews?: GuideReviewItem[];
  reviewList?: GuideReviewListItem[];
  pagination?: GuideReviewsPagination;
}

export interface NormalizedGuideReview {
  id: string;
  name: string;
  region: string;
  tags: string[];
  review: GuideReviewSummary;
  reviewList: GuideReviewListItem[];
}
