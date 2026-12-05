// Nexus Bank Landing Page — Subtle Interactions & Scroll Reveal
document.addEventListener('DOMContentLoaded', () => {
  // 1. Mobile Navigation Toggle
  const menuBtn = document.getElementById('mobileMenuBtn');
  const mobileMenu = document.getElementById('mobileMenu');

  if (menuBtn && mobileMenu) {
    menuBtn.addEventListener('click', () => {
      const isOpen = mobileMenu.classList.toggle('is-open');
      menuBtn.setAttribute('aria-expanded', String(isOpen));
      mobileMenu.setAttribute('aria-hidden', String(!isOpen));
    });

    mobileMenu.querySelectorAll('a').forEach((link) => {
      link.addEventListener('click', () => {
        mobileMenu.classList.remove('is-open');
        menuBtn.setAttribute('aria-expanded', 'false');
        mobileMenu.setAttribute('aria-hidden', 'true');
      });
    });
  }

  // 2. Smooth Scroll Reveal (progressive enhancement, immediately visible if in viewport)
  const revealItems = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: '0px 0px -30px 0px' }
    );

    revealItems.forEach((el) => observer.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add('is-visible'));
  }

  // 3. Subtle 3D Tilt Parallax on Dual iPhones Cluster
  const cluster = document.querySelector('.phones-cluster');
  const leftPhone = document.querySelector('.iphone--left');
  const rightPhone = document.querySelector('.iphone--right');

  if (cluster && leftPhone && rightPhone && window.matchMedia('(pointer: fine)').matches) {
    cluster.addEventListener('mousemove', (e) => {
      const rect = cluster.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;

      leftPhone.style.transform = `rotateZ(-9.5deg) rotateY(${16 + x * 9}deg) rotateX(${6 - y * 7}deg) translate3d(${x * -8}px, ${y * -6}px, 0)`;
      rightPhone.style.transform = `rotateZ(12.5deg) rotateY(${-15 + x * 9}deg) rotateX(${6 - y * 7}deg) translate3d(${x * 10}px, ${y * -8}px, 0)`;
    });

    cluster.addEventListener('mouseleave', () => {
      leftPhone.style.transform = '';
      rightPhone.style.transform = '';
    });
  }
});

/* ==========================================================================
   anime.js: smooth scroll + the "money flow" scroll scene (Send / Convert /
   Spend / Track). Everything that moves below is driven by anime.js.
   ========================================================================== */
(() => {
  if (!window.anime) return;

  const { animate, createTimeline, createTimer, createScope, onScroll, stagger, utils, svg, eases } = window.anime;
  const docEl = document.documentElement;
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  /* ---------- 1. Smooth scroll (wheel, keys, anchors) ---------- */
  function initSmoothScroll() {
    const fallbackScrollTo = (targetY) => {
      const clamped = utils.clamp(targetY, 0, Math.max(0, docEl.scrollHeight - window.innerHeight));
      window.scrollTo({ top: clamped, behavior: prefersReduced ? 'auto' : 'smooth' });
    };

    if (prefersReduced || !finePointer) return fallbackScrollTo;

    const state = { y: window.scrollY, target: window.scrollY, running: false };
    let jump = null; // anime animation used for anchor jumps
    const maxScroll = () => Math.max(0, docEl.scrollHeight - window.innerHeight);
    const write = () => window.scrollTo(0, state.y);

    // We own every scroll write from here, so the CSS smooth behaviour must not ease them a second time.
    docEl.style.scrollBehavior = 'auto';

    const ticker = createTimer({
      autoplay: false,
      onUpdate: (self) => {
        state.y = utils.damp(state.y, state.target, self.deltaTime, 0.1);
        if (Math.abs(state.target - state.y) < 0.5) {
          state.y = state.target;
          state.running = false;
          write();
          self.pause();
          return;
        }
        write();
      },
    });

    const smoothScrollTo = (targetY) => {
      ticker.pause();
      state.running = false;
      state.y = window.scrollY;
      const to = utils.clamp(targetY, 0, maxScroll());
      if (jump) jump.pause();
      jump = animate(state, {
        y: to,
        duration: utils.clamp(Math.abs(to - state.y) * 0.26, 620, 1450),
        ease: 'inOutQuart',
        onUpdate: write,
        onComplete: () => { state.target = state.y; jump = null; },
      });
    };

    const scrollBy = (delta) => {
      if (jump) { jump.pause(); jump = null; }
      if (!state.running) state.y = state.target = window.scrollY;
      state.target = utils.clamp(state.target + delta, 0, maxScroll());
      state.running = true;
      ticker.play();
    };

    window.addEventListener('wheel', (e) => {
      if (e.ctrlKey || e.defaultPrevented) return; // pinch-zoom and widgets keep their wheel
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
      scrollBy(e.deltaY * unit);
    }, { passive: false });

    window.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const el = document.activeElement;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      const page = window.innerHeight * 0.88;
      const keys = {
        ArrowDown: 110, ArrowUp: -110, PageDown: page, PageUp: -page,
        ' ': e.shiftKey ? -page : page, Home: -Infinity, End: Infinity,
      };
      if (!(e.key in keys)) return;
      if (e.key === ' ' && el && /^(BUTTON|A)$/.test(el.tagName)) return;
      e.preventDefault();
      const d = keys[e.key];
      scrollBy(d === Infinity ? maxScroll() : d === -Infinity ? -maxScroll() : d);
    });

    // Scrollbar drags and anything else we did not cause: follow, don't fight.
    window.addEventListener('scroll', () => {
      if (!state.running && !jump) state.y = state.target = window.scrollY;
    }, { passive: true });

    document.addEventListener('click', (e) => {
      const link = e.target.closest('a[href^="#"]');
      if (!link) return;
      const hash = link.getAttribute('href');
      const dest = hash.length > 1 && document.querySelector(hash);
      if (!dest) return;
      e.preventDefault();
      const to = dest.getBoundingClientRect().top + window.scrollY;
      smoothScrollTo(to);
      history.replaceState(null, '', hash);
    });

    return smoothScrollTo;
  }

  /* ---------- 2. "O que protege cada operação?" scene ---------- */
  // The card intro (copy hugging a small card that grows to fill the screen, big word rising)
  // hands over to a port of reference/aba: orbit nav on the left, sliding copy in the middle and
  // particles that morph between icons on the right. Here scroll drives the step, not the wheel.
  const ABA_ICONS = ['pix', 'paper', 'hands', 'card'];
  const ABA_COLOR = '#1fd65a';

  function createAbaParticles(canvas) {
    const ctx = canvas.getContext('2d');
    // vendor/aba-masks.js declares a top-level const, so it is a global binding, not a window property
    const icons = typeof iconImages !== 'undefined' ? iconImages : null; // eslint-disable-line no-undef
    const shapes = [];
    const seeds = [];
    let seed = 34817;
    const random = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
    for (let i = 0; i < 8200; i++) seeds.push([random(), random(), random(), random()]);

    async function makeShape(name) {
      const mask = document.createElement('canvas');
      mask.width = mask.height = 600;
      const brush = mask.getContext('2d', { willReadFrequently: true });
      brush.fillStyle = 'white';
      brush.fillRect(0, 0, 600, 600);
      const img = new Image();
      img.src = 'data:image/png;base64,' + icons[name];
      await img.decode();
      const scale = 580 / Math.max(img.width, img.height), w = img.width * scale, h = img.height * scale;
      brush.drawImage(img, (600 - w) / 2, (600 - h) / 2, w, h);
      const pixels = brush.getImageData(0, 0, 600, 600).data, points = [];
      for (let y = 0; y < 600; y += 4) for (let x = 0; x < 600; x += 4) {
        if (pixels[(y * 600 + x) * 4] < 140) points.push([(x - 300) / 600, (y - 300) / 600]);
      }
      for (let i = points.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [points[i], points[j]] = [points[j], points[i]]; }
      return points;
    }

    let last = { position: 0, gather: 1 };
    function draw(position = last.position, gather = last.gather) {
      last = { position, gather };
      if (!shapes.length) return;
      const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
      if (!w || !h) return;
      if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
        canvas.width = Math.round(w * ratio);
        canvas.height = Math.round(h * ratio);
      }
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const from = Math.floor(position), to = Math.min(shapes.length - 1, from + 1), t = position - from;
      const mix = t * t * (3 - 2 * t), mobile = innerWidth <= 700;
      // between icons the dots burst into a cloud; before the scene settles they start as one
      const cloud = Math.max(Math.sin(Math.PI * t), 1 - gather);
      const size = Math.min(w * (mobile ? 0.78 : 0.70), h * (mobile ? 0.91 : 0.66));
      const cx = w * (mobile ? 0.50 : 0.518), cy = h * (mobile ? 0.50 : 0.548);
      const a = shapes[from], b = shapes[to], count = Math.max(a.length, b.length);
      ctx.fillStyle = ABA_COLOR;
      for (let i = 0; i < count; i++) {
        const p = a[i % a.length], q = b[i % b.length], s = seeds[i % seeds.length];
        const x = p[0] * (1 - mix) + q[0] * mix + cloud * ((s[0] - 0.5) * 1.23 + 0.1 * Math.sin(t * 7 + s[2] * 6));
        const y = p[1] * (1 - mix) + q[1] * mix + cloud * ((s[1] - 0.5) * 1.05 + 0.11 * Math.cos(t * 6 + s[3] * 6));
        const fade = i >= a.length ? mix : i >= b.length ? 1 - mix : 1;
        ctx.globalAlpha = (0.33 + 0.57 * s[2]) * fade;
        const dot = Math.max(0.85, size * 0.0028) * (1 + 0.22 * cloud);
        ctx.fillRect(cx + x * size, cy + y * size, dot, dot);
      }
      ctx.globalAlpha = 1;
    }

    if (icons) {
      Promise.all(ABA_ICONS.map(makeShape)).then((results) => { shapes.push(...results); draw(); });
    }
    return draw;
  }

  function initFlow(flow, scrollToY) {
    const stage = flow.querySelector('.flow__stage');
    const track = flow.querySelector('.flow__track');
    const introWraps = flow.querySelectorAll('.flow-intro');
    const introLines = flow.querySelectorAll('.flow-intro__line');
    const bigMask = flow.querySelector('.flow-big__mask');
    const bigWord = flow.querySelector('.flow-big__word');
    const abaBg = flow.querySelector('.flow-aba__bg');
    const orbitEl = flow.querySelector('.flow-aba__orbit');
    const buttons = [...orbitEl.querySelectorAll('button')];
    const articles = [...flow.querySelectorAll('.flow-aba__step')];
    const firstTitle = articles[0].querySelector('h3');
    const firstCopy = articles[0].querySelector('p');
    const canvas = flow.querySelector('.flow-aba__particles');
    const drawParticles = createAbaParticles(canvas);

    // Same choreography as reference/aba's render(), fed by a scroll-scrubbed position.
    const scene = { pos: 0, gather: 1 };
    let priorIndex = -1;
    const renderAba = () => {
      const position = scene.pos;
      const active = Math.round(position);
      if (active !== priorIndex) {
        buttons.forEach((b, i) => { b.classList.toggle('active', i === active); b.setAttribute('aria-current', i === active ? 'step' : 'false'); });
        priorIndex = active;
      }
      const radius = orbitEl.offsetWidth / 2;
      for (let i = 0; i < articles.length; i++) {
        const diff = i - position, angle = diff * 0.476, article = articles[i], button = buttons[i];
        button.style.transform = 'translate(' + ((Math.cos(angle) - 1) * radius) + 'px,' + (Math.sin(angle) * radius - button.offsetHeight / 2) + 'px) rotate(' + angle + 'rad)';
        button.style.opacity = 1 - 0.48 * Math.min(1, Math.abs(diff));
        article.style.visibility = Math.abs(diff) >= 1 ? 'hidden' : 'visible';
        article.style.transform = 'translateY(calc(-50% + ' + diff * 67 + 'vh))';
        article.style.opacity = Math.max(0, 1 - Math.abs(diff) * 1.05);
        article.style.filter = 'blur(' + Math.abs(diff) * 9 + 'px)';
        article.setAttribute('aria-hidden', String(active !== i));
      }
      drawParticles(position, scene.gather);
    };

    // Timeline clock (0 to 10600) at which each step is fully settled; clicks scroll there.
    let stepTimes = [4200, 6200, 8000, 10000];
    let timelineLength = 10600;
    buttons.forEach((button, i) => {
      button.addEventListener('click', () => {
        const top = track.getBoundingClientRect().top + window.scrollY;
        const scrollable = Math.max(0, track.offsetHeight - window.innerHeight);
        scrollToY(top + (stepTimes[i] / timelineLength) * scrollable);
      });
    });

    const scope = createScope({
      mediaQueries: { mobile: '(max-width: 820px)', reduce: '(prefers-reduced-motion: reduce)' },
    }).add((self) => {
      const { mobile, reduce } = self.matches;

      /* Measure the untouched layout, with the first step in place. */
      scene.pos = 0;
      scene.gather = 1;
      renderAba();

      // FLIP: where the big word must land to sit exactly on the first step's title.
      const maskBox = bigMask.getBoundingClientRect();
      const wordBox = bigWord.getBoundingClientRect();
      const titleBox = firstTitle.getBoundingClientRect();
      const flipScale = parseFloat(getComputedStyle(firstTitle).fontSize) / parseFloat(getComputedStyle(bigWord).fontSize);
      const flipX = titleBox.left - (maskBox.left + (wordBox.left - maskBox.left) * flipScale);
      const flipY = titleBox.top - (maskBox.top + (wordBox.top - maskBox.top) * flipScale);

      // Reduced motion skips the card intro: the scene starts on the first step,
      // on the shorter track styles.css gives it under the same media query.
      const skip = reduce ? 3400 : 0;
      const at = (t) => t - skip;
      timelineLength = 10600 - skip;
      stepTimes = [4200, 6200, 8000, 10000].map(at);

      const ix0 = mobile ? 7 : 33;
      const iy0 = mobile ? 31 : 30;

      if (reduce) {
        utils.set(stage, { '--ix': 0, '--iy': 0, '--r': 0, '--lp': 0.3 });
        utils.set(bigMask, { opacity: 0 });
      } else {
        scene.gather = 0;
        utils.set(stage, { '--ix': ix0, '--iy': iy0, '--r': 22, '--lp': 0.16 });
        utils.set(introLines, { y: '110%' });
        utils.set(bigWord, { y: '115%' });
        utils.set([abaBg, orbitEl, canvas, firstTitle, firstCopy], { opacity: 0 });
        utils.set(firstCopy, { y: 24 });
        renderAba();

        // The copy around the small card rises in as the section arrives (plays once).
        animate(introLines, {
          y: '0%',
          duration: 1100,
          ease: 'outExpo',
          delay: stagger(140),
          autoplay: onScroll({ target: track, enter: 'bottom-=12% top', repeat: false }),
        });
      }

      /* The scroll-scrubbed timeline. Positions are on a 0 to 10000 scale; 10000 to 10600 is the closing hold. */
      const tl = createTimeline({
        defaults: { ease: 'inOutCubic', duration: 800 },
        autoplay: onScroll({ target: track, enter: 'top top', leave: 'bottom bottom', sync: 0.95 }),
        onRender: renderAba,
      });

      tl.add(stage, { '--lp': 1, duration: 10600 - skip, ease: 'linear' }, 0);

      if (!reduce) {
        tl.add(stage, { '--ix': 0, '--iy': 0, '--r': 0, duration: 2300, ease: 'inOutCubic' }, 0)
          .add(introWraps, { opacity: [1, 0], duration: 700, ease: 'linear' }, 1500)
          .add(bigWord, { y: '0%', duration: 1100, ease: 'outCubic' }, 1200)
          .add(abaBg, { opacity: 1, duration: 900, ease: 'linear' }, 2200)
          .add(bigMask, { x: flipX, y: flipY, scale: flipScale, duration: 1100, ease: 'inOutQuart' }, 2600)
          .add(canvas, { opacity: 1, duration: 700, ease: 'linear' }, 2800)
          .add(scene, { gather: 1, duration: 1400, ease: 'inOutCubic' }, 2800)
          .add(orbitEl, { opacity: 1, duration: 800, ease: 'outCubic' }, 3000)
          .add(firstCopy, { opacity: 1, y: 0, duration: 700, ease: 'outCubic' }, 3250)
          .add(firstTitle, { opacity: 1, duration: 160, ease: 'linear' }, 3620)
          .add(bigMask, { opacity: 0, duration: 160, ease: 'linear' }, 3680);
      }

      // Pix -> Emissão -> Resgate -> Limites, each move eased like the reference's smoothstep.
      tl.add(scene, { pos: 1, duration: 1000, ease: 'inOutQuad' }, at(4900))
        .add(scene, { pos: 2, duration: 1000, ease: 'inOutQuad' }, at(6800))
        .add(scene, { pos: 3, duration: 1000, ease: 'inOutQuad' }, at(8600));
    });

    // Rebuild on real width changes only (mobile URL bars resize the height constantly).
    let lastWidth = window.innerWidth;
    let resizeTimer;
    window.addEventListener('resize', () => {
      if (window.innerWidth === lastWidth) { drawParticles(); return; }
      lastWidth = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => scope.refresh(), 180);
    });
  }

  /* ---------- 3. "Como funciona": horizontal editorial scroll, 6 app screens (anime.js) ---------- */
  function initHorizontalJourney(section, scrollToY) {
    const track = section.querySelector('.hjourney__track');
    const stage = section.querySelector('.hjourney__stage');
    const viewport = section.querySelector('.hjourney__viewport');
    const rail = section.querySelector('.hjourney__rail');
    const spreads = [...section.querySelectorAll('.hj-spread')];
    const tabsBar = section.querySelector('.hjourney__tabs');
    const tabs = [...section.querySelectorAll('[data-hj-goto]')];
    const currentEl = section.querySelector('[data-hj-current]');
    const chapterEl = section.querySelector('[data-hj-chapter]');

    if (!track || !stage || !viewport || !rail || !spreads.length) return;

    let activeIdx = -1;
    const setActiveStep = (idx) => {
      const clamped = utils.clamp(idx, 0, spreads.length - 1);
      if (clamped === activeIdx) return;
      activeIdx = clamped;

      if (currentEl) currentEl.textContent = String(clamped + 1).padStart(2, '0');
      const chName = spreads[clamped].dataset.hjChapterName;
      if (chapterEl && chName) chapterEl.textContent = chName;

      tabs.forEach((btn, i) => {
        const on = i === clamped;
        btn.classList.toggle('is-active', on);
        btn.setAttribute('aria-current', on ? 'step' : 'false');
        if (on && tabsBar) {
          const targetLeft = btn.offsetLeft - tabsBar.clientWidth / 2 + btn.offsetWidth / 2;
          tabsBar.scrollTo({ left: Math.max(0, targetLeft), behavior: prefersReduced ? 'auto' : 'smooth' });
        }
      });
    };

    setActiveStep(0);

    // Click a step pill to glide straight to that screen
    tabs.forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.hjGoto) || 0;
        const spread = spreads[idx];
        if (!spread) return;

        if (window.matchMedia('(max-width: 900px)').matches) {
          const topbarH = section.querySelector('.hjourney__topbar')?.offsetHeight || 56;
          scrollToY(spread.getBoundingClientRect().top + window.scrollY - topbarH);
          setActiveStep(idx);
          return;
        }

        // The opening panel sits before the first screen, so every pill (the first one
        // included) lands with its spread flush against the left edge.
        const viewW = viewport.clientWidth;
        const maxShift = Math.max(1, rail.scrollWidth - viewW);
        const ratio = idx === spreads.length - 1 ? 1 : utils.clamp(spread.offsetLeft, 0, maxShift) / maxShift;

        const trackTop = track.getBoundingClientRect().top + window.scrollY;
        const scrollable = Math.max(0, track.offsetHeight - window.innerHeight);
        scrollToY(trackTop + ratio * scrollable);
      });
    });

    const TIMELINE_DUR = 9000;
    let internalResizeDispatch = false;

    const scope = createScope({
      mediaQueries: { mobile: '(max-width: 900px)', reduce: '(prefers-reduced-motion: reduce)' },
    }).add((self) => {
      const { mobile, reduce } = self.matches;

      if (mobile) {
        track.style.removeProperty('--hj-track-h');
        utils.set(rail, { x: 0 });

        if ('IntersectionObserver' in window) {
          const mobObs = new IntersectionObserver(
            (entries) => {
              entries.forEach((entry) => {
                if (entry.isIntersecting) {
                  const idx = spreads.indexOf(entry.target);
                  if (idx >= 0) setActiveStep(idx);
                }
              });
            },
            { threshold: 0.35 }
          );
          spreads.forEach((sp) => mobObs.observe(sp));
          self.add(() => mobObs.disconnect());
        }
        return;
      }

      // Reset horizontal rail before measuring natural width
      utils.set(rail, { x: 0 });
      const viewW = viewport.clientWidth;
      const maxShift = Math.max(0, rail.scrollWidth - viewW);
      const trackH = Math.round(maxShift + window.innerHeight);
      track.style.setProperty('--hj-track-h', `${trackH}px`);

      // Precompute spread flush snap offsets along the horizontal rail for exact active-step lookup
      const snapShifts = spreads.map((sp, i) =>
        i === spreads.length - 1 ? maxShift : utils.clamp(sp.offsetLeft, 0, maxShift)
      );

      const tl = createTimeline({
        defaults: { ease: 'linear' },
        autoplay: onScroll({
          target: track,
          enter: 'top top',
          leave: 'bottom bottom',
          sync: reduce ? 1 : 0.92,
        }),
        onRender: (anim) => {
          const p = utils.clamp(anim.currentTime / TIMELINE_DUR, 0, 1);
          const currentShift = p * maxShift;
          let best = 0;
          let bestDist = Infinity;
          for (let i = 0; i < snapShifts.length; i++) {
            const d = Math.abs(snapShifts[i] - currentShift);
            if (d < bestDist) {
              bestDist = d;
              best = i;
            }
          }
          setActiveStep(best);
        },
      });

      // Primary 1:1 horizontal pan + bottom progress bar
      tl.add(rail, { x: [0, -maxShift], duration: TIMELINE_DUR, ease: 'linear' }, 0)
        .add(stage, { '--hj-p': [0, 1], duration: TIMELINE_DUR, ease: 'linear' }, 0);

      // As each spread slides in: the "photo" settles from a slight zoom (like the reference's
      // images opening up), the app screen drifts a little, and the text arrives line by line.
      if (!reduce && maxShift > 0) {
        spreads.forEach((sp) => {
          const glow = sp.querySelector('.hj-plate__glow');
          const phone = sp.querySelector('.hj-phone');
          const copy = sp.querySelectorAll('.hj-headline, .hj-lead, .hj-fact, .hj-note');

          const enterShift = Math.max(0, sp.offsetLeft - viewW * 0.95);
          const leaveShift = Math.min(maxShift, sp.offsetLeft + sp.offsetWidth - viewW * 0.05);
          const startAt = (enterShift / maxShift) * TIMELINE_DUR;
          const spanDur = Math.max(400, ((leaveShift - enterShift) / maxShift) * TIMELINE_DUR);
          const arriveDur = Math.min(1100, spanDur * 0.55);

          if (glow) {
            tl.add(glow, { x: [-40, 40], scale: [0.9, 1.1], duration: spanDur, ease: 'linear' }, startAt);
          }
          if (phone) {
            tl.add(phone, { y: [18, -18], duration: spanDur, ease: 'linear' }, startAt);
          }
          if (copy.length) {
            tl.add(
              copy,
              { opacity: [0.2, 1], x: [36, 0], duration: arriveDur * 0.8, ease: 'outCubic' },
              stagger(70, { start: startAt + arriveDur * 0.15 })
            );
          }
        });
      }

      // Notify downstream scroll observers (#wellbeing / ScrollCraft) of the exact track height
      internalResizeDispatch = true;
      window.dispatchEvent(new Event('resize'));
      internalResizeDispatch = false;
    });

    let lastW = window.innerWidth;
    let lastH = window.innerHeight;
    let hjResizeTimer;
    window.addEventListener('resize', () => {
      if (internalResizeDispatch) return;
      if (window.innerWidth === lastW && Math.abs(window.innerHeight - lastH) < 40) return;
      lastW = window.innerWidth;
      lastH = window.innerHeight;
      clearTimeout(hjResizeTimer);
      hjResizeTimer = setTimeout(() => scope.refresh(), 180);
    });
  }

  /* ---------- 3b. Journey plates open like a window as they come into view ---------- */
  // Matches the reference recording: the frame starts as a small, faded window at its own
  // centre and opens out to full size; the picture inside keeps its scale (a clip, not a zoom).
  function initPlateReveal(section) {
    const plates = [...section.querySelectorAll('.hj-plate')];
    if (!plates.length || prefersReduced || !('IntersectionObserver' in window)) return;
    const shown = new Map();
    const play = (plate, open) => {
      if (shown.get(plate) === open) return;
      shown.set(plate, open);
      utils.remove(plate);
      if (open) animate(plate, { '--hj-rv': 1, duration: 650, ease: 'outQuart' });
      else utils.set(plate, { '--hj-rv': 0 });
    };
    utils.set(plates, { '--hj-rv': 0 });
    const io = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) { play(entry.target, true); return; }
        // close again only once it has left ahead of us (right on desktop, below on mobile),
        // so scrolling back replays the opening; plates behind us stay open
        const box = entry.boundingClientRect;
        if (box.left + box.width / 2 > window.innerWidth / 2 || box.top + box.height / 2 > window.innerHeight) play(entry.target, false);
      });
    // threshold 0: the observer measures the clipped (closed) window, i.e. the plate's centre,
    // so this fires once that centre is ~3/4 across the screen, as in the reference
    }, { rootMargin: '0px -22% 0px 0px', threshold: 0 });
    plates.forEach((plate) => io.observe(plate));
  }

  const scrollToY = initSmoothScroll();

  const flow = document.querySelector('.flow');
  if (flow) {
    docEl.classList.add('js-flow');
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => initFlow(flow, scrollToY));
  }

  const hjourney = document.querySelector('.hjourney');
  if (hjourney) {
    docEl.classList.add('js-hjourney');
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { initHorizontalJourney(hjourney, scrollToY); initPlateReveal(hjourney); });
  }
})();


/* ==========================================================================
   First Section Intro: Always start at top on reload + React Bits PixelSwap
   intro (background, navbar, cards) -> React Bits FoldText (hero texts).
   ========================================================================== */
(() => {
  // Always start at the very top whenever the page loads or reloads
  if ('scrollRestoration' in history) {
    history.scrollRestoration = 'manual';
  }
  const forceTop = () => {
    if (window.location.hash) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
    window.scrollTo(0, 0);
  };
  forceTop();
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) forceTop();
  });
  window.addEventListener('beforeunload', () => {
    window.scrollTo(0, 0);
  });

  /* ---------- Exact React Bits PixelSwap Engine (Intro Mode) ---------- */
  const MAX_PIXELS = 600;
  const STEP = 1 / 240;
  const PATTERNS = [
    'pointer',
    'random',
    'center',
    'edges',
    'left-to-right',
    'right-to-left',
    'top-to-bottom',
    'bottom-to-top',
    'diagonal',
    'spiral'
  ];

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const smoothstep = (edge0, edge1, value) => {
    const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  };

  const hash = (index) => {
    let h = Math.imul(index + 1, 0x27d4eb2d);
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };

  const round = (value) => Math.round(value * 10) / 10;

  const buildGrid = (width, height, pixelSize, gap) => {
    let size = pixelSize;
    let columns = Math.max(1, Math.ceil((width + gap) / (size + gap)));
    let rows = Math.max(1, Math.ceil((height + gap) / (size + gap)));
    if (columns * rows > MAX_PIXELS) {
      size = Math.ceil(size * Math.sqrt((columns * rows) / MAX_PIXELS));
      columns = Math.max(1, Math.ceil((width + gap) / (size + gap)));
      rows = Math.max(1, Math.ceil((height + gap) / (size + gap)));
    }
    const stride = size + gap;
    const startX = (width - (columns * stride - gap)) / 2;
    const startY = (height - (rows * stride - gap)) / 2;
    const count = columns * rows;
    const cx = new Float32Array(count);
    const cy = new Float32Array(count);
    const gx = new Float32Array(count);
    const gy = new Float32Array(count);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const index = row * columns + column;
        cx[index] = startX + column * stride + size / 2;
        cy[index] = startY + row * stride + size / 2;
        gx[index] = columns > 1 ? column / (columns - 1) : 0.5;
        gy[index] = rows > 1 ? row / (rows - 1) : 0.5;
      }
    }
    return { count, size, stride, gap, width, height, cx, cy, gx, gy };
  };

  const orderOf = (grid, index, pattern, point) => {
    const x = grid.gx[index];
    const y = grid.gy[index];
    if (pattern === 'random') return hash(index + 11);
    if (pattern === 'center') return Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2;
    if (pattern === 'edges') return 1 - Math.min(x, 1 - x, y, 1 - y) * 2;
    if (pattern === 'left-to-right') return x;
    if (pattern === 'right-to-left') return 1 - x;
    if (pattern === 'top-to-bottom') return y;
    if (pattern === 'bottom-to-top') return 1 - y;
    if (pattern === 'diagonal') return (x + y) / 2;
    if (pattern === 'spiral') {
      const angle = (Math.atan2(y - 0.5, x - 0.5) + Math.PI) / (Math.PI * 2);
      return (angle + Math.hypot(x - 0.5, y - 0.5) / Math.SQRT1_2) / 2;
    }
    const px = point ? point.x : grid.width / 2;
    const py = point ? point.y : grid.height / 2;
    const reach = Math.max(
      Math.hypot(px, py),
      Math.hypot(grid.width - px, py),
      Math.hypot(px, grid.height - py),
      Math.hypot(grid.width - px, grid.height - py),
      1
    );
    return Math.hypot(grid.cx[index] - px, grid.cy[index] - py) / reach;
  };

  const pixelPath = (x, y, half, radius, angle) => {
    if (!angle) {
      const x0 = round(x - half);
      const x1 = round(x + half);
      const y0 = round(y - half);
      const y1 = round(y + half);
      if (radius < 0.2) return `M${x0} ${y0}H${x1}V${y1}H${x0}Z`;
      const r = round(radius);
      return `M${round(x0 + r)} ${y0}H${round(x1 - r)}A${r} ${r} 0 0 1 ${x1} ${round(y0 + r)}V${round(y1 - r)}A${r} ${r} 0 0 1 ${round(x1 - r)} ${y1}H${round(x0 + r)}A${r} ${r} 0 0 1 ${x0} ${round(y1 - r)}V${round(y0 + r)}A${r} ${r} 0 0 1 ${round(x0 + r)} ${y0}Z`;
    }
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const at = (u, v) => `${round(x + u * cos - v * sin)} ${round(y + u * sin + v * cos)}`;
    const h = half;
    if (radius < 0.2) return `M${at(-h, -h)}L${at(h, -h)}L${at(h, h)}L${at(-h, h)}Z`;
    const r = round(radius);
    const k = h - radius;
    return `M${at(-k, -h)}L${at(k, -h)}A${r} ${r} 0 0 1 ${at(h, -k)}L${at(h, k)}A${r} ${r} 0 0 1 ${at(k, h)}L${at(-k, h)}A${r} ${r} 0 0 1 ${at(-h, k)}L${at(-h, -k)}A${r} ${r} 0 0 1 ${at(-k, -h)}Z`;
  };

  function runPixelSwapIntro(root, options = {}) {
    const layer = root?.querySelector('.pixel-swap__layer');
    if (!root || !layer) {
      options.onComplete?.();
      return;
    }

    const s = {
      pattern: PATTERNS.includes(options.pattern) ? options.pattern : 'center',
      pixelSize: Math.max(8, Math.round(options.pixelSize ?? 52)),
      gap: Math.max(0, options.gap ?? 0),
      pixelRadius: clamp(options.pixelRadius ?? 6, 0, 50),
      pixelScale: clamp(options.pixelScale ?? 0, 0, 0.9),
      pixelSpin: (clamp(options.pixelSpin ?? 0, -360, 360) * Math.PI) / 180,
      duration: Math.max(0, options.duration ?? 540),
      pixelDuration: Math.max(60, options.pixelDuration ?? 380),
      randomness: clamp(options.randomness ?? 0.35, 0, 1),
      bounce: clamp(options.bounce ?? 0.28, 0, 1),
      onComplete: options.onComplete
    };

    const setLayer = (visible, clip) => {
      layer.setAttribute('data-visible', String(visible));
      layer.style.clipPath = clip || '';
    };

    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    const width = root.clientWidth;
    const height = root.clientHeight;

    if (reduce || !width || !height) {
      setLayer(true, '');
      s.onComplete?.();
      return;
    }

    const now = performance.now();
    const grid = buildGrid(width, height, s.pixelSize, s.gap);
    const engine = {
      grid,
      value: new Float32Array(grid.count).fill(0),
      velocity: new Float32Array(grid.count),
      flipAt: new Float64Array(grid.count),
      target: new Uint8Array(grid.count).fill(0),
      desired: 1,
      last: now,
      raf: 0
    };

    const orders = new Float32Array(grid.count);
    let first = Infinity;
    for (let i = 0; i < grid.count; i++) {
      orders[i] = orderOf(grid, i, s.pattern, null) * (1 - s.randomness) + hash(i) * s.randomness;
      first = Math.min(first, orders[i]);
    }
    if (first === Infinity) first = 0;
    for (let i = 0; i < grid.count; i++) {
      engine.flipAt[i] = now + Math.max(0, orders[i] - first) * s.duration;
    }

    root.setAttribute('data-swapping', '');
    setLayer(false, '');

    const frame = (ts) => {
      const { value, velocity, flipAt, target } = engine;
      const elapsed = clamp((ts - engine.last) / 1000, 0, 1 / 20);
      engine.last = ts;
      const omega = (Math.PI * 2) / (s.pixelDuration / 1000);
      const zeta = clamp(1 - s.bounce, 0.15, 1);
      const steps = Math.max(1, Math.ceil(elapsed / STEP));
      const dt = elapsed / steps;
      const pop = s.pixelScale;
      const half = grid.size / 2;
      const cover = grid.gap / 2 + 0.5;
      let moving = false;
      let path = '';

      for (let i = 0; i < grid.count; i++) {
        if (ts >= flipAt[i] && target[i] !== engine.desired) {
          target[i] = engine.desired;
          if (target[i] === 1 && value[i] < pop) value[i] = pop;
        }
        let x = value[i];
        let v = velocity[i];
        const goal = target[i];
        for (let n = 0; n < steps; n++) {
          v += (-omega * omega * (x - goal) - 2 * zeta * omega * v) * dt;
          x += v * dt;
        }
        if (goal === 0 && x <= pop) {
          x = 0;
          v = 0;
        }
        if (Math.abs(x - goal) > 0.001 || Math.abs(v) > 0.01 || ts < flipAt[i]) moving = true;
        else {
          x = goal;
          v = 0;
        }
        value[i] = x;
        velocity[i] = v;
        if (x <= 0.002) continue;
        const size = Math.min(x * 1.08, 1.25) * (half + cover * smoothstep(0.6, 0.93, x));
        const radius = Math.min(size, (s.pixelRadius / 50) * size * (1 - smoothstep(0.6, 0.93, x)));
        path += pixelPath(grid.cx[i], grid.cy[i], size, radius, s.pixelSpin * (1 - x));
      }

      setLayer(path !== '', path ? `path('${path}')` : '');

      if (moving) {
        engine.raf = requestAnimationFrame(frame);
      } else {
        root.removeAttribute('data-swapping');
        setLayer(true, '');
        s.onComplete?.();
      }
    };

    engine.raf = requestAnimationFrame(frame);
  }

  /* ---------- Exact React Bits FoldText Engine (GSAP) ---------- */
  const HINGES = {
    top: { origin: '50% 0%', axis: 'rotateX', sign: -1 },
    bottom: { origin: '50% 100%', axis: 'rotateX', sign: 1 },
    left: { origin: '0% 50%', axis: 'rotateY', sign: 1 },
    right: { origin: '100% 50%', axis: 'rotateY', sign: -1 }
  };

  const SLATS = {
    rotateX: {
      origins: ['50% 25%', '50% 75%'],
      clips: ['inset(-40% -20% 50% -20%)', 'inset(50% -20% -40% -20%)']
    },
    rotateY: {
      origins: ['25% 50%', '75% 50%'],
      clips: ['inset(-40% 50% -40% -20%)', 'inset(-40% -20% -40% 50%)']
    }
  };

  const lerpRgb = (a, b, t) => {
    const r = Math.round(a[0] + (b[0] - a[0]) * t);
    const g = Math.round(a[1] + (b[1] - a[1]) * t);
    const bl = Math.round(a[2] + (b[2] - a[2]) * t);
    return `rgb(${r}, ${g}, ${bl})`;
  };

  // Spotlight silver -> bright white -> silver matching Image 2 gradients
  const spotlightColor = (t, edgeRgb, centerRgb) => {
    if (t <= 0.28) return lerpRgb(edgeRgb, centerRgb, t / 0.28);
    if (t >= 0.72) return lerpRgb(centerRgb, edgeRgb, (t - 0.72) / 0.28);
    return `rgb(${centerRgb[0]}, ${centerRgb[1]}, ${centerRgb[2]})`;
  };

  function createFoldText(host, options = {}) {
    if (!host) return { play: () => Promise.resolve() };

    const {
      lines = [],
      splitBy = 'char',
      hinge = 'top',
      foldStyle = 'paper',
      duration = 0.65,
      stagger = 0.032,
      staggerFrom = 'start',
      foldAngle = 92,
      ease = 'power3.out',
      perspective = 700,
      creaseShading = 0.55,
      hoverRefold = false,
      refoldRadius = 140,
      refoldAngle = 45
    } = options;

    const safeHinge = HINGES[hinge] ? hinge : 'top';
    const hingeConfig = HINGES[safeHinge];
    const safeStyle = ['paper', 'blinds', 'flip'].includes(foldStyle) ? foldStyle : 'paper';
    const safeCrease = clamp(creaseShading, 0, 1);
    const safeAngle = clamp(foldAngle, 0, 180);
    const safeStagger = Math.max(0, stagger);
    const safeRadius = Math.max(1, refoldRadius);
    const safeRefold = clamp(refoldAngle, 0, 180);

    // Build FoldText DOM matching React Bits markup
    const fullText = lines.map((l) => l.text).join(' ');
    host.innerHTML = '';
    host.classList.remove('hero-fold-pending');

    const root = document.createElement('span');
    root.className = 'fold-text';
    root.style.setProperty('--fold-perspective', `${Math.max(120, perspective)}px`);

    const sr = document.createElement('span');
    sr.className = 'fold-text-sr-only';
    sr.textContent = fullText;
    root.appendChild(sr);

    const visual = document.createElement('span');
    visual.className = 'fold-text-visual';
    visual.setAttribute('aria-hidden', 'true');

    const makePiece = (content, colorStr) => {
      const seg = document.createElement('span');
      seg.className = 'fold-text-segment';

      const piece = document.createElement('span');
      piece.className = 'fold-text-piece';
      piece.setAttribute('data-fold-hinge', safeHinge);
      piece.setAttribute('data-fold-style', safeStyle);
      piece.style.opacity = '0';
      if (colorStr) piece.style.color = colorStr;

      if (safeStyle === 'blinds') {
        const s1 = document.createElement('span');
        s1.className = 'fold-text-slat';
        s1.setAttribute('data-fold-text', content);
        s1.textContent = content;
        const s2 = document.createElement('span');
        s2.className = 'fold-text-slat';
        s2.setAttribute('data-fold-slat', 'b');
        s2.setAttribute('data-fold-text', content);
        s2.textContent = content;
        piece.appendChild(s1);
        piece.appendChild(s2);
      } else {
        piece.setAttribute('data-fold-text', content);
        piece.textContent = content;
      }

      seg.appendChild(piece);
      return seg;
    };

    lines.forEach((lineObj) => {
      const lineWrap = document.createElement('span');
      lineWrap.className = 'fold-line';
      const text = lineObj.text;
      const totalChars = Math.max(1, text.length - 1);
      let cursor = 0;

      const parts = text.split(/(\s+)/);
      parts.forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) {
          lineWrap.appendChild(document.createTextNode(part));
          cursor += part.length;
          return;
        }
        if (splitBy === 'word') {
          const t = (cursor + part.length / 2) / totalChars;
          const col = lineObj.edgeRgb ? spotlightColor(t, lineObj.edgeRgb, lineObj.centerRgb) : null;
          lineWrap.appendChild(makePiece(part, col));
          cursor += part.length;
          return;
        }
        const wordWrap = document.createElement('span');
        wordWrap.className = 'fold-text-word';
        Array.from(part).forEach((ch) => {
          const t = cursor / totalChars;
          const col = lineObj.edgeRgb ? spotlightColor(t, lineObj.edgeRgb, lineObj.centerRgb) : null;
          wordWrap.appendChild(makePiece(ch, col));
          cursor += 1;
        });
        lineWrap.appendChild(wordWrap);
      });

      visual.appendChild(lineWrap);
    });

    root.appendChild(visual);
    host.appendChild(root);

    const elements = Array.from(root.querySelectorAll('.fold-text-piece'));
    const gsapLib = window.gsap;
    if (!elements.length || !gsapLib) {
      elements.forEach((el) => { el.style.opacity = '1'; });
      return { play: () => Promise.resolve() };
    }

    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const { axis, sign, origin } = hingeConfig;
    const slats = SLATS[axis];
    const unfoldEase = gsapLib.parseEase(reduceMotion ? 'power1.out' : ease) || gsapLib.parseEase('power3.out');
    const foldEase = gsapLib.parseEase(reduceMotion ? 'power1.in' : 'power2.in');
    const angle = reduceMotion ? 0 : safeStyle === 'flip' ? 180 : safeAngle;
    const crease = reduceMotion ? 0 : safeCrease;
    const refold = hoverRefold && !reduceMotion ? safeRefold : 0;
    const lift = safeStyle === 'flip' && !reduceMotion ? 0.45 : 0;
    const unfoldDuration = reduceMotion ? Math.min(duration, 0.22) : duration;
    const staggerVars = { each: reduceMotion ? Math.min(safeStagger, 0.02) : safeStagger, from: staggerFrom };

    const pieces = elements.map((element) => {
      const parts = safeStyle === 'blinds' ? Array.from(element.children) : [element];
      if (safeStyle === 'blinds') {
        element.style.opacity = '1';
        parts.forEach((part, index) => {
          part.style.transformOrigin = slats.origins[index];
          if (index > 0) part.style.clipPath = slats.clips[index];
        });
      } else {
        element.style.transformOrigin = safeStyle === 'flip' ? '50% 50%' : origin;
        element.style.backfaceVisibility = safeStyle === 'flip' ? 'visible' : '';
      }
      return { element, parts, t: 0, f: 0, r: 0, aim: 0 };
    });

    const shade = (progress, tilt) => String(crease * clamp(1 - progress + tilt / 90, 0, 1));

    const render = () => {
      pieces.forEach((piece) => {
        const tilt = piece.r * refold;
        const progress = unfoldEase(piece.t) * (1 - foldEase(piece.f));
        const rise = lift * Math.sin(Math.PI * clamp(progress, 0, 1));
        const turn = `${axis}(${sign * ((1 - progress) * angle + tilt)}deg)`;
        piece.element.style.transform = rise > 0.001 ? `translateZ(${rise}em) ${turn}` : turn;
        piece.element.style.opacity = String(clamp(progress, 0, 1));
        piece.element.style.setProperty('--fold-crease', shade(progress, tilt));
      });
    };

    render();

    // Subtle cursor-proximity refold interaction after unfold completes
    let interactive = false;
    let pointer = null;
    let centers = null;
    let measured = null;
    let relaxing = false;

    const measure = (box) => {
      centers = pieces.map((piece) => {
        const rect = piece.element.parentElement.getBoundingClientRect();
        return { x: rect.left - box.left + rect.width / 2, y: rect.top - box.top + rect.height / 2 };
      });
      measured = { width: box.width, height: box.height };
    };

    const relax = (time, deltaTime) => {
      const step = Math.min(deltaTime, 64) / 1000;
      let moving = false;
      pieces.forEach((piece) => {
        const rate = piece.aim > piece.r ? 14 : 6;
        piece.r += (piece.aim - piece.r) * (1 - Math.exp(-rate * step));
        if (Math.abs(piece.aim - piece.r) > 0.001) moving = true;
        else piece.r = piece.aim;
      });
      render();
      if (!moving) {
        gsapLib.ticker.remove(relax);
        relaxing = false;
      }
    };

    const aim = () => {
      if (!interactive) return;
      const box = root.getBoundingClientRect();
      const near =
        pointer &&
        pointer.x > box.left - safeRadius &&
        pointer.x < box.right + safeRadius &&
        pointer.y > box.top - safeRadius &&
        pointer.y < box.bottom + safeRadius;
      if (near && (!centers || Math.abs(box.width - measured.width) + Math.abs(box.height - measured.height) > 1)) {
        measure(box);
      }
      let changed = false;
      pieces.forEach((piece, index) => {
        let value = 0;
        if (near) {
          const center = centers[index];
          const distance = Math.hypot(box.left + center.x - pointer.x, box.top + center.y - pointer.y) / safeRadius;
          if (distance < 1) value = 1 - distance * distance * (3 - 2 * distance);
        }
        if (value !== piece.aim) changed = true;
        piece.aim = value;
      });
      if (changed && !relaxing) {
        relaxing = true;
        gsapLib.ticker.add(relax);
      }
    };

    if (refold) {
      window.addEventListener('pointermove', (e) => { pointer = { x: e.clientX, y: e.clientY }; aim(); }, { passive: true });
      window.addEventListener('scroll', () => { if (pointer) aim(); }, { passive: true, capture: true });
      document.documentElement.addEventListener('pointerleave', () => { pointer = null; aim(); });
    }

    return {
      play() {
        return new Promise((resolve) => {
          const tl = gsapLib.timeline({
            onUpdate: render,
            onComplete: () => { interactive = true; resolve(); }
          });
          tl.fromTo(pieces, { t: 0, f: 0 }, { t: 1, duration: unfoldDuration, ease: 'none', stagger: staggerVars });
        });
      }
    };
  }

  /* ---------- Phase 3: Hero cards "magician reveal" ----------
     One card appears alone (the other two hidden exactly beneath it, as a deck),
     then it glides aside and the cards behind are fanned out one by one. */
  function revealHeroCards(container) {
    if (!container) return;
    const cards = ['pearl', 'violet', 'black']
      .map((name) => container.querySelector(`.pay-card--${name}`))
      .filter(Boolean);
    const gsapLib = window.gsap;
    const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (!gsapLib || cards.length < 3) {
      container.classList.remove('hero-cards--pending');
      return;
    }

    if (reduceMotion) {
      gsapLib.set(cards, { opacity: 0 });
      container.classList.remove('hero-cards--pending');
      gsapLib.to(cards, { opacity: 1, duration: 0.5, ease: 'power1.out' });
      return;
    }

    // Final poses come straight from the stylesheet
    const keys = ['--tx', '--ty', '--rx', '--ry', '--rz'];
    const finals = cards.map((card) => {
      const cs = getComputedStyle(card);
      const pose = { '--s': 1 };
      keys.forEach((k) => { pose[k] = parseFloat(cs.getPropertyValue(k)) || 0; });
      return pose;
    });

    // The "deck": every card squared up on one spot, slightly right of center
    const deck = { '--tx': 0.12, '--ty': 0.24, '--rx': 14, '--ry': -10, '--rz': -16 };
    const [front, middle, back] = cards;

    gsapLib.set(front, { ...deck, '--ty': deck['--ty'] + 0.1, '--s': 0.9, opacity: 0 });
    // the back cards sit a hair smaller so no edge peeks out from under the front card
    gsapLib.set([middle, back], { ...deck, '--s': 0.985, opacity: 0 });
    // Hold the idle float still while stacked, so no card peeks out of the deck
    cards.forEach((card) => { card.style.animation = 'none'; });
    container.classList.remove('hero-cards--pending');
    // Each card starts floating from its rest position the moment it lands (no jump),
    // and the staggered landings keep the three floats naturally out of phase
    const land = (card) => () => {
      card.style.animation = '';
      card.style.animationDelay = '0s';
    };

    const tl = gsapLib.timeline();
    const { '--s': _ignored, ...frontFinal } = finals[0];

    // 1. The single card materialises
    tl.to(front, { ...deck, '--s': 1, opacity: 1, duration: 0.24, ease: 'expo.out' })
      // the hidden deck is quietly placed underneath
      .set([middle, back], { opacity: 1 }, 0.11)
      // 2. A short beat, then the smooth spread
      .addLabel('spread', '+=0.03')
      .to(front, { ...frontFinal, duration: 0.36, ease: 'power3.inOut', onComplete: land(front) }, 'spread')
      // a slight lift while the card is drawn aside, as if picked up by the hand
      .to(front, { '--s': 1.035, duration: 0.18, ease: 'sine.inOut', yoyo: true, repeat: 1 }, 'spread')
      .to(middle, { ...finals[1], duration: 0.33, ease: 'power3.inOut', onComplete: land(middle) }, 'spread+=0.07')
      .to(back, { ...finals[2], duration: 0.31, ease: 'power3.inOut', onComplete: land(back) }, 'spread+=0.14');
  }

  /* ---------- Orchestrate Phase 1 (PixelSwap) -> Phase 2 (FoldText) ---------- */
  document.addEventListener('DOMContentLoaded', () => {
    forceTop();

    const pixelRoot = document.getElementById('heroPixelSwap');
    const titleEl = document.getElementById('heroFoldTitle');
    const subtitleEl = document.getElementById('heroFoldSubtitle');
    const heroCards = document.getElementById('heroCards');

    const titleFold = createFoldText(titleEl, {
      lines: [
        { text: 'Do Pix à cota', edgeRgb: [169, 167, 177], centerRgb: [255, 255, 255] },
        { text: 'em 60s', edgeRgb: [141, 139, 149], centerRgb: [230, 229, 236] }
      ],
      splitBy: 'char',
      hinge: 'top',
      foldStyle: 'paper',
      duration: 0.36,
      stagger: 0.013,
      foldAngle: 92,
      ease: 'power3.out',
      perspective: 700,
      creaseShading: 0.55,
      hoverRefold: true,
      refoldRadius: 130,
      refoldAngle: 38
    });

    const subtitleFold = createFoldText(subtitleEl, {
      lines: [
        { text: 'O Nexus usa um método de pagamento que a maioria dos brasileiros usam hoje em dia, o Pix. Apresentamos através desse projeto uma porta de entrada para o primeiro investimento através do que grande parte da nação já está acostumada. Sem instalar carteira, frase de recuperação e com um recibo que qualquer pessoa pode conferir.' }
      ],
      splitBy: 'word',
      hinge: 'top',
      foldStyle: 'paper',
      duration: 0.31,
      stagger: 0.0075,
      foldAngle: 86,
      ease: 'power3.out',
      perspective: 700,
      creaseShading: 0.45
    });

    const startIntro = () => {
      forceTop();
      runPixelSwapIntro(pixelRoot, {
        pattern: 'center',
        pixelSize: 52,
        gap: 0,
        pixelRadius: 6,
        pixelScale: 0,
        pixelSpin: 0,
        duration: 420,
        pixelDuration: 290,
        randomness: 0.35,
        bounce: 0.28,
        onComplete: () => {
          const titleDone = titleFold.play();
          const subtitleDone = new Promise((resolve) => {
            setTimeout(() => subtitleFold.play().then(resolve), 130);
          });
          // Phase 3: once both texts have fully unfolded, the magician card reveal
          Promise.all([titleDone, subtitleDone]).then(() => revealHeroCards(heroCards));
        }
      });
    };

    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(startIntro);
    } else {
      startIntro();
    }
  });
})();


/* ==========================================================================
   ScrollCraft Engine Mount + Anime.js Scroll Choreography
   (Hero depth exit -> Section 2 real counters -> Section 3 Money Flow ->
    Section 4 editorial reveal & 3D iPhone convergence -> Section 5 Footer)
   ========================================================================== */
(() => {
  const prefersReduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.addEventListener('DOMContentLoaded', () => {
    // 1. Mount ScrollCraft runtime (drives progress bar, data-sc-in, stagger,
    //    data-sc-parallax, data-sc-reveal, data-sc-spotlight, data-sc-magnet,
    //    data-sc-tilt, and data-sc-drift)
    if (window.ScrollCraft && typeof window.ScrollCraft.mount === 'function') {
      window.ScrollCraft.mount(document);
    }

    if (!window.anime) return;
    const { animate, createTimeline, onScroll, stagger, utils } = window.anime;

    // 2. Leaving Section 1 (Hero): multi-plane scroll depth exit
    //    Each debit card travels at a distinct rate while hero copy recedes softly.
    const heroStage = document.getElementById('heroPixelSwap');
    const heroContent = document.querySelector('.hero__content');
    const cardPearl = document.querySelector('.pay-card--pearl');
    const cardViolet = document.querySelector('.pay-card--violet');
    const cardBlack = document.querySelector('.pay-card--black');
    const sectionBridge = document.querySelector('.section-bridge');

    if (!prefersReduced && heroStage && heroContent) {
      const heroExitTl = createTimeline({
        defaults: { ease: 'linear', duration: 1000 },
        autoplay: onScroll({
          target: heroStage,
          enter: 'top top',
          leave: 'bottom top',
          sync: 0.9
        })
      });

      heroExitTl.add(heroContent, { y: [0, -54], opacity: [1, 0.22] }, 0);
      if (cardPearl) heroExitTl.add(cardPearl, { '--sc-card-y': ['0px', '-64px'] }, 0);
      if (cardViolet) heroExitTl.add(cardViolet, { '--sc-card-y': ['0px', '-28px'] }, 0);
      if (cardBlack) heroExitTl.add(cardBlack, { '--sc-card-y': ['0px', '22px'] }, 0);
      if (sectionBridge) heroExitTl.add(sectionBridge, { opacity: [0.45, 1] }, 0);
    }

    // 3. Section 2 (#how-it-works): real Brazilian-formatted stat counters
    //    Fires once when the 3 cards enter view (cubic/quart ease-out over 1400ms).
    const statEls = Array.from(document.querySelectorAll('[data-stat-target]'));
    if (statEls.length) {
      const formatBr = (val, decimals, suffix) => {
        const formatted = val.toLocaleString('pt-BR', {
          minimumFractionDigits: decimals,
          maximumFractionDigits: decimals
        });
        return suffix ? `${formatted}${suffix}` : formatted;
      };

      const runCounter = (el, delayMs) => {
        const target = parseFloat(el.dataset.statTarget) || 0;
        const decimals = parseInt(el.dataset.statDecimals || '0', 10);
        const suffix = el.dataset.statSuffix || '';
        if (prefersReduced) {
          el.textContent = formatBr(target, decimals, suffix);
          return;
        }
        const state = { v: 0 };
        el.textContent = formatBr(0, decimals, suffix);
        animate(state, {
          v: target,
          duration: 1450,
          delay: delayMs,
          ease: 'outQuart',
          onUpdate: () => {
            el.textContent = formatBr(state.v, decimals, suffix);
          },
          onComplete: () => {
            el.textContent = formatBr(target, decimals, suffix);
          }
        });
      };

      const pathGrid = document.querySelector('.path-grid');
      // Desktop: cards are hidden until they drop in (see the stat-card block at
      // the end of this file), so each counter starts when its own card lands.
      const statsSequenced = window.matchMedia(
        '(min-width: 901px) and (min-height: 590px) and (prefers-reduced-motion: no-preference)'
      ).matches;
      if (pathGrid && statsSequenced) {
        pathGrid.addEventListener('stat:landed', (event) => {
          const statEl = event.target.querySelector('[data-stat-target]');
          if (statEl) runCounter(statEl, 0);
          const icon = event.target.querySelector('.process-card__icon');
          if (icon) animate(icon, { scale: [0.75, 1], opacity: [0, 1], duration: 600, ease: 'outBack' });
        });
      } else if (pathGrid && 'IntersectionObserver' in window) {
        const statObserver = new IntersectionObserver(
          (entries) => {
            entries.forEach((entry) => {
              if (!entry.isIntersecting) return;
              statEls.forEach((el, idx) => runCounter(el, idx * 140));
              if (!prefersReduced) {
                animate('.path-grid .process-card__icon', {
                  scale: [0.75, 1],
                  opacity: [0, 1],
                  duration: 700,
                  delay: stagger(110),
                  ease: 'outBack'
                });
              }
              statObserver.unobserve(entry.target);
            });
          },
          { rootMargin: '0px 0px -14% 0px', threshold: 0.25 }
        );
        statObserver.observe(pathGrid);
      } else {
        statEls.forEach((el, idx) => runCounter(el, idx * 140));
      }
    }

    // 4. Section 4 (#wellbeing): staggered masked line-rise + scroll-scrubbed
    //    3D iPhone convergence into the center stage.
    const wellbeingLines = document.querySelectorAll(
      '.wellbeing-header__line-1, .wellbeing-header__line-2, .wellbeing-header__line-3'
    );
    const wellbeingSection = document.getElementById('wellbeing');

    if (!prefersReduced && wellbeingSection && wellbeingLines.length) {
      utils.set(wellbeingLines, { y: '108%', opacity: 0 });
      animate(wellbeingLines, {
        y: '0%',
        opacity: 1,
        duration: 1050,
        ease: 'outExpo',
        delay: stagger(130),
        autoplay: onScroll({
          target: wellbeingSection,
          enter: 'bottom-=18% top',
          repeat: false
        })
      });
    }

    const showcaseStage = document.querySelector('.showcase-stage');
    const leftPhone = document.querySelector('.iphone--left');
    const rightPhone = document.querySelector('.iphone--right');

    if (!prefersReduced && showcaseStage && leftPhone && rightPhone) {
      const phonesTl = createTimeline({
        defaults: { ease: 'inOutCubic', duration: 1000 },
        autoplay: onScroll({
          target: showcaseStage,
          enter: 'bottom-=8% top',
          leave: 'top+=18% top',
          sync: 0.9
        })
      });

      phonesTl
        .add(leftPhone, { '--sx': ['-44px', '0px'], '--sy': ['58px', '0px'], opacity: [0.35, 1] }, 0)
        .add(rightPhone, { '--sx': ['48px', '0px'], '--sy': ['-46px', '0px'], opacity: [0.35, 1] }, 0);
    }
  });
})();

/* Section 2 (#how-it-works): the heading shows alone, then lifts away as the
   three stat cards drop in from above, one by one, and settle in their slots. */
(() => {
  const section = document.querySelector('#how-it-works');
  if (!section) return;
  if (!window.gsap || !window.ScrollTrigger) {
    // Without GSAP the cards would stay hidden: fall back to the static layout.
    document.documentElement.classList.remove('js');
    return;
  }
  gsap.registerPlugin(ScrollTrigger);
  const header = section.querySelector('.path-section__header');
  const cards = gsap.utils.toArray(section.querySelectorAll('.process-card'));

  const media = gsap.matchMedia();

  media.add('(min-width: 901px) and (min-height: 590px) and (prefers-reduced-motion: no-preference)', () => {
    // Points along the pinned stretch (0 = stage pins, 1 = stage releases).
    const travel = () => section.offsetHeight - window.innerHeight;
    const at = (p) => () => `top+=${Math.round(travel() * p)} top`;

    // 1. Heading: holds still for a moment, then rises and fades out.
    gsap.timeline({
      scrollTrigger: { trigger: section, start: at(0.1), end: at(0.36), scrub: 0.6, invalidateOnRefresh: true }
    }).to(header, { y: '-22vh', opacity: 0, filter: 'blur(6px)', ease: 'power1.in' });

    // 2. Cards: each falls in big and translucent, then slams into its slot.
    const drops = [
      { x: '6vw', y: '-16vh', r: 8 },
      { x: '-5vw', y: '-18vh', r: -6 },
      { x: '7vw', y: '-14vh', r: 9 }
    ];

    cards.forEach((card, i) => {
      const d = drops[i % drops.length];
      let tween;

      const drop = () => {
        if (tween) tween.kill();
        card.classList.remove('is-landed');
        tween = gsap.timeline()
          .fromTo(card,
            { x: d.x, y: d.y, rotation: d.r, scale: 1.6, opacity: 0 },
            { x: 0, y: 0, rotation: 0, scale: 1, duration: 0.5, ease: 'power3.in' })
          .to(card, { opacity: 0.4, duration: 0.2, ease: 'none' }, 0)
          .to(card, { opacity: 1, duration: 0.12, ease: 'none' }, 0.38)
          .add(() => card.dispatchEvent(new CustomEvent('stat:landed', { bubbles: true })), 0.5)
          .to(card, { scale: 0.97, duration: 0.07, ease: 'power1.out' })
          .to(card, { scale: 1, duration: 0.4, ease: 'back.out(3)' })
          .add(() => {
            gsap.set(card, { clearProps: 'transform' });
            card.classList.add('is-landed');
          });
      };

      const lift = () => {
        if (tween) tween.kill();
        card.classList.remove('is-landed');
        tween = gsap.to(card, {
          y: '-8vh', scale: 1.25, rotation: d.r * 0.6, opacity: 0,
          duration: 0.3, ease: 'power2.in'
        });
      };

      ScrollTrigger.create({
        trigger: section,
        start: at(0.42 + i * 0.12),
        end: 'max',
        invalidateOnRefresh: true,
        onEnter: drop,
        onLeaveBack: lift
      });
    });

    return () => {
      cards.forEach((card) => card.classList.remove('is-landed'));
      gsap.set([header, ...cards], { clearProps: 'transform,opacity,filter' });
    };
  });

  media.add('(max-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
    cards.forEach((card, i) => gsap.from(card, {
      scrollTrigger: { trigger: card, start: 'top 98%', end: 'top 67%', scrub: true },
      y: 32, rotation: i % 2 ? 4 : -4, rotationX: -14, transformPerspective: 700,
      transformOrigin: '50% 100%', opacity: 0.25
    }));
  });
})();

/* Section 3.75 (#what-we-do): each card's tags drop from above and bounce into a pile. */
(() => {
  const section = document.querySelector('#what-we-do');
  if (!section || !window.gsap || !window.ScrollTrigger) return;
  gsap.registerPlugin(ScrollTrigger);

  gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
    section.querySelectorAll('.wwd-card').forEach((card) => {
      const tags = card.querySelectorAll('.wwd-tag');
      gsap.set(tags, { y: () => -card.offsetHeight, opacity: 0 });
      ScrollTrigger.create({
        trigger: card,
        start: 'top 70%',
        once: true,
        onEnter: () => {
          gsap.to(tags, {
            y: 0,
            opacity: 1,
            duration: 1.1,
            ease: 'bounce.out',
            stagger: 0.09,
            overwrite: true
          });
        }
      });
    });
    return () => gsap.set(section.querySelectorAll('.wwd-tag'), { clearProps: 'transform,opacity' });
  });
})();
