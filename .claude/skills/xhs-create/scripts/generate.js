#!/usr/bin/env node
/**
 * Xiaohongshu Image Generator
 * Reads a slide config JSON file, renders HTML slides, screenshots to PNG.
 *
 * Usage: node generate.js <slide-config.json>
 * Output: PNG files in the config's outputDir (default: same dir as config)
 */

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

// ── Load Configs ──────────────────────────────────────────────
const skillDir = path.resolve(__dirname, '..');
const brand = JSON.parse(fs.readFileSync(path.join(skillDir, 'brand-config.json'), 'utf8'));
const slideConfig = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));

const outDir = slideConfig.outputDir || path.dirname(process.argv[2]);
const C = brand.colors;
const W = brand.canvas.width;
const H = brand.canvas.height;

// ── CSS Template ──────────────────────────────────────────────
function css() {
  return `
* { margin:0; padding:0; box-sizing:border-box; }
body { font-family: "STHeiti Medium", -apple-system, "Hiragino Sans GB", sans-serif; }
.slide { width:${W}px; height:${H}px; position:relative; overflow:hidden;
  background: linear-gradient(160deg, ${C.bgStart} 0%, ${C.bgMid} 40%, ${C.bgEnd} 100%); }

/* Decorations */
.geo-ring { position:absolute; border:2px solid ${C.ringColor}; border-radius:50%; }
.geo-dot { position:absolute; border-radius:50%; background:rgba(255,255,255,0.06); }
.geo-line { position:absolute; background:linear-gradient(90deg, transparent, rgba(255,255,255,0.06), transparent); height:1px; }

/* Components */
.tag { display:inline-block; border:1px solid ${C.faint}; border-radius:100px;
  padding:10px 28px; font-size:22px; font-weight:600; color:${C.primary};
  letter-spacing:0.3em; }
.card { background:${C.cardBg}; border:1px solid ${C.cardBorder};
  border-radius:24px; padding:36px 40px; }
.divider { width:80px; height:2px; background:linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent); margin:0 auto; }
.divider-red { width:60px; height:3px; background:${C.accent}; border-radius:2px; }
.bottom-accent { position:absolute; bottom:0; left:0; right:0; height:4px;
  background:linear-gradient(90deg, transparent, ${C.accent}, transparent); }
.flex-center { display:flex; align-items:center; justify-content:center; }
.text-center { text-align:center; }
.z1 { z-index:1; position:relative; }

/* Typography */
.fw9 { font-weight:900; } .fw7 { font-weight:700; } .fw6 { font-weight:600; }
.white { color:${C.primary}; } .red { color:${C.accent}; }
.dim { color:${C.dim}; } .muted { color:${C.muted}; }

/* SVG icon */
.icon-svg { display:inline-block; width:48px; height:48px; }

/* Service card in grid */
.service-grid { display:grid; gap:30px; }
.service-card { text-align:center; padding:40px 24px; }
.service-card .name { font-size:30px; font-weight:700; color:${C.primary}; margin-top:14px; }

/* Cover styles */
.cover-title { font-size:96px; font-weight:900; color:${C.primary}; line-height:1.25; letter-spacing:3px; }
.cover-subtitle { font-size:48px; font-weight:600; color:rgba(255,255,255,0.9); }
.cover-accent { font-size:64px; font-weight:900; color:${C.accent}; }

/* Big number styles */
.big-number { font-size:220px; font-weight:900; color:${C.accent}; line-height:0.9; letter-spacing:-4px; }
.big-text { font-size:88px; font-weight:900; color:${C.primary}; letter-spacing:8px; }

/* Split layout */
.split-char { font-size:200px; font-weight:900; color:${C.primary}; line-height:1; }
.split-label { font-size:26px; color:${C.dim}; letter-spacing:2px; margin-top:16px; }
.split-divider { width:2px; height:180px; background:linear-gradient(180deg, transparent, rgba(255,255,255,0.3), transparent); }

/* Footer quote */
.footer-quote { font-size:36px; font-weight:600; color:${C.primary}; }

/* Mission lines */
.mission-main { font-size:32px; font-weight:600; color:${C.primary}; line-height:2; }
.mission-sub { font-size:28px; color:${C.dim}; line-height:2; margin-top:8px; }

/* Generic elements */
.page-title { font-size:52px; font-weight:700; color:${C.primary}; }
.platform-tag { font-size:24px; }
.hotline-text { font-size:40px; font-weight:700; color:${C.primary}; letter-spacing:2px; }
.cta-text { font-size:28px; color:${C.dim}; margin-top:30px; }
.url-text { font-size:24px; color:${C.muted}; letter-spacing:3px; margin-top:60px; }
.ending-slogan { font-size:80px; font-weight:900; color:${C.primary}; letter-spacing:4px; }
`;
}

// ── SVG Icons ─────────────────────────────────────────────────
const ICONS = {
  repair: '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><circle cx="12" cy="12" r="10"/><path d="M8 12l3 3 5-5"/></svg>',
  install: '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"/></svg>',
  renovation: '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/></svg>',
  cleaning: '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path d="M12 2l3 7 7 1-5 5 2 7-7-4-7 4 2-7-5-5 7-1z"/></svg>',
  convenience: '<svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" stroke-width="1.5"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
};

function serviceGridHtml(services, cols) {
  const icons = { '上门维修': ICONS.repair, '上门安装': ICONS.install,
    '旧改翻新': ICONS.renovation, '家政保洁': ICONS.cleaning, '便民服务': ICONS.convenience };
  let rows = [];
  for (let i = 0; i < services.length; i += cols) {
    rows.push(services.slice(i, i + cols));
  }
  if (rows.length === 2 && rows[1].length === 2 && cols === 3) {
    // Center last row
    return `
      <div class="service-grid" style="grid-template-columns:repeat(3,1fr); max-width:900px; margin:0 auto 40px;">
        ${rows[0].map(s => `<div class="card service-card">${icons[s]||''}<div class="name">${s}</div></div>`).join('')}
      </div>
      <div class="service-grid" style="grid-template-columns:repeat(3,1fr); max-width:600px; margin:0 auto 40px;">
        <div></div>
        ${rows[1].map(s => `<div class="card service-card">${icons[s]||''}<div class="name">${s}</div></div>`).join('')}
      </div>`;
  }
  return `<div class="service-grid" style="grid-template-columns:repeat(${cols},1fr); max-width:900px; margin:0 auto 40px;">${
    services.map(s => `<div class="card service-card">${icons[s]||''}<div class="name">${s}</div></div>`).join('')
  }</div>`;
}

// ── Slide Renderers ───────────────────────────────────────────
function renderCover(s) {
  return `
<div class="slide flex-center" style="flex-direction:column;">
  <div class="geo-ring" style="width:600px;height:600px;top:-200px;right:-200px;"></div>
  <div class="geo-ring" style="width:400px;height:400px;bottom:-100px;left:-100px;"></div>
  <div class="geo-ring" style="width:800px;height:800px;top:50%;left:50%;transform:translate(-50%,-50%);border-color:rgba(255,255,255,0.04);"></div>
  <div class="z1 text-center">
    <div class="tag" style="margin-bottom:60px;">${s.tag||''}</div>
    <div class="cover-title">${(s.title||'').replace(/\n/g,'<br>')}</div>
    <div style="margin-top:50px;" class="cover-subtitle">
      ${(s.subtitle||'').replace(/\{(.+?)\}/g, '<span class="cover-accent">$1</span>')}
    </div>
    <div class="divider" style="margin-top:60px;"></div>
    <div style="margin-top:40px; font-size:26px; color:${C.muted}; letter-spacing:0.2em;">${s.hint||''}</div>
  </div>
  <div class="bottom-accent"></div>
</div>`;
}

function renderSplit(s) {
  return `
<div class="slide flex-center">
  <div class="geo-ring" style="width:300px;height:300px;top:60px;left:60px;"></div>
  <div class="geo-dot" style="width:12px;height:12px;top:120px;right:200px;"></div>
  <div class="geo-line" style="top:45%;left:10%;width:80%;"></div>
  <div class="z1 text-center" style="width:100%;">
    <div class="page-title" style="margin-bottom:80px;">${s.title||''}</div>
    <div style="display:flex;align-items:center;justify-content:center;gap:100px;">
      <div class="text-center">
        <div class="split-char">${s.left.big||''}</div>
        <div class="split-label">${s.left.label||''}</div>
      </div>
      <div class="split-divider"></div>
      <div class="text-center">
        <div style="font-size:160px;" class="split-char">${s.right.big||''}</div>
        <div class="split-label">${s.right.label||''}</div>
      </div>
    </div>
    ${s.footer ? `<div style="margin-top:100px;"><div class="divider-red" style="margin:0 auto 30px;"></div><div class="footer-quote">${s.footer}</div></div>` : ''}
  </div>
</div>`;
}

function renderCards(s) {
  return `
<div class="slide flex-center">
  <div class="geo-ring" style="width:500px;height:500px;bottom:-150px;right:-150px;"></div>
  <div class="z1" style="width:85%;">
    <div class="text-center page-title" style="margin-bottom:20px;">${s.title||''}</div>
    <div class="text-center"><div class="tag platform-tag" style="margin-bottom:70px;">${s.tag||''}</div></div>
    ${serviceGridHtml(s.services||[], s.cols||3)}
    <div class="text-center">
      ${s.stat ? `<div style="font-size:30px; color:${C.dim}; margin-bottom:10px;">${s.stat}</div>` : ''}
      ${s.sub ? `<div style="font-size:24px; color:${C.muted};">${s.sub}</div>` : ''}
    </div>
  </div>
</div>`;
}

function renderBigNumber(s) {
  return `
<div class="slide flex-center">
  <div class="geo-ring" style="width:700px;height:700px;top:50%;left:50%;transform:translate(-50%,-50%);border-color:rgba(255,255,255,0.05);"></div>
  <div class="geo-ring" style="width:500px;height:500px;top:50%;left:50%;transform:translate(-50%,-50%);border-color:rgba(255,255,255,0.08);"></div>
  <div class="geo-dot" style="width:16px;height:16px;top:200px;left:200px;background:rgba(239,68,68,0.3);"></div>
  <div class="z1 text-center">
    <div class="big-number">${s.number||''}</div>
    <div style="margin-top:10px;" class="big-text">${s.bigText||''}</div>
    <div class="divider" style="margin:60px auto;"></div>
    ${(s.lines||[]).map((l,i) => `<div class="${i===0?'mission-main':'mission-sub'}">${l}</div>`).join('')}
  </div>
</div>`;
}

function renderEnding(s) {
  return `
<div class="slide flex-center">
  <div class="geo-ring" style="width:450px;height:450px;top:-100px;right:-100px;"></div>
  <div class="geo-line" style="top:35%;left:15%;width:70%;"></div>
  <div class="geo-line" style="top:60%;left:15%;width:70%;"></div>
  <div class="z1 text-center">
    <div class="ending-slogan">${(s.slogan||'').replace(/\n/g,'<br>')}</div>
    <div class="divider" style="margin:60px auto;"></div>
    <div style="margin-top:50px; font-size:34px; font-weight:700; color:${C.primary}; letter-spacing:2px;">${s.cta||''}</div>
    ${s.sub ? `<div style="margin-top:30px; font-size:26px; color:${C.dim}; line-height:1.8;">${s.sub.replace(/\n/g,'<br>')}</div>` : ''}
  </div>
  <div class="bottom-accent"></div>
</div>`;
}

const RENDERERS = {
  cover: renderCover,
  split: renderSplit,
  cards: renderCards,
  bigNumber: renderBigNumber,
  ending: renderEnding,
};

// ── Build HTML ────────────────────────────────────────────────
function buildHtml(slides) {
  const slideHtml = slides.map(s => {
    const render = RENDERERS[s.type];
    if (!render) { console.error(`Unknown slide type: ${s.type}`); return ''; }
    return render(s);
  }).join('\n');

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="UTF-8"><style>${css()}</style></head><body>${slideHtml}</body></html>`;
}

// ── Main ──────────────────────────────────────────────────────
(async () => {
  const slides = slideConfig.slides;
  if (!slides || slides.length === 0) { console.error('No slides in config'); process.exit(1); }

  console.log(`Topic: ${slideConfig.topic}`);
  console.log(`Slides: ${slides.length}`);
  console.log(`Output: ${outDir}\n`);

  // Generate HTML
  const html = buildHtml(slides);
  const htmlPath = path.join(outDir, 'generated.html');
  fs.writeFileSync(htmlPath, html, 'utf8');
  console.log(`✓ HTML written to ${htmlPath}`);

  // Screenshot each slide
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`file://${htmlPath}`, { waitUntil: 'networkidle' });

  const slideEls = await page.$$('.slide');
  for (let i = 0; i < slideEls.length; i++) {
    const num = String(i + 1).padStart(2, '0');
    const name = slides[i].filename || `slide-${num}`;
    const filepath = path.join(outDir, `${num}-${name}.png`);
    await slideEls[i].screenshot({ path: filepath, type: 'png' });
    console.log(`✓ ${num}-${name}.png`);
  }

  await browser.close();
  console.log(`\nDone! ${slideEls.length} images saved to ${outDir}`);
})();
