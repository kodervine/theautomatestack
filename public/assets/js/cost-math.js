// The calculator's maths, shared by the page and the tests.
// chasing: your hours a week x what an hour is worth, spread over a month (52 weeks / 12 months).
// payroll: the share of the monthly payroll that goes to manual copying.
export const WEEKS_PER_MONTH = 52 / 12;

// What one hour of your time is worth, from what you earn in a month: a working month is about 160 hours (40 x 4).
export const HOURS_PER_MONTH = 160;
export function hourlyRate(monthlyIncome = 0) {
  const n = Number(monthlyIncome);
  return Number.isFinite(n) && n > 0 ? Math.round(n / HOURS_PER_MONTH) : 0;
}

export function costOf({ hours = 0, rate = 0, payroll = 0, share = 0 } = {}) {
  const pos = (n) => (Number.isFinite(n) && n > 0 ? n : 0);
  const chasing = pos(hours) * pos(rate) * WEEKS_PER_MONTH;
  const copy = pos(payroll) * Math.min(pos(share), 1);
  return { chasing, payroll: copy, yearly: (chasing + copy) * 12 };
}
