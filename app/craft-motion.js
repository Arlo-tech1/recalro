(function () {
  'use strict';
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  let active = null, frame = 0;
  document.addEventListener('pointermove', event => {
    if (reduced.matches || !fine.matches) return;
    const card = event.target.closest('.subject-card, .mk-feature');
    if (active && active !== card) { active.style.removeProperty('--tilt-x'); active.style.removeProperty('--tilt-y'); }
    active = card;
    if (!card || frame) return;
    const x = event.clientX, y = event.clientY;
    frame = requestAnimationFrame(() => {
      frame = 0; if (!card.isConnected || active !== card) return;
      const r = card.getBoundingClientRect();
      card.style.setProperty('--tilt-x', `${((.5 - (y-r.top)/r.height)*3).toFixed(2)}deg`);
      card.style.setProperty('--tilt-y', `${(((x-r.left)/r.width - .5)*3).toFixed(2)}deg`);
    });
  }, { passive:true });
  document.addEventListener('pointerout', event => {
    if (active && !active.contains(event.relatedTarget)) { active.style.removeProperty('--tilt-x'); active.style.removeProperty('--tilt-y'); active = null; }
  });
  document.addEventListener('input', event => {
    const input = event.target;
    if (reduced.matches || !input.matches?.('input[type=search]') || input.value) return;
    input.classList.remove('recalro-input-clear'); void input.offsetWidth; input.classList.add('recalro-input-clear');
  });
  const observe = new MutationObserver(records => {
    if (reduced.matches) return;
    records.forEach(record => record.addedNodes.forEach(node => {
      if (node.nodeType !== 1) return;
      node.querySelectorAll?.('.stat-value, .dash-stat-value').forEach(item => item.classList.add('recalro-pop'));
    }));
    records.forEach(record => {
      const target = record.target.nodeType === 1 ? record.target : record.target.parentElement;
      if (!target?.matches?.('.sw-next-label, [data-voice-status], [data-paper-status]')) return;
      target.classList.remove('recalro-state-swap'); void target.offsetWidth; target.classList.add('recalro-state-swap');
    });
  });
  observe.observe(document.body, { childList:true, subtree:true });
})();
