export interface Hmo {
  id: string;
  name: string;
  // One of the 8 with its own button.
  main?: true;
}

// The HMOs a person can pick, in the order that every page shows them. The owner chose that of the main
// ones on 29 December 2026, by how well people can find us for each on Google. The others go from A to Z.
// A network that only passes claims on, such as MediLink, is left out, because a member's card names the
// HMO itself.
export const HMOS: Hmo[] = [
  { id: "icare", name: "iCare", main: true },
  { id: "maxicare", name: "Maxicare", main: true },
  { id: "intellicare", name: "Intellicare", main: true },
  { id: "medicard", name: "MediCard", main: true },
  { id: "cocolife", name: "Cocolife", main: true },
  { id: "valucare", name: "ValuCare", main: true },
  { id: "philcare", name: "PhilCare", main: true },
  { id: "etiqa", name: "Etiqa", main: true },
  { id: "coop-health", name: "1CoopHealth" },
  { id: "amaphil", name: "AMAPHIL" },
  { id: "asiancare", name: "AsianCare" },
  { id: "avega", name: "Avega" },
  { id: "benlife", name: "BenLife" },
  { id: "carehealth-plus", name: "CareHealth Plus" },
  { id: "carewell", name: "Carewell" },
  { id: "caritas", name: "Caritas Health Shield" },
  { id: "dynamic-care", name: "Dynamic Care" },
  { id: "eastwest", name: "EastWest Healthcare" },
  { id: "flexicare", name: "Flexicare" },
  { id: "forticare", name: "Forticare" },
  { id: "fortune", name: "Fortune Medicare" },
  { id: "generali", name: "Generali" },
  { id: "getwell", name: "Getwell" },
  { id: "health-bridge", name: "Health Bridge" },
  { id: "hmi", name: "Health Maintenance, Inc." },
  { id: "hppi", name: "Health Plan Philippines" },
  { id: "ims", name: "IMS Wellth Care" },
  { id: "kaiser", name: "Kaiser" },
  { id: "lacson", name: "Lacson & Lacson" },
  { id: "life-and-health", name: "Life & Health HMP" },
  { id: "medasia", name: "MedAsia" },
  { id: "medicare-plus", name: "Medicare Plus" },
  { id: "medocare", name: "MEDOCare" },
  { id: "metrocare", name: "Metrocare" },
  { id: "mi-healthcare", name: "MI Healthcare" },
  { id: "optimum", name: "Optimum" },
  { id: "pacific-cross", name: "Pacific Cross" },
  { id: "philbritish", name: "PhilBritish" },
  { id: "sunlife-grepa", name: "Sun Life Grepa" },
  { id: "wellcare", name: "WellCare" },
];

// Takes anything, because an id also comes from a request, a file or an old visit.
export const hmoOf = (id: unknown): Hmo | null => HMOS.find((hmo) => hmo.id === id) ?? null;

// The choice of someone without an HMO, who wants every hospital near them. It is not one of the HMOs,
// because no hospital lists it.
export const NO_HMO: Hmo = { id: "none", name: "No HMO" };
// The HMO whose hospitals someone wants. Null when they have none, or want only the nearest ER.
export const memberOf = (choice: Hmo | null) => (choice === NO_HMO ? null : choice);
// The card we drew for it, in HmoCards.astro. Only the main ones have their own.
export const cardOf = (hmo: Hmo | null) =>
  `#card-${hmo?.main || hmo === NO_HMO ? hmo.id : "other"}`;
export const choiceOf = (id: unknown): Hmo | null => (id === NO_HMO.id ? NO_HMO : hmoOf(id));
