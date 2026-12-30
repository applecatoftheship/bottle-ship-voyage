// BGM：場面に合わせて曲を替える。ゲーム本体（game.js）からは、状態を見せてもらう（window.BV）のと、
// 短い曲の合図（window.__bgm.cue）を受けるだけ。調整したい数字は、すべて下の SONGS と TUNE にある。
(() => {
  const FILES = {"title": "title.0f8a380d.mp3", "sail": "sail.bb4c5d9c.mp3", "pirate": "pirate.4c45087b.mp3", "kraken": "kraken.0b34b027.mp3", "ghost": "ghost.19a248d1.mp3", "peril": "peril.e8498650.mp3", "star": "star.fd7ae80e.mp3", "rescue": "rescue.5f1e778e.mp3", "port_faro": "port_faro.f0f670f5.mp3", "port_marina": "port_marina.2c6dcece.mp3", "port_minato": "port_minato.a75c6b74.mp3", "port_brygge": "port_brygge.d7774a78.mp3", "port_kaap": "port_kaap.4f30cf85.mp3", "port_mina": "port_mina.d311efd1.mp3", "port_harbor": "port_harbor.c063d265.mp3"};
  // vol：曲の大きさ／from：鳴らし始める秒（静かな出だしを飛ばす）／loop：つないで繰り返す／rest：鳴り終わってから次までの休み（秒の幅）
  const SONGS = {
    title: { rest: [10, 18] },
    sail: { rest: [70, 120], first: 6 }, // 航海中は、ときどき 1 曲。間は波と風だけ
    pirate: { vol: 1.25, rest: [12, 25], first: 1 }, // 海賊旗を掲げている間は、航海の曲の代わり
    port: { rest: [5, 9] },
    kraken: { vol: 1.2, from: 19, loop: true }, // 出来事は 18 秒ほどなので、盛り上がる所から
    ghost: { vol: 1.6, from: 4, loop: true },
    peril: { vol: 1.3, from: 15, loop: true }, // 海蛇・渦潮
    star: { vol: 1.2, once: true },
    rescue: { vol: 1.2, once: true },
  };
  const TUNE = {
    volume: 0.95, // BGM 全体の大きさ
    fishing: 0.5, // 釣り（合図の音を聞き分ける遊び）の間は控えめに
    menu: 0.6, // 一時停止・帳面・海図を開いている間
    fadeIn: 0.8,
    fadeOut: 1.6,
    join: 2.5, // 繰り返しのつなぎ目を重ねる長さ
    whirl: [105, 135], // 渦潮：この距離で始まり、この距離で終わる
    ghost: [175, 260], // 幽霊船
    keep: 3, // 広げた曲を持っておく数（端末の記憶を使いすぎないため）
  };
  const EVENTS = ["kraken", "ghost", "peril", "star", "rescue"];
  const base = (document.currentScript ? document.currentScript.src : location.href).replace(/[^/]*$/, "");
  const url = (k) => base + "bgm/" + FILES[k];
  const raw = {}, // 読んだままのファイル（小さい）
    bufs = new Map(); // 鳴らせる形に広げた曲（大きいので数を絞る）
  const cfg = (k) => SONGS[k] || (k && k.startsWith("port_") ? SONGS.port : {});
  const read = (k) => (raw[k] = raw[k] || fetch(url(k)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).catch((e) => ((raw[k] = null), Promise.reject(e))));
  const load = async (ac, k) => {
    if (bufs.has(k)) {
      const b = bufs.get(k);
      bufs.delete(k);
      bufs.set(k, b);
      return b;
    }
    const ab = await read(k);
    const b = await new Promise((ok, ng) => ac.decodeAudioData(ab.slice(0), ok, ng));
    if (!EVENTS.includes(k)) raw[k] = null; // 出来事の曲だけは、すぐ鳴らせるように持っておく
    bufs.set(k, b);
    while (bufs.size > TUNE.keep) bufs.delete(bufs.keys().next().value);
    return b;
  };

  let out = null,
    cur = null, // 鳴っている曲 { k, g, srcs, end }
    want = null,
    wantAt = 0,
    ticket = 0,
    nextAt = 0, // 次に鳴らしてよい時刻（休みの終わり）
    cueK = null,
    cueEnd = 0,
    near = "",
    lastPort = "",
    prefetched = false,
    level = -1;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const dist = (o, S, W) => {
    let dx = (((o.x - S.x) % W) + W) % W;
    if (dx > W / 2) dx -= W;
    return Math.hypot(dx, o.z - S.z);
  };

  // いまの場面に合う曲の名前
  function pick(B, now) {
    const S = B.S,
      m = S.mode === "paused" ? S.prevMode || "sail" : S.mode;
    if (S.mode === "title") return "title";
    if (S.mode === "loading" || m === "camp" || m === "capsized") return null; // キャンプは焚き火とウクレレのため、曲なし
    if (S.mode === "port") return "port_" + (B.portId || "");
    const kr = B.kq();
    if (kr.kraken && kr.kraken.active) return "kraken";
    if (cueK && now < cueEnd) return cueK;
    cueK = null;
    const ev = B.seaEv,
      d = ev && (ev.k === "ghost" || ev.k === "whirl") ? dist(ev, S, B.worldW) : 1e9;
    const lim = ev && TUNE[ev.k];
    if (lim && d < (near === ev.k ? lim[1] : lim[0])) {
      near = ev.k;
      return ev.k === "ghost" ? "ghost" : "peril";
    }
    near = "";
    if (B.serpent) return "peril";
    return B.G && B.G.flag === "pirate" ? "pirate" : "sail";
  }

  function stop(sec) {
    const c = cur;
    cur = null;
    if (!c) return;
    const t = out.context.currentTime;
    c.g.gain.cancelScheduledValues(t);
    c.g.gain.setTargetAtTime(0, t, sec / 3);
    for (const s of c.srcs)
      try {
        s.stop(t + sec * 1.6);
      } catch (e) {}
  }

  function start(k, b) {
    const ac = out.context,
      c = cfg(k),
      t = ac.currentTime + 0.03;
    const g = ac.createGain(),
      v = c.vol || 1,
      from = Math.min(c.from || 0, b.duration / 2);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(v, t + (c.once ? 0.02 : TUNE.fadeIn));
    g.connect(out);
    cur = { k, g, srcs: [], end: t + b.duration - from, b, from };
    add(cur, t, from, false);
    if (c.once) cueEnd = cur.end - 0.4;
  }
  // 曲を 1 回分つなぐ。繰り返しの 2 回目からは、前の終わりに重ねて入る
  function add(c, t, from, blend) {
    const ac = out.context,
      s = ac.createBufferSource(),
      e = ac.createGain();
    s.buffer = c.b;
    if (blend) {
      e.gain.setValueAtTime(0, t);
      e.gain.linearRampToValueAtTime(1, t + TUNE.join);
    }
    s.connect(e).connect(c.g);
    s.start(t, from);
    c.srcs.push(s);
    if (c.srcs.length > 2) c.srcs.shift();
    c.end = t + c.b.duration - from;
  }

  function tick() {
    const B = window.BV,
      ac = B && B.sfx && B.sfx.ac;
    if (!ac || ac.state !== "running" || !B.S) return; // 音は、最初に画面を触ってから
    if (!out) {
      out = ac.createGain();
      out.gain.value = 0;
      const lim = ac.createDynamicsCompressor(); // 大きすぎる山だけを抑える（音割れよけ）
      lim.threshold.value = -4;
      lim.knee.value = 2;
      lim.ratio.value = 12;
      lim.attack.value = 0.003;
      lim.release.value = 0.2;
      out.connect(lim).connect(ac.destination);
    }
    const now = ac.currentTime,
      S = B.S;
    // 大きさ：設定の「音」を切ったら無音。釣りと帳面の間は控えめに
    const lv = !B.settings.sound ? 0 : TUNE.volume * (["fish", "catch"].includes(S.mode) ? TUNE.fishing : ["paused", "hold", "map"].includes(S.mode) ? TUNE.menu : 1);
    if (lv !== level) out.gain.setTargetAtTime((level = lv), now, 0.25);

    const k = pick(B, now);
    if (k !== want) {
      const was = want;
      want = k;
      ticket++;
      const ev = EVENTS.includes(k),
        c = cfg(k);
      if (cur) stop(ev ? 0.7 : TUNE.fadeOut);
      // 出来事はすぐ。出来事のあとや出港のあとは、少し波の音に戻してから
      nextAt = now + (ev || !was ? (ev ? 0 : 0.4) : EVENTS.includes(was) ? 6 : c.first || 1.2);
      wantAt = now;
    }
    if (cur) {
      const c = cfg(cur.k);
      if (c.loop && now > cur.end - TUNE.join - 0.6) add(cur, Math.max(now, cur.end - TUNE.join), cur.from, true);
      else if (!c.loop && now >= cur.end) {
        cur = null;
        nextAt = now + (c.rest ? rnd(c.rest[0], c.rest[1]) : 0);
      }
    } else if (want && FILES[want] && now >= nextAt && !(cfg(want).once && now >= cueEnd)) {
      const my = ++ticket,
        w = want;
      nextAt = now + 15; // 読み込みの間に二重に始めない（読めなかった時は、15 秒後にまた試す）
      load(ac, w).then(
        (b) => my === ticket && want === w && !cur && start(w, b),
        () => {}
      );
    }
    // 出来事の曲は、航海が始まって落ち着いたら先に読んでおく
    if (!prefetched && S.mode === "sail" && now - wantAt > 5) {
      prefetched = true;
      EVENTS.reduce((p, e) => p.then(() => read(e).then(() => {}, () => {})), Promise.resolve());
    }
  }
  setInterval(tick, 200);

  // 画面を離れたら音を止め、戻ったら続きから
  document.addEventListener("visibilitychange", () => {
    const ac = window.BV && window.BV.sfx && window.BV.sfx.ac;
    if (!ac) return;
    if (document.hidden) ac.suspend().catch(() => {});
    else ac.resume().catch(() => {});
  });

  // 通信なしでも曲が鳴るように、最初の画面が落ち着いてから端末に取っておく（ホーム画面用の版だけ）
  if ("serviceWorker" in navigator)
    navigator.serviceWorker.ready
      .then((r) => setTimeout(() => r.active && r.active.postMessage({ bgm: Object.values(FILES).map((f) => base + "bgm/" + f) }), 4000))
      .catch(() => {});

  window.__bgm = {
    // 短い曲（流れ星・救助）の合図
    cue(k) {
      const ac = window.BV && window.BV.sfx && window.BV.sfx.ac;
      if (!ac || !FILES[k]) return;
      cueK = k;
      cueEnd = ac.currentTime + 14;
    },
    get now() {
      return { want, playing: cur && cur.k, left: cur && +(cur.end - out.context.currentTime).toFixed(1), next: out && +(nextAt - out.context.currentTime).toFixed(1), held: bufs.size };
    },
    get out() {
      return out;
    },
    TUNE,
    SONGS,
  };
})();
