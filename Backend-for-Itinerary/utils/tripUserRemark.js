/**
 * User-facing planner note: persisted on Trip.preferences.userNote first,
 * then top-level itineraryJson.remark (idle stored request or completed payload).
 * @param {Record<string, unknown> | null | undefined} trip — lean Trip doc
 * @returns {string}
 */
export function readTripPlannerRemark(trip) {
  if (!trip || typeof trip !== "object") return "";
  const fromPref = String(trip.preferences?.userNote ?? "").trim();
  if (fromPref) return fromPref.slice(0, 500);

  const raw = trip.itineraryJson;
  if (!raw || typeof raw !== "string") return "";
  try {
    const j = JSON.parse(raw);
    if (j && typeof j === "object" && typeof j.remark === "string") {
      const t = j.remark.trim();
      if (t) return t.slice(0, 500);
    }
  } catch {
    /* ignore */
  }
  return "";
}
