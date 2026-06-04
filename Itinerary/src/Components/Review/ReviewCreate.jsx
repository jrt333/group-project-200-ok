import React, { useState } from "react";
import { Input } from "reactstrap";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import "./ReviewCreate.css";

const ScoreEditor = ({ label, value, onChange }) => (
  <div className="review-create__metric">
    <span>{label}</span>
    <div className="review-create__star-editor">
      {[0, 1, 2, 3, 4].map((index) => {
        const fullValue = index + 1;
        const halfValue = index + 0.5;
        const isFull = value >= fullValue;
        const isHalf = !isFull && value >= halfValue;

        return (
          <div key={`${label}-${index}`} className="review-create__star-wrap">
            <button
              type="button"
              className="review-create__star-hit half"
              onClick={() => onChange(halfValue)}
              aria-label={`${label} ${halfValue} stars`}
            />
            <button
              type="button"
              className="review-create__star-hit full"
              onClick={() => onChange(fullValue)}
              aria-label={`${label} ${fullValue} stars`}
            />
            <span className={`review-create__star ${isFull ? "full" : isHalf ? "half" : ""}`}>★</span>
          </div>
        );
      })}
      <span className="review-create__star-value">{value.toFixed(1)}</span>
    </div>
  </div>
);

const ReviewCreate = ({ guide, reviewText, onClose, onSave }) => {
  const [editableReview, setEditableReview] = useState({
    overall: 5,
    attitude: 5,
    explanation: 5,
    control: 5,
    professionalism: 5,
  });
  const [editableText, setEditableText] = useState(reviewText || "");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  if (!guide) {
    return null;
  }

  const handleSave = async () => {
    setSaveError("");
    setSaving(true);
    try {
      await Promise.resolve(
        onSave({
          review: editableReview,
          reviewText: editableText,
        })
      );
    } catch (err) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        err?.message ||
        "Failed to submit review.";
      setSaveError(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="review-create__overlay" role="dialog" aria-modal="true">
      <div className="review-create__modal">
        <div className="review-create__header">
          <h5>Create Review</h5>
          <button type="button" className="review-create__close" onClick={onClose} aria-label="Close">
            <i className="ri-close-line" />
          </button>
        </div>

        <div className="review-create__profile">
          <img
            className="review-create__avatar"
            src={resolveUserAvatarUrl(guide.name, guide.avatarUrl || guide.photo)}
            alt=""
          />
          <div>
            <h6>{guide.name}</h6>
            <p className="review-create__hint">Edit scores and traveler comment.</p>
          </div>
        </div>

        <div className="review-create__metrics">
          <ScoreEditor
            label="Overall Rating"
            value={editableReview.overall}
            onChange={(score) => setEditableReview((prev) => ({ ...prev, overall: score }))}
          />
          <ScoreEditor
            label="Service Attitude"
            value={editableReview.attitude}
            onChange={(score) => setEditableReview((prev) => ({ ...prev, attitude: score }))}
          />
          <ScoreEditor
            label="Professional Explanation"
            value={editableReview.explanation}
            onChange={(score) => setEditableReview((prev) => ({ ...prev, explanation: score }))}
          />
          <ScoreEditor
            label="Itinerary Control"
            value={editableReview.control}
            onChange={(score) => setEditableReview((prev) => ({ ...prev, control: score }))}
          />
          <ScoreEditor
            label="Professionalism"
            value={editableReview.professionalism}
            onChange={(score) => setEditableReview((prev) => ({ ...prev, professionalism: score }))}
          />
        </div>

        <div className="review-create__comment">
          <h6>Traveler Comment</h6>
          <Input
            type="textarea"
            rows="4"
            placeholder="Write your review here..."
            value={editableText}
            onChange={(event) => setEditableText(event.target.value)}
          />
        </div>

        {saveError && <p className="text-danger small mb-2">{saveError}</p>}

        <div className="review-create__actions">
          <button type="button" className="review-create__btn cancel" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="button" className="review-create__btn save" onClick={handleSave} disabled={saving}>
            {saving ? "Saving…" : "Save Review"}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ReviewCreate;
