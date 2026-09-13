export function initCatalog() {
  const form = document.querySelector('[data-catalog]');
  if (!form) return;
  const cards = [...document.querySelectorAll('.project-card')];
  const search = form.elements.q, category = form.elements.category, visibility = form.elements.visibility;
  function readURL() {
    const params = new URLSearchParams(location.search);
    search.value = (params.get('q') || '').slice(0, 100);
    for (const select of [category, visibility]) {
      const value = params.get(select.name) || 'all';
      select.value = [...select.options].some(option => option.value === value) ? value : 'all';
    }
  }
  function filter(updateURL = true) {
    const q = search.value.trim().toLowerCase();
    let count = 0;
    cards.forEach(card => {
      const matches = (!q || card.dataset.search.includes(q)) && (category.value === 'all' || card.dataset.category === category.value)
        && (visibility.value === 'all' || card.dataset.visibility === visibility.value);
      card.hidden = !matches;
      if (matches) count++;
    });
    document.querySelector('#catalog-result').textContent = `顯示 ${count} ／ ${cards.length} 組作品`;
    document.querySelector('.catalog-empty').hidden = count > 0;
    if (updateURL) {
      const url = new URL(location.href);
      url.search = '';
      if (q) url.searchParams.set('q', search.value.trim());
      if (category.value !== 'all') url.searchParams.set('category', category.value);
      if (visibility.value !== 'all') url.searchParams.set('visibility', visibility.value);
      history.replaceState(null, '', url);
    }
  }
  readURL(); filter(false);
  form.addEventListener('submit', event => { event.preventDefault(); filter(); });
  form.addEventListener('input', () => filter());
  form.addEventListener('change', () => filter());
  form.addEventListener('reset', event => {
    event.preventDefault();
    search.value = ''; category.value = 'all'; visibility.value = 'all';
    filter();
  });
  document.querySelector('[data-clear-filters]').addEventListener('click', () => { form.reset(); search.focus(); });
  addEventListener('popstate', () => { readURL(); filter(false); });
}
