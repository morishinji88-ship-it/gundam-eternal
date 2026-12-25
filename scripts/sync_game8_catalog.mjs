// 0元全自动 Game8 全服图鉴同步脚本（Node 20 零依赖，由 GitHub Actions 每日定时执行）
// 自动拉取 Game8 官方全服 JSON（含全机体/全机师/全支援舰），保留已有 firstSeen 并为新实装机体打上当日时间戳！
import fs from "node:fs";
import path from "node:path";

const SOURCE_URL = "https://assets.game8.jp/tools/script_template/ggene_unit.json";
const OUT_PATH = path.resolve("game8_catalog.json");

function extractHints(str) {
  const hints = [];
  if (/防御.*デバフ|防御力減少|防御ダウン/.test(str)) hints.push("DEF_DOWN");
  if (/ビーム.*被ダメ|ビーム武装.*上昇/.test(str)) hints.push("BEAM_UP");
  if (/物理.*被ダメ|物理武装.*上昇/.test(str)) hints.push("PHYS_UP");
  if (/特殊.*被ダメ|特殊武装.*上昇/.test(str)) hints.push("SPEC_UP");
  if (/被ダメ上昇|被ダメージ上昇/.test(str)) hints.push("DMG_TAKEN_UP");
  if (/マップ兵器|MAP兵器/.test(str)) hints.push("MAP");
  if (/シールド防御/.test(str)) hints.push("SHIELD");
  return hints;
}

async function main() {
  const prevMap = new Map();
  let hadPrev = false;
  if (fs.existsSync(OUT_PATH)) {
    try {
      const prev = JSON.parse(fs.readFileSync(OUT_PATH, "utf8"));
      if (prev && Array.isArray(prev.units)) {
        hadPrev = true;
        for (const u of prev.units) prevMap.set(u.id, u.firstSeen || null);
      }
    } catch {}
  }

  const res = await fetch(SOURCE_URL, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; GundamEternalCatalogBot/1.0)" }
  });
  if (!res.ok) throw new Error(`Game8 JSON HTTP ${res.status}`);
  const arr = await res.json();
  if (!Array.isArray(arr) || arr.length < 2) throw new Error("Unexpected ggene_unit.json layout");

  const today = new Date().toISOString().slice(0, 10);
  const u1ByUrl = new Map();
  const pilots = [];
  const supporters = [];

  for (const it of (arr[1].db_data || [])) {
    const u = String(it.url || "");
    const notes = [it.col_28, it.col_29, it.col_30].map(x => String(x || "").trim()).filter(Boolean);
    if (it.col_3 === "ユニット") {
      if (u) u1ByUrl.set(u, it);
    } else if (it.col_3 === "キャラ") {
      if (["UR", "SSR", "SR"].includes(it.col_1) || it.col_58 === "入手可") {
        pilots.push({
          id: Number(it.id),
          name: String(it.title || ""),
          url: u,
          icon: String(it.image_url || ""),
          rarity: String(it.col_1 || ""),
          role: String(it.col_2 || ""),
          obtain: String(it.col_33 || it.col_31 || ""),
          obtainable: it.col_58 === "入手可",
          tier: String(it.col_5 || it.col_4 || it.col_7 || ""),
          spec: String(it.col_41 || ""),
          notes
        });
      }
    } else if (it.col_3 === "サポート") {
      supporters.push({
        id: Number(it.id),
        name: String(it.title || ""),
        url: u,
        icon: String(it.image_url || ""),
        rarity: String(it.col_1 || ""),
        targetTag: String(it.col_59 || ""),
        obtain: String(it.col_33 || ""),
        obtainable: it.col_58 === "入手可",
        tier: String(it.col_5 || it.col_8 || ""),
        notes
      });
    }
  }

  const units = [];
  let maxUnitId = 0;
  let newUnitCount = 0;
  for (const u0 of (arr[0].db_data || [])) {
    const uid = Number(u0.id);
    if (uid > maxUnitId) maxUnitId = uid;
    const url = String(u0.url || "");
    const u1 = url ? u1ByUrl.get(url) : null;
    const tags = String(u0.col_53 || "").split(":").map(s => s.trim()).filter(Boolean);
    const series = String(u0.col_54 || "").split(":").map(s => s.trim()).filter(Boolean);
    const notes = u1 ? [u1.col_28, u1.col_29, u1.col_30].map(x => String(x || "").trim()).filter(Boolean) : [];
    const abils = [u0.col_31, u0.col_33, u0.col_35].map(x => String(x || "").trim()).filter(Boolean);
    const hints = extractHints(`${notes.join(" ")} ${abils.join(" ")} ${u0.col_5 || ""}`);

    const stats = {};
    if (/^\d+$/.test(String(u0.col_25 || ""))) stats.hp = Number(u0.col_25);
    if (/^\d+$/.test(String(u0.col_28 || ""))) stats.atk = Number(u0.col_28);
    if (/^\d+$/.test(String(u0.col_29 || ""))) stats.def = Number(u0.col_29);
    if (/^\d+$/.test(String(u0.col_30 || ""))) stats.mob = Number(u0.col_30);
    const mov = /^\d+$/.test(String(u0.col_27 || "")) ? Number(u0.col_27) : (u1 && /^\d+$/.test(String(u1.col_21 || "")) ? Number(u1.col_21) : 0);
    if (mov > 0) stats.mov = mov;
    const maxRange = u1 && /^\d+$/.test(String(u1.col_22 || "")) ? Number(u1.col_22) : 0;
    if (maxRange > 0) stats.maxRange = maxRange;

    const obtain = String(u0.col_4 || (u1 && u1.col_33) || "");
    const pool = String(u0.col_57 || (u1 && u1.col_33) || "");
    const tier = String(u0.col_58 || (u1 && (u1.col_5 || u1.col_4)) || "");
    const terr = `${u0.col_8 || ""}${u0.col_9 || ""}${u0.col_10 || ""}${u0.col_11 || ""}${u0.col_12 || ""}`;

    let firstSeen = prevMap.has(uid) ? prevMap.get(uid) : null;
    if (hadPrev && !prevMap.has(uid)) {
      firstSeen = today;
      newUnitCount++;
    }

    const entry = {
      id: uid,
      name: String(u0.title || ""),
      url,
      icon: String(u0.image_url || ""),
      rarity: String(u0.col_1 || ""),
      role: String(u0.col_2 || ""),
      obtain,
      pool,
      obtainable: u1 ? u1.col_58 === "入手可" : /開発|配布|恒常|ストーリー|ショップ/.test(obtain),
      tier,
      tags,
      series,
      terrain: terr,
      stats,
      notes,
      hints
    };
    if (firstSeen) entry.firstSeen = firstSeen;
    units.push(entry);
  }

  // 回填 Game8 19 个永恒之路限定标签专页（修正 ggene_unit.json 漏标 水中用/空中用/金色/赤色/黒色/白色/疾風迅雷 等 260+ 标签！）
  const TAG_PAGES = [
    ["水中用", "https://game8.jp/ggene-eternal/783878"],
    ["空中用", "https://game8.jp/ggene-eternal/737585"],
    ["金色", "https://game8.jp/ggene-eternal/750177"],
    ["赤色", "https://game8.jp/ggene-eternal/737582"],
    ["黒色", "https://game8.jp/ggene-eternal/737583"],
    ["白色", "https://game8.jp/ggene-eternal/737584"],
    ["量産機", "https://game8.jp/ggene-eternal/737581"],
    ["指揮官機", "https://game8.jp/ggene-eternal/685716"],
    ["専用機", "https://game8.jp/ggene-eternal/685700"],
    ["試作機", "https://game8.jp/ggene-eternal/685676"],
    ["堅牢", "https://game8.jp/ggene-eternal/685718"],
    ["突破力", "https://game8.jp/ggene-eternal/685713"],
    ["一撃必殺", "https://game8.jp/ggene-eternal/685715"],
    ["電光石火", "https://game8.jp/ggene-eternal/685711"],
    ["疾風迅雷", "https://game8.jp/ggene-eternal/685602"],
    ["エース機", "https://game8.jp/ggene-eternal/685717"],
    ["モノアイ", "https://game8.jp/ggene-eternal/685709"],
    ["モビルアーマー", "https://game8.jp/ggene-eternal/685723"],
    ["大型機", "https://game8.jp/ggene-eternal/685719"]
  ];
  const uByUrl = new Map(units.filter(u => u.url).map(u => [u.url, u]));
  for (const [tagName, tagUrl] of TAG_PAGES) {
    try {
      const tr = await fetch(tagUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; GundamEternalCatalogBot/1.0)" } });
      if (!tr.ok) continue;
      let html = await tr.text();
      const cut = html.indexOf("のキャラ一覧");
      if (cut > 0) html = html.slice(0, cut);
      const links = new Set(html.match(/https:\/\/game8\.jp\/ggene-eternal\/\d+/g) || []);
      for (const lk of links) {
        const u = uByUrl.get(lk);
        if (u && !u.tags.includes(tagName)) u.tags.push(tagName);
      }
    } catch {}
  }
  for (const u of units) {
    if (/シャンブロ|スペルビアジンクス|ベアッガイ|アビスガンダム|ゼー・ズール|ゴッグ|アッガイ|ズゴック|ゾゴック|ジュアッグ|グラブロ|カプール|アトラスガンダム|ドッゴーラ|ガンキャノン・アクア/.test(u.name)) {
      if (!u.tags.includes("水中用")) u.tags.push("水中用");
    }
    if (u.rarity === "SR" && !u.obtain) {
      u.obtain = /サンダーボルト/.test(u.name) ? "サンダーボルトイベント" : "開発/ドロップ";
      u.obtainable = true;
    }
  }

  // Step 2: Enrich units (terrain + weapons), pilots (tags/skills/abilities/stats/CS/Sup), supporters (skills), ER stages & live events
  const stripHtml = (s) => String(s || "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t\r\n]+/g, " ")
    .trim();

  async function fetchTextSafe(url) {
    if (!url) return "";
    const full = url.startsWith("/") ? "https://game8.jp" + url : url;
    for (let i = 0; i < 2; i++) {
      try {
        const res = await fetch(full, { headers: { "User-Agent": "Mozilla/5.0 (compatible; GundamEternalCatalogBot/2.0)" } });
        if (res.ok) return await res.text();
      } catch {}
    }
    return "";
  }

  async function runPool(items, concurrency, fn) {
    let idx = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length || 1) }, async () => {
      while (idx < items.length) {
        const i = idx++;
        await fn(items[i], i);
      }
    });
    await Promise.all(workers);
  }

  // Live events from top page + 94 ER stages from 684522
  const [topHtml, erMasterHtml] = await Promise.all([
    fetchTextSafe("https://game8.jp/ggene-eternal"),
    fetchTextSafe("https://game8.jp/ggene-eternal/684522")
  ]);

  const liveEvents = [];
  const mEv = topHtml.match(/<h3[^>]*>[^<]*開催中のイベント[^<]*<\/h3>([\s\S]*?)(?=<h[23])/);
  if (mEv) {
    const trs = mEv[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
    for (const r of trs.slice(1)) {
      const tds = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
      if (tds.length >= 2) {
        const name = stripHtml(tds[0]);
        const period = stripHtml(tds[1]).replace(/【\s*開催期間\s*】/g, "").trim();
        const a = tds[0].match(/href="([^"]+)"/);
        const url = a ? (a[1].startsWith("/") ? "https://game8.jp" + a[1] : a[1]) : "";
        if (name) liveEvents.push({ name, period, url });
      }
    }
  }

  const liveGachas = [];
  const mGa = topHtml.match(/<h3[^>]*>[^<]*開催中のガチャ[^<]*<\/h3>([\s\S]*?)(?=<h[23])/);
  if (mGa) {
    const trs = mGa[1].match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
    for (const r of trs.slice(1)) {
      const tds = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => m[1]);
      if (tds.length >= 2) {
        const name = stripHtml(tds[0]);
        const period = stripHtml(tds[1]).replace(/【\s*開催期間\s*】/g, "").trim();
        if (name) liveGachas.push({ name, period });
      }
    }
  }

  const eternalRoad = [];
  const erIdx = erMasterHtml.indexOf("エターナルロードの難易度別攻略");
  const erEnd = erMasterHtml.indexOf("エターナルロードの攻略ポイント");
  if (erIdx >= 0 && erEnd > erIdx) {
    const erTables = erMasterHtml.slice(erIdx, erEnd).match(/<table[^>]*>[\s\S]*?<\/table>/g) || [];
    const diffNames = ["EXPERT", "HARD", "NORMAL"];
    const prefixes = ["E", "H", "N"];
    erTables.slice(0, 3).forEach((tb, ti) => {
      const rows = (tb.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || []).slice(1);
      rows.forEach((r, ri) => {
        const hrefM = r.match(/href="([^"]*ggene-eternal\/\d+)"/);
        const imgM = r.match(/data-src="([^"]+)"/);
        const cells = [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => stripHtml(m[1]));
        const url = hrefM ? (hrefM[1].startsWith("/") ? "https://game8.jp" + hrefM[1] : hrefM[1]) : "";
        eternalRoad.push({
          id: `${prefixes[ti]}${ri + 1}`,
          code: `${diffNames[ti]} No.${ri + 1}`,
          diff: diffNames[ti],
          no: ri + 1,
          name: cells[0] || "",
          terrain: cells[1] || "",
          power: cells[2] || "",
          url,
          icon: imgM ? imgM[1] : ""
        });
      });
    });
  }

  const urlsNeeded = [...new Set([
    ...units.map(u => u.url),
    ...pilots.map(p => p.url),
    ...supporters.map(s => s.url),
    ...eternalRoad.map(e => e.url)
  ].filter(Boolean))];
  const htmlByUrl = new Map();
  await runPool(urlsNeeded, 16, async (url) => {
    const txt = await fetchTextSafe(url);
    if (txt) htmlByUrl.set(url, txt);
  });

  for (const u of units) {
    const h = htmlByUrl.get(u.url);
    if (!h) continue;
    const mTr = h.match(/<h3[^>]*>[^<]*地形適性[^<]*<\/h3>([\s\S]*?)(?=<h[23])/);
    if (mTr) {
      const chars = [];
      for (const cm of mTr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)) {
        const t = stripHtml(cm[1]);
        if (/^[◯○◎△▽ー\-]$/.test(t)) chars.push(t === "○" ? "◯" : (t === "-" ? "ー" : t));
      }
      if (chars.length >= 5) u.terrain = chars.slice(0, 5).join("");
    }
    const mWp = h.match(/<h2[^>]*>[^<]*の武装[^<]*<\/h2>([\s\S]*?)(?=<h2)/);
    if (mWp) {
      const weapons = [];
      for (const tb of (mWp[1].match(/<table[^>]*>[\s\S]*?<\/table>/g) || [])) {
        const tm = tb.match(/<th[^>]*colspan="4"[^>]*>([\s\S]*?)<\/th>/) || tb.match(/<th[^>]*>([\s\S]*?)<\/th>/);
        if (!tm) continue;
        let wName = stripHtml(tm[1]).replace(/（LV最大）/g, "");
        let attr = "";
        const am = wName.match(/＜([^＞]+)＞/);
        if (am) { attr = am[1]; wName = wName.replace(/＜[^＞]+＞/g, "").trim(); }
        const im = tb.match(/alt="([^"]*?)画像"/);
        const wtype = im ? im[1] : "";
        const kv = {};
        for (const tr of (tb.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [])) {
          const ths = [...tr.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g)].map(m => stripHtml(m[1]));
          const tds = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map(m => stripHtml(m[1]));
          if (ths.length && ths.length === tds.length) ths.forEach((k, idx2) => { kv[k] = tds[idx2]; });
        }
        if (kv.RANGE || kv.POWER) {
          weapons.push({
            name: wName, type: wtype, attr, range: kv.RANGE || "",
            power: /^\d+$/.test(kv.POWER || "") ? Number(kv.POWER) : 0,
            en: /^\d+$/.test(kv.EN || "") ? Number(kv.EN) : 0,
            hit: kv["命中"] || "", crit: kv["クリティカル"] || "", ammo: kv["弾数"] || "",
            effect: kv["武装効果"] === "ー" ? "" : (kv["武装効果"] || ""),
            isMap: /MAP/.test(wName) || wtype === "MAP"
          });
        }
      }
      if (weapons.length) u.weapons = weapons;
    }
  }

  for (const p of pilots) {
    const h = htmlByUrl.get(p.url);
    if (!h) continue;
    const mPerf = h.match(/<h3[^>]*>[^<]*性能[^<]*<\/h3>([\s\S]*?)(?=<h[23])/);
    if (mPerf) {
      const tbM = mPerf[1].match(/<table[^>]*>([\s\S]*?)<\/table>/);
      if (tbM) {
        const tb = tbM[1];
        p.csBonus = (tb.match(/alt="チャンスステップ"/g) || []).length;
        p.supAtk = (tb.match(/alt="攻撃支援"/g) || []).length;
        p.supDef = (tb.match(/alt="防御支援"/g) || []).length;
        const rows = tb.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [];
        const stats = {};
        rows.forEach((r, idx2) => {
          const cells = [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => stripHtml(m[1]));
          const pi = cells.indexOf("戦闘力");
          if (pi >= 0 && /^\d+$/.test(cells[pi + 1] || "")) stats.power = Number(cells[pi + 1]);
          if (cells[0] === "射撃値" && rows[idx2 + 1]) {
            const vs = [...rows[idx2 + 1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => stripHtml(m[1]));
            if (vs.length >= 3 && vs.slice(0, 3).every(v => /^\d+$/.test(v))) {
              stats.shoot = Number(vs[0]); stats.melee = Number(vs[1]); stats.awake = Number(vs[2]);
            }
          }
          if (cells[0] === "守備値" && rows[idx2 + 1]) {
            const vs = [...rows[idx2 + 1].matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map(m => stripHtml(m[1]));
            if (vs.length >= 3 && vs.slice(0, 3).every(v => /^\d+$/.test(v))) {
              stats.guard = Number(vs[0]); stats.react = Number(vs[1]); stats.sp = Number(vs[2]);
            }
          }
        });
        if (Object.keys(stats).length) p.stats = stats;
      }
    }
    const mTag = h.match(/<h3[^>]*>[^<]*シリーズ・タグ[^<]*<\/h3>([\s\S]*?)(?=<h[23])/);
    if (mTag) {
      for (const [label, key] of [["タグ", "tags"], ["シリーズ", "series"]]) {
        const mr = mTag[1].match(new RegExp(`<th[^>]*>${label}</th>\\s*<td[^>]*>([\\s\\S]*?)</td>`));
        if (mr) {
          const links = [...mr[1].matchAll(/<a[^>]*>([\s\S]*?)<\/a>/g)].map(m => stripHtml(m[1])).filter(Boolean);
          if (links.length) p[key] = links;
          else p[key] = stripHtml(mr[1].replace(/<br\s*\/?>/gi, "|")).split(/[|、,\n]/).map(s => s.trim()).filter(s => s && s !== "ー");
        }
      }
    }
    const mSk = h.match(/<h2[^>]*>[^<]*キャラクタースキル[^<]*<\/h2>([\s\S]*?)(?=<h2)/);
    if (mSk) {
      const skills = [];
      const seen = new Set();
      for (const tb of (mSk[1].match(/<table[^>]*>[\s\S]*?<\/table>/g) || [])) {
        let curName = "";
        for (const r of (tb.match(/<tr[^>]*>[\s\S]*?<\/tr>/g) || [])) {
          const th = r.match(/<th[^>]*>([\s\S]*?)<\/th>/);
          const td = r.match(/<td[^>]*>([\s\S]*?)<\/td>/);
          if (th && !td) curName = stripHtml(th[1]);
          else if (td && curName && !seen.has(curName)) {
            seen.add(curName);
            const eff = stripHtml(td[1].replace(/<hr[^>]*>/g, " | "));
            const spM = eff.match(/消費SP[：:](\d+)/);
            skills.push({ name: curName, sp: spM ? Number(spM[1]) : 0, effect: eff });
            curName = "";
          }
        }
      }
      if (skills.length) p.skills = skills;
    }
  }

  for (const s of supporters) {
    const h = htmlByUrl.get(s.url);
    if (!h) continue;
    const mSk = h.match(/<h[23][^>]*>[^<]*サポートスキル[^<]*<\/h[23]>([\s\S]*?)(?=<h[23])/);
    if (mSk) {
      const txt = stripHtml(mSk[1]);
      s.skillEffect = txt.slice(0, 240);
      if (txt.includes("HP") && txt.includes("回復")) s.skill = "HP回復";
      else if (txt.includes("EN") && txt.includes("回復")) s.skill = "EN回復";
    }
  }

  for (const e of eternalRoad) {
    const h = htmlByUrl.get(e.url);
    if (!h) continue;
    const mComp = h.match(/<h2[^>]*>[^<]*おすすめ編成[^<]*<\/h2>([\s\S]*?)(?=<h2)/);
    const recUnits = [];
    if (mComp) {
      const h3s = [...mComp[1].matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(m => stripHtml(m[1]));
      if (h3s.length) e.recommendedCompTitle = h3s[0];
      for (const lm of mComp[1].matchAll(/<a[^>]*href="[^"]*ggene-eternal\/\d+"[^>]*>([\s\S]*?)<\/a>/g)) {
        const t = stripHtml(lm[1]);
        if (t && !t.startsWith("▶")) recUnits.push(t);
      }
    }
    const mPts = h.match(/<h2[^>]*>[^<]*攻略ポイント[^<]*<\/h2>([\s\S]*?)(?=<h2)/);
    if (mPts) {
      e.mechanics = [...mPts[1].matchAll(/<h3[^>]*>([\s\S]*?)<\/h3>/g)].map(m => stripHtml(m[1])).filter(Boolean).slice(0, 8);
    }
    const mRec = h.match(/<h2[^>]*>[^<]*おすすめユニット[^<]*<\/h2>([\s\S]*?)(?=<h2)/);
    if (mRec) {
      const mDev = mRec[1].match(/<h3[^>]*>[^<]*開発・配布ユニット[^<]*<\/h3>([\s\S]*)$/);
      if (mDev) {
        e.devUnits = [...mDev[1].matchAll(/<a[^>]*href="[^"]*ggene-eternal\/\d+"[^>]*>([\s\S]*?)<\/a>/g)]
          .map(m => stripHtml(m[1])).filter(t => t && !t.startsWith("▶")).slice(0, 12);
      }
    }
    e.recommendedUnits = [...new Set(recUnits)].slice(0, 12);
  }

  const recentUnitIds = [...units].sort((a, b) => b.id - a.id).slice(0, 25).map(u => u.id);
  const out = {
    meta: {
      version: 3,
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      source: SOURCE_URL,
      maxUnitId,
      recentUnitIds,
      erCount: eternalRoad.length,
      counts: {
        units: units.length,
        pilots: pilots.length,
        supporters: supporters.length
      }
    },
    units,
    pilots,
    supporters,
    eternalRoad,
    liveEvents,
    liveGachas
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), "utf8");
  console.log(`Synced game8_catalog.json: units=${units.length} (new=${newUnitCount}), pilots=${pilots.length}, supporters=${supporters.length}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
