/** Shared line icons. Each icon inherits the foreground of its control. */
const paths = {
  trophy: "M6 3h12v5c0 5-3 8-6 8S6 13 6 8ZM6 5H2q0 7 6 7M18 5h4q0 7-6 7M12 16v5m-5 0h10",
  lock: "M5 10h14v11H5ZM8 10V7a4 4 0 1 1 8 0v3m-4 5v2",
  volume: "M3 9h4l5-4v14l-5-4H3ZM16 8q4 4 0 8m3-11q7 7 0 14",
  music: "M9 17V5l12-2v12 M9 9l12-2 M9 17a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0 M21 15a3.5 2.8 0 1 1-7 0 3.5 2.8 0 1 1 7 0",
  book: "M12 6Q8 3 2 5v15q6-2 10 1 4-3 10-1V5q-6-2-10 1v15",
  stairs: "M2 20h5v-5h5v-5h5V5h5M3 10l7-7m-6 0h6v6",
  wave: "M2 10v4m4-8v12m4-16v20m4-16v12m4-10v8m4-6v4",
  mic: "M9 5a3 3 0 0 1 6 0v7a3 3 0 0 1-6 0ZM5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-3 0h6",
  ear: "M4 10a8 8 0 0 1 16 0c0 5-5 5-5 8a4.5 4.5 0 0 1-9 0M16 10a4 4 0 0 0-8 0c0 3 4 2 3 5",
  tempo: "M3 21h18L15 3H9L3 21ZM12 17l8-12m-13 12h10M11 7h2",
  settings: "M9.5 3l.6-1h3.8l1 3 2 .9 3-.8 2 3.5-2.2 2.3v2.2l2.2 2.3-2 3.5-3-.8-2 .9-1 3h-3.8l-1-3-2-.9-3 .8-2-3.5 2.2-2.3v-2.2L2.1 8.6l2-3.5 3 .8 2-.9Z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0",
  headset: "M3 16v-4a9 9 0 0 1 18 0v4M3 14a2 2 0 0 1 2-2h2v9H5a2 2 0 0 1-2-2Zm18 0a2 2 0 0 0-2-2h-2v9h2a2 2 0 0 0 2-2Z",
  left: "M15 5l-7 7 7 7",
  right: "M9 5l7 7-7 7",
  down: "M5 9l7 7 7-7",
  play: "M6 4Q6 2 8 3l13 8q1 1 0 2L8 21Q6 22 6 20Z",
  full: "M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5",
  upload: "M12 16V3m-5 5 5-5 5 5M3 15v4a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-4",
  flame: "M13 2C14 9 5 9 8 15c-2-1-3-2-3-4-5 12 13 16 15 5 1-5-3-7-3-7 0 2-1 3-2 3 2-4 0-8-2-10Z",
  star: "M12 2l3 6.5 7 .9-5.2 5 .9 7-5.7-3.3-6 3.3 1-7-5-5 7-.9Z",
  flag: "M5 22V4c5-5 9 5 16 0v11c-8 5-10-5-16 0",
  check: "M4 12l5 5L20 6",
  target: "M21.5 12a9.5 9.5 0 1 1-9.5-9.5M17 12a5 5 0 1 1-5-5m0 5 9-9m-3 0v3h3",
  light: "M9 21h6m-5 2h4M8 17c0-3-4-4-4-8a8 8 0 1 1 16 0c0 4-4 5-4 8ZM12 17v-6m-2-2 2 2 2-2",
  history: "M3 10a9 9 0 1 1 2 8M3 4v6h6m3-3v6l4 2",
  minus: "M5 12h14",
  plus: "M5 12h14M12 5v14",
};

export type Icon = keyof typeof paths;
export const icon = (name: Icon): string =>
  `<svg class="icon" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="${["flame","play","star"].includes(name) ? "currentColor" : "none"}" aria-hidden="true"><path d="${paths[name]}"/></svg>`;

export function initIcons(): void {
  for (const el of document.querySelectorAll<HTMLElement>("[data-icon]")) {
    el.insertAdjacentHTML("afterbegin", icon(el.dataset.icon as Icon));
  }
}
