"""Versioned tabular inference contract, ordered identically in train and serve."""
STATIONS = ("Aotizhongxin", "Changping", "Dingling", "Dongsi", "Guanyuan", "Gucheng",
            "Huairou", "Nongzhanguan", "Shunyi", "Tiantan", "Wanliu", "Wanshouxigong")
MEASURES = ("pm25", "pm10", "so2", "no2", "co", "o3", "temperature", "pressure",
            "dew_point", "rain", "wind_speed")
LAGS = (1, 2, 3, 6, 12, 24)
WINDOWS = (3, 6, 12, 24)
LOOKBACK = 25
SCHEMA = "beijing.pm25.1h.v1"
FEATURES = [*MEASURES, *(f"{period}_{fn}" for period in ("hour", "weekday", "month")
                          for fn in ("sin", "cos")), *(f"lag_{lag}" for lag in LAGS),
            *(f"{stat}_{w}" for w in WINDOWS for stat in ("mean", "std")),
            *(f"station_{s}" for s in STATIONS)]
