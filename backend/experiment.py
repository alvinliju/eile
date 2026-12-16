"""Optional experiment. The calendar and baseline never train a model."""
from math import sumprod, tanh
from statistics import mean

from .engine import intervals, typical_length


def clip(value, limit):
    return max(-limit, min(limit, value))


def neural_length(gaps):
    """Learn a small adjustment to the median using only earlier gaps."""
    weights = [[0.4, 0, 0, 0], [0, 0.4, 0, 0], [0, 0, 0.4, 0], [-0.3, 0, 0.3, 0]]
    output = [0.0] * 5

    def predict(history):
        base = typical_length(history)
        # The extra 1 in each layer is for the bias.
        inputs = [clip((length - base) / 7, 2) for length in history[-3:]] + [1]
        hidden = [tanh(sumprod(row, inputs)) for row in weights] + [1]
        return base, inputs, hidden, sumprod(output, hidden)

    for _ in range(16):
        for i in range(3, len(gaps)):
            base, inputs, hidden, estimate = predict(gaps[:i])
            error = estimate - clip((gaps[i] - base) / 7, 1)
            for j, row in enumerate(weights):
                gradient = error * output[j] * (1 - hidden[j] ** 2)
                for k, value in enumerate(inputs):
                    row[k] -= 0.02 * gradient * value
            for j, value in enumerate(hidden):
                output[j] -= 0.02 * error * value

    base, _, _, estimate = predict(gaps)
    adjustment = 7 * clip(estimate, 1)
    rounded = int(adjustment + (0.5 if adjustment >= 0 else -0.5))
    return max(1, base + rounded)


def backtest(periods):
    gaps = intervals(periods[-25:])
    baseline_errors = []
    model_errors = []
    for i in range(6, len(gaps)):
        history = gaps[:i]
        actual = gaps[i]
        baseline_errors.append(abs(actual - typical_length(history)))
        model_errors.append(abs(actual - neural_length(history)))

    return {
        "trials": len(model_errors),
        "median_mae_days": mean(baseline_errors) if baseline_errors else None,
        "neural_mae_days": mean(model_errors) if model_errors else None,
    }
