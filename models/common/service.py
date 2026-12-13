import hashlib
import json
from contextlib import asynccontextmanager
from pathlib import Path

import joblib
import numpy as np
from fastapi import FastAPI
from pydantic import BaseModel, Field, FiniteFloat, field_validator
from threadpoolctl import threadpool_limits

from shared.contract import FEATURES, SCHEMA, STATIONS


class FeatureRow(BaseModel):
    station: str
    values: list[FiniteFloat | None] = Field(min_length=len(FEATURES), max_length=len(FEATURES))

    @field_validator("station")
    @classmethod
    def known_station(cls, value):
        if value not in STATIONS:
            raise ValueError("Unknown monitoring station")
        return value


class PredictionBatch(BaseModel):
    schema_version: str
    rows: list[FeatureRow] = Field(min_length=1, max_length=len(STATIONS))

    @field_validator("schema_version")
    @classmethod
    def compatible_schema(cls, value):
        if value != SCHEMA:
            raise ValueError(f"Expected {SCHEMA}")
        return value

    @field_validator("rows")
    @classmethod
    def check_rows(cls, rows):
        if len({row.station for row in rows}) != len(rows):
            raise ValueError("Duplicate stations")
        for row in rows:
            if row.values[-len(STATIONS):] != [float(row.station == s) for s in STATIONS]:
                raise ValueError("Station encoding does not match station")
        return rows


def create_app(name, directory):
    artifacts = Path(directory).parent / "artifacts"

    @asynccontextmanager
    async def lifespan(app):
        meta = json.loads((artifacts / "metadata.json").read_text(encoding="utf-8"))
        path = artifacts / "model.joblib"
        if (meta["schema_version"] != SCHEMA or meta["feature_columns"] != FEATURES
                or meta["model"] != name or hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]):
            raise RuntimeError("Incompatible model package")
        app.state.meta = meta
        with threadpool_limits(limits=1):
            app.state.model = joblib.load(path)
            yield

    app = FastAPI(title=f"Khí Quyển · {name}", version="1.0", lifespan=lifespan)

    @app.get("/health")
    def health():
        return {"model_loaded": True, "version": app.state.meta["version"]}

    @app.get("/v1/model")
    def metadata():
        return app.state.meta

    @app.post("/v1/predict")
    def predict(batch: PredictionBatch):
        x = np.asarray([row.values for row in batch.rows], dtype=np.float32)
        values = np.maximum(0, app.state.model.predict(x))
        return {"model_version": app.state.meta["version"], "horizon_hours": 1,
                "predictions": {row.station: round(float(value), 2) for row, value in zip(batch.rows, values)}}

    app.state.predict = predict
    return app
