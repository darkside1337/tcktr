// Runs during HTML parsing before the body paints. A plain React script
// element is avoided because React 19 warns and drops it when the root layout
// remounts for a nested not-found boundary; raw markup parsed by the browser
// still executes once on the initial document.
const BOOT_SCRIPT = `
(function () {
  var root = document.documentElement;
  var theme = "dark";
  try {
    var stored = window.localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") theme = stored;
  } catch (error) {}
  root.classList.remove("light", "dark");
  root.classList.add(theme);
  root.style.colorScheme = theme;

  function flushStreamedBoundaries() {
    if (
      typeof window.$RV === "function" &&
      Array.isArray(window.$RB) &&
      window.$RB.length > 0
    ) {
      window.$RV(window.$RB);
    }
  }

  try {
    Object.defineProperty(window, "$RC", {
      configurable: true,
      set: function (original) {
        Object.defineProperty(window, "$RC", {
          configurable: true,
          writable: true,
          value: function (boundary, segment) {
            original(boundary, segment);
            flushStreamedBoundaries();
          },
        });
      },
    });
  } catch (error) {}

  flushStreamedBoundaries();
})();
`;

export function BootScript() {
  return (
    <div
      hidden
      aria-hidden="true"
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: `<script>${BOOT_SCRIPT}</script>` }}
    />
  );
}
