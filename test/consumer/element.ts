// A consumer project that uses the tag. Its declarations bring in the DOM lib by themselves.
import type { ScheduleDefinition } from "biz-hours";
import type { OpenStatusElement } from "biz-hours/element";

export const tagHours = (tag: OpenStatusElement, hours: ScheduleDefinition): void => {
  tag.hours = hours;
};
