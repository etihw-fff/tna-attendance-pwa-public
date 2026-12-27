// The static launcher stays in the same document for the entire PWA session.
// Fetch the client stylesheet and bundle without fetching or navigating to '/'.
(() => {
  if (window.location.pathname !== '/launch.html') return;

  const fail = (reason) => {
    console.error('[tna-standalone-boot] Client startup failed', reason);
    document.documentElement.setAttribute(
      'data-tna-launch-error',
      reason instanceof Error ? reason.message : String(reason || 'unknown'),
    );
    const status = document.querySelector('.tna-boot-text');
    if (status)
      status.textContent = '起動できませんでした。再読み込みしてください';
    const spinner = document.querySelector('.tna-boot-spinner');
    if (spinner) spinner.style.display = 'none';
  };

  const start = () => {
    const stylesheet = document.createElement('link');
    stylesheet.rel = 'stylesheet';
    stylesheet.href = '/standalone/app.css';
    stylesheet.onload = () => {
      import('/standalone/app.js').catch((error) => fail(error));
    };
    stylesheet.onerror = () =>
      fail(new Error('Unable to load /standalone/app.css'));
    document.head.appendChild(stylesheet);
  };

  // The previous Next.js document loaded the same fonts when idle. Preserve
  // that behavior without delaying first paint or the standalone client.
  const loadFonts = () => {
    if (document.querySelector('link[data-tna-fonts="true"]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href =
      'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&family=Zen+Kaku+Gothic+New:wght@400;500;700&display=swap';
    link.setAttribute('data-tna-fonts', 'true');
    document.head.appendChild(link);
  };

  if ('requestIdleCallback' in window)
    window.requestIdleCallback(loadFonts, { timeout: 1200 });
  else window.setTimeout(loadFonts, 120);

  // Yield to first paint before loading the full client application.
  if (typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(start);
  } else {
    start();
  }
})();
