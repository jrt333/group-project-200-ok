import React from "react";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import "./SingleReview.css";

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

const SingleReview = ({ guide, onClose, reviewText }) => {
  if (!guide) {
    return null;
  }

  const { name, review, avatarUrl } = guide;

  return (
    <div className="single-review__overlay" role="dialog" aria-modal="true">
      <div className="single-review__modal">
        <div className="single-review__header">
          <h5>Guide Rating Review</h5>
          <button type="button" className="single-review__close" onClick={onClose} aria-label="Close">
            <i className="ri-close-line" />
          </button>
        </div>

        <div className="single-review__profile">
          <img
            className="single-review__avatar"
            src={resolveUserAvatarUrl(name, avatarUrl)}
            alt=""
          />
          <div>
            <h6>{name}</h6>
            <p className="single-review__overall">Overall Rating: {review.overall}/5</p>
          </div>
        </div>

        <div className="single-review__metrics">
          <div className="single-review__metric">
            <span>Service Attitude</span>
            <div className="single-review__stars">{renderStars(review.attitude)}</div>
          </div>
          <div className="single-review__metric">
            <span>Professional Explanation</span>
            <div className="single-review__stars">{renderStars(review.explanation)}</div>
          </div>
          <div className="single-review__metric">
            <span>Itinerary Control</span>
            <div className="single-review__stars">{renderStars(review.control)}</div>
          </div>
          <div className="single-review__metric">
            <span>Professionalism</span>
            <div className="single-review__stars">{renderStars(review.professionalism)}</div>
          </div>
        </div>

        <div className="single-review__comment">
          <h6>Traveler Comment</h6>
          <p>{reviewText || "No review text provided."}</p>
          {guide.createdAt ? (
            <time
              className="single-review__review-time"
              dateTime={String(guide.createdAt)}
            >
              {formatReviewTime(guide.createdAt)}
            </time>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default SingleReview;
