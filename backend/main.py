import asyncio
import os
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Literal

import httpx
from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from backend.consumer import Consumer
from backend.state import RealtimeState
from shared.contract import STATIONS

Model = Literal["random_forest", "voting", "stacking"]
MODEL_NAMES = ("random_forest", "voting", "stacking")
DEFAULT = os.getenv("DEFAULT_MODEL", "random_forest")
SOURCE = os.getenv("OBSERVATION_HTTP_URL", "https://beijing-observation-simulator.onrender.com")
URLS = {name: os.getenv(name.upper() + "_URL", f"http://127.0.0.1:{8201 + i}") for i, name in enumerate(MODEL_NAMES)}


@asynccontextmanager
async def lifespan(app):
    state = RealtimeState(MODEL_NAMES)
    app.state.live = state
    async with httpx.AsyncClient(timeout=30) as client:
        consumer = Consumer(state, client, SOURCE, URLS)
        tasks = [asyncio.create_task(consumer.run()), *[asyncio.create_task(consumer.model_worker(n)) for n in URLS]]
        try:
            yield
        finally:
            for task in tasks:
                task.cancel()
            await asyncio.gather(*tasks, return_exceptions=True)


app = FastAPI(title="Khí Quyển · Beijing Forecast API", version="1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=os.getenv("CORS_ORIGINS", "*").split(","),
                   allow_methods=["GET"], allow_headers=["*"])


def check_station(station):
    if station not in STATIONS:
        raise HTTPException(404, "Unknown monitoring station")


@app.get("/health")
@app.get("/api/v1/status")
async def status():
    return app.state.live.status()


@app.get("/api/v1/model")
async def models():
    return {"default": DEFAULT, "models": app.state.live.metadata, "status": app.state.live.model_status}


@app.get("/api/v1/observations/latest")
async def observations():
    state = app.state.live
    if not state.events:
        return {"source_datetime": None, "observations": []}
    event = state.events[-1]
    return {"source_datetime": event["at"], "observations": list(event["observations"].values())}


@app.get("/api/v1/forecasts/latest")
async def forecasts(model: Model = DEFAULT):
    rows = app.state.live.forecasts(model)
    return {"generated_at": datetime.now(timezone.utc).isoformat(), "count": len(rows), "forecasts": rows}


@app.get("/api/v1/forecasts/{station}")
async def station_forecast(station: str, model: Model = DEFAULT):
    check_station(station)
    rows = [r for r in app.state.live.forecasts(model) if r["station"] == station]
    return {"count": len(rows), "forecasts": rows}


@app.get("/api/v1/dashboard")
async def dashboard(station: str = STATIONS[0], model: Model = DEFAULT, hours: int = Query(24, ge=3, le=72)):
    check_station(station)
    state = app.state.live
    return {"status": state.status(), "stations": STATIONS, "default_model": DEFAULT, "model": model,
            "station": station, **await observations(), "forecasts": state.forecasts(model),
            "history": state.history(station, model, hours), "metadata": state.metadata.get(model)}
