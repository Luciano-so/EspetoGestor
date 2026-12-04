/**
 * Esconde o selo "Made in Bolt" que a hospedagem injeta na página.
 * Ele vive dentro de um Shadow DOM, então o CSS da aplicação não alcança: escondemos o elemento hospedeiro.
 */
const isBadge = (root: ShadowRoot) => !!root.querySelector('.badge-container, a[href*="bolt.new"]');

function hide(host: Element) {
  (host as HTMLElement).style.setProperty('display', 'none', 'important');
}

function scan(): void {
  document.querySelectorAll('*').forEach((el) => {
    if (el.shadowRoot && isBadge(el.shadowRoot)) hide(el);
  });
}

export function hideHostBadge(): void {
  // Raízes fechadas não aparecem em el.shadowRoot: acompanhamos a criação delas
  const original = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function patched(this: Element, init: ShadowRootInit) {
    const root = original.call(this, init);
    const check = () => { if (isBadge(root)) hide(this); };
    new MutationObserver(check).observe(root, { childList: true, subtree: true });
    window.setTimeout(check, 0);
    return root;
  };

  scan();
  new MutationObserver(scan).observe(document.documentElement, { childList: true, subtree: true });
}
