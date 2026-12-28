import { HOME } from "./address.ts";
import { SUPPORT } from "./report.ts";

// Who runs the site, as the about page and the terms say it. Nobody has confirmed that it is registered, so
// nothing says or implies that it is, and the data for search engines has no legal name.
export const OPERATOR = "TarCare Inc.";

// A public file, so that its address stays the same. It is the mark of the logo, 180 pixels square.
export const LOGO = "/apple-touch-icon.png";

// What the data of two pages share, so that the start can name the one on the about page.
export const organizationId = (site: URL | undefined) =>
  new URL(`${HOME.path}#organization`, site).href;

export const organizationOf = (site: URL | undefined) => ({
  "@context": "https://schema.org",
  "@type": "Organization",
  "@id": organizationId(site),
  name: "TarCare",
  url: new URL(HOME.path, site).href,
  logo: new URL(LOGO, site).href,
  contactPoint: { "@type": "ContactPoint", contactType: "customer support", email: SUPPORT },
});
