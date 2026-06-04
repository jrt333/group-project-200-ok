/** Fallback when API does not send guideServiceFee (pre-backend fix). */
const DEFAULT_GUIDE_HOURLY_RATE = 50;

export function guideWorkingHoursLabel(task) {
  if (task?.workingHours != null && Number.isFinite(Number(task.workingHours))) {
    return String(Number(task.workingHours));
  }
  return "TBD";
}

export function guideTotalFeeLabel(task, hourlyRate = DEFAULT_GUIDE_HOURLY_RATE) {
  if (task?.guideServiceFee != null && Number.isFinite(Number(task.guideServiceFee))) {
    const n = Number(task.guideServiceFee);
    return `$${n.toLocaleString("en-NZ", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
  }
  if (task?.workingHours != null && Number.isFinite(Number(task.workingHours))) {
    return `$${(hourlyRate * Number(task.workingHours)).toFixed(2)}`;
  }
  return "TBD";
}
