"""Cycle calculations. All dates are calendar days, with no time zones."""
from datetime import date, timedelta
from statistics import median


def typical_length(gaps):
    """Median of up to six recent intervals, rounding half days up."""
    return int(median(gaps[-6:]) + 0.5)


def retained_periods(periods, today, days):
    rows = sorted(periods, key=lambda p: p.start)
    previous_end = None
    for period in rows:
        end = period.end or period.start
        if end < period.start or end > today:
            raise ValueError("Check the start and end dates.")
        if previous_end and period.start <= previous_end:
            raise ValueError("These periods overlap.")
        previous_end = end

    if days == 0:
        return rows
    return [p for p in rows if (today - (p.end or p.start)).days <= days]


def intervals(periods):
    return [(b.start - a.start).days for a, b in zip(periods, periods[1:])]


def forecast(periods, today: date):
    """Estimate the next recorded start from validated, oldest-first periods."""
    gaps = intervals(periods)
    result = {
        "cycle_day": (today - periods[-1].start).days + 1 if periods else None,
        "intervals": len(gaps),
        "estimated_start": None,
        "status": "insufficient_history",
    }
    if len(gaps) < 3:
        return result

    last = periods[-1]
    try:
        estimate = last.start + timedelta(days=typical_length(gaps))
    except OverflowError:
        result["status"] = "out_of_range"
        return result

    if estimate <= (last.end or last.start):
        result["status"] = "overlap"
    elif estimate < today:
        result["status"] = "elapsed"
    else:
        result["status"] = "estimated"
        result["estimated_start"] = estimate
    return result
