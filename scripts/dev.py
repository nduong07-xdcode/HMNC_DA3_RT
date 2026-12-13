"""Start the three model APIs, forecast API and static frontend for local development."""
import os
from pathlib import Path
import subprocess
import sys
import time


def main():
    root = Path(__file__).resolve().parents[1]
    jobs = [(f"models.{model}.app:app", port) for model, port in
            [("random_forest", 8201), ("voting", 8202), ("stacking", 8203)]]
    jobs.append(("backend.main:app", 8100))
    commands = [["uvicorn", app, "--host", "127.0.0.1", "--port", str(port), "--no-access-log"] for app, port in jobs]
    commands.append(["http.server", "4173", "--bind", "127.0.0.1", "--directory", "frontend"])
    env = {**os.environ, "OMP_NUM_THREADS": "1", "OPENBLAS_NUM_THREADS": "1"}
    children = []
    try:
        for command in commands:
            children.append(subprocess.Popen([sys.executable, "-m", *command], cwd=root, env=env))
        print("Dashboard http://127.0.0.1:4173  |  Forecast API http://127.0.0.1:8100/docs", flush=True)
        while all(child.poll() is None for child in children):
            time.sleep(1)
        raise SystemExit("A local service stopped. Check its logs above.")
    except KeyboardInterrupt:
        pass
    finally:
        for child in children:
            if child.poll() is None:
                child.terminate()
        for child in children:
            child.wait()


if __name__ == "__main__":
    main()
