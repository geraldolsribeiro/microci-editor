import '@testing-library/jest-dom/vitest';

// Only jsdom tests get DOM stubs; node-environment tests skip them.
if (typeof Element !== 'undefined') {
  // jsdom lacks scrollIntoView; stub it so pane scroll-alignment effects run.
  Element.prototype.scrollIntoView ??= function scrollIntoView(): void {};
}

if (typeof navigator !== 'undefined' && navigator.clipboard === undefined) {
  // jsdom lacks the Clipboard API; stub it for copy-button tests.
  Object.defineProperty(navigator, 'clipboard', {
    configurable: true,
    value: {
      writeText: async (): Promise<void> => {},
    },
  });
}