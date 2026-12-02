import "@testing-library/jest-dom/vitest";

// jsdom has no matchMedia; components read media queries (e.g. reduced motion).
// Tests that need a match stub `window.matchMedia` themselves.
if (!window.matchMedia) {
  window.matchMedia = (query: string) =>
    ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }) as MediaQueryList;
}
