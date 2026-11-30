"use strict";

const data = window.ATLAS_DATA;
const byId = (id) => document.getElementById(id);

if (data) {
  initialise(data);
} else {
  byId("coverage").textContent = "Monthly data could not be loaded. Keep data.js beside index.html.";
}

function initialise({ months, boards, series, exclusions }) {
  const formatDate = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const count = new Intl.NumberFormat("en-GB");
  const fixed = new Intl.NumberFormat("en-GB", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const names = months.map((month) => formatDate.format(new Date(month + "-01T00:00:00Z")));
  const end = months.length - 1;
  const state = { month: end, board: "national", metric: "rate" };
  const keyDate = months.indexOf("2019-06");
  const excluded = exclusions[0];
  const excludedMonth = months.indexOf(excluded.month);

  const boardSelect = byId("board");
  const range = byId("month");
  const dateSelect = byId("month-select");
  const history = byId("history");
  const canvas = byId("trend");
  const quickButtons = [
    [keyDate, "June 2019"],
    [months.indexOf("2020-04"), "April 2020"],
    [end, "Latest month"],
  ].map(([index, name]) => {
    const button = make("button", name);
    button.type = "button";
    button.setAttribute("aria-label", "Show " + names[index] + " in Scotland");
    button.addEventListener("click", () => {
      state.board = boardSelect.value = "national";
      state.month = index;
      render();
    });
    return [index, button];
  });
  byId("key-months").append(...quickButtons.map(([, button]) => button));
  const highContrast = matchMedia("(forced-colors: active)");
  let historyBoard;
  let drawFrame;
  let axis = { start: 0, end: 0 };

  const rate = (pair) => pair?.[0] ? pair[1] * 100 / pair[0] : null;
  const percentage = (value) => value === null ? "No rate" : fixed.format(value) + "%";
  const boardName = (id) => id === "national" ? "Scotland" : id;
  const points = (value) => fixed.format(Math.abs(value)) + " pp";

  function make(tag, value, className) {
    const node = document.createElement(tag);
    if (value !== undefined) node.textContent = value;
    if (className) node.className = className;
    return node;
  }

  for (const board of boards) boardSelect.add(new Option(board, board));
  for (let i = end; i >= 0; i -= 1) dateSelect.add(new Option(names[i], String(i)));
  range.max = String(end);
  range.disabled = false;
  byId("first-label").textContent = names[0];
  byId("last-label").textContent = names[end];
  byId("coverage").textContent = names[0] + " to " + names[end] + " · " + boards.length + " NHS boards";

  const latest = rate(series.national[end]);
  const before = rate(series.national[keyDate]);
  const finding = make("strong", percentage(latest) + " of visits were completed within four hours");
  byId("intro").replaceChildren(
    "Across Scotland, ", finding, " in " + names[end] + ", compared with " +
    percentage(before) + " in " + names[keyDate] + ". Explore the national trend and compare NHS boards.",
  );
  byId("method-calculation").textContent =
    "Source: Public Health Scotland, Telling Scotland’s Health Story, A&E Level 1 Activity. " +
    "Includes emergency departments and minor injuries units (Types 1 and 3), using the source’s All attendance " +
    "category. The rate is the sum of visits completed within four hours divided by the sum of attendances. " +
    "A visit ends with admission, discharge or transfer. Scotland totals are the sum of the 14 NHS boards.";
  byId("study-notes").textContent =
    "The competition snapshot ends in June 2026 and may differ from later revisions. Planned activity in the " +
    "underlying series starts in December 2020. The 95% reference comes from the Scottish Government’s access standard. " +
    "One May 2025 Western Isles record was excluded from both counts because it reported 96 completions within " +
    "four hours from 69 visits. The adjustment affects the Western Isles and Scotland series for that month.";

  function setMonth(month) {
    const next = Math.max(0, Math.min(end, month));
    if (state.month === next) return;
    state.month = next;
    render();
  }

  range.addEventListener("input", () => setMonth(Number(range.value)));
  dateSelect.addEventListener("change", () => setMonth(Number(dateSelect.value)));
  byId("prev").addEventListener("click", () => setMonth(state.month - 1));
  byId("next").addEventListener("click", () => setMonth(state.month + 1));
  canvas.addEventListener("click", (event) => {
    if (axis.end <= axis.start) return;
    setMonth(Math.round((event.offsetX - axis.start) * end / (axis.end - axis.start)));
  });
  boardSelect.addEventListener("change", () => {
    state.board = boardSelect.value;
    render();
  });
  byId("metric").addEventListener("change", (event) => {
    state.metric = event.target.value;
    render();
  });
  history.addEventListener("toggle", renderHistory);
  new ResizeObserver(scheduleChart).observe(canvas);
  highContrast.addEventListener("change", scheduleChart);

  function render() {
    const month = state.month;
    const current = series[state.board][month];
    const selectedRate = rate(current);
    const sameMonthLastYear = rate(series[state.board][month - 12]);
    for (const [index, button] of quickButtons) {
      button.setAttribute("aria-pressed", String(state.board === "national" && month === index));
    }

    byId("selected-date").textContent = names[month];
    byId("selected-rate").textContent = percentage(selectedRate);
    byId("selected-count").textContent = count.format(current[0]);
    byId("selected-change").textContent = "";
    if (selectedRate !== null && sameMonthLastYear !== null) {
      const change = selectedRate - sameMonthLastYear;
      const symbol = change > 0 ? "+" : change < 0 ? "−" : "";
      byId("selected-change").textContent = symbol + points(change) + " vs " + names[month - 12];
    }
    range.value = dateSelect.value = String(month);
    range.setAttribute("aria-valuetext", names[month]);
    byId("prev").disabled = month === 0;
    byId("next").disabled = month === end;
    const note = byId("coverage-note");
    const affectsSelection = month === excludedMonth && (state.board === "national" || state.board === excluded.board);
    note.hidden = !affectsSelection;
    note.textContent = affectsSelection
      ? "Coverage adjustment: both counts exclude one inconsistent Western Isles record covering 69 visits."
      : "";

    const isRate = state.metric === "rate";
    byId("chart-label").textContent = (isRate ? "Within four hours (%)" : "Monthly attendances") + " · " + boardName(state.board);
    byId("chart-reference").textContent = isRate ? "95% Scottish Government access standard" : "";
    byId("chart-summary").textContent =
      "Selected month " + names[month] + ": " + percentage(selectedRate) + " within four hours, " +
      count.format(current[0]) + " attendances. Use the month slider to explore the series, or open the monthly values table.";

    renderBoards();
    renderHistory();
    scheduleChart();
  }

  function renderBoards() {
    const tbody = byId("board-rows");
    const month = state.month;
    const focusedBoard = tbody.contains(document.activeElement) ? document.activeElement.dataset.board : null;
    const compare = boards.map((board) => [board, series[board][month]]);
    compare.sort((a, b) => (rate(b[1]) ?? -1) - (rate(a[1]) ?? -1) || a[0].localeCompare(b[0]));
    byId("comparison-summary").textContent =
      names[month] + " · Ranked by share of visits completed within four hours. Service mix varies by board." +
      (month === excludedMonth ? " One inconsistent source record is excluded from the Western Isles and Scotland totals." : "");

    const rows = [["national", series.national[month]], ...compare].map(([board, stats]) => {
      const row = make("tr");
      if (board === "national") row.classList.add("national-row");
      if (board === state.board) row.classList.add("current-row");
      const title = make("th");
      title.scope = "row";
      const button = make("button", boardName(board), "board-button");
      button.type = "button";
      button.dataset.board = board;
      button.setAttribute("aria-pressed", String(board === state.board));
      button.addEventListener("click", () => {
        state.board = boardSelect.value = board;
        render();
      });
      title.append(button);

      const value = rate(stats);
      const rateCell = make("td", undefined, "rate-cell");
      const metric = make("span", undefined, "rate-value");
      const track = make("span", undefined, "bar-track");
      track.setAttribute("aria-hidden", "true");
      const fill = make("span", undefined, "bar-value");
      fill.style.width = (value ?? 0) + "%";
      track.append(fill);
      metric.append(track, make("span", percentage(value)));
      rateCell.append(metric);
      row.append(title, rateCell, make("td", count.format(stats[0]), "number-cell"));
      return row;
    });
    tbody.replaceChildren(...rows);
    if (focusedBoard) {
      for (const button of tbody.querySelectorAll("button")) {
        if (button.dataset.board === focusedBoard) button.focus({ preventScroll: true });
      }
    }
  }

  function renderHistory() {
    if (!history.open) return;
    const table = byId("history-rows");
    if (historyBoard !== state.board) {
      const rows = series[state.board].map((stats, i) => {
        const row = make("tr");
        const date = make("th", names[i]);
        date.scope = "row";
        row.append(date, make("td", percentage(rate(stats))), make("td", count.format(stats[0]), "number-cell"));
        return row;
      });
      table.replaceChildren(...rows.reverse());
      byId("history-caption").textContent = "Monthly results for " + boardName(state.board);
      historyBoard = state.board;
    }
    table.querySelector(".current-row")?.classList.remove("current-row");
    table.rows[end - state.month].classList.add("current-row");
  }

  function scheduleChart() {
    if (drawFrame) cancelAnimationFrame(drawFrame);
    drawFrame = requestAnimationFrame(drawChart);
  }

  function drawChart() {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (width < 80 || height < 60) return;
    const scale = devicePixelRatio || 1;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(scale, scale);

    const isRate = state.metric === "rate";
    const values = series[state.board].map((pair) => isRate ? rate(pair) : pair[0]);
    const volumeStep = Math.max(1, Math.ceil(Math.max(...values) / 4000)) * 1000;
    const maximum = isRate ? 100 : volumeStep * 4;
    const xLeft = isRate ? 42 : 50;
    const xRight = width - 16;
    const yTop = 10;
    const yBottom = height - 29;
    axis = { start: xLeft, end: xRight };
    const x = (i) => xLeft + i * (xRight - xLeft) / end;
    const y = (value) => yBottom - value * (yBottom - yTop) / maximum;
    const colours = highContrast.matches
      ? { ink: "CanvasText", grid: "GrayText", trace: "LinkText", target: "LinkText", bright: "CanvasText" }
      : { ink: "#c3b8d1", grid: "#41334e", trace: "#c1a5ff", target: "#e7c884", bright: "#fff2ff" };

    function line(x1, y1, x2, y2, colour, pattern = []) {
      ctx.strokeStyle = colour;
      ctx.setLineDash(pattern);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.font = "11px Segoe UI, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "right";
    ctx.fillStyle = colours.ink;
    for (let i = 0; i <= 4; i += 1) {
      const value = maximum * i / 4;
      line(xLeft, y(value), xRight, y(value), colours.grid);
      ctx.fillText(isRate ? value + "%" : (value ? (value / 1000) + "k" : "0"), xLeft - 8, y(value));
    }

    const ticks = width >= 570 ? [0, 54, 102, 150, 198, end] : [0, 102, end];
    ctx.textAlign = "center";
    for (const i of ticks) ctx.fillText(months[i].slice(0, 4), x(i), height - 12);
    if (isRate) line(xLeft, y(95), xRight, y(95), colours.target, [5, 5]);

    ctx.lineJoin = "round";
    ctx.lineWidth = 2.3;
    ctx.strokeStyle = colours.trace;
    const path = new Path2D();
    for (let i = 0; i < values.length; i += 1) {
      if (values[i] === null) continue;
      if (i === 0 || values[i - 1] === null) path.moveTo(x(i), y(values[i]));
      else path.lineTo(x(i), y(values[i]));
    }
    ctx.stroke(path);

    const selectedX = x(state.month);
    ctx.lineWidth = 1;
    line(selectedX, yTop, selectedX, yBottom, colours.bright, [3, 5]);
    if (values[state.month] !== null) {
      ctx.fillStyle = colours.bright;
      ctx.beginPath();
      ctx.arc(selectedX, y(values[state.month]), 4.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  render();
}
