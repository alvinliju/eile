from datetime import date, timedelta
from unittest import TestCase

from fastapi.testclient import TestClient
from .main import app

client = TestClient(app)


def history(gaps):
    day = date(2024, 1, 1)
    rows = [{"start": str(day)}]
    for gap in gaps:
        day += timedelta(days=gap)
        rows.append({"start": str(day)})
    return {"as_of": str(day), "periods": rows, "retention_days": 0}


class ApiTests(TestCase):
    def test_forecast_and_retention(self):
        body = history([28] * 3)
        result = client.post("/api/v1/forecast", json=body).json()
        self.assertEqual(result["estimated_start"], "2024-04-22")
        body["retention_days"] = 30
        self.assertEqual(client.post("/api/v1/forecast", json=body).json()["status"], "insufficient_history")

    def test_invalid_periods(self):
        for body in [history([0]), history([-1]), history([28]) | {"as_of": "2024-02-30"}]:
            self.assertEqual(client.post("/api/v1/forecast", json=body).status_code, 422)

    def test_walk_forward_matches_previous_engine(self):
        for pattern, baseline, neural in [([28], 0, 0), ([26,30], 2, 1.75), ([23,33], 5, 17/12), ([28,27,29,56], 7.75, 7.75)]:
            body = history([pattern[i % len(pattern)] for i in range(18)])
            result = client.post("/api/v1/backtest", json=body).json()
            self.assertEqual(result, {"trials": 12, "median_mae_days": baseline, "neural_mae_days": neural})
