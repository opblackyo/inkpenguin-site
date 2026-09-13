import { readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { projects, categories, reviewedOn } from '../src/projects-data.js';

const escape = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const visibility = project => project.visibility === 'public' ? '公開原始碼' : '私有 · 僅概要';
const badge = project => `<span class="project-visibility ${project.visibility}">${visibility(project)}</span>`;
const tags = project => project.stack.map(tag => `<span>${escape(tag)}</span>`).join('');
const card = project => `<a class="work-card project-card" href="${project.id}/" data-category="${project.category}" data-visibility="${project.visibility}" data-search="${escape([project.title, project.summary, ...project.stack].join(' ').toLowerCase())}">
  <div class="wc-ink" aria-hidden="true"></div><div class="project-card-top"><span>${categories[project.category]}</span>${badge(project)}</div>
  <h2 class="wc-title">${escape(project.title)}</h2><p class="wc-desc">${escape(project.summary)}</p>
  <div class="project-tags">${tags(project)}</div><div class="project-card-bottom"><span>${escape(project.status)}</span><span>閱讀專案 ↗</span></div></a>`;

function catalog() {
  return `<main id="main" class="portfolio-main" tabindex="-1"><header class="project-heading"><p class="kicker">作品選集 · SELECTED WORK</p>
  <h1>把想法，寫成作品。</h1><p class="project-lead">有些是可以操作的工具，有些是持續追問的研究。<br>在這裡，看見每個專案的目的、做法，以及還沒完成的部分。</p>
  <p class="catalog-summary">${projects.length} 組作品 · ${projects.filter(p => p.visibility === 'public').length} 組公開 · ${projects.filter(p => p.visibility === 'private').length} 組私有概要</p></header>
  <form class="catalog-tools" role="search" method="get" data-catalog><div class="catalog-search"><label for="project-search">搜尋作品</label><input id="project-search" name="q" type="search" placeholder="專案名稱、用途或技術…" maxlength="100"></div>
  <div><label for="project-category">主題分類</label><select id="project-category" name="category"><option value="all">全部分類</option>${Object.entries(categories).map(([key, value]) => `<option value="${key}">${value}</option>`).join('')}</select></div>
  <div><label for="project-visibility">原始碼</label><select id="project-visibility" name="visibility"><option value="all">公開與私有</option><option value="public">公開</option><option value="private">私有概要</option></select></div>
  <button type="reset" class="catalog-reset">清除篩選</button></form><p class="catalog-result" role="status" aria-live="polite" id="catalog-result">顯示 ${projects.length} 組作品</p>
  <div class="works-grid catalog-grid">${projects.map(card).join('')}</div><div class="catalog-empty" hidden><h2>這一頁，暫時留白。</h2><p>試試其他關鍵字，或清除篩選看看所有作品。</p><button type="button" data-clear-filters>顯示全部作品</button></div>
  <aside class="project-note"><p>私有專案只公開用途與概念，不開放原始碼，也不提供內部資料或績效。簡介依儲存庫文件及部分實作整理，不代表所有功能均已重新執行驗收。</p><p>內容盤點：<time datetime="${reviewedOn}">${reviewedOn}</time></p></aside></main>`;
}

function detail(project) {
  const related = projects.filter(p => p.id !== project.id && p.category === project.category).slice(0, 3);
  return `<main id="main" class="portfolio-main project-detail" tabindex="-1"><nav class="project-breadcrumb" aria-label="麵包屑"><a href="../">作品選集</a><span aria-hidden="true">／</span><span>${escape(project.title)}</span></nav>
  <header class="project-heading"><div class="project-card-top"><p class="kicker">${categories[project.category]} · PROJECT NOTES</p>${badge(project)}</div><h1 class="project-name">${escape(project.title)}</h1><p class="project-subtitle">${escape(project.subtitle)}</p><p class="project-lead">${escape(project.summary)}</p></header>
  <div class="project-layout"><article class="project-body"><section><p class="project-section-num">01 · 起點</p><h2>為什麼做這個專案</h2><p>${escape(project.context)}</p></section>
  <section><p class="project-section-num">02 · 實作</p><h2>在這裡探索的事</h2><ul>${project.features.map(feature => `<li>${escape(feature)}</li>`).join('')}</ul></section>
  <section class="project-boundary"><p class="project-section-num">03 · 邊界</p><h2>目前做到哪裡</h2><p>${escape(project.boundary)}</p></section></article>
  <aside class="project-meta"><dl><dt>目前定位</dt><dd>${escape(project.status)}</dd><dt>原始碼可見性</dt><dd>${visibility(project)}</dd><dt>最近推送</dt><dd><time datetime="${project.updated}">${project.updated}</time></dd><dt>技術與方法</dt><dd class="project-tags">${tags(project)}</dd></dl>
  ${project.repos.length ? `<div class="project-sources"><h2>原始碼與文件</h2>${project.repos.map(repo => `<a href="${repo.url}" target="_blank" rel="noopener noreferrer">${escape(repo.name)} <span aria-hidden="true">↗</span><span class="sr-only">（另開分頁）</span></a>`).join('')}</div>` : '<div class="private-notice"><p>原始碼未公開</p><p>此頁是公開作品摘要，不是取得私有儲存庫權限的入口。</p><a href="../../index.html#contact">聯絡我，聊聊這個專案 ↗</a></div>'}
  </aside></div><section class="project-related"><h2>沿著這條線，再看看</h2><div>${related.map(p => `<a href="../${p.id}/">${escape(p.title)} <span>↗</span></a>`).join('') || '<a href="../">回到全部作品 ↗</a>'}</div></section>
  <p class="project-note">盤點日期 ${reviewedOn}。最近推送日期不代表功能完成度、部署狀態或實際使用頻率。</p></main>`;
}

export function renderPortfolio(template, id = null, built = false) {
  const project = id ? projects.find(p => p.id === id) : null;
  const missing = id && !project;
  const title = missing ? '找不到這份作品' : project ? project.title : '作品選集';
  const description = project?.summary || 'InkPenguin 墨企鵝的研究、工具、平台與遊戲作品選集，清楚區分公開原始碼、私有概要與實作邊界。';
  const prefix = id ? '../../' : '../';
  let html = template.replace(/<title>[\s\S]*?<\/title>/, `<title>${escape(title)} · InkPenguin 墨企鵝</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escape(description)}">`)
    .replace(/<main\b[\s\S]*?<\/main>/, missing ? '<main id="main" class="portfolio-main" tabindex="-1"><h1>這份作品，還沒有落筆。</h1><p><a href="../">返回作品選集</a></p></main>' : project ? detail(project) : catalog());
  // Adjust only the shared header/footer; project content has its own links.
  const mainStart = html.indexOf('<main');
  const mainEnd = html.indexOf('</main>') + 7;
  const shared = source => source.replace(/href="#works"/g, `href="${prefix}projects/"`)
    .replace(/href="#(research|about|contact|top)"/g, `href="${prefix}index.html#$1"`)
    .replace(/href="#" data-soon/g, 'href="#" data-soon');
  html = shared(html.slice(0, mainStart)) + html.slice(mainStart, mainEnd) + shared(html.slice(mainEnd));
  html = html.replace(/(href|src)="(?:\.\/)?assets\//g, `$1="${prefix}assets/`);
  if (!built) html = html.replace('href="style.css"', `href="${prefix}style.css"`).replace('src="script.js"', `src="${prefix}script.js"`);
  const canonical = `https://www.inkpenguin.com/projects/${project ? `${project.id}/` : ''}`;
  html = html.replace('</head>', `${missing ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${canonical}"><meta property="og:title" content="${escape(title)} · InkPenguin"><meta property="og:description" content="${escape(description)}"><meta property="og:type" content="website"><meta property="og:url" content="${canonical}">`}</head>`);
  return { html, status: missing ? 404 : 200 };
}

export function portfolioPlugin() {
  let config;
  return {
    name: 'static-project-portfolio',
    configResolved(value) { config = value; },
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const pathname = new URL(req.url, 'http://localhost').pathname;
        const match = pathname.match(/^\/projects(?:\/([^/]+))?\/?$/);
        if (!match) return next();
        if (!pathname.endsWith('/')) { res.writeHead(302, { Location: pathname + '/' + new URL(req.url, 'http://localhost').search }); res.end(); return; }
        try {
          const page = renderPortfolio(readFileSync(resolve(config.root, 'index.html'), 'utf8'), match[1] || null);
          const html = await server.transformIndexHtml(pathname, page.html);
          res.writeHead(page.status, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html);
        } catch (error) { next(error); }
      });
    },
    async closeBundle() {
      if (config.command !== 'build') return;
      const output = resolve(config.root, config.build.outDir);
      const template = readFileSync(resolve(output, 'index.html'), 'utf8');
      for (const id of [null, ...projects.map(p => p.id)]) {
        const file = resolve(output, 'projects', ...(id ? [id] : []), 'index.html');
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, renderPortfolio(template, id, true).html);
      }
    },
  };
}
