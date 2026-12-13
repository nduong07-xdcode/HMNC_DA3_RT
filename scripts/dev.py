"""Run the dashboard, forecast API and model modules in one process."""
import os

import uvicorn


if __name__ == "__main__":
    os.environ.setdefault("OMP_NUM_THREADS", "1")
    os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
    uvicorn.run("backend.main:app", host="127.0.0.1", port=8100)
