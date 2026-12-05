// Fabrication d'une vidéo MP4 à partir d'un instant (photo + audio), entièrement dans le navigateur.
// Rien n'est envoyé au serveur : l'hébergement n'a pas besoin d'outil vidéo.
//
// 1. Méthode rapide (WebCodecs + mp4-muxer) : l'image et l'audio sont encodés hors temps réel,
//    une séance de 5 minutes se prépare en quelques dizaines de secondes.
// 2. Méthode de secours (MediaRecorder) : la vidéo est « filmée » en temps réel, pendant toute la durée de l'audio.
(() => {
  'use strict';

  const W = 1080, H = 1350;          // format 4:5, le mieux affiché sur Instagram, Facebook et WhatsApp
  const FPS = 25;
  const END = 4;                     // secondes de carte finale avec le lien de l'application
  const C = { bg: '#f6f3ee', bg2: '#eaf0eb', ink: '#2f3a34', muted: '#7a857f', green: '#5f7f6e', violet: '#6b5aa3', violetSoft: '#ece7f7', sand: '#e9dcc7', cream: '#f6efe4' };

  const loadScript = (src) => new Promise((ok, ko) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => ko(new Error('script'));
    document.head.appendChild(s);
  });

  const loadImage = (src) => new Promise((ok, ko) => {
    const img = new Image();
    img.onload = () => ok(img); img.onerror = () => ko(new Error('image'));
    img.src = src;
  });

  async function loadFonts() {
    if (!window.FontFace || !document.fonts) return;
    const faces = [
      new FontFace('LoraVideo', 'url(/assets/fonts/Lora.ttf)', { weight: '400 700' }),
      new FontFace('LoraVideo', 'url(/assets/fonts/Lora-Italic.ttf)', { style: 'italic', weight: '400 700' }),
    ];
    await Promise.all(faces.map((f) => f.load().then(() => document.fonts.add(f)).catch(() => {})));
  }
  const serif = (size, style = '', weight = '400') => `${style} ${weight} ${size}px LoraVideo, Lora, Georgia, serif`;

  // Découpe un texte en lignes qui tiennent dans maxW (en respectant les retours à la ligne).
  function wrap(ctx, text, maxW) {
    const lines = [];
    for (const para of text.split(/\n+/)) {
      let line = '';
      for (const word of para.split(/\s+/).filter(Boolean)) {
        const test = line ? line + ' ' + word : word;
        if (ctx.measureText(test).width <= maxW || !line) line = test;
        else { lines.push(line); line = word; }
      }
      if (line) lines.push(line);
    }
    return lines;
  }

  // Choisit la plus grande taille de texte qui tient dans la zone ; coupe avec « … » si le texte est très long.
  function fitText(ctx, text, maxW, maxH, { max, min, style, weight, lh }) {
    for (let size = max; size >= min; size -= 2) {
      ctx.font = serif(size, style, weight);
      const lines = wrap(ctx, text, maxW);
      if (lines.length * size * lh <= maxH) return { size, lines };
    }
    ctx.font = serif(min, style, weight);
    const lines = wrap(ctx, text, maxW);
    const keep = Math.max(1, Math.floor(maxH / (min * lh)));
    if (lines.length > keep) {
      lines.length = keep;
      let last = lines[keep - 1];
      while (last && ctx.measureText(last + ' …').width > maxW) last = last.replace(/\s*\S+$/, '');
      lines[keep - 1] = last + ' …';
    }
    return { size: min, lines };
  }

  function drawLines(ctx, lines, x, y, size, lh, align = 'center') {
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    lines.forEach((l, i) => ctx.fillText(l, x, y + size + i * size * lh - size * (lh - 1) / 2 + size * 0.05));
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function softBackground(ctx) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, C.bg2); g.addColorStop(1, C.bg);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const r1 = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.85, 0, W * 0.8);
    r1.addColorStop(0, C.violetSoft); r1.addColorStop(1, 'rgba(236,231,247,0)');
    ctx.fillStyle = r1; ctx.fillRect(0, 0, W, H);
    const r2 = ctx.createRadialGradient(W * 0.1, H, 0, W * 0.1, H, W * 0.7);
    r2.addColorStop(0, C.sand); r2.addColorStop(1, 'rgba(233,220,199,0)');
    ctx.fillStyle = r2; ctx.fillRect(0, 0, W, H);
  }

  function footer(ctx, icon, host) {
    ctx.font = serif(34, '', '600');
    const tw = ctx.measureText(host).width;
    const iw = 56, gap = 16;
    const x = (W - tw - iw - gap) / 2, y = H - 92;
    if (icon) ctx.drawImage(icon, x, y - iw / 2 - 2, iw, iw);
    ctx.fillStyle = C.green;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(host, x + iw + gap, y);
  }

  // Image principale : photo en haut, titre et texte de l'instant dessous, adresse de l'appli en bas.
  function drawMain(ctx, { photo, icon, title, text, host }) {
    softBackground(ctx);
    let top = 70;
    if (photo) {
      const ph = 760, pw = W - 2 * 60;
      const s = Math.max(pw / photo.width, ph / photo.height);
      const sw = pw / s, sh = ph / s;
      ctx.save();
      roundRect(ctx, 60, 60, pw, ph, 36); ctx.clip();
      ctx.drawImage(photo, (photo.width - sw) / 2, (photo.height - sh) / 2, sw, sh, 60, 60, pw, ph);
      ctx.restore();
      top = 60 + ph + 50;
    }
    const bottom = H - 150;
    const maxW = W - 2 * 90;
    const quote = photo ? 0 : 170;                         // guillemet décoratif quand il n'y a pas de photo
    const space = bottom - top - quote;
    const t1 = title ? fitText(ctx, title, maxW, Math.min(space * 0.4, 180), { max: photo ? 56 : 66, min: 38, weight: '600', lh: 1.25 }) : null;
    const h1 = t1 ? t1.lines.length * t1.size * 1.25 + 24 : 0;
    const t2 = text ? fitText(ctx, text, maxW, space - h1, { max: photo ? 44 : 58, min: 28, style: 'italic', lh: 1.45 }) : null;
    const h2 = t2 ? t2.lines.length * t2.size * 1.45 : 0;
    // Sans photo, le bloc de texte est centré verticalement
    let y = photo ? top : top + Math.max(0, (space - h1 - h2) / 2);
    if (!photo) {
      ctx.fillStyle = 'rgba(138,120,192,.55)';
      ctx.font = serif(160, '', '400'); ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
      ctx.fillText('“', W / 2, y + 150);
      y += quote;
    }
    if (t1) {
      ctx.font = serif(t1.size, '', '600');
      ctx.fillStyle = C.violet;
      drawLines(ctx, t1.lines, W / 2, y, t1.size, 1.25);
      y += h1;
    }
    if (t2) {
      ctx.font = serif(t2.size, 'italic', '400');
      ctx.fillStyle = C.ink;
      drawLines(ctx, t2.lines, W / 2, y, t2.size, 1.45);
    }
    footer(ctx, icon, host);
  }

  // Carte finale : invitation à retrouver un instant chaque jour.
  function drawEnd(ctx, { icon, site, tagline, host }) {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#9a8bcc'); g.addColorStop(0.55, '#7a92a0'); g.addColorStop(1, C.green);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (icon) ctx.drawImage(icon, (W - 260) / 2, 250, 260, 260);
    ctx.fillStyle = C.cream; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.font = serif(76, '', '600');
    ctx.fillText(site, W / 2, 640);
    const t = fitText(ctx, tagline, W - 180, 140, { max: 46, min: 32, style: 'italic', lh: 1.35 });
    drawLines(ctx, t.lines, W / 2, 680, t.size, 1.35);
    ctx.font = serif(40, '', '400');
    ctx.fillText('Retrouvez un nouvel instant chaque jour sur', W / 2, 930);
    ctx.font = serif(60, '', '700');
    const tw = ctx.measureText(host).width;
    ctx.fillStyle = 'rgba(246,239,228,.95)';
    roundRect(ctx, (W - tw) / 2 - 40, 975, tw + 80, 110, 55); ctx.fill();
    ctx.fillStyle = C.green;
    ctx.fillText(host, W / 2, 1052);
  }

  async function decodeAudio(url, rate) {
    const res = await fetch(url);
    if (!res.ok) throw new Error('audio');
    const bytes = await res.arrayBuffer();
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const ctx = new Ctx(1, 1, rate);
    const buf = await new Promise((ok, ko) => {
      const p = ctx.decodeAudioData(bytes, ok, ko);
      if (p && p.then) p.then(ok, ko);
    });
    // Mono : une voix de sophrologue, deux fois moins de mémoire et de poids
    const mono = new Float32Array(buf.length);
    for (let ch = 0; ch < buf.numberOfChannels; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < d.length; i++) mono[i] += d[i] / buf.numberOfChannels;
    }
    return { samples: mono, rate: buf.sampleRate, duration: buf.duration };
  }

  // Codec vidéo H.264 accepté par l'appareil (profil le plus compatible possible)
  async function pickVideoCodec() {
    if (!window.VideoEncoder || !window.AudioEncoder || !window.VideoFrame || !window.AudioData) return null;
    for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028', 'avc1.42002a']) {
      const cfg = { codec, width: W, height: H, bitrate: 2_500_000, framerate: FPS, avc: { format: 'avc' } };
      try { if ((await VideoEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) { /* suivant */ }
    }
    return null;
  }
  async function pickAudio() {
    for (const sampleRate of [48000, 44100]) {
      const cfg = { codec: 'mp4a.40.2', sampleRate, numberOfChannels: 1, bitrate: 96000 };
      try { if ((await AudioEncoder.isConfigSupported(cfg)).supported) return cfg; } catch (e) { /* suivant */ }
    }
    return null;
  }

  // --- Méthode rapide ---
  async function encodeFast({ vcfg, acfg, mainCanvas, endCanvas, audio, onProgress }) {
    const { Muxer, ArrayBufferTarget } = window.Mp4Muxer;
    const target = new ArrayBufferTarget();
    const muxer = new Muxer({
      target,
      video: { codec: 'avc', width: W, height: H, frameRate: FPS },
      audio: { codec: 'aac', numberOfChannels: 1, sampleRate: acfg.sampleRate },
      fastStart: 'in-memory',
      firstTimestampBehavior: 'offset',
    });
    let failure = null;
    const venc = new VideoEncoder({ output: (c, m) => muxer.addVideoChunk(c, m), error: (e) => { failure = e; } });
    venc.configure(vcfg);
    const aenc = new AudioEncoder({ output: (c, m) => muxer.addAudioChunk(c, m), error: (e) => { failure = e; } });
    aenc.configure(acfg);

    // Audio : morceaux d'environ 0,1 s
    const block = Math.round(acfg.sampleRate / 10);
    for (let i = 0; i < audio.samples.length; i += block) {
      const part = audio.samples.subarray(i, Math.min(i + block, audio.samples.length));
      const data = new AudioData({ format: 'f32-planar', sampleRate: acfg.sampleRate, numberOfFrames: part.length, numberOfChannels: 1, timestamp: Math.round(i / acfg.sampleRate * 1e6), data: part });
      aenc.encode(data); data.close();
      if (aenc.encodeQueueSize > 40) await new Promise((r) => setTimeout(r, 0));
      if (failure) throw failure;
    }

    // Vidéo : la même image pendant l'audio (fondu d'entrée), puis la carte finale (fondu enchaîné)
    const work = document.createElement('canvas');
    work.width = W; work.height = H;
    const wctx = work.getContext('2d');
    const total = Math.ceil((audio.duration + END) * FPS);
    const mainEnd = Math.round(audio.duration * FPS);
    const fade = Math.round(FPS * 0.8);
    const still = new VideoFrame(mainCanvas, { timestamp: 0 });
    const endStill = new VideoFrame(endCanvas, { timestamp: 0 });
    const dur = Math.round(1e6 / FPS);
    try {
      for (let f = 0; f < total; f++) {
        const ts = Math.round(f * 1e6 / FPS);
        let frame;
        if (f < fade) {                                            // fondu d'ouverture
          wctx.globalAlpha = 1; wctx.fillStyle = C.bg; wctx.fillRect(0, 0, W, H);
          wctx.globalAlpha = f / fade; wctx.drawImage(mainCanvas, 0, 0); wctx.globalAlpha = 1;
          frame = new VideoFrame(work, { timestamp: ts, duration: dur });
        } else if (f >= mainEnd && f < mainEnd + fade) {           // passage à la carte finale
          wctx.globalAlpha = 1; wctx.drawImage(mainCanvas, 0, 0);
          wctx.globalAlpha = (f - mainEnd) / fade; wctx.drawImage(endCanvas, 0, 0); wctx.globalAlpha = 1;
          frame = new VideoFrame(work, { timestamp: ts, duration: dur });
        } else {
          frame = new VideoFrame(f < mainEnd ? still : endStill, { timestamp: ts, duration: dur });
        }
        venc.encode(frame, { keyFrame: f % (FPS * 5) === 0 || f === mainEnd + fade });
        frame.close();
        if (venc.encodeQueueSize > 8) {
          while (venc.encodeQueueSize > 2) await new Promise((r) => setTimeout(r, 1));
        }
        if (failure) throw failure;
        if (f % FPS === 0) onProgress(f / total);
      }
      await Promise.all([venc.flush(), aenc.flush()]);
    } finally {
      still.close(); endStill.close();
      try { venc.close(); } catch (e) { /* déjà fermé */ }
      try { aenc.close(); } catch (e) { /* déjà fermé */ }
    }
    if (failure) throw failure;
    muxer.finalize();
    return new Blob([target.buffer], { type: 'video/mp4' });
  }

  // --- Méthode de secours : enregistrement en temps réel ---
  async function encodeRealtime({ mainCanvas, endCanvas, audioUrl, onProgress }) {
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    if (!canvas.captureStream || !window.MediaRecorder) throw new Error('unsupported');
    const AC = window.AudioContext || window.webkitAudioContext;
    const ac = new AC();
    await ac.resume();
    const buf = await new Promise((ok, ko) => fetch(audioUrl).then((r) => r.arrayBuffer()).then((b) => {
      const p = ac.decodeAudioData(b, ok, ko); if (p && p.then) p.then(ok, ko);
    }).catch(ko));
    const dest = ac.createMediaStreamDestination();
    const src = ac.createBufferSource();
    src.buffer = buf; src.connect(dest);
    const stream = new MediaStream([...canvas.captureStream(FPS).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const type = ['video/mp4;codecs=avc1,mp4a', 'video/mp4;codecs="avc1.42E01E, mp4a.40.2"', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm']
      .find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, type ? { mimeType: type, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 96000 } : undefined);
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((ok) => { rec.onstop = ok; });
    const total = buf.duration + END;
    rec.start(1000);
    const t0 = ac.currentTime + 0.3;
    src.start(t0);
    // Dessin régulier (setInterval continue même si l'écran ne bouge pas, contrairement à requestAnimationFrame)
    const timer = setInterval(() => {
      const t = ac.currentTime - t0;
      ctx.globalAlpha = 1;
      if (t < buf.duration) {
        ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
        ctx.globalAlpha = Math.min(1, Math.max(0, t / 0.8)); ctx.drawImage(mainCanvas, 0, 0);
      } else {
        ctx.drawImage(mainCanvas, 0, 0);
        ctx.globalAlpha = Math.min(1, (t - buf.duration) / 0.8); ctx.drawImage(endCanvas, 0, 0);
      }
      ctx.globalAlpha = 1;
      onProgress(Math.min(1, Math.max(0, t / total)));
      if (t >= total) { clearInterval(timer); rec.stop(); }
    }, 1000 / FPS);
    await done;
    stream.getTracks().forEach((tr) => tr.stop());
    ac.close().catch(() => {});
    const mime = (rec.mimeType || type || 'video/webm').split(';')[0];
    return new Blob(chunks, { type: mime });
  }

  /**
   * opts : { image, audio, title, text, site, tagline, host, onProgress(fraction, message) }
   * Renvoie un File vidéo (MP4 dans la plupart des cas).
   */
  async function make(opts) {
    const onProgress = opts.onProgress || (() => {});
    onProgress(0, 'Préparation…');
    const [photo, icon] = await Promise.all([
      opts.image ? loadImage(opts.image).catch(() => null) : null,
      loadImage('/assets/icon-512.png').catch(() => null),
      loadFonts(),
    ]);
    const mainCanvas = document.createElement('canvas');
    mainCanvas.width = W; mainCanvas.height = H;
    drawMain(mainCanvas.getContext('2d'), { photo, icon, title: (opts.title || '').trim(), text: (opts.text || '').trim(), host: opts.host });
    const endCanvas = document.createElement('canvas');
    endCanvas.width = W; endCanvas.height = H;
    drawEnd(endCanvas.getContext('2d'), { ...opts, icon });

    let blob = null;
    const vcfg = await pickVideoCodec();
    const acfg = vcfg ? await pickAudio() : null;
    if (vcfg && acfg) {
      try {
        if (!window.Mp4Muxer) await loadScript('/assets/vendor/mp4-muxer.js');
        onProgress(0, 'Lecture de l’audio…');
        const audio = await decodeAudio(opts.audio, acfg.sampleRate);
        blob = await encodeFast({ vcfg, acfg, mainCanvas, endCanvas, audio, onProgress: (p) => onProgress(p, 'Fabrication de la vidéo…') });
      } catch (e) {
        console.warn('Vidéo rapide impossible, passage au mode temps réel', e);
        blob = null;
      }
    }
    if (!blob) {
      onProgress(0, 'Fabrication en temps réel (aussi longue que l’audio)… Gardez l’écran allumé.');
      blob = await encodeRealtime({ mainCanvas, endCanvas, audioUrl: opts.audio, onProgress: (p) => onProgress(p, 'Fabrication en temps réel… Gardez l’écran allumé.') });
    }
    onProgress(1, 'Vidéo prête');
    const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
    const name = 'instant-' + (opts.slug || 'sophro') + '.' + ext;
    return new File([blob], name, { type: blob.type });
  }

  window.SophroVideo = { make, W, H };
})();
