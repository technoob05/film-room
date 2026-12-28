const $ = s => document.querySelector(s);
const NAMES = {facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', x: 'X', youtube: 'YouTube'};
const STATE = {posted: 'Published', booked: 'Booked', waiting: 'Waiting to book', problem: 'Failed', uncertain: 'Not sure', manual: 'Finish in TikTok', late: 'Late', submitted: 'Sent, no link yet', hidden: 'Not public'};
const TABS = [['ready', 'Needs your yes'], ['draft', 'Not ready yet'], ['booked', 'Booked'], ['posted', 'Published']];
let own, room, D, tab = 'ready';

function el(tag, text, attrs = {}) {
    const e = document.createElement(tag);
    if (text != null) e.textContent = text;
    for (const [k, v] of Object.entries(attrs)) k === 'class' ? e.className = v : e.setAttribute(k, v);
    return e;
}

const bytes = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const secret = raw => crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);

async function unlock(url, k = own) {
    const r = await fetch(url, {cache: 'no-cache'});
    if (!r.ok) throw Error('The page is being updated. Try again in a minute.');
    const b = new Uint8Array(await r.arrayBuffer());
    return crypto.subtle.decrypt({name: 'AES-GCM', iv: b.slice(0, 12)}, k, b.slice(12));
}

const json = async url => JSON.parse(new TextDecoder().decode(await unlock(url)));
const sent = () => JSON.parse(localStorage.getItem('duyet-sent') || '{}');

function group(r) {
    if (r.free.length) return r.ready ? 'ready' : 'draft';
    return Object.values(r.nets).every(n => n.state === 'posted') ? 'posted' : 'booked';
}

function draw() {
    $('#tabs').replaceChildren(...TABS.map(([k, t]) => {
        const b = el('button', `${t} (${D.rows.filter(r => group(r) === k).length})`, {'aria-pressed': k === tab});
        b.onclick = () => { tab = k; draw(); };
        return b;
    }));
    const rows = D.rows.filter(r => group(r) === tab);
    $('#list').replaceChildren(...rows.map(r => {
        const b = el('button');
        b.append(r.thumb ? el('img', null, {src: r.thumb, alt: '', loading: 'lazy'}) : el('div', null, {class: 'none'}), el('span', r.title));
        const s = sent()[r.sha];
        b.append(el('small', s ? `Sent ${s}` : r.notes.length ? 'You left a note' : (r.free.length ? r.free : Object.keys(r.nets)).map(n => NAMES[n]).join(', ')));
        b.onclick = () => show(r).catch(e => { $('#status').textContent = e.message; });
        return b;
    }));
    if (!rows.length) $('#list').append(el('p', 'Nothing here.', {class: 'mute'}));
}

function send(r, order, words) {
    const body = `${words}\n\nPress the green button to send this to your Mac.\n\n\`\`\`json\n${JSON.stringify({v: 1, slug: r.slug, sha: r.sha, source: r.source, ...order})}\n\`\`\``;
    const title = `${{approve: 'Approve', note: 'Note', drop: 'Put away'}[order.act]}: ${r.title}`;
    const url = `https://github.com/${D.repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
    if (url.length > 7800) return 'This note is too long for one message. Send it in two parts.';
    window.open(url, '_blank', 'noopener');
    localStorage.setItem('duyet-sent', JSON.stringify({...sent(), [r.sha]: new Date().toLocaleTimeString('en-GB', {hour: '2-digit', minute: '2-digit'})}));
    return 'GitHub is open in a new tab. Press the green button there. Your Mac answers under it within about 10 minutes.';
}

function soon() {
    const d = new Date(Date.now() + 7 * 36e5 + 864e5);
    return d.toISOString().slice(0, 10) + 'T12:00';
}

async function show(r) {
    $('#status').textContent = 'Opening…';
    const p = await json(`p/${r.file}.bin`);
    $('#status').textContent = '';
    const view = el('div', null, {class: 'view'}), stage = el('div', null, {class: 'stage'}), side = el('div');
    const shut = el('button', 'Close', {class: 'close'});
    shut.onclick = () => $('#box').close();
    view.append(shut, stage, side);
    let video = null, now = '';

    function look(t) {
        const ids = t && t.media.length ? t.media : Object.keys(p.movies);
        if (now === ids.join()) return;
        now = ids.join();
        video = null;
        stage.replaceChildren();
        const pics = ids.filter(i => p.pics[i]);
        if (pics.length) {
            const s = el('div', null, {class: pics.length > 1 ? 'pics' : ''});
            s.append(...pics.map((i, k) => el('img', null, {src: p.pics[i], alt: `Picture ${k + 1} of ${pics.length}`})));
            stage.append(s);
        }
        for (const i of ids.filter(i => p.movies[i])) {
            const m = p.movies[i], b = el('button', '▶ Play the video', {class: 'main'});
            b.onclick = async () => {
                b.disabled = true;
                b.textContent = 'Loading the video…';
                try {
                    const v = el('video', null, {controls: '', playsinline: ''});
                    v.src = URL.createObjectURL(new Blob([await unlock(m.url, m.key === 'room' ? room : own)], {type: 'video/mp4'}));
                    still.remove();
                    b.replaceWith(v);
                    video = v;
                    v.play().catch(() => {});
                } catch (e) {
                    b.disabled = false;
                    b.textContent = 'Could not load. Try again';
                }
            };
            const still = el('img', null, {src: r.thumb, alt: ''});
            if (r.thumb) stage.append(still);
            stage.append(b);
        }
        if (!stage.children.length) stage.append(el('p', 'This post is text only.', {class: 'mute'}));
    }

    side.append(el('h2', r.title));
    const n = Object.keys(p.pics).length;
    side.append(el('p', Object.keys(p.movies).length ? 'Video post' : n ? `Picture post, ${n} ${n > 1 ? 'pictures, swipe to see them' : 'picture'}. There is no video in it.` : 'Text post', {class: 'mute'}));
    if (r.film) side.append(el('p', `Its film is a separate post: "${r.film.title}", ${r.film.at.slice(0, 16).replace('T', ' ')}.`, {class: 'mute'}));
    const nets = el('ul');
    for (const [n, s] of Object.entries(r.nets)) {
        const li = el('li', `${NAMES[n]}: ${STATE[s.state] || s.state}, ${s.at.slice(0, 16).replace('T', ' ')} `);
        if (s.state === 'posted' && /^https:\/\//.test(s.url)) li.append(el('a', 'Open', {href: s.url, target: '_blank', rel: 'noopener'}));
        nets.append(li);
    }
    if (nets.children.length) side.append(nets);
    const pick = el('div', null, {class: 'row'}), words = el('div');
    function read(t) {
        for (const b of pick.children) b.setAttribute('aria-pressed', b.dataset.n === t.net);
        words.replaceChildren(...(t.account ? [el('p', `Goes to: ${t.account}`, {class: 'mute'})] : []), ...t.text.map(x => el('pre', x)));
        look(t);
    }
    for (const t of p.targets) {
        const b = el('button', NAMES[t.net], {'data-n': t.net});
        b.onclick = () => read(t);
        pick.append(b);
    }
    side.append(pick, words);
    p.targets.length ? read(p.targets[0]) : look();
    if (p.sources) {
        const d = el('details');
        d.append(el('summary', 'Where the facts come from'), el('pre', p.sources));
        side.append(d);
    }

    if (r.free.length) {
        const box = el('div', null, {class: 'panel'});
        box.append(el('h3', 'Book this post'));
        if (!r.ready) box.append(el('p', 'Not ready: the words or the sources still need work. You can leave a note below.', {class: 'bad'}));
        else {
            const ticks = r.free.map(n => {
                const l = el('label', null, {class: 'tick'}), c = el('input', null, {type: 'checkbox', value: n});
                c.checked = true;
                l.append(c, NAMES[n]);
                box.append(l);
                return c;
            });
            const l = el('label', 'Time in Vietnam'), at = el('input', null, {type: 'datetime-local', value: soon()});
            l.append(at);
            const yes = el('button', 'Approve and book', {class: 'main'}), out = el('p', '', {role: 'status'});
            yes.onclick = () => {
                const networks = ticks.filter(c => c.checked).map(c => c.value), when = new Date(at.value + ':00+07:00');
                if (!networks.length) return out.textContent = 'Choose at least one place.';
                if (!(when > Date.now() + 60 * 6e4)) return out.textContent = 'Choose a time at least one hour from now, so it reaches the sender in time.';
                const targets = Object.fromEntries(networks.filter(n => D.pins[n]).map(n => [n, D.pins[n]]));
                out.textContent = send(r, {act: 'approve', networks, at: at.value, targets}, `I approve this version for ${networks.map(n => NAMES[n]).join(', ')} at ${at.value.replace('T', ' ')}, Vietnam time.`);
            };
            box.append(l, yes, out);
        }
        side.append(box);
    }

    const box = el('div', null, {class: 'panel'});
    box.append(el('h3', 'Tell me what to change'));
    for (const n of r.notes) box.append(el('p', `${n.at.slice(5, 16).replace('T', ' ')}${n.second != null ? `, at ${n.second}s` : ''}: ${n.note || (n.act === 'drop' ? 'Put away' : '')}`, {class: 'mute'}));
    const l = el('label', 'Your note'), note = el('textarea', null, {maxlength: 900}), out = el('p', '', {role: 'status'});
    l.append(note);
    const row = el('div', null, {class: 'row'}), time = el('button', 'Add the video time'), go = el('button', 'Send note');
    time.onclick = () => {
        if (!video) return out.textContent = 'Play the video first, then pause where something is wrong.';
        const s = Math.floor(video.currentTime);
        note.value += `${note.value && !note.value.endsWith('\n') ? '\n' : ''}[${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}] `;
        note.focus();
    };
    go.onclick = () => { out.textContent = note.value.trim() ? send(r, {act: 'note', note: note.value.trim()}, 'My note on this post.') : 'Write something first.'; };
    row.append(time, go);
    if (r.free.length) {
        const drop = el('button', 'Put away');
        drop.onclick = () => { out.textContent = send(r, {act: 'drop', note: note.value.trim()}, 'I do not want to post this version.'); };
        row.append(drop);
    }
    box.append(l, row, out);
    if (!r.free.length && Object.values(r.nets).some(n => n.state !== 'posted')) box.append(el('p', 'A note does not stop a booked post. To stop it, tell Claude.', {class: 'mute'}));
    side.append(box);
    $('#box').replaceChildren(view);
    $('#box').showModal();
}

$('#box').addEventListener('close', () => { $('#box').replaceChildren(); draw(); });

(async () => {
    const k = location.hash.slice(1) || localStorage.getItem('duyet-key');
    if (location.hash) history.replaceState(null, '', location.pathname);
    if (!k) return $('#status').textContent = 'This page is private. Open it with your own link, kept in your private GitHub repo.';
    try {
        own = await secret(bytes(k));
        D = await json('i.bin');
        room = await secret(bytes(D.room));
        localStorage.setItem('duyet-key', k);
        $('#status').textContent = `Updated ${D.now.slice(0, 16).replace('T', ' ')}, Vietnam time`;
        draw();
    } catch (e) {
        $('#status').textContent = e.name === 'OperationError' || e.name === 'InvalidCharacterError' || e.name === 'DataError' ? 'This link is not right. Use the newest one.' : e.message;
    }
})();
