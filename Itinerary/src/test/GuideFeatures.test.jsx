import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";

// Component imports 
import PendingTaskList from "../Pages/TourGuide/PendingTaskList";
import Invitation from "../Components/Invitation/Invitation";
import ReviewCreate from "../Components/Review/ReviewCreate";

// Mocks 

jest.mock("../utils/config", () => ({ BASE_URL: "http://localhost:5000/api/v1" }));

jest.mock("../utils/guideApi", () => ({
  fetchPendingInvitations: jest.fn(),
  acceptInvitationApi: jest.fn(),
}));

jest.mock("../utils/invitationApi", () => ({
  getTouristApiBase: jest.fn(() => "http://localhost:5000/api/v1"),
  fetchTouristGuides: jest.fn(),
  fetchGuideReviews: jest.fn(),
}));

jest.mock("../utils/reviewApi", () => ({
  fetchGuideReviews: jest.fn(),
  normalizeGuideReviewsResponse: jest.fn(),
}));

jest.mock("../utils/avatarUrl", () => ({
  resolveUserAvatarUrl: jest.fn(() => "https://placeholder.com/avatar.jpg"),
}));

jest.mock("../utils/itineraryResultNavigation", () => ({
  buildItineraryResultNavigation: jest.fn(() => ({
    to: "/itinerary/result/task-1",
    state: {},
  })),
}));

// Shared test data 

const guideAuthValue = {
  user: { token: "guide-token", role: "guide", username: "Tom Guide" },
  dispatch: jest.fn(),
};

const touristAuthValue = {
  user: { token: "tourist-token", role: "tourist", username: "Emma Tourist" },
  dispatch: jest.fn(),
};

const mockTasks = [
  {
    _id: "inv-1",
    taskId: "task-1",
    touristName: "Emma Tourist",
    touristAvatar: null,
    region: "Queenstown",
    startTime: "05/01/2026 09:00 AM",
    endTime: "05/03/2026 06:00 PM",
    travelers: 2,
    travelMode: "driving trip",
    budget: "3000",
    workingHours: 8,
    invitationAccepted: false,
    message: "Family-friendly please",
  },
];


// FEATURE 7: PendingTaskList
const { fetchPendingInvitations, acceptInvitationApi } = require("../utils/guideApi");

function renderPendingTaskList() {
  return render(
    <AuthContext.Provider value={guideAuthValue}>
      <MemoryRouter initialEntries={["/tour-guide/pending"]}>
        <PendingTaskList />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe("PendingTaskList — Feature 7 (Guide sees pending invitations)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows loading state initially", () => {
    // Never resolves — stays in loading state
    fetchPendingInvitations.mockReturnValue(new Promise(() => {}));
    renderPendingTaskList();
    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it("renders pending invitation cards from the API", async () => {
    fetchPendingInvitations.mockResolvedValue(mockTasks);
    renderPendingTaskList();

    // Tourist name visible on card
    expect(await screen.findByText("Emma Tourist")).toBeInTheDocument();

    // Region, times, working hours visible
    expect(screen.getByText("Queenstown")).toBeInTheDocument();
    expect(screen.getByText("05/01/2026 09:00 AM")).toBeInTheDocument();
    expect(screen.getByText(/^8$/)).toBeInTheDocument();

    // Guide fee calculated: 50/hr × 8 hrs = 400.00
    expect(screen.getByText(/^\$400\.00$/)).toBeInTheDocument();

    // Tourist message shown
    expect(screen.getByText(/"Family-friendly please"/)).toBeInTheDocument();
  });

  it("shows Accept Invitation button for unaccepted task", async () => {
    fetchPendingInvitations.mockResolvedValue(mockTasks);
    renderPendingTaskList();

    const acceptBtn = await screen.findByRole("button", { name: /accept invitation/i });
    expect(acceptBtn).toBeInTheDocument();
    expect(acceptBtn).not.toBeDisabled();
  });

  it("calls acceptInvitationApi and disables button after accepting", async () => {
    fetchPendingInvitations.mockResolvedValue(mockTasks);
    acceptInvitationApi.mockResolvedValue({ success: true });

    renderPendingTaskList();

    const acceptBtn = await screen.findByRole("button", { name: /accept invitation/i });
    await act(async () => {
      fireEvent.click(acceptBtn);
    });

    await waitFor(() =>
      expect(acceptInvitationApi).toHaveBeenCalledWith("inv-1", "guide-token")
    );

    // Button text changes to "Accepted" and becomes disabled
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /accepted/i })).toBeDisabled()
    );
  });

  it("shows View Details button linking to itinerary result", async () => {
    fetchPendingInvitations.mockResolvedValue(mockTasks);
    renderPendingTaskList();

    expect(
      await screen.findByRole("button", { name: /view details/i })
    ).toBeInTheDocument();
  });

  it("shows empty list when API returns no invitations", async () => {
    fetchPendingInvitations.mockResolvedValue([]);
    renderPendingTaskList();

    // Loading disappears, no task rows
    await waitFor(() =>
      expect(screen.queryByText(/loading/i)).not.toBeInTheDocument()
    );
    expect(screen.queryByText("Emma Tourist")).not.toBeInTheDocument();
  });

  it("shows error message when API call fails", async () => {
    fetchPendingInvitations.mockRejectedValue(new Error("Network error"));
    renderPendingTaskList();

    expect(await screen.findByText(/network error/i)).toBeInTheDocument();
  });
});


// FEATURE 8: Invitation modal (Tourist issues invitation)
const { fetchTouristGuides } = require("../utils/invitationApi");

const mockGuides = [
  {
    id: "guide-1",
    name: "Tom Guide",
    region: "Queenstown",
    tags: ["hiking", "photography"],
    overallRating: 4.8,
    totalReviews: 12,
    isAvailable: true,
    avatarUrl: null,
  },
];

function renderInvitation(props = {}) {
  fetchTouristGuides.mockResolvedValue({
    guides: mockGuides,
    pagination: { page: 1, limit: 5, totalCount: 1, hasPrev: false, hasNext: false },
  });

  return render(
    <AuthContext.Provider value={touristAuthValue}>
      <MemoryRouter>
        <Invitation
          isOpen={true}
          taskId="task-1"
          onClose={jest.fn()}
          onConfirm={jest.fn()}
          initialData={null}
          {...props}
        />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe("Invitation — Feature 8 (Tourist issues invitation)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("does not render when isOpen is false", () => {
    fetchTouristGuides.mockResolvedValue({ guides: [], pagination: null });
    render(
      <AuthContext.Provider value={touristAuthValue}>
        <MemoryRouter>
          <Invitation isOpen={false} taskId="task-1" onClose={jest.fn()} onConfirm={jest.fn()} initialData={null} />
        </MemoryRouter>
      </AuthContext.Provider>
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders the modal with Public and Specific radio buttons", () => {
    renderInvitation();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByLabelText(/public invitation/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/specific guide invitation/i)).toBeInTheDocument();
  });

  it("defaults to Public Invitation type", () => {
    renderInvitation();
    expect(screen.getByLabelText(/public invitation/i)).toBeChecked();
    expect(screen.getByLabelText(/specific guide invitation/i)).not.toBeChecked();
  });

  it("switches to Specific when that radio is clicked", () => {
    renderInvitation();
    fireEvent.click(screen.getByLabelText(/specific guide invitation/i));
    expect(screen.getByLabelText(/specific guide invitation/i)).toBeChecked();
  });

  it("shows validation error when Specific is selected but no guide chosen", async () => {
    renderInvitation();

    // Switch to specific
    fireEvent.click(screen.getByLabelText(/specific guide invitation/i));

    // Submit without selecting a guide
    fireEvent.click(screen.getByRole("button", { name: /confirm publish/i }));

    expect(
      await screen.findByText(/please select at least one guide/i)
    ).toBeInTheDocument();
  });

  it("calls onConfirm with correct payload for public invitation", () => {
    const onConfirm = jest.fn();
    renderInvitation({ onConfirm });

    // Public is default — just submit
    fireEvent.click(screen.getByRole("button", { name: /confirm publish/i }));

    expect(onConfirm).toHaveBeenCalledWith(
      expect.objectContaining({
        inviteType: "public",
        taskId: "task-1",
      })
    );
  });

  it("calls onClose when Cancel button is clicked", () => {
    const onClose = jest.fn();
    renderInvitation({ onClose });

    fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows the note textarea and accepts input", () => {
    renderInvitation();

    const textarea = screen.getByPlaceholderText(/add your extra requirements/i);
    expect(textarea).toBeInTheDocument();

    fireEvent.change(textarea, { target: { value: "Family-friendly please" } });
    expect(textarea).toHaveValue("Family-friendly please");
  });
});


// FEATURE 9: ReviewCreate (Tourist creates a guide rating & review)
const mockGuide = { name: "Tom Guide", avatarUrl: null };

function renderReviewCreate(props = {}) {
  return render(
    <ReviewCreate
      guide={mockGuide}
      reviewText=""
      onClose={jest.fn()}
      onSave={jest.fn()}
      {...props}
    />
  );
}

describe("ReviewCreate — Feature 9 (Tourist creates guide review)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("renders nothing when guide is null", () => {
    const { container } = render(
      <ReviewCreate guide={null} reviewText="" onClose={jest.fn()} onSave={jest.fn()} />
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("renders the review modal with guide name", () => {
    renderReviewCreate();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Tom Guide")).toBeInTheDocument();
  });

  it("renders all 5 rating categories", () => {
    renderReviewCreate();
    expect(screen.getByText("Overall Rating")).toBeInTheDocument();
    expect(screen.getByText("Service Attitude")).toBeInTheDocument();
    expect(screen.getByText("Professional Explanation")).toBeInTheDocument();
    expect(screen.getByText("Itinerary Control")).toBeInTheDocument();
    expect(screen.getByText("Professionalism")).toBeInTheDocument();
  });

  it("renders star buttons for each rating category", () => {
    renderReviewCreate();

    // Each category has 5 stars × 2 buttons (half + full) = 10 buttons per category
    // 5 categories × 10 = 50 star buttons total
    const starButtons = screen.getAllByRole("button", { name: /stars/i });
    expect(starButtons.length).toBe(50);
  });

  it("renders the traveler comment textarea", () => {
    renderReviewCreate();
    expect(
      screen.getByPlaceholderText(/write your review here/i)
    ).toBeInTheDocument();
  });

  it("accepts text input in the comment textarea", () => {
    renderReviewCreate();
    const textarea = screen.getByPlaceholderText(/write your review here/i);
    fireEvent.change(textarea, { target: { value: "Excellent guide!" } });
    expect(textarea).toHaveValue("Excellent guide!");
  });

  it("calls onSave with review scores and comment when Save Review is clicked", async () => {
    const onSave = jest.fn().mockResolvedValue(undefined);
    renderReviewCreate({ onSave });

    await act(async () => {
      fireEvent.change(screen.getByPlaceholderText(/write your review here/i), {
        target: { value: "Great experience!" },
      });
    });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save review/i }));
    });

    await waitFor(() =>
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({
          reviewText: "Great experience!",
          review: expect.objectContaining({
            overall: expect.any(Number),
            attitude: expect.any(Number),
            explanation: expect.any(Number),
            control: expect.any(Number),
            professionalism: expect.any(Number),
          }),
        })
      )
    );
  });

  it("calls onClose when Cancel is clicked", async () => {
    const onClose = jest.fn();
    renderReviewCreate({ onClose });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /cancel/i }));
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("shows save error when onSave throws", async () => {
    const onSave = jest.fn().mockRejectedValue(new Error("Failed to submit review."));
    renderReviewCreate({ onSave });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save review/i }));
    });

    expect(
      await screen.findByText(/failed to submit review/i)
    ).toBeInTheDocument();
  });

  it("shows Saving… and disables button while saving", async () => {
    // Never resolves — stays in saving state
    const onSave = jest.fn().mockReturnValue(new Promise(() => {}));
    renderReviewCreate({ onSave });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /save review/i }));
    });

    await waitFor(() =>
      expect(screen.getByRole("button", { name: /saving/i })).toBeDisabled()
    );
  });
});
