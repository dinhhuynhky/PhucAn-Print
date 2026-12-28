// Height covered by the on-screen keyboard, as --kb and html[data-kb]. iOS and
// Android keep fixed boxes behind the keyboard, so dialogs shrink by this much.
export function trackKeyboard() {
  const v = window.visualViewport;
  if (!v) return;
  const root = document.documentElement;
  const set = () => {
    const covered = v.scale > 1.05 ? 0 : Math.round(innerHeight - v.height);
    const kb = covered > 120 ? covered : 0; // less is a browser bar
    root.style.setProperty('--kb', `${kb}px`);
    root.toggleAttribute('data-kb', kb > 0);
  };
  v.addEventListener('resize', set);
  set();
}
