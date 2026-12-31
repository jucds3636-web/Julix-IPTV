const $ = s => document.querySelector(s);

let channels = [];
let favorites = new Set();
let showFav = false;

const video = $('#video');

function parseM3U(text) {
  const out = [];
  let meta = { name: 'Canal', group: 'Outros', logo: '' };

  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();

    if (line.startsWith('#EXTINF')) {
      const comma = line.lastIndexOf(',');
      meta.name = comma >= 0 ? line.slice(comma + 1).trim() : 'Canal';
      meta.group = (line.match(/group-title="([^"]*)"/i) || [])[1] || 'Outros';
      meta.logo = (line.match(/tvg-logo="([^"]*)"/i) || [])[1] || '';
    } else if (/^https?:\/\//i.test(line)) {
      out.push({
        ...meta,
        url: line,
        id: out.length + '-' + line
      });

      meta = { name: 'Canal', group: 'Outros', logo: '' };
    }
  }

  return out;
}

function loaded(text, label) {
  channels = parseM3U(text);
  favorites.clear();
  render();

  $('#status').textContent = channels.length
    ? `${channels.length} canais carregados de ${label}.`
    : 'Nenhum canal válido encontrado nesta lista.';
}

function render() {
  const term = $('#search').value.toLowerCase();
  const cat = $('#category').value;

  const cats = [
    'Todos',
    ...new Set(channels.map(c => c.group))
  ].sort((a, b) =>
    a === 'Todos' ? -1 : b === 'Todos' ? 1 : a.localeCompare(b, 'pt-BR')
  );

  $('#category').innerHTML = cats.map(c =>
    `<option ${c === cat ? 'selected' : ''}>${esc(c)}</option>`
  ).join('');

  const list = channels.filter(c =>
    (cat === 'Todos' || c.group === cat) &&
    (!showFav || favorites.has(c.id)) &&
    c.name.toLowerCase().includes(term)
  );

  $('#channels').innerHTML = list.length
    ? list.map(c => `
      <article class="channel">
        <div class="channelLogo">
          ${c.logo ? `<img src="${esc(c.logo)}" onerror="this.remove()">` : '▣'}
        </div>
        <div class="channelInfo">
          <b>${esc(c.name)}</b>
          <small>${esc(c.group)}</small>
        </div>
        <button class="star" data-star="${encodeURIComponent(c.id)}">
          ${favorites.has(c.id) ? '★' : '☆'}
        </button>
        <button class="play" data-play="${encodeURIComponent(c.id)}">▶</button>
      </article>
    `).join('')
    : `
      <div class="empty">
        <div>▣</div>
        <b>${channels.length ? 'Nenhum resultado' : 'Sua programação começa aqui'}</b>
        <span>${channels.length
          ? 'Tente outra busca ou categoria.'
          : 'Adicione uma lista para ver seus canais.'}</span>
      </div>
    `;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[c]));
}

function play(c) {
  $('#playingName').textContent = c.name;
  $('#playerPanel').classList.remove('hidden');
  video.src = c.url;
  video.play().catch(() => {});
  $('#playerPanel').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}

/* BOTÕES DE ADICIONAR */
$('#addBtn').onclick = $('#heroAdd').onclick = () => $('#urlBtn').click();

/* IMPORTAR ARQUIVO M3U */
$('#file').onchange = async e => {
  const f = e.target.files[0];

  if (f) loaded(await f.text(), f.name);

  e.target.value = '';
};

/* CONEXÃO XTREAM CODES */
$('#urlBtn').onclick = async () => {
  const server = prompt('Endereço do servidor IPTV:');
  if (!server) return;

  const username = prompt('Usuário:');
  if (!username) return;

  const password = prompt('Senha:');
  if (!password) return;

  const base = server.trim().replace(/\/+$/, '');

  const api = base + '/player_api.php?username=' +
    encodeURIComponent(username) +
    '&password=' +
    encodeURIComponent(password);

  try {
    $('#status').textContent = 'Conectando ao servidor...';

    const response = await fetch(api);

    if (!response.ok) throw Error('Conexão recusada');

    const data = await response.json();

    if (!data || !data.user_info || Number(data.user_info.auth) !== 1) {
      throw Error('Login inválido');
    }

    const streams = await fetch(api + '&action=get_live_streams');

    if (!streams.ok) throw Error('Erro ao carregar canais');

    const items = await streams.json();

    if (!Array.isArray(items)) throw Error('Lista de canais inválida');

    channels = items.map(c => ({
      name: c.name || 'Canal',
      group: c.category_name || 'TV ao vivo',
      logo: c.stream_icon || '',
      url: base + '/live/' +
        encodeURIComponent(username) + '/' +
        encodeURIComponent(password) + '/' +
        c.stream_id + '.' +
        (c.container_extension || 'ts'),
      id: String(c.stream_id)
    }));

    favorites.clear();
    render();

    $('#status').textContent =
      channels.length + ' canais carregados pelo Xtream Codes.';

  } catch (error) {
    $('#status').textContent =
      'Falha na conexão. Verifique os dados ou se o servidor permite acesso pelo navegador.';
  }
};

/* IMPORTAR LISTA M3U POR URL */
$('#loadUrl').onclick = async e => {
  e.preventDefault();

  const url = $('#playlistUrl').value.trim();

  try {
    const r = await fetch(url);

    if (!r.ok) throw Error('HTTP ' + r.status);

    loaded(await r.text(), url);
    $('#urlDialog').close();

  } catch (err) {
    $('#status').textContent =
      'Não foi possível baixar a lista. O servidor pode bloquear o acesso pelo navegador.';
  }
};

/* BUSCA E CATEGORIAS */
$('#search').oninput = render;
$('#category').onchange = render;

/* FAVORITOS */
$('#favOnly').onclick = () => {
  showFav = !showFav;
  $('#favOnly').textContent = showFav ? '★ Ver todos' : '☆ Favoritos';
  render();
};

/* REPRODUÇÃO E FAVORITOS */
$('#channels').onclick = e => {
  const p = e.target.closest('[data-play]');
  const s = e.target.closest('[data-star]');

  if (p) {
    const id = decodeURIComponent(p.dataset.play);
    const c = channels.find(x => x.id === id);

    if (c) play(c);
  }

  if (s) {
    const id = decodeURIComponent(s.dataset.star);

    favorites.has(id)
      ? favorites.delete(id)
      : favorites.add(id);

    render();
  }
};

/* FECHAR PLAYER */
$('#closePlayer').onclick = () => {
  video.pause();
  video.removeAttribute('src');
  video.load();
  $('#playerPanel').classList.add('hidden');
};

/* SERVICE WORKER */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
