(() => {
  'use strict';
  const $ = (selector, root = document) => root.querySelector(selector);
  $('#year').textContent = new Date().getFullYear();

  const menuButton = $('#menuToggle');
  const menu = $('#mobileNav');
  menuButton.addEventListener('click', () => {
    const expanded = menuButton.getAttribute('aria-expanded') === 'true';
    menuButton.setAttribute('aria-expanded', String(!expanded));
    menu.hidden = expanded;
  });
  menu.querySelectorAll('a').forEach(link => link.addEventListener('click', () => {
    menu.hidden = true; menuButton.setAttribute('aria-expanded', 'false');
  }));

  const observer = 'IntersectionObserver' in window
    ? new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
    }), { threshold: .08 }) : null;
  function reveal() { document.querySelectorAll('.reveal:not(.visible)').forEach(el => observer ? observer.observe(el) : el.classList.add('visible')); }
  reveal();

  const grid = $('#projectGrid');
  const filters = $('#filters');
  let portfolio = [];
  const escape = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function matches(p, filter) {
    if (filter === 'all') return true;
    const terms = [p.type, ...p.stack].join(' ').toLowerCase();
    if (filter === 'SaaS') return /saas|web|productivity/.test(terms);
    if (filter === 'CAD') return /cad|3d/.test(terms);
    return terms.includes(filter.toLowerCase());
  }
  function renderProjects(filter = 'all') {
    const matchesFilter = portfolio.filter(p => matches(p, filter));
    grid.innerHTML = matchesFilter.length ? matchesFilter.map(p => `
      <article class="project-card reveal">
        <div class="project-art ${escape(p.accent)}"><span class="project-status">${escape(p.status)}</span><div class="project-art-title">${escape(p.title)}</div><span class="project-index">ITENAI / ${escape(p.number)}</span></div>
        <div class="project-body"><span class="project-type">${escape(p.type)}</span><h3>${escape(p.title)}</h3><p>${escape(p.description)}</p><div class="tag-row">${p.stack.map(tag => `<span class="tag">${escape(tag)}</span>`).join('')}</div></div>
      </article>`).join('') : '<p class="loading-text">У цій категорії поки немає проєктів.</p>';
    reveal();
  }
  async function loadProjects() {
    try {
      const response = await fetch('/api/projects', { headers: { Accept: 'application/json' } });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      portfolio = await response.json();
      renderProjects();
    } catch {
      grid.innerHTML = '<p class="loading-text">Не вдалося завантажити портфоліо. Перевірте, чи запущено Python-сервер.</p>';
    }
  }
  filters.addEventListener('click', e => {
    const button = e.target.closest('button[data-filter]');
    if (!button) return;
    filters.querySelectorAll('button').forEach(el => { el.classList.toggle('active', el === button); el.setAttribute('aria-pressed', String(el === button)); });
    renderProjects(button.dataset.filter);
  });
  loadProjects();

  const form = $('#contactForm');
  const status = $('#formStatus');
  form.addEventListener('submit', async event => {
    event.preventDefault();
    status.textContent = ''; status.classList.remove('error');
    if (!form.reportValidity()) return;
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true; btn.style.opacity = '.65';
    const data = Object.fromEntries(new FormData(form));
    data.consent = form.elements.consent.checked;
    try {
      const response = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
      });
      const result = await response.json();
      if (!response.ok) throw new Error(typeof result.detail === 'string' ? result.detail : 'Не вдалося відправити заявку');
      status.textContent = result.message || 'Заявку надіслано!'; form.reset();
    } catch (error) {
      status.classList.add('error');
      status.textContent = `${error.message}. Можете написати на schoolitenai@gmail.com`;
    } finally { btn.disabled = false; btn.style.opacity = ''; }
  });
})();
