import { expect, test } from "vitest";
import { readableName } from "./names.ts";

test.each([
  ["NORTH CALOOCAN DOCTORS HOSPITAL, INC.", "North Caloocan Doctors Hospital"],
  ["PERPETUAL SUCCOUR HOSPITAL OF CEBU, INC.", "Perpetual Succour Hospital of Cebu"],
  ["TWIN CARE HOSPITAL INCORPORATED", "Twin Care Hospital"],
  ["SOFRONIO ESPAÑOLA DISTRICT HOSPITAL", "Sofronio Española District Hospital"],
  ["JUAN M. ALBERTO MEMORIAL DISTRICT HOSPITAL", "Juan M. Alberto Memorial District Hospital"],
  ["BERNARDINO GENERAL HOSPITAL II", "Bernardino General Hospital II"],
  ["UP-PHILIPPINE GENERAL HOSPITAL", "UP-Philippine General Hospital"],
  ["UPH-DR. JOSE G. TAMAYO MEDICAL CENTER", "UPH-Dr. Jose G. Tamayo Medical Center"],
  ["DOH TRC ARGAO - INFIRMARY", "DOH TRC Argao - Infirmary"],
  ["10TH STATION HOSPITAL (10TH SH)", "10th Station Hospital (10th SH)"],
  ["OUR LADY OF THE ASSUMPTION HOSPITAL OPC", "Our Lady of the Assumption Hospital OPC"],
  ["SNH BUSTOS CORPORATION", "SNH Bustos"],
  ["JULIUS K. QUIAMBAO (JKQ) MEDICAL CENTER", "Julius K. Quiambao (JKQ) Medical Center"],
  ["DR. JOSE MA. V. BORROMEO JR. HOSPITAL", "Dr. Jose Ma. V. Borromeo Jr. Hospital"],
  ["DIGOS COOPERATIVE (MCDC-MPC)", "Digos Cooperative (MCDC-MPC)"],
  ["LUCENA MMG GENERAL HOSPITAL", "Lucena MMG General Hospital"],
  ["MALITA WOMEN'S CENTER (FORMERLY: MALITA)", "Malita Women's Center (Formerly: Malita)"],
])("%s", (listed, shown) => {
  expect(readableName(listed)).toBe(shown);
});

test("leaves a name that a person wrote as it is", () => {
  expect(readableName("VisayasMed Hospital")).toBe("VisayasMed Hospital");
});
