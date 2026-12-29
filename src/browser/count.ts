// Adds 1 to a total. The request has no cookies and no address of the page, which would say which
// hospital it was. It never waits for anything, and nobody has to know when it fails.
export function count(path: "/api/tap" | "/api/opened", body: unknown) {
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    credentials: "omit",
    referrerPolicy: "no-referrer",
    // It goes on when the page is left.
    keepalive: true,
  }).catch(() => undefined);
}
