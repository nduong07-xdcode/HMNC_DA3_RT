import { timeChart } from "./chart.js";

const colors = [
  "#117858",
  "#345ab4",
  "#b85219",
  "#904cb0",
  "#ab385c",
  "#007e9d",
  "#6a741c",
  "#8c512f",
  "#355681",
  "#bc3750",
  "#486560",
  "#705c21",
];

function toCsv(points, names, model) {
  const rows = [
    [
      "station",
      "time_beijing",
      "observed_pm25_ug_m3",
      "forecast_pm25_plus_1h_ug_m3",
      "absolute_error_ug_m3",
      "model",
      "model_version",
    ],
  ];
  for (const name of names) {
    for (const { time, observed, predicted, model_version } of points[name] ||
      []) {
      const error =
        Number.isFinite(observed) && Number.isFinite(predicted)
          ? Math.abs(observed - predicted).toFixed(2)
          : "";
      rows.push([name, time, observed, predicted, error, model, model_version]);
    }
  }
  return (
    "\uFEFF" +
    rows
      .map((row) =>
        row
          .map((value) => '"' + String(value ?? "").replaceAll('"', '""') + '"')
          .join(","),
      )
      .join("\r\n") +
    "\r\n"
  );
}

export function createNetworkChart(
  canvas,
  tip,
  legend,
  exportButton,
  stations,
) {
  const draw = timeChart(canvas, tip);
  const stationColors = new Map(
    stations.map((name, index) => [name, colors[index]]),
  );
  let legendKey;
  return ({ names, history, model, hours, showForecast, observationTime }) => {
    const key = names.join("\n");
    if (key !== legendKey) {
      legendKey = key;
      legend.replaceChildren(
        ...names.map((name) => {
          const label = document.createElement("span");
          const swatch = document.createElement("i");
          swatch.style.backgroundColor = stationColors.get(name);
          label.append(swatch, name);
          return label;
        }),
      );
    }
    const times = new Map();
    const lines = [];
    for (const name of names) {
      const color = stationColors.get(name);
      lines.push({ key: name, color });
      if (showForecast)
        lines.push({ key: name + "_forecast", color, dashed: true });
      for (const { time, observed, predicted } of history[name] || []) {
        if (!showForecast && time > observationTime) continue;
        if (!times.has(time)) times.set(time, { time });
        const point = times.get(time);
        point[name] = observed;
        if (showForecast) point[name + "_forecast"] = predicted;
      }
    }
    const points = [...times.values()].sort((a, b) =>
      a.time.localeCompare(b.time),
    );
    draw(points, {
      lines,
      tooltip: (point, format) =>
        names.map(
          (name) =>
            name +
            "   " +
            format(point[name]) +
            (showForecast ? " → " + format(point[name + "_forecast"]) : ""),
        ),
    });
    exportButton.disabled = !points.length;
    exportButton.onclick = () => {
      const url = URL.createObjectURL(
        new Blob([toCsv(history, names, model)], {
          type: "text/csv;charset=utf-8",
        }),
      );
      const link = document.createElement("a");
      link.href = url;
      link.download = "da3-pm25-" + model + "-" + hours + "h.csv";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
  };
}
