from collections import deque
from datetime import datetime, timedelta, timezone
from math import isfinite
from zoneinfo import ZoneInfo

import pandas as pd

from shared.contract import LOOKBACK, STATIONS
from shared.features import station_features

HISTORY = 73
BEIJING = ZoneInfo("Asia/Shanghai")


def next_hour(at):
    return (datetime.fromisoformat(at) + timedelta(hours=1)).isoformat()


class RealtimeState:
    """Owned by the gateway event loop. Network awaits happen outside mutations."""
    def __init__(self, names):
        self.events = deque(maxlen=HISTORY)
        self.connection = "connecting"
        self.model_status = {n: "starting" for n in names}
        self.metadata = {}
        self.session = None
        self.sequence = -1
        self.cycle = None
        self.ready = 0
        self.last_received = None
        self.latest_forecast_at = None

    def reset(self, session):
        self.events.clear()
        self.session = session
        self.sequence = -1
        self.cycle = None
        self.ready = 0
        self.latest_forecast_at = None

    def append(self, event):
        if event.get("event_type") != "air_quality.observation" or event.get("schema_version") != "1.0":
            return False
        session, seq = event["session_id"], event["sequence"]
        if session == self.session and seq <= self.sequence:
            return False
        at = datetime.fromisoformat(event["source_datetime"]).astimezone(BEIJING).isoformat()
        if (session != self.session or self.cycle != event["cycle"] or seq != self.sequence + 1
                or (self.events and at != next_hour(self.events[-1]["at"]))):
            self.reset(session)
        self.cycle, self.sequence = event["cycle"], seq
        rows = {o["station"]: o for o in event["observations"] if o["station"] in STATIONS}
        self.events.append(dict(at=at, seq=seq, observations=rows, forecasts={}))
        self.last_received = datetime.now(timezone.utc).isoformat()
        return True

    def feature_batch(self):
        rows = []
        recent = list(self.events)[-LOOKBACK:]
        if len(recent) == LOOKBACK:
            times = pd.to_datetime([e["at"] for e in recent])
            for station, latest in recent[-1]["observations"].items():
                if latest.get("pm25") is None or any(station not in e["observations"] for e in recent):
                    continue
                frame = pd.DataFrame([e["observations"][station] for e in recent], index=times)
                values = station_features(frame, station).iloc[-1]
                rows.append({"station": station, "values": [float(v) if isfinite(v) else None for v in values]})
        self.ready = len(rows)
        return rows

    def record(self, identity, name, result):
        if not self.events or identity != (self.session, self.cycle, self.sequence):
            return False
        self.events[-1]["forecasts"][name] = result
        self.latest_forecast_at = self.events[-1]["at"]
        return True

    def status(self):
        return dict(consumer_state=self.connection, consumer_connected=self.connection == "websocket",
                    source_session_id=self.session, last_sequence=self.sequence, cycle=self.cycle,
                    buffer_hours=len(self.events), required_hours=LOOKBACK, buffer_ready_stations=self.ready,
                    last_received=self.last_received, latest_forecast_at=self.latest_forecast_at,
                    models=self.model_status.copy(), model_loaded=bool(self.metadata))

    def forecasts(self, model):
        if not self.events:
            return []
        event = self.events[-1]
        batch = event["forecasts"].get(model)
        if not batch:
            return []
        return [dict(station=s, observed_pm25=event["observations"][s].get("pm25"), predicted_pm25=p,
                     observation_time=event["at"], forecast_time=next_hour(event["at"]), horizon_hours=1,
                     model_version=batch["model_version"], source_session_id=self.session,
                     source_sequence=event["seq"]) for s, p in batch["predictions"].items()]

    def history(self, station, model, hours, *, extra_forecast_hour=False):
        history = []
        previous = None
        for event in self.events:
            observed = event["observations"].get(station, {}).get("pm25")
            predicted = previous["predictions"].get(station) if previous else None
            history.append(dict(time=event["at"], observed=observed, predicted=predicted,
                                model_version=previous["model_version"] if previous else None))
            previous = event["forecasts"].get(model)
        if extra_forecast_hour:
            history = history[-hours:]
        if previous and station in previous["predictions"]:
            history.append(dict(time=next_hour(self.events[-1]["at"]), observed=None,
                                predicted=previous["predictions"][station], model_version=previous["model_version"]))
        return history if extra_forecast_hour else history[-hours:]
