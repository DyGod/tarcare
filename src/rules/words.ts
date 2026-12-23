const SPELLED_OUT: Record<string, string> = {
  ST: "SAINT",
  STA: "SANTA",
  STO: "SANTO",
  DR: "DOCTOR",
  DRA: "DOCTOR",
  DOCTORS: "DOCTOR",
  HOSP: "HOSPITAL",
  MED: "MEDICAL",
  CTR: "CENTER",
  CENTRE: "CENTER",
  GEN: "GENERAL",
  MEM: "MEMORIAL",
  MEML: "MEMORIAL",
  PROV: "PROVINCIAL",
  DIST: "DISTRICT",
  MUN: "MUNICIPAL",
  NTRA: "NUESTRA",
  SRA: "SENORA",
  MT: "MOUNT",
};

/** The words as written, without accents, case or signs. */
export const writtenWords = (name: string) =>
  name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toUpperCase()
    .replace(/['’`]S\b/g, "S")
    .replace(/['’`]/g, "")
    .replace(/&/g, " AND ")
    .split(/[^A-Z0-9]+/)
    .filter(Boolean);

export const spellOut = (word: string) => SPELLED_OUT[word] ?? word;

export const words = (name: string) => writtenWords(name).map(spellOut);
