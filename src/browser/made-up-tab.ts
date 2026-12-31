interface Entry {
  state: unknown;
  url: URL;
}

// A tab for the tests, which keeps its history as a browser does. `popped` runs after Back and Forward.
export function madeUpTab(address: string, popped: () => void) {
  const at = (path: string) => new URL(path, "https://tarcare.com");
  const kept: Entry[] = [{ state: null, url: at(address) }];
  let index = 0;
  let scrollRestoration: ScrollRestoration = "auto";
  const here = () => {
    const entry = kept[index];
    if (!entry) throw new Error("Left the site.");
    return entry;
  };
  const entryOf = (state: unknown, path: string | URL | null | undefined) => ({
    state: structuredClone(state),
    url: new URL(path ?? "", here().url),
  });
  const push = (entry: Entry) => {
    kept.splice(index + 1);
    index = kept.push(entry) - 1;
  };
  const go = (by = 0) => {
    index += by;
    here();
    popped();
  };
  const later = (by?: number) => {
    // A browser goes later, and tells the page once it is there.
    setTimeout(() => {
      go(by);
    });
  };
  return {
    history: {
      get scrollRestoration() {
        return scrollRestoration;
      },
      set scrollRestoration(how) {
        scrollRestoration = how;
      },
      get state(): unknown {
        return here().state;
      },
      pushState: (state: unknown, _: string, path?: string | URL | null) => {
        push(entryOf(state, path));
      },
      replaceState: (state: unknown, _: string, path?: string | URL | null) => {
        kept[index] = entryOf(state, path);
      },
      go: later,
      back: () => {
        later(-1);
      },
    },
    location: {
      get pathname() {
        return here().url.pathname;
      },
      get hash() {
        return here().url.hash;
      },
      get search() {
        return here().url.search;
      },
    },
    get length() {
      return kept.length;
    },
    get address() {
      const { pathname, hash } = here().url;
      return pathname + hash;
    },
    // Safari can leave the state out, and so can an older version of the page.
    leave: (state: unknown) => {
      here().state = state;
    },
    go,
    // Someone changes the address of this tab by hand.
    type: (typed: string) => {
      push({ state: null, url: at(typed) });
      popped();
    },
  };
}
