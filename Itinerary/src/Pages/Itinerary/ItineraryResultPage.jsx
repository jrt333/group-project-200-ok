import { useContext, useEffect, useRef, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import { Container, Button } from "reactstrap";
import ItineraryResult from "../../Components/Itinerary/ItineraryResult";
import Invitation from "../../Components/Invitation/Invitation";
import {
  getPlanningTaskStatus,
  terminatePlanningTask,
} from "../../utils/planApi";
import {
  deleteInvitation,
  fetchTouristInvitations,
  getTouristApiBase,
  postInvitation,
} from "../../utils/invitationApi";
import { AuthContext } from "../../context/AuthContext";
import { resolveUserAvatarUrl } from "../../utils/avatarUrl";
import "../../styles/ItineraryResultPage.css";

const ItineraryResultPage = () => {
  const { taskId } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  const { user } = useContext(AuthContext);

  const taskData = state?.taskData ?? { taskId };
  const navigatedRemark = String(taskData?.note ?? taskData?.remark ?? "").trim();

  const [planResult, setPlanResult] = useState(null);
  const [planBudget, setPlanBudget] = useState(null);
  const [planWorkingHours, setPlanWorkingHours] = useState(null);
  const [planSalary, setPlanSalary] = useState(null);
  /** Non-empty remark from GET planning-task (persists after reload); do not set to "" so we never wipe navigated text */
  const [apiRemark, setApiRemark] = useState("");
  const [planLoading, setPlanLoading] = useState(true);
  const [planStatus, setPlanStatus] = useState(0);
  const [errorMsg, setErrorMsg] = useState("");
  const [generationCancelled, setGenerationCancelled] = useState(false);
  const [cancelLoading, setCancelLoading] = useState(false);

  const userCancelledRef = useRef(false);

  const [isInvitationOpen, setIsInvitationOpen] = useState(false);
  const [inviteData, setInviteData] = useState(null);
  const [serverInvitation, setServerInvitation] = useState(null);
  const [inviteBusy, setInviteBusy] = useState(false);
  const [inviteError, setInviteError] = useState("");

  const goBack = () => {
    if (state?.from) {
      navigate(state.from);
    } else {
      navigate(-1);
    }
  };

  useEffect(() => {
    setApiRemark("");
  }, [taskId]);

  useEffect(() => {
    if (!taskId || !user?.token) return;

    let componentUnmounted = false;

    const poll = async () => {
      const MAX_ATTEMPTS = 1800;
      const INTERVAL_MS = 2000;
      const MAX_CONSECUTIVE_ERRORS = 60;

      let consecutiveErrors = 0;

      setPlanLoading(true);
      setGenerationCancelled(false);
      setErrorMsg("");

      for (let i = 0; i < MAX_ATTEMPTS; i++) {
        if (componentUnmounted) return;

        try {
          const data = await getPlanningTaskStatus(taskId, user.token);
          consecutiveErrors = 0;

          if (componentUnmounted) return;

          console.log("Task status:", data.status, data);

          setPlanStatus(data.status);

          const polledRemark =
            typeof data.remark === "string" ? data.remark.trim() : "";
          if (polledRemark) {
            setApiRemark(polledRemark);
          }

          if (data.status === 6) {
            setGenerationCancelled(true);
            setPlanLoading(false);
            setErrorMsg("Generation cancelled.");
            return;
          }

          if (data.status === 4) {
            setPlanResult(data.result);
            setPlanBudget(data.budget);
            setPlanWorkingHours(data.workingHours ?? null);
            setPlanSalary(data.salary ?? null);
            setPlanLoading(false);
            return;
          }

          if (data.status === 5) {
            setErrorMsg(data.message || "Planning task failed.");
            setPlanLoading(false);
            return;
          }
        } catch (err) {
          consecutiveErrors += 1;

          console.log(
            "Polling error:",
            err?.response?.status,
            err?.response?.data,
            err?.message
          );

          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            if (!componentUnmounted) {
              setErrorMsg(
                "Lost connection to server. Please check the backend and try again."
              );
              setPlanLoading(false);
            }
            return;
          }
        }

        await new Promise((resolve) => setTimeout(resolve, INTERVAL_MS));
      }

      if (!componentUnmounted) {
        setErrorMsg("Planning task timed out. Please try again.");
        setPlanLoading(false);
      }
    };

    poll();

    return () => {
      componentUnmounted = true;
    };
  }, [taskId, user?.token]);

  useEffect(() => {
    let cancelled = false;

    if (
      !taskId ||
      !user?.token ||
      user?.role !== "tourist" ||
      !getTouristApiBase()
    ) {
      return () => {
        cancelled = true;
      };
    }

    (async () => {
      try {
        const data = await fetchTouristInvitations(
          { tripId: taskId, page: 1, limit: 10 },
          user.token
        );

        const liveInvitation = (data?.invitations || []).find((item) =>
          ["pending", "active", "completed"].includes(item.status)
        );

        if (!cancelled && liveInvitation) {
          setServerInvitation(liveInvitation);
          setInviteData({
            inviteType: liveInvitation.type,
            selectedGuideIds: liveInvitation.guideId
              ? [liveInvitation.guideId]
              : [],
            note: liveInvitation.message || "",
          });
        }
      } catch {
        if (!cancelled) {
          setServerInvitation(null);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [taskId, user?.role, user?.token]);

  const handleCancelGeneration = async () => {
    if (cancelLoading || !taskId || !user?.token) return;

    try {
      userCancelledRef.current = true;
      setCancelLoading(true);
      setErrorMsg("");

      await terminatePlanningTask(taskId, user.token);

      setGenerationCancelled(true);
      setPlanLoading(false);
      setPlanStatus(3);
      setErrorMsg("Generation cancelled.");

      setTimeout(() => {
        goBack();
      }, 800);
    } catch (err) {
      console.error(err);
      userCancelledRef.current = false;
      setErrorMsg("Cancel failed.");
    } finally {
      setCancelLoading(false);
    }
  };


  const handleConfirmInvitation = async (data) => {
    if (!user?.token) {
      setInviteError("Please log in as a tourist to publish an invitation.");
      return;
    }

    setInviteBusy(true);
    setInviteError("");

    try {
      const res = await postInvitation(
        {
          tripId: taskId,
          guideId:
            data.inviteType === "specific"
              ? data.selectedGuideIds?.[0]
              : undefined,
          message: data.note || "",
        },
        user.token
      );

      setServerInvitation(res.invitation);
      setInviteData(data);
      setIsInvitationOpen(false);
    } catch (error) {
      setInviteError(
        error?.response?.data?.msg ||
          error?.response?.data?.message ||
          "Failed to publish invitation."
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const handleWithdrawInvitation = async () => {
    if (!serverInvitation?._id || !user?.token) {
      return;
    }

    setInviteBusy(true);
    setInviteError("");

    try {
      await deleteInvitation(serverInvitation._id, user.token);
      setServerInvitation(null);
      setInviteData(null);
      setIsInvitationOpen(false);
    } catch (error) {
      setInviteError(
        error?.response?.data?.msg ||
          error?.response?.data?.message ||
          "Failed to withdraw invitation."
      );
    } finally {
      setInviteBusy(false);
    }
  };

  const invitationStatusLabel = serverInvitation
    ? {
        pending: "Invitation Published",
        active: "Guide Accepted",
        completed: "Trip Completed",
        withdrawn: "Invitation Withdrawn",
      }[serverInvitation.status] || "Invitation Published"
    : "Invitation Not Published";

  const canEditInvitation =
    !serverInvitation || serverInvitation.status === "pending";

  const canWithdrawInvitation = serverInvitation?.status === "pending";

  /** Terminated trips still return status 5 with a fixed message (see backend TERMINATED_MESSAGE). */
  const isTerminatedPlan =
    planStatus === 5 &&
    String(errorMsg || "").includes("Task has been terminated");

  const showTouristInvitationUi =
    user?.role === "tourist" && !isTerminatedPlan;

  return (
    <section
      style={{
        minHeight: "100vh",
        background: "#f8fafc",
        padding: "32px 0",
      }}
    >
      <Container>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            marginBottom: 24,
            gap: 12,
          }}
        >
          <Button
            color="link"
            style={{
              padding: 0,
              fontWeight: 600,
              textDecoration: "none",
              color: "#475569",
            }}
            onClick={goBack}
          >
            ← Back
          </Button>

        </div>

        <ItineraryResult
          taskId={taskId}
          taskData={taskData}
          userRemark={(apiRemark || navigatedRemark).trim()}
          planResult={planResult}
          planBudget={planBudget}
          planWorkingHours={planWorkingHours}
          planSalary={planSalary}
          loading={planLoading}
          planStatus={planStatus}
        />

        {planLoading && !generationCancelled && (
          <div style={{ marginTop: 16 }}>
            <Button
              type="button"
              onClick={handleCancelGeneration}
              disabled={cancelLoading}
              style={{
                background: "#fee2e2",
                color: "#dc2626",
                border: "none",
                borderRadius: 999,
                fontWeight: 700,
                padding: "8px 20px",
                opacity: cancelLoading ? 0.7 : 1,
              }}
            >
              {cancelLoading ? "Cancelling..." : "Cancel Generation"}
            </Button>
          </div>
        )}

        {showTouristInvitationUi && (
          <div className="itinerary-invitation-panel">
            <div>
              <p className="itinerary-invitation-panel__eyebrow">
                Guide Invitation
              </p>
              <h3>Publish this task to guides</h3>
              <p className="itinerary-invitation-panel__status">
                Status: <span>{invitationStatusLabel}</span>
              </p>
            </div>

            {serverInvitation && (
              <div className="itinerary-invitation-panel__summary">
                <p>
                  Type:{" "}
                  {serverInvitation.type === "specific"
                    ? "Specific guide"
                    : "Public"}
                </p>

                {serverInvitation.guideName && (
                  <div className="itinerary-invitation-panel__guide-row">
                    <div className="itinerary-invitation-panel__guide-main">
                      <span className="itinerary-invitation-panel__guide-label">
                        Guide:
                      </span>{" "}
                      <span className="itinerary-invitation-panel__guide-name">
                        <img
                          className="itinerary-invitation-panel__guide-avatar"
                          src={resolveUserAvatarUrl(
                            serverInvitation.guideName,
                            serverInvitation.guidePhoto
                          )}
                          alt=""
                        />
                        {serverInvitation.guideName}
                      </span>

                      {serverInvitation.guideEmail ? (
                        <span className="itinerary-invitation-panel__guide-email">
                          Email: {serverInvitation.guideEmail}
                        </span>
                      ) : null}
                    </div>
                  </div>
                )}

                {serverInvitation.message && (
                  <p>Note: {serverInvitation.message}</p>
                )}
              </div>
            )}

            {inviteError && (
              <p className="itinerary-invitation-panel__error">
                {inviteError}
              </p>
            )}

            <div className="itinerary-invitation-panel__actions">
              <Button
                className="primary__btn"
                onClick={() => setIsInvitationOpen(true)}
                disabled={!canEditInvitation || inviteBusy}
              >
                {serverInvitation ? "Edit Invitation" : "Publish Invitation"}
              </Button>

              <Button
                className="btn btn-outline-secondary"
                onClick={handleWithdrawInvitation}
                disabled={!canWithdrawInvitation || inviteBusy}
              >
                Withdraw Invitation
              </Button>
            </div>
          </div>
        )}

        {errorMsg && (
  <div className="itinerary-message-card">
    <span className="itinerary-message-card__icon">
      {generationCancelled ? "⛔" : "⚠️"}
    </span>

    <span>{errorMsg}</span>
  </div>
)}

        {showTouristInvitationUi && (
          <Invitation
            isOpen={isInvitationOpen}
            taskId={taskId}
            onClose={() => setIsInvitationOpen(false)}
            onConfirm={handleConfirmInvitation}
            initialData={inviteData}
          />
        )}

      </Container>
    </section>
  );
};

export default ItineraryResultPage;