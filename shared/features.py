import numpy as np
import pandas as pd

from shared.contract import FEATURES, LAGS, MEASURES, STATIONS, WINDOWS


def station_features(raw, station):
    """One station on a continuous hourly grid in Beijing local time."""
    if station not in STATIONS:
        raise ValueError(f"Unknown station {station}")
    frame = raw.reindex(columns=MEASURES).astype(float).asfreq("h")
    index = frame.index
    columns = {key: frame[key] for key in MEASURES}
    for name, values, period in (("hour", index.hour, 24), ("weekday", index.dayofweek, 7),
                                  ("month", index.month - 1, 12)):
        angle = 2 * np.pi * values / period
        columns[f"{name}_sin"] = np.sin(angle)
        columns[f"{name}_cos"] = np.cos(angle)
    for lag in LAGS:
        columns[f"lag_{lag}"] = frame.pm25.shift(lag)
    past = frame.pm25.shift(1)
    for window in WINDOWS:
        rolling = past.rolling(window, min_periods=max(2, window // 2))
        columns[f"mean_{window}"] = rolling.mean()
        columns[f"std_{window}"] = rolling.std()
    for name in STATIONS:
        columns[f"station_{name}"] = float(name == station)
    return pd.DataFrame(columns, index=index)[FEATURES].astype("float32")
