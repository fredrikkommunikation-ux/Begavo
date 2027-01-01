(() => {
  const root = document.querySelector('#categories[data-design="premium-gold-v1"]');
  if (!root || root.dataset.ready) return;
  root.dataset.ready = '1';
  const groups = [...root.querySelectorAll('.category-group')];
  for (const group of groups) {
    const trigger = group.querySelector('.category-card-trigger');
    const items = group.querySelector('.category-buttons');
    const more = group.querySelector('.market-more');
    const extra = [...group.querySelectorAll('[data-market-extra]')];
    const setOpen = open => {
      trigger.setAttribute('aria-expanded', String(open));
      items.hidden = !open;
      group.classList.toggle('is-expanded', open);
    };
    const setMore = open => {
      if (!more) return;
      more.setAttribute('aria-expanded', String(open));
      for (const item of extra) item.hidden = !open;
      more.querySelector('.market-more-show').hidden = open;
      more.querySelector('.market-more-hide').hidden = !open;
    };
    trigger.addEventListener('click', () => setOpen(trigger.getAttribute('aria-expanded') !== 'true'));
    if (more) more.addEventListener('click', () => setMore(more.getAttribute('aria-expanded') !== 'true'));
    const revealActive = () => {
      const active = group.querySelector('.cat.active');
      if (!active) return;
      setOpen(true);
      if (active.hasAttribute('data-market-extra')) setMore(true);
    };
    revealActive();
    window.addEventListener('popstate', revealActive);
    new MutationObserver(revealActive).observe(items, {subtree:true,attributes:true,attributeFilter:['class']});
  }
})();
