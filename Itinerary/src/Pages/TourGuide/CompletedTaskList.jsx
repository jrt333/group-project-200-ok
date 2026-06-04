import React, { useContext, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Col, Container, Row } from "reactstrap";
import SingleReview from "../../Components/Review/SingleReview";
import { AuthContext } from "../../context/AuthContext";
import { BASE_URL } from "../../utils/config";
import { fetchCompletedTrips } from "../../utils/guideApi";
import { buildItineraryResultNavigation } from "../../utils/itineraryResultNavigation";
import {
  guideTotalFeeLabel,
  guideWorkingHoursLabel,
} from "../../utils/guideTaskDisplay";
import { GUIDE_TASK_LIST_EMPTY_HINT } from "../../utils/guideTaskListUi";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import { fetchTaskReview } from "../../utils/reviewApi";
import "../../styles/TourGuideTaskList.css";

// const FALLBACK_COMPLETED_TASKS = [
//   {
//     taskId: "task-170801",
//     touristName: "Ava Taylor",
//     touristAvatar: "https://i.pravatar.cc/100?img=5",
//     region: "Nelson & Marlborough",
//     startTime: "03/01/2026 09:00 AM",
//     endTime: "03/03/2026 06:00 PM",
//     travelers: 2,
//     travelMode: "car",
//     budget: "3000-5000",
//     guideReview: {
//       name: "Nina Zhao",
//       review: {
//         overall: 4.8,
//         attitude: 5,
//         explanation: 4.5,
//         control: 5,
//         professionalism: 4.5,
//       },
//       text: "Nina was super professional, managed the timing perfectly, and gave us clear context at every stop.",
//     },
//   },
//   {
//     taskId: "task-170802",
//     touristName: "Noah White",
//     touristAvatar: "https://i.pravatar.cc/100?img=17",
//     region: "Otago",
//     startTime: "03/10/2026 08:15 AM",
//     endTime: "03/12/2026 07:30 PM",
//     travelers: 3,
//     travelMode: "flight",
//     budget: "5000-8000",
//     guideReview: {
//       name: "Leo Liu",
//       review: {
//         overall: 4.7,
//         attitude: 4.5,
//         explanation: 4.5,
//         control: 5,
//         professionalism: 5,
//       },
//       text: "Leo did a fantastic job with route control and safety. Communication was always quick and clear.",
//     },
//   },
// ];

const CompletedTaskList = () => {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [selectedReview, setSelectedReview] = useState(null);
  const [reviewLoadingId, setReviewLoadingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(null);
      if (!BASE_URL) {
        setLoading(false);
        return;
      }
      try {
        const list = await fetchCompletedTrips(user?.token);
        if (cancelled) {
          return;
        }
        setTasks(list);
      } catch (e) {
        if (!cancelled) {
          setLoadError(e?.message || "Failed to load completed trips.");
          setTasks([]);
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.token]);

  const rowHasReview = (task) => {
    const v = task?.hasReview;
    if (v === true || v === 1) return true;
    if (typeof v === "string") return v.toLowerCase() === "true";
    return false;
  };

  const openTaskReview = async (task) => {
    if (!BASE_URL) {
      setSelectedReview(task);
      return;
    }
    const invitationId = task._id != null ? String(task._id) : "";
    setReviewLoadingId(invitationId);
    try {
      const data = await fetchTaskReview(invitationId, user?.token);
      setSelectedReview({
        ...task,
        guideReview: {
          name: data.tourist?.username || task.touristName,
          avatarUrl: data.tourist?.avatarUrl ?? null,
          review: {
            overall: data.overallRating,
            attitude: data.ratings?.serviceAttitude,
            explanation: data.ratings?.professionalExplanation,
            control: data.ratings?.itineraryControl,
            professionalism: data.ratings?.professionalism,
          },
          text: data.comment,
          createdAt: data.createdAt,
        },
      });
    } catch {
      setSelectedReview(task);
    } finally {
      setReviewLoadingId(null);
    }
  };

  return (
    <section className="tour-guide-task-page">
      <Container>
        <Row className="justify-content-center">
          <Col lg="11">
            <div className="tour-guide-task-card">
              <h2 className="mb-3">Completed Tasks</h2>
              {loadError && (
                <p className="text-danger small mb-2">{loadError}</p>
              )}
              {loading ? (
                <p className="text-muted">Loading…</p>
              ) : !loadError && tasks.length === 0 ? (
                <p className="tour-guide-task-empty-hint">
                  {GUIDE_TASK_LIST_EMPTY_HINT}
                </p>
              ) : (
                <div className="tour-guide-task-list">
                  {tasks.map((task) => (
                    <div
                      key={task._id || task.taskId}
                      className="tour-guide-task-row"
                    >
                      <div className="tour-guide-task-main">
                        <div className="tour-guide-task-tourist">
                          <img
                            className="tour-guide-task-avatar"
                            src={resolveUserAvatarUrl(
                              task.touristName,
                              task.touristAvatar,
                            )}
                            alt={task.touristName || ""}
                          />
                          <div>
                            <span className="tour-guide-task-label">
                              Tourist
                            </span>
                            <span className="tour-guide-task-value">
                              {task.touristName}
                            </span>
                          </div>
                        </div>
                        <div>
                          <span className="tour-guide-task-label">Region</span>
                          <span className="tour-guide-task-value">
                            {task.region}
                          </span>
                        </div>
                        <div>
                          <span className="tour-guide-task-label">
                            Start Time
                          </span>
                          <span className="tour-guide-task-value">
                            {task.startTime}
                          </span>
                        </div>
                        <div>
                          <span className="tour-guide-task-label">
                            End Time
                          </span>
                          <span className="tour-guide-task-value">
                            {task.endTime}
                          </span>
                        </div>
                        <div className="tour-guide-task-stats-mobile">
                        <div className="tour-guide-task-stat">
                          <span className="tour-guide-task-label">
                            Working Hours
                          </span>
                          <span className="tour-guide-task-value">
                            {guideWorkingHoursLabel(task)}
                          </span>
                        </div>
                        <div className="tour-guide-task-stat">
                          <span className="tour-guide-task-label">
                            Total Fee
                          </span>
                          <span className="tour-guide-task-value">
                            {guideTotalFeeLabel(task)}
                          </span>
                        </div>
                        </div>
                        <div className="tour-guide-task-actions">
                          <button
                            type="button"
                            className="itinerary-history-view-btn"
                            onClick={() => {
                              const n = buildItineraryResultNavigation(
                                task,
                                location.pathname,
                              );
                              navigate(n.to, { state: n.state });
                            }}
                          >
                            View Details
                          </button>
                          {rowHasReview(task) && (
                            <button
                              type="button"
                              className="tour-guide-btn"
                              disabled={reviewLoadingId === String(task._id)}
                              onClick={() => openTaskReview(task)}
                            >
                              {reviewLoadingId === String(task._id)
                                ? "Loading…"
                                : "View Review"}
                            </button>
                          )}
                        </div>
                      </div>
                      {task.message && (
                        <div className="tour-guide-task-message">
                          <span className="tour-guide-task-label">Message</span>
                          <span className="tour-guide-task-message-text">
                            "{task.message}"
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Col>
        </Row>
      </Container>

      {selectedReview && (
        <SingleReview
          guide={selectedReview.guideReview}
          reviewText={selectedReview.guideReview?.text}
          onClose={() => setSelectedReview(null)}
        />
      )}
    </section>
  );
};

export default CompletedTaskList;
