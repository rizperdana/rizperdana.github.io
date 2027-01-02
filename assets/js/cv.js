(() => {
  const URL_ = 'https://rizperdana.github.io/cv.html';
  const TITLE = 'Rizki Perdana — CV';
  const BIO = 'Rizki Perdana — Senior Software Engineer · Forward Deployed · DevOps · Full Stack.';

  const pop = document.getElementById('share-popover');
  const btn = document.getElementById('share-btn');

  const closePop = () => {
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  };
  const openPop = () => {
    if (!pop) return;
    pop.hidden = false;
    if (btn) btn.setAttribute('aria-expanded', 'true');
  };

  const doShare = async (shift) => {
    if (!pop) return;
    if (navigator.share && !shift) {
      try {
        await navigator.share({ title: TITLE, text: BIO, url: URL_ });
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') return;
      }
    }
    pop.hidden ? openPop() : closePop();
  };

  if (btn) btn.addEventListener('click', (e) => doShare(e.shiftKey));

  document.addEventListener('click', (e) => {
    if (e.target.closest('#share-btn')) return;
    const t = e.target.closest('[data-action]');
    if (!t) {
      if (pop && !pop.hidden && !e.target.closest('#share-popover')) closePop();
      return;
    }
    const a = t.dataset.action;
    if (a === 'print') {
      closePop();
      // Print only as a fallback when the PDF module is not on the page at all.
      if (window.rpDownloadCvPdf) window.rpDownloadCvPdf(t);
      else if (!document.querySelector('script[src*="cv-pdf.js"]')) window.print();
    } else if (a === 'copy-url') {
      rpCopy(URL_, 'CV link copied');
      closePop();
    } else if (a === 'copy-bio') {
      rpCopy(`${BIO} ${URL_}`, 'Summary copied');
      closePop();
    } else if (a === 'copy-email') {
      rpCopy(t.dataset.copy, 'Email copied');
    }
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closePop();
  });
})();
