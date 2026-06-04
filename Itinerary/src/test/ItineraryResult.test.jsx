import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import ItineraryResult from "../Components/Itinerary/ItineraryResult";

// Mock CSS imports 
jest.mock("./ItineraryResult.css", () => {}, { virtual: true });

// Shared test data 

const mockTaskData = {
  startTime: "05/01/2026 10:00 AM",
  endTime: "05/03/2026 07:00 PM",
  travellers: 2,
  travelMode: "driving trip",
  budget: 3000,
  region: "Christchurch",
};

// Two days of AI-generated itinerary data (matches the JSON structure from the backend)
const mockPlanResult = [
  {
    date: "2026-05-01",
    events: [
      {
        sortId: 1,
        title: "Arrival in Christchurch",
        type: "business",
        startTime: "10:00 AM",
        endTime: "11:00 AM",
        place: "Christchurch Airport",
        description: "Arrive and clear customs.",
        preparation: "Passport, flight tickets",
      },
      {
        sortId: 2,
        title: "Drive to Hotel",
        type: "transportation",
        startTime: "11:00 AM",
        endTime: "11:30 AM",
        origin: "Christchurch Airport",
        destination: "Chateau on the Park",
        description: "30 minute drive to your hotel.",
      },
      {
        sortId: 3,
        title: "Lunch at Little High Eatery",
        type: "meal",
        startTime: "1:00 PM",
        endTime: "2:00 PM",
        place: "Little High Eatery",
        description: "Casual lunch spot.",
        recommendedDishes: ["Burgers", "Pizza"],
      },
    ],
  },
  {
    date: "2026-05-02",
    events: [
      {
        sortId: 1,
        title: "Botanic Gardens Walk",
        type: "activity",
        startTime: "9:00 AM",
        endTime: "11:00 AM",
        place: "Christchurch Botanic Gardens",
        description: "Leisurely stroll through the gardens.",
      },
    ],
  },
];

const TASK_ID = "test-task-123";

// Render helper 

function renderResult(props = {}) {
  return render(
    <ItineraryResult
      taskId={TASK_ID}
      taskData={mockTaskData}
      planResult={null}
      planBudget={null}
      loading={false}
      planStatus={0}
      {...props}
    />
  );
}


// FEATURE 5: ItineraryResult — AI result visualization
describe("ItineraryResult — Feature 5 (AI result visualization)", () => {

  // ── Unit tests: rendering ──────────────────────────────────────────────────

  describe("unit tests — rendering", () => {
    it("renders nothing when taskId is not provided", () => {
      const { container } = render(
        <ItineraryResult
          taskId={null}
          taskData={mockTaskData}
          planResult={null}
          planBudget={null}
          loading={false}
          planStatus={0}
        />
      );
      expect(container).toBeEmptyDOMElement();
    });

    it("renders the Plan Result header with task ID", () => {
      renderResult();
      // ItineraryResult.jsx: <h4 className="ir-header__title">Plan Result</h4>
      expect(screen.getByText("Plan Result")).toBeInTheDocument();
      // ItineraryResult.jsx: <span className="ir-header__task-id">Task ID: {taskId}</span>
      expect(screen.getByText(`Task ID: ${TASK_ID}`)).toBeInTheDocument();
    });

    it("renders the summary bar with trip details", () => {
      renderResult();
      // ItineraryResult.jsx: ir-summary__item spans
      expect(screen.getByText(/05\/01\/2026 10:00 AM/)).toBeInTheDocument();
      expect(screen.getByText(/2 travelers/)).toBeInTheDocument();
      expect(screen.getByText("driving trip")).toBeInTheDocument();
      expect(screen.getByText("Christchurch")).toBeInTheDocument();
    });

    it("shows budget from planBudget when provided", () => {
      renderResult({ planBudget: 3000 });
      // ItineraryResult.jsx: planBudget != null → `${planBudget.toLocaleString()} NZD`
      expect(screen.getByText("3,000 NZD")).toBeInTheDocument();
    });

    it("renders user preferences when userRemark is provided", () => {
      renderResult({
        userRemark: "Don't make the schedule too tight.",
      });
      expect(screen.getByText("Your preferences")).toBeInTheDocument();
      expect(
        screen.getByText("Don't make the schedule too tight.")
      ).toBeInTheDocument();
    });

    it("does not render the preferences block when userRemark is empty", () => {
      renderResult({ userRemark: "" });
      expect(screen.queryByText("Your preferences")).not.toBeInTheDocument();
    });

    it("falls back to taskData.budget when planBudget is null", () => {
      renderResult({ planBudget: null });
      // ItineraryResult.jsx: `${taskData.budget} NZD`
      expect(screen.getByText("3000 NZD")).toBeInTheDocument();
    });
  });

  // ── Unit tests: loading / planning progress ────────────────────────────────

  describe("unit tests — planning progress", () => {
    it("shows planning progress when loading is true", () => {
      renderResult({ loading: true, planStatus: 1 });
      // ItineraryResult.jsx: <p className="ir-progress__title">Planning in progress...</p>
      expect(screen.getByText("Planning in progress...")).toBeInTheDocument();
    });

    it("renders all 4 planning steps", () => {
      renderResult({ loading: true, planStatus: 1 });
      // ItineraryResult.jsx: PLAN_STEPS labels
      expect(screen.getByText("Validating input")).toBeInTheDocument();
      expect(screen.getByText("Generating draft plan")).toBeInTheDocument();
      expect(screen.getByText("Refining plan")).toBeInTheDocument();
      expect(screen.getByText("Complete")).toBeInTheDocument();
    });

    it("does not show planning progress when loading is false", () => {
      renderResult({ loading: false });
      expect(screen.queryByText("Planning in progress...")).not.toBeInTheDocument();
    });
  });

  // ── Integration tests: itinerary result display ────────────────────────────

  describe("integration tests — itinerary result display", () => {
    it("renders both day sections when planResult has 2 days", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: DaySection → <span className="ir-day__badge">Day {index + 1}</span>
      expect(screen.getByText("Day 1")).toBeInTheDocument();
      expect(screen.getByText("Day 2")).toBeInTheDocument();
    });

    it("renders each day's date", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: <span className="ir-day__date">{day.date}</span>
      expect(screen.getByText("2026-05-01")).toBeInTheDocument();
      expect(screen.getByText("2026-05-02")).toBeInTheDocument();
    });

    it("renders event titles within each day", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: <h5 className="ir-event__title">{event.title}</h5>
      expect(screen.getByText("Arrival in Christchurch")).toBeInTheDocument();
      expect(screen.getByText("Drive to Hotel")).toBeInTheDocument();
      expect(screen.getByText("Lunch at Little High Eatery")).toBeInTheDocument();
      expect(screen.getByText("Botanic Gardens Walk")).toBeInTheDocument();
    });

    it("renders event time ranges", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: <div className="ir-event__time">{startTime} – {endTime}</div>
      expect(screen.getByText("10:00 AM – 11:00 AM")).toBeInTheDocument();
    });

    it("renders transport route with origin → destination", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: {event.origin} → {event.destination}
      expect(
        screen.getByText("Christchurch Airport → Chateau on the Park")
      ).toBeInTheDocument();
    });

    it("renders meal recommended dishes as badges", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: event.recommendedDishes.map → <span className="ir-event__dish-badge">
      expect(screen.getByText("Burgers")).toBeInTheDocument();
      expect(screen.getByText("Pizza")).toBeInTheDocument();
    });

    it("renders place tags for events that have a place", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: {event.place && <div className="ir-event__tag--place">}
      expect(screen.getByText("Christchurch Airport")).toBeInTheDocument();
      expect(screen.getByText("Little High Eatery")).toBeInTheDocument();
    });

    it("renders preparation notes for events that have them", () => {
      renderResult({ planResult: mockPlanResult, loading: false });
      // ItineraryResult.jsx: {event.preparation && <div className="ir-event__tag--prep">}
      expect(screen.getByText(/Passport, flight tickets/)).toBeInTheDocument();
    });

    it("collapses the timeline when Collapse button is clicked", () => {
      renderResult({ planResult: mockPlanResult, loading: false });

      // Timeline is visible initially
      expect(screen.getByText("Day 1")).toBeInTheDocument();

      // ItineraryResult.jsx: <button className="ir-collapse-btn">Collapse</button>
      fireEvent.click(screen.getByRole("button", { name: /collapse/i }));

      // Timeline should now be hidden
      expect(screen.queryByText("Day 1")).not.toBeInTheDocument();
    });

    it("expands the timeline again when Expand button is clicked", () => {
      renderResult({ planResult: mockPlanResult, loading: false });

      // Collapse first
      fireEvent.click(screen.getByRole("button", { name: /collapse/i }));
      expect(screen.queryByText("Day 1")).not.toBeInTheDocument();

      // Expand
      fireEvent.click(screen.getByRole("button", { name: /expand/i }));
      expect(screen.getByText("Day 1")).toBeInTheDocument();
    });

    it("does not render the collapse button while loading", () => {
      renderResult({ loading: true, planStatus: 2 });
      expect(
        screen.queryByRole("button", { name: /collapse/i })
      ).not.toBeInTheDocument();
    });

    it("sorts events by sortId within each day", () => {
      // Provide events in reverse order to verify sorting
      const unsortedResult = [
        {
          date: "2026-05-01",
          events: [
            { sortId: 3, title: "Third Event", type: "meal", startTime: "2:00 PM", endTime: "3:00 PM", description: "" },
            { sortId: 1, title: "First Event", type: "business", startTime: "9:00 AM", endTime: "10:00 AM", description: "" },
            { sortId: 2, title: "Second Event", type: "activity", startTime: "10:00 AM", endTime: "12:00 PM", description: "" },
          ],
        },
      ];

      renderResult({ planResult: unsortedResult, loading: false });

      const titles = screen.getAllByRole("heading", { level: 5 }).map((h) => h.textContent);
      // ItineraryResult.jsx: [...day.events].sort((a, b) => a.sortId - b.sortId)
      expect(titles).toEqual(["First Event", "Second Event", "Third Event"]);
    });
  });
});
