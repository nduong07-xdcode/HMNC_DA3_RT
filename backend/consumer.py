import asyncio
import json
import logging

import httpx
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

from backend.state import HISTORY
from shared.contract import SCHEMA

log = logging.getLogger(__name__)
NETWORK_ERRORS = (httpx.HTTPError, WebSocketException, OSError, TimeoutError, ValueError, KeyError)


async def get_json(client, url, **kwargs):
    response = await client.get(url, **kwargs)
    response.raise_for_status()
    return response.json()


class Consumer:
    def __init__(self, state, client, source, urls):
        self.state = state
        self.client = client
        self.source = source.rstrip("/")
        self.urls = urls
        self.queues = {name: asyncio.Queue(maxsize=1) for name in urls}

    def publish(self):
        rows = self.state.feature_batch()
        if not rows:
            return
        key = (self.state.session, self.state.cycle, self.state.sequence)
        for queue in self.queues.values():
            if queue.full():
                queue.get_nowait()
            queue.put_nowait((key, rows))

    async def model_worker(self, name):
        url = self.urls[name].rstrip("/")
        state = self.state
        while True:
            try:
                if name not in state.metadata:
                    meta = await get_json(self.client, url + "/v1/model", timeout=65)
                    if meta["schema_version"] != SCHEMA or meta["model"] != name:
                        raise ValueError("Model contract mismatch")
                    state.metadata[name] = meta
                    state.model_status[name] = "ready"
                identity, rows = await self.queues[name].get()
                response = await self.client.post(url + "/v1/predict", json={"schema_version": SCHEMA, "rows": rows},
                                                  timeout=65)
                response.raise_for_status()
                result = response.json()
                if result["model_version"] != state.metadata[name]["version"]:
                    state.metadata.pop(name)
                    continue
                if set(result["predictions"]) != {r["station"] for r in rows}:
                    raise ValueError("Incomplete prediction batch")
                state.record(identity, name, result)
                state.model_status[name] = "ready"
            except NETWORK_ERRORS as exc:
                state.model_status[name] = "unavailable"
                log.warning("%s: %s", name, exc)
                await asyncio.sleep(3)

    async def backfill(self):
        live = await get_json(self.client, self.source + "/api/v1/live")
        if live["session_id"] != self.state.session:
            self.state.reset(live["session_id"])
        after = max(self.state.sequence, live["current_sequence"] - HISTORY)
        payload = await get_json(self.client, self.source + "/api/v1/live/events",
                                 params={"after_sequence": after, "limit": HISTORY + 2})
        if payload["session_id"] != live["session_id"]:
            raise ValueError("Upstream session changed during backfill")
        events = payload["events"]
        if not events and not self.state.events:
            latest = await get_json(self.client, self.source + "/api/v1/live/latest")
            events = [latest] if latest and latest.get("event_type") == "air_quality.observation" else []
        changed = False
        for event in sorted(events, key=lambda item: item["sequence"]):
            if event["session_id"] == live["session_id"]:
                changed = self.state.append(event) or changed
        if changed:
            self.publish()

    async def run(self):
        delay = 1
        ws = self.source.replace("https://", "wss://", 1).replace("http://", "ws://", 1) + "/ws/v1/live"
        while True:
            try:
                await self.backfill()
                async with connect(ws, open_timeout=20, max_queue=128) as stream:
                    self.state.connection = "websocket"
                    while True:
                        event = json.loads(await asyncio.wait_for(stream.recv(), timeout=35))
                        if event.get("event_type") != "air_quality.observation":
                            continue
                        if event["session_id"] != self.state.session or event["sequence"] > self.state.sequence + 1:
                            await self.backfill()
                        if event["session_id"] == self.state.session and self.state.append(event):
                            self.publish()
                        delay = 1
            except NETWORK_ERRORS as exc:
                log.warning("Reconnecting to simulator: %s", exc)
                self.state.connection = "reconnecting"
                await asyncio.sleep(delay)
                delay = min(delay * 2, 20)
