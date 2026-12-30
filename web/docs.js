for (const p of document.querySelectorAll('.code')) {
  p.textContent = p.textContent.replaceAll('{site}', location.origin); const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Copy';
  b.onclick = async () => { await navigator.clipboard.writeText(p.textContent); b.textContent = 'Copied'; setTimeout(() => (b.textContent = 'Copy'), 1600); }; p.parentElement.append(b);
}
const links = [...document.querySelectorAll('.toc a')], parts = links.map((a) => document.querySelector(a.hash));
const mark = () => { let k = 0; parts.forEach((p, i) => { if (p.getBoundingClientRect().top < innerHeight * 0.35) k = i; }); links.forEach((a, i) => (i === k ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'))); };
addEventListener('scroll', mark, { passive: true }); mark();
