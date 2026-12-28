/* ==========================================================================
   Tell Ours Studio — site.js
   Shared chrome (header, menu, footer, cursor, grain, theater) + page modules.
   ========================================================================== */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const html = document.documentElement;
  const page = document.body.dataset.page;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const hasGsap = !!window.gsap;
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const esc = (s = '') => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  html.classList.add('js');
  if (hasGsap && window.ScrollTrigger) gsap.registerPlugin(ScrollTrigger);

  /* ------------------------------------------------------------ Vimeo */
  const Vimeo = {
    src(v, { bg = false, autoplay = false, start, quality = '720p' } = {}) {
      const p = new URLSearchParams({ dnt: 1, title: 0, byline: 0, portrait: 0, playsinline: 1, autopause: 0 });
      if (v.hash) p.set('h', v.hash);
      if (bg) { p.set('autoplay', 1); p.set('muted', 1); p.set('loop', 1); p.set('controls', 0); p.set('quality', quality); }
      else { p.set('color', 'ff4f1a'); if (autoplay) p.set('autoplay', 1); }
      const t = start ?? (bg ? (v.previewStart ?? v.start) : v.start);
      return `https://player.vimeo.com/video/${v.id}?${p}${t ? `#t=${t}s` : ''}`;
    },
    /* Mount a muted looping background film into `.vframe`; it fades in only once frames are playing. */
    mountBg(frame, v, ratio, quality) {
      if (!frame || frame.dataset.mounted || reduced) return;
      frame.dataset.mounted = '1';
      if (ratio) frame.style.setProperty('--r', ratio);
      const ifr = document.createElement('iframe');
      ifr.src = Vimeo.src(v, { bg: true, quality });
      ifr.allow = 'autoplay; fullscreen; picture-in-picture';
      ifr.tabIndex = -1;
      ifr.setAttribute('aria-hidden', 'true');
      ifr.title = '';
      frame.appendChild(ifr);
      if (window.Vimeo && window.Vimeo.Player) {
        try {
          const pl = new window.Vimeo.Player(ifr);
          pl.on('playing', () => frame.classList.add('is-live'));
          frame._player = pl;
        } catch (e) { setTimeout(() => frame.classList.add('is-live'), 1500); }
      } else ifr.addEventListener('load', () => setTimeout(() => frame.classList.add('is-live'), 900));
    },
    unmount(frame) {
      if (!frame || !frame.dataset.mounted) return;
      frame.classList.remove('is-live');
      setTimeout(() => {
        if (frame.classList.contains('is-live')) return;
        try { frame._player && frame._player.destroy(); } catch (e) { /* noop */ }
        frame.innerHTML = '';
        delete frame.dataset.mounted;
      }, 700);
    },
  };
  /* ------------------------------------------------------------ native loops
     Silent MP4 loops in three sizes (720 / 1080 / 2160) on the media CDN, each with 0.5 s
     keyframes. Rules:
     - cards: 720p, or 1080p when the card is wide on a sharp screen; streamed, cached a year
     - hero + capability stage ("feature"): start on 1080p at once, then quietly download the
       best size for this screen into memory and switch to it at the next replay; from then on
       every replay plays from memory, so the loop point never touches the network
     - Data Saver / slow connections: 720p only
     The poster under each video is its exact first frame, so a start, a replay or a size
     switch is invisible. */
  const conn = navigator.connection || {};
  const saver = !!conn.saveData || /(^|-)(2g|3g)$/.test(conn.effectiveType || '');
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const loopUrl = (slug, tier) => `${TO.mediaBase}${slug}-${tier}.mp4`;
  const memory = []; // frames currently holding a loop in memory (blob), newest last
  const Loop = {
    tier(frame, max, feature) {
      if (saver) return 720;
      const px = (feature ? innerWidth : frame.getBoundingClientRect().width || innerWidth / 3) * dpr;
      if (feature) return max >= 2160 && px >= 2400 ? 2160 : px > 900 ? 1080 : 720;
      return px > 1400 && max >= 1080 ? 1080 : 720;
    },
    mount(frame, slug, { feature = false } = {}) {
      if (!frame || reduced || !slug) return;
      let v = frame._video;
      if (!v) {
        const max = TO.loops[slug] || 1080;
        const want = Loop.tier(frame, max, feature);
        const first = feature ? Math.min(want, 1080) : want;
        v = document.createElement('video');
        Object.assign(v, { muted: true, loop: true, playsInline: true, preload: 'auto', poster: `assets/loops/${slug}-0.jpg`, src: loopUrl(slug, first) });
        v.setAttribute('muted', ''); v.setAttribute('playsinline', ''); v.setAttribute('aria-hidden', 'true'); v.tabIndex = -1;
        v.className = 'loop';
        v.addEventListener('playing', () => frame.classList.add('is-live'));
        frame.appendChild(v);
        frame._video = v;
        frame.dataset.mounted = 'loop';
      }
      if (feature && !saver && window.fetch && window.URL && !frame._blob && !frame._fetching) Loop.remember(frame, slug, Loop.tier(frame, TO.loops[slug] || 1080, true));
      v.play().catch(() => {});
      if (v.readyState > 2) frame.classList.add('is-live');
    },
    // Download the best size into memory; swap it in exactly at the next replay (frame 0 → identical poster).
    remember(frame, slug, tier) {
      const v = frame._video;
      frame._fetching = true;
      fetch(loopUrl(slug, tier), { mode: 'cors' }).then((r) => (r.ok ? r.blob() : Promise.reject(r.status))).then((blob) => {
        frame._fetching = false;
        frame._pending = URL.createObjectURL(blob);
        let last = v.currentTime;
        const onTime = () => {
          if (!frame._pending) return;
          const t = v.currentTime;
          const wrapped = t < last - 0.5;
          last = t;
          if (!wrapped && !v.paused) return;
          v.removeEventListener('timeupdate', onTime); v.removeEventListener('pause', onTime);
          const playing = !v.paused;
          v.src = frame._pending; frame._blob = frame._pending; frame._pending = null;
          if (playing) v.play().catch(() => {});
          memory.push(frame);
          let guard = memory.length; while (memory.length > 4 && guard-- > 0) Loop.forget(memory.shift()); // playing loops are skipped
        };
        v.addEventListener('timeupdate', onTime);
        v.addEventListener('pause', onTime, { once: true }); // off screen: swap while nobody is looking
        if (v.paused) onTime();
      }).catch(() => { frame._fetching = false; /* keep streaming the 1080p file */ });
    },
    // Free memory held by a loop that is off screen; it falls back to streaming if shown again.
    forget(frame) {
      if (!frame || !frame._blob || !frame._video) return;
      if (!frame._video.paused) { memory.push(frame); return; }
      const slug = frame._video.poster.split('/').pop().replace(/-0\.jpg$/, '');
      frame._video.src = loopUrl(slug, 1080);
      URL.revokeObjectURL(frame._blob);
      frame._blob = null;
    },
    pause(frame) {
      if (!frame || !frame._video) return;
      frame._video.pause();
    },
  };
  // One entry point for "make this frame move": native loop when we have one, Vimeo otherwise.
  const Bg = {
    mount(frame, f, opts = {}) { if (f.loop) Loop.mount(frame, f.slug, { feature: true }); else Vimeo.mountBg(frame, f.vimeo, ratioOf(f), opts.quality); },
    stop(frame, opts = {}) {
      if (!frame) return;
      if (frame._video) { if (opts.keep) Loop.pause(frame); else { frame.classList.remove('is-live'); Loop.pause(frame); } }
      else Vimeo.unmount(frame);
    },
  };

  // The full film with sound: YouTube when the film lives there, Vimeo otherwise.
  const playerSrc = (it) => (it.youtube
    ? `https://www.youtube-nocookie.com/embed/${it.youtube}?autoplay=1&rel=0&playsinline=1&modestbranding=1`
    : Vimeo.src(it.vimeo, { autoplay: true }));
  const playerFrame = (it) => `<iframe src="${playerSrc(it)}" allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen title="${esc(it.title)}"></iframe>`;
  /* ------------------------------------------------------------ the Tell Ours player
     Plays our own copy of a film (film.file) with the site's controls: chapters on the scrub bar,
     1080p / 720p, sound, full screen, keyboard. If our copy can't play, it hands over to YouTube/Vimeo. */
  const clock = (s) => `${Math.floor(s / 60)}:${pad(Math.floor(s % 60))}`;
  const ICON = {
    play: '<path d="M7 4.5v15l12.5-7.5z"/>', pause: '<path d="M6.5 5h4v14h-4zM13.5 5h4v14h-4z"/>',
    sound: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    muted: '<path d="M4 9.5v5h3.5L12 19V5L7.5 9.5z"/><path d="M15.5 9.5l5 5M20.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
    full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2"/>',
  };
  const icon = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${ICON[n]}</svg>`;
  function mountPlayer(box, it, onChapter) { // onChapter(index): called when playback enters a chapter
    if (!it.file) { box.innerHTML = playerFrame(it); return null; }
    const ch = it.chapters || [];
    const wide = Math.max(screen.width, screen.height) * dpr;
    let tier = saver || wide < 1700 ? 720 : 1080;
    box.innerHTML = `
      <div class="tp is-loading" role="group" aria-label="${esc(it.title)}, film player">
        <video playsinline preload="auto" poster="${it.poster}"></video>
        ${it.reel ? '<span class="tp__film" aria-hidden="true"></span>' : ''}
        <button class="tp__big" aria-label="Play"><span class="tri"></span></button>
        <div class="tp__bar">
          <div class="tp__scrub" role="slider" tabindex="0" aria-label="Seek" aria-valuemin="0" aria-valuenow="0" aria-valuetext="0:00">
            <span class="tp__track"><i class="tp__buf"></i><i class="tp__pos"></i></span><span class="tp__ticks"></span><span class="tp__tip mono" hidden></span>
          </div>
          <div class="tp__row mono">
            <button data-tp="play" aria-label="Play">${icon('play')}</button>
            <button data-tp="mute" aria-label="Mute">${icon('sound')}</button>
            <span class="tp__time">0:00 / ${it.runtime || '0:00'}</span>
            <span class="tp__now"></span>
            <button data-tp="tier" class="tp__tier" aria-label="Picture quality"></button>
            <button data-tp="full" aria-label="Full screen">${icon('full')}</button>
          </div>
        </div>
      </div>`;
    const el = $('.tp', box), v = $('video', el), scrub = $('.tp__scrub', el), tip = $('.tp__tip', el);
    const btn = (k) => $(`[data-tp="${k}"]`, el);
    const url = (t) => `${TO.filmBase}${it.file}-${t}.mp4`;
    const dur = () => (isFinite(v.duration) && v.duration > 0 ? v.duration : 0);
    const chapterAt = (t) => ch.reduce((a, c) => (t >= c[0] - 0.05 ? c : a), ch[0]);
    const setTier = (t) => { tier = t; btn('tier').textContent = t + 'p'; };
    const toggle = () => (v.paused ? v.play().catch(() => {}) : v.pause());
    const seek = (t) => { v.currentTime = Math.max(0, Math.min(dur() - 0.1, t)); wake(); };
    let hide, shown = null, dragging = false;
    function wake() {
      el.classList.remove('is-idle');
      clearTimeout(hide);
      hide = setTimeout(() => { if (!v.paused && !dragging && !el.contains(document.querySelector('.tp :focus-visible'))) el.classList.add('is-idle'); }, 2600);
    }
    function paint() {
      const d = dur(), t = v.currentTime;
      if (!d) return;
      $('.tp__pos', el).style.transform = `scaleX(${t / d})`;
      const b = v.buffered; let end = 0;
      for (let i = 0; i < b.length; i++) if (b.start(i) <= t + 0.5 && b.end(i) > end) end = b.end(i);
      $('.tp__buf', el).style.transform = `scaleX(${end / d})`;
      $('.tp__time', el).textContent = `${clock(t)} / ${clock(Math.round(d))}`;
      scrub.setAttribute('aria-valuemax', Math.round(d));
      scrub.setAttribute('aria-valuenow', Math.round(t));
      const c = ch.length ? chapterAt(t) : null;
      scrub.setAttribute('aria-valuetext', clock(t) + (c ? ', ' + c[1] : ''));
      if (c && c !== shown) {
        shown = c;
        $('.tp__now', el).textContent = c[1];
        const lab = $('.tp__film', el); // the reel names each film as it comes up, full screen too
        if (lab) { lab.innerHTML = `<b>${esc(c[1])}</b><i class="mono">${pad(ch.indexOf(c) + 1)} / ${pad(ch.length)}</i>`; lab.classList.remove('is-on'); void lab.offsetWidth; lab.classList.add('is-on'); }
        onChapter && onChapter(ch.indexOf(c));
      }
    }
    function fallback() { // our copy failed: hand over to the public upload
      if (it.onFail) { it.onFail(); return; }
      if (!it.youtube && !it.vimeo) return;
      box.innerHTML = playerFrame(it);
    }
    v.addEventListener('loadedmetadata', () => {
      $('.tp__ticks', el).innerHTML = ch.slice(1).map(([t]) => `<i style="left:${(t / dur()) * 100}%"></i>`).join('');
      paint();
    });
    v.addEventListener('timeupdate', paint);
    v.addEventListener('progress', paint);
    v.addEventListener('waiting', () => el.classList.add('is-loading'));
    ['playing', 'canplay', 'seeked'].forEach((e) => v.addEventListener(e, () => el.classList.remove('is-loading')));
    v.addEventListener('play', () => { el.classList.add('is-playing'); btn('play').innerHTML = icon('pause'); btn('play').setAttribute('aria-label', 'Pause'); wake(); });
    v.addEventListener('pause', () => { el.classList.remove('is-playing', 'is-idle'); btn('play').innerHTML = icon('play'); btn('play').setAttribute('aria-label', 'Play'); });
    v.addEventListener('volumechange', () => { const m = v.muted || !v.volume; btn('mute').innerHTML = icon(m ? 'muted' : 'sound'); btn('mute').setAttribute('aria-label', m ? 'Turn sound on' : 'Mute'); });
    v.addEventListener('error', () => { if (v.error) fallback(); });
    v.addEventListener('click', () => { if (!fine && !v.paused && el.classList.contains('is-idle')) wake(); else toggle(); });
    $('.tp__big', el).addEventListener('click', toggle);
    btn('play').addEventListener('click', toggle);
    btn('mute').addEventListener('click', () => { v.muted = !v.muted; });
    btn('tier').addEventListener('click', () => {
      const t = v.currentTime, on = !v.paused;
      setTier(tier === 1080 ? 720 : 1080);
      el.classList.add('is-loading');
      v.src = url(tier);
      v.addEventListener('loadedmetadata', () => { v.currentTime = t; if (on) v.play().catch(() => {}); }, { once: true });
    });
    btn('full').addEventListener('click', () => {
      if (document.fullscreenElement || document.webkitFullscreenElement) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else if (el.requestFullscreen) el.requestFullscreen().catch(() => {});
      else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
      else if (v.webkitEnterFullscreen) v.webkitEnterFullscreen(); // iPhone
    });
    const at = (e) => { const r = scrub.getBoundingClientRect(); return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)); };
    scrub.addEventListener('pointerdown', (e) => { if (!dur()) return; dragging = true; scrub.setPointerCapture(e.pointerId); seek(at(e) * dur()); });
    scrub.addEventListener('pointermove', (e) => {
      if (!dur()) return;
      const p = at(e), t = p * dur(), c = ch.length ? chapterAt(t) : null;
      tip.hidden = false;
      tip.textContent = clock(t) + (c ? '  ' + c[1] : '');
      const w = tip.offsetWidth / 2, W = scrub.clientWidth;
      tip.style.left = `${Math.max(w, Math.min(W - w, p * W))}px`;
      if (dragging) seek(t);
    });
    ['pointerup', 'pointercancel'].forEach((n) => scrub.addEventListener(n, () => { dragging = false; wake(); }));
    scrub.addEventListener('pointerleave', () => { tip.hidden = true; });
    el.addEventListener('pointermove', wake);
    el.addEventListener('keydown', (e) => { // keep arrows and space inside the player (the theater uses arrows to change films)
      const k = e.key.toLowerCase();
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === 'arrowright' || k === 'arrowleft') seek(v.currentTime + (k === 'arrowright' ? 5 : -5));
      else if (k === 'k' || (k === ' ' && e.target.tagName !== 'BUTTON')) toggle();
      else if (k === 'm') btn('mute').click();
      else if (k === 'f') btn('full').click();
      else return;
      e.preventDefault(); e.stopPropagation(); wake();
    });
    setTier(tier);
    v.src = url(tier);
    v.play().catch(() => el.classList.remove('is-loading')); // blocked autoplay: the big play button is there
    return { chapter(i) { seek(ch[i][0] + 0.02); v.play().catch(() => {}); } };
  }
  const stopPlayer = (box) => { const v = $('.tp video', box); if (v) v.pause(); };

  const youtubeLink = (it) => (it.youtube ? `<a class="tlink" href="https://www.youtube.com/watch?v=${it.youtube}" target="_blank" rel="noopener">Watch on YouTube <span class="arrow">↗</span></a>` : '');
  const still = (src, alt) => `<button class="media" data-still data-clip data-cursor="View" aria-label="View larger: ${esc(alt)}"><img src="${src}" alt="${esc(alt)}" loading="lazy"></button>`;
  const framesGrid = (list, title) => `<div class="frames">${list.map(([src, alt]) => still(src, alt || 'Frame from ' + title)).join('')}</div>`;

  const ratioOf = (f) => { const [w, h] = (f.aspect || '16 / 9').split('/').map(Number); return w / h; }; // '4 / 3' → 1.333

  /* ------------------------------------------------------------ chrome */
  const NAV = [
    ['work.html', 'Work'], ['services.html', 'Services'], ['academy.html', 'Academy'],
    ['about.html', 'About'], ['studio.html', 'Studio'], ['journal.html', 'Journal'],
  ];
  const here = (h) => (location.pathname.split('/').pop() || 'index.html') === h || (page === 'film' && h === 'work.html');
  const mark = `<svg class="brand__mark" viewBox="0 0 40 40" aria-hidden="true"><circle cx="24" cy="23" r="13" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M5 7h22M16 7v28" stroke="currentColor" stroke-width="2.4" fill="none"/><path d="M15 33l2-6 2 3 2-7 2 5 2-9 2 6 2-2 2 4 1 6z" fill="currentColor" opacity=".9"/></svg>`;

  function chrome() {
    const S = TO.studio;
    document.body.insertAdjacentHTML('afterbegin', `
      <a class="skip" href="#main">Skip to content</a>
      <header class="hdr" id="hdr">
        <a class="brand" href="index.html" aria-label="Tell Ours Studio — home">${mark}<span class="brand__word">Tell Ours<small>Studio</small></span></a>
        <nav class="nav" aria-label="Primary">${NAV.map(([h, l]) => `<a href="${h}"${here(h) ? ' aria-current="page"' : ''}>${l}</a>`).join('')}</nav>
        <a class="hdr__cta" href="contact.html"><i></i>Start a project</a>
        <button class="burger" id="burger" aria-label="Open menu" aria-expanded="false"><span></span><span></span></button>
      </header>
      <div class="menu" id="menu" aria-hidden="true">
        <nav aria-label="Menu">${[['index.html', 'Home'], ...NAV, ['contact.html', 'Contact']].map(([h, l], i) => `<a href="${h}"><small>0${i}</small>${l}</a>`).join('')}</nav>
        <div class="menu__foot"><a href="mailto:${S.email}">${S.email}</a><a href="${S.instagram}" target="_blank" rel="noopener">Instagram ↗</a></div>
      </div>
      <div class="grain" aria-hidden="true"></div>
      <div class="cursor" aria-hidden="true"><div class="cursor__ring"><span class="cursor__label"></span></div><div class="cursor__dot"></div></div>
      <div class="copied" role="status" aria-live="polite">Email copied</div>`);

    document.body.insertAdjacentHTML('beforeend', `
      <footer class="ftr">
        <div class="ftr__grid">
          <div>
            <p class="ftr__say">Where stories become impact.</p>
            <p style="max-width:40ch;margin:0">A film and media production studio based in West Haven, Connecticut. Films, campaigns, photography, and original stories made with precision, curiosity, and care.</p>
          </div>
          <div><h4>Studio</h4><ul><li><a href="about.html">About</a></li><li><a href="studio.html">The Space</a></li><li><a href="academy.html">Academy</a></li><li><a href="journal.html">Journal</a></li><li><a href="contact.html">Contact</a></li></ul></div>
          <div><h4>Work</h4><ul><li><a href="work.html">All films</a></li><li><a href="work.html#nonprofit">Nonprofit &amp; community</a></li><li><a href="services.html">Services</a></li><li><a href="contact.html">Start a project</a></li></ul></div>
          <div><h4>Reach us</h4><ul><li>${S.address.join('<br>')}</li><li><a href="mailto:${S.email}">${S.email}</a></li><li><a href="${S.phoneHref}">${S.phone}</a></li><li><a href="${S.instagram}" target="_blank" rel="noopener">${S.handle} ↗</a></li></ul></div>
        </div>
        <div class="ftr__word" aria-hidden="true">Tell Ours<span>.</span></div>
        <div class="ftr__base mono"><span>© ${new Date().getFullYear()} Tell Ours Studio</span><span>West Haven, CT · Available worldwide</span><a href="#main" data-top>Back to top ↑</a></div>
      </footer>
      <div class="theater" id="theater" role="dialog" aria-modal="true" aria-label="Film player">
        <div class="theater__glow"></div>
        <button class="theater__close" aria-label="Close player">✕</button>
        <div class="theater__screen"><div class="theater__slate mono"><span class="dot rec"></span><span data-t-slate></span></div><div class="theater__player"></div></div>
        <aside class="theater__side"></aside>
      </div>`);

    // menu
    const burger = $('#burger');
    burger.addEventListener('click', () => {
      const open = !html.classList.contains('menu-open');
      html.classList.toggle('menu-open', open);
      burger.setAttribute('aria-expanded', open);
      $('#menu').setAttribute('aria-hidden', !open);
      open ? lenis?.stop() : lenis?.start();
    });

    // header hide on scroll down, solid after hero
    let lastY = 0;
    const hdr = $('#hdr');
    addEventListener('scroll', () => {
      const y = scrollY;
      hdr.classList.toggle('is-solid', y > 80);
      hdr.classList.toggle('is-hidden', y > lastY && y > 400 && !html.classList.contains('menu-open'));
      lastY = y;
    }, { passive: true });

    $$('[data-top]').forEach((a) => a.addEventListener('click', (e) => { e.preventDefault(); lenis ? lenis.scrollTo(0) : scrollTo({ top: 0, behavior: 'smooth' }); }));
  }

  /* ------------------------------------------------------------ grain (animated, pre-rendered tiles) */
  function grain() {
    const el = $('.grain');
    if (!el || reduced) return;
    const tiles = Array.from({ length: 5 }, () => {
      const c = document.createElement('canvas');
      c.width = c.height = 180;
      const x = c.getContext('2d');
      const d = x.createImageData(180, 180);
      for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; }
      x.putImageData(d, 0, 0);
      return `url(${c.toDataURL('image/png')})`;
    });
    let i = 0;
    setInterval(() => { el.style.backgroundImage = tiles[i++ % tiles.length]; el.style.transform = `translate(${(Math.random() * 10) | 0}%, ${(Math.random() * 10) | 0}%)`; }, 90);
  }

  /* ------------------------------------------------------------ cursor */
  function cursor() {
    if (!fine) return;
    const c = $('.cursor'), ring = $('.cursor__ring', c), dot = $('.cursor__dot', c), label = $('.cursor__label', c);
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y;
    addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; }, { passive: true });
    (function loop() {
      rx += (x - rx) * 0.18; ry += (y - ry) * 0.18;
      dot.style.transform = `translate(${x}px, ${y}px)`;
      ring.style.transform = `translate(${rx}px, ${ry}px)`;
      requestAnimationFrame(loop);
    })();
    document.addEventListener('pointerover', (e) => {
      const t = e.target.closest('[data-cursor], a, button, label, select');
      c.classList.remove('is-label', 'is-link');
      if (!t) return;
      if (t.dataset.cursor) { label.textContent = t.dataset.cursor; c.classList.add('is-label'); }
      else c.classList.add('is-link');
    });
  }

  /* ------------------------------------------------------------ smooth scroll */
  let lenis = null;
  function smooth() {
    if (reduced || !window.Lenis) return;
    lenis = new Lenis({ duration: 1.15, smoothWheel: true });
    if (hasGsap && window.ScrollTrigger) {
      lenis.on('scroll', ScrollTrigger.update);
      gsap.ticker.add((t) => lenis.raf(t * 1000));
      gsap.ticker.lagSmoothing(0);
    } else (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })();
    $$('a[href^="#"]').forEach((a) => a.addEventListener('click', (e) => {
      const id = a.getAttribute('href');
      if (id.length > 1 && $(id)) { e.preventDefault(); lenis.scrollTo(id, { offset: -20 }); }
    }));
  }

  /* ------------------------------------------------------------ reveals */
  function reveals(root = document) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    $$('[data-reveal]', root).forEach((el) => io.observe(el));
    // A fully clipped element never intersects, so [data-clip] is revealed when its top edge enters the viewport.
    const clips = $$('[data-clip]', root);
    const check = () => clips.forEach((el) => { if (!el.classList.contains('is-in') && el.getBoundingClientRect().top < innerHeight * 0.88) el.classList.add('is-in'); });
    addEventListener('scroll', check, { passive: true });
    check();
    // masked line headings
    if (!hasGsap) return;
    $$('[data-lines]', root).forEach((el) => {
      const inner = $$('.line-mask > span', el);
      gsap.from(inner, { yPercent: 110, duration: 1.2, ease: 'expo.out', stagger: 0.09, scrollTrigger: { trigger: el, start: 'top 85%' } });
    });
  }

  const splitChars = (el) => {
    const t = el.textContent;
    el.setAttribute('aria-label', t);
    el.innerHTML = t.split(' ').map((w) => `<span style="display:inline-block;white-space:nowrap" aria-hidden="true">${[...w].map((ch) => `<span class="ch">${esc(ch)}</span>`).join('')}</span>`).join(' ');
    return $$('.ch', el);
  };

  /* ------------------------------------------------------------ film card + hover preview */
  function card(f, cls = '', i = f.index) {
    const meta = [f.production.client, f.runtime, f.production.location].filter(Boolean).slice(0, 2);
    return `<a class="card ${cls}" href="film.html?f=${f.slug}" data-film="${f.slug}" data-cursor="Watch">
      <div class="media"><img src="${f.loop ? f.loop + '-0.jpg' : f.poster}" alt="Still from ${esc(f.title)}" loading="lazy"><div class="vframe vframe--cover"></div></div>
      <div class="card__shade"></div>
      <div class="card__top"><span class="chip chip--bone">${pad(i + 1)} / ${esc(f.format)}</span><span class="chip">${f.year}</span></div>
      <span class="card__live chip chip--ember"><i class="dot rec" style="background:var(--ink)"></i>Preview</span>
      <div class="card__body"><h3 class="card__title">${esc(f.short || f.title)}</h3><div class="card__meta mono">${meta.map((m) => `<span>${esc(m)}</span>`).join('') || '<span>Tell Ours Studio</span>'}</div></div>
    </a>`;
  }
  // Cards whose film has a native loop play while on screen (and pause off screen), on every device.
  const inViewPlayer = !reduced && 'IntersectionObserver' in window && new IntersectionObserver((entries) => entries.forEach((e) => {
    const fr = $('.vframe', e.target);
    if (e.isIntersecting) { Loop.mount(fr, e.target.dataset.film); e.target.classList.add('is-playing'); }
    else { Loop.pause(fr); e.target.classList.remove('is-playing'); }
  }), { rootMargin: '120px 0px', threshold: 0.2 });
  function previews(root = document) {
    $$('.card[data-film]', root).forEach((el) => {
      if (TO.film(el.dataset.film).loop && inViewPlayer) inViewPlayer.observe(el);
    });
    if (!fine) return;
    $$('.card[data-film]', root).forEach((el) => {
      const f = TO.film(el.dataset.film);
      if (f.loop) return;
      let t;
      el.addEventListener('mouseenter', () => { t = setTimeout(() => { Vimeo.mountBg($('.vframe', el), f.vimeo, ratioOf(f)); el.classList.add('is-previewing'); }, 280); });
      el.addEventListener('mouseleave', () => { clearTimeout(t); el.classList.remove('is-previewing'); Vimeo.unmount($('.vframe', el)); });
    });
  }

  /* ------------------------------------------------------------ theater */
  let tList = [], tIndex = 0, lastFocus = null;
  const theater = {
    open(item, list) {
      tList = list || [item];
      tIndex = Math.max(0, tList.indexOf(item));
      if (!$('#theater').classList.contains('is-open')) lastFocus = document.activeElement;
      this.render();
      $('#theater').classList.add('is-open');
      lenis?.stop();
      document.body.style.overflow = 'hidden';
      $('#theater .theater__close').focus();
    },
    render() {
      const it = tList[tIndex];
      const th = $('#theater');
      $('.theater__glow', th).style.backgroundImage = `url(${it.poster})`;
      const pl = $('.theater__player', th);
      pl.style.aspectRatio = it.aspect || '16 / 9';
      pl.style.maxWidth = it.vertical ? 'calc((100svh - 140px) * 9 / 16)' : '';
      stopPlayer(pl);
      if (it.reel) { this.renderReel(th, pl, it); return; }
      mountPlayer(pl, it);
      $('[data-t-slate]', th).textContent = `${pad(tIndex + 1)} / ${pad(tList.length)} · Now screening`;
      const credits = (it.credits || []).map(([r, n]) => `<dt>${esc(r)}</dt><dd>${esc(n)}</dd>`).join('');
      const prod = it.production ? Object.entries(it.production).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('') : '';
      $('.theater__side', th).innerHTML = `
        <span class="chip chip--ember">${esc(it.format || 'Behind the scenes')}${it.year ? ' · ' + it.year : ''}</span>
        <h2>${esc(it.title)}</h2>
        ${it.synopsis ? `<p style="margin:0;color:rgba(239,235,227,.8)">${esc(it.synopsis)}</p>` : ''}
        ${it.slug ? `<div class="theater__links"><a class="tlink" href="film.html?f=${it.slug}">Film page &amp; stills <span class="arrow">→</span></a>${youtubeLink(it)}</div>` : ''}
        ${prod || credits ? `<dl>${prod}${credits}</dl>` : ''}
        ${tList.length > 1 ? `<div class="theater__nav"><button data-t="-1">← Previous</button><button data-t="1">Next →</button></div>` : ''}`;
      $$('[data-t]', th).forEach((b) => b.addEventListener('click', () => { tIndex = (tIndex + +b.dataset.t + tList.length) % tList.length; this.render(); }));
    },
    /* The reel (TO.reel): one film made of excerpts. The panel follows along: what's on now, and what's in it. */
    openReel() {
      const R = TO.reel, films = R.chapters.map(([, slug]) => TO.film(slug));
      this.open({
        reel: true, title: 'The Tell Ours reel', file: R.file, films, poster: films[0].poster,
        chapters: R.chapters.map(([t], i) => [t, films[i].title]),
        onFail: () => this.open(films[0], TO.films), // our copy can't play: show the first film instead
      });
    },
    renderReel(th, pl, it) {
      const side = $('.theater__side', th), n = it.films.length;
      side.innerHTML = `
        <div class="theater__on"></div>
        <ol class="theater__list" aria-label="Films in the reel">${it.films.map((f, i) => `<li><button data-i="${i}"><span class="mono">${pad(i + 1)}</span><b>${esc(f.title)}</b><span class="mono">${clock(it.chapters[i][0])}</span></button></li>`).join('')}</ol>
        <a class="tlink" href="work.html" style="align-self:flex-start">All ${TO.films.length} films <span class="arrow">→</span></a>`;
      const now = (i) => {
        const f = it.films[i];
        $('[data-t-slate]', th).textContent = `The reel · ${pad(i + 1)} / ${pad(n)}`;
        $('.theater__glow', th).style.backgroundImage = `url(${f.poster})`;
        $('.theater__on', side).innerHTML = `
          <span class="chip chip--ember">Now playing · ${esc(f.format)}</span>
          <h2>${esc(f.title)}</h2>
          <p>${esc(f.synopsis || '')}</p>
          <div class="theater__links"><button class="tlink" data-play="${f.slug}">Watch the full film <span class="arrow">→</span></button><a class="tlink" href="film.html?f=${f.slug}">Film page <span class="arrow">→</span></a></div>`;
        $$('.theater__list button', side).forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
      };
      now(0);
      const player = mountPlayer(pl, it, now);
      $('.theater__list', side).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) player.chapter(+b.dataset.i); });
    },
    close() {
      const th = $('#theater');
      th.classList.remove('is-open');
      stopPlayer($('.theater__player', th));
      setTimeout(() => { $('.theater__player', th).innerHTML = ''; }, 400);
      lenis?.start();
      document.body.style.overflow = '';
      lastFocus && lastFocus.focus();
    },
  };
  function theaterBind() {
    const th = $('#theater');
    $('.theater__close', th).addEventListener('click', () => theater.close());
    addEventListener('keydown', (e) => {
      if (!th.classList.contains('is-open')) return;
      if (e.key === 'Escape') theater.close();
      if (e.key === 'ArrowRight' && tList.length > 1) { tIndex = (tIndex + 1) % tList.length; theater.render(); }
      if (e.key === 'ArrowLeft' && tList.length > 1) { tIndex = (tIndex - 1 + tList.length) % tList.length; theater.render(); }
    });
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-play]');
      if (!b) return;
      e.preventDefault();
      if (b.dataset.play === 'bts') {
        const list = TO.bts.map((c) => ({ title: c.caption.replace(/\.$/, ''), vimeo: { id: c.id }, poster: c.poster, aspect: '9 / 16', vertical: true, format: 'Behind the scenes' }));
        theater.open(list[+b.dataset.i], list);
      } else if (b.dataset.play === 'reel') theater.openReel();
      else theater.open(TO.film(b.dataset.play), TO.films);
    });
  }

  /* ------------------------------------------------------------ still viewer: any picture in a stills grid, full size */
  function viewer() {
    document.body.insertAdjacentHTML('beforeend', `
      <div class="viewer" id="viewer" role="dialog" aria-modal="true" aria-label="Film stills">
        <div class="viewer__stage"><img alt=""></div>
        <span class="viewer__count mono" aria-live="polite"></span>
        <button class="theater__close" aria-label="Close picture">✕</button>
        <button class="viewer__nav" data-v="-1" aria-label="Previous picture">←</button>
        <button class="viewer__nav" data-v="1" aria-label="Next picture">→</button>
      </div>`);
    const el = $('#viewer'), img = $('.viewer__stage img', el);
    let set = [], at = 0, back = null, x0 = null;
    const show = (i) => {
      at = (i + set.length) % set.length;
      const s = $('img', set[at]);
      img.src = s.currentSrc || s.src; img.alt = s.alt;
      img.getAnimations?.().forEach((a) => a.cancel());
      if (!reduced) img.animate?.([{ opacity: 0, transform: 'scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.1,1)' });
      $('.viewer__count', el).textContent = `${pad(at + 1)} / ${pad(set.length)}`;
      [1, -1].forEach((d) => { new Image().src = $('img', set[(at + d + set.length) % set.length]).src; }); // neighbours ready
    };
    const close = () => { el.classList.remove('is-open'); lenis?.start(); document.body.style.overflow = ''; back?.focus({ preventScroll: true }); };
    document.addEventListener('click', (e) => {
      const b = e.target.closest('[data-still]');
      if (!b) return;
      set = $$('[data-still]', b.parentElement); back = b;
      el.classList.toggle('is-single', set.length < 2);
      show(set.indexOf(b));
      el.classList.add('is-open'); lenis?.stop(); document.body.style.overflow = 'hidden';
      $('.theater__close', el).focus();
    });
    $$('[data-v]', el).forEach((b) => b.addEventListener('click', () => show(at + +b.dataset.v)));
    $('.theater__close', el).addEventListener('click', close);
    $('.viewer__stage', el).addEventListener('click', (e) => { if (e.target !== img) close(); });
    el.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; }, { passive: true });
    el.addEventListener('touchend', (e) => { if (x0 === null) return; const d = e.changedTouches[0].clientX - x0; x0 = null; if (Math.abs(d) > 45) show(at + (d < 0 ? 1 : -1)); });
    addEventListener('keydown', (e) => {
      if (!el.classList.contains('is-open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowRight') show(at + 1);
      if (e.key === 'ArrowLeft') show(at - 1);
    });
  }
  /* Tab stays inside whichever window is open (player, stills, bio). */
  addEventListener('keydown', (e) => {
    if (e.key !== 'Tab') return;
    const box = $('.theater.is-open, .viewer.is-open, .bio.is-open');
    if (!box) return;
    const f = $$('button, a[href], iframe, [tabindex="0"]', box).filter((n) => n.offsetParent !== null);
    const a = document.activeElement, first = f[0], last = f[f.length - 1];
    if (!f.length || (box.contains(a) && a !== (e.shiftKey ? first : last))) return;
    e.preventDefault(); (e.shiftKey ? last : first).focus();
  });

  /* ------------------------------------------------------------ copy email */
  function copyEmail() {
    $$('[data-copy]').forEach((el) => el.addEventListener('click', async (e) => {
      if (e.metaKey || e.ctrlKey) return;
      try {
        await navigator.clipboard.writeText(el.dataset.copy);
        e.preventDefault();
        const t = $('.copied'); t.classList.add('is-on'); setTimeout(() => t.classList.remove('is-on'), 1800);
      } catch (err) { /* fall through to mailto */ }
    }));
  }

  /* ------------------------------------------------------------ film leader (preloader) */
  function leader(done) {
    let seen = false;
    try { seen = sessionStorage.getItem('to-leader') === '1'; sessionStorage.setItem('to-leader', '1'); } catch (e) { /* private mode */ }
    if (seen || reduced || page !== 'home') return done();
    document.body.insertAdjacentHTML('afterbegin', `<div class="leader" id="leader"><button class="leader__skip mono">Skip ↵</button><canvas width="1120" height="1120" aria-hidden="true"></canvas><div class="leader__slate mono"><span>Tell Ours Studio · Reel 2026</span><span>West Haven, CT</span></div></div>`);
    const L = $('#leader'), cv = $('canvas', L), x = cv.getContext('2d');
    const W = cv.width, C = W / 2, R = W * 0.42;
    const start = performance.now(), per = 620, count = 3;
    let stopped = false;
    function frame(now) {
      if (stopped) return;
      const t = now - start, n = count - Math.floor(t / per), p = (t % per) / per;
      x.clearRect(0, 0, W, W);
      x.fillStyle = '#1a1a1a'; x.fillRect(0, 0, W, W);
      // sweep
      x.beginPath(); x.moveTo(C, C); x.arc(C, C, W, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2); x.closePath();
      x.fillStyle = '#2b2b2b'; x.fill();
      // crosshair + rings
      x.strokeStyle = '#efebe3'; x.lineWidth = 3;
      x.beginPath(); x.moveTo(0, C); x.lineTo(W, C); x.moveTo(C, 0); x.lineTo(C, W); x.stroke();
      x.beginPath(); x.arc(C, C, R, 0, Math.PI * 2); x.stroke();
      x.beginPath(); x.arc(C, C, R * 0.82, 0, Math.PI * 2); x.stroke();
      // ember tick on the sweep edge
      const a = -Math.PI / 2 + p * Math.PI * 2;
      x.strokeStyle = '#ff4f1a'; x.lineWidth = 8;
      x.beginPath(); x.moveTo(C, C); x.lineTo(C + Math.cos(a) * W, C + Math.sin(a) * W); x.stroke();
      // number
      x.fillStyle = '#efebe3'; x.font = `${W * 0.5}px Anton, Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.fillText(String(Math.max(n, 1)), C, C + W * 0.03);
      // flicker
      if (Math.random() < 0.12) { x.fillStyle = 'rgba(239,235,227,.05)'; x.fillRect(0, 0, W, W); }
      if (t < per * count) requestAnimationFrame(frame); else finish();
    }
    function finish() {
      if (stopped) return;
      stopped = true;
      L.classList.add('is-done');
      if (hasGsap) gsap.to(L, { clipPath: 'inset(0 0 100% 0)', duration: 1, ease: 'expo.inOut', onComplete: () => L.remove() });
      else L.remove();
      done();
    }
    $('.leader__skip', L).addEventListener('click', finish);
    addEventListener('keydown', (e) => e.key === 'Enter' && finish(), { once: true });
    (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => requestAnimationFrame(frame));
  }

  /* =========================================================== PAGES */

  /* ---------------- HOME */
  function home() {
    const featured = ['immortality', 'stay-curious', 'tell-ours', 'freedom-before-trial', 'freedom-pack', 'blossoming-beyond-bars'].map(TO.film);
    const hero = $('#hero');
    const stage = $('.hero__stage', hero), rail = $('.hero__rail', hero);
    rail.style.setProperty('--n', featured.length);
    stage.innerHTML = featured.map((f, i) => `<div class="hero__slide${i === 0 ? ' is-active' : ''}${f.loop ? ' has-loop' : ''}"><img src="${f.loop ? f.loop + '-0.jpg' : f.poster}" alt="" ${i ? 'loading="lazy"' : 'fetchpriority="high"'}><div class="vframe vframe--cover"></div></div>`).join('');
    if (TO.motion.heroOverlay) stage.insertAdjacentHTML('beforeend', `<video class="hero__overlay-motion" src="${TO.motion.heroOverlay}" autoplay muted loop playsinline></video>`);
    rail.innerHTML = featured.map((f, i) => `<button class="hero__pick${i === 0 ? ' is-active' : ''}" data-i="${i}" aria-label="Show ${esc(f.title)}"><span class="bar"><i></i></span><span class="mono"><b>${pad(i + 1)}</b><span>${esc(f.short || f.title)}</span></span></button>`).join('');
    const titleEl = $('.hero__title', hero), metaEl = $('.hero__meta', hero), nowEl = $('[data-now]', hero); // the orb always plays the reel (TO.reel)
    const slides = $$('.hero__slide', stage), picks = $$('.hero__pick', rail);
    let cur = 0, timer = null, inView = true;
    const DUR = 9;
    // a slide with a loop stays up for one full play of it (never cut mid-shot); others 9 s
    const slideDur = (sl) => { const v = $('video', sl); return v && isFinite(v.duration) && v.duration > 4 ? Math.max(DUR, v.duration - 0.15) : (sl.classList.contains('has-loop') ? 12 : DUR); };

    function show(i) {
      const prev = cur;
      cur = (i + featured.length) % featured.length;
      const f = featured[cur];
      slides.forEach((s, k) => s.classList.toggle('is-active', k === cur));
      picks.forEach((p, k) => p.classList.toggle('is-active', k === cur));
      if (prev !== cur) setTimeout(() => prev !== cur && Bg.stop($('.vframe', slides[prev]), { keep: true }), 1400);
      if (!reduced) Bg.mount($('.vframe', slides[cur]), f, { quality: '1080p' });
      titleEl.textContent = f.title;
      nowEl.textContent = pad(cur + 1);
      metaEl.innerHTML = `<span>${esc(f.format)}</span><span>—</span><span>${f.year}</span>${f.runtime ? `<span>—</span><span>${f.runtime}</span>` : ''}${f.comingSoon ? '' : `<button class="hero__watch" data-play="${f.slug}" aria-label="Watch ${esc(f.title)}">Watch this film →</button>`}`;
      if (hasGsap) {
        const chs = splitChars(titleEl);
        gsap.fromTo(chs, { yPercent: 110, rotate: 8, opacity: 0 }, { yPercent: 0, rotate: 0, opacity: 1, duration: 1, ease: 'expo.out', stagger: 0.022 });
        gsap.fromTo(metaEl, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.8, delay: 0.25 });
        picks.forEach((p) => gsap.set($('i', p), { scaleX: 0 }));
        gsap.killTweensOf('.hero__pick i');
        if (!reduced) gsap.to($('i', picks[cur]), { scaleX: 1, duration: slideDur(slides[cur]), ease: 'none', onComplete: () => inView && show(cur + 1) });
      } else {
        clearTimeout(timer);
        timer = setTimeout(() => show(cur + 1), slideDur(slides[cur]) * 1000);
      }
    }
    picks.forEach((p) => p.addEventListener('click', () => show(+p.dataset.i)));
    new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      const fr = $('.vframe', slides[cur]);
      if (fr && fr._player) inView ? fr._player.play().catch(() => {}) : fr._player.pause().catch(() => {});
      if (fr && fr._video) inView ? fr._video.play().catch(() => {}) : fr._video.pause();
      if (hasGsap) gsap.getTweensOf('.hero__pick i').forEach((t) => (inView ? t.resume() : t.pause()));
    }, { threshold: 0.15 }).observe(hero);

    // running timecode @ 24fps
    const tc = $('.hero__tc', hero);
    const t0 = performance.now();
    (function tick() { const f = Math.floor((performance.now() - t0) / (1000 / 24)); tc.textContent = `TC ${pad(Math.floor(f / 86400))}:${pad(Math.floor(f / 1440) % 60)}:${pad(Math.floor(f / 24) % 60)}:${pad(f % 24)}`; requestAnimationFrame(tick); })();

    // wordmark
    const word = $('.hero__word', hero);
    const chs = splitChars(word);
    chs[chs.length - 1].classList.add('ch--dot');

    const intro = () => {
      show(0);
      if (!hasGsap) return;
      gsap.from(chs, { yPercent: 105, duration: 1.4, ease: 'expo.out', stagger: 0.05, delay: 0.1 });
      gsap.from('.hero__top, .hero__rail, .play-orb', { opacity: 0, y: 20, duration: 1, delay: 0.6, stagger: 0.1 });
      if (!reduced && window.ScrollTrigger) {
        chs.forEach((c, i) => gsap.to(c, { yPercent: -40 - (i % 3) * 30, rotate: (i % 2 ? 1 : -1) * (4 + i), ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } }));
        gsap.to(stage, { scale: 1.08, yPercent: 12, ease: 'none', scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true } });
        ScrollTrigger.create({ trigger: hero, start: 'top+=40 top', onEnter: () => hero.classList.add('is-letterbox'), onLeaveBack: () => hero.classList.remove('is-letterbox') });
      }
      if (fine && !reduced) hero.addEventListener('pointermove', (e) => {
        const dx = e.clientX / innerWidth - 0.5;
        chs.forEach((c, i) => gsap.to(c, { x: dx * (i - chs.length / 2) * 6, duration: 1.2, ease: 'power3.out', overwrite: 'auto' }));
      });
    };
    leader(intro);

    bands();
    feature();
    manifesto();
    press();
    if (TO.motion.manifesto) $('.manifesto__media').insertAdjacentHTML('beforeend', `<video src="${TO.motion.manifesto}" autoplay muted loop playsinline></video>`);

    // selected work bento
    const sel = ['where-does-yale-end', 'greys-anatomy', 'inside-coastal', 'hawa-tariq', 'citywide-youth-coalition-50', 'still-worth-reading'].map(TO.film);
    $('#bento').innerHTML =
      card(sel[0], 'card--xl', 0) + card(sel[1], 'card--tall', 1) + card(sel[2], 'card--tall', 2) +
      card(sel[3], 'card--half', 3) + card(sel[4], 'card--half', 4) +
      `<a class="tile-note" href="work.html" data-cursor="Archive"><span class="mono">The full archive</span><span class="big">${TO.films.length}<br>films<br><span class="serif">&amp; counting</span></span><span class="tlink">Keep watching <span class="arrow">→</span></span></a>` +
      card(sel[5], 'card--tall', 5) +
      `<a class="card card--tall" href="services.html#nonprofit" data-cursor="Explore" style="background:var(--bone);color:var(--ink)"><div class="card__body" style="inset:22px"><span class="mono">Collection</span><h3 class="card__title" style="margin-top:12px">Nonprofit &amp; community</h3><p style="margin:0">Films that share a mission through the voices closest to the work.</p></div></a>`;
    $$('#bento > *').forEach((c, i) => { c.setAttribute('data-reveal', ''); c.style.transitionDelay = `${(i % 3) * 80}ms`; });
    previews($('#bento'));

    reel();
    capStage();
    counters();
    phones();
    studioPan();
  }

  /* ---------------- The featured film, right under the hero (TO.feature) */
  function feature() {
    const sec = $('#feature'), F = TO.feature, f = F && TO.film(F.slug);
    if (!sec || !f) return;
    const tag = [f.runtime, f.production.camera && 'Shot on the ' + f.production.camera].filter(Boolean).join(' · ');
    sec.innerHTML = `
      <div class="wrap">
        <div class="kicker mono"><span class="num"><i class="dot rec"></i></span><span>${esc(F.label)}</span><hr><span>${esc(tag)}</span></div>
        <div class="feature__head">
          <h2 class="big" data-lines><span class="line-mask"><span>${esc(F.headline[0])}</span></span><span class="line-mask"><span class="serif ember">${esc(F.headline[1])}</span></span></h2>
          <blockquote class="feature__quote"><p>“${esc(F.quote)}”</p><cite class="mono">${esc(F.quoteBy)}</cite></blockquote>
        </div>
        <button class="feature__screen media" data-play="reel" data-cursor="Play" aria-label="Play the reel, starting with ${esc(f.title)}">
          <img src="${f.frames[0][0]}" alt="${esc(f.frames[0][1])}" loading="lazy">
          <span class="press__play" aria-hidden="true"><span class="tri"></span></span>
        </button>
        ${framesGrid(f.frames.slice(1, F.frames), f.title)}
        <div class="feature__foot">
          <button class="btn btn--ember" data-play="reel">Play the reel <span class="arrow">→</span></button>
          <button class="btn btn--ghost" data-play="${f.slug}">Watch the full film <span class="arrow">→</span></button>
          <a class="btn btn--ghost" href="film.html?f=${f.slug}">Film page &amp; stills <span class="arrow">→</span></a>
          ${youtubeLink(f)}
        </div>
      </div>`;
  }

  /* ---------------- In the news: a broadcast feature (TO.press) */
  function press() {
    const sec = $('#press'), P = TO.press;
    if (!sec || !P) return;
    const playable = P.video && (P.video.vimeo || P.video.youtube);
    const [h1, ...h2] = P.headline.split(' to ');
    const watch = playable
      ? `<button class="press__screen media" data-press-play data-cursor="Play" aria-label="Play the ${esc(P.outlet)} segment">`
      : `<a class="press__screen media" href="${P.url}" target="_blank" rel="noopener" data-cursor="Watch" aria-label="Watch the ${esc(P.outlet)} segment (opens ${esc(P.outlet)})">`;
    sec.innerHTML = `
      <div class="wrap">
        <div class="kicker mono"><span class="num"><i class="dot rec"></i></span><span>In the news</span><hr><span>${esc(P.outlet)} · ${esc(P.date)}</span></div>
        <div class="press__grid">
          ${watch}
            <img src="${P.poster}" alt="Alpha Jalloh, founder of Tell Ours Studio, with his camera" loading="lazy">
            <span class="press__shade"></span>
            <span class="press__bug mono"><i class="dot rec"></i> ${esc(P.outlet)}</span>
            <span class="press__lower"><b>${esc(P.segment)}</b><span class="mono">${playable ? 'Watch the segment' : `Watch on ${esc(P.outlet)} ↗`}</span></span>
            <span class="press__play" aria-hidden="true"><span class="tri"></span></span>
          ${playable ? '</button>' : '</a>'}
          <div class="press__copy">
            <h2 class="big press__head"><span>${esc(h1)}</span> <span class="serif ember">to ${esc(h2.join(' to '))}.</span></h2>
            <blockquote class="press__quote"><p>“${esc(P.quote)}”</p><cite class="mono">${esc(P.quoteBy)}</cite></blockquote>
            <div class="press__pull">${P.pull.map(([who, q]) => `<figure><p>“${esc(q)}”</p><figcaption class="mono">${esc(who)}</figcaption></figure>`).join('')}</div>
            <div class="press__foot">
              <a class="btn btn--ember" href="${P.url}" target="_blank" rel="noopener">Read the story on ${esc(P.outlet)} <span class="arrow">↗</span></a>
              <a class="tlink" href="${P.alsoUrl}" target="_blank" rel="noopener">${esc(P.network)} <span class="arrow">↗</span></a>
            </div>
            <p class="press__credit mono">Reported by ${esc(P.reporter)} for ${esc(P.outlet)}</p>
          </div>
        </div>
      </div>`;
    if (playable) $('[data-press-play]', sec).addEventListener('click', () => theater.open({ title: P.segment, vimeo: P.video.vimeo, youtube: P.video.youtube, poster: P.poster, format: P.outlet, year: '2026', synopsis: `${P.headline}. Reported by ${P.reporter}.` }));
    if (hasGsap && window.ScrollTrigger && !reduced) {
      gsap.fromTo($('.press__screen img', sec), { scale: 1.12 }, { scale: 1, ease: 'none', scrollTrigger: { trigger: sec, start: 'top bottom', end: 'bottom top', scrub: true } });
      gsap.from($$('.press__copy > *', sec), { opacity: 0, y: 24, duration: 1, ease: 'expo.out', stagger: 0.08, scrollTrigger: { trigger: sec, start: 'top 75%' } });
    }
  }

  /* ---------------- shared: marquee bands + read-along manifesto */
  function bands() {
    // marquee bands, velocity-skewed
    $$('.band').forEach((band) => {
      const track = $('.band__track', band);
      const dir = band.dataset.dir === 'right' ? 1 : -1;
      const spark = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 0l2.6 9.4L24 12l-9.4 2.6L12 24l-2.6-9.4L0 12l9.4-2.6z" fill="currentColor"/></svg>`;
      const items = (band.dataset.items ? band.dataset.items.split('|') : TO.clients).map((n) => `<span class="band__item">${esc(n)}${spark}</span>`).join('');
      track.innerHTML = `<div style="display:flex">${items}</div><div style="display:flex" aria-hidden="true">${items}</div>`;
      if (reduced) return;
      let x = 0, skew = 0;
      const w = () => track.firstElementChild.offsetWidth;
      (function loop() {
        const v = lenis ? lenis.velocity : 0;
        x += (0.6 + Math.min(Math.abs(v) * 0.25, 8)) * dir;
        const W = w();
        if (x <= -W) x += W; if (x > 0) x -= W;
        skew += ((v * -0.25) - skew) * 0.1;
        track.style.transform = `translate3d(${x}px,0,0) skewX(${Math.max(-12, Math.min(12, skew))}deg)`;
        requestAnimationFrame(loop);
      })();
    });

  }
  function manifesto() {
    // manifesto — words light up as you read
    const mt = $('.manifesto__text');
    if (mt) {
      const walk = (node) => [...node.childNodes].forEach((n) => {
        if (n.nodeType === 3) {
          const frag = document.createDocumentFragment();
          n.textContent.split(/(\s+)/).forEach((p) => { if (!p) return; if (/^\s+$/.test(p)) frag.append(p); else { const s = document.createElement('span'); s.className = 'w'; s.textContent = p; frag.append(s); } });
          n.replaceWith(frag);
        } else if (n.nodeType === 1 && n.tagName !== 'BR') walk(n);
      });
      walk(mt);
      const ws = $$('.w', mt);
      if (hasGsap && window.ScrollTrigger && !reduced) {
        ScrollTrigger.create({ trigger: mt, start: 'top 80%', end: 'bottom 45%', scrub: true, onUpdate: (s) => { const k = s.progress * ws.length; ws.forEach((w, i) => { w.style.opacity = i < k ? 1 : 0.12; }); } });
      } else ws.forEach((w) => (w.style.opacity = 1));
    }
  }

  /* ---------------- The Reel: pinned horizontal film strip */
  function reel() {
    const sec = $('#reel');
    if (!sec) return;
    const strip = $('.strip', sec);
    strip.innerHTML = TO.films.map((f, i) => `<button class="frame" data-play="${f.slug}" data-cursor="Play" aria-label="Play ${esc(f.title)}"><img src="${f.poster}" alt="" loading="lazy"><span class="frame__no">${pad(i + 1)}A ▸ ${esc((f.production.camera || 'Kodak 5219').toUpperCase())}</span><span class="frame__cap"><b>${esc(f.short || f.title)}</b><span class="mono">${f.year}</span></span></button>`).join('');
    const tc = $('.reel__tc', sec), bar = $('.reel__progress i', sec), cnt = $('[data-count]', sec);
    const frames = $$('.frame', strip);
    const setP = (p) => {
      const idx = Math.min(frames.length - 1, Math.round(p * (frames.length - 1)));
      frames.forEach((f, i) => f.classList.toggle('is-center', i === idx));
      cnt.textContent = `${pad(idx + 1)} / ${pad(frames.length)}`;
      const fr = Math.floor(p * 24 * 60 * 3);
      tc.textContent = `${pad(Math.floor(fr / 1440))}:${pad(Math.floor(fr / 24) % 60)}:${pad(fr % 24)}`;
      bar.style.transform = `scaleX(${p})`;
    };
    setP(0);
    if (!hasGsap || !window.ScrollTrigger || reduced || innerWidth < 760) {
      const wrap = strip.parentElement;
      wrap.style.overflowX = 'auto';
      wrap.addEventListener('scroll', () => setP(wrap.scrollLeft / (wrap.scrollWidth - wrap.clientWidth || 1)), { passive: true });
      return;
    }
    const dist = () => strip.scrollWidth - strip.parentElement.clientWidth + parseFloat(getComputedStyle(strip.parentElement).paddingLeft) * 2;
    gsap.to(strip, {
      x: () => -dist(), ease: 'none',
      scrollTrigger: { trigger: sec, start: 'top top', end: () => '+=' + dist(), pin: $('.reel__pin', sec), scrub: 0.6, invalidateOnRefresh: true, onUpdate: (s) => setP(s.progress) },
    });
  }

  /* ---------------- capabilities accordion with cursor-follow image */
  const CAPS = [
    { key: 'film', name: 'Film & documentary', body: 'Character-led documentaries, short films, portraits, and original stories built with patience and point of view.', list: ['Documentaries & short films', 'Documentary portraits', 'Interview-led stories', 'Original work'], films: ['as-they-count-us', 'still-arriving', 'heba'] },
    { key: 'nonprofit', name: 'Nonprofit & community', body: 'Films that share a mission through the voices of the people closest to the work — for websites, social media, donor rooms, and grant conversations.', list: ['Mini documentaries & mission films', 'Testimonials & interviews', 'Event & milestone films', 'Fundraising & awareness campaigns'], films: ['freedom-pack', 'citywide-youth-coalition-50', 'still-worth-reading'] },
    { key: 'brands', name: 'Brands, institutions & events', body: 'Brand films, institutional films, and cinematic coverage of the gatherings, ceremonies, and cultural moments that define a community.', list: ['Brand & campaign films', 'Institutional films', 'Event & live coverage', 'Multi-camera production'], films: ['yale-kente-stoling-2026', 'freddy-fixer-parade', 'blossoming-beyond-bars'] },
    { key: 'post', name: 'Photography & post', body: 'Editorial portraits and stills with the same care as a film frame — and the edit, color, sound, and motion that finish the story.', list: ['Portraits & campaign stills', 'Editing', 'Color & sound', 'Motion & delivery'], films: ['broken-wings', 'inside-coastal', 'the-city-is-watching'] },
  ];
  /* ---------------- capability stage: hover a service, the whole screen becomes its footage */
  const CAP_SHORT = { film: 'Documentary', nonprofit: 'Community', brands: 'Brands & events', post: 'Photo & post' };
  function capStage() {
    const sec = $('#stage');
    if (!sec) return;
    const media = $('.stage__media', sec), list = $('.stage__list', sec), detail = $('.stage__detail', sec);
    media.innerHTML = CAPS.map((c, i) => `<div class="stage__layer${i === 0 ? ' is-active' : ''}"><img src="assets/loops/${TO.capLoops[c.key]}-0.jpg" alt="" loading="lazy"><div class="vframe vframe--cover"></div></div>`).join('');
    list.innerHTML = CAPS.map((c, i) => `<li><a class="stage__item${i === 0 ? ' is-active' : ''}" href="services.html#${c.key}" data-i="${i}" data-cursor="Explore"><span class="mono">0${i + 1}</span><span class="stage__name">${CAP_SHORT[c.key]}</span></a></li>`).join('');
    const layers = $$('.stage__layer', media), items = $$('.stage__item', list);
    let cur = -1, inView = false, timer = null;
    function set(i) {
      if (i === cur) return;
      const prev = cur; cur = i;
      layers.forEach((l, k) => l.classList.toggle('is-active', k === i));
      items.forEach((it, k) => it.classList.toggle('is-active', k === i));
      const c = CAPS[i];
      detail.innerHTML = `<p>${c.body}</p><ul>${c.list.map((l) => `<li>${l}</li>`).join('')}</ul>`;
      if (hasGsap && !reduced) gsap.fromTo(detail.children, { opacity: 0, y: 12 }, { opacity: 1, y: 0, duration: 0.7, ease: 'expo.out', stagger: 0.06 });
      if (inView) Loop.mount($('.vframe', layers[i]), TO.capLoops[c.key], { feature: true });
      if (prev > -1) setTimeout(() => cur !== prev && Loop.pause($('.vframe', layers[prev])), 900);
    }
    items.forEach((it) => {
      const go = () => { set(+it.dataset.i); restart(); };
      it.addEventListener('mouseenter', go);
      it.addEventListener('focus', go);
    });
    // Touch screens can't hover: the stage slowly cycles through the services instead.
    function restart() {
      clearInterval(timer);
      if (!fine && !reduced && inView) timer = setInterval(() => set((cur + 1) % CAPS.length), 4500);
    }
    new IntersectionObserver(([e]) => {
      inView = e.isIntersecting;
      const fr = $('.vframe', layers[cur]);
      if (inView) Loop.mount(fr, TO.capLoops[CAPS[cur].key], { feature: true }); else Loop.pause(fr);
      restart();
    }, { rootMargin: '100px 0px', threshold: 0.1 }).observe(sec);
    set(0);
  }

  function caps() {
    const box = $('#caps');
    if (!box) return;
    box.innerHTML = CAPS.map((c, i) => `
      <div class="cap" id="${c.key}" data-img="${TO.film(c.films[0]).poster}">
        <button class="cap__row" aria-expanded="false"><span class="mono">0${i + 1}</span><span class="cap__name">${c.name}</span><span class="cap__plus" aria-hidden="true"></span></button>
        <div class="cap__panel"><div class="cap__inner"><div class="cap__grid">
          <span></span><p>${c.body}</p>
          <ul>${c.list.map((l) => `<li>${l}</li>`).join('')}</ul>
          <div class="cap__films"><span class="mono" style="color:var(--ash)">See it in</span>${c.films.map(TO.film).map((f) => `<a href="film.html?f=${f.slug}"><img src="${f.poster}" alt="" loading="lazy"><span>${esc(f.short || f.title)}</span></a>`).join('')}</div>
        </div></div></div>
      </div>`).join('');
    $$('.cap', box).forEach((c) => $('.cap__row', c).addEventListener('click', () => {
      const open = !c.classList.contains('is-open');
      $$('.cap', box).forEach((o) => { o.classList.remove('is-open'); $('.cap__row', o).setAttribute('aria-expanded', 'false'); });
      c.classList.toggle('is-open', open);
      $('.cap__row', c).setAttribute('aria-expanded', open);
      setTimeout(() => window.ScrollTrigger && ScrollTrigger.refresh(), 750);
    }));
    if (location.hash && $(location.hash, box)) $('.cap__row', $(location.hash, box)).click();
    floatImage($$('.cap', box), (el) => el.dataset.img, '.cap__row');
  }

  function floatImage(items, getSrc, hoverSel) {
    if (!fine) return;
    const fl = document.createElement('div');
    fl.className = 'float-img';
    fl.innerHTML = '<img alt="">';
    document.body.appendChild(fl);
    const img = $('img', fl);
    let x = 0, y = 0, fx = 0, fy = 0;
    addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY; }, { passive: true });
    (function loop() { fx += (x - fx) * 0.12; fy += (y - fy) * 0.12; fl.style.left = fx + 60 + 'px'; fl.style.top = fy + 'px'; requestAnimationFrame(loop); })();
    items.forEach((el) => {
      const h = hoverSel ? $(hoverSel, el) : el;
      h.addEventListener('mouseenter', () => { img.src = getSrc(el); fl.classList.add('is-on'); });
      h.addEventListener('mouseleave', () => fl.classList.remove('is-on'));
    });
  }

  function counters() {
    $$('[data-count-to]').forEach((el) => {
      const to = +el.dataset.countTo;
      new IntersectionObserver(([e], o) => {
        if (!e.isIntersecting) return;
        o.disconnect();
        if (!hasGsap || reduced) { el.textContent = pad(to); return; }
        const s = { v: 0 };
        gsap.to(s, { v: to, duration: 1.8, ease: 'expo.out', onUpdate: () => (el.textContent = pad(Math.round(s.v))) });
      }, { threshold: 0.5 }).observe(el);
    });
  }

  function phones() {
    const box = $('#phones');
    if (!box) return;
    box.innerHTML = TO.bts.map((c, i) => `<button class="phone media" data-play="bts" data-i="${i}" data-cursor="Play" aria-label="Play: ${esc(c.caption)}"><img src="${c.poster}" alt="" loading="lazy"><div class="vframe vframe--cover" style="--r:.5625"></div><span class="mono chip">${pad(i + 1)}</span></button>`).join('');
    if (fine) $$('.phone', box).forEach((p, i) => {
      p.addEventListener('mouseenter', () => Vimeo.mountBg($('.vframe', p), { id: TO.bts[i].id }, 0.5625));
      p.addEventListener('mouseleave', () => Vimeo.unmount($('.vframe', p)));
    });
    if (hasGsap && window.ScrollTrigger && !reduced) $$('.phone', box).forEach((p, i) => gsap.to(p, { yPercent: i % 2 ? -10 : 8, ease: 'none', scrollTrigger: { trigger: box, start: 'top bottom', end: 'bottom top', scrub: true } }));
  }

  function studioPan() {
    $$('[data-parallax]').forEach((img) => {
      if (!hasGsap || !window.ScrollTrigger || reduced) return;
      gsap.fromTo(img, { yPercent: -8 }, { yPercent: 8, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } });
    });
  }

  function closing() {
    const sec = $('#closing');
    if (!sec) return;
    const fr = $('.vframe', sec);
    if (TO.motion.closing) $('.media', sec).insertAdjacentHTML('beforeend', `<video class="hero__overlay-motion" style="mix-blend-mode:normal;opacity:1" src="${TO.motion.closing}" autoplay muted loop playsinline></video>`);
    else new IntersectionObserver(([e]) => { if (e.isIntersecting) Vimeo.mountBg(fr, TO.onSet, 0.5625); }, { rootMargin: '200px' }).observe(sec);
    const w = $('.closing__word', sec);
    const chs = splitChars(w);
    if (hasGsap && window.ScrollTrigger && !reduced) {
      gsap.from(chs, { yPercent: 100, opacity: 0, rotate: 6, stagger: 0.04, duration: 1.2, ease: 'expo.out', scrollTrigger: { trigger: w, start: 'top 80%' } });
      if (fine) sec.addEventListener('pointermove', (e) => chs.forEach((c) => {
        const r = c.getBoundingClientRect(), d = Math.hypot(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2));
        gsap.to(c, { y: Math.max(0, 1 - d / 400) * -40, duration: 0.6, ease: 'power3.out', overwrite: 'auto' });
      }));
    }
  }

  /* ---------------- WORK archive */
  function work() {
    const grid = $('#archive'), rows = $('#rows');
    const groups = {
      all: () => true,
      documentary: (f) => /document/i.test(f.category + f.format),
      short: (f) => /short film/i.test(f.category + f.format),
      event: (f) => /event/i.test(f.category + f.format),
      portrait: (f) => /portrait/i.test(f.category + f.format),
      nonprofit: (f) => (f.collections || []).includes('nonprofit-community'),
    };
    const labels = { all: 'All', documentary: 'Documentary', short: 'Short film', event: 'Event', portrait: 'Portrait', nonprofit: 'Nonprofit & community' };
    $('#filters').innerHTML = Object.keys(groups).map((k) => `<button data-g="${k}" aria-pressed="${k === 'all'}">${labels[k]}<sup>${TO.films.filter(groups[k]).length}</sup></button>`).join('');
    grid.innerHTML = TO.films.map((f, i) => card(f, '', i)).join('');
    rows.innerHTML = TO.films.map((f, i) => `<a class="row" href="film.html?f=${f.slug}" data-film="${f.slug}" data-img="${f.poster}"><span class="mono">${pad(i + 1)}</span><b>${esc(f.title)}</b><span class="mono hide-sm">${esc(f.format)}</span><span class="mono hide-sm">${esc(f.production.client || f.production.location || '—')}</span><span class="mono">${f.year}</span></a>`).join('');
    $('#count').textContent = pad(TO.films.length);
    previews(grid);
    floatImage($$('.row', rows), (el) => el.dataset.img);
    const apply = (g) => {
      $$('#filters button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.g === g));
      $$('[data-film]', grid).concat($$('[data-film]', rows)).forEach((el) => el.classList.toggle('is-hidden', !groups[g](TO.film(el.dataset.film))));
      $('#count').textContent = pad(TO.films.filter(groups[g]).length);
      if (hasGsap) gsap.fromTo($$('.card:not(.is-hidden)', grid), { opacity: 0, y: 30 }, { opacity: 1, y: 0, stagger: 0.04, duration: 0.7, ease: 'expo.out' });
      window.ScrollTrigger && ScrollTrigger.refresh();
    };
    $('#filters').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) apply(b.dataset.g); });
    $$('[data-view]').forEach((b) => b.addEventListener('click', () => {
      const list = b.dataset.view === 'list';
      grid.classList.toggle('is-list', list);
      rows.classList.toggle('is-on', list);
      $$('[data-view]').forEach((o) => o.setAttribute('aria-pressed', o === b));
    }));
    if (location.hash === '#nonprofit') apply('nonprofit');
  }

  /* ---------------- FILM detail */
  function film() {
    const slug = new URLSearchParams(location.search).get('f') || location.hash.slice(1);
    const f = TO.film(slug) || TO.films[0];
    document.title = `${f.title} — Tell Ours Studio`;
    const next = TO.films[(f.index + 1) % TO.films.length];
    const meta = { Format: f.format, Year: f.year, Runtime: f.runtime, Client: f.production.client, Location: f.production.location, Camera: f.production.camera };
    $('#main').innerHTML = `
      <section class="fhero" id="fhero">
        <div class="media"><img src="${f.youtube && f.loop ? f.loop + '-0.jpg' : f.poster}" alt="Still from ${esc(f.title)}" fetchpriority="high"><div class="vframe vframe--cover"></div></div>
        <div class="fhero__shade"></div>
        <div class="hero__top mono"><span><a href="work.html" class="tlink">← All films</a></span><span>${pad(f.index + 1)} / ${pad(TO.films.length)}</span></div>
        <div class="fhero__body">
          <div><span class="chip chip--ember">${esc(f.format)} · ${f.year}</span><h1 class="fhero__title" data-split>${esc(f.title)}</h1></div>
          <button class="play-orb" data-play="${f.slug}" data-cursor="Play" aria-label="Watch ${esc(f.title)}">
            <svg class="ring" viewBox="0 0 200 200" aria-hidden="true"><defs><path id="c2" d="M100,100 m-82,0 a82,82 0 1,1 164,0 a82,82 0 1,1 -164,0"/></defs><text><textPath href="#c2">Watch the film · Watch the film · Watch the film ·</textPath></text></svg>
            <span class="tri"></span>
          </button>
        </div>
      </section>
      <section class="sec sec--bone"><div class="wrap fbody">
        <div><div class="kicker mono"><span class="num">01</span><span>Synopsis</span><hr></div><p class="fbody__syn" data-reveal>${esc(f.synopsis)}</p></div>
        <div data-reveal><div class="kicker mono"><span class="num">02</span><span>Credits</span><hr></div>
          <dl class="creds">${Object.entries(meta).filter(([, v]) => v).map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}${f.credits.map(([r, n]) => `<div><dt>${esc(r)}</dt><dd>${esc(n)}</dd></div>`).join('')}</dl>
        </div>
      </div></section>
      <section class="sec" style="padding-top:clamp(64px,8vw,120px)"><div class="wrap">
        <div class="kicker mono"><span class="num">03</span><span>The film</span><hr>${f.youtube ? youtubeLink(f) : '<span>Sound on</span>'}</div>
        <div class="fplayer" id="fplayer" style="--ar:${f.aspect || '16 / 9'}" data-clip>
          <img src="${f.stills[1] && !/\.svg$/.test(f.stills[1]) ? f.stills[1] : f.poster}" alt="">
          <button class="play-orb" data-cursor="Play" aria-label="Play ${esc(f.title)} here"><span class="tri"></span></button>
        </div>
        ${f.frames ? `
        <div class="kicker mono" style="margin-top:96px"><span class="num">04</span><span>Selected frames</span><hr><span>${pad(f.frames.length)} stills</span></div>
        ${framesGrid(f.frames, f.title)}` : f.stills.filter((s) => !/\.svg$/.test(s)).length > 1 ? `
        <div class="kicker mono" style="margin-top:96px"><span class="num">04</span><span>Selected frames</span><hr></div>
        <div class="stills">${f.stills.filter((s) => !/\.svg$/.test(s)).map((s) => still(s, 'Frame from ' + f.title)).join('')}</div>` : ''}
      </div></section>
      <a class="next" href="film.html?f=${next.slug}" data-cursor="Next">
        <div class="media"><img src="${next.poster}" alt="" loading="lazy"></div>
        <div class="next__body"><span class="mono">Next film · ${pad(next.index + 1)}</span><span class="big" style="margin-top:16px">${esc(next.short || next.title)}</span><span class="tlink" style="margin-top:24px">Keep watching <span class="arrow">→</span></span></div>
      </a>`;
    if (f.vimeo) Vimeo.mountBg($('#fhero .vframe'), f.vimeo, ratioOf(f));
    else Bg.mount($('#fhero .vframe'), f);
    $('#fplayer .play-orb').addEventListener('click', () => {
      mountPlayer($('#fplayer'), f);
      const bg = $('#fhero .vframe'); bg._player && bg._player.pause().catch(() => {}); Loop.pause(bg);
    });
    const t = $('[data-split]');
    if (hasGsap) gsap.from(splitChars(t), { yPercent: 100, opacity: 0, stagger: 0.025, duration: 1.1, ease: 'expo.out', delay: 0.2 });
  }

  /* ---------------- ABOUT bios */
  function about() {
    const box = $('#team');
    if (!box || !TO.team) return;
    box.innerHTML = TO.team.map((p, i) => `<button class="person" data-i="${i}" data-cursor="Read" data-reveal><div class="media"><img src="${p.img}" alt="${esc(p.name)}" loading="lazy"></div><span class="mono">${pad(i + 1)} · ${esc(p.role)}</span><h3>${esc(p.name)}</h3><p>${esc(p.blurb)}</p></button>`).join('');
    document.body.insertAdjacentHTML('beforeend', `<div class="bio" id="bio" role="dialog" aria-modal="true" aria-label="Team bio"><div class="media"><img alt=""></div><div class="bio__body"></div><button class="theater__close" aria-label="Close bio">✕</button></div>`);
    const bio = $('#bio');
    const close = () => { bio.classList.remove('is-open'); lenis?.start(); document.body.style.overflow = ''; };
    box.addEventListener('click', (e) => {
      const b = e.target.closest('.person'); if (!b) return;
      const p = TO.team[+b.dataset.i];
      $('img', bio).src = p.img; $('img', bio).alt = p.name;
      $('.bio__body', bio).innerHTML = `<span class="mono" style="color:var(--ember-deep)">${esc(p.role)}</span><h2>${esc(p.name)}</h2>${p.bio.map((t) => `<p>${esc(t)}</p>`).join('')}`;
      bio.classList.add('is-open'); lenis?.stop(); document.body.style.overflow = 'hidden';
      $('.theater__close', bio).focus();
    });
    $('.theater__close', bio).addEventListener('click', close);
    addEventListener('keydown', (e) => e.key === 'Escape' && bio.classList.contains('is-open') && close());
  }

  /* ---------------- ACADEMY week bar */
  function academy() {
    phones();
    const A = TO.academy, st = $('#stations'), wk = $('#weeks'), bar = $('#weekbar');
    if (!st) return;
    const col = { story: 'var(--ember)', camera: 'var(--volt)', lighting: 'var(--bone)', editing: '#c7bfb0' };
    st.innerHTML = A.stations.map((s, i) => `<button class="station${i === 0 ? ' is-on' : ''}" role="tab" aria-selected="${i === 0}" data-s="${s.id}"><div><span class="mono">Station · Weeks ${s.number}</span><div class="weeks">${s.number}</div></div><div><b>${esc(s.label)}</b><p style="margin:10px 0 0">${esc(s.summary)}</p><p class="mono" style="margin:14px 0 0;text-transform:none;letter-spacing:0;opacity:.75">Outcome — ${esc(s.outcome)}</p></div></button>`).join('');
    bar.innerHTML = A.weeks.map((w) => `<span style="background:${col[w.station]}" data-s="${w.station}">${w.week}</span>`).join('');
    const show = (id) => {
      $$('.station', st).forEach((b) => { const on = b.dataset.s === id; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', on); });
      $$('span', bar).forEach((s) => (s.style.opacity = s.dataset.s === id ? 1 : 0.28));
      wk.innerHTML = A.weeks.filter((w) => w.station === id).map((w) => `<div class="week"><span class="mono ember">Week ${w.week}</span><b>${esc(w.title)}</b><div><span class="mono">Learn</span><p>${esc(w.learn)}</p></div><div><span class="mono">Make</span><p>${esc(w.make)}</p></div></div>`).join('');
      if (hasGsap) gsap.from($$('.week', wk), { opacity: 0, y: 24, stagger: 0.07, duration: 0.7, ease: 'expo.out' });
    };
    st.addEventListener('click', (e) => { const b = e.target.closest('.station'); if (b) show(b.dataset.s); });
    show('story');
    if (hasGsap && window.ScrollTrigger) gsap.from($$('span', bar), { scaleY: 0, transformOrigin: 'bottom', stagger: 0.05, duration: 0.6, ease: 'back.out(2)', scrollTrigger: { trigger: bar, start: 'top 90%' } });
  }

  /* ---------------- CONTACT: compose an email (static hosting has no form backend) */
  function contact() {
    const form = $('#project-form');
    if (!form) return;
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const d = new FormData(form);
      const body = `Name: ${d.get('name')}\nOrganization: ${d.get('org') || '—'}\nEmail: ${d.get('email')}\nBudget: ${d.get('budget') || 'Not sure yet'}\n\n${d.get('message')}`;
      const action = form.getAttribute('action');
      if (action && action.startsWith('http')) { form.submit(); return; }
      location.href = `mailto:${TO.studio.email}?subject=${encodeURIComponent('New project — ' + (d.get('org') || d.get('name')))}&body=${encodeURIComponent(body)}`;
      $('#form-note').textContent = 'Your email app should open with the details filled in. If it doesn’t, write to ' + TO.studio.email + '.';
    });
  }

  /* ------------------------------------------------------------ boot */
  chrome();
  grain();
  cursor();
  smooth();
  theaterBind();
  viewer();
  ({ home, work, film, about, academy, contact, services: caps }[page] || (() => {}))();
  if (page !== 'home') { bands(); manifesto(); }
  reveals();
  copyEmail();
  closing();
  if (page !== 'home') studioPan();
  addEventListener('load', () => window.ScrollTrigger && ScrollTrigger.refresh());
})();
