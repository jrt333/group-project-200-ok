/**
 * Builds the same React Router location used by Itinerary History "View Details"
 * and tour-guide task lists, so /itinerary/result/:taskId receives matching taskData.
 */

const formatResultDate = (value) => {
  if (!value) {
    return "";
  }
  return new Date(value).toLocaleString("en-US", {
    month: "2-digit",
    day: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
};

/**
 * @param {object} item — trip history row or guide invitation row (taskId = trip _id)
 * @param {string} [returnPath] — current route pathname; stored as `returnTo` for result-page back navigation
 * @returns {{ to: string, state: { taskData: object, returnTo?: string } }} for `navigate(to, { state })` (react-router v6)
 */
export function buildItineraryResultNavigation(item, returnPath) {
  const taskId = item?.taskId != null ? String(item.taskId) : "";
  const coalescedRemark = (() => {
    const r = item?.remark;
    if (typeof r === "string" && r.trim()) return r.trim();
    const u = item?.userNote;
    if (typeof u === "string" && u.trim()) return u.trim();
    return "";
  })();
  const taskData = {
    taskId,
    startTime: formatResultDate(item.startTime),
    endTime: formatResultDate(item.endTime),
    travelers: item.travelers,
    travelMode: item.travelMode,
    budget: item.budget,
    region: item.region,
    title: item.title || item.tripTitle || "",
    remark: coalescedRemark,
  };
  const state = { taskData };
  if (returnPath && typeof returnPath === "string" && returnPath.startsWith("/")) {
    state.returnTo = returnPath;
  }
  return {
    to: `/itinerary/result/${encodeURIComponent(taskId)}`,
    state,
  };
}
