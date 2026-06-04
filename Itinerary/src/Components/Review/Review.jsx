import React from "react";
import { createPortal } from "react-dom";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import "./Review.css";

const renderStars = (score) => {
  const rounded = Math.round(score);
  return Array.from({ length: 5 }, (_, index) => (
    <span key={`${score}-${index}`} className={index < rounded ? "filled" : ""}>
      ★
    </span>
  ));
};

function formatReviewTime(value) {
  if (value == null || value === "") return "";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}

const Review = ({ guide, onClose }) => {
  if (!guide) {
    return null;
  }

  const { name, review, reviewList = [], avatarUrl } = guide;

  /** Portal to document.body so parent opacity (e.g. .tour-guide-list.is-disabled) does not dim this modal. */
  return createPortal(
    <div className="review-modal__overlay" role="dialog" aria-modal="true">
      <div className="review-modal" onClick={(e) => e.stopPropagation()}>
        <div className="review-modal__header">
          <h5>Guide Review</h5>
          <button type="button" className="review-modal__close" onClick={onClose} aria-label="Close">
            <i className="ri-close-line" />
          </button>
        </div>

        <div className="review-modal__profile">
          <img
            className="review-modal__avatar"
            src={resolveUserAvatarUrl(name, avatarUrl)}
            alt=""
          />
          <div>
            <h6>{name}</h6>
            <p className="review-modal__overall">Overall Rating: {review.overall}/5</p>
          </div>
        </div>

        <div className="review-modal__metrics">
          <div className="review-modal__metric">
            <span>Service Attitude</span>
            <div className="review-modal__stars">{renderStars(review.attitude)}</div>
          </div>
          <div className="review-modal__metric">
            <span>Professional Explanation</span>
            <div className="review-modal__stars">{renderStars(review.explanation)}</div>
          </div>
          <div className="review-modal__metric">
            <span>Itinerary Control</span>
            <div className="review-modal__stars">{renderStars(review.control)}</div>
          </div>
          <div className="review-modal__metric">
            <span>Professionalism</span>
            <div className="review-modal__stars">{renderStars(review.professionalism)}</div>
          </div>
        </div>

        <div className="review-modal__all-reviews">
          <h6>All Reviews</h6>
          {reviewList.length === 0 ? (
            <p className="review-modal__empty">No user reviews yet.</p>
          ) : (
            <div
              className="review-modal__all-reviews-scroll"
              tabIndex={0}
              aria-label="All reviews list"
            >
              {reviewList.map((item, index) => {
                const reviewerName = item.user || "Anonymous";
                const when = formatReviewTime(item.createdAt);
                return (
                  <div key={`${item.user}-${index}`} className="review-modal__item">
                    <div className="review-modal__item-header">
                      <div className="review-modal__item-meta">
                        <img
                          className="review-modal__item-avatar"
                          src={resolveUserAvatarUrl(reviewerName, item.avatarUrl)}
                          alt=""
                        />
                        <strong className="review-modal__item-user">{reviewerName}</strong>
                      </div>
                      <div className="review-modal__stars">{renderStars(item.score)}</div>
                    </div>
                    <p>{item.comment}</p>
                    {when ? (
                      <time
                        className="review-modal__item-time"
                        dateTime={item.createdAt ? String(item.createdAt) : undefined}
                      >
                        {when}
                      </time>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};

export default Review;
