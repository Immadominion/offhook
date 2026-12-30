// The call button for a business's own website: <script src="…/ring.js" data-line="…"></script>
(() => {
  const s = document.currentScript, line = s?.dataset.line; if (!line || document.getElementById('offhook-ring')) return; const home = new URL(s.src).origin, b = document.createElement('button');
  b.id = 'offhook-ring'; b.type = 'button'; b.textContent = s.dataset.text || 'Call us';
  b.style.cssText = `all:initial;position:fixed;z-index:2147483000;${s.dataset.side === 'left' ? 'left' : 'right'}:20px;bottom:20px;box-sizing:border-box;min-height:56px;padding:17px 26px;border-radius:99px;background:${/^#[0-9a-f]{3,8}$/i.test(s.dataset.color || '') ? s.dataset.color : '#000'};color:#fff;font:600 18px/22px system-ui,sans-serif;cursor:pointer`;
  b.onfocus = () => (b.style.outline = b.matches(':focus-visible') ? '3px solid #4a7dff' : 'none'); b.onblur = () => (b.style.outline = 'none');
  b.onclick = () => { const w = window.open(`${home}/line/${encodeURIComponent(line)}`, 'offhook-call', 'popup,width=460,height=760'); if (!w) location.href = `${home}/line/${encodeURIComponent(line)}`; };
  const put = () => document.body.append(b); document.body ? put() : addEventListener('DOMContentLoaded', put);
})();
