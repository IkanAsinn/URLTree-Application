'use strict';

(() => {
  // Count link clicks without delaying navigation.
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a.link[data-id]');
    if (!a) return;
    const url = `/api/click/${encodeURIComponent(a.dataset.id)}`;
    if (!navigator.sendBeacon?.(url)) {
      fetch(url, { method: 'POST', keepalive: true }).catch(() => {});
    }
  });

  const toast = document.querySelector('.toast');
  let toastTimer;
  const showToast = (msg) => {
    toast.textContent = msg;
    toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('show'), 2000);
  };

  document.querySelector('.share')?.addEventListener('click', async () => {
    const data = { title: document.title, url: location.href };
    if (navigator.share) {
      try {
        await navigator.share(data);
      } catch {
        /* dismissed */
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(location.href);
      showToast('Link copied');
    } catch {
      showToast(location.href);
    }
  });
})();
