const observedColor = "#197d66";
const forecastColor = "#bf773b";
const hour = new Intl.DateTimeFormat("vi-VN", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Shanghai",
});
const number = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 1 });
const timestamp = new Intl.DateTimeFormat("vi-VN", {
  day: "2-digit",
  month: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Asia/Shanghai",
});
const overviewTraces = [
  { key: "observed", color: observedColor, label: "Quan trắc", fill: true },
  { key: "predicted", color: forecastColor, label: "Dự báo", dashed: true },
];

export function timeChart(canvas, tip) {
  const ctx = canvas.getContext("2d");
  let series = [],
    traces = overviewTraces,
    describe,
    hover = -1;
  const pad = { top: 14, left: 37, right: 13, bottom: 26 };
  const xAt = (i) =>
    pad.left +
    ((canvas.clientWidth - pad.left - pad.right) * i) /
      Math.max(1, series.length - 1);
  function draw() {
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    ctx.scale(ratio, ratio);
    ctx.font = '11px "DM Sans", sans-serif';
    const values = series
      .flatMap((p) => traces.map(({ key }) => p[key]))
      .filter(Number.isFinite);
    const rawStep = Math.max(1, ...values) / 4;
    const unit = 10 ** Math.floor(Math.log10(rawStep));
    const step =
      ([1, 2, 2.5, 5, 10].find((n) => n * unit >= rawStep) || 10) * unit;
    const ceiling = step * 4;
    const yAt = (v) =>
      h - pad.bottom - (v / ceiling) * (h - pad.top - pad.bottom);
    for (let i = 0; i <= 4; i++) {
      const y = yAt(i * step);
      ctx.strokeStyle = "#e3eae4";
      ctx.setLineDash([3, 4]);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pad.left, y);
      ctx.lineTo(w - pad.right, y);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillStyle = "#65776d";
      ctx.fillText(number.format(i * step), pad.left - 8, y + 3);
    }
    ctx.setLineDash([]);
    if (!values.length) {
      tip.hidden = true;
      ctx.textAlign = "center";
      ctx.fillStyle = "#62736a";
      ctx.fillText("Đang chờ dữ liệu theo giờ", w / 2, h / 2);
      return;
    }
    const ticks = Math.min(series.length, w < 430 ? 4 : 7);
    for (let j = 0; j < ticks; j++) {
      const i = Math.round((j * (series.length - 1)) / Math.max(1, ticks - 1));
      ctx.textAlign = j === ticks - 1 ? "right" : j === 0 ? "left" : "center";
      ctx.fillStyle = "#607067";
      ctx.fillText(hour.format(new Date(series[i].time)), xAt(i), h - 5);
    }
    for (const { key, color, dashed, fill: shaded } of traces) {
      let run = [];
      function strokeRun() {
        if (!run.length) return;
        const path = new Path2D();
        run.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
        if (shaded && run.length > 1) {
          const fill = new Path2D(path),
            base = h - pad.bottom;
          fill.lineTo(run.at(-1)[0], base);
          fill.lineTo(run[0][0], base);
          fill.closePath();
          const grad = ctx.createLinearGradient(0, pad.top, 0, base);
          grad.addColorStop(0, "#92c9ab66");
          grad.addColorStop(1, "#cef0d811");
          ctx.fillStyle = grad;
          ctx.fill(fill);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = 2.3;
        ctx.lineJoin = "round";
        ctx.lineCap = "round";
        ctx.setLineDash(dashed ? [5, 5] : []);
        ctx.stroke(path);
        if (run.length === 1) {
          ctx.beginPath();
          ctx.fillStyle = color;
          ctx.arc(...run[0], 2.6, 0, 2 * Math.PI);
          ctx.fill();
        }
        run = [];
      }
      series.forEach((p, i) =>
        Number.isFinite(p[key]) ? run.push([xAt(i), yAt(p[key])]) : strokeRun(),
      );
      strokeRun();
    }
    ctx.setLineDash([]);
    if (series[hover]) {
      const x = xAt(hover);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#72877b";
      ctx.beginPath();
      ctx.moveTo(x, pad.top);
      ctx.lineTo(x, h - pad.bottom);
      ctx.stroke();
      const p = series[hover];
      const val = (v) => (Number.isFinite(v) ? number.format(v) : "—");
      const details = describe
        ? describe(p, val)
        : traces.map(({ key, label }) => label + "   " + val(p[key]));
      tip.textContent = [timestamp.format(new Date(p.time)), ...details].join(
        "\n",
      );
      tip.hidden = false;
      tip.style.left = Math.max(0, Math.min(x + 9, w - tip.offsetWidth)) + "px";
      tip.style.top = "5px";
    } else tip.hidden = true;
  }
  canvas.addEventListener("pointermove", (e) => {
    const x = e.clientX - canvas.getBoundingClientRect().left;
    hover = Math.max(
      0,
      Math.min(
        series.length - 1,
        Math.round(
          ((x - pad.left) / (canvas.clientWidth - pad.left - pad.right)) *
            (series.length - 1),
        ),
      ),
    );
    draw();
  });
  canvas.addEventListener("pointerleave", () => {
    hover = -1;
    tip.hidden = true;
    draw();
  });
  new ResizeObserver(draw).observe(canvas);
  return (points, { lines = overviewTraces, tooltip } = {}) => {
    series = points;
    traces = lines;
    describe = tooltip;
    draw();
  };
}
