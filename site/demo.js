import { openingHours, validate } from "biz-hours";
import { openStatus, statusText } from "biz-hours/status";

const $ = (id) => document.getElementById(id);
const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
const NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const START = { wed: "17:00-23:00", thu: "17:00-23:00", fri: "17:00-01:00", sat: "18:00-02:00" };
const SOON = { closingSoon: { minutes: 30 } };
const MIN = 60_000;
const DAY = 86_400_000;

let zone = "Europe/Stockholm";
let def; // the schedule on the page, always a valid one
let hours;
let at; // the moment the clock shows
let live = false; // whether the clock follows the real time
let week; // the eight midnights around the week shown
let tab = "html";

/** The date and time on the wall of the place. */
function wall(ms) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone,
    hourCycle: "h23",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
  }).formatToParts(ms);
  const get = (type) => Number(parts.find((part) => part.type === type).value);
  const date = Date.UTC(get("year"), get("month") - 1, get("day"));
  return {
    date,
    minutes: get("hour") * 60 + get("minute"),
    day: (new Date(date).getUTCDay() + 6) % 7,
  };
}

/** The moment at which the wall of the place shows this date and time. */
function moment(date, minutes = 0) {
  const target = date + minutes * MIN;
  let ms = target;
  for (let i = 0; i < 3; i += 1) {
    const shown = wall(ms);
    ms += target - (shown.date + shown.minutes * MIN);
  }
  return ms;
}

function setWeek() {
  const { date, day } = wall(at);
  week = Array.from({ length: 8 }, (_, i) => moment(date + (i - day) * DAY));
}

const ranges = (text) =>
  text
    .split(",")
    .map((part) => part.trim().replace(/\s*[-–]\s*/, "-"))
    .filter(Boolean);

/** Reads the form; shows what is wrong, and returns the schedule only when nothing is. */
function read() {
  const next = { timeZone: $("zone").value, week: {} };
  for (const day of DAYS) {
    const list = ranges($(`in-${day}`).value);
    if (list.length) next.week[day] = list;
  }
  if ($("holiday").value) next.exceptions = { [$("holiday").value]: [] };
  const issues = validate(next);
  for (const day of DAYS) {
    const issue = issues.find(({ path }) => path.startsWith(`week.${day}`));
    $(`err-${day}`).textContent = issue
      ? `Not a time range: ${issue.message}. Write it like 09:00-18:00.`
      : "";
    $(`in-${day}`).setAttribute("aria-invalid", String(Boolean(issue)));
  }
  return issues.length ? null : next;
}

/** What a site would say that reads only the hours of the day it is. */
function onlyToday() {
  const { day, minutes } = wall(at);
  const clock = (text) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3, 5));
  return (def.week[DAYS[day]] ?? []).some((range) => {
    const [from, to] = range.split("-").map(clock);
    return minutes >= from && minutes < (to <= from ? 1440 : to);
  });
}

const SKY = [
  [0, [11, 15, 51], [62, 24, 78]],
  [5, [22, 24, 74], [104, 44, 92]],
  [7, [46, 60, 128], [160, 76, 88]],
  [10, [28, 82, 148], [54, 112, 170]],
  [16, [30, 80, 146], [60, 108, 162]],
  [19, [58, 42, 110], [172, 74, 58]],
  [21.5, [20, 19, 65], [90, 30, 80]],
  [24, [11, 15, 51], [62, 24, 78]],
];
function sky(hour) {
  const i = SKY.findIndex(([h]) => h > hour);
  const [a, b] = [SKY[i - 1], SKY[i]];
  const k = (hour - a[0]) / (b[0] - a[0]);
  const mix = (n) => `rgb(${a[n].map((v, j) => Math.round(v + (b[n][j] - v) * k))})`;
  $("street").style.setProperty("--top", mix(1));
  $("street").style.setProperty("--low", mix(2));
}

function drawWeek() {
  const [from, to] = [week[0], week[7]];
  const place = (ms) => ((ms - from) / (to - from)) * 100;
  $("days").innerHTML = NAMES.map((name) => `<span>${name.slice(0, 3)}</span>`).join("");
  const bars = [];
  let cursor = from;
  let open = hours.isOpen(from);
  while (cursor < to) {
    const change = hours.nextChange(cursor);
    const end = Math.min(change ? change.at : to, to);
    if (open)
      bars.push(`<i style="left:${place(cursor)}%;width:${place(end) - place(cursor)}%"></i>`);
    open = !open;
    cursor = end;
  }
  $("bars").innerHTML = bars.join("");
}

function draw() {
  const status = openStatus(hours, { at, ...SOON });
  const { day, minutes, date } = wall(at);
  const label = statusText(status);
  const time = `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
  const when = `${NAMES[day]} ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", timeZone: "UTC" }).format(date)}, ${time}`;
  $("when").textContent = live ? `${when}, right now` : when;
  $("status").textContent = label;
  $("sign").classList.toggle("lit", status.isOpen);
  $("naive").textContent =
    status.isOpen && !onlyToday()
      ? `A site that only reads ${NAMES[day]}’s hours says closed. ${NAMES[(day + 6) % 7]}’s hours are not over yet.`
      : "";
  sky(minutes / 60);
  $("clock").value = Math.round((at - week[0]) / MIN);
  $("clock").setAttribute("aria-valuetext", `${when}. ${label}`);
}

function go(ms, isLive = false) {
  at = ms;
  live = isLive;
  if (!week || at < week[0] || at >= week[7]) {
    setWeek();
    $("clock").max = Math.round((week[7] - week[0]) / MIN) - 1;
    drawWeek();
  }
  draw();
}

/** Where each link goes, looked up in the hours on the page; `null` when they have no such moment. */
const JUMPS = {
  now: () => Date.now(),
  late: () => {
    for (let day = 6; day > 0; day -= 1)
      if (hours.isOpen(week[day] - MIN) && hours.isOpen(week[day])) {
        const end = hours.nextChange(week[day]);
        return week[day] + Math.min(60, end ? (end.at - week[day]) / MIN / 2 : 60) * MIN;
      }
    return null;
  },
  soon: () => {
    let change = hours.nextChange(week[0]);
    while (change && change.type !== "closes") change = hours.nextChange(change.at);
    return change ? change.at - 15 * MIN : null;
  },
  closed: () => {
    for (let day = 0; day < 7; day += 1) {
      const next = hours.nextChange(week[day]);
      if (!hours.isOpen(week[day]) && (!next || next.at >= week[day + 1]))
        return week[day] + 12 * 60 * MIN;
    }
    return null;
  },
};

const json = () => {
  const lines = Object.entries(def.week).map(
    ([day, list]) => `    "${day}": ${JSON.stringify(list).replaceAll('","', '", "')}`,
  );
  const dates = def.exceptions
    ? `,\n  "exceptions": { "${Object.keys(def.exceptions)[0]}": [] }`
    : "";
  return `{\n  "timeZone": "${def.timeZone}",\n  "week": {\n${lines.join(",\n")}\n  }${dates}\n}`;
};
const SCRIPT =
  '<script src="https://cdn.jsdelivr.net/npm/biz-hours@0.4/dist/open-status.js"><\/script>';
const plainHours = () =>
  `Opening hours: ${DAYS.flatMap((day, i) => (def.week[day] ? [`${NAMES[i].slice(0, 3)} ${def.week[day].join(", ").replaceAll("-", "–")}`] : [])).join("; ") || "closed"}`;
const htmlTag = () =>
  `<open-status closing-soon="30" hours='${json()}'>\n  ${plainHours()}\n</open-status>`;
const CODE = {
  html: [
    "Paste this where the status should be. Your plain hours inside the tag show until the script has loaded.",
    () => `${SCRIPT}\n\n${htmlTag()}`,
  ],
  wordpress: [
    "Paste this in a Custom HTML block. You need to be an administrator or editor; for authors WordPress removes the tag.",
    () => `${SCRIPT}\n\n${htmlTag()}`,
  ],
  react: [
    "Run npm install biz-hours first. Works with server rendering. For TypeScript, see the guide linked below.",
    () =>
      `"use client";\nimport "biz-hours/element";\n\nconst hours = JSON.stringify(${json()});\n\nexport function ShopStatus() {\n  return (\n    <open-status hours={hours} closing-soon="30" suppressHydrationWarning>\n      ${plainHours()}\n    </open-status>\n  );\n}`,
  ],
  vue: [
    "Run npm install biz-hours first, and tell Vue that open-status is a custom element. The guide linked below shows how.",
    () =>
      `<script setup>\nimport "biz-hours/element";\n\nconst hours = JSON.stringify(${json()});\n<\/script>\n\n<template>\n  <open-status :hours="hours" closing-soon="30">\n    ${plainHours()}\n  </open-status>\n</template>`,
  ],
};

function drawCode() {
  $("note").textContent = CODE[tab][0];
  $("code").textContent = CODE[tab][1]();
  $("live").textContent = plainHours();
  $("live").setAttribute("closing-soon", "30");
  $("live").setAttribute("hours", JSON.stringify(def));
}

function drawMore() {
  const now = new Date();
  const show = (date) =>
    date
      ? new Intl.DateTimeFormat("en-GB", {
          weekday: "long",
          day: "numeric",
          month: "long",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: zone,
        }).format(date)
      : "Not within a year";
  const next = hours.nextChange(now);
  const items = [
    [
      "When does this change?",
      next ? `${next.type === "opens" ? "Opens" : "Closes"} ${show(next.at)}` : "It does not",
      "hours.nextChange()",
    ],
    [
      "When is a job of 4 open hours done?",
      show(hours.add(now, { hours: 4 })),
      "hours.add(now, { hours: 4 })",
    ],
    [
      "What is 3 working days from now?",
      show(hours.add(now, { days: 3 })),
      "hours.add(now, { days: 3 })",
    ],
  ];
  $("more").innerHTML = items
    .map(([q, a, code]) => `<div><dt>${q}</dt><dd>${a}<code>${code}</code></dd></div>`)
    .join("");
}

function update() {
  const next = read();
  if (!next) return;
  const before = def && wall(at);
  def = next;
  zone = def.timeZone;
  hours = openingHours(def);
  // Another zone: the clock keeps showing the same time on the wall.
  if (before && !live) at = moment(before.date, before.minutes);
  if (at !== undefined) {
    week = undefined;
    go(at, live);
  }
  drawCode();
  drawMore();
}

$("rows").innerHTML = DAYS.map(
  (day, i) =>
    `<div class="row"><label for="in-${day}">${NAMES[i]}</label><input id="in-${day}" value="${START[day] ?? ""}" placeholder="Closed" spellcheck="false" aria-describedby="err-${day}"><p id="err-${day}"></p></div>`,
).join("");
const zones = Intl.supportedValuesOf?.("timeZone") ?? [zone, "UTC"];
$("zone").innerHTML = zones
  .map((name) => `<option${name === zone ? " selected" : ""}>${name}</option>`)
  .join("");

$("form").addEventListener("input", (event) => {
  update();
  const date = $("holiday").value;
  if (event.target.id === "holiday" && date && def.exceptions)
    go(moment(Date.parse(date), 19 * 60));
});
$("form").addEventListener("submit", (event) => event.preventDefault());
$("clock").addEventListener("input", (event) => go(week[0] + Number(event.target.value) * MIN));
$("jumps").addEventListener("click", ({ target }) => {
  const kind = target.dataset?.go;
  const ms = kind && JUMPS[kind]();
  if (ms) go(ms, kind === "now");
  else if (kind) $("naive").textContent = "These hours have no such moment this week.";
});
$("tabs").addEventListener("click", ({ target }) => {
  if (!target.dataset.tab) return;
  tab = target.dataset.tab;
  for (const button of $("tabs").children)
    button.setAttribute("aria-pressed", String(button === target));
  drawCode();
});
$("copy").addEventListener("click", async () => {
  let done = "Copied";
  try {
    await navigator.clipboard.writeText($("code").textContent);
  } catch {
    getSelection().selectAllChildren($("code"));
    done = "Selected, now copy";
  }
  $("copy").textContent = done;
  setTimeout(() => {
    $("copy").textContent = "Copy code";
  }, 2000);
});
setInterval(() => {
  if (live) go(Date.now(), true);
}, 5000);

// Opens on the night of the story: 01:00 on the Sunday of this week.
at = Date.now();
update();
go(week[6] + 60 * MIN);
