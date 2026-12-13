import hashlib
import json
import platform
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
import sklearn
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from threadpoolctl import threadpool_limits

from shared.contract import FEATURES, SCHEMA
from training.data import SHA256, load


def scores(actual, predicted):
    return dict(n=len(actual), mae=round(float(mean_absolute_error(actual, predicted)), 4),
                rmse=round(float(np.sqrt(mean_squared_error(actual, predicted))), 4),
                r2=round(float(r2_score(actual, predicted)), 5))


def evaluate(model, frame):
    pred = np.maximum(0, model.predict(frame[FEATURES].to_numpy()))
    valid_lag = frame.lag_1.notna()
    return dict(overall=scores(frame.target, pred), persistence=scores(frame.target, frame.pm25),
                lag_1=scores(frame.target[valid_lag], frame.lag_1[valid_lag]),
                by_station={s: scores(frame.target[frame.station == s], pred[frame.station == s])
                            for s in sorted(frame.station.unique())})


def train(name, fit):
    output = Path("models") / name / "artifacts"
    output.mkdir(exist_ok=True)
    data = load()
    time = data.target_time
    val_start = pd.Timestamp("2016-01-01", tz="Asia/Shanghai")
    test_start = pd.Timestamp("2016-09-01", tz="Asia/Shanghai")
    train_set = data[time < val_start]
    valid = data[(time >= val_start) & (time < test_start)]
    final = data[time < test_start]
    test = data[time >= test_start]

    def fit_on(frame):
        return fit(frame[FEATURES].to_numpy(), frame.target.to_numpy(), frame.target_time)

    with threadpool_limits(limits=3):
        print(f"{name}: fitting on {len(train_set)} station-hours", flush=True)
        validation = evaluate(fit_on(train_set), valid)
        print(f"{name}: validation {validation['overall']}, refitting", flush=True)
        model = fit_on(final)
        test_scores = evaluate(model, test)
    joblib.dump(model, output / "model.joblib", compress=3)
    digest = hashlib.sha256((output / "model.joblib").read_bytes()).hexdigest()
    meta = dict(model=name, version=f"{name}-{digest[:10]}", sha256=digest, schema_version=SCHEMA,
                horizon_hours=1, feature_columns=FEATURES, dataset_sha256=SHA256, python=platform.python_version(),
                sklearn=sklearn.__version__, validation=validation, test=test_scores,
                splits={k: dict(start=str(v.target_time.min()), end=str(v.target_time.max()), n=len(v))
                        for k, v in dict(train=train_set, validation=valid, final_fit=final, test=test).items()})
    (output / "metadata.json").write_text(json.dumps(meta, indent=2), encoding="utf-8")
    print(name, test_scores["overall"], flush=True)
