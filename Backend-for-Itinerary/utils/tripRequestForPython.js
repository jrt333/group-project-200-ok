/**
 * Shape for itineraryAI/schemas.TripRequest (camelCase). Do not add activityId — Python rejects it.
 */
export function tripRequestForPython(body) {
  const landingAirport = String(body.landingAirport ?? body.region ?? "").trim() || "Unspecified";
  const landingTime = body.landingTime ?? body.startTime;
  const endTime = body.endTime;
  const travellers = Number(body.travellers ?? body.travelers) || 2;

  let activity = "";
  if (body.activity != null && String(body.activity).trim()) {
    activity = String(body.activity).trim();
  } else if (body.activityId != null) {
    activity = `Trip plan #${body.activityId}`;
  } else {
    activity = "Custom trip";
  }

  const budgetRaw = body.budget;
  let budgetPerPerson;
  if (typeof budgetRaw === "number" && Number.isInteger(budgetRaw) && budgetRaw >= 1 && budgetRaw <= 5) {
    budgetPerPerson = budgetRaw * 1000;
  } else {
    const n = Number(budgetRaw);
    budgetPerPerson = Number.isFinite(n) && n > 0 ? n : 3000;
  }

  const isNeedGuideRaw = body.isNeedGuide ?? body.is_need_guide;
  const isNeedGuide = Number(isNeedGuideRaw) === 1 ? 1 : 0;

  return {
    landingAirport,
    landingTime,
    endTime,
    departureAirport: body.departureAirport ?? "",
    departureTime: body.departureTime ?? "",
    budget: budgetPerPerson * travellers,
    activity,
    travellers,
    travelMode: String(body.travelMode ?? "").trim() || "mixed",
    isNeedGuide,
    remark: body.remark ?? "",
  };
}
