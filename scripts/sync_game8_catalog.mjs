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

  const recentUnitIds = [...units].sort((a, b) => b.id - a.id).slice(0, 25).map(u => u.id);
  const out = {
    meta: {
      version: 2,
      generatedAt: new Date().toISOString().replace(/\.\d{3}Z$/, "Z"),
      source: SOURCE_URL,
      maxUnitId,
      recentUnitIds,
      counts: {
        units: units.length,
        pilots: pilots.length,
        supporters: supporters.length
      }
    },
    units,
    pilots,
    supporters
  };

  fs.writeFileSync(OUT_PATH, JSON.stringify(out), "utf8");
  console.log(`Synced game8_catalog.json: units=${units.length} (new=${newUnitCount}), pilots=${pilots.length}, supporters=${supporters.length}`);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
