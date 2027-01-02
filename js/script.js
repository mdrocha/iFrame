/* ===== CONFIGURAÇÃO ===== */
const DISCORD_URL = "https://discord.gg";
const DONATION_URL = "";
const REQUEST_EMAIL = "cinetek@proton.me";
/* ======================== */

const HOST_METAHUB = ["images", "metahub", "space"].join(".");
const HOST_WAREZCDN = ["warezcdn", "click"].join(".");
const HOST_FORMSUBMIT = ["formsubmit", "co"].join(".");
const HTTPS = "https:" + String.fromCharCode(47, 47);

const app = document.getElementById("app");
let catalog = [], warnings = [], query = "";

const mobileQuery = matchMedia("(max-width: 860px)");
const homeLimit = () => (mobileQuery.matches ? 9 : 14);

const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const slug = v => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "-");

const PLAYERS = {
  [HOST_WAREZCDN]: ["/"],
  ["www." + HOST_WAREZCDN]: ["/"],
  ["myembed.shop"]: ["/filme/", "/serie/"],
  ["www.myembed.shop"]: ["/filme/", "/serie/"]
};

const typeFilters = {
  filme: { genre: "", year: "", audio: "", sort: "recentes" },
  serie: { genre: "", year: "", audio: "", sort: "recentes" }
};

function validatePlayerURL(raw){
  try {
    const clean = String(raw || "").trim().replace(/^http:\/\//i, "https://");
    const u = new URL(clean);
    const host = u.hostname.toLowerCase();
    const prefixes = PLAYERS[host];
    if (u.protocol !== "https:") return "";
    if (prefixes && prefixes.some(p => u.pathname.startsWith(p))) return u.href;
    if (host.endsWith("." + HOST_WAREZCDN)) return u.href;
    return "";
  } catch { return ""; }
}

function playerURL(tag){
  const src = tag.match(/\ssrc\s*=\s*["']([^"']+)["']/i)?.[1];
  return src ? validatePlayerURL(src) : "";
}

function parseList(text, defaultType = "filme"){
  const byId = new Map();
  let order = 0;
  for (const rawLine of text.split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const tag = trimmed.match(/<iframe\b[^>]*>(\s*<\/iframe>)?/i)?.[0] || "";
    const withoutTag = trimmed.replace(tag || /$^/, "").trim();
    const pipeIndex = withoutTag.indexOf("|");
    const metaPart = (pipeIndex >= 0 ? withoutTag.slice(0, pipeIndex) : withoutTag).trim();
    const overview = (pipeIndex >= 0 ? withoutTag.slice(pipeIndex + 1) : "").trim();

    const tokens = metaPart.split(/\s+/);
    const id = tokens.shift();
    if (!id || !/^(\d+|tt\d+)$/.test(id)) {
      warnings.push(`Linha ignorada: ${trimmed}`);
      continue;
    }

    let poster = "", year = "", directUrl = "", tipo = defaultType, audio = "";
    const genres = [], titleParts = [];

    for (const token of tokens) {
      if (/^(dub|leg)(lado|endado)?$/i.test(token) && titleParts.length === 0) {
        audio = /^leg/i.test(token) ? "Legendado" : "Dublado";
        continue;
      } else if (/^https?:\/\//i.test(token)) {
        directUrl = token;
      } else if (token.startsWith("tipo:")) {
        const val = slug(token.slice(5));
        if (val.startsWith("serie")) tipo = "serie";
        else if (val.startsWith("filme")) tipo = "filme";
      } else if (token.startsWith("capa:")) {
        const raw = token.slice(5).trim();
        if (/^(https:\/\/|\.?\/?(assets\/)?capas\/)/i.test(raw)) {
          poster = raw;
        }
      } else if (token.startsWith("ano:")) {
        year = token.slice(4).replace(/[^\d]/g, "").slice(0, 4);
      } else if (token.startsWith("genero:")) {
        genres.push(
          ...token.slice(7)
            .split(",")
            .map(g => g.replace(/_/g, " ").trim())
            .filter(Boolean)
        );
      } else {
        titleParts.push(token);
      }
    }

    if (!poster && id.startsWith("tt")) {
      poster = HTTPS + HOST_METAHUB + "/poster/medium/" + encodeURIComponent(id) + "/img";
    }

    let frame = tag ? playerURL(tag) : "";
    if (!frame && directUrl) {
      frame = validatePlayerURL(directUrl);
    }
    if (!frame && !tag && !directUrl) {
      const pathType = tipo === "serie" ? "/serie/" : "/filme/";
      frame = HTTPS + HOST_WAREZCDN + pathType + encodeURIComponent(id);
    }
    if (!frame && (tag || directUrl)) {
      warnings.push(`ID ${id}: player não aceito.`);
    }

    const title = titleParts.join(" ") || id;
    byId.delete(id);
    byId.set(id, { id, title, tipo, audio, frame, poster, year, genres, overview, addedOrder: order++ });
  }
  return [...byId.values()].reverse();
}

function load(){
  warnings = [];
  const filmesText = typeof window.FILMES_LISTA === "string" ? window.FILMES_LISTA : "";
  const seriesText = typeof window.SERIES_LISTA === "string" ? window.SERIES_LISTA : "";

  if (!filmesText.trim() && !seriesText.trim()) {
    warnings.push("Lista não carregada: confira se o arquivo está em assets/filmes.js (e não filmes.js.txt) ou se há algum erro de sintaxe no arquivo.");
  }

  const parsedFilmes = parseList(filmesText, "filme");
  const parsedSeries = parseList(seriesText, "serie");

  const merged = new Map();
  for (const item of [...parsedFilmes, ...parsedSeries]) {
    merged.delete(item.id);
    merged.set(item.id, item);
  }
  catalog = [...merged.values()];
  render();
}

const posterHTML = m =>
  `<div class="poster"><span>${esc(m.title)}</span>${m.poster ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(m.poster)}" alt="${esc(m.title)}" onerror="this.style.display='none';">` : ""}</div>`;

const cardHTML = m =>
  `<a class="card" href="#/filme/${esc(m.id)}">${posterHTML(m)}<h3>${esc(m.title)}</h3><p>${esc([m.year, m.genres[0]].filter(Boolean).join(" · "))}</p></a>`;

const grid = (list, emptyMsg = "Nenhum título encontrado.") => list.length
  ? list.map(cardHTML).join("")
  : `<p class="empty">${esc(emptyMsg)}</p>`;

const notice = () => warnings.length ? `<div class="note">${warnings.map(esc).join("<br>")}</div>` : "";

function home(){
  const s = slug(query);
  if (s) {
    const found = catalog.filter(m =>
      slug(m.title).includes(s) ||
      slug(m.id).includes(s) ||
      slug(m.year).includes(s) ||
      m.genres.some(gen => slug(gen).includes(s))
    );
    app.innerHTML = `${notice()}
      <h1>Resultados para "${esc(query.trim())}"</h1>
      <p class="sub">${found.length} ${found.length === 1 ? "título encontrado" : "títulos encontrados"}.</p>
      <div class="grid section-grid">${grid(found)}</div>`;
    return;
  }

  const limit = homeLimit();
  const recent = catalog.slice(0, limit);
  const releases = catalog
    .filter(m => m.tipo === "filme" && Number(m.year) > 0)
    .sort((a, b) => {
      const yearDiff = Number(b.year) - Number(a.year);
      if (yearDiff !== 0) return yearDiff;
      const idA = Number(String(a.id).replace(/^tt/, "")) || 0;
      const idB = Number(String(b.id).replace(/^tt/, "")) || 0;
      if (idB !== idA) return idB - idA;
      return b.addedOrder - a.addedOrder;
    })
    .slice(0, limit);

  app.innerHTML = `${notice()}
    <h1>Recentemente adicionados</h1>
    <p class="sub">Os últimos títulos que entraram no catálogo.</p>
    <div class="grid section-grid">${grid(recent)}</div>
    <h2>Lançamentos</h2>
    <p class="sub">Os últimos filmes lançados por ano de estreia.</p>
    <div class="grid section-grid">${grid(releases)}</div>`;
}

function catalogByType(tipo){
  const isSerie = tipo === "serie";
  const baseList = catalog.filter(m => m.tipo === tipo);
  const title = isSerie ? "Séries" : "Filmes";
  const subtitle = isSerie
    ? "Todas as séries disponíveis."
    : "Todos os filmes disponíveis.";
  const emptyMsg = isSerie
    ? "Nenhuma série cadastrada ainda."
    : "Nenhum filme cadastrado ainda.";

  const state = typeFilters[tipo] || (typeFilters[tipo] = { genre: "", year: "", audio: "", sort: "recentes" });

  const genreSet = new Set();
  const yearSet = new Set();
  const audioSet = new Set(["Dublado", "Legendado"]);

  for (const m of baseList) {
    m.genres.forEach(g => genreSet.add(g));
    if (m.year) yearSet.add(m.year);
    if (m.audio) audioSet.add(m.audio);
  }

  const genres = [...genreSet].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const years = [...yearSet].sort((a, b) => Number(b) - Number(a));
  const audios = [...audioSet];

  if (state.genre && !genres.some(g => slug(g) === state.genre)) state.genre = "";
  if (state.year && !years.includes(state.year)) state.year = "";
  if (state.audio && !audios.some(a => slug(a) === state.audio)) state.audio = "";

  app.innerHTML = `${notice()}
    <h1>${title}</h1>
    <p class="sub">${subtitle}</p>

    <div class="filter-bar" role="region" aria-label="Filtros de ${title}">
      <div class="filter-group">
        <label for="filter-genre">Gênero</label>
        <select id="filter-genre" class="filter-select">
          <option value="">Todos os Gêneros</option>
          ${genres.map(g => `<option value="${esc(slug(g))}" ${state.genre === slug(g) ? "selected" : ""}>${esc(g)}</option>`).join("")}
        </select>
      </div>

      <div class="filter-group">
        <label for="filter-year">Ano</label>
        <select id="filter-year" class="filter-select">
          <option value="">Todos os Anos</option>
          ${years.map(y => `<option value="${esc(y)}" ${state.year === y ? "selected" : ""}>${esc(y)}</option>`).join("")}
        </select>
      </div>

      <div class="filter-group">
        <label for="filter-audio">Áudio</label>
        <select id="filter-audio" class="filter-select">
          <option value="">Todos os Áudios</option>
          ${audios.map(a => `<option value="${esc(slug(a))}" ${state.audio === slug(a) ? "selected" : ""}>${esc(a)}</option>`).join("")}
        </select>
      </div>

      <div class="filter-group">
        <label for="filter-sort">Ordenar</label>
        <select id="filter-sort" class="filter-select">
          <option value="recentes" ${state.sort === "recentes" ? "selected" : ""}>Recentes</option>
          <option value="ano-desc" ${state.sort === "ano-desc" ? "selected" : ""}>Ano (mais novo)</option>
          <option value="ano-asc" ${state.sort === "ano-asc" ? "selected" : ""}>Ano (mais antigo)</option>
          <option value="az" ${state.sort === "az" ? "selected" : ""}>Título (A–Z)</option>
          <option value="za" ${state.sort === "za" ? "selected" : ""}>Título (Z–A)</option>
        </select>
      </div>
    </div>

    <div id="catalog-grid" class="grid section-grid"></div>`;

  const gridEl = document.getElementById("catalog-grid");
  const genreEl = document.getElementById("filter-genre");
  const yearEl = document.getElementById("filter-year");
  const audioEl = document.getElementById("filter-audio");
  const sortEl = document.getElementById("filter-sort");

  function applyFilters(){
    state.genre = genreEl.value;
    state.year = yearEl.value;
    state.audio = audioEl.value;
    state.sort = sortEl.value;

    let filtered = baseList.filter(m => {
      if (state.genre && !m.genres.some(g => slug(g) === state.genre)) return false;
      if (state.year && m.year !== state.year) return false;
      if (state.audio && slug(m.audio || "") !== state.audio) return false;
      return true;
    });

    if (state.sort === "ano-desc") {
      filtered = [...filtered].sort((a, b) => (Number(b.year) || 0) - (Number(a.year) || 0));
    } else if (state.sort === "ano-asc") {
      filtered = [...filtered].sort((a, b) => (Number(a.year) || 9999) - (Number(b.year) || 9999));
    } else if (state.sort === "az") {
      filtered = [...filtered].sort((a, b) => a.title.localeCompare(b.title, "pt-BR"));
    } else if (state.sort === "za") {
      filtered = [...filtered].sort((a, b) => b.title.localeCompare(a.title, "pt-BR"));
    }

    const hasActiveFilter = Boolean(state.genre || state.year || state.audio);
    gridEl.innerHTML = grid(
      filtered,
      hasActiveFilter ? "Nenhum título encontrado com esses filtros." : emptyMsg
    );
  }

  genreEl.addEventListener("change", applyFilters);
  yearEl.addEventListener("change", applyFilters);
  audioEl.addEventListener("change", applyFilters);
  sortEl.addEventListener("change", applyFilters);

  applyFilters();
}

function movie(id){
  const m = catalog.find(x => String(x.id) === String(id));
  if (!m) return home();
  const src = m.frame || "";
  const meta = [m.year, m.genres.join(", "), "ID " + m.id].filter(Boolean).join(" · ");
  const currentGenres = new Set(m.genres.map(slug));
  const similar = catalog
    .filter(x => x.id !== m.id && x.genres.some(g => currentGenres.has(slug(g))))
    .slice(0, 10);

  app.innerHTML = `<a class="back" href="#/">‹ Início</a>
    <div class="screen">${src ? `<iframe src="${esc(src)}" title="${esc(m.title)}" allow="autoplay; fullscreen; picture-in-picture; encrypted-media" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>` : "<p>Vídeo não disponível para este título.</p>"}</div>
    <h1>${esc(m.title)}</h1><p class="sub">${esc(meta)}</p>
    ${m.overview ? `<p style="max-width:720px;margin-top:14px">${esc(m.overview)}</p>` : ""}
    ${similar.length ? `<section class="similar"><h2>Títulos similares</h2><div class="carousel">${similar.map(cardHTML).join("")}</div></section>` : ""}`;
}

function requestsPage(){
  const cleanTarget = encodeURIComponent(REQUEST_EMAIL.trim());
  const ajaxEndpoint = HTTPS + HOST_FORMSUBMIT + "/ajax/" + cleanTarget;
  const plainEndpoint = HTTPS + HOST_FORMSUBMIT + "/" + cleanTarget;

  app.innerHTML = `<div class="request-box">
    <h1>Fazer pedido</h1>
    <p class="sub">Preencha os dados abaixo para solicitarmos a adição no catálogo.</p>

    <form id="req-form" class="req-form" action="${esc(plainEndpoint)}" method="POST">
      <input type="text" name="_honey" style="display:none" tabindex="-1" autocomplete="off">
      <input type="hidden" name="_captcha" value="false">
      <input type="hidden" name="_url" value="${esc(location.href)}">
      <input type="hidden" id="req-subject" name="_subject" value="Novo pedido no catálogo">

      <div class="field">
        <label class="field-label" for="req-title">Nome <span class="req-badge">Obrigatório</span></label>
        <input id="req-title" name="Titulo" type="text" required placeholder="Ex.: Interestelar">
        <span class="field-hint">Digite o nome do filme/série corretamente.</span>
      </div>

      <div class="field">
        <label class="field-label" for="req-year">Ano <span class="req-badge">Obrigatório</span></label>
        <input id="req-year" name="Ano" type="text" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" required placeholder="Ex.: 2014">
        <span class="field-hint">Digite o ano correto do filme/série.</span>
      </div>

      <div class="field">
        <label class="field-label" for="req-category">Categoria <span class="req-badge">Obrigatório</span></label>
        <select id="req-category" name="Categoria" required>
          <option value="Filme" selected>Filme</option>
          <option value="Série">Série</option>
          <option value="Anime">Anime</option>
        </select>
        <span class="field-hint">Selecione se é um filme, série ou anime.</span>
      </div>

      <div class="field">
        <span class="field-label">Escolha o Áudio <span class="req-badge">Obrigatório</span></span>
        <div class="radio-group" role="radiogroup" aria-label="Escolha o Áudio">
          <label class="radio-card">
            <input type="radio" name="Audio" value="Dublado" checked required>
            <span>Dublado</span>
          </label>
          <label class="radio-card">
            <input type="radio" name="Audio" value="Legendado" required>
            <span>Legendado</span>
          </label>
          <label class="radio-card">
            <input type="radio" name="Audio" value="Ambos (Dublado/Legendado)" required>
            <span>Ambos</span>
          </label>
        </div>
        <span class="field-hint">Selecione a preferência de áudio desejada.</span>
      </div>

      <div class="field">
        <label class="field-label" for="req-obs">Observação</label>
        <textarea id="req-obs" name="Observacao" placeholder="Ex.: Temporada específica, versão estendida, etc."></textarea>
        <span class="field-hint">Caso queira adicionar alguma obs.</span>
      </div>

      <div class="req-actions">
        <button class="btn" type="submit">Enviar pedido</button>
        <p id="req-status" class="sub" role="status"></p>
      </div>
    </form>
  </div>`;

  const form = document.getElementById("req-form");
  const status = document.getElementById("req-status");
  const subjectInput = document.getElementById("req-subject");

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const titulo = document.getElementById("req-title").value.trim();
    const ano = document.getElementById("req-year").value.trim();
    const categoria = document.getElementById("req-category").value;
    if (!titulo || !ano || !categoria) return;

    subjectInput.value = `Novo pedido (${categoria}): ${titulo} (${ano})`;
    status.textContent = "Enviando pedido…";

    try {
      const fd = new FormData(form);
      const res = await fetch(ajaxEndpoint, {
        method: "POST",
        headers: { "Accept": "application/json" },
        body: fd
      });
      const rawText = await res.text();
      let data = {};
      try { data = JSON.parse(rawText); } catch {}

      if (!res.ok || String(data.success) !== "true") {
        throw new Error(data.message || `HTTP ${res.status}`);
      }
      form.reset();
      status.textContent = data.message || "Pedido enviado com sucesso!";
    } catch (err) {
      if (err instanceof TypeError) {
        status.textContent = "Abrindo a página de envio…";
        form.submit();
        return;
      }
      status.textContent = `Falha no envio: ${err?.message || "erro de conexão ou bloqueador ativo"}`;
    }
  });
}

function donate(){
  app.innerHTML = `<div class="donate"><h1>Apoie o iFrame</h1>
    <p>Este projeto é <b>100% gratuito e sem anúncios</b>. Sua doação, de qualquer valor, ajuda a mantê-lo assim.</p>
    ${DONATION_URL ? `<a class="btn" href="${esc(DONATION_URL)}" target="_blank" rel="noopener">Fazer uma doação</a>` : '<span class="sub">Link de doação ainda não configurado.</span>'}</div>`;
}

function discordPage(){
  const invite = String(DISCORD_URL || "").trim();
  app.innerHTML = `<div class="donate discord-box">
    <h1>Comunidade no Discord</h1>
    <p>O Discord é o nosso canal oficial para avisar sobre <b>atualizações do catálogo</b>, novidades, correções e melhorias no site. Se o iFrame algum dia sair do ar ou mudar de endereço, é por lá que vamos avisar primeiro e manter todo mundo informado.</p>
    ${invite ? `<a class="btn btn-discord" href="${esc(invite)}" target="_blank" rel="noopener noreferrer">Entrar no servidor do Discord</a>` : '<span class="sub">Link do servidor do Discord ainda não configurado.</span>'}
  </div>`;
}

/* ===== CONTROLE DO MENU LATERAL MOBILE E BARRA DE PESQUISA NO HEADER ===== */
const drawer = document.getElementById("mobile-drawer");
const backdrop = document.getElementById("drawer-backdrop");
const menuToggle = document.getElementById("menu-toggle");
const drawerClose = document.getElementById("drawer-close");

const searchWrap = document.getElementById("header-search-wrap");
const headerSearchBtn = document.getElementById("header-search-btn");
const headerSearchClose = document.getElementById("header-search-close");
const searchInput = document.getElementById("q");

function closeDrawer(){
  if (!drawer) return;
  drawer.classList.remove("open");
  backdrop?.classList.remove("open");
  menuToggle?.setAttribute("aria-expanded", "false");
}

function openDrawer(){
  if (!drawer) return;
  drawer.classList.add("open");
  backdrop?.classList.add("open");
  menuToggle?.setAttribute("aria-expanded", "true");
}

function openHeaderSearch(){
  if (!searchWrap || !searchInput) return;
  searchWrap.classList.add("open");
  headerSearchBtn?.setAttribute("aria-expanded", "true");
  searchInput.focus();
}

function closeHeaderSearch(clearText = true){
  if (!searchWrap || !searchInput) return;
  searchWrap.classList.remove("open");
  headerSearchBtn?.setAttribute("aria-expanded", "false");
  if (clearText && (query || searchInput.value)) {
    query = "";
    searchInput.value = "";
    const page = location.hash.replace(/^#/, "").replace(/^\/+/, "").split("/")[0];
    if (!page) home();
  }
}

menuToggle?.addEventListener("click", openDrawer);
drawerClose?.addEventListener("click", closeDrawer);
backdrop?.addEventListener("click", closeDrawer);

headerSearchBtn?.addEventListener("click", () => {
  closeDrawer();
  openHeaderSearch();
});

headerSearchClose?.addEventListener("click", () => {
  closeHeaderSearch(true);
});

searchInput?.addEventListener("input", () => {
  query = searchInput.value;
  const page = location.hash.replace(/^#/, "").replace(/^\/+/, "").split("/")[0];
  if (page && query.trim()) {
    location.hash = "#/";
  } else if (!page) {
    home();
  }
});

searchInput?.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    closeHeaderSearch(true);
    searchInput.blur();
  }
});

function ensureDiscordLinks(){
  document.querySelectorAll('a[href="#/doar"], [data-nav="doar"]').forEach(donateLink => {
    const parent = donateLink.parentElement;
    if (!parent || parent.querySelector('a[href="#/discord"], [data-nav="discord"]')) return;
    const link = document.createElement("a");
    link.href = "#/discord";
    link.dataset.nav = "discord";
    link.textContent = "Discord";
    parent.insertBefore(link, donateLink);
  });
}

function render(){
  closeDrawer();
  document.querySelectorAll('a[href^="#/categorias"], a[href^="#/catalogo"], [data-nav="categorias"], [data-nav="catalogo"]').forEach(el => el.remove());
  ensureDiscordLinks();
  const hashPath = location.hash.replace(/^#/, "").replace(/^\/+/, "");
  const [page = "", a] = hashPath.split("/");
  document.querySelectorAll("[data-nav]").forEach(l => l.classList.toggle("on", l.dataset.nav === (page === "filme" ? "" : page)));
  if (page === "filmes") catalogByType("filme");
  else if (page === "series") catalogByType("serie");
  else if (page === "filme") movie(a);
  else if (page === "pedidos") requestsPage();
  else if (page === "discord") discordPage();
  else if (page === "doar") donate();
  else home();
}

mobileQuery.addEventListener("change", () => {
  if (!mobileQuery.matches) closeDrawer();
  const page = location.hash.replace(/^#/, "").replace(/^\/+/, "").split("/")[0];
  if (!page) home();
});
addEventListener("hashchange", () => { render(); scrollTo(0, 0); });
if (document.readyState === "loading") {
  document.addEventListener("DOMContentLoaded", load);
} else {
  load();
}

(function initCustomFilterSelects() {
  const arrowSvg = `
    <svg class="custom-select-arrow" xmlns="http://w3.org" width="14" height="14"
      viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
      stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="m6 9 6 6 6-6"/>
    </svg>`;

  function closeAll(except = null) {
    document.querySelectorAll('.custom-select.open').forEach((el) => {
      if (el !== except) {
        el.classList.remove('open');
        const btn = el.querySelector('.custom-select-trigger');
        if (btn) btn.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function enhanceSelect(select) {
    if (select.classList.contains('is-enhanced')) return;
    select.classList.add('is-enhanced');

    const wrap = document.createElement('div');
    wrap.className = 'custom-select';

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'custom-select-trigger';
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');

    const label = document.createElement('span');
    label.className = 'custom-select-label';
    trigger.appendChild(label);
    trigger.insertAdjacentHTML('beforeend', arrowSvg);

    const menu = document.createElement('div');
    menu.className = 'custom-select-menu';
    menu.setAttribute('role', 'listbox');

    function syncOptions() {
      menu.innerHTML = '';
      const selectedOpt = select.options[select.selectedIndex] || select.options[0];
      label.textContent = selectedOpt ? selectedOpt.textContent : '';

      Array.from(select.options).forEach((opt) => {
        const item = document.createElement('button');
        item.type = 'button';
        item.className = 'custom-select-option';
        item.setAttribute('role', 'option');
        item.dataset.value = opt.value;
        item.textContent = opt.textContent;

        const isSelected = opt.value === select.value;
        item.classList.toggle('selected', isSelected);
        item.setAttribute('aria-selected', String(isSelected));

        item.addEventListener('click', () => {
          const changed = select.value !== opt.value;
          select.value = opt.value;
          syncOptions();
          closeAll();
          trigger.focus();
          if (changed) {
            select.dispatchEvent(new Event('change', { bubbles: true }));
          }
        });

        menu.appendChild(item);
      });
    }

    trigger.addEventListener('click', (e) => {
      e.stopPropagation();
      const willOpen = !wrap.classList.contains('open');
      closeAll(wrap);
      wrap.classList.toggle('open', willOpen);
      trigger.setAttribute('aria-expanded', String(willOpen));
    });

    select.addEventListener('change', syncOptions);
    select.parentNode.insertBefore(wrap, select.nextSibling);
    wrap.appendChild(trigger);
    wrap.appendChild(menu);
    syncOptions();
  }

  function scan() {
    document.querySelectorAll('.filter-bar select.filter-select').forEach(enhanceSelect);
  }

  document.addEventListener('click', () => closeAll());
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeAll();
  });

  const observer = new MutationObserver(scan);
  observer.observe(document.body, { childList: true, subtree: true });
  scan();
})();
