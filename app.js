/* First mazes: drag the traveler along the path to its goal.
   Every maze is a tree of points a few units apart. The traveler is always at one of those points,
   so it can't leave the path or cross a wall, and the trail is the way back to the start. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const svg = $('maze'), after = $('after'), menu = $('menu');
  const LONG = 1000, SHORT = 700, STEP = 4, TRAIL = '#2468d8';

  // --- What the device remembers ---
  const KEY = 'first-mazes';
  const saved = (() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (error) { return {}; } })();
  const done = new Set(Array.isArray(saved.done) ? saved.done : []);   // by traveler, so the order can change
  let sound = saved.sound !== false;
  let index = Math.max(0, MAZES.findIndex(m => m.from === saved.at));
  // `made` holds maps from when Map Maze was part of this app. Map Maze picks them up, so they are kept.
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ at: MAZES[index].from, done: [...done], sound, made: saved.made })); } catch (error) {} };

  // --- From a maze's corner points to a tree of close points ---
  function line(points, square) {
    const out = [];
    // Every corner is kept exactly, so a dead end that leaves from one lines up with the walls.
    const add = (x, y, corner) => { const q = out[out.length - 1], d = q ? Math.hypot(x - q[0], y - q[1]) : STEP; if (d >= STEP || (corner && d > 0)) out.push([x, y]); };
    for (let i = 0; i < points.length - 1; i += 1) {
      const b = points[i], c = points[i + 1];
      const a = points[i - 1] || [2 * b[0] - c[0], 2 * b[1] - c[1]], d = points[i + 2] || [2 * c[0] - b[0], 2 * c[1] - b[1]];
      for (let k = 0; k <= 200; k += 1) {
        const t = k / 200;
        const at = n => square ? b[n] + (c[n] - b[n]) * t
          : .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t * t * t);
        add(at(0), at(1), k === 200);
      }
    }
    return out;
  }
  function build(m) {
    // Narrow corridors get smaller pictures, so a goal never covers the path beside it.
    const size = Math.min(116, m.width * 1.21), goalSize = Math.min(158, m.width * 1.65);
    const nodes = [], lines = [];
    const grow = (points, parent) => {
      const own = parent === null ? [] : [parent];
      for (const [x, y] of points) {
        const up = own.length ? own[own.length - 1] : null;
        nodes.push({ x, y, up, next: [], far: up === null ? 0 : nodes[up].far + Math.hypot(x - nodes[up].x, y - nodes[up].y) });
        if (up !== null) nodes[up].next.push(nodes.length - 1);
        own.push(nodes.length - 1);
      }
      lines.push(own);
      return own;
    };
    const main = grow(line(m.path, m.square), null);
    for (const fork of m.forks || []) {
      const [fx, fy] = m.path[fork.at];
      const root = main.reduce((best, i) => Math.hypot(nodes[i].x - fx, nodes[i].y - fy) < Math.hypot(nodes[best].x - fx, nodes[best].y - fy) ? i : best);
      grow(line([[nodes[root].x, nodes[root].y], ...fork.path], m.square).slice(1), root);
    }
    const goal = main[main.length - 1];
    // The traveler stops beside the goal, not on top of it.
    const finish = main.find(i => nodes[goal].far - nodes[i].far <= (size + goalSize) / 2 - 22);
    return { nodes, lines, goal, finish, size, goalSize };
  }

  // --- Drawing ---
  let maze, tree, tall, at, shown, solved, touched, moving = 0;
  const place = n => tall ? [n.y, n.x] : [n.x, n.y];
  const route = list => list.map((i, k) => (k ? 'L' : 'M') + place(tree.nodes[i]).map(v => v.toFixed(1)).join(' ')).join('');
  const picture = (id, kind, size) => `<g id="${id}"><g class="turn"><g class="life"><g transform="scale(${size / 100}) translate(-50 -50)">${ART[kind].draw}</g></g></g></g>`;
  const life = id => svg.querySelector(`#${id} .life`);

  function draw() {
    tall = innerHeight > innerWidth;
    svg.setAttribute('viewBox', tall ? `0 0 ${SHORT} ${LONG}` : `0 0 ${LONG} ${SHORT}`);
    const stroke = (color, width) => tree.lines.map(list =>
      `<path d="${route(list)}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`).join('');
    svg.innerHTML = stroke(maze.edge, maze.width + 14) + stroke(maze.floor, maze.width)
      + `<path id="trail" fill="none" stroke="${TRAIL}" stroke-width="${Math.round(maze.width * .17)}" stroke-linecap="round" stroke-linejoin="round"/>`
      + picture('goal', maze.to, tree.goalSize) + picture('traveler', maze.from, tree.size);
    svg.querySelector('#goal').setAttribute('transform', `translate(${place(tree.nodes[tree.goal])})`);
    if (!touched) life('traveler').classList.add('breathe');
    show();
  }
  const back = i => { const list = []; for (let n = i; n !== null; n = tree.nodes[n].up) list.push(n); return list; };
  function show() {
    svg.querySelector('#traveler').setAttribute('transform', `translate(${place(tree.nodes[shown])})`);
    const been = back(shown).reverse();
    svg.querySelector('#trail').setAttribute('d', been.length > 1 ? route(been) : '');
  }

  // The points between two places, walking the path.
  function walk(from, to) {
    const a = back(from), b = back(to);
    while (a.length > 1 && b.length > 1 && a[a.length - 2] === b[b.length - 2]) { a.pop(); b.pop(); }
    return [...a, ...b.reverse().slice(1)];
  }
  function glide() {
    const steps = walk(shown, at);
    if (steps.length < 2) { moving = 0; if (solved) celebrate(); return; }
    const to = steps[Math.min(steps.length - 1, Math.max(3, Math.ceil(steps.length * .3)))];
    if (ART[maze.from].side) {
      const dx = place(tree.nodes[to])[0] - place(tree.nodes[shown])[0];
      if (Math.abs(dx) > 5) svg.querySelector('#traveler .turn').setAttribute('transform', dx < 0 ? 'scale(-1 1)' : '');
    }
    shown = to;
    show();
    moving = requestAnimationFrame(glide);
  }
  function go(to) {
    if (solved || to === at) return;
    at = to;
    if (tree.nodes[tree.finish].far - tree.nodes[at].far < 24 && walk(at, tree.finish).length < 12) { at = tree.finish; solved = true; }
    if (!moving) moving = requestAnimationFrame(glide);
  }

  // --- Following a finger ---
  // Look along the path, near the traveler, for the point closest to the finger. The way there has to be
  // about as short as the straight line, so a finger that crosses a wall leaves the traveler waiting.
  function follow(x, y) {
    const { nodes } = tree, start = nodes[at];
    let best = at, close = Math.hypot(start.x - x, start.y - y);
    const seen = new Set([at]), queue = [[at, 0]];
    for (let q = 0; q < queue.length; q += 1) {
      const [i, gone] = queue[q], n = nodes[i];
      const off = Math.hypot(n.x - x, n.y - y);
      if (off < close && off < maze.width * .8 && gone <= Math.hypot(n.x - start.x, n.y - start.y) * (gone < 170 ? 1.5 : 1.1) + 24) { best = i; close = off; }
      if (gone > 320) continue;
      for (const j of n.up === null ? n.next : [n.up, ...n.next]) {
        if (!seen.has(j)) { seen.add(j); queue.push([j, gone + Math.hypot(nodes[j].x - n.x, nodes[j].y - n.y)]); }
      }
    }
    go(best);
  }
  function through(x, y, matrix) { const point = svg.createSVGPoint(); point.x = x; point.y = y; return point.matrixTransform(matrix); }
  function sheet(event) {
    const point = through(event.clientX, event.clientY, svg.getScreenCTM().inverse());
    return tall ? [point.y, point.x] : [point.x, point.y];
  }
  let finger = null, last = null;
  const down = event => {
    event.preventDefault();
    if (finger !== null || solved) return;
    const [x, y] = sheet(event), n = tree.nodes[at];
    if (Math.hypot(n.x - x, n.y - y) > 120) { play('traveler', 'wiggle'); return; }   // "Here I am"
    finger = event.pointerId; last = [x, y]; touched = true;
    life('traveler').classList.remove('breathe');
    svg.classList.add('held');
    if (window.PointerEvent) try { svg.setPointerCapture(finger); } catch (error) {}
  };
  const move = event => {
    if (event.pointerId !== finger) return;
    const [x, y] = sheet(event), [px, py] = last;
    const steps = Math.ceil(Math.hypot(x - px, y - py) / 20);
    for (let k = 1; k <= steps; k += 1) follow(px + (x - px) * k / steps, py + (y - py) * k / steps);
    last = [x, y];
  };
  const letGo = event => { if (event.pointerId === finger) { finger = null; svg.classList.remove('held'); } };
  if (window.PointerEvent) {
    svg.addEventListener('pointerdown', down);
    svg.addEventListener('pointermove', move);
    for (const kind of ['pointerup', 'pointercancel', 'lostpointercapture']) svg.addEventListener(kind, letGo);
  } else {   // iPads before iPadOS 13
    const each = act => event => { event.preventDefault(); for (const t of Array.from(event.changedTouches)) act({ pointerId: t.identifier, clientX: t.clientX, clientY: t.clientY, preventDefault() {} }); };
    svg.addEventListener('touchstart', each(down), { passive: false });
    svg.addEventListener('touchmove', each(move), { passive: false });
    svg.addEventListener('touchend', each(letGo)); svg.addEventListener('touchcancel', each(letGo));
  }
  svg.addEventListener('keydown', event => {
    const move = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[event.key];
    if (!move) return;
    event.preventDefault(); touched = true; life('traveler').classList.remove('breathe');
    const n = tree.nodes[at], [dx, dy] = tall ? [move[1], move[0]] : move;
    follow(n.x + dx * 44, n.y + dy * 44);
  });
  for (const kind of ['gesturestart', 'contextmenu', 'dblclick']) document.addEventListener(kind, event => event.preventDefault());

  function play(id, name) {
    const g = life(id);
    g.classList.remove('wiggle', 'hop'); void g.getBoundingClientRect(); g.classList.add(name);
  }

  // --- The end of a maze ---
  function celebrate() {
    if (!after.hidden) return;
    finger = null; svg.classList.remove('held');
    done.add(maze.from); save();
    play('traveler', 'hop'); play('goal', 'hop'); ding();
    $('words').hidden = true; after.hidden = false;
  }
  // Two soft bell notes, made here. iPads allow sound only after a finger lifts, so an early one waits for that.
  let audio = null, waiting = 0;
  function wake() {
    try { audio = audio || new (window.AudioContext || window.webkitAudioContext)(); } catch (error) { return; }
    Promise.resolve(audio.resume()).then(() => { if (waiting && Date.now() - waiting < 3000) { waiting = 0; ding(); } }).catch(() => {});
  }
  for (const kind of ['pointerup', 'touchend', 'keydown']) document.addEventListener(kind, () => { if (sound && (!audio || audio.state !== 'running')) wake(); });
  function ding() {
    if (!sound) return;
    if (!audio || audio.state !== 'running') { waiting = Date.now(); return; }
    [[783.99, 0], [1046.5, .18]].forEach(([note, wait]) => [[1, .16], [2, .04], [3, .015]].forEach(([times, loud]) => {
      const tone = audio.createOscillator(), level = audio.createGain(), t = audio.currentTime + wait;
      tone.frequency.value = note * times;
      level.gain.setValueAtTime(0, t); level.gain.linearRampToValueAtTime(loud, t + .012); level.gain.exponentialRampToValueAtTime(.0001, t + 1.3 / times);
      tone.connect(level).connect(audio.destination); tone.start(t); tone.stop(t + 1.4);
    }));
  }

  // --- Moving between mazes ---
  function openMaze(i) {
    index = i; maze = MAZES[i]; tree = build(maze);
    cancelAnimationFrame(moving); moving = 0;
    at = shown = 0; solved = touched = false; finger = null; waiting = 0;
    after.hidden = true; $('words').hidden = false; menu.hidden = true; $('play').inert = false;
    const root = document.documentElement.style;
    root.setProperty('--ground', maze.ground); root.setProperty('--trail', TRAIL);
    const [cr, cg, cb] = [1, 3, 5].map(k => parseInt(maze.ground.slice(k, k + 2), 16));
    root.setProperty('--ink', cr * .3 + cg * .59 + cb * .11 < 128 ? '#ffffff' : '#33302e');
    document.querySelector('meta[name="theme-color"]').content = maze.ground;
    const words = `Help the ${ART[maze.from].name} get to the ${ART[maze.to].name}.`;
    $('words').textContent = words;
    svg.setAttribute('aria-label', words + ' Drag along the path, or use the arrow keys.');
    draw(); save();
  }
  function openMenu() {
    menu.innerHTML = MAZES.map((m, i) => {
      const small = kind => `<svg viewBox="0 0 100 100" aria-hidden="true">${ART[kind].draw}</svg>`;
      const yes = done.has(m.from);
      return `<button type="button" data-maze="${i}" class="${yes ? 'done' : ''}" style="background:${m.ground}" aria-label="Maze ${i + 1}: ${ART[m.from].name} to ${ART[m.to].name}${yes ? ', done' : ''}">${small(m.from)}${yes ? small(m.to) : ''}</button>`;
    }).join('');
    menu.hidden = false; $('play').inert = true;
    const tile = menu.children[index];
    menu.scrollTop = tile.offsetTop - (menu.clientHeight - tile.offsetHeight) / 2;   // open at the maze she is on
    tile.focus({ preventScroll: true });
  }
  menu.addEventListener('click', event => { const tile = event.target.closest('[data-maze]'); if (tile) openMaze(+tile.dataset.maze); });
  menu.addEventListener('keydown', event => { if (event.key === 'Escape') { menu.hidden = true; $('play').inert = false; } });
  $('menu-button').addEventListener('click', openMenu);
  $('again').addEventListener('click', () => openMaze(index));
  $('next').addEventListener('click', () => index === MAZES.length - 1 ? openMenu() : openMaze(index + 1));
  const showSound = () => $('sound').setAttribute('aria-pressed', sound);
  $('sound').addEventListener('click', () => { sound = !sound; showSound(); save(); if (sound) { waiting = Date.now(); wake(); } });
  addEventListener('resize', draw);

  showSound();
  openMaze(index);

  // Keep a copy on the device, so the app opens with no internet.
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

  // For the browser test.
  window.__mazes = {
    open: openMaze, build, state: () => ({ index, at, shown, solved, tall, finish: tree.finish, moving: !!moving, after: !after.hidden, menu: !menu.hidden, done: done.size }),
    screen: i => { const [x, y] = place(tree.nodes[i]), p = through(x, y, svg.getScreenCTM()); return [p.x, p.y]; },
    main: () => tree.lines[0], forks: () => tree.lines.slice(1), nodes: () => tree.nodes,
  };
})();
