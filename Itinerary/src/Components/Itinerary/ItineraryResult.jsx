import React, { useState } from "react";
import "./ItineraryResult.css";

const EVENT_CONFIG = {
  transportation: { icon: "ri-flight-takeoff-line", color: "#2563eb", label: "Transport" },
  meal:           { icon: "ri-restaurant-line",     color: "#ea580c", label: "Meal" },
  accommodation:  { icon: "ri-hotel-line",          color: "#7c3aed", label: "Stay" },
  activity:       { icon: "ri-map-pin-line",        color: "#16a34a", label: "Activity" },
  business:       { icon: "ri-briefcase-line",      color: "#64748b", label: "Business" },
};

const SUB_EVENT_ICONS = {
  photo:    "ri-camera-line",
  activity: "ri-focus-3-line",
};

const PLAN_STEPS = [
  { status: 1, label: "Validating input" },
  { status: 2, label: "Generating draft plan" },
  { status: 3, label: "Refining plan" },
  { status: 4, label: "Complete" },
];

const getEventConfig = (type) =>
  EVENT_CONFIG[type] || { icon: "ri-calendar-event-line", color: "#64748b", label: type };

/* ── Sub-event list (nested inside activity events) ── */
const SubEventList = ({ events }) => {
  if (!Array.isArray(events) || events.length === 0) return null;
  return (
    <ul className="ir-sub-events">
      {events.map((sub) => (
        <li key={sub.sortId} className="ir-sub-event">
          <i className={SUB_EVENT_ICONS[sub.type] || "ri-checkbox-blank-circle-line"} />
          <div>
            <span className="ir-sub-event__title">{sub.title}</span>
            {sub.description && <p className="ir-sub-event__desc">{sub.description}</p>}
          </div>
        </li>
      ))}
    </ul>
  );
};

/* ── Single event card ── */
const EventCard = ({ event }) => {
  const cfg = getEventConfig(event.type);

  return (
    <div className="ir-event">
      <div className="ir-event__dot" style={{ borderColor: cfg.color }}>
        <i className={cfg.icon} style={{ color: cfg.color }} />
      </div>

      <div className="ir-event__body">
        <div className="ir-event__time">
          {event.startTime} – {event.endTime}
        </div>
        <h5 className="ir-event__title">{event.title}</h5>
        <p className="ir-event__desc">{event.description}</p>

        {/* transportation */}
        {event.preparation && (
          <div className="ir-event__tag ir-event__tag--prep">
            <i className="ri-luggage-cart-line" /> {event.preparation}
          </div>
        )}
        {event.origin && event.destination && (
          <div className="ir-event__tag ir-event__tag--route">
            <i className="ri-route-line" /> {event.origin} → {event.destination}
          </div>
        )}

        {/* meal */}
        {Array.isArray(event.recommendedDishes) && event.recommendedDishes.length > 0 && (
          <div className="ir-event__dishes">
            <i className="ri-restaurant-2-line" />
            {event.recommendedDishes.map((dish) => (
              <span key={dish} className="ir-event__dish-badge">{dish}</span>
            ))}
          </div>
        )}

        {/* place (meal, accommodation, activity, business) */}
        {event.place && (
          <div className="ir-event__tag ir-event__tag--place">
            <i className="ri-map-pin-2-line" /> {event.place}
          </div>
        )}

        {/* activity sub-events */}
        <SubEventList events={event.events} />
      </div>
    </div>
  );
};

/* ── Day section ── */
const DaySection = ({ day, index }) => (
  <div className="ir-day">
    <div className="ir-day__header">
      <span className="ir-day__badge">Day {index + 1}</span>
      <span className="ir-day__date">{day.date}</span>
    </div>
    <div className="ir-day__timeline">
      {[...day.events]
        .sort((a, b) => a.sortId - b.sortId)
        .map((event) => (
          <EventCard key={event.sortId} event={event} />
        ))}
    </div>
  </div>
);

/* ── Planning progress steps ── */
const PlanningProgress = ({ planStatus }) => (
  <div className="ir-progress">
    <p className="ir-progress__title">Planning in progress...</p>
    <div className="ir-progress__steps">
      {PLAN_STEPS.map((step) => {
        const done = planStatus > step.status;
        const active = planStatus === step.status;
        return (
          <div
            key={step.status}
            className={`ir-progress__step${done ? " done" : ""}${active ? " active" : ""}`}
          >
            <div className="ir-progress__dot">
              {done ? <i className="ri-check-line" /> : <span>{step.status}</span>}
            </div>
            <span className="ir-progress__label">{step.label}</span>
          </div>
        );
      })}
    </div>
  </div>
);

/* ── Main component ── */
const ItineraryResult = ({
  taskId,
  taskData,
  userRemark = "",
  planResult,
  planBudget,
  planWorkingHours,
  planSalary,
  loading,
  planStatus = 0,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  if (!taskId) return null;

  return (
    <div className="itinerary-result">
      {/* Header with collapse toggle */}
      <div className="ir-header" onClick={() => !loading && planResult && setCollapsed((c) => !c)}>
        <div className="ir-header__left">
          <h4 className="ir-header__title">Plan Result</h4>
          <span className="ir-header__task-id">Task ID: {taskId}</span>
        </div>
        {planResult && !loading && (
          <button type="button" className="ir-collapse-btn" aria-label={collapsed ? "Expand" : "Collapse"}>
            <i className={collapsed ? "ri-arrow-down-s-line" : "ri-arrow-up-s-line"} />
            {collapsed ? "Expand" : "Collapse"}
          </button>
        )}
      </div>

      {/* Summary bar (always visible) */}
      <div className="ir-summary">
        <div className="ir-summary__chips">
          <div className="ir-summary__item">
            <i className="ri-time-line" />
            <span>
              {taskData.startTime} – {taskData.endTime}
            </span>
          </div>
          <div className="ir-summary__item">
            <i className="ri-group-line" />
            <span>{taskData.travelers || taskData.travellers} travelers</span>
          </div>
          <div className="ir-summary__item">
            <i className="ri-roadster-line" />
            <span>{taskData.travelMode}</span>
          </div>
          <div className="ir-summary__item">
            <i className="ri-money-dollar-circle-line" />
            <span>
              {planBudget != null
                ? `${planBudget.toLocaleString()} NZD`
                : `${taskData.budget} NZD`}
            </span>
          </div>
        </div>
        {String(userRemark || "").trim() ? (
          <div className="ir-summary__preference">
            <span className="ir-summary__preference-label">Your preferences</span>
            <p className="ir-summary__preference-text">{String(userRemark).trim()}</p>
          </div>
        ) : null}
        {planSalary > 0 && (
          <div className="ir-summary__item ir-summary__item--guide">
            <i className="ri-user-star-line" />
            <span>
              Guide Service Estimation: <strong>{planSalary.toLocaleString()} NZD</strong>
              {planWorkingHours > 0 && (
                <>
                  {" "}
                  & <strong>{planWorkingHours}h</strong>
                </>
              )}
            </span>
          </div>
        )}
        {taskData.region && (
          <div className="ir-summary__item ir-summary__item--region">
            <i className="ri-map-2-line" />
            <span>{taskData.region}</span>
          </div>
        )}
      </div>

      {/* Loading state */}
      {loading && <PlanningProgress planStatus={planStatus} />}

      {/* Expanded: full timeline */}
      {!loading && planResult && !collapsed && (
        <div className="ir-timeline-wrap">
          {planResult.map((day, idx) => (
            <DaySection key={day.date} day={day} index={idx} />
          ))}
        </div>
      )}
    </div>
  );
};

export default ItineraryResult;
