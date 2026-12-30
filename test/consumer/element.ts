// A consumer project that uses the tag. Its declarations bring in the DOM lib by themselves.
import type { ScheduleDefinition } from "biz-hours";
import type { OpenStatusElement } from "biz-hours/element";

export const tagHours = (tag: OpenStatusElement, hours: ScheduleDefinition): void => {
  tag.hours = hours;
};

export const tagText = (tag: OpenStatusElement, json: string): string | null => {
  tag.hours = json;
  return tag.label;
};

document.addEventListener("statuschange", (event) => {
  const { status, label } = event.detail;
  console.log(status.state, label);
});

export const tagLabel = (tag: OpenStatusElement, show: (label: string) => void): void => {
  tag.addEventListener("statuschange", (event) => show(event.detail.label));
};

export const windowLabel = (show: (label: string) => void): void => {
  window.addEventListener("statuschange", (event) => show(event.detail.label));
};
