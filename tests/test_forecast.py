import asyncio
import importlib
from datetime import datetime, timedelta

import httpx
import numpy as np
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.consumer import Consumer
from backend.main import MODEL_NAMES, app
from backend.state import RealtimeState
from shared.contract import FEATURES, MEASURES, SCHEMA
from shared.features import station_features

STATION = "Dongsi"
START = datetime.fromisoformat("2016-01-01T00:00:00+08:00")


def event(seq, session="demo", cycle=0):
    return dict(event_type="air_quality.observation", schema_version="1.0", session_id=session, sequence=seq,
                source_datetime=(START + timedelta(hours=seq)).isoformat(), cycle=cycle,
                observations=[{"station": STATION, **{k: float(seq) for k in MEASURES}}])


def populated(count=25):
    state = RealtimeState(MODEL_NAMES)
    for seq in range(count):
        state.append(event(seq))
    return state


def test_training_and_live_features_are_causal_and_identical():
    state = populated(29)
    row, = state.feature_batch()
    features = dict(zip(FEATURES, row["values"]))
    assert features["lag_24"] == 4 and features["lag_1"] == 27
    assert features["mean_3"] == 26 and features["std_3"] == 1
    full = [event(i) for i in range(32)]
    full[-1]["observations"][0]["pm25"] = 9999
    raw = pd.DataFrame([e["observations"][0] for e in full], index=pd.to_datetime([e["source_datetime"] for e in full]))
    np.testing.assert_allclose(row["values"], station_features(raw, STATION).iloc[28])


def test_gaps_duplicates_resets_and_missing_observation():
    state = populated(24)
    assert not state.feature_batch()
    assert not state.append(event(23))
    missing = event(24)
    missing["observations"][0]["pm25"] = None
    state.append(missing)
    assert not state.feature_batch()
    state.append(event(25))
    row, = state.feature_batch()
    assert row["values"][FEATURES.index("lag_1")] is None
    for changed in [event(27), event(28, cycle=1), event(0, session="new")]:
        assert state.append(changed)
        assert len(state.events) == 1 and state.feature_batch() == []


def test_only_timely_forecasts_are_matched_to_the_next_observation():
    state = populated()
    batch = {"model_version": "v1", "predictions": {STATION: 23.5}}
    key = (state.session, state.cycle, state.sequence)
    assert state.record(key, "voting", batch)
    forecast, = state.forecasts("voting")
    state.append(event(25))
    assert not state.record(key, "voting", batch)
    point = state.history(STATION, "voting", 4)[-1]
    assert point == {"time": forecast["forecast_time"], "observed": 25, "predicted": 23.5, "model_version": "v1"}


def test_reconnect_backfills_missing_events_and_handles_new_session():
    state = populated(21)
    session = "demo"
    tip = 27
    def handler(request):
        if request.url.path.endswith("/live"):
            return httpx.Response(200, json={"session_id": session, "current_sequence": tip})
        after = int(request.url.params["after_sequence"])
        return httpx.Response(200, json={"session_id": session,
                              "events": [event(i, session) for i in range(max(0, after + 1), tip + 1)]})
    async def run():
        nonlocal session, tip
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            consumer = Consumer(state, client, "http://source", {"voting": None})
            await consumer.backfill()
            assert [e["seq"] for e in state.events] == list(range(28)) and state.ready == 1
            await consumer.backfill()
            assert len(state.events) == 28 and consumer.queues["voting"].qsize() == 1
            session, tip = "second", 2
            await consumer.backfill()
            assert state.session == "second" and state.sequence == 2 and state.ready == 0
    asyncio.run(run())


@pytest.mark.parametrize("name", MODEL_NAMES)
def test_model_service_loads_real_artifact_and_validates_contract(name):
    module = importlib.import_module(f"models.{name}.app")
    with TestClient(module.app) as client:
        meta = client.get("/v1/model").json()
        assert meta["feature_columns"] == FEATURES and meta["test"]["overall"]["n"] == 50692
        assert len(meta["test"]["by_station"]) == 12
        assert client.get("/health").json()["model_loaded"]
        batch = {"schema_version": SCHEMA, "rows": populated().feature_batch()}
        output = client.post("/v1/predict", json=batch)
        assert output.status_code == 200 and output.json()["predictions"][STATION] >= 0
        assert output.json()["model_version"] == meta["version"]
        batch["schema_version"] = "incompatible"
        assert client.post("/v1/predict", json=batch).status_code == 422


def test_public_api_filter_warmup_and_dashboard(monkeypatch):
    async def idle(*args):
        await asyncio.Future()
    monkeypatch.setattr(Consumer, "run", idle)
    monkeypatch.setattr(Consumer, "model_worker", idle)
    with TestClient(app) as client:
        assert client.get("/health").json()["buffer_ready_stations"] == 0
        assert client.get("/api/v1/forecasts/latest").json()["count"] == 0
        assert client.get("/api/v1/forecasts/unknown").status_code == 404
        assert client.get("/api/v1/dashboard?model=missing").status_code == 422
        state = populated()
        app.state.live = state
        state.record(("demo", 0, 24), "random_forest", {"model_version":"rf-v1", "predictions":{STATION:21}})
        assert client.get("/api/v1/forecasts/Dongsi").json()["forecasts"][0]["predicted_pm25"] == 21
        assert client.get("/api/v1/forecasts/Changping").json()["count"] == 0
        payload = client.get("/api/v1/dashboard?station=Dongsi&hours=12").json()
        assert len(payload["history"]) == 12 and payload["history"][-1]["observed"] is None
        assert "network_history" not in payload
        payload = client.get("/api/v1/dashboard?station=Dongsi&hours=12&include_network=true").json()
        series = payload["network_history"]
        assert len(series) == 12
        assert len(series["Dongsi"]) == 13 and len(series["Changping"]) == 12
        assert series["Dongsi"][:-1][0]["time"] == series["Changping"][0]["time"]
        assert series["Dongsi"][-1]["predicted"] == 21
        assert series["Dongsi"][-1]["observed"] is None


def test_single_origin_dashboard_and_realtime_models(monkeypatch):
    async def replay(consumer):
        for i in range(25):
            consumer.state.append(event(i))
        consumer.publish()

    monkeypatch.setattr(Consumer, "run", replay)
    from time import monotonic, sleep

    with TestClient(app) as client:
        assert client.get("/").status_code == 200
        assert client.get("/assets/mark.svg").status_code == 200
        assert "/api/v1/dashboard?" in client.get("/app.js").text
        batch = {"schema_version": SCHEMA, "rows": populated().feature_batch()}
        for name in MODEL_NAMES:
            prefix = f"/models/{name}"
            assert client.get(prefix + "/openapi.json").status_code == 200
            pred = client.post(prefix + "/v1/predict", json=batch).json()
            deadline = monotonic() + 10
            while True:
                live = client.get("/api/v1/forecasts/latest", params={"model": name}).json()
                if live["count"] or monotonic() >= deadline:
                    break
                sleep(0.05)
            forecast, = live["forecasts"]
            assert forecast["predicted_pm25"] == pred["predictions"][STATION]
            assert forecast["model_version"] == pred["model_version"]
