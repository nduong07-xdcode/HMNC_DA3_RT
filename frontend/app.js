import { timeChart } from "./chart.js";
import { createNetworkChart } from "./network.js";

const $ = (id) => document.getElementById(id);
const modelNames = {
  random_forest: "Random Forest",
  voting: "Voting",
  stacking: "Stacking",
};
const stations = [
  "Aotizhongxin",
  "Changping",
  "Dingling",
  "Dongsi",
  "Guanyuan",
  "Gucheng",
  "Huairou",
  "Nongzhanguan",
  "Shunyi",
  "Tiantan",
  "Wanliu",
  "Wanshouxigong",
];
const paths = {
  pin: '<path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/>',
  layers: '<path d="m3 8 9-5 9 5-9 5zM3 12l9 5 9-5M3 16l9 5 9-5"/>',
  bars: '<path d="M4 20V8m6 12V4m6 16v-9m5 9H2"/>',
  arrow: '<path d="M4 12h15m-6-6 6 6-6 6"/>',
  wind: '<path d="M3 8h10a3 3 0 1 0-2.8-4M2 12h16a3 3 0 1 0-2.9-4M5 16h7a3 3 0 1 1-2.7 4"/>',
  trend: '<path d="m3 16 6-6 4 4 8-9m-6 0h6v6"/>',
  error: '<path d="M3 13h4l3-8 4 14 3-8 2 2h3"/>',
  temp: '<path d="M9 14.5V6a3 3 0 0 1 6 0v8.5a5 5 0 1 1-6 0Z"/><path d="M12 9v9"/>',
};
const icon = (id) =>
  '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths[id] +
  "</svg>";
document
  .querySelectorAll("[data-icon]")
  .forEach((n) => (n.innerHTML = icon(n.dataset.icon)));
const fmt = (v, digits = 1) =>
  Number.isFinite(v)
    ? v.toLocaleString("vi-VN", { maximumFractionDigits: digits })
    : "—";
const time = (value, options) =>
  value
    ? new Intl.DateTimeFormat("vi-VN", {
        timeZone: "Asia/Shanghai",
        ...options,
      }).format(new Date(value))
    : "—";
const clock = (value) => time(value, { hour: "2-digit", minute: "2-digit" });
let station = stations[0],
  model = "random_forest",
  hours = 24,
  last = null,
  timer,
  request;
let page = "overview";
let followDefault = true;
let loadedHours;
const chart = timeChart($("trend"), $("tip"));
const networkChart = createNetworkChart(
  $("network-chart"),
  $("network-tip"),
  $("network-legend"),
  $("export-network"),
  stations,
);
const stationFilter = $("station-filter");
const stationOptions = $("station-options");
for (const name of stations) {
  $("station").add(new Option(name, name));
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.value = name;
  label.append(input, name);
  stationOptions.append(label);
}
for (const [key, name] of Object.entries(modelNames)) {
  $("model").add(new Option(name, key));
  $("model-detail").add(new Option(name, key));
}
const cards = [
  ["PM2.5 hiện tại", "wind", "first", "", "µg/m³"],
  ["Dự báo sau 1 giờ", "trend", "", "amber", "µg/m³"],
  ["Sai số gần đây", "error", "", "violet", "µg/m³"],
  ["Nhiệt độ", "temp", "", "blue", "°C"],
];
$("cards").innerHTML = cards
  .map(
    ([name, symbol, cardClass, tileClass, unit], i) =>
      '<article class="card ' +
      cardClass +
      '"><div class="card-head">' +
      name +
      '<span class="tile ' +
      tileClass +
      '">' +
      icon(symbol) +
      '</span></div><div class="metric"><strong id="v' +
      i +
      '">—</strong><small>' +
      unit +
      '</small></div><p id="c' +
      i +
      '">Đang chờ dữ liệu</p></article>',
  )
  .join("");
function notice(message, retry = false) {
  const box = $("notice");
  box.hidden = !message;
  box.textContent = message;
  if (retry) {
    const button = document.createElement("button");
    button.textContent = "Thử lại";
    button.onclick = refresh;
    box.append(button);
  }
}
function linkStation(s) {
  const b = document.createElement("button");
  b.type = "button";
  b.textContent = s;
  b.onclick = () => {
    station = s;
    $("station").value = s;
    location.hash = "overview";
    changeSelection();
  };
  return b;
}
function tableRow(parent, cells) {
  const row = parent.insertRow();
  for (const value of cells) {
    const cell = row.insertCell();
    if (value instanceof Node) cell.append(value);
    else cell.textContent = value;
  }
}
function renderNetwork() {
  const body = $("network");
  body.replaceChildren();
  const checked = stationOptions.querySelectorAll("input:checked");
  const names = checked.length
    ? Array.from(checked, (input) => input.value)
    : stations;
  const showForecast = $("network-forecast").checked;
  $("station-filter-count").textContent =
    names.length === stations.length ? "Tất cả" : names.length + " trạm";
  $("network-forecast-column").hidden = !showForecast;
  $("network-forecast-key").hidden = !showForecast;
  $("network-chart-sub").textContent =
    names.length +
    " trạm · " +
    hours +
    " giờ quan trắc" +
    (showForecast ? " · " + modelNames[model] : "");
  for (const name of names) {
    const o = last?.observations.find((o) => o.station === name),
      p = last?.forecasts.find((p) => p.station === name);
    tableRow(body, [
      linkStation(name),
      fmt(o?.pm25),
      ...(showForecast ? [fmt(p?.predicted_pm25)] : []),
      fmt(o?.temperature) + " °C",
      fmt(o?.wind_speed) + " m/s",
    ]);
  }
  networkChart({
    names,
    showForecast,
    model,
    hours,
    observationTime: last?.source_datetime,
    history: loadedHours === hours ? last?.network_history || {} : {},
  });
}
function renderRank() {
  const rows = (last?.observations || [])
    .filter((o) => stations.includes(o.station) && Number.isFinite(o.pm25))
    .sort((a, b) => b.pm25 - a.pm25)
    .slice(0, 5);
  const box = $("rank");
  box.replaceChildren();
  if (!rows.length) {
    box.innerHTML = '<p class="empty">Đang chờ số đo từ các trạm.</p>';
    return;
  }
  for (const o of rows) {
    const b = linkStation(o.station);
    b.className = "rank-row";
    b.textContent = "";
    const name = document.createElement("span"),
      value = document.createElement("strong"),
      track = document.createElement("span");
    name.textContent = o.station;
    value.textContent = fmt(o.pm25) + " µg/m³";
    track.className = "track";
    const fill = document.createElement("i");
    fill.style.width = (100 * o.pm25) / Math.max(rows[0].pm25, 1) + "%";
    track.append(fill);
    b.append(name, value, track);
    box.append(b);
  }
}
function renderModels() {
  const m = last?.metadata;
  $("model-name").textContent = modelNames[model];
  $("training-period").textContent = m
    ? "Huấn luyện cuối từ " +
      m.splits.final_fit.start.slice(0, 10) +
      " đến " +
      m.splits.final_fit.end.slice(0, 10) +
      " · " +
      fmt(m.splits.final_fit.n) +
      " mẫu."
    : "Đang chờ metadata của mô hình.";
  $("model-version").textContent = m
    ? "Phiên bản " +
      m.version +
      " · Kiểm thử " +
      m.splits.test.start.slice(0, 10) +
      " → " +
      m.splits.test.end.slice(0, 10)
    : "";
  const metrics = [
    ["MAE kiểm thử", m?.test.overall.mae],
    ["RMSE kiểm thử", m?.test.overall.rmse],
    ["R² kiểm thử", m?.test.overall.r2],
    ["RMSE giữ nguyên PM2.5", m?.test.persistence.rmse],
  ];
  $("scores").innerHTML = metrics
    .map(
      ([label, v]) =>
        "<div><span>" +
        label +
        "</span><strong>" +
        fmt(v, 3) +
        "</strong></div>",
    )
    .join("");
  const table = $("station-scores");
  table.replaceChildren();
  for (const [s, v] of Object.entries(m?.test.by_station || {}))
    tableRow(table, [s, fmt(v.mae, 2), fmt(v.rmse, 2), fmt(v.r2, 3), fmt(v.n)]);
}
function render() {
  const state = last?.status,
    o = last?.observations.find((r) => r.station === station);
  const f = last?.forecasts.find((r) => r.station === station);
  const history = last?.history || [];
  const pairs = history.filter(
    (p) =>
      Number.isFinite(p.observed) &&
      Number.isFinite(p.predicted) &&
      p.model_version === last?.metadata?.version,
  );
  const mae = pairs.length
    ? pairs.reduce((s, p) => s + Math.abs(p.observed - p.predicted), 0) /
      pairs.length
    : null;
  const fresh =
    state?.last_received &&
    Date.now() - Date.parse(state.last_received) < 45000;
  const online = state?.consumer_connected && fresh;
  $("connection").classList.toggle("live", !!online);
  $("connection").querySelector("span").textContent = online
    ? "Trực tuyến"
    : "Đang kết nối";
  $("source-hour").textContent = clock(last?.source_datetime);
  $("source-date").textContent = time(last?.source_datetime, {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
  [o?.pm25, f?.predicted_pm25, mae, o?.temperature].forEach(
    (v, i) => ($("v" + i).textContent = fmt(v)),
  );
  $("c0").textContent = "Quan trắc tại " + station;
  $("c1").textContent = f
    ? modelNames[model] + " · " + clock(f.forecast_time)
    : "Chờ dự báo · " + modelNames[model];
  $("c2").textContent = "MAE · " + pairs.length + " cặp đã đối chiếu";
  $("c3").textContent =
    "Gió " +
    fmt(o?.wind_speed) +
    " m/s" +
    (o?.wind_direction ? " · " + o.wind_direction : "");
  $("chart-sub").textContent = station + " · " + hours + " giờ gần nhất";
  chart(history);
  renderRank();
  renderNetwork();
  renderModels();
  if (!last) notice("Đang kết nối đến Forecast API…");
  else if (!online)
    notice(
      "Đang chờ luồng quan trắc. Giờ mô phỏng cho biết thời điểm của dữ liệu đang hiển thị.",
    );
  else if (state.buffer_hours < state.required_hours)
    notice(
      "Đang tích lũy lịch sử để dự báo · " +
        state.buffer_hours +
        "/" +
        state.required_hours +
        " giờ.",
    );
  else if (state.models[model] !== "ready")
    notice(
      "API " +
        modelNames[model] +
        " đang kết nối lại. Quan trắc vẫn được cập nhật.",
    );
  else notice("");
}
async function refresh() {
  clearTimeout(timer);
  request?.abort();
  const controller = new AbortController();
  request = controller;
  const timeout = setTimeout(() => controller.abort("timeout"), 18000);
  const requestedHours = hours;
  try {
    const params = new URLSearchParams({ station, hours: requestedHours });
    if (page === "stations") params.set("include_network", "true");
    if (!followDefault) params.set("model", model);
    const response = await fetch("/api/v1/dashboard?" + params, {
      signal: controller.signal,
      cache: "no-store",
    });
    if (!response.ok) throw new Error(String(response.status));
    const payload = await response.json();
    if (request !== controller) return;
    loadedHours = requestedHours;
    model = payload.model;
    $("model").value = model;
    $("model-detail").value = model;
    last = payload;
    void saveForecast(payload);
    render();
  } catch {
    if (request !== controller) return;
    $("connection").classList.remove("live");
    $("connection").querySelector("span").textContent = "Đang kết nối";
    notice(
      last
        ? "Mất kết nối Forecast API. Đang hiển thị dữ liệu lần cập nhật gần nhất."
        : "Chưa kết nối được Forecast API. Dịch vụ có thể đang khởi động.",
      true,
    );
  } finally {
    clearTimeout(timeout);
    if (request === controller) timer = setTimeout(refresh, 4000);
  }
}
let previousForecast = "";
async function saveForecast(data) {
  const forecast = data.forecasts?.find(row => row.station === station);
  if (!forecast || forecast.predicted_pm25 == null) return;
  const entry = {station, model, forecast_time: forecast.forecast_time, pm25: forecast.predicted_pm25};
  const key = JSON.stringify(entry);
  if (previousForecast === key) return;
  previousForecast = key;
  try {
    const store = await window.accountHistory;
    if (store) await store.append([entry]);
  } catch {
    previousForecast = "";
    notice("Không lưu được lịch sử dự báo.");
  }
}

function changeSelection() {
  last = null;
  render();
  refresh();
}
function showPage() {
  const hash = location.hash.slice(1);
  page = ["overview", "stations", "models"].includes(hash) ? hash : "overview";
  if (page !== "stations") stationFilter.open = false;
  document.querySelectorAll(".page").forEach((p) => (p.hidden = p.id !== page));
  document.querySelectorAll("nav a").forEach((a) => {
    if (a.hash === "#" + page) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
  if (page === "overview") chart(last?.history || []);
}
$("station").onchange = (e) => {
  station = e.target.value;
  changeSelection();
};
for (const id of ["model", "model-detail"])
  $(id).onchange = (e) => {
    followDefault = false;
    model = e.target.value;
    $("model").value = model;
    $("model-detail").value = model;
    changeSelection();
  };
stationOptions.onchange = renderNetwork;
$("network-forecast").onchange = renderNetwork;
$("station-filter-reset").onclick = () => {
  for (const input of stationOptions.querySelectorAll("input:checked"))
    input.checked = false;
  renderNetwork();
};
document.addEventListener("click", (event) => {
  if (!stationFilter.contains(event.target)) stationFilter.open = false;
});
stationFilter.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && stationFilter.open) {
    stationFilter.open = false;
    stationFilter.querySelector("summary").focus();
  }
});
for (const range of [$("ranges"), $("network-ranges")]) {
  range.onclick = (event) => {
    const button = event.target.closest("button[data-hours]");
    if (!button) return;
    hours = Number(button.dataset.hours);
    for (const item of document.querySelectorAll("button[data-hours]"))
      item.setAttribute(
        "aria-pressed",
        String(Number(item.dataset.hours) === hours),
      );
    if (page === "stations") renderNetwork();
    refresh();
  };
}
window.addEventListener("hashchange", () => {
  showPage();
  if (page === "stations") refresh();
});
showPage();
render();
refresh();


function setupForecastHistory(store) {
  if (!store) return;
  const link = $("recent-history");
  const panel = $("forecast-history");
  const list = $("history-rows");
  const clear = $("history-clear");
  const message = $("history-message");
  const count = $("history-count");
  const dateFormat = new Intl.DateTimeFormat("vi-VN", {
    dateStyle: "short", timeStyle: "short", timeZone: "Asia/Shanghai",
  });

  function setTime(element, value) {
    const date = new Date(value);
    if (!value || !Number.isFinite(date.getTime())) {
      element.textContent = "—";
      return;
    }
    element.dateTime = date.toISOString();
    element.textContent = dateFormat.format(date);
  }

  function renderRows(rows) {
    list.replaceChildren();
    list.parentElement.scrollTop = 0;
    message.hidden = rows.length > 0;
    message.textContent = "Chưa có dự báo nào được lưu.";
    count.textContent = rows.length ? rows.length + " dự báo gần nhất" : "";
    clear.disabled = !rows.length;
    for (const { payload, created_at } of rows) {
      const row = $("history-row").content.cloneNode(true);
      row.querySelector("strong").textContent = payload.station || "—";
      row.querySelector("small").textContent = modelNames[payload.model] || payload.model;
      const [forecast, saved] = row.querySelectorAll("time");
      setTime(forecast, payload.forecast_time);
      setTime(saved, created_at);
      row.querySelector("b").textContent = fmt(payload.pm25);
      list.append(row);
    }
  }

  link.hidden = false;
  $("history-close").onclick = () => panel.close();
  panel.onclose = () => document.querySelector(".menu-toggle").focus();
  let request = 0;
  link.onclick = async event => {
    event.preventDefault();
    event.stopPropagation();
    $("project-drawer").close();
    const current = ++request;
    renderRows([]);
    message.textContent = "Đang tải lịch sử…";
    panel.showModal();
    try {
      const rows = await store.list();
      if (current === request) renderRows(rows);
    } catch {
      if (current === request) message.textContent = "Không tải được lịch sử. Hãy mở lại để thử lại.";
    }
  };
  clear.onclick = async () => {
    if (!confirm("Xóa toàn bộ lịch sử dự báo của bạn trong DA3?")) return;
    clear.disabled = true;
    try {
      await store.clear();
      request++;
      renderRows([]);
    } catch {
      clear.disabled = false;
      message.hidden = false;
      message.textContent = "Không xóa được lịch sử. Hãy thử lại.";
    }
  };
}

window.accountHistory.then(setupForecastHistory, () => {
  // The access script handles expired sessions.
});
