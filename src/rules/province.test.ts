import { expect, test } from "vitest";
import { areaOf, besideOf, partOf, provinceOf } from "./province.ts";
import { slugOf } from "./words.ts";

const NCR = "NATIONAL CAPITAL REGION & RIZAL";

test.each([
  ["STA. ROSA", "LAGUNA", "REGION IV-A", "Sta. Rosa, Laguna"],
  ["PASIG CITY", "PASIG CITY", NCR, "Pasig City, Metro Manila"],
  ["ERMITA, MANILA", "CITY OF MANILA", NCR, "Ermita, Manila, Metro Manila"],
  ["ANTIPOLO", "PROVINCE OF RIZAL", NCR, "Antipolo, Rizal"],
  ["BARILI", "CEBU PROVINCE", "REGION VII", "Barili, Cebu"],
  ["CEBU CITY", "CEBU CITY", "REGION VII", "Cebu City"],
  ["JANIUAY", "ILOILO PROVINCE", "REGION VI", "Janiuay, Iloilo"],
  ["BONTOC", "MOUNTAIN PROVINCE", "CORDILLERA", "Bontoc, Mountain Province"],
])("says where a hospital in %s is", (town, province, region, area) => {
  expect(areaOf({ town, province, region })).toBe(area);
});

test("a city in no province has a page of its own, and Metro Manila has one for all its cities", () => {
  const slug = (province: string, region: string) => slugOf(provinceOf({ province, region }));
  expect(slug("CEBU CITY", "REGION VII")).toBe("cebu-city");
  expect(slug("CEBU PROVINCE", "REGION VII")).toBe("cebu");
  expect(slug("PARAÑAQUE CITY", NCR)).toBe("metro-manila");
  expect(slug("PROVINCE OF RIZAL", NCR)).toBe("rizal");
});

test("a city in no province and the province around it lead to each other", () => {
  expect(besideOf("Mandaue City")).toEqual(["Cebu"]);
  expect(besideOf("Cebu")).toEqual(["Cebu City", "Lapu-Lapu City", "Mandaue City"]);
  expect(besideOf("Metro Manila")).toEqual([]);
});

test.each([
  ["REGION V", "Luzon"],
  ["REGION IV-B", "Luzon"],
  [NCR, "Luzon"],
  ["REGION VI", "Visayas"],
  ["REGION VII", "Visayas"],
  ["REGION IX", "Mindanao"],
  ["REGION XI", "Mindanao"],
  ["BANGSAMORO AUTONOMOUS REGION OF MUSLIM MINDANAO", "Mindanao"],
])("%s is in %s", (region, part) => {
  expect(partOf({ region })).toBe(part);
});
