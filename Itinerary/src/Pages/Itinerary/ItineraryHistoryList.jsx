import React, { useContext, useEffect, useMemo, useState } from "react";
import { useNavigate, useLocation } from "react-router-dom";
import { Button, Col, Container, FormGroup, Input, Label, Row, Spinner } from "reactstrap";
import Flatpickr from "react-flatpickr";
import "flatpickr/dist/themes/material_orange.css";
import ReviewCreate from "../../Components/Review/ReviewCreate";
import { AuthContext } from "../../context/AuthContext";
import { fetchUserTrips } from "../../utils/planApi";
import { BASE_URL } from "../../utils/config";
import { buildItineraryResultNavigation } from "../../utils/itineraryResultNavigation";
import { postTaskReview } from "../../utils/reviewApi";
import "../../styles/ItineraryHistory.css";
import "../../styles/ItineraryHistoryFlatpickr.css";

/** Same iOS WebKit issues as Home planner — avoid native picker + floating calendar. */
const HISTORY_FLATPICKR_OPTS = {
  disableMobile: true,
  static: true,
};

const formatYMD = (dateValue) => {
  if (!dateValue) {
    return "";
  }
  const date = new Date(dateValue);
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}-${month}-${day}`;
};

/** YYYY-MM-DD lexicographic compare is valid for same calendar ordering */
const matchesDateRangeFilter = (item, applied) => {
  const filterStart = applied.startDate
    ? formatYMD(applied.startDate)
    : null;
  const filterEnd = applied.endDate ? formatYMD(applied.endDate) : null;

  const itemStart = item.startTime ? formatYMD(new Date(item.startTime)) : "";
  const itemEnd = item.endTime ? formatYMD(new Date(item.endTime)) : "";

  if (filterStart) {
    if (!itemStart || itemStart < filterStart) return false;
  }
  if (filterEnd) {
    if (!itemEnd || itemEnd > filterEnd) return false;
  }
  return true;
};

const ItineraryHistoryList = () => {
  const { user } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [historyList, setHistoryList] = useState([]);
  const [loading, setLoading] = useState(true);
  const [favoriteFilter, setFavoriteFilter] = useState("all");
  /** Trip taskId + invitationId for POST /tasks/:invitationId/reviews */
  const [reviewTarget, setReviewTarget] = useState(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!BASE_URL) {
        setLoading(false);
        return;
      }
      try {
        const data = await fetchUserTrips(user?.token);
        if (!cancelled && Array.isArray(data?.items)) {
          setHistoryList(data.items);
        }
      } catch {
        if (!cancelled) {
          setHistoryList([]);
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

  const [filters, setFilters] = useState({ startDate: null, endDate: null });
  const [appliedFilters, setAppliedFilters] = useState({ startDate: null, endDate: null });
  const [filterDateError, setFilterDateError] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);

  const displayedList = useMemo(() => {
    return historyList.filter((item) => {
      const matchesFavorite = favoriteFilter === "favorites" ? item.isFavorite : true;
      const matchesDates = matchesDateRangeFilter(item, appliedFilters);
      return matchesFavorite && matchesDates;
    });
  }, [appliedFilters, favoriteFilter, historyList]);

  const toggleFavorite = async (taskId) => {
  try {
    const res = await fetch(`${BASE_URL}/trips/${taskId}/favourite`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${user?.token}` },
    });
    const data = await res.json();
    setHistoryList((prev) =>
      prev.map((item) =>
        item.taskId === taskId ? { ...item, isFavorite: data.isFavourited } : item
      )
    );
  } catch (e) {
    console.error("Failed to toggle favourite", e);
  }
};

  const handleSearch = () => {
    const { startDate, endDate } = filters;
    const startOk = startDate instanceof Date && !Number.isNaN(startDate.getTime());
    const endOk = endDate instanceof Date && !Number.isNaN(endDate.getTime());
    if (startOk && endOk && startDate > endDate) {
      setFilterDateError("Start date cannot be after the end date.");
      return;
    }
    setFilterDateError("");
    setSearchBusy(true);
    const nextFilters = filters;
    window.requestAnimationFrame(() => {
      setAppliedFilters(nextFilters);
      window.setTimeout(() => setSearchBusy(false), 220);
    });
  };

  const canShowGoReview = (item) => {
    const gr = item.guideReview;
    return Boolean(gr?.invitationId && !gr.reviewed);
  };

  return (
    <section className="itinerary-history-page">
      <Container>
        <Row className="justify-content-center">
          <Col lg="10">
            <div className="itinerary-history-card">
              <h2 className="mb-3">Itinerary History</h2>

              <div className="itinerary-history-toolbar">
                <FormGroup check inline>
                  <Label check>
                    <Input
                      type="radio"
                      name="favoriteFilter"
                      checked={favoriteFilter === "all"}
                      onChange={() => setFavoriteFilter("all")}
                    />{" "}
                    Show all tasks
                  </Label>
                </FormGroup>
                <FormGroup check inline>
                  <Label check>
                    <Input
                      type="radio"
                      name="favoriteFilter"
                      checked={favoriteFilter === "favorites"}
                      onChange={() => setFavoriteFilter("favorites")}
                    />{" "}
                    Show favorites only
                  </Label>
                </FormGroup>
              </div>

              <div className="itinerary-history-search">
                <div className="itinerary-history-date-field">
                  <Label for="historyStartDate" className="mb-0">
                    Start Date
                  </Label>
                  <Flatpickr
                    id="historyStartDate"
                    value={filters.startDate}
                    onChange={(selectedDates) => {
                      setFilterDateError("");
                      setFilters((prev) => ({ ...prev, startDate: selectedDates[0] || null }));
                    }}
                    options={{
                      ...HISTORY_FLATPICKR_OPTS,
                      dateFormat: "m/d/Y",
                      locale: "en",
                    }}
                    placeholder="MM/DD/YYYY"
                    className="form-control"
                  />
                </div>
                <div className="itinerary-history-date-field">
                  <Label for="historyEndDate" className="mb-0">
                    End Date
                  </Label>
                  <Flatpickr
                    id="historyEndDate"
                    value={filters.endDate}
                    onChange={(selectedDates) => {
                      setFilterDateError("");
                      setFilters((prev) => ({ ...prev, endDate: selectedDates[0] || null }));
                    }}
                    options={{
                      ...HISTORY_FLATPICKR_OPTS,
                      dateFormat: "m/d/Y",
                      locale: "en",
                    }}
                    placeholder="MM/DD/YYYY"
                    className="form-control"
                  />
                </div>
                <Button
                  type="button"
                  className="primary__btm itinerary-history-search__btn"
                  onClick={handleSearch}
                  disabled={searchBusy || loading}
                >
                  {searchBusy ? (
                    <>
                      <Spinner size="sm" color="light" className="itinerary-history-search__spinner" />
                      Searching…
                    </>
                  ) : (
                    "Search"
                  )}
                </Button>
              </div>

              {filterDateError ? (
                <p className="itinerary-history-filter-error" role="alert">
                  {filterDateError}
                </p>
              ) : null}

              <div className="itinerary-history-list">
                {loading ? (
                  <p className="text-muted">Loading trip history…</p>
                ) : displayedList.length === 0 ? (
                  <p className="itinerary-history-empty">No matching itinerary history found.</p>
                ) : (
                  displayedList.map((item) => (
                    <div key={item.taskId} className="itinerary-history-item">
                      <p className="itinerary-history-item__title">{item.title || item.taskId}</p>
                      <div className="itinerary-history-item__body">
                        <p className="itinerary-history-item__dates">
                          {item.startTime ? new Date(item.startTime).toLocaleDateString() : ""} to{" "}
                          {item.endTime ? new Date(item.endTime).toLocaleDateString() : ""}
                        </p>
                        <p className="itinerary-history-item__detail">
                          {item.region} | {item.travelMode} | {item.budget} NZD
                        </p>
                        <div className="itinerary-history-item__actions">
                        <button
                          type="button"
                          className={`itinerary-favorite-btn ${item.isFavorite ? "is-favorite" : ""}`}
                          onClick={() => toggleFavorite(item.taskId)}
                        >
                          {item.isFavorite ? "★ Favorited" : "☆ Favorite"}
                        </button>
                        {canShowGoReview(item) && (
                          <button
                            type="button"
                            className="itinerary-history-review-btn"
                            onClick={() =>
                              setReviewTarget({
                                taskId: item.taskId,
                                invitationId: item.guideReview.invitationId,
                                guideName: item.guideReview.name,
                              })
                            }
                          >
                            Go Review
                          </button>
                        )}
                        <button
                          type="button"
                          className="itinerary-history-view-btn"
                          onClick={() => {
                            const n = buildItineraryResultNavigation(item, location.pathname);
                            navigate(n.to, { state: n.state });
                          }}
                        >
                          View Details
                        </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </Col>
        </Row>
      </Container>

      {reviewTarget && (
        <ReviewCreate
          guide={{ name: reviewTarget.guideName }}
          reviewText=""
          onClose={() => setReviewTarget(null)}
          onSave={async (payload) => {
            await postTaskReview(
              reviewTarget.invitationId,
              payload.review,
              payload.reviewText,
              user?.token
            );
            setHistoryList((prev) =>
              prev.map((h) =>
                h.taskId === reviewTarget.taskId && h.guideReview
                  ? {
                      ...h,
                      guideReview: {
                        ...h.guideReview,
                        reviewed: true,
                        review: {
                          overall: payload.review.overall,
                          attitude: payload.review.attitude,
                          explanation: payload.review.explanation,
                          control: payload.review.control,
                          professionalism: payload.review.professionalism,
                        },
                        reviewText: payload.reviewText || "",
                      },
                    }
                  : h
              )
            );
            setReviewTarget(null);
          }}
        />
      )}
    </section>
  );
};

export default ItineraryHistoryList;
