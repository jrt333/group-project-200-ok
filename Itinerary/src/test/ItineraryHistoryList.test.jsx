import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ItineraryHistoryList from "../Pages/Itinerary/ItineraryHistoryList";
import { AuthContext } from "../context/AuthContext";
import { fetchUserTrips } from "../utils/planApi";

jest.mock("../utils/planApi", () => ({
  fetchUserTrips: jest.fn(),
}));

jest.mock("../utils/reviewApi", () => ({
  postTaskReview: jest.fn(),
}));

jest.mock("react-flatpickr", () => {
  return function MockFlatpickr(props) {
    return (
      <input
        id={props.id}
        aria-label={props.id}
        placeholder={props.placeholder}
        readOnly
      />
    );
  };
});

const authValue = {
  user: { token: "test-token", role: "tourist", username: "Test Tourist" },
  accounts: {},
  activeRole: "tourist",
  loading: false,
  error: null,
  dispatch: jest.fn(),
};

const tripItems = [
  {
    taskId: "trip-1",
    title: "Queenstown Adventure",
    startTime: "2026-06-01T10:00:00.000Z",
    endTime: "2026-06-03T18:00:00.000Z",
    travelers: 2,
    travelMode: "car",
    budget: "2500",
    region: "Queenstown",
    isFavorite: false,
    state: "completed",
    guideReview: null,
  },
  {
    taskId: "trip-2",
    title: "Wanaka Lakeside",
    startTime: "2026-07-05T10:00:00.000Z",
    endTime: "2026-07-06T18:00:00.000Z",
    travelers: 1,
    travelMode: "bus",
    budget: "900",
    region: "Wanaka",
    isFavorite: true,
    state: "completed",
    guideReview: null,
  },
];

function renderHistoryList() {
  return render(
    <AuthContext.Provider value={authValue}>
      <MemoryRouter initialEntries={["/itinerary/history"]}>
        <ItineraryHistoryList />
      </MemoryRouter>
    </AuthContext.Provider>
  );
}

describe("ItineraryHistoryList", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    fetchUserTrips.mockResolvedValue({ items: tripItems });
    global.fetch = jest.fn();
  });

  it("loads and displays itinerary history from the trips API", async () => {
    renderHistoryList();

    expect(screen.getByText(/Loading trip history/i)).toBeInTheDocument();
    expect(await screen.findByText("Queenstown Adventure")).toBeInTheDocument();
    expect(screen.getByText("Wanaka Lakeside")).toBeInTheDocument();
    expect(fetchUserTrips).toHaveBeenCalledWith("test-token");
  });

  it("filters the list to favourite itineraries only", async () => {
    renderHistoryList();

    expect(await screen.findByText("Queenstown Adventure")).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Show favorites only/i));

    expect(screen.queryByText("Queenstown Adventure")).not.toBeInTheDocument();
    expect(screen.getByText("Wanaka Lakeside")).toBeInTheDocument();
  });

  it("toggles favourite state when the favourite button is clicked", async () => {
    global.fetch.mockResolvedValue({
      json: async () => ({ isFavourited: true }),
    });

    renderHistoryList();

    expect(await screen.findByText("Queenstown Adventure")).toBeInTheDocument();

    const favoriteButton = screen.getByRole("button", { name: "☆ Favorite" });
    fireEvent.click(favoriteButton);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith(
        expect.stringContaining("/trips/trip-1/favourite"),
        expect.objectContaining({
          method: "PATCH",
          headers: { Authorization: "Bearer test-token" },
        })
      );
    });

    await waitFor(() => {
      expect(screen.getAllByRole("button", { name: /Favorited/i })).toHaveLength(2);
    });
  });

  it("shows an empty state when there are no matching history records", async () => {
    fetchUserTrips.mockResolvedValue({ items: [] });

    renderHistoryList();

    expect(
      await screen.findByText("No matching itinerary history found.")
    ).toBeInTheDocument();
  });
});
