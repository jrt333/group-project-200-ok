import React, { useContext, useEffect, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Col, Container, Row } from "reactstrap";
import { AuthContext } from "../../context/AuthContext";
import { BASE_URL } from "../../utils/config";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import { completeTripApi, fetchActiveTrips } from "../../utils/guideApi";
import { buildItineraryResultNavigation } from "../../utils/itineraryResultNavigation";
import {
  guideTotalFeeLabel,
  guideWorkingHoursLabel,
} from "../../utils/guideTaskDisplay";
import { GUIDE_TASK_LIST_EMPTY_HINT } from "../../utils/guideTaskListUi";
import "../../styles/TourGuideTaskList.css";

// const FALLBACK_IN_PROGRESS_TASKS = [
//   {
//     taskId: "task-180101",
//     touristName: "Mia Cooper",
//     touristAvatar: "https://i.pravatar.cc/100?img=30",
//     region: "Wellington & Wairarapa",
//     startTime: "04/08/2026 10:00 AM",
//     endTime: "04/10/2026 05:30 PM",
//     travelers: 2,
//     travelMode: "train",
//     budget: "1500-3000",
//     isCompleted: false,
//   },
//   {
//     taskId: "task-180102",
//     touristName: "Liam Brown",
//     touristAvatar: "https://i.pravatar.cc/100?img=22",
//     region: "Northland & Auckland",
//     startTime: "04/20/2026 08:45 AM",
//     endTime: "04/23/2026 07:00 PM",
//     travelers: 4,
//     travelMode: "bus",
//     budget: "3000-5000",
//     isCompleted: false,
//   },
// ];

const InProgressTaskList = () => {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [completingId, setCompletingId] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadError(null);
      if (!BASE_URL) {
        setLoading(false);
        return;
      }
      try {
        const list = await fetchActiveTrips(user?.token);
        if (cancelled) {
          return;
        }
        setTasks(
          list.map((t) => ({
            ...t,
            isCompleted: Boolean(t.isCompleted),
          })),
        );
      } catch (e) {
        if (!cancelled) {
          setLoadError(e?.message || "Failed to load active trips.");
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

  const handleCompleteTask = async (task) => {
    if (task.isCompleted) {
      return;
    }
    const invId = task._id;
    if (!BASE_URL || !invId) {
      setTasks((prev) =>
        prev.map((t) => (t._id === task._id ? { ...t, isCompleted: true } : t)),
      );
      return;
    }
    setCompletingId(invId);
    try {
      await completeTripApi(invId, user?.token);
      setTasks((prev) =>
        prev.map((t) => (t._id === task._id ? { ...t, isCompleted: true } : t)),
      );
    } catch (e) {
      setLoadError(
        e?.response?.data?.detail || e?.message || "Complete failed.",
      );
    } finally {
      setCompletingId(null);
    }
  };

  return (
    <section className="tour-guide-task-page">
      <Container>
        <Row className="justify-content-center">
          <Col lg="11">
            <div className="tour-guide-task-card">
              <h2 className="mb-3">In Progress Tasks</h2>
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
                          <button
                            type="button"
                            className="tour-guide-btn primary"
                            onClick={() => handleCompleteTask(task)}
                            disabled={
                              task.isCompleted || completingId === task._id
                            }
                          >
                            {completingId === task._id
                              ? "Completing…"
                              : task.isCompleted
                                ? "Completed"
                                : "Complete Task"}
                          </button>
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
    </section>
  );
};

export default InProgressTaskList;
