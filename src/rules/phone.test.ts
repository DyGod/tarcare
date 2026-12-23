import { expect, test } from "vitest";
import { phoneOf } from "./phone.ts";

test.each([
  ["09564573024", false, "0956 457 3024", "+639564573024"],
  ["(075) 522-7630", false, "(075) 522 7630", "+63755227630"],
  ["(82) 2951007 loc 202/2281879", false, "(082) 295 1007", "+63822951007"],
  ["8961-3229", true, "(02) 8961 3229", "+63289613229"],
  ["8731-1631 TO 33", true, "(02) 8731 1631", "+63287311631"],
  ["824-9434 / 8873-0557", true, "(02) 8873 0557", "+63288730557"],
])("reads %s", (raw, metroManila, show, dial) => {
  expect(phoneOf(raw, metroManila)).toEqual({ show, dial });
});

test.each([
  ["", false],
  ["419-0160", false],
  ["824-9434", true],
  ["8961-3229", false],
])("does not guess the missing digits of '%s'", (raw, metroManila) => {
  expect(phoneOf(raw, metroManila)).toBeNull();
});
