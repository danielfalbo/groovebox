import {surface} from './lifecycle.js';
export async function mount(host, {signal, onContext, route:initialRoute, onNavigate, onTitle} = {}) {
  const app=await surface(host,{signal});
  const {root,shell}=app;
  shell.classList.add('bp5-dark');
  const resolveRoute=value=>new URL(String(value).replace(/^\/(?!\/)/,''),app.url('./'));
  let route=resolveRoute(initialRoute || './');
  const routePath=()=>'/'+route.pathname.slice(app.url('./').pathname.length);
  const assetURL=path=>String(path).startsWith('/') ? app.url(path).href : path;
  const rebase=value=>{
    if(Array.isArray(value))return value.map(rebase);
    if(value && typeof value==='object') for(const [key,item] of Object.entries(value))
      value[key]=key==='cover_art_urls' && Array.isArray(item) ? item.map(assetURL) :
        typeof item==='string' && ['cover_image_url','cover_url','image_url','thumbnail_url'].includes(key) ? assetURL(item) : rebase(item);
    return value;
  };
  async function apiFetch(path,options) {
    const res=await app.fetch(path,options);
    return {ok:res.ok,status:res.status,
      text:async()=>{const data=await res.text();app.signal.throwIfAborted();return data;},
      json:async()=>{const data=await res.json();app.signal.throwIfAborted();return rebase(data);}};
  }
  // Each style lives inside the shadow tree. FontFace supplies the local icon
  // fonts because browsers do not expose shadow-local @font-face definitions.
  try {
    const styles=await Promise.all(['vendor/normalize-8.0.1.css','vendor/blueprint-5.19.1.css','vendor/blueprint-icons-5.23.0.css'].map(async path=>{
      const res=await app.fetch(path); if(!res.ok)throw Error('Could not load '+path);
      const css=await res.text();app.signal.throwIfAborted();
      const style=document.createElement('style');
      style.textContent=css.replace(/url\((['"]?)([^'")]+)\1\)/g, (_,quote,value)=>`url("${new URL(value,app.url(path))}")`);
      return style;
    }));
    // Vendor defaults precede the app's overrides.
    root.prepend(...styles);
    await Promise.all([16,20].map(async size=>{
      const face=new FontFace(`blueprint-icons-${size}`,`url("${app.url(`vendor/blueprint-icons-${size}.woff2`)}")`);
      app.cleanups.push(()=>document.fonts.delete(face));
      await face.load(); app.signal.throwIfAborted(); document.fonts.add(face);
    }));
  } catch(error) {app.destroy();throw error;}
let currentPlaylistSort = localStorage.getItem('playlist-sort') || 'date_desc';
const fallbackCover = `data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Crect width='180' height='180' fill='%23252a31' rx='6'/%3E%3Cpath fill='%23738091' d='M70 120v-40l40-10v42.5a10 10 0 1 1-10-9.5V85l-20 5v32.5A10 10 0 1 1 70 120z'/%3E%3C/svg%3E`;




// --- Routing -----------------------------------------------------------
// URL shapes:
//   /                          -> home (Albums > Collection)
//   /albums?filter=&q=         -> albums grid
//   /albums/:id                -> album detail
//   /artists?q=                -> artists grid
//   /artists/:name             -> artist detail
//   /songs?q=                  -> all songs table
//   /playlists/:id             -> playlist view
//   /search?q=                 -> global search results

function pushURL(path) { navigate(path, false); }
function replaceURL(path) { navigate(path, true); }
function navigate(path, replace) {
  if (app.destroyed) return;
  if (routePath() + route.search !== path) {
    route = new URL(path.replace(/^\//,''), app.url('./'));
    onNavigate?.(route.href, {replace});
  }
}
function goHome() {
  pushURL('/albums?filter=collection');
  showAlbums('collection');
}

function navShowAllSongs() {
  pushURL('/songs');
  showAllSongs();
}

function navShowArtists() {
  pushURL('/artists');
  showArtists();
}

function navShowAlbums() {
  pushURL(albumBrowseURL);
  showAlbums(new URLSearchParams(route.search).get('filter') || 'collection');
}

function navOpenArtistPage(artistName) {
  pushURL(`/artists/${encodeURIComponent(artistName)}`);
  openArtistPage(artistName);
}

function navOpenAlbumPage(albumId) {
  pushURL(`/albums/${encodeURIComponent(albumId)}`);
  openAlbumPage(albumId);
}

function navSelectPlaylist(id, name, description, elem) {
  pushURL(`/playlists/${encodeURIComponent(id)}`);
  selectPlaylist(id, name, description, elem);
}

function renderFromLocation() {
  const parts = routePath().split('/').filter(Boolean);
  const params = new URLSearchParams(route.search);
  const q = params.get('q') || '';

  const searchInput = root.getElementById('search-input');
  if (searchInput) searchInput.value = (parts[0] === 'search') ? q : '';

  if (parts.length === 0) {
    replaceURL('/albums?filter=collection');
    return showAlbums('collection');
    return;
  }

  if (parts[0] === 'local') {
    return parts[1] ? openLocalAlbum(decodeURIComponent(parts[1])) : showLocalAlbums();
    return;
  }
  if (parts[0] === 'albums' && parts[1]) {
    return openAlbumPage(decodeURIComponent(parts[1]));
    return;
  }
  if (parts[0] === 'albums') {
    const rendering=showAlbums(params.get('filter') || undefined);
    setSectionFilterInputValue(q);
    return rendering;
  }
  if (parts[0] === 'artists' && parts[1]) {
    return openArtistPage(decodeURIComponent(parts[1]));
    return;
  }
  if (parts[0] === 'artists') {
    const rendering=showArtists();
    setSectionFilterInputValue(q);
    return rendering;
  }
  if (parts[0] === 'songs') {
    const rendering=showAllSongs();
    setSectionFilterInputValue(q);
    return rendering;
  }
  if (parts[0] === 'playlists' && parts[1]) {
    const id = decodeURIComponent(parts[1]);
    const cached = allPlaylistsCache.find(p => p.id === id);
    return selectPlaylist(id, cached ? cached.name : '', cached ? cached.description : '');
    return;
  }
  if (parts[0] === 'search') {
    if (!q) {
      replaceURL('/songs');
      showAllSongs();
      return;
    }
    return renderSearchResults(q);
    return;
  }

  replaceURL('/albums?filter=collection');
  return showAlbums('collection');
}

function setSectionFilterInputValue(q) {
  const input = root.getElementById('section-filter-input');
  if (input) input.value = q;
}

function isMobile() {
  return host.getBoundingClientRect().width < 768;
}

function syncSidebarOverlay() {
  const sidebar = root.getElementById('sidebar-panel');
  const backdrop = root.getElementById('sidebar-backdrop');
  if (!sidebar || !backdrop) return;
  const collapsed = sidebar.classList.contains('collapsed');
  root.getElementById('sidebar-toggle-btn').setAttribute('aria-expanded', String(!collapsed));
  backdrop.classList.toggle('hidden', collapsed);
  // Lock background scroll only when the mobile drawer is open.
  shell.classList.toggle('sidebar-locked', !collapsed && isMobile());
}

function toggleSidebar() {
  const sidebar = root.getElementById('sidebar-panel');
  const isCollapsed = sidebar.classList.toggle('collapsed');
  // Remember preference on desktop only; on mobile the drawer is auto-hidden.
  if (!isMobile()) {
    localStorage.setItem('sidebar-collapsed', isCollapsed ? 'true' : 'false');
  }
  syncSidebarOverlay();
}

function initSidebarState() {
  const sidebar = root.getElementById('sidebar-panel');
  if (isMobile()) {
    // Mobile: drawer starts hidden; ignore desktop localStorage.
    sidebar.classList.add('collapsed');
  } else if (localStorage.getItem('sidebar-collapsed') === 'true') {
    sidebar.classList.add('collapsed');
  }
  syncSidebarOverlay();
}

// Close the mobile drawer after any navigation selection.
function closeSidebarIfMobile() {
  if (isMobile()) {
    const sidebar = root.getElementById('sidebar-panel');
    sidebar.classList.add('collapsed');
    syncSidebarOverlay();
  }
}

function initSortState() {
  const select = root.getElementById('playlist-sort-select');
  if (select) {
    select.value = currentPlaylistSort;
  }
}

function handleSortChange(sortValue) {
  currentPlaylistSort = sortValue;
  localStorage.setItem('playlist-sort', sortValue);
  loadPlaylists();
}

let viewRequest = 0;
let currentSectionView = ''; // 'songs', 'artists', 'albums', 'playlist'
let rawSectionData = [];

let activeAlbumFilter = 'collection';
let albumBrowseURL = '/albums?filter=collection';

function showSectionFilter(placeholder, showPills = false) {
  const wrap = root.getElementById('section-filter-wrap');
  const input = root.getElementById('section-filter-input');
  const pills = root.getElementById('album-filter-pills');
  if (wrap && input) {
    wrap.style.display = 'block';
    input.placeholder = placeholder;
    input.value = '';
  }
  root.getElementById('tempo-filter').hidden = !showPills || activeAlbumFilter !== 'collection';
  if (pills) {
    pills.style.display = showPills ? 'flex' : 'none';
  }
}

function hideSectionFilter() {
  root.getElementById('tempo-filter').hidden = true;
  const wrap = root.getElementById('section-filter-wrap');
  if (wrap) wrap.style.display = 'none';
}

async function toggleAlbumStar(albumId, starred) {
  try {
    const res = await apiFetch(`/api/albums/${albumId}/star`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ starred })
    });
    if (!res.ok) throw new Error('Failed to update star');
    // Refresh counts and re-render the albums view (star-first sort applies).
    updateAlbumCounts();
    if (currentSectionView === 'albums' && root.getElementById('grid-container').style.display !== 'none') {
      showAlbums(activeAlbumFilter);
    } else if (root.getElementById('album-detail-container').style.display !== 'none') {
      // on the album detail page: re-fetch to update the header button/badge
      openAlbumPage(albumId);
    } else if (lastArtistName) {
      // on an artist page: re-render to reflect the new star state
      openArtistPage(lastArtistName);
    }
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to toggle star:', err);
  }
}

async function updateAlbumCounts() {
  try {
    const res = await apiFetch('/api/albums/counts');
    if (res.ok) {
      const data = await res.json();
      root.getElementById('count-all').innerText = data.all.toLocaleString();
      root.getElementById('count-collection').innerText = data.collection.toLocaleString();
      root.getElementById('count-wantlist').innerText = data.wantlist.toLocaleString();
    }
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to update album counts:', err);
  }
}

let albumRequest = 0;
// Inclusive API maxima are the IEEE-754 predecessors of the next lower bound.
// JS Number, Go float64 and SQLite REAL share this precision: no decimal gaps.
const tempoPresets = {
  all: ['', ''], slow: ['20', '99.99999999999999'],
  '100': ['100', '109.99999999999999'], '110': ['110', '119.99999999999999'],
  '120': ['120', '129.99999999999997'], '130': ['130', '139.99999999999997'],
  fast: ['140', '400']
};
let appliedTempo = ['', ''];
let customTempoOpen = false;
function syncTempoControls() {
  const preset = Object.keys(tempoPresets).find(key => tempoPresets[key].every((v, i) =>
    v === '' ? appliedTempo[i] === '' : appliedTempo[i] !== '' && +v === +appliedTempo[i])) || 'custom';
  if (preset === 'custom') customTempoOpen = true;
  root.querySelectorAll('[data-tempo]').forEach(button => {
    const active = button.dataset.tempo === preset;
    button.setAttribute('aria-pressed', String(active));
    button.classList.toggle('bp5-active', active);
  });
  root.getElementById('tempo-custom').hidden = !customTempoOpen;
  root.querySelector('[data-tempo="custom"]').setAttribute('aria-expanded', String(customTempoOpen));
}
function selectTempoPreset(key) {
  appliedTempo = [...tempoPresets[key]];
  ['bpm_min', 'bpm_max'].forEach((name, i) => root.getElementById(name).value = appliedTempo[i]);
  root.getElementById('bpm_max').setCustomValidity('');
  customTempoOpen = false;
  setAlbumFilter('collection');
}
function revealCustomTempo() {
  customTempoOpen = !customTempoOpen;
  syncTempoControls();
  if (customTempoOpen) root.getElementById('bpm_min').focus({preventScroll: true});
}
function tempoParams(params) {
  if (activeAlbumFilter !== 'collection') return;
  ['bpm_min', 'bpm_max'].forEach((name, i) => { if (appliedTempo[i]) params.set(name, appliedTempo[i]); });
  if (root.getElementById('bpm-vinyl').checked) params.set('vinyl', '1');
}
function applyTempoFilter() {
  const min = root.getElementById('bpm_min');
  const max = root.getElementById('bpm_max');
  max.setCustomValidity(min.value && max.value && +min.value > +max.value ? 'Maximum must be at least minimum' : '');
  if (!min.reportValidity() || !max.reportValidity()) return;
  appliedTempo = [min.value, max.value];
  setAlbumFilter('collection');
}
async function setAlbumFilter(filter) {
  app.cancelLater(albumSearchDebounceTimer);
  syncTempoControls();
  activeAlbumFilter = ['all', 'collection', 'wantlist'].includes(filter) ? filter : 'collection';
  root.querySelectorAll('#album-filter-pills .bp5-button').forEach(btn => btn.classList.remove('bp5-active'));
  root.getElementById(`pill-${activeAlbumFilter}`).classList.add('bp5-active');
  root.getElementById('tempo-filter').hidden = activeAlbumFilter !== 'collection';
  const grid = root.getElementById('grid-container');
  grid.style.display = 'grid';
  const request = ++albumRequest;
  const params = new URLSearchParams({filter: activeAlbumFilter});
  const q = root.getElementById('section-filter-input').value.trim();
  if (q) params.set('q', q);
  tempoParams(params);
  albumBrowseURL = `/albums?${params}`;
  replaceURL(albumBrowseURL);
  grid.innerHTML = '<div class="bp5-text-muted">Loading records…</div>';
  try {
    const res = await apiFetch(`/api/albums?${params}`);
    if (!res.ok) throw new Error(await res.text());
    const data = await res.json();
    if (request !== albumRequest || currentSectionView !== 'albums') return;
    rawSectionData = data || [];
    renderAlbumCards(rawSectionData);
    root.getElementById('tempo-status').textContent = params.has('bpm_min') || params.has('bpm_max')
      ? `${rawSectionData.length} records with matching tracks. Unknown BPM is excluded.`
      : 'BPM coverage counts owned release tracks and local audio. Estimates may need half/double correction.';
  } catch (err) { if (app.destroyed) return;
    if (request === albumRequest) grid.textContent = 'Could not load records: ' + err.message;
  }
}

let albumSearchDebounceTimer = null;

function handleSectionFilter(query) {
  const q = (query || '').toLowerCase().trim();

  if (currentSectionView === 'songs') {
    replaceURL(q ? `/songs?q=${encodeURIComponent(q)}` : '/songs');
    if (!q) {
      renderTracks(rawSectionData);
      return;
    }
    const filtered = rawSectionData.filter(t =>
      (t.title && t.title.toLowerCase().includes(q)) ||
      (t.artist && t.artist.toLowerCase().includes(q)) ||
      (t.album_title && t.album_title.toLowerCase().includes(q))
    );
    renderTracks(filtered);
  } else if (currentSectionView === 'artists') {
    replaceURL(q ? `/artists?q=${encodeURIComponent(q)}` : '/artists');
    const grid = root.getElementById('grid-container');
    grid.innerHTML = '';
    const filtered = !q ? rawSectionData : rawSectionData.filter(a => a.name && a.name.toLowerCase().includes(q));

    if (filtered.length === 0) {
      grid.innerHTML = '<div class="bp5-text-muted">No matching artists</div>';
      return;
    }
    renderArtistCards(filtered);
  } else if (currentSectionView === 'albums') {
    app.cancelLater(albumSearchDebounceTimer);
    albumSearchDebounceTimer = app.later(() => setAlbumFilter(activeAlbumFilter), 200);
  }
}

async function showAllSongs() {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'songs';
  showSectionFilter('Filter songs by title, artist, album...');
  root.getElementById('nav-all-songs').classList.add('bp5-active');
  
  root.getElementById('grid-container').style.display = 'none';
  root.getElementById('table-container').style.display = 'block';

  const tbody = root.getElementById('tracklist-body');
  tbody.innerHTML = `
    <tr>
      <td colspan="5" style="text-align: center; padding: 32px;">
        <div class="bp5-spinner bp5-intent-primary bp5-small" style="margin: 0 auto;">
          <div class="bp5-spinner-head"></div>
        </div>
        <div class="bp5-text-muted" style="margin-top: 8px; font-size: 12px;">Loading songs...</div>
      </td>
    </tr>
  `;

  try {
    const res = await apiFetch('/api/tracks');
    const data = await res.json();
    if (app.destroyed || request !== viewRequest) return;
    rawSectionData = data || [];
    handleSectionFilter(new URLSearchParams(route.search).get('q') || '');
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to load tracks:', err);
  }
}

async function showArtists() {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'artists';
  showSectionFilter('Filter artists by name...');
  root.getElementById('nav-artists').classList.add('bp5-active');
  
  root.getElementById('table-container').style.display = 'none';
  const grid = root.getElementById('grid-container');
  grid.style.display = 'grid';
  grid.innerHTML = `
    <div style="grid-column: 1 / -1; text-align: center; padding: 48px;">
      <div class="bp5-spinner bp5-intent-primary" style="margin: 0 auto;">
        <div class="bp5-spinner-head"></div>
      </div>
      <div class="bp5-text-muted" style="margin-top: 12px; font-size: 13px;">Loading artists...</div>
    </div>
  `;

  try {
    const res = await apiFetch('/api/artists');
    const data = await res.json();
    if (app.destroyed || request !== viewRequest) return;
    rawSectionData = data || [];
    handleSectionFilter(new URLSearchParams(route.search).get('q') || '');
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to load artists:', err);
  }
}

function renderArtistCards(artists) {
  const grid = root.getElementById('grid-container');
  grid.innerHTML = '';
  if (!artists || artists.length === 0) {
    grid.innerHTML = '<div class="bp5-text-muted" style="grid-column: 1 / -1; text-align: center; padding: 24px;">No artists found</div>';
    return;
  }

  artists.forEach(a => {
    const card = document.createElement('div');
    card.className = 'grid-card';
    app.on(card, 'click', () => navOpenArtistPage(a.name));
    let parts = [];
    if (a.album_count > 0) parts.push(`${a.album_count} ${a.album_count === 1 ? 'album' : 'albums'}`);
    if (a.track_count > 0) parts.push(`${a.track_count} ${a.track_count === 1 ? 'track' : 'tracks'}`);
    const subtitle = parts.length > 0 ? parts.join(' • ') : '0 items';

    let avatarHTML = '';
    if (a.image_url) {
      avatarHTML = `<img class="grid-card-artist-avatar" src="${a.image_url}" alt="${a.name}" data-gb-error="0">`;
    } else {
      avatarHTML = `<div class="grid-card-icon"><span class="bp5-icon-standard bp5-icon-user"></span></div>`;
    }

    card.innerHTML = `
      ${avatarHTML}
      <div class="grid-card-title">${a.name}</div>
      <div class="grid-card-subtitle">${subtitle}</div>
    `;
    grid.appendChild(card);
  });
}

async function showAlbums(targetFilter) {
  clearNavActive();
  currentSectionView = 'albums';
  showSectionFilter('Filter albums by title, artist...', true);
  root.getElementById('nav-albums').classList.add('bp5-active');
  
  root.getElementById('table-container').style.display = 'none';
  
  updateAlbumCounts();
  const params = new URLSearchParams(route.search);
  setSectionFilterInputValue(params.get('q') || '');
  appliedTempo = ['bpm_min', 'bpm_max'].map(name => params.get(name) || '');
  customTempoOpen = false;
  ['bpm_min', 'bpm_max'].forEach((name, i) => root.getElementById(name).value = appliedTempo[i]);
  root.getElementById('bpm_max').setCustomValidity('');
  root.getElementById('bpm-vinyl').checked = params.get('vinyl') === '1';
  setAlbumFilter(targetFilter || activeAlbumFilter);
}

function albumCardClick(e, albumId) {
  // cmd/ctrl-click opens the album in a new tab instead of SPA-navigating.
  if (e.metaKey || e.ctrlKey || e.shiftKey) {
    e.preventDefault();
    window.open(app.url(`albums/${encodeURIComponent(albumId)}`), '_blank', 'noopener');
    return;
  }
  navOpenAlbumPage(albumId);
}

function albumCardAuxClick(e, albumId) {
  // middle-click: open in a new tab (divs dispatch auxclick, not click).
  if (e.button === 1) {
    e.preventDefault();
    window.open(app.url(`albums/${encodeURIComponent(albumId)}`), '_blank', 'noopener');
  }
}

function renderAlbumCards(albums) {
  const grid = root.getElementById('grid-container');
  grid.innerHTML = '';
  if (!albums || albums.length === 0) {
    grid.innerHTML = '<div class="bp5-text-muted">No albums found</div>';
    return;
  }

  albums.forEach(alb => {
    const card = document.createElement('div');
    card.className = 'grid-card';
    app.on(card, 'click', (e) => albumCardClick(e, alb.id));
    app.on(card, 'auxclick', (e) => albumCardAuxClick(e, alb.id));

    const coverUrl = alb.cover_image_url || fallbackCover;

    const starBtn = `<button class="star-toggle-btn ${alb.starred ? 'starred' : ''}" title="${alb.starred ? 'Unstar (remove must-have priority)' : 'Star as must-have'}" data-gb-click="1" data-gb-1-0="${bpmEscape(alb.id)}" data-gb-1-1="${bpmEscape(!alb.starred)}">${alb.starred ? '★' : '☆'}</button>`;
    
    let badgeHTML = '';
    const fmt = (alb.primary_format || '').toLowerCase();
    
    if (alb.has_vinyl || fmt.includes('vinyl')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">📀 Vinyl</span>`;
    } else if (fmt.includes('file') || fmt.includes('mp3') || fmt.includes('wav') || fmt.includes('flac')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">📁 Files</span>`;
    } else if (fmt.includes('sacd')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">💿 SACD</span>`;
    } else if (fmt.includes('cd')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">💿 CD</span>`;
    } else if (fmt.includes('cassette')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">📻 Cassette</span>`;
    } else if (fmt.includes('flexi')) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">💿 Flexi</span>`;
    } else if (alb.in_collection) {
      badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">📀 Collection</span>`;
    } else if (alb.in_wantlist) {
      badgeHTML = `<span class="bp5-tag bp5-intent-primary bp5-round album-badge">🎯 Wantlist</span>`;
    }

    let versionLabel = `${alb.version_count} ${alb.version_count === 1 ? 'version' : 'versions'}`;
    if (alb.version_count === 0) {
      versionLabel = `${alb.track_count} tracks`;
    }

    card.innerHTML = `
      <div class="grid-card-art-wrap">
        <img class="grid-card-art" src="${coverUrl}" alt="cover" data-gb-error="2">
        ${starBtn}
        ${badgeHTML}
      </div>
      <div class="grid-card-title">${alb.title}</div>
      <div class="grid-card-subtitle">${alb.artist}${alb.release_year ? ' • ' + alb.release_year : ''}</div>
      <div class="grid-card-version-count">${versionLabel}</div>
      ${alb.in_collection && activeAlbumFilter === 'collection' ? `<div class="bpm-coverage">${alb.bpm_known || 0}/${alb.bpm_total || 0} owned tracks with BPM${!alb.bpm_total ? ' · tracklist unavailable' : ''}</div>` : ''}
      ${(alb.matching_tracks || []).map(t => `<div class="bpm-match"><strong>${bpmEscape(t.track_number)} ${bpmEscape(t.title)}</strong> ${bpmMarkup(t)}<div class="bp5-text-muted">${bpmEscape(t.tempo_version)}</div></div>`).join('')}

    `;
    grid.appendChild(card);
  });
}

let lastArtistName = '';

async function openArtistPage(artistName) {
  lastArtistName = artistName;
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'artist';
  hideSectionFilter();
  root.getElementById('grid-container').style.display = 'none';
  root.getElementById('table-container').style.display = 'none';

  const container = root.getElementById('artist-detail-container');
  container.style.display = 'block';
  container.innerHTML = '<div class="bp5-spinner bp5-intent-primary"><div class="bp5-spinner-head"></div></div>';

  try {
    const res = await apiFetch(`/api/artists/${encodeURIComponent(artistName)}`);
    if (!res.ok) throw new Error('Artist not found');
    const artistData = await res.json();
    if (app.destroyed || request !== viewRequest) return;

    let albumsGridHTML = '';
    if (artistData.albums && artistData.albums.length > 0) {
      const cards = artistData.albums.map(alb => {
        const coverUrl = alb.cover_image_url || fallbackCover;
        let badgeHTML = '';
        if (alb.has_vinyl) {
          badgeHTML = `<span class="bp5-tag bp5-intent-warning bp5-round album-badge">📀 Vinyl</span>`;
        } else if (alb.in_wantlist) {
          badgeHTML = `<span class="bp5-tag bp5-intent-primary bp5-round album-badge">🎯 Wantlist</span>`;
        }
        let versionLabel = `${alb.version_count} ${alb.version_count === 1 ? 'version' : 'versions'}`;
        if (alb.version_count === 0) {
          versionLabel = `${alb.track_count} tracks`;
        }

        return `
          <div class="grid-card" data-gb-click="3" data-gb-3-0="${bpmEscape(alb.id)}" data-gb-auxclick="4" data-gb-4-0="${bpmEscape(alb.id)}">
            <div class="grid-card-art-wrap">
              <img class="grid-card-art" src="${coverUrl}" alt="cover" data-gb-error="5">
              <button class="star-toggle-btn ${alb.starred ? 'starred' : ''}" title="${alb.starred ? 'Unstar' : 'Star as must-have'}" data-gb-click="6" data-gb-6-0="${bpmEscape(alb.id)}" data-gb-6-1="${bpmEscape(!alb.starred)}">${alb.starred ? '★' : '☆'}</button>
              ${badgeHTML}
            </div>
            <div class="grid-card-title">${alb.title}</div>
            <div class="grid-card-subtitle">${alb.release_year ? alb.release_year : 'Master Release'}</div>
            <div class="grid-card-version-count">${versionLabel}</div>
          </div>
        `;
      }).join('');

      albumsGridHTML = `
        <div class="album-section">
          <h4 class="bp5-heading section-heading"><span class="bp5-icon-standard bp5-icon-record"></span> Albums & Releases (${artistData.albums.length})</h4>
          <div class="grid-container" style="display: grid;">${cards}</div>
        </div>
      `;
    }

    let tracksHTML = '';
    if (artistData.tracks && artistData.tracks.length > 0) {
      const tRows = artistData.tracks.map((t, idx) => {
        const isClickable = Boolean(t.album_id);
        const trAttrs = isClickable 
          ? `class="clickable-track-row" title="View album: ${t.album_title || 'Album details'}" data-gb-click="7" data-gb-7-0="${bpmEscape(t.album_id)}"`
          : '';
        return `
        <tr ${trAttrs}>
          <td>${idx + 1}</td>
          <td>
            <div class="track-title-text">${t.title}</div>${bpmMarkup(t)}
            <div class="track-artist-text">${t.album_title || '-'}</div>
          </td>
          <td>${formatDuration(t.duration_ms)}</td>
          <td style="text-align: right; white-space: nowrap;">
            <a href="https://www.youtube.com/results?search_query=${encodeURIComponent((t.artist || '') + ' ' + t.title)}" target="_blank" class="bp5-button bp5-minimal bp5-small youtube-icon-btn" title="Search on YouTube"><svg class="youtube-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>
            ${t.spotify_id ? `<a href="https://open.spotify.com/track/${t.spotify_id}" target="_blank" class="bp5-button bp5-minimal bp5-small spotify-icon-btn" title="Open in Spotify"><svg class="spotify-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.48-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141 4.38-1.38 9.841-.72 13.44 1.5.42.301.6.841.301 1.32zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.539.301.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg></a>` : ''}
          </td>
        </tr>
      `;
      }).join('');

      tracksHTML = `
        <div class="album-section">
          <h4 class="bp5-heading section-heading"><span class="bp5-icon-standard bp5-icon-music"></span> Individual Tracks (${artistData.tracks.length})</h4>
          <table class="bp5-html-table bp5-html-table-striped bp5-compact full-width-table track-table">
            <thead>
              <tr>
                <th style="width: 50px;">#</th>
                <th>Track / Album</th>
                <th style="width: 100px;">Duration</th>
                <th style="width: 100px; text-align: right;">Stream</th>
              </tr>
            </thead>
            <tbody>${tRows}</tbody>
          </table>
        </div>
      `;
    }

    let artistHeaderAvatar = '';
    const firstAlbumCover = (artistData.albums && artistData.albums.length > 0) ? artistData.albums[0].cover_image_url : '';
    if (firstAlbumCover) {
      artistHeaderAvatar = `<img class="artist-header-avatar" src="${firstAlbumCover}" alt="${artistData.name}" data-gb-error="8">`;
    } else {
      artistHeaderAvatar = `<div class="grid-card-icon" style="width: 96px; height: 96px; font-size: 36px; margin: 0;"><span class="bp5-icon-standard bp5-icon-user"></span></div>`;
    }

    container.innerHTML = `
      <button class="bp5-button bp5-minimal bp5-icon-arrow-left back-btn" data-gb-click="9">Back to Artists</button>
      <div class="album-header-card bp5-card bp5-elevation-1">
        ${artistHeaderAvatar}
        <div class="album-header-info">
          <h1 class="bp5-heading album-header-title">${artistData.name}</h1>
          <div class="album-header-meta">
            <span>${artistData.albums ? artistData.albums.length : 0} Albums</span>
            <span>${artistData.tracks ? artistData.tracks.length : 0} Tracks</span>
          </div>
        </div>
      </div>
      ${albumsGridHTML}
      ${tracksHTML}
    `;
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to load artist page:', err);
    container.innerHTML = '<div class="bp5-callout bp5-intent-danger">Failed to load artist details.</div>';
  }
}

let bpmAlbumID = null;
async function openAlbumPage(albumId) {
  bpmAlbumID = albumId;
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'album';
  hideSectionFilter();
  const titleCard = root.getElementById('view-title-card');
  if (titleCard) titleCard.style.display = 'none';
  root.getElementById('grid-container').style.display = 'none';
  root.getElementById('table-container').style.display = 'none';

  const container = root.getElementById('album-detail-container');
  container.style.display = 'block';
  container.innerHTML = `
    <div style="text-align: center; padding: 48px;">
      <div class="bp5-spinner bp5-intent-primary" style="margin: 0 auto;">
        <div class="bp5-spinner-head"></div>
      </div>
      <div class="bp5-text-muted" style="margin-top: 12px; font-size: 13px;">Loading album details & pressings...</div>
    </div>
  `;

  try {
    const res = await apiFetch(`/api/albums/${albumId}`);
    if (!res.ok) throw new Error('Album not found');
    const album = await res.json();
    if (app.destroyed || request !== viewRequest) return;

    const coverUrl = album.cover_image_url || fallbackCover;
    let badgesHTML = '';
    if (album.starred) {
      badgesHTML += `<span class="bp5-tag bp5-intent-warning bp5-round album-detail-badge">⭐ Must-Have</span>`;
    }
    if (album.has_vinyl) {
      badgesHTML += `<span class="bp5-tag bp5-intent-warning bp5-round album-detail-badge">📀 In Collection</span>`;
    }
    if (album.in_wantlist) {
      badgesHTML += `<span class="bp5-tag bp5-intent-primary bp5-round album-detail-badge">🎯 On Wantlist</span>`;
    }

    const starBtn = `<button id="album-star-btn" class="bp5-button ${album.starred ? 'bp5-intent-warning' : 'bp5-outlined'}" data-gb-click="10" data-gb-10-0="${bpmEscape(album.id)}" data-gb-10-1="${bpmEscape(!album.starred)}">${album.starred ? '★ Starred' : '☆ Star as must-have'}</button>`;

    const discogsSvg = `<svg class="discogs-svg-icon" viewBox="0 0 24 24" fill="currentColor" style="display: inline-block; vertical-align: text-bottom; margin-right: 4px;"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm0 4.2a7.8 7.8 0 1 1 0 15.6 7.8 7.8 0 0 1 0-15.6zm0 4.2a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zm0 2.1a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z"/></svg>`;
    const qobuzSvg = `<svg viewBox="0 0 24 24" fill="currentColor" style="width: 16px; height: 16px; display: inline-block; vertical-align: text-bottom; margin-right: 4px;"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm0 15c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm2.5-5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z"/></svg>`;

    const searchQuery = encodeURIComponent(`${album.artist} ${album.title}`);
    const discogsSearchUrl = `https://www.discogs.com/search/?q=${searchQuery}&type=master`;
    const qobuzSearchUrl = `https://www.qobuz.com/gb-en/search/albums/${searchQuery}`;
    
    let discogsMasterBtn = '';
    if (album.discogs_master_id) {
      discogsMasterBtn = `<a href="https://www.discogs.com/master/${album.discogs_master_id}" target="_blank" class="bp5-button bp5-outlined bp5-small">${discogsSvg} Open Master #${album.discogs_master_id} ↗</a>`;
    }

    const discogsSearchBtn = `<a href="${discogsSearchUrl}" target="_blank" class="bp5-button bp5-outlined bp5-small">${discogsSvg} Search Discogs ↗</a>`;
    const qobuzSearchBtn = `<a href="${qobuzSearchUrl}" target="_blank" class="bp5-button bp5-outlined bp5-small">${qobuzSvg} Search Qobuz Store ↗</a>`;

    const pressingsActionBtns = `<div class="pressings-actions" style="display: flex; align-items: center; gap: 8px;">${discogsMasterBtn}${discogsSearchBtn}${qobuzSearchBtn}</div>`;

    // Versions Table (Pressings & Wants)
    let versionsHTML = '';
    if (album.versions && album.versions.length > 0) {
      const vRows = album.versions.map(v => {
        let sourceBadge = '';
        if (v.source === 'collection') {
          sourceBadge = '<span class="bp5-tag bp5-intent-warning bp5-minimal bp5-round">📀 Collection</span>';
        } else if (v.source === 'wantlist') {
          sourceBadge = '<span class="bp5-tag bp5-intent-primary bp5-minimal bp5-round">🎯 Wantlist</span>';
        } else if (v.source === 'spotify') {
          sourceBadge = '<span class="bp5-tag bp5-intent-success bp5-minimal bp5-round">Spotify</span>';
        }

        const pressingArt = v.cover_image_url || coverUrl;

        return `
          <tr>
            <td style="width: 44px;">
              <img src="${pressingArt}" alt="pressing art" class="version-pressing-art" data-gb-error="11">
            </td>
            <td>
              <div class="version-item-title">
                ${v.format_description ? `<span class="bp5-tag bp5-minimal">${v.format_description}</span>` : ''}
                <strong>${v.label || 'Discogs Pressing'}</strong> ${v.catalog_number ? `(${v.catalog_number})` : ''}
              </div>
            </td>
            <td>${v.release_year ? v.release_year : 'N/A'}</td>
            <td>${sourceBadge}</td>
            <td style="text-align: right;">
              ${v.discogs_release_id ? `<a href="https://www.discogs.com/release/${v.discogs_release_id}" target="_blank" class="bp5-button bp5-minimal bp5-small discogs-icon-btn" title="View on Discogs"><svg class="discogs-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm0 4.2a7.8 7.8 0 1 1 0 15.6 7.8 7.8 0 0 1 0-15.6zm0 4.2a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2zm0 2.1a1.5 1.5 0 1 1 0 3 1.5 1.5 0 0 1 0-3z"/></svg></a>` : ''}
            </td>
          </tr>
        `;
      }).join('');

      versionsHTML = `
        <div class="album-section">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
            <h4 class="bp5-heading section-heading" style="margin: 0;"><span class="bp5-icon-standard bp5-icon-layers"></span> Discogs Collection & Wantlist Pressings (${album.versions.length})</h4>
            ${pressingsActionBtns}
          </div>
          <p class="table-scroll-hint">Swipe the table to see every pressing detail and link.</p>
          <div class="table-scroll" role="region" aria-label="Discogs pressings" tabindex="0">
          <table class="bp5-html-table bp5-html-table-striped bp5-compact full-width-table pressings-table">
            <thead>
              <tr>
                <th style="width: 44px;"></th>
                <th>Format & Label / Cat#</th>
                <th>Year</th>
                <th>Source Status</th>
                <th style="text-align: right;">Link</th>
              </tr>
            </thead>
            <tbody>${vRows}</tbody>
          </table>
          </div>
        </div>
      `;
    } else {
      versionsHTML = `
        <div class="album-section">
          <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
            <h4 class="bp5-heading section-heading" style="margin: 0;"><span class="bp5-icon-standard bp5-icon-layers"></span> Pressings</h4>
            ${pressingsActionBtns}
          </div>
          <div class="bp5-text-muted" style="font-size: 13px;">No specific Discogs physical release pressings linked to this canonical album yet.</div>
        </div>
      `;
    }

    // The official tree defines an owned pressing; canonical catalog rows do
    // not establish completeness. Keep their original IDs/actions accessible.
    const trackByID = new Map((album.tracks || []).map(t => [t.id, t]));
    const ownedIDs = new Set((album.versions || []).filter(v => v.source === 'collection').map(v => v.id));
    const renderTrackTable = items => `
      <table class="bp5-html-table bp5-html-table-striped bp5-compact full-width-table track-table">
        <thead><tr><th>Position</th><th>Title</th><th>Duration</th><th>Stream</th></tr></thead>
        <tbody>${items.map(t => t.group ? `
          <tr class="tracklist-group"><td colspan="4"><strong class="tracklist-group-title">${bpmEscape(t.title)}</strong></td></tr>
        ` : `
        <tr>
          <td style="width: 50px;">${bpmEscape(t.track_number) || '—'}</td>
          <td>
            <div class="track-title-text">${bpmEscape(t.title)}</div>${t.id ? bpmMarkup(t, true) : ''}
            <div class="track-artist-text">${bpmEscape(t.artist || album.artist)}<span class="track-duration-inline"> · ${formatDuration(t.duration_ms)}</span></div>
          </td>
          <td style="width: 100px;">${formatDuration(t.duration_ms)}</td>
          <td style="width: 100px; text-align: right; white-space: nowrap;">
            <a href="https://www.youtube.com/results?search_query=${encodeURIComponent((t.artist || album.artist || '') + ' ' + t.title)}" target="_blank" class="bp5-button bp5-minimal bp5-small youtube-icon-btn" title="Search on YouTube"><svg class="youtube-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>
            ${t.spotify_id ? `<a href="https://open.spotify.com/track/${t.spotify_id}" target="_blank" class="bp5-button bp5-minimal bp5-small spotify-icon-btn" title="Open in Spotify"><svg class="spotify-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.48-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141 4.38-1.38 9.841-.72 13.44 1.5.42.301.6.841.301 1.32zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.539.301.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg></a>` : ''}
          </td>
        </tr>
        `).join('')}</tbody>
      </table>`;
    const ownedLists = (album.owned_tracklists || (album.versions || []).filter(v => v.source === 'collection').map(v => ({release_id:v.id, status:'unverified', entries:[], mapped_tracks:0, expected_tracks:0}))).map((list, i) => {
      const version = (album.versions || []).find(v => v.id === list.release_id) || {};
      const mapped = new Set(list.entries.map(e => e.track_id).filter(Boolean));
      const remaining = (album.tracks || []).filter(t => t.release_id === list.release_id && !mapped.has(t.id));
      const rows = list.entries.map(e => e.is_track ? {
        ...(trackByID.get(e.track_id) || {}), id: e.track_id,
        title: e.title, artist: e.artist, track_number: e.position,
        duration_ms: e.duration_ms ?? trackByID.get(e.track_id)?.duration_ms
      } : {group:true, title:e.title});
      const label = [version.format_description, version.catalog_number, version.discogs_release_id ? `Discogs ${version.discogs_release_id}` : 'Release ID unavailable'].filter(Boolean).join(' · ');
      const status = list.status === 'complete'
        ? `Complete against Discogs · ${list.mapped_tracks}/${list.expected_tracks} tracks`
        : `Verification ${list.status} · ${list.mapped_tracks}/${list.expected_tracks} official tracks matched`;
      return `<details class="owned-tracklist" data-owned-release="${bpmEscape(list.release_id)}" ${i === 0 ? 'open' : ''}>
        <summary>${bpmEscape(label)}</summary>
        <p class="tracklist-coverage ${list.status === 'complete' ? '' : 'tracklist-warning'}">${bpmEscape(status)}${list.fetched_at ? ` · source ${bpmEscape(list.fetched_at.slice(0,10))}` : ''}${list.warning ? `<br>${bpmEscape(list.warning)}` : ''}</p>
        ${version.discogs_release_id ? `<a class="tracklist-source" target="_blank" rel="noopener" href="https://www.discogs.com/release/${version.discogs_release_id}">Official release tracklist ↗</a>` : ''}
        ${rows.length ? renderTrackTable(rows) : '<p class="bp5-text-muted">Full official tracklist has not been verified.</p>'}
        ${remaining.length ? `<details class="other-recordings" ${!rows.length ? 'open' : ''}><summary>Unverified existing recordings (${remaining.length})</summary>${renderTrackTable(remaining)}</details>` : ''}
      </details>`;
    }).join('');
    const catalog = (album.tracks || []).filter(t => !ownedIDs.has(t.release_id));
    const catalogHTML = catalog.length ? `<details class="other-recordings" ${ownedIDs.size ? '' : 'open'}>
      <summary>Other catalog and local recordings (${catalog.length})</summary>
      <p class="bp5-text-muted">These recordings are kept separately from the verified owned pressings.</p>
      ${renderTrackTable(catalog)}</details>` : '';
    const tracksHTML = ownedLists || catalogHTML ? `<div class="album-section owned-tracklists">
      <h4 class="bp5-heading section-heading">${ownedIDs.size ? 'Tracklists by owned pressing' : 'Tracklist'}</h4>
      ${ownedLists}${catalogHTML}</div>` : '';

    container.innerHTML = `
      <button class="bp5-button bp5-minimal bp5-icon-arrow-left back-btn" data-gb-click="12">Back to Albums</button>
      <div class="album-header-card bp5-card bp5-elevation-1">
        <img class="album-header-art" src="${coverUrl}" alt="Album Art" data-gb-error="13">
        <div class="album-header-info">
          <div class="album-header-badges">${badgesHTML}</div>
          <h1 class="bp5-heading album-header-title">${album.title}</h1>
          <h3 class="bp5-heading album-header-artist">${album.artist}</h3>
          <div class="album-header-meta">
            ${starBtn}
            ${album.release_year ? `<span>Release Year: ${album.release_year}</span>` : ''}
            ${album.discogs_master_id ? `<span>Discogs Master ID: #${album.discogs_master_id}</span>` : ''}
          </div>
        </div>
      </div>
      ${versionsHTML}
      ${tracksHTML}
    `;
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to load album page:', err);
    container.innerHTML = '<div class="bp5-callout bp5-intent-danger">Failed to load album details.</div>';
  }
}

function toggleSettingsMenu(event) {
  event.stopPropagation();
  const menu = root.getElementById('settings-dropdown-menu');
  if (menu) {
    menu.style.display = menu.style.display === 'none' ? 'block' : 'none';
  }
}

async function triggerDedupeAlbums() {
  const menu = root.getElementById('settings-dropdown-menu');
  if (menu) menu.style.display = 'none';

  if (!confirm('Merge duplicate albums based on normalized titles and track evidence?')) {
    return;
  }

  try {
    const res = await apiFetch('/api/albums/dedupe', { method: 'POST' });
    if (!res.ok) {
      const err = await res.json();
      throw new Error(err.error || 'Deduplication failed');
    }
    checkSyncStatus();
  } catch (err) { if (app.destroyed) return;
    alert('Failed to merge duplicate albums: ' + err.message);
  }
}

app.on(root, 'click', (e) => {
  const menu = root.getElementById('settings-dropdown-menu');
  const gearBtn = root.getElementById('settings-gear-btn');
  if (menu && gearBtn && !menu.contains(e.target) && !gearBtn.contains(e.target)) {
    menu.style.display = 'none';
  }
});

let syncPollInterval = null;



function startSyncPolling() {
  checkSyncStatus();
  if (!syncPollInterval) {
    syncPollInterval = app.every(checkSyncStatus, 2000);
  }
}

async function checkSyncStatus() {
  try {
    const res = await apiFetch('/api/sync/status');
    if (!res.ok) return;
    const data = await res.json();

    const bannerWrap = root.getElementById('sync-banner-wrap');
    const statusText = root.getElementById('sync-status-text');
    const lastTimeDiv = root.getElementById('sync-last-time');
    const dedupeTimeDiv = root.getElementById('dedupe-last-time');
    const dedupeBtn = root.getElementById('dedupe-albums-btn');
    const tidalBtn = root.getElementById('tidal-sync-btn');
    const syncBtn = root.getElementById('discogs-sync-btn');
    const tidalTimeDiv = root.getElementById('tidal-sync-last-time');

    if (lastTimeDiv && data.last_synced_at) {
      lastTimeDiv.textContent = `Last synced Discogs: ${data.last_synced_at}`;
    }
    if (dedupeTimeDiv && data.last_deduped_at) {
      dedupeTimeDiv.textContent = `Last merged: ${data.last_deduped_at}`;
    }
    if (tidalTimeDiv && data.tidal_last_synced_at) {
      tidalTimeDiv.textContent = `Last synced Tidal: ${data.tidal_last_synced_at}`;
    }

    // Reflect any Tidal failure prominently (idle or active).
    const tidalError = data.tidal_last_error;
    if (tidalError && tidalTimeDiv) {
      tidalTimeDiv.textContent = `Tidal sync error: ${tidalError}`;
      tidalTimeDiv.classList.add('sync-error-text');
    } else if (tidalTimeDiv) {
      tidalTimeDiv.classList.remove('sync-error-text');
    }

    if (data.is_syncing) {
      if (bannerWrap) bannerWrap.style.display = 'inline-flex';
      if (statusText) statusText.textContent = data.message || 'Operation in Progress...';

      if (data.stage === 'deduping') {
        if (dedupeBtn) {
          dedupeBtn.textContent = 'Merging Duplicates...';
          dedupeBtn.classList.add('bp5-disabled');
        }
        if (syncBtn) syncBtn.classList.add('bp5-disabled');
        if (tidalBtn) tidalBtn.classList.add('bp5-disabled');
      } else {
        if (syncBtn) {
          syncBtn.textContent = 'Sync in Progress...';
          syncBtn.classList.add('bp5-disabled');
        }
        if (dedupeBtn) dedupeBtn.classList.add('bp5-disabled');
        if (tidalBtn) tidalBtn.classList.add('bp5-disabled');
      }
    } else {
      const wasSyncing = bannerWrap && bannerWrap.style.display !== 'none';
      const wasTidalSyncing = tidalBtn && tidalBtn.classList.contains('bp5-disabled') && !data.is_tidal_syncing;
      if (bannerWrap && !data.is_tidal_syncing) bannerWrap.style.display = 'none';
      if (syncBtn) {
        syncBtn.textContent = 'Sync Discogs (Collection & Wantlist)';
        syncBtn.classList.remove('bp5-disabled');
      }
      if (dedupeBtn) {
        dedupeBtn.textContent = 'Merge Duplicate Albums';
        dedupeBtn.classList.remove('bp5-disabled');
      }
      if (tidalBtn) {
        tidalBtn.textContent = 'Sync Tidal (Two-Way Playlists)';
        tidalBtn.classList.remove('bp5-disabled');
      }
      if (wasSyncing && currentSectionView === 'albums') {
        showAlbums();
      }
      if (wasTidalSyncing && currentSectionView === 'playlists') {
        showPlaylists();
      }
    }
    // Tidal-only sync (independent of Discogs)
    if (data.is_tidal_syncing) {
      const pos = data.tidal_playlist_total
        ? `[${data.tidal_playlist_idx}/${data.tidal_playlist_total}] `
        : '';
      const tally = (data.tidal_added || data.tidal_added_remote)
        ? ` (+${data.tidal_added||0} local, +${data.tidal_added_remote||0} Tidal)`
        : '';
      if (bannerWrap) bannerWrap.style.display = 'inline-flex';
      if (statusText) statusText.textContent = pos + (data.tidal_message || 'Tidal sync in progress...') + tally;
      if (tidalBtn) {
        tidalBtn.textContent = 'Tidal Sync in Progress...';
        tidalBtn.classList.add('bp5-disabled');
      }
      if (syncBtn) syncBtn.classList.add('bp5-disabled');
      if (dedupeBtn) dedupeBtn.classList.add('bp5-disabled');
    }
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to fetch sync status:', err);
  }
}

async function triggerDiscogsSync() {
  const menu = root.getElementById('settings-dropdown-menu');
  if (menu) menu.style.display = 'none';

  const btn = root.getElementById('discogs-sync-btn');
  btn.textContent = 'Starting Sync...';
  btn.classList.add('bp5-disabled');

  try {
    const res = await apiFetch('/api/sync/discogs', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      startSyncPolling();
    } else {
      alert(`Sync failed: ${data.error || 'Unknown error'}`);
      btn.textContent = 'Sync Discogs (Collection & Wantlist)';
      btn.classList.remove('bp5-disabled');
    }
  } catch (err) { if (app.destroyed) return;
    alert(`Sync failed: ${err.message}`);
    btn.textContent = 'Sync Discogs (Collection & Wantlist)';
    btn.classList.remove('bp5-disabled');
  }
}

async function triggerTidalSync() {
  const menu = root.getElementById('settings-dropdown-menu');
  if (menu) menu.style.display = 'none';

  const btn = root.getElementById('tidal-sync-btn');
  btn.textContent = 'Starting Sync...';
  btn.classList.add('bp5-disabled');

  // Check Tidal auth first
  try {
    const authRes = await apiFetch('/api/tidal/auth');
    const authData = await authRes.json();
    if (!authData.authenticated) {
      const loginRes = await apiFetch('/api/tidal/auth', { method: 'POST' });
      const loginData = await loginRes.json();
      if (loginData.verification_url) {
        alert('Open this URL to authenticate with Tidal:\n\nhttps://' + loginData.verification_url + '\n\nThen click Sync Tidal again after logging in.');
        pollTidalAuth();
        btn.textContent = 'Sync Tidal (Two-Way Playlists)';
        btn.classList.remove('bp5-disabled');
        return;
      }
    }
  } catch (e) { if (app.destroyed) return;
    alert('Tidal auth check failed: ' + e.message);
    btn.textContent = 'Sync Tidal (Two-Way Playlists)';
    btn.classList.remove('bp5-disabled');
    return;
  }

  try {
    const res = await apiFetch('/api/tidal/sync', { method: 'POST' });
    const data = await res.json();
    if (res.ok) {
      startSyncPolling();
    } else {
      alert(`Tidal sync failed: ${data.error || 'Unknown error'}`);
      btn.textContent = 'Sync Tidal (Two-Way Playlists)';
      btn.classList.remove('bp5-disabled');
    }
  } catch (err) { if (app.destroyed) return;
    alert(`Tidal sync failed: ${err.message}`);
    btn.textContent = 'Sync Tidal (Two-Way Playlists)';
    btn.classList.remove('bp5-disabled');
  }
}

let activePlaylistID = null;
let activePlaylistName = '';
let activePlaylistDesc = '';
let editingPlaylistID = null;
let selectedTrackForPlaylist = null;
let allPlaylistsCache = [];

async function loadPlaylists() {
  try {
    const res = await apiFetch(`/api/playlists?sort=${currentPlaylistSort}`);
    const playlists = await res.json();
    allPlaylistsCache = playlists || [];
    const container = root.getElementById('sidebar-playlists');
    container.innerHTML = '';

    allPlaylistsCache.forEach(p => {
      const a = document.createElement('a');
      a.className = 'bp5-menu-item bp5-popover-dismiss playlist-item-btn';
      if (activePlaylistID === p.id && currentSectionView === 'playlist') {
        a.classList.add('bp5-active');
      }
      a.dataset.playlistId = p.id;
      app.on(a, 'click', () => navSelectPlaylist(p.id, p.name, p.description, a));
      const formattedDate = formatDate(p.created_at);

      const urls = p.cover_art_urls || [];
      let coverHTML = '';
      if (urls.length > 0) {
        const gridImgs = [];
        for (let i = 0; i < 4; i++) {
          const imgUrl = urls[i % urls.length] || fallbackCover;
          gridImgs.push(`<img class="playlist-cover-img" src="${imgUrl}" alt="art" data-gb-error="14">`);
        }
        coverHTML = `<div class="playlist-cover-grid">${gridImgs.join('')}</div>`;
      } else {
        coverHTML = `<div class="playlist-cover-fallback"><span class="bp5-icon-standard bp5-icon-music"></span></div>`;
      }

      a.innerHTML = `
        <div class="playlist-item-left">
          ${coverHTML}
          <div class="playlist-info">
            <span class="bp5-text-overflow-ellipsis playlist-name-text">${p.name}</span>
            ${formattedDate ? `<span class="playlist-date-text">${formattedDate}</span>` : ''}
          </div>
        </div>
        <span class="bp5-tag bp5-minimal bp5-round">${p.track_count}</span>
      `;
      container.appendChild(a);
    });
  } catch (err) { if (app.destroyed) return;
    app.report(err);
  }
}

// Modal logic for Create / Edit Playlist
function openCreatePlaylistModal() {
  closeSidebarIfMobile();
  editingPlaylistID = null;
  root.getElementById('playlist-modal-title').innerText = 'Create New Playlist';
  root.getElementById('playlist-name-input').value = '';
  root.getElementById('playlist-desc-input').value = '';
  root.getElementById('playlist-modal-submit-btn').innerText = 'Create Playlist';
  root.getElementById('playlist-modal').style.display = 'flex';
  app.later(() => root.getElementById('playlist-name-input').focus(), 100);
}

function openEditPlaylistModal(id, name, desc) {
  closeSidebarIfMobile();
  editingPlaylistID = id;
  root.getElementById('playlist-modal-title').innerText = 'Edit Playlist Details';
  root.getElementById('playlist-name-input').value = name || '';
  root.getElementById('playlist-desc-input').value = desc || '';
  root.getElementById('playlist-modal-submit-btn').innerText = 'Save Changes';
  root.getElementById('playlist-modal').style.display = 'flex';
  app.later(() => root.getElementById('playlist-name-input').focus(), 100);
}

let autoDebounceTimer = null;

function openAddTrackModal() {
  closeSidebarIfMobile();
  root.getElementById('track-title-input').value = '';
  root.getElementById('track-artist-input').value = '';
  root.getElementById('track-album-input').value = '';
  root.getElementById('track-duration-input').value = '';
  root.getElementById('track-spotify-input').value = '';
  root.getElementById('track-cover-input').value = '';
  const suggestions = root.getElementById('track-title-suggestions');
  if (suggestions) suggestions.style.display = 'none';
  root.getElementById('add-track-modal').style.display = 'flex';
  app.later(() => root.getElementById('track-title-input').focus(), 100);
}

function closeAddTrackModal() {
  root.getElementById('add-track-modal').style.display = 'none';
  const suggestions = root.getElementById('track-title-suggestions');
  if (suggestions) suggestions.style.display = 'none';
}

function handleTrackTitleAutocomplete(query) {
  const container = root.getElementById('track-title-suggestions');
  if (!container) return;

  const q = (query || '').trim();
  if (q.length < 2) {
    container.style.display = 'none';
    return;
  }

  if (autoDebounceTimer) app.cancelLater(autoDebounceTimer);
  autoDebounceTimer = app.later(async () => {
    try {
      const [localRes, onlineRes] = await Promise.all([
        apiFetch(`/api/autocomplete?q=${encodeURIComponent(q)}`),
        apiFetch(`/api/autocomplete/online?q=${encodeURIComponent(q)}`)
      ]);

      const localItems = (await localRes.json()) || [];
      const onlineItems = (await onlineRes.json()) || [];

      if (localItems.length === 0 && onlineItems.length === 0) {
        container.style.display = 'none';
        return;
      }

      container.innerHTML = '';

      if (localItems.length > 0) {
        const header = document.createElement('div');
        header.className = 'auto-meta-text';
        header.style.padding = '6px 12px 2px 12px';
        header.style.fontWeight = 'bold';
        header.style.color = '#2b95d6';
        header.innerText = 'IN YOUR LIBRARY';
        container.appendChild(header);

        localItems.slice(0, 4).forEach(item => {
          const div = document.createElement('div');
          div.className = 'autocomplete-item';
          app.on(div, 'click', () => {
            root.getElementById('track-title-input').value = item.title;
            if (item.artist) root.getElementById('track-artist-input').value = item.artist;
            if (item.album_title) root.getElementById('track-album-input').value = item.album_title;
            container.style.display = 'none';
          });
          div.innerHTML = `
            <div class="auto-title-text">${item.title}</div>
            <div class="auto-meta-text">${item.artist}${item.album_title ? ' • ' + item.album_title : ''}</div>
          `;
          container.appendChild(div);
        });
      }

      if (onlineItems.length > 0) {
        const header = document.createElement('div');
        header.className = 'auto-meta-text';
        header.style.padding = '6px 12px 2px 12px';
        header.style.fontWeight = 'bold';
        header.style.color = '#15b371';
        header.innerText = 'ONLINE MUSIC DATABASE (ITUNES)';
        container.appendChild(header);

        onlineItems.slice(0, 8).forEach(item => {
          const div = document.createElement('div');
          div.className = 'autocomplete-item';
          app.on(div, 'click', () => {
            root.getElementById('track-title-input').value = item.title;
            if (item.artist) root.getElementById('track-artist-input').value = item.artist;
            if (item.album_title) root.getElementById('track-album-input').value = item.album_title;
            if (item.duration_ms) root.getElementById('track-duration-input').value = formatDuration(item.duration_ms);
            if (item.cover_image_url) root.getElementById('track-cover-input').value = item.cover_image_url;
            container.style.display = 'none';
          });
          const coverImg = item.cover_image_url ? `<img src="${item.cover_image_url}" style="width: 24px; height: 24px; border-radius: 3px; object-fit: cover;">` : '';
          div.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
              ${coverImg}
              <div>
                <div class="auto-title-text">${item.title}</div>
                <div class="auto-meta-text">${item.artist}${item.album_title ? ' • ' + item.album_title : ''}</div>
              </div>
            </div>
          `;
          container.appendChild(div);
        });
      }

      container.style.display = 'block';
    } catch (err) { if (app.destroyed) return;
      console.error('Autocomplete failed:', err);
    }
  }, 200);
}

async function submitAddTrackForm() {
  const title = root.getElementById('track-title-input').value.trim();
  const artist = root.getElementById('track-artist-input').value.trim();
  const album_title = root.getElementById('track-album-input').value.trim();
  const durationStr = root.getElementById('track-duration-input').value.trim();
  const spotify_id = root.getElementById('track-spotify-input').value.trim();
  const cover_image_url = root.getElementById('track-cover-input').value.trim();

  if (!title) {
    alert('Please enter a song title.');
    return;
  }

  let duration_ms = 0;
  if (durationStr) {
    const parts = durationStr.split(':');
    if (parts.length === 2) {
      duration_ms = (parseInt(parts[0], 10) * 60 + parseInt(parts[1], 10)) * 1000;
    } else if (parts.length === 1 && !isNaN(parts[0])) {
      duration_ms = parseInt(parts[0], 10) * 1000;
    }
  }

  try {
    const res = await apiFetch('/api/tracks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title,
        artist,
        album_title,
        duration_ms,
        spotify_id,
        cover_image_url
      })
    });

    if (!res.ok) {
      const errText = await res.text();
      throw new Error(errText || 'Failed to add song');
    }

    closeAddTrackModal();
    pushURL('/songs');
    showAllSongs();
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

function closePlaylistModal() {
  root.getElementById('playlist-modal').style.display = 'none';
}

async function submitPlaylistForm() {
  const name = root.getElementById('playlist-name-input').value.trim();
  const description = root.getElementById('playlist-desc-input').value.trim();

  if (!name) {
    alert('Please enter a playlist name.');
    return;
  }

  try {
    if (editingPlaylistID) {
      const res = await apiFetch(`/api/playlists/${editingPlaylistID}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description })
      });
      if (!res.ok) throw new Error('Failed to update playlist');
      closePlaylistModal();
      await loadPlaylists();
      if (activePlaylistID === editingPlaylistID) {
        selectPlaylist(editingPlaylistID, name, description);
      }
    } else {
      const res = await apiFetch('/api/playlists', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, description })
      });
      if (!res.ok) throw new Error('Failed to create playlist');
      const newPl = await res.json();
      closePlaylistModal();
      await loadPlaylists();
      pushURL(`/playlists/${encodeURIComponent(newPl.id)}`);
      selectPlaylist(newPl.id, newPl.name, newPl.description);
    }
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

async function deletePlaylistConfirm(id, name) {
  if (!confirm(`Are you sure you want to delete the playlist "${name}"? This action cannot be undone.`)) {
    return;
  }
  try {
    const res = await apiFetch(`/api/playlists/${id}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Failed to delete playlist');
    if (activePlaylistID === id) {
      activePlaylistID = null;
      pushURL('/songs');
      showAllSongs();
    }
    await loadPlaylists();
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

// Add Track to Playlist Modal
function openAddToPlaylistModal(track) {
  closeSidebarIfMobile();
  selectedTrackForPlaylist = track;
  root.getElementById('add-to-playlist-track-info').innerText = `Add "${track.title}" by ${track.artist || 'Unknown Artist'}`;
  
  const listElem = root.getElementById('add-to-playlist-list');
  listElem.innerHTML = '';

  if (allPlaylistsCache.length === 0) {
    listElem.innerHTML = '<div class="bp5-text-muted" style="padding: 12px; text-align: center;">No playlists exist yet. Create one first!</div>';
  } else {
    allPlaylistsCache.forEach(p => {
      const div = document.createElement('div');
      div.className = 'playlist-select-item';
      app.on(div, 'click', () => addTrackToPlaylist(p.id, track.id, p.name));
      div.innerHTML = `
        <div style="font-weight: 500; font-size: 13px; color: #f5f8fa;">${p.name}</div>
        <span class="bp5-tag bp5-minimal bp5-round">${p.track_count} tracks</span>
      `;
      listElem.appendChild(div);
    });
  }

  root.getElementById('add-to-playlist-modal').style.display = 'flex';
}

function closeAddToPlaylistModal() {
  root.getElementById('add-to-playlist-modal').style.display = 'none';
  selectedTrackForPlaylist = null;
}

async function addTrackToPlaylist(playlistID, trackID, playlistName) {
  try {
    const res = await apiFetch(`/api/playlists/${playlistID}/tracks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track_id: trackID })
    });
    if (!res.ok) throw new Error('Failed to add track');
    closeAddToPlaylistModal();
    await loadPlaylists();
    if (activePlaylistID === playlistID) {
      selectPlaylist(playlistID, activePlaylistName, activePlaylistDesc);
    }
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

async function removeTrackFromPlaylist(playlistID, trackID, position) {
  try {
    const res = await apiFetch(`/api/playlists/${playlistID}/tracks?position=${position}`, {
      method: 'DELETE'
    });
    if (!res.ok) throw new Error('Failed to remove track');
    await loadPlaylists();
    selectPlaylist(playlistID, activePlaylistName, activePlaylistDesc);
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

// --- Sort current playlist by BPM (for DJ-set tracklists) ---
async function sortPlaylistByBpm(playlistID, dir) {
  if (!activePlaylistID) return;
  try {
    const res = await apiFetch(`/api/playlists/${playlistID}/sort/bpm?dir=${dir}`, { method: 'POST' });
    if (!res.ok) throw new Error('Failed to sort by BPM');
    selectPlaylist(playlistID, activePlaylistName, activePlaylistDesc);
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

// Move a playlist track up/down one slot (so a DJ can put a record next).
async function movePlaylistTrack(position, direction) {
  if (!activePlaylistID) return;
  try {
    const res = await apiFetch(`/api/playlists/${activePlaylistID}/move`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ position, direction })
    });
    if (!res.ok) throw new Error('Move failed');
    selectPlaylist(activePlaylistID, activePlaylistName, activePlaylistDesc);
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

// --- Add Songs to current playlist (search first, then add) ---
let activePlaylistTrackIds = new Set();
let addedDraftSet = new Set();
let playlistSongSearchTimer = null;
let addSongsMode = 'search';
let recordsCache = [];
let recordsFilter = '';

function switchAddSongsToPlaylistMode(mode) {
  addSongsMode = mode;
  const searchTab = root.getElementById('add-songs-tab-search');
  const recordsTab = root.getElementById('add-songs-tab-records');
  searchTab.setAttribute('aria-selected', mode === 'search');
  recordsTab.setAttribute('aria-selected', mode === 'records');
  root.getElementById('add-songs-mode-search').style.display = mode === 'search' ? '' : 'none';
  root.getElementById('add-songs-mode-records').style.display = mode === 'records' ? '' : 'none';
  if (mode === 'records') loadRecordsIntoModal();
  else root.getElementById('add-songs-search-input').focus();
}

async function loadRecordsIntoModal() {
  const resultsEl = root.getElementById('records-results');
  if (!resultsEl) return;
  resultsEl.innerHTML = '<div class="bp5-text-muted" style="padding: 14px; text-align: center;">Loading records...</div>';
  try {
    const res = await apiFetch('/api/collection/records');
    if (!res.ok) throw new Error('Failed to load records');
    recordsCache = await res.json();
    renderRecordsResults();
  } catch (err) { if (app.destroyed) return;
    resultsEl.innerHTML = `<div class="bp5-text-muted" style="padding: 14px; text-align: center;">${err.message}</div>`;
  }
}

function handleRecordsFilter(value) {
  recordsFilter = (value || '').trim().toLowerCase();
  renderRecordsResults();
}

function renderRecordsResults() {
  const resultsEl = root.getElementById('records-results');
  if (!resultsEl) return;
  let records = recordsCache;
  if (recordsFilter) {
    records = records.filter(r =>
      (r.title || '').toLowerCase().includes(recordsFilter) ||
      (r.artist || '').toLowerCase().includes(recordsFilter));
  }
  if (!records || records.length === 0) {
    resultsEl.innerHTML = '<div class="bp5-text-muted" style="padding: 16px; text-align: center;">No records in your collection</div>';
    return;
  }
  resultsEl.innerHTML = '';
  records.forEach(r => {
    const rec = document.createElement('div');
    rec.className = 'record-group';
    rec.innerHTML = `
      <div class="record-group-header" data-gb-click="15">
        <img class="playlist-cover-fallback" src="${r.cover_image_url || fallbackCover}" alt="art" data-gb-error="16">
        <div class="record-group-info">
          <span class="bp5-text-overflow-ellipsis playlist-name-text">${r.title}</span>
          <span class="playlist-date-text">${r.artist || ''}${r.formats ? ' · ' + r.formats : ''}${r.has_vinyl ? ' · 💿' : ''}</span>
        </div>
        <span class="record-group-bpm bp5-text-muted">${r.min_bpm != null ? Math.round(r.min_bpm) + ' BPM' : ''}</span>
        <span class="record-group-caret">▸</span>
      </div>
      <div class="record-group-body">
        ${r.tracks.map(t => renderRecordTrackRow(t)).join('')}
      </div>
    `;
    resultsEl.appendChild(rec);
  });
}

function renderRecordTrackRow(t) {
  const trackId = String(t.id);
  const alreadyIn = activePlaylistTrackIds.has(trackId);
  const justAdded = addedDraftSet.has(trackId);
  const bpm = t.bpm != null ? `${Number(t.bpm).toFixed(1).replace(/\.0$/, '')} BPM` : '—';
  const btnText = alreadyIn ? 'In list' : (justAdded ? 'Added ✓' : '+ Add');
  const btnClass = (alreadyIn || justAdded) ? 'bp5-intent-success' : 'bp5-intent-primary';
  return `
    <div class="add-song-row record-track-row">
      <div class="add-song-meta" data-gb-click="17">
        <span class="record-position">${t.track_number || ''}</span>
        <div class="playlist-info">
          <span class="bp5-text-overflow-ellipsis playlist-name-text">${t.title}</span>
          <span class="playlist-date-text">${t.artist || ''}</span>
        </div>
      </div>
      <span class="record-track-bpm bp5-text-muted">${bpm}</span>
      <button class="bp5-button bp5-small ${btnClass} add-song-btn" ${(alreadyIn || justAdded) ? 'disabled' : ''} data-gb-click="18" data-gb-18-0="${bpmEscape(trackId)}">${btnText}</button>
    </div>`;
}

function toggleRecordGroup(header) {
  const body = header.nextElementSibling;
  const caret = header.querySelector('.record-group-caret');
  const open = header.classList.toggle('open');
  body.classList.toggle('open', open);
  caret.textContent = open ? '▾' : '▸';
}

function openAddSongsToPlaylistModal() {
  closeSidebarIfMobile();
  if (!activePlaylistID) return;
  root.getElementById('add-songs-modal-title').innerText = `Add Songs to "${activePlaylistName}"`;
  activePlaylistTrackIds = new Set((rawSectionData || []).map(t => String(t.id)));
  addedDraftSet = new Set();
  const searchInput = root.getElementById('add-songs-search-input');
  searchInput.value = '';
  const recordsInput = root.getElementById('records-search-input');
  if (recordsInput) recordsInput.value = '';
  recordsFilter = '';
  if (addSongsMode === 'records') switchAddSongsToPlaylistMode('search'); // start on search each time
  root.getElementById('add-songs-results').innerHTML =
    '<div class="bp5-text-muted" style="padding: 14px; text-align: center;">Type to search your library...</div>';
  root.getElementById('add-songs-count').innerText = '';
  root.getElementById('add-songs-modal').style.display = 'flex';
  app.later(() => searchInput.focus(), 50);
}

function closeAddSongsModal() {
  root.getElementById('add-songs-modal').style.display = 'none';
  // Refresh the playlist so newly added songs appear.
  if (activePlaylistID && addedDraftSet.size > 0) {
    selectPlaylist(activePlaylistID, activePlaylistName, activePlaylistDesc);
  }
}

async function handlePlaylistSongSearch(query) {
  const q = (query || '').trim();
  const resultsEl = root.getElementById('add-songs-results');
  if (!q) {
    resultsEl.innerHTML =
      '<div class="bp5-text-muted" style="padding: 14px; text-align: center;">Type to search your library...</div>';
    return;
  }
  resultsEl.innerHTML =
    '<div class="bp5-text-muted" style="padding: 14px; text-align: center;">Searching...</div>';
  if (playlistSongSearchTimer) app.cancelLater(playlistSongSearchTimer);
  playlistSongSearchTimer = app.later(async () => {
    try {
      const res = await apiFetch(`/api/search?q=${encodeURIComponent(q)}`);
      const tracks = await res.json();
      if (root.getElementById('add-songs-search-input').value.trim() !== q) return; // stale result
      renderAddSongsResults(tracks);
    } catch (e) { if (app.destroyed) return;
      resultsEl.innerHTML =
        '<div class="bp5-text-muted" style="padding: 14px; text-align: center;">Search failed</div>';
    }
  }, 200);
}

function renderAddSongsResults(tracks) {
  const resultsEl = root.getElementById('add-songs-results');
  if (!tracks || tracks.length === 0) {
    resultsEl.innerHTML =
      '<div class="bp5-text-muted" style="padding: 16px; text-align: center;">No songs found</div>';
    return;
  }
  resultsEl.innerHTML = '';
  tracks.forEach(t => {
    const trackId = String(t.id);
    const alreadyIn = activePlaylistTrackIds.has(trackId);
    const justAdded = addedDraftSet.has(trackId);
    const row = document.createElement('div');
    row.className = 'playlist-select-item add-song-row';
    const coverUrl = t.cover_image_url || fallbackCover;
    const btnText = alreadyIn ? 'In list' : (justAdded ? 'Added ✓' : '+ Add');
    const btnClass = (alreadyIn || justAdded) ? 'bp5-intent-success' : 'bp5-intent-primary';
    row.innerHTML = `
      <div class="add-song-meta" data-gb-click="19">
        <img class="playlist-cover-fallback" src="${coverUrl}" alt="art" data-gb-error="20">
        <div class="playlist-info">
          <span class="bp5-text-overflow-ellipsis playlist-name-text">${t.title}</span>
          <span class="playlist-date-text">${t.artist || ''}${t.album_title ? ' · ' + t.album_title : ''}</span>
        </div>
      </div>
      <button class="bp5-button bp5-small ${btnClass} add-song-btn" ${(alreadyIn || justAdded) ? 'disabled' : ''} data-gb-click="21" data-gb-21-0="${bpmEscape(trackId)}">${btnText}</button>
    `;
    resultsEl.appendChild(row);
  });
}

async function addSongToCurrentPlaylist(trackId, btn) {
  trackId = String(trackId);
  if (!activePlaylistID || addedDraftSet.has(trackId)) return;
  try {
    const res = await apiFetch(`/api/playlists/${activePlaylistID}/tracks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ track_id: trackId })
    });
    if (!res.ok) throw new Error('Failed to add song');
    addedDraftSet.add(trackId);
    activePlaylistTrackIds.add(trackId);
    btn.classList.remove('bp5-intent-primary');
    btn.classList.add('bp5-intent-success');
    btn.innerHTML = 'Added ✓';
    btn.disabled = true;
    root.getElementById('add-songs-count').innerText =
      `Added ${addedDraftSet.size} to playlist`;
  } catch (err) { if (app.destroyed) return;
    alert(err.message);
  }
}

async function selectPlaylist(id, name, description, elem) {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'playlist';
  activePlaylistID = id;
  activePlaylistName = name;
  activePlaylistDesc = description || '';
  hideSectionFilter();

  if (!elem) {
    const match = root.querySelector(`#sidebar-playlists .playlist-item-btn[data-playlist-id="${id}"]`);
    if (match) match.classList.add('bp5-active');
  } else {
    elem.classList.add('bp5-active');
  }

  root.getElementById('grid-container').style.display = 'none';
  root.getElementById('table-container').style.display = 'block';

  const tbody = root.getElementById('tracklist-body');
  tbody.innerHTML = `
    <tr>
      <td colspan="5" style="text-align: center; padding: 32px;">
        <div class="bp5-spinner bp5-intent-primary bp5-small" style="margin: 0 auto;">
          <div class="bp5-spinner-head"></div>
        </div>
        <div class="bp5-text-muted" style="margin-top: 8px; font-size: 12px;">Loading playlist...</div>
      </td>
    </tr>
  `;

  try {
    const res = await apiFetch(`/api/playlists/${id}`);
    const tracks = await res.json();
    if (app.destroyed || request !== viewRequest) return;
    rawSectionData = tracks || [];
    renderPlaylistView(id, name, activePlaylistDesc, rawSectionData);
  } catch (err) { if (app.destroyed) return;
    console.error('Failed to load playlist tracks:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="bp5-text-muted" style="text-align: center; padding: 24px;">Failed to load playlist</td></tr>';
  }
}

function renderPlaylistView(playlistID, name, description, tracks) {
  const tableContainer = root.getElementById('table-container');
  
  // Custom Playlist Header Banner inserted before table
  let headerDiv = root.getElementById('playlist-view-header');
  if (!headerDiv) {
    headerDiv = document.createElement('div');
    headerDiv.id = 'playlist-view-header';
    tableContainer.parentNode.insertBefore(headerDiv, tableContainer);
  }
  headerDiv.style.display = 'block';

  headerDiv.innerHTML = `
    <div class="album-header-card bp5-card bp5-elevation-1" style="margin-bottom: 16px;">
      <div class="grid-card-icon" style="width: 80px; height: 80px; font-size: 32px; margin: 0; border-radius: 8px; flex-shrink: 0; background: #252a31;">
        <span class="bp5-icon-standard bp5-icon-music" style="color: #2b95d6;"></span>
      </div>
      <div class="album-header-info" style="flex: 1;">
        <div class="playlist-title-row" style="display: flex; align-items: center; justify-content: space-between;">
          <h1 class="bp5-heading album-header-title" style="margin: 0;">${name}</h1>
          <div class="playlist-header-actions" style="display: flex; gap: 6px;">
            <button class="bp5-button bp5-small bp5-intent-primary bp5-icon-plus" data-gb-click="22" title="Add songs to this playlist">Add Songs</button>
            <span id="tidal-btn-${playlistID}" class="tidal-btn-placeholder"></span>
            <button class="bp5-button bp5-outlined bp5-small" title="Reorder this playlist by BPM, low to high (unknowns last), to shape a DJ set" data-gb-click="23" data-gb-23-0="${bpmEscape(playlistID)}">🌀 Sort by BPM</button>
            <button class="bp5-button bp5-outlined bp5-small" data-gb-click="24" data-gb-24-0="${bpmEscape(playlistID)}" title="Reorder this playlist by BPM, high to low">↧ BPM high→low</button>
            <button class="bp5-button bp5-outlined bp5-small bp5-icon-edit" data-gb-click="25" data-gb-25-0="${bpmEscape(playlistID)}" data-gb-25-1="${bpmEscape(name)}" data-gb-25-2="${bpmEscape((description||''))}">Edit</button>
            <button class="bp5-button bp5-outlined bp5-intent-danger bp5-small bp5-icon-trash" data-gb-click="26" data-gb-26-0="${bpmEscape(playlistID)}" data-gb-26-1="${bpmEscape(name)}">Delete</button>
          </div>
        </div>
        ${description ? `<div class="bp5-text-muted" style="font-size: 13px; margin-top: 4px;">${description}</div>` : ''}
        <div class="album-header-meta" style="margin-top: 8px;">
          <span>${tracks ? tracks.length : 0} Tracks</span>
        </div>
      </div>
    </div>
  `;

  renderTracks(tracks);
  refreshTidalButton(playlistID);
}

let searchDebounceTimer = null;

// Tidal two-way playlist sync UI helpers
async function refreshTidalButton(playlistID) {
  const el = root.getElementById('tidal-btn-' + playlistID);
  if (!el) return;
  try {
    const res = await apiFetch('/api/playlists');
    const pls = await res.json();
    const pl = pls.find(p => p.id === playlistID);
    if (pl && pl.tidal_connected) {
      const pullOnly = pl.tidal_direction === 'pull';
      const tip = pullOnly ? 'Pull from Tidal (saved/favorite playlist — read-only)' : 'Sync with Tidal';
      const lbl = pullOnly ? '⬇️ Pull' : '🌊 Sync';
      el.innerHTML = `<button class="bp5-button bp5-outlined bp5-small" style="color:#16a34a;" data-gb-click="27" data-gb-27-0="${bpmEscape(playlistID)}" title="${tip}">${lbl}</button>`;
    } else {
      el.innerHTML = `<button class="bp5-button bp5-outlined bp5-small" data-gb-click="28" data-gb-28-0="${bpmEscape(playlistID)}" title="Connect to Tidal">🔗 Tidal</button>`;
    }
  } catch (e) { if (app.destroyed) return; el.innerHTML = ''; }
}

async function connectTidalPlaylist(playlistID) {
  // Check Tidal auth first
  try {
    let authRes = await apiFetch('/api/tidal/auth');
    let authData = await authRes.json();
    if (!authData.authenticated) {
      // Start device login
      let loginRes = await apiFetch('/api/tidal/auth', {method:'POST'});
      let loginData = await loginRes.json();
      if (loginData.verification_url) {
        alert('Open this URL to authenticate with Tidal:\n\nhttps://' + loginData.verification_url + '\n\nThen click Connect again after logging in.');
        // Poll for auth
        pollTidalAuth();
        return;
      }
    }
  } catch (e) { if (app.destroyed) return; alert('Tidal auth check failed: ' + e.message); return; }
  const btn = root.getElementById('tidal-btn-' + playlistID);
  if (btn) btn.innerHTML = `<span class="bp5-spinner bp5-spinner-small"></span> Connecting...`;
  try {
    const res = await apiFetch('/api/tidal/connect/' + playlistID, {method:'POST'});
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Connect failed'); refreshTidalButton(playlistID); return; }
    await app.delay(600);
    refreshTidalButton(playlistID);
    startSyncPolling(); // live banner shows reconciliation progress
  } catch (e) { if (app.destroyed) return; alert('Connect failed: ' + e.message); refreshTidalButton(playlistID); }
}

async function syncTidalPlaylist(playlistID) {
  const btn = root.getElementById('tidal-btn-' + playlistID);
  if (btn) btn.innerHTML = '<span class="bp5-spinner"></span> Syncing...';
  try {
    const res = await apiFetch('/api/tidal/sync/' + playlistID, {method:'POST'});
    const data = await res.json();
    if (!res.ok) { alert(data.error || 'Sync failed'); refreshTidalButton(playlistID); return; }
    startSyncPolling(); // live banner shows per-playlist progress
    await waitForTidalIdle(playlistID);
  } catch (e) { if (app.destroyed) return; alert('Sync failed: ' + e.message); refreshTidalButton(playlistID); }
}

// Poll until Tidal sync is no longer running, then refresh the per-playlist
// button. Capped so it never spins forever even if a poll is missed.
async function waitForTidalIdle(playlistID) {
  for (let i = 0; i < 60; i++) {
    await app.delay(2000);
    try {
      const res = await apiFetch('/api/sync/status');
      const s = await res.json();
      if (s && s.is_tidal_syncing === false) {
        refreshTidalButton(playlistID);
        return;
      }
    } catch (e) { if (app.destroyed) return;}
  }
  refreshTidalButton(playlistID);
}

function pollTidalAuth() {
  let attempts = 0;
  const timer = app.every(async () => {
    attempts++;
    try {
      const res = await apiFetch('/api/tidal/auth');
      const data = await res.json();
      if (data.authenticated) {
        app.cancelEvery(timer);
        alert('Tidal authenticated successfully! You can now connect playlists.');
      }
    } catch (e) { if (app.destroyed) return;}
    if (attempts > 60) app.cancelEvery(timer);
  }, 5000);
}

function handleSearch(query) {
  app.cancelLater(searchDebounceTimer);
  ++viewRequest;
  const trimmed = (query || '').trim();
  if (!trimmed) {
    replaceURL('/songs');
    showAllSongs();
    return;
  }

  replaceURL(`/search?q=${encodeURIComponent(trimmed)}`);

  if (searchDebounceTimer) app.cancelLater(searchDebounceTimer);
  searchDebounceTimer = app.later(() => renderSearchResults(trimmed), 200);
}

async function renderSearchResults(query) {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'search';
  hideSectionFilter();
  const headerDiv = root.getElementById('playlist-view-header');
  if (headerDiv) headerDiv.style.display = 'none';

  root.getElementById('grid-container').style.display = 'none';
  root.getElementById('table-container').style.display = 'block';

  const tbody = root.getElementById('tracklist-body');
  tbody.innerHTML = `
    <tr>
      <td colspan="5" style="text-align: center; padding: 32px;">
        <div class="bp5-spinner bp5-intent-primary bp5-small" style="margin: 0 auto;">
          <div class="bp5-spinner-head"></div>
        </div>
        <div class="bp5-text-muted" style="margin-top: 8px; font-size: 12px;">Searching library...</div>
      </td>
    </tr>
  `;

  try {
    const res = await apiFetch(`/api/search?q=${encodeURIComponent(query)}`);
    const tracks = await res.json();
    if (app.destroyed || request !== viewRequest) return;
    renderTracks(tracks);
  } catch (err) { if (app.destroyed) return;
    console.error('Search failed:', err);
    tbody.innerHTML = '<tr><td colspan="5" class="bp5-text-muted" style="text-align: center; padding: 24px;">Search error</td></tr>';
  }
}

function clearNavActive() {
  if (routePath() !== '/search') root.getElementById('search-input').value = '';
  ++viewRequest;
  app.cancelLater(searchDebounceTimer);
  root.getElementById('local-container').style.display = 'none';
  root.querySelector('.main-panel').scrollTop = 0;
  ++albumRequest;
  app.cancelLater(albumSearchDebounceTimer);
  root.getElementById('tempo-filter').hidden = true;
  root.querySelectorAll('.playlist-item-btn, .nav-item-btn').forEach(el => el.classList.remove('bp5-active'));
  root.getElementById('album-detail-container').style.display = 'none';
  const artistContainer = root.getElementById('artist-detail-container');
  if (artistContainer) artistContainer.style.display = 'none';
  const playlistHeader = root.getElementById('playlist-view-header');
  if (playlistHeader) playlistHeader.style.display = 'none';
  
  const filterInput = root.getElementById('section-filter-input');
  if (filterInput) filterInput.value = '';

  // Close the off-canvas drawer on mobile once the user picks a destination.
  closeSidebarIfMobile();
}

function renderTracks(tracks) {
  const tbody = root.getElementById('tracklist-body');
  tbody.innerHTML = '';

  if (!tracks || tracks.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="bp5-text-muted" style="text-align: center; padding: 24px;">No tracks found</td></tr>';
    return;
  }

  const isPlaylistView = (currentSectionView === 'playlist');

  tracks.forEach((t, i) => {
    const tr = document.createElement('tr');
    if (t.album_id) {
      tr.classList.add('clickable-track-row');
      tr.title = `View album: ${t.album_title || 'Album details'}`;
      app.on(tr, 'click', (e) => {
        if (e.target.closest('a, button, input, svg')) return;
        navOpenAlbumPage(t.album_id);
      });
    }

    const coverUrl = t.cover_image_url || fallbackCover;
    const duration = formatDuration(t.duration_ms);
    const ytBtn = `<a href="https://www.youtube.com/results?search_query=${encodeURIComponent((t.artist || '') + ' ' + t.title)}" target="_blank" class="bp5-button bp5-minimal bp5-small youtube-icon-btn" title="Search on YouTube"><svg class="youtube-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg></a>`;
    const spotifyBtn = t.spotify_id 
      ? `<a href="https://open.spotify.com/track/${t.spotify_id}" target="_blank" class="bp5-button bp5-minimal bp5-small spotify-icon-btn" title="Open in Spotify"><svg class="spotify-svg-icon" viewBox="0 0 24 24" fill="currentColor"><path d="M12 0C5.373 0 0 5.373 0 12s5.373 12 12 12 12-5.373 12-12S18.627 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.48-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141 4.38-1.38 9.841-.72 13.44 1.5.42.301.6.841.301 1.32zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.18-1.38-.72-.18-.6.18-1.2.72-1.38 4.26-1.26 11.28-1.02 15.72 1.62.539.301.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"/></svg></a>`
      : '';

    const trackJSON = JSON.stringify({ id: t.id, title: t.title, artist: t.artist });
    const addToPlaylistBtn = `<button class="bp5-button bp5-minimal bp5-small playlist-act-btn" data-gb-click="29" data-gb-29-0="${bpmEscape(trackJSON)}" title="Add to Playlist"><span class="bp5-icon-standard bp5-icon-plus"></span></button>`;

    let playlistCurateBtns = '';
    if (isPlaylistView && activePlaylistID) {
      const pos = t.position || i + 1;
      playlistCurateBtns = `
        <button class="bp5-button bp5-minimal bp5-small playlist-act-btn" data-gb-click="30" data-gb-30-0="${bpmEscape(pos)}" title="Move earlier in the set" ${pos <= 1 ? 'disabled' : ''}><span class="bp5-icon-standard bp5-icon-chevron-up"></span></button>
        <button class="bp5-button bp5-minimal bp5-small playlist-act-btn" data-gb-click="31" data-gb-31-0="${bpmEscape(pos)}" title="Move later in the set" ${pos >= (tracks.length) ? 'disabled' : ''}><span class="bp5-icon-standard bp5-icon-chevron-down"></span></button>
        <button class="bp5-button bp5-minimal bp5-small playlist-act-btn danger" data-gb-click="32" data-gb-32-0="${bpmEscape(activePlaylistID)}" data-gb-32-1="${bpmEscape(t.id)}" data-gb-32-2="${bpmEscape(pos)}" title="Remove from Playlist"><span class="bp5-icon-standard bp5-icon-cross"></span></button>`;
    }

    tr.innerHTML = `
      <td>${i + 1}</td>
      <td>
        <div class="track-meta">
          <img class="cover-art-small" src="${coverUrl}" alt="art" data-gb-error="33">
          <div>
            <div class="track-title-text">${t.title}</div>${bpmMarkup(t)}
            <div class="track-artist-text">${t.artist}</div>
          </div>
        </div>
      </td>
      <td class="bp5-text-muted">${t.album_title || '-'}</td>
      <td class="bp5-text-muted">${duration}</td>
      <td style="text-align: right; white-space: nowrap;">${playlistCurateBtns}${addToPlaylistBtn}${ytBtn}${spotifyBtn}</td>
    `;
    tbody.appendChild(tr);
  });
}

function formatDuration(ms) {
  if (!ms) return '-';
  const totalSeconds = Math.floor(ms / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function bpmEscape(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function bpmMarkup(t, editable = false) {
  const label = t.bpm == null ? 'BPM unknown' : `${Number(t.bpm).toFixed(1).replace(/\.0$/, '')} BPM`;
  const source = t.bpm_source === 'manual' ? 'Manual override (protected)' : t.bpm_source === 'local:librosa' ? 'Local audio estimate · librosa' : t.bpm_source === 'external:acousticbrainz' ? 'AcousticBrainz archive estimate' : 'No tempo data';
  const detail = `${source}${t.bpm_updated_at ? ' · ' + t.bpm_updated_at : ''}${t.bpm_provenance ? '\n' + t.bpm_provenance : ''}`;
  return editable
    ? `<button class="bp5-button bp5-minimal bp5-small bpm-value" data-track-bpm="${bpmEscape(t.id)}" title="${bpmEscape(detail)} — Click to correct" data-gb-click="34" data-gb-34-0="${bpmEscape(t.id)}" data-gb-34-1="${bpmEscape(t.bpm == null ? 'null' : Number(t.bpm))}">${label} ✎</button>${t.bpm_source === 'manual' ? `<button class="bp5-button bp5-minimal bp5-small" title="Remove manual BPM and allow enrichment on the next run" data-gb-click="35" data-gb-35-0="${bpmEscape(t.id)}">Auto</button>` : ''}`
    : `<span class="bpm-value" title="${bpmEscape(detail)}">${label}</span>`;
}
async function editTrackBPM(id, current) {
  const value = prompt('BPM (20–400). Leave blank to mark unknown and protect it from automatic enrichment.', current == null ? '' : current);
  if (value === null) return;
  const bpm = value.trim() === '' ? null : Number(value);
  if (bpm !== null && (!Number.isFinite(bpm) || bpm < 20 || bpm > 400)) { alert('Enter a BPM between 20 and 400.'); return; }
  await saveTrackBPM(id, 'PUT', {bpm});
}
async function resetTrackBPM(id) { await saveTrackBPM(id, 'DELETE'); }
async function saveTrackBPM(id, method, body) {
  try {
    const res = await apiFetch(`/api/tracks/${encodeURIComponent(id)}/bpm`, {method, headers: {'Content-Type': 'application/json'}, body: body ? JSON.stringify(body) : undefined});
    if (!res.ok) throw new Error(await res.text());
    if (bpmAlbumID) openAlbumPage(bpmAlbumID);
  } catch (err) { if (app.destroyed) return; alert('Could not save BPM: ' + err.message); }
}

// ---- Local Library + Now-Playing (server-driven mirror) ----

function esc(s) { return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function fmtDur(ms) {
  if (!ms || ms < 0) return '0:00';
  const s = Math.floor(ms / 1000);
  return Math.floor(s/60) + ':' + String(s%60).padStart(2,'0');
}
function srcLabel(src) {
  switch (src) { case 'cd': return 'CD'; case 'vinyl': return 'VINYL'; case 'playback': return 'PLAYBACK'; default: return (src||'').toUpperCase(); }
}

function showLocalFlow() {
  ['grid-container','table-container','album-detail-container','artist-detail-container'].forEach(id=>{const el=root.getElementById(id); if(el) el.style.display='none';});
  if (typeof hideSectionFilter === 'function') hideSectionFilter();
  const cont = root.getElementById('local-container');
  cont.style.display = 'block';
  return cont;
}

async function showLocalAlbums() {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'local';
  const navL = root.getElementById('nav-local'); if (navL) navL.classList.add('bp5-active');
  const cont = showLocalFlow();
  cont.innerHTML = '<div class="bp5-spinner bp5-intent-primary"><div class="bp5-spinner-head"></div></div>';
  let albums = [];
  try { albums = await (await apiFetch('/api/local/albums')).json(); } catch (e) { if (app.destroyed) return;}
  if (app.destroyed || request !== viewRequest) return;
  if (!albums || !albums.length) {
    cont.innerHTML = '<div class="bp5-text-muted" style="padding:24px;">No local albums yet. Drop files into <code>~/syncthing/archive/music</code> then click “Sync Local Library”.</div><button class="bp5-button bp5-intent-primary" data-gb-click="36">Sync Now</button>';
    return;
  }
  const cards = albums.map(alb => {
    const cover = alb.cover_image_url || fallbackCover;
    const raws = alb.raw_count ? ` • <span style="color:#ffb366">${alb.raw_count} raw</span>` : '';
    return `<div class="grid-card" data-gb-click="37" data-gb-37-0="${bpmEscape(alb.id)}">
      <div class="grid-card-art-wrap">
        <img class="grid-card-art" src="${esc(cover)}" data-gb-error="38">
        <span class="bp5-tag bp5-intent-success bp5-round album-badge">📁 Local</span>
      </div>
      <div class="grid-card-title">${esc(alb.title)}</div>
      <div class="grid-card-subtitle">${esc(alb.artist)}${alb.release_year?' • '+alb.release_year:''}</div>
      <div class="grid-card-version-count">${alb.track_count} tracks${raws}</div>
      <button class="bp5-button bp5-small bp5-intent-primary card-play-btn" data-gb-click="39" data-gb-39-0="${bpmEscape(alb.id)}">▶ Play</button>
    </div>`;
  }).join('');
  cont.innerHTML = `<div class="bp5-text-muted local-hdr"><strong>Local Library</strong> — ${albums.length} group(s) with local audio</div>
    <div class="grid-container" style="display:grid">${cards}</div>`;
}

async function openLocalAlbum(albumId) {
  clearNavActive();
  const request = viewRequest;
  currentSectionView = 'local';
  const cont = showLocalFlow();
  cont.innerHTML = '<div class="bp5-spinner bp5-intent-primary"><div class="bp5-spinner-head"></div></div>';
  let files = [];
  try { files = await (await apiFetch('/api/local/albums/'+albumId)).json(); } catch (e) { if (app.destroyed) return;}
  if (app.destroyed || request !== viewRequest) return;
  if (!Array.isArray(files) || !files.length) { cont.innerHTML = '<div class="bp5-text-muted">No files</div>'; return; }
  const first = files[0];
  const rows = files.map((f,i) => `
    <tr>
      <td style="width:36px">${i+1}</td>
      <td><span class="bp5-tag ${f.kind==='raw'?'bp5-intent-warning':'bp5-intent-success'} bp5-round">${f.kind==='raw'?'RAW':'TRACK'}</span> <strong>${esc(f.title)}</strong> ${bpmMarkup(f)}${f.artist&&f.artist!==first.artist?'<div class="bp5-text-muted">'+esc(f.artist)+'</div>':''}</td>
      <td><span class="bp5-tag bp5-minimal">${esc(f.format)} ${f.sample_rate?'-'+f.sample_rate:''}</span> <span class="bp5-tag bp5-minimal">${srcLabel(f.source)}</span></td>
      <td>${fmtDur(f.duration_ms)}</td>
      <td style="text-align:right"><button class="bp5-button bp5-small bp5-intent-primary" data-gb-click="40" data-gb-40-0="${bpmEscape(f.id)}">▶</button></td>
    </tr>`).join('');
  const nTracks = files.filter(f=>f.kind==='track').length;
  const nRaw = files.length - nTracks;
  cont.innerHTML = `
    <button class="bp5-button bp5-minimal back-btn" data-gb-click="41">Back to Local Library</button>
    <div class="album-detail-hero">
      <img class="album-detail-art" src="${esc(first.cover_image_url||fallbackCover)}" data-gb-error="42">
      <div>
        <div class="bp5-text-muted">LOCAL GROUP</div>
        <h2 style="margin:6px 0">${esc(first.artist)} — ${esc(first.album)}</h2>
        <div class="bp5-text-muted">${nTracks} tracks${nRaw?' + '+nRaw+' raw sides':''}</div>
        <button class="bp5-button bp5-intent-primary" data-gb-click="43" data-gb-43-0="${bpmEscape(first.album_id)}">▶ Play album</button>
      </div>
    </div>
    <div class="table-scroll" role="region" aria-label="Local audio files" tabindex="0"><table class="bp5-html-table bp5-html-table-striped bp5-interactive bp5-compact full-width-table">
      <thead><tr><th>#</th><th>File</th><th>Format</th><th>Duration</th><th style="text-align:right">Play</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
  onTitle?.(first.album + ' — Groovebox');
}

// ---- playback actions ----
async function playAlbumNow(albumId) {
  try { await apiFetch('/api/local/play', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({album_id:albumId})}); } catch (e) { if (app.destroyed) return;}
  npRefresh();
}
async function playFileNow(fileId) {
  try { await apiFetch('/api/local/play-file', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({file_id:fileId})}); } catch (e) { if (app.destroyed) return;}
  npRefresh();
}
async function triggerLocalSync() {
  const el = root.getElementById('local-sync-last-time'); if (el) el.textContent = 'Syncing…';
  try {
    const res = await apiFetch('/api/sync/local', {method:'POST'});
    const d = await res.json();
    if (el) el.textContent = d.message || 'Sync started';
  } catch (e) { if (app.destroyed) return; if(el) el.textContent = 'Failed'; }
  // re-poll after a moment
  app.later(() => { showLocalAlbums(); }, 2000);
}
async function stopEverything() {
  await apiFetch('/api/playback/stop', {method:'POST'});
  npRefresh();
}

// ---- now-playing bar (mirrors server state) ----
async function npAction(action) {
  await apiFetch('/api/playback/'+action, {method:'POST'});
  npRefresh();
}
let npDurMs = 0;
let npSeeking = false;
let npLastCommit = -1;
function npSeekStart() { npSeeking = true; }
async function npCommitSeek() {
  const v = parseInt(root.getElementById('np-seek').value, 10);
  if (isNaN(v) || v === npLastCommit) return; // dedupe pointerup+change firing back-to-back
  npLastCommit = v;
  const ms = Math.round((v / 1000) * npDurMs);
  await apiFetch('/api/playback/seek', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({position_ms: ms})});
  npRefresh();
}
// pointerup is the reliable gesture-end signal; change is kept for keyboard arrows.
function npSeekEnd() { npSeeking = false; return npCommitSeek(); }
function npSeekCommit() { return npSeekEnd(); }
function npSeekPreview(input) {
  // live accent-fill while dragging (also fires on plain clicks)
  input.style.setProperty('--p', ((parseInt(input.value, 10) || 0) / 10).toFixed(1) + '%');
}
function npVolPreview(v) {
  root.getElementById('np-volume').style.setProperty('--p', (parseInt(v, 10) || 0) + '%');
}
async function npVolume(v) {
  await apiFetch('/api/playback/volume', {method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({volume: parseInt(v,10)})});
  npVolPreview(v);
}
async function npRefresh() {
  let st; try { st = await (await apiFetch('/api/playback/state')).json(); } catch (e) { if (app.destroyed) return; return; }
  const bar = root.getElementById('now-playing-bar');
  if (!st || st.status === 'idle' || !st.current) {
    if (bar) bar.style.display = 'none';
    shell.classList.remove('np-active');
    return;
  }
  if (bar) bar.style.display = 'flex';
  shell.classList.add('np-active');
  // Belt-and-suspenders: pin the bar to the OS viewport via inline styles so a
  // stale/overridden stylesheet can never leave the bar sitting in normal flow
  // at the bottom of the page (position:fixed must stay in effect).
  bar.style.position = 'fixed';
  bar.style.left = '0'; bar.style.right = '0'; bar.style.bottom = '0'; bar.style.top = 'auto';
  bar.style.zIndex = '100';
  shell.style.setProperty('--np-height', bar.getBoundingClientRect().height + 'px');
  const cur = st.current;
  root.getElementById('np-cover').src = assetURL(cur.cover_url || fallbackCover);
  root.getElementById('np-title').textContent = cur.title || '—';
  root.getElementById('np-artist').textContent = cur.artist ? cur.artist + (cur.album ? ' — ' + cur.album : '') : '—';
  root.getElementById('np-time').textContent = fmtDur(st.position_ms);
  root.getElementById('np-dur').textContent = fmtDur(cur.duration_ms);
  npDurMs = cur.duration_ms || 0;
  const dur = cur.duration_ms || 1;
  const pct = Math.min(1000, Math.max(0, Math.floor(st.position_ms / dur * 1000)));
  const seek = root.getElementById('np-seek');
  if (!npSeeking && root.activeElement !== seek) {
    seek.value = pct;
    seek.style.setProperty('--p', (pct / 10).toFixed(1) + '%');
  }
  const volEl = root.getElementById('np-volume');
  if (root.activeElement !== volEl) {
    const v = st.volume != null ? st.volume : 80;
    volEl.value = v;
    volEl.style.setProperty('--p', v + '%');
  }
  const toggle = root.getElementById('np-toggle');
  toggle.textContent = st.status === 'paused' ? '▶' : '⏸';
}

function navShowLocal() { pushURL('/local'); showLocalAlbums(); }
function navOpenLocalAlbum(id) { pushURL('/local/' + encodeURIComponent(id)); openLocalAlbum(id); }

// The main router initializes once, after playlists load at DOMContentLoaded.


const handlers={
  0:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  1:(event,element,args)=>{event.stopPropagation();return  toggleAlbumStar(args[0], JSON.parse(args[1]))},
  2:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  3:(event,element,args)=>{return albumCardClick(event, args[0])},
  4:(event,element,args)=>{return albumCardAuxClick(event, args[0])},
  5:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  6:(event,element,args)=>{event.stopPropagation();return  toggleAlbumStar(args[0], JSON.parse(args[1]))},
  7:(event,element,args)=>{if(!event.target.closest('a, button, input, svg')) navOpenAlbumPage(args[0])},
  8:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  9:(event,element,args)=>{return navShowArtists()},
  10:(event,element,args)=>{return toggleAlbumStar(args[0], JSON.parse(args[1]))},
  11:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  12:(event,element,args)=>{return navShowAlbums()},
  13:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  14:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  15:(event,element,args)=>{return toggleRecordGroup(element)},
  16:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  17:(event,element,args)=>{event.stopPropagation()},
  18:(event,element,args)=>{return addSongToCurrentPlaylist(args[0], element)},
  19:(event,element,args)=>{event.stopPropagation()},
  20:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  21:(event,element,args)=>{return addSongToCurrentPlaylist(args[0], element)},
  22:(event,element,args)=>{return openAddSongsToPlaylistModal()},
  23:(event,element,args)=>{return sortPlaylistByBpm(args[0], 'asc')},
  24:(event,element,args)=>{return sortPlaylistByBpm(args[0], 'desc')},
  25:(event,element,args)=>{return openEditPlaylistModal(args[0], args[1], args[2])},
  26:(event,element,args)=>{return deletePlaylistConfirm(args[0], args[1])},
  27:(event,element,args)=>{return syncTidalPlaylist(args[0])},
  28:(event,element,args)=>{return connectTidalPlaylist(args[0])},
  29:(event,element,args)=>{return openAddToPlaylistModal(JSON.parse(args[0]))},
  30:(event,element,args)=>{return movePlaylistTrack(JSON.parse(args[0]), 'up')},
  31:(event,element,args)=>{return movePlaylistTrack(JSON.parse(args[0]), 'down')},
  32:(event,element,args)=>{return removeTrackFromPlaylist(args[0], args[1], JSON.parse(args[2]))},
  33:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  34:(event,element,args)=>{return editTrackBPM(args[0], JSON.parse(args[1]))},
  35:(event,element,args)=>{return resetTrackBPM(args[0])},
  36:(event,element,args)=>{return triggerLocalSync()},
  37:(event,element,args)=>{return navOpenLocalAlbum(args[0])},
  38:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  39:(event,element,args)=>{event.stopPropagation();return playAlbumNow(args[0])},
  40:(event,element,args)=>{return playFileNow(args[0])},
  41:(event,element,args)=>{return navShowLocal()},
  42:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  43:(event,element,args)=>{return playAlbumNow(args[0])},
  44:(event,element,args)=>{return toggleSidebar()},
  45:(event,element,args)=>{return goHome()},
  46:(event,element,args)=>{return openAddTrackModal()},
  47:(event,element,args)=>{return handleSearch(element.value)},
  48:(event,element,args)=>{return toggleSettingsMenu(event)},
  49:(event,element,args)=>{return triggerDiscogsSync()},
  50:(event,element,args)=>{return triggerTidalSync()},
  51:(event,element,args)=>{return triggerDedupeAlbums()},
  52:(event,element,args)=>{return triggerLocalSync()},
  53:(event,element,args)=>{return stopEverything()},
  54:(event,element,args)=>{return toggleSidebar()},
  55:(event,element,args)=>{return navShowAllSongs()},
  56:(event,element,args)=>{return navShowArtists()},
  57:(event,element,args)=>{return navShowAlbums()},
  58:(event,element,args)=>{return navShowLocal()},
  59:(event,element,args)=>{return openCreatePlaylistModal()},
  60:(event,element,args)=>{return handleSortChange(element.value)},
  61:(event,element,args)=>{return toggleSidebar()},
  62:(event,element,args)=>{return setAlbumFilter('all')},
  63:(event,element,args)=>{return setAlbumFilter('collection')},
  64:(event,element,args)=>{return setAlbumFilter('wantlist')},
  65:(event,element,args)=>{return handleSectionFilter(element.value)},
  66:(event,element,args)=>{return selectTempoPreset('all')},
  67:(event,element,args)=>{return selectTempoPreset('slow')},
  68:(event,element,args)=>{return selectTempoPreset('100')},
  69:(event,element,args)=>{return selectTempoPreset('110')},
  70:(event,element,args)=>{return selectTempoPreset('120')},
  71:(event,element,args)=>{return selectTempoPreset('130')},
  72:(event,element,args)=>{return selectTempoPreset('fast')},
  73:(event,element,args)=>{return revealCustomTempo()},
  74:(event,element,args)=>{return setAlbumFilter('collection')},
  75:(event,element,args)=>{event.preventDefault();return applyTempoFilter()},
  76:(event,element,args)=>{root.getElementById('bpm_max').setCustomValidity('')},
  77:(event,element,args)=>{root.getElementById('bpm_max').setCustomValidity('')},
  78:(event,element,args)=>{return closePlaylistModal()},
  79:(event,element,args)=>{return closePlaylistModal()},
  80:(event,element,args)=>{return submitPlaylistForm()},
  81:(event,element,args)=>{return closeAddToPlaylistModal()},
  82:(event,element,args)=>{return closeAddToPlaylistModal()},
  83:(event,element,args)=>{return closeAddSongsModal()},
  84:(event,element,args)=>{return switchAddSongsToPlaylistMode('search')},
  85:(event,element,args)=>{return switchAddSongsToPlaylistMode('records')},
  86:(event,element,args)=>{return handlePlaylistSongSearch(element.value)},
  87:(event,element,args)=>{return handleRecordsFilter(element.value)},
  88:(event,element,args)=>{return closeAddSongsModal()},
  89:(event,element,args)=>{return closeAddTrackModal()},
  90:(event,element,args)=>{return handleTrackTitleAutocomplete(element.value)},
  91:(event,element,args)=>{return closeAddTrackModal()},
  92:(event,element,args)=>{return submitAddTrackForm()},
  93:(event,element,args)=>{element.removeAttribute('data-gb-error');element.onerror=null;element.src=fallbackCover},
  94:(event,element,args)=>{return npSeekStart()},
  95:(event,element,args)=>{return npSeekPreview(element)},
  96:(event,element,args)=>{return npSeekEnd()},
  97:(event,element,args)=>{return npSeekCommit()},
  98:(event,element,args)=>{return npVolPreview(element.value)},
  99:(event,element,args)=>{return npVolume(element.value)},
  100:(event,element,args)=>{return npAction('prev')},
  101:(event,element,args)=>{return npAction('toggle')},
  102:(event,element,args)=>{return npAction('next')},
  103:(event,element,args)=>{return npAction('stop')}
};

  for (const eventName of ['click','auxclick','change','input','pointerdown','pointerup','submit','error']) {
    // WebKit synthesizes touch clicks for an HTMLElement listener; a
    // ShadowRoot-only delegate leaves href-less menu items inert on iOS.
    app.on(shell,eventName,event=>{
      for(const element of event.composedPath()) {
        if(element===root)break;
        if(!(element instanceof Element))continue;
        const key=element.getAttribute('data-gb-'+eventName);
        if(key===null)continue;
        const args=[];
        for(let i=0;element.hasAttribute(`data-gb-${key}-${i}`);i++)args.push(element.getAttribute(`data-gb-${key}-${i}`));
        try { Promise.resolve(handlers[key](event,element,args)).catch(app.report); } catch(error){app.report(error);}
        if(event.cancelBubble)break;
      }
    },{capture:true});
  }
  app.cleanups.push(()=>{++viewRequest; ++albumRequest;});
  app.on(root,'keydown',event=>{if(event.key==='Escape'){
    closePlaylistModal();closeAddTrackModal();closeAddToPlaylistModal();closeAddSongsModal();
  }});
  const resize=new ResizeObserver(()=>syncSidebarOverlay());
  resize.observe(host);app.cleanups.push(()=>resize.disconnect());
  try {
    initSidebarState();initSortState();await loadPlaylists();
    app.signal.throwIfAborted();startSyncPolling();
    app.every(npRefresh,2000);await npRefresh();
    await renderFromLocation();app.signal.throwIfAborted();
  } catch(error){app.destroy();throw error;}
  return {update:async (options={})=>{
    app.signal.throwIfAborted();
    if(options.route)route=resolveRoute(options.route);
    await loadPlaylists();app.signal.throwIfAborted();await renderFromLocation();app.signal.throwIfAborted();await npRefresh();app.signal.throwIfAborted();
  },destroy:app.destroy};
}
