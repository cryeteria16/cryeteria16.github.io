// The colour and the small picture of a Vault folder (26 Dec 2026): the sheet to choose them. Drawn in the list by lair.js.
//   choose(item, { openSheet, closeSheet, esc, icon, art, postJSON, showToast, after, COLOURS, ICONS })
const NAME = { '': 'Yellow', red: 'Red', orange: 'Orange', green: 'Green', teal: 'Teal', blue: 'Blue', violet: 'Violet', pink: 'Pink', grey: 'Grey' };
export function choose(item, D) {
  let c = item.look?.c || ''; let i = item.look?.i || '';
  const body = D.openSheet(item.name, `<div class="fl-sheet"><div class="drive list fl-show"></div><div class="fl-cols" role="radiogroup" aria-label="Colour">${['', ...D.COLOURS].map((x) => `<button type="button" role="radio" data-c="${x}" class="fl-${x || 'plain'}" aria-label="${NAME[x]}" title="${NAME[x]}"><i></i></button>`).join('')}</div>
    <div class="fl-ics" role="radiogroup" aria-label="Picture"><button type="button" role="radio" data-i="" aria-label="No picture">None</button>${D.ICONS.map((x) => `<button type="button" role="radio" data-i="${x}" aria-label="${x}">${D.icon(x)}</button>`).join('')}</div>
    <button type="button" class="btn btn-primary" data-ok>Keep it</button></div>`);
  const paint = () => {
    body.querySelector('.fl-show').innerHTML = `<div class="item"><div class="item-main">${D.art({ look: { c, i } })}<span class="item-text"><span class="item-name">${D.esc(item.name)}</span></span></div></div>`;
    body.querySelectorAll('[data-c]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.c === c))); body.querySelectorAll('[data-i]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.i === i)));
  };
  body.querySelector('.fl-sheet').addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c !== undefined) { c = b.dataset.c; paint(); } else if (b.dataset.i !== undefined) { i = b.dataset.i; paint(); }
    else { b.disabled = true; try { await D.postJSON('/api/drive/look', { path: item.path, colour: c, icon: i }); D.closeSheet(); D.after(); } catch (err) { b.disabled = false; D.showToast(err.message, 'error'); } }
  });
  paint();
}
