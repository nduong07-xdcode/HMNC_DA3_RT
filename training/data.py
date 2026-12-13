import hashlib
import os
from pathlib import Path
from tempfile import NamedTemporaryFile
from urllib.request import urlopen
from zipfile import ZipFile

import pandas as pd

from shared.contract import LOOKBACK, STATIONS
from shared.features import station_features

URL = "https://archive.ics.uci.edu/ml/machine-learning-databases/00501/PRSA2017_Data_20130301-20170228.zip"
SHA256 = "d1b9261c54132f04c374f762f1e5e512af19f95c95fd6bfa1e8ac7e927e3b0b8"
RENAME = {"PM2.5": "pm25", "PM10": "pm10", "SO2": "so2", "NO2": "no2", "CO": "co", "O3": "o3",
          "TEMP": "temperature", "PRES": "pressure", "DEWP": "dew_point", "RAIN": "rain", "WSPM": "wind_speed"}


def load():
    archive = Path("data/uci.zip")
    archive.parent.mkdir(exist_ok=True)
    if not archive.exists():
        with urlopen(URL, timeout=90) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != SHA256:
            raise ValueError("UCI archive checksum mismatch")
        with NamedTemporaryFile(dir=archive.parent, delete=False) as file:
            file.write(data)
        os.replace(file.name, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise ValueError("UCI archive checksum mismatch")
    frames = []
    with ZipFile(archive) as bundle:
        for name in sorted(bundle.namelist()):
            if not name.endswith(".csv"):
                continue
            raw = pd.read_csv(bundle.open(name)).rename(columns=RENAME)
            station, = raw.station.unique()
            raw.index = pd.to_datetime(raw[["year", "month", "day", "hour"]]).dt.tz_localize("Asia/Shanghai")
            raw = raw.sort_index().asfreq("h")
            frame = station_features(raw, station)
            frame["station"] = station
            frame["target"] = raw.pm25.shift(-1)
            frame["target_time"] = frame.index + pd.Timedelta(hours=1)
            frames.append(frame.iloc[LOOKBACK-1:].dropna(subset=["target", "pm25"]))
    result = pd.concat(frames, ignore_index=True)
    assert set(result.station.unique()) == set(STATIONS)
    return result
