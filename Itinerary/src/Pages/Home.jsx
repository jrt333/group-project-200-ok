import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import "../styles/Home.css";
import "../styles/HomePlannerFlatpickr.css";
import { Button, Col, Container, Form, Input, Label, Row } from "reactstrap";
import Flatpickr from "react-flatpickr";
import "flatpickr/dist/themes/material_orange.css";

import ItineraryResult from "../Components/Itinerary/ItineraryResult";
import Invitation from "../Components/Invitation/Invitation";
import { AuthContext } from "../context/AuthContext";
import {
  getTouristApiBase,
  postInvitation,
  deleteInvitation,
} from "../utils/invitationApi";
import { BASE_URL } from "../utils/config";
import { fetchActivities } from "../utils/activityApi";
import {
  createPlanningTask,
  getRunningTaskCount,
} from "../utils/planApi";
import { Joyride, STATUS } from "react-joyride";

const AIRPORT_OPTIONS = [
  "Auckland",
  "Christchurch",
  "Queenstown",
];

const INITIAL_FORM = {
  landingAirport: "",
  departureAirport: "",
  departureTime: null,
  startTime: null,
  endTime: null,
  travelers: 2,
  travelMode: "driving trip",
  budget: 5000,
  isNeedGuide: 1,
  note: "",
};

/** Max length for the “Tell us more about your trip…” field */
const PLANNER_NOTE_MAX_LEN = 200;

/** Max span between start and end (15 × 24h; flatpickr + validation) */
const PLANNER_MAX_TRIP_MS = 15 * 24 * 60 * 60 * 1000;

/**
 * iOS Chrome / WebKit: default mobile native picker + floating calendar often
 * open then immediately dismiss. Force the standard Flatpickr UI and inline
 * calendar; keep picker open until time is chosen (enableTime).
 */
const PLANNER_FLATPICKR_OPTIONS = {
  disableMobile: true,
  static: true,
  closeOnSelect: false,
};
const GUIDE_CONTACTS = {
  "guide-1": {
    name: "Chris Wang",
    phone: "+64 21 300 201",
    email: "chris.wang@travelworld.nz",
  },
  "guide-2": {
    name: "Mia Li",
    phone: "+64 21 300 202",
    email: "mia.li@travelworld.nz",
  },
  "guide-3": {
    name: "Emily Chen",
    phone: "+64 21 300 203",
    email: "emily.chen@travelworld.nz",
  },
  "guide-4": {
    name: "Nina Zhao",
    phone: "+64 21 300 204",
    email: "nina.zhao@travelworld.nz",
  },
  "guide-5": {
    name: "Sunil Rao",
    phone: "+64 21 300 205",
    email: "sunil.rao@travelworld.nz",
  },
  "guide-6": {
    name: "Leo Liu",
    phone: "+64 21 300 206",
    email: "leo.liu@travelworld.nz",
  },
};

const PUBLIC_ACCEPTANCE_DEMO = {
  name: "Aiden Martin",
  phone: "+64 21 900 888",
  email: "aiden.martin@travelworld.nz",
};

const PLACEHOLDER_IMG = "https://placehold.co/400x300?text=Activity";
const PLANNER_FORM_KEY = "plannerForm";

const getInitials = (name) =>
  name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

const getSavedPlanner = () => {
  try {
    const savedPlanner = sessionStorage.getItem(PLANNER_FORM_KEY);

    if (!savedPlanner) {
      return {
        formData: INITIAL_FORM,
        selectedActivities: [],
      };
    }

    const parsed = JSON.parse(savedPlanner);
    const savedFormData = parsed.formData || INITIAL_FORM;

    const formData = {
      ...INITIAL_FORM,
      ...savedFormData,
      startTime: savedFormData.startTime
        ? new Date(savedFormData.startTime)
        : null,
      endTime: savedFormData.endTime
        ? new Date(savedFormData.endTime)
        : null,
      departureTime: savedFormData.departureTime
        ? new Date(savedFormData.departureTime)
        : null,
      note: String(savedFormData.note ?? "").slice(0, PLANNER_NOTE_MAX_LEN),
    };

    if (
      formData.startTime instanceof Date &&
      !Number.isNaN(formData.startTime.getTime()) &&
      formData.endTime instanceof Date &&
      !Number.isNaN(formData.endTime.getTime())
    ) {
      const span = formData.endTime.getTime() - formData.startTime.getTime();
      if (span <= 0 || span > PLANNER_MAX_TRIP_MS) {
        formData.endTime = null;
      }
    }

    return {
      formData,
      selectedActivities: parsed.selectedActivities || [],
    };
  } catch {
    sessionStorage.removeItem(PLANNER_FORM_KEY);

    return {
      formData: INITIAL_FORM,
      selectedActivities: [],
    };
  }
};

const formatDateTimeEnglish = (dateValue) =>
  new Date(dateValue).toLocaleString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });

const formatApiDateTime = (dateValue) => {
  if (!dateValue) return "";

  const date = new Date(dateValue);
  const pad = (num) => String(num).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate()
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(
    date.getSeconds()
  )}`;
};

const Home = () => {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();

  const savedPlanner = getSavedPlanner();

  const [selectedActivities, setSelectedActivities] = useState(
    savedPlanner.selectedActivities
  );
  const [activities, setActivities] = useState([]);
  const [formData, setFormData] = useState(savedPlanner.formData);
  const [taskData] = useState(null);
  const [errorMsg, setErrorMsg] = useState("");

  const [isInvitationOpen, setIsInvitationOpen] = useState(false);
  const [inviteStatus, setInviteStatus] = useState("draft");
  const [inviteData, setInviteData] = useState(null);
  const [acceptedGuides, setAcceptedGuides] = useState([]);
  const [serverInvitationId, setServerInvitationId] = useState(null);

  const [planResult] = useState(null);
  const [planBudget] = useState(null);
  const [planLoading] = useState(false);
  const [planStatus] = useState(0);

  const [showResultPanel, setShowResultPanel] = useState(false);
  const [runTour, setRunTour] = useState(false);
  const [isCreatingPlan, setIsCreatingPlan] = useState(false);

  const todayStart = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const endTimeMinDate = useMemo(() => {
    const st = formData.startTime;
    if (st instanceof Date && !Number.isNaN(st.getTime())) {
      return st > todayStart ? st : todayStart;
    }
    return todayStart;
  }, [formData.startTime, todayStart]);

  const startTimeMinDate = useMemo(() => {
    const t = todayStart;
    const en = formData.endTime;
    if (en instanceof Date && !Number.isNaN(en.getTime())) {
      const earliest = new Date(en.getTime() - PLANNER_MAX_TRIP_MS);
      return earliest > t ? earliest : t;
    }
    return t;
  }, [formData.endTime, todayStart]);

  const startTimeMaxDate = useMemo(() => {
    const en = formData.endTime;
    if (en instanceof Date && !Number.isNaN(en.getTime())) {
      return en;
    }
    return undefined;
  }, [formData.endTime]);

  const endTimeMaxDate = useMemo(() => {
    const st = formData.startTime;
    if (st instanceof Date && !Number.isNaN(st.getTime())) {
      return new Date(st.getTime() + PLANNER_MAX_TRIP_MS);
    }
    return undefined;
  }, [formData.startTime]);

  useEffect(() => {
    setFormData((prev) => {
      const st = prev.startTime;
      const en = prev.endTime;
      if (!(st instanceof Date) || Number.isNaN(st.getTime())) {
        return prev;
      }
      if (!(en instanceof Date) || Number.isNaN(en.getTime())) {
        return prev;
      }
      if (en <= st || en.getTime() - st.getTime() > PLANNER_MAX_TRIP_MS) {
        return { ...prev, endTime: null };
      }
      return prev;
    });
  }, [formData.startTime, formData.endTime]);

  useEffect(() => {
    sessionStorage.setItem(
      PLANNER_FORM_KEY,
      JSON.stringify({
        formData,
        selectedActivities,
      })
    );
  }, [formData, selectedActivities]);

  const tourSteps = [
    {
      target: ".planner__list-panel",
      content:
        "This is your activity list. Activities you choose will appear here.",
      disableBeacon: true,
      placement: "left",
    },
    {
      target: ".planner__activity-panel",
      content:
        "Here you can browse activities and click cards to add them to your list.",
      placement: "left",
    },
    {
      target: ".floating-planner",
      content:
        "Fill in your trip details here, then create your travel plan.",
      placement: "top",
    },
    {
      target: ".planner-chat__button",
      content: "Click this button to create a travel plan.",
      placement: "top",
    },
  ];

  useEffect(() => {
    let cancelled = false;

    (async () => {
      if (!BASE_URL) return;

      try {
        const { items } = await fetchActivities();

        if (cancelled || !Array.isArray(items) || items.length === 0) {
          return;
        }

        setActivities(
          items.map((item) => ({
            ...item,
            title: item.title || item.name,
            src: item.imageUrl || PLACEHOLDER_IMG,
            type: item.type || "image",
          }))
        );
      } catch {
        if (!cancelled) {
          setActivities([]);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const hasSeenTour = sessionStorage.getItem("homeTourSeen");

    if (!hasSeenTour) {
      setRunTour(true);
      sessionStorage.setItem("homeTourSeen", "true");
    }
  }, []);

  const savePlannerForm = () => {
    sessionStorage.setItem(
      PLANNER_FORM_KEY,
      JSON.stringify({
        formData,
        selectedActivities,
      })
    );
  };

  const handleAddActivity = (activity) => {
    const exists = selectedActivities.find((item) => item.id === activity.id);

    if (!exists) {
      setSelectedActivities([...selectedActivities, activity]);
    }
  };

  const handleRemoveActivity = (id) => {
    setSelectedActivities(selectedActivities.filter((item) => item.id !== id));
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;

    if (name === "travelers") {
      const cleanValue = value.replace(/^0+/, "");
      const nextValue = Number(cleanValue);

      setFormData((prev) => ({
        ...prev,
        travelers:
          !nextValue || nextValue < 1
            ? 1
            : nextValue > 10
            ? 10
            : nextValue,
      }));

      return;
    }

    if (name === "budget") {
      const cleanValue = value.replace(/^0+/, "");
      const nextValue = Number(cleanValue);

      setFormData((prev) => ({
        ...prev,
        budget:
          !nextValue || nextValue < 100
            ? 100
            : nextValue > 100000
            ? 100000
            : nextValue,
      }));

      return;
    }

    if (name === "note") {
      setFormData((prev) => ({
        ...prev,
        note: value.slice(0, PLANNER_NOTE_MAX_LEN),
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [name]: name === "isNeedGuide" ? Number(value) : value,
    }));
  };

  const handleCreatePlan = async (event) => {
    if (event?.preventDefault) {
      event.preventDefault();
    }

    if (isCreatingPlan) {
      return;
    }

    if (!user?.token) {
      setErrorMsg("Please log in to create a plan.");
      return;
    }

    if (selectedActivities.length === 0) {
      setErrorMsg("Please select at least one activity before creating a plan.");
      return;
    }

    if (
      !formData.landingAirport ||
      !formData.startTime ||
      !formData.endTime ||
      !formData.budget
    ) {
      setErrorMsg(
        "Please fill in landing airport, start time, end time, and budget."
      );
      return;
    }

    if (formData.startTime >= formData.endTime) {
      setErrorMsg("End time must be later than start time.");
      return;
    }

    if (
      formData.endTime.getTime() - formData.startTime.getTime() >
      PLANNER_MAX_TRIP_MS
    ) {
      setErrorMsg("Start and end cannot be more than 15 days apart.");
      return;
    }

    if (formData.departureTime && formData.departureTime <= formData.endTime) {
      setErrorMsg("Departure time must be later than end time.");
      return;
    }

    setErrorMsg("");
    setIsCreatingPlan(true);

    try {
      const runningData = await getRunningTaskCount(user.token);
      const running =
        Number(runningData?.runningCount ?? runningData?.count ?? 0) || 0;

      if (running > 0) {
        setErrorMsg(
          "You already have a planning task running. Please wait or cancel it first."
        );
        return;
      }

      const displayData = {
        ...formData,
        startTime: formatDateTimeEnglish(formData.startTime),
        endTime: formatDateTimeEnglish(formData.endTime),
        departureTime: formData.departureTime
          ? formatDateTimeEnglish(formData.departureTime)
          : "",
        createdAt: new Date().toISOString(),
        selectedActivities,
      };

      const firstActivity =
        selectedActivities.length > 0 ? selectedActivities[0] : null;

      const activityLabel =
        firstActivity?.title ||
        firstActivity?.name ||
        (firstActivity?.id != null ? `Activity ${firstActivity.id}` : "");

      const payload = {
        landingAirport: (formData.landingAirport || "").trim(),
        landingTime: formatApiDateTime(formData.startTime),
        endTime: formatApiDateTime(formData.endTime),
        departureAirport: (formData.departureAirport || "").trim(),
        departureTime: formatApiDateTime(formData.departureTime),
        budget: Number(formData.budget),
        activity: activityLabel || "Mountain Trip",
        travellers: Number(formData.travelers),
        travelMode: formData.travelMode || "driving trip",
        isNeedGuide: Number(formData.isNeedGuide),
        remark: (formData.note || "").trim().slice(0, PLANNER_NOTE_MAX_LEN),
      };

      console.log(JSON.stringify(payload, null, 2));

      savePlannerForm();

      const res = await createPlanningTask(payload, user.token);
      const taskId = res.taskId;

      savePlannerForm();

      navigate(`/itinerary/result/${taskId}`, {
        state: {
          from: location.pathname,
          taskData: {
            ...displayData,
            taskId,
            travellers: Number(formData.travelers),
            travelMode: formData.travelMode,
            budget: Number(formData.budget),
          },
        },
      });
    } catch (err) {
      const status = err?.response?.status;
      const serverMsg = err?.response?.data?.message;

      console.error("[createPlan] API error", status, serverMsg || err?.message);

      if (status === 401 || status === 403) {
        setErrorMsg("Please log in to create a plan.");
      } else if (serverMsg) {
        setErrorMsg(`Planning failed: ${serverMsg}`);
      } else {
        setErrorMsg(
          "Could not reach the planning API. Please check the server is running."
        );
      }
    } finally {
      setIsCreatingPlan(false);
    }
  };

  const handleWithdraw = async () => {
    const base = getTouristApiBase();

    if (base && serverInvitationId) {
      try {
        await deleteInvitation(serverInvitationId, user?.token);
      } catch {
        // ignore
      }
    }

    setServerInvitationId(null);
    setInviteStatus("draft");
    setInviteData(null);
    setAcceptedGuides([]);
  };

  const handleConfirmInvitation = async (data) => {
    const matchedSpecificGuide = (data.selectedGuideIds || [])
      .map((guideId) => GUIDE_CONTACTS[guideId])
      .filter(Boolean)
      .slice(0, 1);

    const nextAcceptedGuides =
      data.inviteType === "specific"
        ? matchedSpecificGuide
        : [PUBLIC_ACCEPTANCE_DEMO];

    const base = getTouristApiBase();

    if (base && taskData?.taskId) {
      try {
        const res = await postInvitation(
          {
            tripId: taskData.taskId,
            guideId:
              data.inviteType === "specific"
                ? data.selectedGuideIds?.[0]
                : undefined,
            message: data.note || "",
          },
          user?.token
        );

        setServerInvitationId(res?.invitation?._id || null);
      } catch {
        setServerInvitationId(null);
      }
    }

    setInviteData(data);
    setAcceptedGuides(nextAcceptedGuides);
    setInviteStatus("published");
    setIsInvitationOpen(false);
  };

  return (
    <>
      <Joyride
        steps={tourSteps}
        run={runTour}
        continuous
        showSkipButton
        showProgress
        scrollToFirstStep
        spotlightPadding={8}
        floaterProps={{
          offset: 16,
        }}
        styles={{
          options: {
            zIndex: 10000,
            primaryColor: "#1d9bf0",
            textColor: "#1e293b",
            backgroundColor: "#ffffff",
            overlayColor: "rgba(15, 23, 42, 0.35)",
            arrowColor: "#ffffff",
          },
          tooltip: {
            width: 320,
            maxWidth: "85vw",
            borderRadius: 16,
            padding: 16,
          },
          tooltipContent: {
            fontSize: "16px",
            lineHeight: 1.5,
            textAlign: "left",
          },
        }}
        callback={(data) => {
          const { status } = data;

          if (status === STATUS.FINISHED || status === STATUS.SKIPPED) {
            setRunTour(false);
          }
        }}
      />

      <section className="planner__section">
        <Container fluid>
          <div
            className={`planner-layout ${
              showResultPanel ? "planner-layout--with-result" : ""
            }`}
          >
            <div className="planner-main">
              <Row className="planner-main__row">
                <Col lg="3">
                  <div className="planner__list-panel">
                    <div className="panel__header">
                      <h3>Your Activity List</h3>
                      <p>Selected activities will appear here.</p>
                    </div>

                    <div className="activity__list">
                      {selectedActivities.length === 0 ? (
                        <div className="empty__list">
                          No activities selected yet.
                        </div>
                      ) : (
                        selectedActivities.map((item) => (
                          <div className="list__item" key={item.id}>
                            <span>{item.title}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveActivity(item.id)}
                            >
                              Remove
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </Col>

                <Col lg="9">
                  <div className="planner__activity-panel">
                    <div className="panel__header">
                      <h3>Activities</h3>
                      <p>Click any activity to add it to your list.</p>
                    </div>

                    <div className="activity__grid">
                      {activities.map((activity) => (
                        <div
                          className={`activity__card ${
                            selectedActivities.some(
                              (item) => item.id === activity.id
                            )
                              ? "activity__card--selected"
                              : ""
                          }`}
                          key={activity.id}
                          onClick={() => handleAddActivity(activity)}
                        >
                          <div className="activity__media">
                            {activity.type === "image" ? (
                              <img src={activity.src} alt={activity.title} />
                            ) : (
                              <video src={activity.src} muted autoPlay loop />
                            )}
                          </div>

                          <div className="activity__info">
                            <h5>{activity.title}</h5>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </Col>
              </Row>
            </div>

            <div
              className={`planner-result-panel ${
                showResultPanel ? "open" : ""
              }`}
            >
              <div className="planner-result-panel__inner">
                <div className="planner-result-panel__header">
                  <h4>Generated Result</h4>
                  <button
                    type="button"
                    className="planner-result-panel__close"
                    onClick={() => setShowResultPanel(false)}
                  >
                    ×
                  </button>
                </div>

                {!taskData && (
                  <div className="planner-result-placeholder">
                    Fill in the form and click Generate.
                  </div>
                )}

                {taskData && (
                  <>
                    <ItineraryResult
                      taskId={taskData.taskId}
                      taskData={taskData}
                      userRemark={String(taskData?.note ?? taskData?.remark ?? "").trim()}
                      planResult={planResult}
                      planBudget={planBudget}
                      planWorkingHours={null}
                      planSalary={null}
                      loading={planLoading}
                      planStatus={planStatus}
                    />

                    <div className="itinerary-result itinerary-result--actions mt-3">
                      <div className="itinerary-result__actions">
                        <Button
                          className="primary__btn"
                          onClick={() => setIsInvitationOpen(true)}
                        >
                          {inviteStatus === "published"
                            ? "Edit Invitation"
                            : "Publish Invitation"}
                        </Button>

                        <Button
                          className="btn btn-outline-secondary"
                          onClick={handleWithdraw}
                          disabled={inviteStatus !== "published"}
                        >
                          Withdraw Invitation
                        </Button>
                      </div>

                      <p
                        className={`itinerary-result__status ${
                          inviteStatus === "published" ? "published" : ""
                        }`}
                      >
                        Status:{" "}
                        {inviteStatus === "published"
                          ? "Invitation Published"
                          : "Invitation Not Published"}
                      </p>

                      {inviteStatus === "published" && (
                        <div className="itinerary-result__acceptance">
                          <h6>Task Acceptance</h6>

                          {acceptedGuides.length === 0 ? (
                            <p className="itinerary-result__acceptance-empty">
                              No guide has accepted the task yet.
                            </p>
                          ) : (
                            acceptedGuides.map((guide) => (
                              <div
                                className="itinerary-result__acceptance-card"
                                key={guide.email}
                              >
                                <div className="itinerary-result__acceptance-avatar">
                                  {getInitials(guide.name)}
                                </div>

                                <div>
                                  <p className="itinerary-result__acceptance-name">
                                    {guide.name}
                                  </p>
                                  <p className="itinerary-result__acceptance-contact">
                                    Phone: {guide.phone}
                                  </p>
                                  <p className="itinerary-result__acceptance-contact">
                                    Email: {guide.email}
                                  </p>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>
          </div>

          {taskData && (
            <Invitation
              isOpen={isInvitationOpen}
              taskId={taskData.taskId}
              onClose={() => setIsInvitationOpen(false)}
              onConfirm={handleConfirmInvitation}
              initialData={inviteData}
            />
          )}

          <Form onSubmit={handleCreatePlan} className="floating-planner">
            <div className="planner-chat__row planner-chat__row--top">
              <div className="planner-chat__field planner-chat__field--landing">
                <Label>Landing</Label>
                <Input
                  name="landingAirport"
                  type="select"
                  value={formData.landingAirport}
                  onChange={handleInputChange}
                  className="planner-chat__input"
                >
                  <option value="">Start city</option>
                  {AIRPORT_OPTIONS.map((airport) => (
                    <option key={airport} value={airport}>
                      {airport}
                    </option>
                  ))}
                </Input>
              </div>

              <div className="planner-chat__field planner-chat__field--datetime">
                <Label>Start</Label>
                <div className="planner-chat__datetime-wrap">
                  <Flatpickr
                    value={formData.startTime}
                    onChange={(selectedDates) =>
                      setFormData((prev) => ({
                        ...prev,
                        startTime: selectedDates[0] || null,
                      }))
                    }
                    options={{
                      ...PLANNER_FLATPICKR_OPTIONS,
                      enableTime: true,
                      dateFormat: "m/d/Y h:i K",
                      time_24hr: false,
                      locale: "en",
                      disableMobile: true,
                      minDate: startTimeMinDate,
                      ...(startTimeMaxDate != null && {
                        maxDate: startTimeMaxDate,
                      }),
                    }}
                    placeholder="Start time"
                    className="planner-chat__input"
                  />
                  {formData.startTime instanceof Date &&
                    !Number.isNaN(formData.startTime.getTime()) && (
                    <button
                      type="button"
                      className="planner-chat__datetime-clear"
                      aria-label="Clear start time"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFormData((prev) => ({ ...prev, startTime: null }));
                      }}
                    >
                      <i className="ri-close-line" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="planner-chat__field planner-chat__field--datetime">
                <Label>End</Label>
                <div className="planner-chat__datetime-wrap">
                  <Flatpickr
                    value={formData.endTime}
                    onChange={(selectedDates) =>
                      setFormData((prev) => ({
                        ...prev,
                        endTime: selectedDates[0] || null,
                      }))
                    }
                    options={{
                      ...PLANNER_FLATPICKR_OPTIONS,
                      enableTime: true,
                      dateFormat: "m/d/Y h:i K",
                      time_24hr: false,
                      locale: "en",
                      disableMobile: true,
                      minDate: endTimeMinDate,
                      ...(endTimeMaxDate != null && {
                        maxDate: endTimeMaxDate,
                      }),
                    }}
                    placeholder="End time"
                    className="planner-chat__input"
                  />
                  {formData.endTime instanceof Date &&
                    !Number.isNaN(formData.endTime.getTime()) && (
                    <button
                      type="button"
                      className="planner-chat__datetime-clear"
                      aria-label="Clear end time"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={(e) => {
                        e.stopPropagation();
                        setFormData((prev) => ({ ...prev, endTime: null }));
                      }}
                    >
                      <i className="ri-close-line" aria-hidden="true" />
                    </button>
                  )}
                </div>
              </div>

              <div className="planner-chat__field planner-chat__field--people">
                <Label>People</Label>
                <Input
                  name="travelers"
                  type="number"
                  min="1"
                  max="10"
                  step="1"
                  value={formData.travelers}
                  onChange={handleInputChange}
                  className="planner-chat__input"
                />
              </div>

              <div className="planner-chat__field planner-chat__field--mode">
                <Label>Mode</Label>
                <Input
                  name="travelMode"
                  type="select"
                  value={formData.travelMode}
                  onChange={handleInputChange}
                  className="planner-chat__input"
                >
                  <option value="driving trip">Self-Driving</option>
                  <option value="bus trip">Public Transportation</option>
                </Input>
              </div>

              <div className="planner-chat__field planner-chat__field--guide">
                <Label>Guide</Label>
                <Input
                  name="isNeedGuide"
                  type="select"
                  value={formData.isNeedGuide}
                  onChange={handleInputChange}
                  className="planner-chat__input"
                >
                  <option value={1}>Need Guide</option>
                  <option value={0}>No Guide</option>
                </Input>
              </div>

              <div className="planner-chat__field planner-chat__field--budget">
                <Label>Budget (NZD)</Label>

                <Input
                  name="budget"
                  type="number"
                  min="100"
                  max="100000"
                  step="100"
                  placeholder="Enter budget"
                  value={formData.budget}
                  onChange={handleInputChange}
                  className="planner-chat__input"
                />
              </div>
            </div>

            <div className="planner-chat__row planner-chat__row--bottom">
              <div className="planner-chat__note-wrap">
                <Input
                  type="text"
                  name="note"
                  placeholder="Tell us more about your trip..."
                  value={formData.note}
                  onChange={handleInputChange}
                  maxLength={PLANNER_NOTE_MAX_LEN}
                  className="planner-chat__note"
                />
                {(formData.note || "").length >= PLANNER_NOTE_MAX_LEN && (
                  <p className="planner-chat__note-hint" role="status">
                    Maximum {PLANNER_NOTE_MAX_LEN} characters — limit reached.
                  </p>
                )}
              </div>

              <Button
                className="planner-chat__button"
                type="submit"
                disabled={isCreatingPlan}
              >
                {isCreatingPlan ? "Creating..." : "Create Plan"}
              </Button>
            </div>

            {errorMsg && <p className="itinerary-error">{errorMsg}</p>}
          </Form>
        </Container>
      </section>
    </>
  );
};

export default Home;