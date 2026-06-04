import React, { useContext, useEffect, useLayoutEffect, useState } from "react";
import { Input } from "reactstrap";
import Review from "../Review/Review";
import { AuthContext } from "../../context/AuthContext";
import { BASE_URL } from "../../utils/config";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import { getTouristApiBase, fetchTouristGuides } from "../../utils/invitationApi";
import { fetchGuideReviews, normalizeGuideReviewsResponse } from "../../utils/reviewApi";
import "./TourGuideList.css";

/** Per project list API convention: page from 1, limit in [1, 100]. */
const GUIDES_PAGE_LIMIT = 5;

const TourGuideList = ({ selectedGuideIds, onSelectionChange, disabled }) => {
  const { user } = useContext(AuthContext);
  const [guides, setGuides] = useState([]);
  const [keyword, setKeyword] = useState("");
  const [minRating, setMinRating] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [guideError, setGuideError] = useState("");
  const [reviewGuide, setReviewGuide] = useState(null);
  const [reviewLoadingId, setReviewLoadingId] = useState(null);

  useLayoutEffect(() => {
    setCurrentPage(1);
  }, [keyword, minRating]);

  useEffect(() => {
    let cancelled = false;
    let timerId = null;
    const base = getTouristApiBase();
    if (!base) {
      return;
    }

    timerId = window.setTimeout(async () => {
      setIsLoading(true);
      setGuideError("");
      try {
        const params = {
          page: currentPage,
          limit: GUIDES_PAGE_LIMIT,
          keyword: keyword.trim() || undefined,
          minRating: minRating ? Number(minRating) : undefined,
        };
        const data = await fetchTouristGuides(params, user?.token);
        const list = data?.guides;
        if (!cancelled && Array.isArray(list)) {
          setGuides(list);
          setPagination(data?.pagination ?? null);
        }
      } catch (error) {
        if (!cancelled) {
          setGuides([]);
          setPagination(null);
          setGuideError(error?.response?.data?.msg || "Failed to load guides.");
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      if (timerId) {
        window.clearTimeout(timerId);
      }
    };
  }, [keyword, minRating, currentPage, user?.token]);

  const openGuideReview = async (guide) => {
    const guideId = guide.id || guide._id;
    if (!guideId) {
      return;
    }
    if (!BASE_URL) {
      setReviewGuide(guide);
      return;
    }
    setReviewLoadingId(guideId);
    try {
      const data = await fetchGuideReviews(guideId, { page: 1, limit: 20 }, user?.token);
      const normalized = normalizeGuideReviewsResponse(data);
      if (normalized && normalized.id === guideId) {
        setReviewGuide(normalized);
      } else {
        setReviewGuide(guide);
      }
    } catch {
      setReviewGuide(guide);
    } finally {
      setReviewLoadingId(null);
    }
  };

  const toggleGuide = (guideId) => {
    if (disabled) {
      return;
    }

    onSelectionChange([guideId]);
  };

  const totalPages =
    pagination && pagination.limit > 0
      ? Math.max(1, Math.ceil(pagination.totalCount / pagination.limit))
      : 1;

  return (
    <div className={`tour-guide-list ${disabled ? "is-disabled" : ""}`}>
      <div className="tour-guide-list__filters">
        <Input
          type="text"
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
          placeholder="Search guide name, region, or language"
        />
        <Input
          type="select"
          value={minRating}
          onChange={(event) => setMinRating(event.target.value)}
          aria-label="Minimum guide rating"
        >
          <option value="">Any rating</option>
          <option value="4.5">4.5 and up</option>
          <option value="4">4.0 and up</option>
          <option value="3">3.0 and up</option>
        </Input>
      </div>

      {disabled && <p className="tour-guide-list__hint">Public invitation selected. Guide list is view-only.</p>}
      {!disabled && <p className="tour-guide-list__hint">Choose one guide for a specific invitation.</p>}
      {guideError && <p className="tour-guide-list__error">{guideError}</p>}

      <div className="tour-guide-list__items">
        {isLoading ? (
          <p className="tour-guide-list__empty">Loading guides...</p>
        ) : guides.length === 0 ? (
          <p className="tour-guide-list__empty">No matching guides found.</p>
        ) : (
          guides.map((guide) => {
            const guideId = guide.id || guide._id;
            const isChecked = selectedGuideIds.includes(guideId);
            const rating = Number(guide.overallRating || guide.review?.overall || 0);
            const ratingLabel = rating > 0 ? rating.toFixed(1) : "No rating";
            const isAvailable = guide.isAvailable !== false;
            return (
              <div key={guideId} className={`tour-guide-list__item ${!isAvailable ? 'unavailable' : ''}`}>
                <label className="tour-guide-list__select">
                  <input
                    type="radio"
                    name="selectedGuide"
                    checked={isChecked}
                    onChange={() => toggleGuide(guideId)}
                    disabled={disabled || !isAvailable}
                  />
                  <img
                    className="tour-guide-list__avatar"
                    src={resolveUserAvatarUrl(
                      guide.name || guide.displayName || "Guide",
                      guide.avatarUrl || guide.photo
                    )}
                    alt=""
                  />
                  <span>
                    {guide.name} {isAvailable ? "" : "(Unavailable)"} | {guide.region} | {(guide.tags || []).join(" / ")}
                    <small>Rating {ratingLabel} ({guide.totalReviews || 0} reviews)</small>
                  </span>
                </label>
                <button
                  type="button"
                  className="tour-guide-list__review-btn"
                  disabled={reviewLoadingId === guideId}
                  onClick={() => openGuideReview(guide)}
                >
                  {reviewLoadingId === guideId ? "Loading..." : "View Review"}
                </button>
              </div>
            );
          })
        )}
      </div>

      {pagination && pagination.totalCount > 0 && (
        <div className="tour-guide-list__pagination" role="navigation" aria-label="Guide list pages">
          <button
            type="button"
            className="tour-guide-list__page-btn"
            disabled={isLoading || !pagination.hasPrev}
            onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
          >
            Previous
          </button>
          <span className="tour-guide-list__pagination-info">
            Page {pagination.page} of {totalPages} ({pagination.totalCount} guides)
          </span>
          <button
            type="button"
            className="tour-guide-list__page-btn"
            disabled={isLoading || !pagination.hasNext}
            onClick={() => setCurrentPage((p) => p + 1)}
          >
            Next
          </button>
        </div>
      )}

      {reviewGuide && <Review guide={reviewGuide} onClose={() => setReviewGuide(null)} />}
    </div>
  );
};

export default TourGuideList;
