import Lenis from 'lenis';
import { PROFILE, I18N, SERVICES, STATS, PORTRAIT_PILLS, CV_DATA, SECTORS, PROJECTS } from './data.js';

// ============================================================================
// STATE
// ============================================================================
let lang = 'en';
let lenis = null;
let syncScrollPosition = null;
let isLangTransitioning = false;
let activeSectorIndex = 0;
let activeOverlay = null; // null | { type: 'portfolio', sector: 'all' | sectorId } | { type: 'project', id: string }
let lightboxItems = [];
let lightboxIndex = 0;
let cylState = { index: 0, items: [] };
let introFinished = false;

const $ = (sel, ctx = document) => ctx.querySelector(sel);
const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

const t = (key) => I18N[lang][key] || I18N.en[key] || key;
const tr = (obj) => (typeof obj === 'string' ? obj : obj?.[lang] ?? obj?.en ?? '');

// ============================================================================
// 1. INTRO VIDEO SEQUENCE -> SMOOTH CURTAIN WIPE -> LAUNCH HERO ANIMATIONS
// ============================================================================
function initIntro() {
  const introEl = $('#intro');
  const video = $('#introVideo');
  const skipBtn = $('#skipIntro');
  const fill = $('#introFill');
  const replayBtn = $('#replayIntroBtn');

  let fallbackTimer = null;

  const finishIntro = () => {
    if (introFinished) return;
    introFinished = true;
    clearTimeout(fallbackTimer);
    if (fill) fill.style.width = '100%';
    introEl.classList.add('done');
    document.body.classList.remove('intro-active');

    // Trigger staggered masked hero reveal + waving character right as curtain lifts
    requestAnimationFrame(() => {
      document.body.classList.add('loaded');
      setTimeout(() => {
        triggerCharWaveBurst();
      }, 650);
    });

    if (lenis) lenis.start();
  };

  const playIntroSequence = () => {
    introFinished = false;
    document.body.classList.add('intro-active');
    document.body.classList.remove('loaded');
    introEl.classList.remove('done');
    if (fill) fill.style.width = '0%';
    if (lenis) lenis.stop();

    if (video) {
      video.currentTime = 0;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          // If browser blocks autoplay, show brief graceful reveal then finish
          setTimeout(finishIntro, 1800);
        });
      }
    }

    // Safety fallback so user is never stuck
    clearTimeout(fallbackTimer);
    fallbackTimer = setTimeout(finishIntro, 5400);
  };

  if (video) {
    video.addEventListener('timeupdate', () => {
      if (video.duration && fill) {
        const pct = Math.min(100, (video.currentTime / video.duration) * 100);
        fill.style.width = `${pct}%`;
      }
    });
    video.addEventListener('ended', finishIntro);
    video.addEventListener('error', finishIntro);
  }

  if (skipBtn) skipBtn.addEventListener('click', finishIntro);
  if (replayBtn) {
    replayBtn.addEventListener('click', () => {
      window.scrollTo({ top: 0 });
      if (lenis) lenis.scrollTo(0, { immediate: true });
      playIntroSequence();
    });
  }

  playIntroSequence();
}

function triggerCharWaveBurst() {
  const rig = $('#heroChar');
  if (!rig) return;
  rig.classList.remove('excited');
  void rig.offsetWidth;
  rig.classList.add('excited');
  setTimeout(() => rig.classList.remove('excited'), 1800);
}

// ============================================================================
// 2. LENIS SMOOTH SCROLL + ZERO-THRASH CACHED METRICS + PINNED HORIZONTAL SCROLL
// ============================================================================
function initScrollEngine() {
  lenis = new Lenis({
    lerp: 0.16,
    smoothWheel: true,
    wheelMultiplier: 1.18,
    syncTouch: false
  });
  if (document.body.classList.contains('intro-active')) lenis.stop();

  const hz = $('#hz');
  const hzTrack = $('#hzTrack');
  const progVal = $('#progVal');
  const accEl = $('#acc');
  const portraitImg = $('#portraitImg');
  const portraitSec = portraitImg ? portraitImg.closest('.portrait') : null;
  const contactEl = $('#contact');
  const waFab = $('#waFab');

  let accRevealed = false;
  let lastPct = -1;
  let lastHzProgress = -1;
  let lastWaHide = null;

  // Cached layout geometry so updateScroll() does ZERO DOM reads per frame
  const metrics = {
    winW: window.innerWidth,
    winH: window.innerHeight,
    docH: 1,
    hzTop: 0,
    hzSpan: 1,
    portraitTop: 0,
    portraitH: 1,
    contactTop: 99999
  };

  const measureMetrics = () => {
    metrics.winW = window.innerWidth;
    metrics.winH = window.innerHeight;
    metrics.docH = Math.max(1, document.documentElement.scrollHeight - metrics.winH);
    if (hz) {
      metrics.hzTop = hz.offsetTop;
      metrics.hzSpan = Math.max(1, hz.offsetHeight - metrics.winH);
    }
    if (portraitSec) {
      metrics.portraitTop = portraitSec.offsetTop;
      metrics.portraitH = Math.max(1, portraitSec.offsetHeight);
    }
    if (contactEl) {
      metrics.contactTop = contactEl.offsetTop;
    }
    lastHzProgress = -1;
  };

  const updateScroll = (scrollY) => {
    const pct = Math.max(0, Math.min(100, Math.round((scrollY / metrics.docH) * 100)));
    if (progVal && pct !== lastPct) {
      lastPct = pct;
      progVal.textContent = String(pct);
    }

    // Pinned Horizontal Scroll Track on Desktop (> 960px)
    if (hzTrack && metrics.winW > 960) {
      const progress = Math.max(0, Math.min(1, (scrollY - metrics.hzTop) / metrics.hzSpan));
      if (Math.abs(progress - lastHzProgress) > 0.0002) {
        lastHzProgress = progress;
        const dirSign = document.documentElement.dir === 'rtl' ? 1 : -1;
        hzTrack.style.transform = `translate3d(${(dirSign * progress * 100).toFixed(3)}vw, 0, 0)`;
      }

      if (progress > 0.28 && !accRevealed && accEl) {
        accRevealed = true;
        accEl.classList.add('in');
      }
    } else if (accEl && !accRevealed) {
      if (scrollY + metrics.winH * 0.88 > metrics.hzTop + metrics.winH * 0.5) {
        accRevealed = true;
        accEl.classList.add('in');
      }
    }

    // Chiaroscuro Portrait Parallax (only updates while visible in viewport)
    if (portraitImg && portraitSec) {
      const top = metrics.portraitTop - scrollY;
      if (top < metrics.winH && top + metrics.portraitH > 0) {
        const ratio = (metrics.winH - top) / (metrics.winH + metrics.portraitH);
        const shift = (ratio - 0.5) * -56;
        portraitImg.style.transform = `translate3d(0, ${shift.toFixed(1)}px, 0)`;
      }
    }

    // Smart Auto-Hide WhatsApp FAB at Contact or Modal
    if (waFab && contactEl) {
      const nearContact = metrics.contactTop - scrollY < metrics.winH * 0.72;
      const shouldHide = nearContact || Boolean(activeOverlay);
      if (shouldHide !== lastWaHide) {
        lastWaHide = shouldHide;
        waFab.classList.toggle('hide', shouldHide);
      }
    }
  };

  lenis.on('scroll', ({ scroll }) => updateScroll(scroll));

  function raf(time) {
    lenis.raf(time);
    requestAnimationFrame(raf);
  }
  requestAnimationFrame(raf);

  let resizeTimer = null;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      computeAccordionWidth();
      measureMetrics();
      updateScroll(lenis ? lenis.scroll : window.scrollY);
    }, 100);
  });

  window.addEventListener('load', () => {
    measureMetrics();
    updateScroll(lenis ? lenis.scroll : window.scrollY);
  });

  // Smooth anchor scrolling (including crisp horizontal jump to #works!)
  $$('a[href^="#"]').forEach((link) => {
    link.addEventListener('click', (e) => {
      const href = link.getAttribute('href');
      if (!href || href === '#') return;
      if (href === '#works' && metrics.winW > 960 && hz) {
        e.preventDefault();
        closeOverlay(false);
        lenis.scrollTo(metrics.hzTop + metrics.hzSpan, { duration: 0.9 });
        return;
      }
      const target = $(href);
      if (target) {
        e.preventDefault();
        closeOverlay(false);
        lenis.scrollTo(target, { duration: 0.85 });
      }
    });
  });

  syncScrollPosition = () => {
    measureMetrics();
    const y = lenis ? lenis.scroll : window.scrollY;
    updateScroll(y);
  };

  measureMetrics();
  updateScroll(0);
}

// ============================================================================
// 3. RENDER HOMEPAGE SECTIONS (BILINGUAL EN / AR)
// ============================================================================
function renderStaticI18n() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';

  $$('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    el.textContent = t(key);
  });

  const line1 = $('#heroLine1');
  if (line1) line1.textContent = t('heroLine1');

  const langBtn = $('#langBtn');
  if (langBtn) langBtn.textContent = lang === 'en' ? 'ع' : 'EN';

  // Services
  const srvEl = $('#heroServices');
  if (srvEl) {
    srvEl.innerHTML = SERVICES[lang].map((s) => `<li>${s}</li>`).join('');
  }

  // Stats
  const stGrid = $('#stGrid');
  if (stGrid) {
    stGrid.innerHTML = STATS.map(
      (st) => `
      <article class="st-item">
        <div class="st-num">
          ${st.prefix ? `<span class="st-pre">${st.prefix}</span>` : ''}<span class="st-val" data-target="${st.value}">0</span>
        </div>
        <h3 class="st-lbl">${tr(st.label)}</h3>
        <p class="st-sub">${tr(st.sub)}</p>
      </article>`
    ).join('');
    observeStats();
  }

  // Portrait Pills
  const pillsEl = $('#portraitPills');
  if (pillsEl) {
    pillsEl.innerHTML = PORTRAIT_PILLS[lang].map((p) => `<li>${p}</li>`).join('');
  }

  // CV Philosophy
  const philEl = $('#cvPhilosophy');
  if (philEl) {
    philEl.innerHTML = CV_DATA.philosophy[lang].map((p) => `<p>${p}</p>`).join('');
  }

  // CV Experience
  const expEl = $('#cvExperience');
  if (expEl) {
    expEl.innerHTML = CV_DATA.experience
      .map(
        (ex) => `
      <li class="exp-row">
        <span class="exp-co">${tr(ex.company)}</span>
        <span class="exp-role">${tr(ex.role)}</span>
        <span class="exp-dt">${tr(ex.period)}</span>
      </li>`
      )
      .join('');
  }

  // CV Skills & Tools
  const skEl = $('#cvSkills');
  if (skEl) skEl.innerHTML = CV_DATA.skills[lang].map((s) => `<li>${s}</li>`).join('');

  const tlEl = $('#cvTools');
  if (tlEl) tlEl.innerHTML = CV_DATA.tools.map((s) => `<li>${s}</li>`).join('');

  // CV Education
  const eduEl = $('#cvEducation');
  if (eduEl) {
    eduEl.innerHTML = `
      <h3 class="edu-title">${tr(CV_DATA.education.title)}</h3>
      <p class="edu-sub">${tr(CV_DATA.education.sub)}</p>
    `;
  }

  // Marquee Brands (duplicated once for seamless infinite loop)
  const mqRow = $('#mqRow');
  if (mqRow) {
    const list = [...CV_DATA.marqueeBrands, ...CV_DATA.marqueeBrands];
    mqRow.innerHTML = list.map((b) => `<span class="mq-brand">${b}</span>`).join('');
  }

  renderAccordion();
  if (activeOverlay) renderActiveOverlay();
}

// ============================================================================
// 4. PORTFOLIO SECTORS EXPANDING ACCORDION (#acc)
// ============================================================================
function renderAccordion() {
  const acc = $('#acc');
  if (!acc) return;

  acc.innerHTML = SECTORS.map((sec, i) => {
    const count = PROJECTS.filter((p) => p.sector === sec.id).length;
    const isOn = i === activeSectorIndex;
    return `
      <article
        class="acc-it ${isOn ? 'on' : ''}"
        style="--i:${i}"
        role="listitem"
        tabindex="0"
        data-sector="${sec.id}"
        aria-label="${tr(sec.title)}"
      >
        <div class="acc-img">
          <img class="b" src="${sec.cover}" alt="" aria-hidden="true" />
          <img class="c" src="${sec.cover}" alt="${tr(sec.title)}" />
        </div>
        <div class="acc-shade" aria-hidden="true"></div>

        <div class="acc-v">
          <span class="n">${sec.num}</span>
          <span>${tr(sec.title)}</span>
        </div>

        <div class="acc-go" aria-hidden="true">
          <span class="arr">→</span>
        </div>

        <div class="acc-info">
          <div class="acc-meta">${sec.num} — (${count} ${count === 1 ? t('projectWord') : t('projectsWord')})</div>
          <h3 class="acc-name">${tr(sec.title)}</h3>
          <p class="acc-desc">${tr(sec.desc)}</p>
          <div class="acc-tags">
            ${sec.tags[lang].map((tg) => `<span>${tg}</span>`).join('')}
          </div>
        </div>
      </article>
    `;
  }).join('');

  const items = $$('.acc-it', acc);
  items.forEach((item, idx) => {
    item.addEventListener('mouseenter', () => {
      if (window.innerWidth > 960) setActiveAccordion(idx);
    });
    item.addEventListener('focus', () => setActiveAccordion(idx));
    item.addEventListener('click', () => {
      if (window.innerWidth <= 960 && !item.classList.contains('on')) {
        setActiveAccordion(idx);
        return;
      }
      openPortfolioOverlay(item.dataset.sector);
    });
    item.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openPortfolioOverlay(item.dataset.sector);
      }
    });
  });

  computeAccordionWidth();
}

function setActiveAccordion(idx) {
  activeSectorIndex = idx;
  $$('#acc .acc-it').forEach((el, i) => el.classList.toggle('on', i === idx));
}

function computeAccordionWidth() {
  const acc = $('#acc');
  if (!acc || window.innerWidth <= 960) return;
  const totalW = acc.clientWidth || window.innerWidth - 80;
  // Expanded card gets 3.8 / (3.8 + 1 + 1) ≈ 65.5% of container width
  const expandedW = Math.round(totalW * 0.68);
  acc.style.setProperty('--accW', `${expandedW}px`);
}

// ============================================================================
// 5. STATS COUNT-UP & SCROLL REVEAL OBSERVERS
// ============================================================================
function observeStats() {
  const vals = $$('.st-val');
  if (!vals.length) return;

  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const el = entry.target;
        const target = Number(el.dataset.target || 0);
        const start = performance.now();
        const dur = 1100;

        const tick = (now) => {
          const p = Math.min(1, (now - start) / dur);
          const eased = 1 - Math.pow(1 - p, 3);
          el.textContent = String(Math.round(eased * target));
          if (p < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        io.unobserve(el);
      });
    },
    { threshold: 0.35 }
  );

  vals.forEach((v) => io.observe(v));
}

function initScrollReveals() {
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (e.isIntersecting) {
          e.target.classList.add('on');
          io.unobserve(e.target);
        }
      });
    },
    { threshold: 0.14 }
  );
  $$('.rv').forEach((el) => io.observe(el));
}

// ============================================================================
// 6. FULLSCREEN PORTFOLIO PAGE & CASE STUDY OVERLAY (HASH-ROUTED SPA)
// ============================================================================
let overlaySwapTimer = null;

function swapOverlayContent(renderFn, resetScroll = true) {
  const projEl = $('#proj');
  const inner = $('#projContent');
  clearTimeout(overlaySwapTimer);

  // If overlay is already open, run a sleek smooth fade-slide transition between views
  if (projEl.classList.contains('open') && inner.innerHTML.trim() !== '') {
    inner.classList.add('switching');
    overlaySwapTimer = setTimeout(() => {
      renderFn();
      if (resetScroll) projEl.scrollTop = 0;
      requestAnimationFrame(() => inner.classList.remove('switching'));
    }, 200);
  } else {
    renderFn();
    if (resetScroll) projEl.scrollTop = 0;
    showOverlay(resetScroll);
  }
}

function openPortfolioOverlay(sector = 'all', pushHash = true, preserveScroll = false) {
  const wasPortfolioOpen =
    activeOverlay?.type === 'portfolio' && $('#proj').classList.contains('open');

  activeOverlay = { type: 'portfolio', sector };
  if (pushHash) {
    const hash = sector === 'all' ? '#portfolio' : `#c-${sector}`;
    history.pushState(null, '', hash);
  }

  // Switching sector tabs inside an already-open Portfolio -> filter smoothly IN PLACE without jumping to top!
  if (wasPortfolioOpen && preserveScroll) {
    updatePortfolioSectorInPlace(sector);
    return;
  }

  swapOverlayContent(() => renderPortfolioView(sector), !preserveScroll);
}

function openProjectOverlay(projectId, pushHash = true) {
  const exists = PROJECTS.find((p) => p.id === projectId);
  if (!exists) return;
  activeOverlay = { type: 'project', id: projectId };
  if (pushHash) history.pushState(null, '', `#p-${projectId}`);
  swapOverlayContent(() => renderCaseStudyView(projectId), true);
}

function showOverlay(resetScroll = true) {
  const projEl = $('#proj');
  if (resetScroll) projEl.scrollTop = 0;
  projEl.classList.add('open');
  projEl.setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  if (lenis) lenis.stop();
  const waFab = $('#waFab');
  if (waFab) waFab.classList.add('hide');
}

function closeOverlay(pushHash = true) {
  if (!activeOverlay) return;
  clearTimeout(overlaySwapTimer);
  activeOverlay = null;
  const projEl = $('#proj');
  projEl.classList.remove('open');
  projEl.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  if (lenis && !document.body.classList.contains('intro-active')) lenis.start();
  if (syncScrollPosition) syncScrollPosition();
  if (
    pushHash &&
    (location.hash.startsWith('#c-') || location.hash.startsWith('#p-') || location.hash === '#portfolio')
  ) {
    history.pushState(null, '', '#works');
  }
}

function renderActiveOverlay() {
  if (!activeOverlay) return;
  if (activeOverlay.type === 'portfolio') {
    renderPortfolioView(activeOverlay.sector);
  } else {
    renderCaseStudyView(activeOverlay.id);
  }
}

function buildPortfolioCardsHTML(filtered) {
  return filtered
    .map((p, idx) => {
      const pSec = SECTORS.find((s) => s.id === p.sector);
      return `
        <article class="p-card" style="--ci:${idx}" data-pid="${p.id}" tabindex="0">
          <div class="p-card-img">
            <img src="${p.cover}" alt="${p.title}" loading="lazy" />
            <span class="p-card-badge">${tr(pSec.short)}</span>
          </div>
          <div class="p-card-body">
            <div class="p-card-top">
              <h3 class="p-card-title">${p.title}</h3>
              <span class="p-card-num">${p.num}</span>
            </div>
            <p class="p-card-sub">${tr(p.market)} · ${p.year}</p>
          </div>
        </article>
      `;
    })
    .join('');
}

function bindPortfolioCards(container) {
  $$('.p-card', container).forEach((card) => {
    const open = () => openProjectOverlay(card.dataset.pid, true);
    card.addEventListener('click', open);
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        open();
      }
    });
  });
}

function getPortfolioMeta(sectorId) {
  const secObj = SECTORS.find((s) => s.id === sectorId);
  const filtered = sectorId === 'all' ? PROJECTS : PROJECTS.filter((p) => p.sector === sectorId);
  const heroBg = secObj ? secObj.cover : './assets/work/branding-1.jpg';
  const heroNum = secObj ? secObj.num : '03';
  const heroTitle = secObj ? tr(secObj.title) : lang === 'ar' ? 'معرض الأعمال' : 'PORTFOLIO';
  const heroDesc = secObj
    ? tr(secObj.desc)
    : lang === 'ar'
      ? 'استكشف جميع مشاريع عبدالسلام ستوديو مقسّمة حسب قطاعات البراندنج، السوشيال ميديا، وتصميم اللوجوهات.'
      : 'Explore Abdulsalam Studio’s complete archive across Branding, Social Media Campaigns, and Logo Design.';
  const nextSecIdx = secObj ? (SECTORS.findIndex((s) => s.id === sectorId) + 1) % SECTORS.length : 0;
  const nextSec = SECTORS[nextSecIdx];
  return { secObj, filtered, heroBg, heroNum, heroTitle, heroDesc, nextSec };
}

function updatePortfolioSectorInPlace(sectorId) {
  const container = $('#projContent');
  const grid = $('.cat-grid', container);
  if (!grid) {
    renderPortfolioView(sectorId);
    return;
  }

  const { secObj, filtered, heroBg, heroNum, heroTitle, heroDesc, nextSec } = getPortfolioMeta(sectorId);

  // Update active tab pills immediately
  $$('.sec-tab', container).forEach((tab) => {
    tab.classList.toggle('on', tab.dataset.tab === sectorId);
  });

  // Update header/hero copy in place without touching scrollTop
  const idxEl = $('.pj-idx', container);
  if (idxEl) idxEl.textContent = secObj ? `${secObj.num} / 0${SECTORS.length}` : `${PROJECTS.length} ${t('projectsWord')}`;
  const bgEl = $('.cat-bg', container);
  if (bgEl) bgEl.style.backgroundImage = `url('${heroBg}')`;
  const numEl = $('.cat-num', container);
  if (numEl) numEl.textContent = heroNum;
  const countLbl = $('.cat-top .lbl', container);
  if (countLbl) countLbl.textContent = `(${filtered.length} ${filtered.length === 1 ? t('projectWord') : t('projectsWord')})`;
  const titleEl = $('.cat-title', container);
  if (titleEl) titleEl.textContent = heroTitle;
  const descEl = $('.cat-desc', container);
  if (descEl) descEl.textContent = heroDesc;
  const nextBtn = $('#pjNextSector', container);
  if (nextBtn) {
    nextBtn.dataset.sec = nextSec.id;
    const nameEl = $('.pj-nav-name', nextBtn);
    if (nameEl) nameEl.innerHTML = `${tr(nextSec.title)} <span class="arr">→</span>`;
  }

  // Smoothly cross-fade & spring-in ONLY the cards grid while staying at exact scroll position!
  grid.classList.add('filtering');
  clearTimeout(overlaySwapTimer);
  overlaySwapTimer = setTimeout(() => {
    grid.innerHTML = buildPortfolioCardsHTML(filtered);
    bindPortfolioCards(grid);
    requestAnimationFrame(() => grid.classList.remove('filtering'));
  }, 160);
}

function renderPortfolioView(sectorId) {
  const container = $('#projContent');
  const { secObj, filtered, heroBg, heroNum, heroTitle, heroDesc, nextSec } = getPortfolioMeta(sectorId);

  container.innerHTML = `
    <div class="pj-bar">
      <button type="button" class="pj-back" id="pjBackHome">
        <span class="arr">←</span>
        <span>${t('backHome')}</span>
      </button>
      <div class="pj-idx">${secObj ? `${secObj.num} / 0${SECTORS.length}` : `${PROJECTS.length} ${t('projectsWord')}`}</div>
    </div>

    <div class="cat-hero">
      <div class="cat-bg" style="background-image:url('${heroBg}')"></div>
      <div class="cat-hero-in">
        <div class="cat-top">
          <span class="cat-num">${heroNum}</span>
          <span class="lbl">(${filtered.length} ${filtered.length === 1 ? t('projectWord') : t('projectsWord')})</span>
        </div>
        <h2 class="cat-title">${heroTitle}</h2>
        <p class="cat-desc">${heroDesc}</p>

        <div class="sec-tabs" role="tablist">
          <button type="button" class="sec-tab ${sectorId === 'all' ? 'on' : ''}" data-tab="all">
            <span>${t('allSectors')}</span>
            <span class="cnt">${PROJECTS.length}</span>
          </button>
          ${SECTORS.map((s) => {
            const c = PROJECTS.filter((p) => p.sector === s.id).length;
            return `
              <button type="button" class="sec-tab ${sectorId === s.id ? 'on' : ''}" data-tab="${s.id}">
                <span>${s.num} ${tr(s.short)}</span>
                <span class="cnt">${c}</span>
              </button>`;
          }).join('')}
        </div>
      </div>
    </div>

    <div class="cat-grid">
      ${buildPortfolioCardsHTML(filtered)}
    </div>

    ${renderShareBarHTML(heroTitle)}

    <div class="pj-nav one">
      <button type="button" class="pj-nav-btn next" id="pjNextSector" data-sec="${nextSec.id}">
        <span class="lbl">${t('nextSector')}</span>
        <span class="pj-nav-name">${tr(nextSec.title)} <span class="arr">→</span></span>
      </button>
    </div>
  `;

  $('#pjBackHome', container).addEventListener('click', () => closeOverlay(true));

  $$('.sec-tab', container).forEach((btn) => {
    btn.addEventListener('click', () => {
      openPortfolioOverlay(btn.dataset.tab, true, true);
    });
  });

  bindPortfolioCards(container);

  $('#pjNextSector', container).addEventListener('click', (e) => {
    openPortfolioOverlay(e.currentTarget.dataset.sec, true, false);
  });

  bindShareBar(container, heroTitle);
}

function renderCaseStudyView(projectId) {
  const container = $('#projContent');
  const p = PROJECTS.find((item) => item.id === projectId);
  if (!p) return;

  const secObj = SECTORS.find((s) => s.id === p.sector);
  const sectorProjects = PROJECTS.filter((item) => item.sector === p.sector);
  const idxInSector = sectorProjects.findIndex((item) => item.id === p.id);
  const prevP = sectorProjects[(idxInSector - 1 + sectorProjects.length) % sectorProjects.length];
  const nextP = sectorProjects[(idxInSector + 1) % sectorProjects.length];

  const stripFrames = p.gallery.slice(0, 5);
  cylState = { index: 0, items: p.gallery };

  container.innerHTML = `
    <div class="pj-bar">
      <button type="button" class="pj-back" id="pjBackSector">
        <span class="arr">←</span>
        <span>${tr(secObj.short)}</span>
      </button>
      <div class="pj-idx">${tr(secObj.short)} · 0${idxInSector + 1} / 0${sectorProjects.length}</div>
    </div>

    <div class="cs-hero">
      <div class="cs-strip" aria-hidden="true">
        ${stripFrames.map((f) => `<img src="${f.src}" alt="" />`).join('')}
      </div>
      <div class="cs-hero-in">
        <div>
          <div class="cat-top">
            <span class="cat-num">${p.num}</span>
            <span class="lbl">(${tr(p.market)})</span>
          </div>
          <h2 class="cs-title">${p.title}</h2>
        </div>
        <div class="cs-roles">
          ${p.roles[lang].map((r) => `<span>${r}</span>`).join('')}
        </div>
      </div>
    </div>

    <div class="cs-story">
      <div class="cs-col">
        <span class="lbl">${t('theBrand')}</span>
        <p>${tr(p.brand)}</p>
      </div>
      <div class="cs-col">
        <span class="lbl">${t('theChallenge')}</span>
        <p>${tr(p.challenge)}</p>
      </div>
      <div class="cs-col">
        <span class="lbl">${t('whatIDid')}</span>
        <p>${tr(p.solution)}</p>
      </div>
    </div>

    <div class="cs-meta">
      <div>
        <div class="cs-meta-k">${t('metaSector')}</div>
        <div class="cs-meta-v">${tr(secObj.title)}</div>
      </div>
      <div>
        <div class="cs-meta-k">${t('metaRole')}</div>
        <div class="cs-meta-v">${p.roles[lang].join(' · ')}</div>
      </div>
      <div>
        <div class="cs-meta-k">${t('metaDeliverables')}</div>
        <div class="cs-meta-v">${tr(p.deliverables)}</div>
      </div>
    </div>

    ${renderShareBarHTML(p.title)}

    <!-- 3D Cylindrical Draggable Gallery -->
    <section class="cyl-sec" aria-label="Project gallery">
      <div class="cyl-head">
        <span class="lbl">(${t('galleryLabel')} · ${p.gallery.length})</span>
        <span class="acc-hint">${t('dragHint')}</span>
      </div>
      <div id="cylStage" class="cyl-stage"></div>
      <div class="cyl-controls">
        <button type="button" class="cyl-btn" id="cylPrev" aria-label="Previous slide">←</button>
        <span id="cylCount" class="cyl-count">01 / 0${p.gallery.length}</span>
        <button type="button" class="cyl-btn" id="cylNext" aria-label="Next slide">→</button>
      </div>
    </section>

    <div class="pj-nav">
      <button type="button" class="pj-nav-btn prev" id="csPrevProj" data-pid="${prevP.id}">
        <span class="lbl">${t('prevProject')}</span>
        <span class="pj-nav-name"><span class="arr">←</span> ${prevP.title}</span>
      </button>
      <button type="button" class="pj-nav-btn next" id="csNextProj" data-pid="${nextP.id}">
        <span class="lbl">${t('nextProject')}</span>
        <span class="pj-nav-name">${nextP.title} <span class="arr">→</span></span>
      </button>
    </div>
  `;

  $('#pjBackSector', container).addEventListener('click', () => openPortfolioOverlay(p.sector, true));
  $('#csPrevProj', container).addEventListener('click', () => openProjectOverlay(prevP.id, true));
  $('#csNextProj', container).addEventListener('click', () => openProjectOverlay(nextP.id, true));

  bindShareBar(container, p.title);
  initCylinderCarousel(container);
}

function renderShareBarHTML(title) {
  return `
    <div class="pj-share">
      <span class="lbl">${t('shareLabel')}</span>
      <div class="sh-btns">
        <button type="button" class="sh-btn sh-copy" title="Copy link" aria-label="Copy link">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>
        </button>
        <a class="sh-btn wa-s" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(title + ' — ' + location.href)}" aria-label="Share on WhatsApp">WA</a>
        <a class="sh-btn fb-s" target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(location.href)}" aria-label="Share on Facebook">f</a>
        <a class="sh-btn li-s" target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(location.href)}" aria-label="Share on LinkedIn">in</a>
        <a class="sh-btn" target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?text=${encodeURIComponent(title)}&url=${encodeURIComponent(location.href)}" aria-label="Share on X">𝕏</a>
      </div>
    </div>
  `;
}

function bindShareBar(container, title) {
  const copyBtn = $('.sh-copy', container);
  if (copyBtn) {
    copyBtn.addEventListener('click', () => {
      copyText(location.href, t('toastLink'));
    });
  }
}

// ─── 3D Perspective Cylindrical Carousel ─────────────────────────────────────
function initCylinderCarousel(container) {
  const stage = $('#cylStage', container);
  const countEl = $('#cylCount', container);
  const prevBtn = $('#cylPrev', container);
  const nextBtn = $('#cylNext', container);
  if (!stage) return;

  const items = cylState.items;
  stage.innerHTML = items
    .map(
      (item, i) => `
      <div class="cyl-card" data-ci="${i}">
        <img src="${item.src}" alt="${item.cap}" draggable="false" />
      </div>`
    )
    .join('');

  const cards = $$('.cyl-card', stage);

  const layout = () => {
    const n = cards.length;
    const stepX = Math.min(390, window.innerWidth * 0.48);
    cards.forEach((card, i) => {
      let diff = i - cylState.index;
      if (diff > n / 2) diff -= n;
      if (diff < -n / 2) diff += n;

      const abs = Math.abs(diff);
      const tx = diff * stepX;
      const tz = -abs * 150;
      const ry = diff * -26;
      const sc = Math.max(0.72, 1 - abs * 0.12);
      const op = abs > 2 ? 0 : Math.max(0.28, 1 - abs * 0.34);

      card.style.transform = `translate3d(calc(-50% + ${tx}px), -50%, ${tz}px) rotateY(${ry}deg) scale(${sc})`;
      card.style.opacity = String(op);
      card.style.zIndex = String(10 - abs);
      card.classList.toggle('center', diff === 0);
    });

    if (countEl) {
      countEl.textContent = `${String(cylState.index + 1).padStart(2, '0')} / ${String(n).padStart(2, '0')}`;
    }
  };

  const step = (delta) => {
    const n = items.length;
    cylState.index = (cylState.index + delta + n) % n;
    layout();
  };

  cards.forEach((card, i) => {
    card.addEventListener('click', () => {
      if (i === cylState.index) {
        openLightbox(items, i);
      } else {
        cylState.index = i;
        layout();
      }
    });
  });

  if (prevBtn) prevBtn.addEventListener('click', () => step(-1));
  if (nextBtn) nextBtn.addEventListener('click', () => step(1));

  // Drag / Swipe Support
  let startX = null;
  stage.addEventListener('pointerdown', (e) => {
    startX = e.clientX;
  });
  stage.addEventListener('pointerup', (e) => {
    if (startX === null) return;
    const dx = e.clientX - startX;
    startX = null;
    if (Math.abs(dx) > 42) step(dx < 0 ? 1 : -1);
  });

  layout();
}

// ============================================================================
// 7. FULLSCREEN LIGHTBOX (#lb)
// ============================================================================
function openLightbox(items, idx) {
  lightboxItems = items;
  lightboxIndex = idx;
  updateLightbox();
  const lb = $('#lb');
  lb.classList.add('open');
  lb.setAttribute('aria-hidden', 'false');
}

function updateLightbox() {
  const item = lightboxItems[lightboxIndex];
  if (!item) return;
  $('#lbImg').src = item.src;
  $('#lbImg').alt = item.cap || '';
  $('#lbCap').textContent = item.cap || '';
  $('#lbCount').textContent = `${String(lightboxIndex + 1).padStart(2, '0')} / ${String(lightboxItems.length).padStart(2, '0')}`;
}

function closeLightbox() {
  const lb = $('#lb');
  lb.classList.remove('open');
  lb.setAttribute('aria-hidden', 'true');
}

function initLightbox() {
  $('#lbClose').addEventListener('click', closeLightbox);
  $('#lbPrev').addEventListener('click', () => {
    lightboxIndex = (lightboxIndex - 1 + lightboxItems.length) % lightboxItems.length;
    updateLightbox();
  });
  $('#lbNext').addEventListener('click', () => {
    lightboxIndex = (lightboxIndex + 1) % lightboxItems.length;
    updateLightbox();
  });
  $('#lb').addEventListener('click', (e) => {
    if (e.target.id === 'lb') closeLightbox();
  });

  window.addEventListener('keydown', (e) => {
    if ($('#lb').classList.contains('open')) {
      if (e.key === 'Escape') closeLightbox();
      if (e.key === 'ArrowLeft') $('#lbPrev').click();
      if (e.key === 'ArrowRight') $('#lbNext').click();
      return;
    }
    if (e.key === 'Escape' && activeOverlay) closeOverlay(true);
  });
}

// ============================================================================
// 8. MACOS MAGNIFYING DOCK + LIVE CAIRO CLOCK + COPY HELPERS
// ============================================================================
function initDock() {
  const dock = $('#dock');
  if (!dock) return;

  const links = [
    {
      cls: 'dk-wa active-dot',
      tip: 'WhatsApp',
      href: PROFILE.whatsapp,
      svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2.05 22l5.25-1.38c1.45.79 3.08 1.21 4.74 1.21 5.46 0 9.91-4.45 9.91-9.91S17.5 2 12.04 2zm5.82 14.01c-.25.7-1.44 1.34-2 1.42-.51.08-1.15.11-1.86-.11-.43-.14-.98-.32-1.69-.63-2.97-1.28-4.91-4.28-5.06-4.48-.15-.2-1.21-1.61-1.21-3.07 0-1.46.77-2.18 1.04-2.47.27-.3.59-.37.79-.37h.57c.18.01.43-.07.67.51.25.6.84 2.06.92 2.21.07.15.12.33.02.53-.1.2-.15.32-.3.5l-.45.51c-.15.15-.3.31-.13.61.17.3.77 1.27 1.66 2.06 1.14 1.01 2.1 1.33 2.4 1.48.3.15.47.13.65-.08.17-.2.74-.86.94-1.16.2-.3.4-.25.67-.15.27.1 1.73.82 2.03.97.3.15.5.22.57.34.07.12.07.72-.18 1.42z"/></svg>`
    },
    {
      cls: 'dk-mail active-dot',
      tip: 'Email',
      href: `mailto:${PROFILE.email}`,
      svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/></svg>`
    },
    {
      cls: 'dk-be',
      tip: 'Behance',
      href: PROFILE.behance,
      svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M8.8 11.2c1.1-.5 1.7-1.4 1.7-2.7 0-2.4-1.8-3.5-4.4-3.5H1v14h5.5c2.9 0 4.8-1.4 4.8-4.1 0-1.8-.9-3.1-2.5-3.7zM3.8 7.3h2.1c1 0 1.8.4 1.8 1.5 0 1.1-.7 1.5-1.7 1.5H3.8V7.3zm2.3 9.4H3.8v-3.5h2.4c1.2 0 2.1.5 2.1 1.8 0 1.3-.9 1.7-2.2 1.7zM14.7 6.8h5.7V5.2h-5.7v1.6zm2.9 1.7c-3.1 0-5.2 2.2-5.2 5.4 0 3.3 2.1 5.4 5.3 5.4 2.4 0 4.2-1.1 4.9-3.2h-2.6c-.4.8-1.2 1.2-2.2 1.2-1.5 0-2.5-.9-2.6-2.5h7.6c.2-3.7-1.7-6.3-5.2-6.3zm-2.4 4.4c.2-1.4 1.1-2.3 2.4-2.3 1.4 0 2.2.9 2.3 2.3h-4.7z"/></svg>`
    },
    {
      cls: 'dk-ig',
      tip: 'Instagram',
      href: PROFILE.instagram,
      svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="2" width="20" height="20" rx="5"/><circle cx="12" cy="12" r="4.5"/><circle cx="17.5" cy="6.5" r="1.2" fill="currentColor" stroke="none"/></svg>`
    },
    {
      cls: 'dk-li',
      tip: 'LinkedIn',
      href: PROFILE.linkedin,
      svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M6.94 5a2 2 0 1 1-4-.002 2 2 0 0 1 4 .002zM7 8.48H3V21h4V8.48zm6.32 0H9.34V21h3.94v-6.57c0-3.66 4.77-4 4.77 0V21H22v-7.93c0-6.17-7.06-5.94-8.72-2.91l.04-1.68z"/></svg>`
    },
    {
      cls: 'dk-fb',
      tip: 'Facebook',
      href: PROFILE.facebook,
      svg: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M14 13.5h2.5l1-4H14v-2c0-1.03 0-2 2-2h1.5V2.14c-.326-.043-1.557-.14-2.857-.14C11.928 2 10 3.657 10 6.7v2.8H7v4h3V22h4v-8.5z"/></svg>`
    }
  ];

  dock.innerHTML =
    links
      .map(
        (l) => `
      <a class="dk-item ${l.cls}" href="${l.href}" target="${l.href.startsWith('http') ? '_blank' : '_self'}" rel="noopener" data-tip="${l.tip}" aria-label="${l.tip}">
        ${l.svg}
      </a>`
      )
      .join('') +
    `<span class="dk-sep" aria-hidden="true"></span>
     <button type="button" id="dkTop" class="dk-item dk-top" data-tip="Back to top" aria-label="Back to top">↑</button>`;

  const items = $$('.dk-item', dock);

  dock.addEventListener('mousemove', (e) => {
    if (window.innerWidth <= 720) return;
    items.forEach((it) => {
      const r = it.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const dist = Math.abs(e.clientX - cx);
      const scale = Math.max(0, 1 - dist / 150);
      const size = 50 + scale * 22;
      it.style.setProperty('--s', `${size.toFixed(1)}px`);
    });
  });

  dock.addEventListener('mouseleave', () => {
    items.forEach((it) => it.style.setProperty('--s', '50px'));
  });

  const dkTop = $('#dkTop');
  if (dkTop) {
    dkTop.addEventListener('click', () => {
      if (lenis) lenis.scrollTo(0, { duration: 1.3 });
      else window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }
}

function initClock() {
  const el = $('#clock');
  if (!el) return;
  const update = () => {
    try {
      el.textContent = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Africa/Cairo',
        hour: 'numeric',
        minute: '2-digit',
        hour12: true
      }).format(new Date());
    } catch {
      el.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
  };
  update();
  setInterval(update, 15000);
}

let toastTimer = null;
function showToast(msg) {
  const el = $('#toast');
  if (!el) return;
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
}

async function copyText(str, msg) {
  try {
    await navigator.clipboard.writeText(str);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = str;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showToast(msg);
}

// ============================================================================
// 9. DIAMOND SHATTER & REASSEMBLE LANGUAGE TRANSITION (60FPS CANVAS)
// ============================================================================
function runDiamondLanguageTransition(evt) {
  if (isLangTransitioning) return;
  const canvas = $('#langFx');
  const badge = $('#langFxBadge');
  const badgeLabel = $('#langFxLabel');
  const nextLang = lang === 'en' ? 'ar' : 'en';

  if (!canvas || !canvas.getContext) {
    lang = nextLang;
    renderStaticI18n();
    if (syncScrollPosition) syncScrollPosition();
    return;
  }

  isLangTransitioning = true;
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const W = window.innerWidth;
  const H = window.innerHeight;
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  // Origin from the clicked language toggle button
  const btnRect = evt?.currentTarget?.getBoundingClientRect?.();
  const originX = btnRect ? btnRect.left + btnRect.width / 2 : W * 0.92;
  const originY = btnRect ? btnRect.top + btnRect.height / 2 : 30;
  const maxDist = Math.hypot(Math.max(originX, W - originX), Math.max(originY, H - originY));
  const cxScreen = W / 2;
  const cyScreen = H / 2;
  const maxCenterDist = Math.hypot(cxScreen, cyScreen);

  // Seamless edge-to-edge interlocking diamond lattice
  const size = W < 640 ? 28 : W < 1100 ? 36 : 42;
  const rx = size;
  const ry = size;
  const cols = Math.ceil(W / (rx * 2)) + 2;
  const rows = Math.ceil(H / ry) + 2;

  const shards = [];
  for (let r = -1; r <= rows; r++) {
    for (let c = -1; c <= cols; c++) {
      const x = c * (rx * 2) + (Math.abs(r) % 2 === 1 ? rx : 0);
      const y = r * ry;
      const distFromClick = Math.hypot(x - originX, y - originY) / maxDist;
      const distFromCenter = Math.hypot(x - cxScreen, y - cyScreen) / maxCenterDist;

      // Brand-harmonized crystal palette (obsidian, deep cobalt, occasional blue/green sparkle)
      const seed = Math.random();
      let accent = 'rgba(10, 75, 255, 0.72)'; // electric blue
      let facetLeft = '#0d1424';
      let facetRight = '#070a11';
      if (seed > 0.78) {
        accent = 'rgba(30, 242, 58, 0.88)'; // neon green glint
        facetLeft = '#0c1f1a';
        facetRight = '#070c12';
      } else if (seed > 0.56) {
        accent = 'rgba(26, 107, 255, 0.85)';
        facetLeft = '#101d3b';
        facetRight = '#080e1c';
      }

      const angle = Math.atan2(y - originY, x - originX) + (Math.random() - 0.5) * 0.7;
      const scatter = 18 + Math.random() * 34;

      shards.push({
        x,
        y,
        dIn: distFromClick,
        dOut: distFromCenter,
        dx: Math.cos(angle) * scatter,
        dy: Math.sin(angle) * scatter,
        spin: (Math.random() - 0.5) * 1.15,
        accent,
        facetLeft,
        facetRight,
        sparkle: seed > 0.68
      });
    }
  }

  canvas.classList.add('active');
  document.body.classList.add('lang-shattering');
  if (badgeLabel) badgeLabel.textContent = nextLang === 'ar' ? 'العربية' : 'ENGLISH';

  const SHATTER_MS = 520;
  const HOLD_MS = 90;
  const REBUILD_MS = 520;
  const TOTAL_MS = SHATTER_MS + HOLD_MS + REBUILD_MS;

  let swapped = false;
  const startTime = performance.now();

  const easeOutCubic = (p) => 1 - Math.pow(1 - p, 3);
  const easeInOutQuart = (p) => (p < 0.5 ? 8 * p * p * p * p : 1 - Math.pow(-2 * p + 2, 4) / 2);

  const drawDiamond = (s, scaleX, scaleY, rot, offX, offY, alpha, edgeGlow) => {
    if (alpha <= 0.01 || scaleX <= 0.01 || scaleY <= 0.01) return;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(s.x + offX, s.y + offY);
    ctx.rotate(rot);
    ctx.scale(scaleX, scaleY);

    // Left crystal facet
    ctx.beginPath();
    ctx.moveTo(0, -ry - 0.6);
    ctx.lineTo(-rx - 0.6, 0);
    ctx.lineTo(0, ry + 0.6);
    ctx.closePath();
    ctx.fillStyle = s.facetLeft;
    ctx.fill();

    // Right crystal facet (gives authentic 3D diamond depth)
    ctx.beginPath();
    ctx.moveTo(0, -ry - 0.6);
    ctx.lineTo(rx + 0.6, 0);
    ctx.lineTo(0, ry + 0.6);
    ctx.closePath();
    ctx.fillStyle = s.facetRight;
    ctx.fill();

    // Specular highlight facet flash along fracture wave
    if (edgeGlow > 0.08) {
      ctx.beginPath();
      ctx.moveTo(0, -ry);
      ctx.lineTo(rx, 0);
      ctx.lineTo(0, ry);
      ctx.lineTo(-rx, 0);
      ctx.closePath();
      ctx.strokeStyle = s.accent;
      ctx.lineWidth = 1.1 + edgeGlow * 1.4;
      ctx.stroke();

      if (s.sparkle && edgeGlow > 0.42) {
        ctx.fillStyle = s.accent;
        ctx.globalAlpha = alpha * edgeGlow * 0.28;
        ctx.fill();
      }
    }
    ctx.restore();
  };

  const frame = (now) => {
    const elapsed = now - startTime;
    ctx.clearRect(0, 0, W, H);

    // ACT 1: Shatter outward from click into dense diamond crystal lattice
    if (elapsed < SHATTER_MS) {
      const tNorm = elapsed / SHATTER_MS;
      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        const delay = s.dIn * 0.42;
        const local = Math.max(0, Math.min(1, (tNorm - delay) / 0.58));
        if (local <= 0) continue;

        const e = easeOutCubic(local);
        // Shards burst out slightly mid-wave, then lock tight at full coverage
        const burst = Math.sin(local * Math.PI);
        const offX = s.dx * burst * 0.85;
        const offY = s.dy * burst * 0.85;
        const rot = s.spin * burst * 0.65;
        const flip = Math.max(0.18, Math.abs(Math.cos((1 - e) * Math.PI * 0.48)));
        const sc = 0.25 + e * 0.77;
        const alpha = Math.min(1, local * 1.6);
        const edgeGlow = Math.max(0.18, burst * 1.15);

        drawDiamond(s, sc * flip, sc, rot, offX, offY, alpha, edgeGlow);
      }
      if (tNorm > 0.62 && badge) badge.classList.add('show');
    }
    // MIDPOINT HOLD: 100% covered crystal mosaic -> silently swap language & RTL!
    else if (elapsed < SHATTER_MS + HOLD_MS) {
      if (!swapped) {
        swapped = true;
        lang = nextLang;
        renderStaticI18n();
        if (syncScrollPosition) syncScrollPosition();
        document.body.classList.remove('lang-shattering');
        document.body.classList.add('lang-rebuilding');
      }
      for (let i = 0; i < shards.length; i++) {
        drawDiamond(shards[i], 1.02, 1.02, 0, 0, 0, 1, 0.34);
      }
    }
    // ACT 2: Magnetic Reassemble — diamonds crystallize & dissolve from center out revealing new language
    else if (elapsed < TOTAL_MS) {
      if (!swapped) {
        swapped = true;
        lang = nextLang;
        renderStaticI18n();
        if (syncScrollPosition) syncScrollPosition();
        document.body.classList.remove('lang-shattering');
        document.body.classList.add('lang-rebuilding');
      }
      const tNorm = (elapsed - SHATTER_MS - HOLD_MS) / REBUILD_MS;
      if (tNorm > 0.22 && badge) badge.classList.remove('show');

      for (let i = 0; i < shards.length; i++) {
        const s = shards[i];
        const delay = s.dOut * 0.42;
        const local = Math.max(0, Math.min(1, (tNorm - delay) / 0.58));
        if (local >= 1) continue;

        const e = easeInOutQuart(local);
        const inv = 1 - e;
        const burst = Math.sin(local * Math.PI);
        const offX = -s.dx * burst * 0.9;
        const offY = -s.dy * burst * 0.9;
        const rot = -s.spin * burst * 0.85;
        const flip = Math.max(0.12, Math.abs(Math.cos(e * Math.PI * 0.5)));
        const sc = Math.max(0, inv * 1.04);
        const alpha = Math.min(1, inv * 1.45);
        const edgeGlow = Math.max(0.15, burst * 1.25);

        drawDiamond(s, sc * flip, sc, rot, offX, offY, alpha, edgeGlow);
      }
    }
    // DONE
    else {
      ctx.clearRect(0, 0, W, H);
      canvas.classList.remove('active');
      if (badge) badge.classList.remove('show');
      document.body.classList.remove('lang-shattering', 'lang-rebuilding');
      isLangTransitioning = false;
      return;
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

// ============================================================================
// 10. ROUTER & INTERACTIVE BINDINGS
// ============================================================================
function handleHashRoute() {
  const h = location.hash;
  if (h === '#portfolio') {
    openPortfolioOverlay('all', false, activeOverlay?.type === 'portfolio');
  } else if (h.startsWith('#c-')) {
    const sec = h.slice(3);
    if (SECTORS.some((s) => s.id === sec)) {
      openPortfolioOverlay(sec, false, activeOverlay?.type === 'portfolio');
    }
  } else if (h.startsWith('#p-')) {
    const pid = h.slice(3);
    if (PROJECTS.some((p) => p.id === pid)) openProjectOverlay(pid, false);
  } else if (activeOverlay) {
    closeOverlay(false);
  }
}

function initInteractions() {
  // Language toggle (EN <-> AR RTL) with 60fps Diamond Shatter & Reassemble Transition
  $('#langBtn').addEventListener('click', (e) => {
    runDiamondLanguageTransition(e);
  });

  // Open full Portfolio page from Nav or Panel B button
  $('#openPortfolioNav').addEventListener('click', () => openPortfolioOverlay('all', true));
  $('#openAllPortfolio').addEventListener('click', () => openPortfolioOverlay('all', true));

  // Interactive Hero Character click/wave
  const charRig = $('#heroChar');
  if (charRig) {
    charRig.addEventListener('click', triggerCharWaveBurst);
    charRig.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        triggerCharWaveBurst();
      }
    });
  }

  // Copy Email button
  const copyMail = $('#copyMailBtn');
  if (copyMail) {
    copyMail.addEventListener('click', () => {
      copyText(PROFILE.email, t('toastEmail'));
      copyMail.classList.add('copied');
      setTimeout(() => copyMail.classList.remove('copied'), 1800);
    });
  }

  // Copy Developer Phone (Yousef El-Oqili)
  const copyDev = $('#copyDevPhone');
  if (copyDev) {
    copyDev.addEventListener('click', () => {
      copyText(PROFILE.developer.phone, t('toastPhone'));
    });
  }

  window.addEventListener('popstate', handleHashRoute);
  window.addEventListener('hashchange', handleHashRoute);
}

// ============================================================================
// BOOT
// ============================================================================
document.addEventListener('DOMContentLoaded', () => {
  renderStaticI18n();
  initScrollEngine();
  initScrollReveals();
  initDock();
  initClock();
  initLightbox();
  initInteractions();
  initIntro();
  handleHashRoute();
});
