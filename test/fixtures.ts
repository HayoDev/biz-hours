// test/fixtures.ts
import type { ScheduleDefinition } from "../src/types";

export const STOCKHOLM = "Europe/Stockholm";
export const SHOP = {
  timeZone: STOCKHOLM,
  week: { mon: ["09:00-18:00"], fri: ["09:00-12:00", "13:00-18:00"], sat: ["18:00-02:00"] },
  exceptions: { "2027-12-24": ["09:00-13:00"], "2027-12-25": [], "2027-07-12/2027-07-25": [] },
} satisfies ScheduleDefinition;
export const ms = (iso: string): number => Date.parse(iso); // iso carries an offset or Z

const SPRING = ["09:00-21:00"] as const;
const WINTER = ["10:00-18:00"] as const;
export const SEASON = "2027-04-01/2027-06-30";
export const SEASONAL = {
  timeZone: STOCKHOLM,
  week: { mon: WINTER, tue: WINTER, wed: WINTER, thu: WINTER, fri: WINTER, sat: ["10:00-16:00"] },
  exceptions: {
    [SEASON]: {
      mon: SPRING,
      tue: SPRING,
      wed: SPRING,
      thu: SPRING,
      fri: SPRING,
      sat: ["09:00-18:00"],
      sun: ["10:00-18:00"],
    },
    "2027-05-13/2027-05-16": [], // a closure nested inside the season (Thursday to Sunday)
    "2027-05-17": ["12:00-16:00"], // one special Monday inside the season
  },
} satisfies ScheduleDefinition;

const DAYTIME = ["09:00-18:00"] as const;
/** The shop of the live-status tests; 2027-01-04 is a Monday, at +01:00 there. */
export const bikeShopDef = {
  timeZone: STOCKHOLM,
  week: {
    mon: DAYTIME,
    tue: DAYTIME,
    wed: DAYTIME,
    thu: DAYTIME,
    fri: DAYTIME,
    sat: ["10:00-14:00"],
  },
} satisfies ScheduleDefinition;

/** The same schedule as JSON text, for the `<open-status>` tag. */
export const bikeShopJson = JSON.stringify(bikeShopDef);
