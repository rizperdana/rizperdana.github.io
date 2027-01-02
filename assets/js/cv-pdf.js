/* Client-side CV PDF: reads the cv.html DOM, draws one A4 page with pdf-lib. No print dialog, no stored PDF. */
(() => {
  const A4 = [595.28, 841.89];
  const MM = 2.83465;
  const MARGIN_X = 10 * MM;
  const MARGIN_Y = 8 * MM;

  const SIZE = {
    h1: 17, role: 9.8, meta: 8, h2: 9.6,
    body: 8.8, jobTitle: 9.1, jobMeta: 8, jobSub: 8.4,
    proj: 8.7, projTech: 8,
  };

  const t = (el) => (el ? el.textContent.replace(/\s+/g, ' ').trim() : '');
  const qa = (s, c = document) => [...c.querySelectorAll(s)];
  const stripProto = (u) => u.replace(/^https?:\/\//, '').replace(/\/$/, '');
  const clean = (s) => s.replace(/\s*↗\s*/g, '').replace(/^Copy\s*/, '').trim();

  function extract() {
    const name = t(document.querySelector('.cid h1'));
    const role = t(document.querySelector('.croles')).replace(/\s*·\s*/g, ' — ');

    const items = qa('.ccon li').map((li) => clean(t(li.querySelector('a') || li.querySelector('.cv-phone')))).filter(Boolean);
    const email = items.find((s) => s.includes('@')) || '';
    const phone = items.find((s) => /^\+?[\d ]+$/.test(s.replace(/\s/g, ''))) || '';
    const loc = items.find((s) => /yogyakarta|indonesia/i.test(s)) || '';
    const links = items.filter((s) => /github\.com|linkedin\.com|rizperdana\.github\.io/.test(s)).map(stripProto);
    const contactLine = [phone, email, ...links, loc].filter(Boolean).join(' · ');

    const summary = t(document.querySelector('.csum'));

    const jobs = qa('.cent').map((art) => ({
      title: t(art.querySelector('.crt')),
      company: t(art.querySelector('.cco')),
      location: t(art.querySelector('.ceh .cmeta')),
      dates: t(art.querySelector('.crh .cmeta'))
        .replace(/\s*\(\d+\s*years?\)\s*$/i, '')
        .replace(/\s*-\s*/g, ' - ')
        .replace(/\b(March|April|May|June|July|August|September|October|November|December|January|February)\b/g, (m) => m.slice(0, 3)),
      bullets: qa('.cbul li', art).map(t).filter(Boolean),
    }));

    const skills = qa('.cskl').map((d) => ({ label: t(d.querySelector('h3')), value: t(d.querySelector('p')) }));

    const projects = qa('.cproj').map((p) => ({
      name: t(p.querySelector('.cph a')),
      desc: t(p.querySelector('p')),
      tech: qa('.cpt .tag', p).map(t),
    }));

    const eduSec = document.querySelector('#education');
    const insts = qa('.cedu .inst', eduSec).map(t);
    const education = {
      degree: t(eduSec.querySelector('.cedu h3')),
      school: insts[0] || '',
      location: insts[1] || '',
      years: t(eduSec.querySelector('.cedu .cmeta')).replace(/\s*-\s*/g, ' - '),
    };
    const certifications = qa('.cchips .tag', eduSec)
      .map((x) => t(x).replace(/^Certification\s*·\s*/i, ''))
      .filter(Boolean);

    const languages = qa('.clang').map((p) => {
      const txt = t(p);
      const m = txt.match(/^(.+?)\s+(Full Professional|Native or Bilingual|Professional|Native)\s*$/);
      return m ? `${m[1]} — ${m[2]}` : txt;
    }).join(' · ');

    return {
      name, role, contactLine,
      contactLine2: document.querySelector('.cid')?.dataset.cvMeta || '',
      summary, jobs, skills, projects, education, certifications, languages,
    };
  }

  function wrap(str, font, size, maxW) {
    const words = String(str).split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const w of words) {
      const t2 = cur ? cur + ' ' + w : w;
      if (font.widthOfTextAtSize(t2, size) <= maxW || !cur) cur = t2;
      else { lines.push(cur); cur = w; }
    }
    if (cur) lines.push(cur);
    return lines.length ? lines : [''];
  }

  async function build(data) {
    const { PDFDocument, StandardFonts, rgb } = window.PDFLib;
    const pdf = await PDFDocument.create();
    pdf.setTitle(`${data.name} — Curriculum Vitae`);
    pdf.setAuthor(data.name);
    pdf.setSubject(data.role);
    const page = pdf.addPage(A4);
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const red = rgb(0xB9 / 255, 0x1C / 255, 0x28 / 255);
    const ink = rgb(0x11 / 255, 0x11 / 255, 0x11 / 255);
    const gray = rgb(0x33 / 255, 0x33 / 255, 0x33 / 255);

    const left = MARGIN_X;
    const contentW = A4[0] - MARGIN_X * 2;
    let y = A4[1] - MARGIN_Y;

    const text = (str, f, size, color) => {
      for (const ln of wrap(str, f, size, contentW)) {
        y -= size * 1.225;
        page.drawText(ln, { x: left, y, size, font: f, color });
      }
    };

    const h2 = (title) => {
      y -= 5.6 + SIZE.h2 * 1.225;
      page.drawText(title.toUpperCase(), { x: left, y, size: SIZE.h2, font: bold, color: red });
      y -= 2;
      page.drawLine({ start: { x: left, y }, end: { x: left + contentW, y }, thickness: 0.8, color: red });
      y -= 2.05;
    };

    y -= SIZE.h1 * 1.1;
    page.drawText(data.name.toUpperCase(), { x: left, y, size: SIZE.h1, font: bold, color: ink });
    text(data.role, bold, SIZE.role, ink);
    text(data.contactLine, font, SIZE.meta, gray);
    text(data.contactLine2, font, SIZE.meta, gray);
    y -= 2.6;
    page.drawLine({ start: { x: left, y }, end: { x: left + contentW, y }, thickness: 1.4, color: red });
    y -= 4.5;

    h2('Summary');
    text(data.summary, font, SIZE.body, ink);

    h2('Professional Experience');
    data.jobs.forEach((job, i) => {
      if (i) y -= 3.95;
      y -= SIZE.jobTitle * 1.225;
      page.drawText(job.title, { x: left, y, size: SIZE.jobTitle, font: bold, color: ink });
      const dw = font.widthOfTextAtSize(job.dates, SIZE.jobMeta);
      page.drawText(job.dates, { x: left + contentW - dw, y, size: SIZE.jobMeta, font, color: gray });

      y -= SIZE.jobSub * 1.225;
      page.drawText(job.company, { x: left, y, size: SIZE.jobSub, font: bold, color: ink });
      const cw = bold.widthOfTextAtSize(job.company, SIZE.jobSub);
      if (job.location) page.drawText(' — ' + job.location, { x: left + cw, y, size: SIZE.jobSub, font, color: gray });

      for (const b of job.bullets) {
        wrap(b, font, SIZE.body, contentW - 10).forEach((ln, k) => {
          y -= SIZE.body * 1.225;
          if (k === 0) page.drawText('•', { x: left + 0.5, y, size: SIZE.body, font, color: ink });
          page.drawText(ln, { x: left + 10, y, size: SIZE.body, font, color: ink });
        });
      }
    });

    h2('Technical Skills');
    data.skills.forEach((s, i) => {
      if (i) y -= 1.45;
      y -= SIZE.body * 1.225;
      page.drawText(s.label + ':', { x: left, y, size: SIZE.body, font: bold, color: ink });
      const lw = bold.widthOfTextAtSize(s.label + ':', SIZE.body);
      wrap(s.value, font, SIZE.body, contentW - lw).forEach((ln, k) => {
        if (k) y -= SIZE.body * 1.225;
        page.drawText(ln, { x: left + (k ? 0 : lw + 2.5), y, size: SIZE.body, font, color: ink });
      });
    });

    h2('Selected Projects');
    data.projects.forEach((p, i) => {
      if (i) y -= 2.7;
      y -= SIZE.proj * 1.225;
      const lines = wrap(p.name + ' — ' + p.desc, font, SIZE.proj, contentW);
      lines.forEach((ln, k) => {
        if (k) y -= SIZE.proj * 1.225;
        page.drawText(ln, { x: left, y, size: SIZE.proj, font, color: ink });
      });
      if (p.tech.length) {
        y -= SIZE.projTech * 1.225;
        page.drawText('Tech: ' + p.tech.join(', '), { x: left, y, size: SIZE.projTech, font, color: gray });
      }
    });

    h2('Education & Certifications');
    y -= SIZE.body * 1.225;
    const e = data.education;
    page.drawText(`${e.degree} — ${e.school}, ${e.location} · ${e.years}`, { x: left, y, size: SIZE.body, font, color: ink });
    y -= 1.4 + SIZE.body * 1.225;
    page.drawText('Certifications:', { x: left, y, size: SIZE.body, font: bold, color: ink });
    const cw2 = bold.widthOfTextAtSize('Certifications:', SIZE.body);
    page.drawText(data.certifications.join(', '), { x: left + cw2 + 2.5, y, size: SIZE.body, font, color: ink });

    h2('Languages');
    y -= SIZE.body * 1.225;
    page.drawText(data.languages, { x: left, y, size: SIZE.body, font, color: ink });

    return pdf.save();
  }

  const CDN = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
  let libPromise;
  const loadLib = () => (libPromise ??= new Promise((resolve, reject) => {
    if (window.PDFLib) return resolve(window.PDFLib);
    const s = document.createElement('script');
    s.src = CDN;
    s.onload = () => window.PDFLib ? resolve(window.PDFLib) : reject(new Error('pdf-lib missing'));
    s.onerror = () => reject(new Error('pdf-lib failed to load'));
    document.head.append(s);
  }));

  const btns = () => document.querySelectorAll('[data-action="print"]');
  let downloading = false;
  let pending = null; // tap made while the library was loading; it runs once ready
  let echoUntil = 0; // a click before this time is the echo of the press that already started the download
  const setBusy = (on) => btns().forEach((b) => {
    b.setAttribute('aria-busy', on ? 'true' : 'false');
    b.disabled = on || downloading;
  });
  const warm = () => {
    if (libPromise) return;
    if (!window.PDFLib) setBusy(true);
    loadLib().catch(() => { }).finally(() => {
      if (!window.PDFLib) libPromise = undefined; // failed load: allow retry on next gesture
      setBusy(false);
      if (pending) {
        const t = pending;
        pending = null;
        if (window.PDFLib) { echoUntil = performance.now() + 700; window.rpDownloadCvPdf(t, true); }
      }
    });
  };
  for (const ev of ['pointerenter', 'focusin', 'touchstart']) {
    document.addEventListener(ev, (e) => {
      if (e.target.closest?.('[data-action="print"]')) warm();
    }, { capture: true });
  }
  document.addEventListener('pointerdown', (e) => {
    const t = e.target.closest?.('[data-action="print"]');
    if (!t) return;
    pending = t;
    warm();
    if (window.PDFLib) { echoUntil = performance.now() + 700; window.rpDownloadCvPdf(t, true); } // cached lib: run now
  }, { capture: true });

  window.rpDownloadCvPdf = async (trigger, fromPress = false) => {
    // A tap's click event lands after pointerdown; drop it even if the download already finished.
    if (!fromPress && performance.now() < echoUntil) { echoUntil = 0; return; }
    if (downloading) {
      pending = pending || trigger; // real extra tap: run it when this download ends
      return;
    }
    pending = null;
    const label = trigger?.querySelector('.blbl');
    const original = label?.textContent;
    downloading = true;
    setBusy(true);
    if (label) label.textContent = 'Preparing…';
    try {
      await loadLib();
      const bytes = await build(extract());
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = 'Rizki_Perdana_CV.pdf';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      if (window.showToast) showToast('CV PDF downloaded');
    } catch (err) {
      if (window.showToast) showToast('PDF unavailable — try again');
      console.error(err);
    } finally {
      downloading = false;
      if (label) label.textContent = original;
      setBusy(false);
      const next = pending;
      pending = null;
      if (next) window.rpDownloadCvPdf(next);
    }
  };
})();
