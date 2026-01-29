/* 전국 학교 급식 알리미 - Vanilla JS
 * - 학교 검색: schoolInfo
 * - 급식 조회: mealServiceDietInfo
 * - Storage: localStorage (last, favorites, recents)
 */

const NEIS_KEY = "bb2329c9f380433aa7cd179300744ccb";
const NEIS_BASE = "https://open.neis.go.kr/hub";

// 교육청(지역) 코드: ATPT_OFCDC_SC_CODE
const REGIONS = [
  { code: "B10", name: "서울특별시교육청" },
  { code: "C10", name: "부산광역시교육청" },
  { code: "D10", name: "대구광역시교육청" },
  { code: "E10", name: "인천광역시교육청" },
  { code: "F10", name: "광주광역시교육청" },
  { code: "G10", name: "대전광역시교육청" },
  { code: "H10", name: "울산광역시교육청" },
  { code: "I10", name: "세종특별자치시교육청" },
  { code: "J10", name: "경기도교육청" },
  { code: "K10", name: "강원특별자치도교육청" },
  { code: "M10", name: "충청북도교육청" },
  { code: "N10", name: "충청남도교육청" },
  { code: "P10", name: "전북특별자치도교육청" },
  { code: "Q10", name: "전라남도교육청" },
  { code: "R10", name: "경상북도교육청" },
  { code: "S10", name: "경상남도교육청" },
  { code: "T10", name: "제주특별자치도교육청" },
];

const ALLERGY_MAP = [
  { n: 1, label: "난류(가금류)" },
  { n: 2, label: "우유" },
  { n: 3, label: "메밀" },
  { n: 4, label: "땅콩" },
  { n: 5, label: "대두" },
  { n: 6, label: "밀" },
  { n: 7, label: "고등어" },
  { n: 8, label: "게" },
  { n: 9, label: "새우" },
  { n: 10, label: "돼지고기" },
  { n: 11, label: "복숭아" },
  { n: 12, label: "토마토" },
  { n: 13, label: "아황산류" },
  { n: 14, label: "호두" },
  { n: 15, label: "닭고기" },
  { n: 16, label: "쇠고기" },
  { n: 17, label: "오징어" },
  { n: 18, label: "조개류(굴·전복·홍합 포함)" },
];

const STORAGE_KEYS = {
  lastSchool: "sma:lastSchool:v1",
  favorites: "sma:favorites:v1",
  recents: "sma:recents:v1",
};

// ---------------------------
// Utilities
// ---------------------------

function qs(sel) {
  const el = document.querySelector(sel);
  if (!el) throw new Error(`Missing element: ${sel}`);
  return el;
}

function escapeHtml(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function debounce(fn, waitMs) {
  let t = null;
  return (...args) => {
    if (t) clearTimeout(t);
    t = setTimeout(() => fn(...args), waitMs);
  };
}

function ymdFromDateInput(value) {
  // value: "YYYY-MM-DD"
  if (!value) return "";
  return value.replaceAll("-", "");
}

function formatDateLabel(value) {
  if (!value) return "-";
  // "YYYY-MM-DD" -> "YYYY.MM.DD"
  return value.replaceAll("-", ".");
}

function todayInputValue() {
  const d = new Date();
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function setStatus(text, kind = "info") {
  const bar = qs("#statusBar");
  bar.textContent = text || "";
  bar.classList.toggle("is-error", kind === "error");
}

function loadJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function saveJson(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

function uniqueBy(arr, getKey) {
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    const k = getKey(item);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(item);
  }
  return out;
}

function regionNameByCode(code) {
  return REGIONS.find((r) => r.code === code)?.name || code;
}

// ---------------------------
// NEIS API
// ---------------------------

async function neisFetch(endpoint, params) {
  const url = new URL(`${NEIS_BASE}/${endpoint}`);
  const sp = new URLSearchParams({
    KEY: NEIS_KEY,
    Type: "json",
    pIndex: "1",
    pSize: "200",
    ...params,
  });
  url.search = sp.toString();

  const res = await fetch(url.toString(), { method: "GET" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  return data;
}

function unwrapNeisRows(data, rootKey) {
  // Typical response:
  // { schoolInfo: [ { head: [...] }, { row: [...] } ] }
  // Errors:
  // { RESULT: { CODE, MESSAGE } } or rootKey[0].head[1].RESULT
  const root = data?.[rootKey];
  if (!root || !Array.isArray(root)) {
    const code = data?.RESULT?.CODE;
    const msg = data?.RESULT?.MESSAGE;
    if (code || msg) throw new Error(`${code || "ERROR"}: ${msg || "요청 실패"}`);
    return [];
  }

  const headResult = root?.[0]?.head?.find((x) => x.RESULT)?.RESULT;
  if (headResult && headResult.CODE && headResult.CODE !== "INFO-000") {
    throw new Error(`${headResult.CODE}: ${headResult.MESSAGE || "요청 실패"}`);
  }

  const rows = root?.find((x) => Array.isArray(x.row))?.row;
  return rows || [];
}

async function searchSchools({ regionCode, schoolName, schoolType }) {
  const params = {
    ATPT_OFCDC_SC_CODE: regionCode,
    SCHUL_NM: schoolName,
  };

  // 문서상 필터 파라미터로 동작하는 경우가 있어 같이 보내고,
  // 무시되면 클라이언트에서 추가 필터링합니다.
  if (schoolType && schoolType !== "ALL") {
    params.SCHUL_KND_SC_NM = schoolType;
  }

  const data = await neisFetch("schoolInfo", params);
  const rows = unwrapNeisRows(data, "schoolInfo");

  let list = rows.map((r) => ({
    atptCode: r.ATPT_OFCDC_SC_CODE,
    atptName: r.ATPT_OFCDC_SC_NM,
    schoolCode: r.SD_SCHUL_CODE,
    schoolName: r.SCHUL_NM,
    kindName: r.SCHUL_KND_SC_NM,
    addr: r.ORG_RDNMA || r.ORG_RDNDA || "",
  }));

  if (schoolType && schoolType !== "ALL") {
    list = list.filter((x) => String(x.kindName || "").includes(schoolType));
  }

  list = uniqueBy(list, (x) => `${x.atptCode}:${x.schoolCode}`);
  list.sort((a, b) => a.schoolName.localeCompare(b.schoolName, "ko"));
  return list.slice(0, 20);
}

async function fetchMeals({ regionCode, schoolCode, ymd }) {
  const data = await neisFetch("mealServiceDietInfo", {
    ATPT_OFCDC_SC_CODE: regionCode,
    SD_SCHUL_CODE: schoolCode,
    MLSV_YMD: ymd,
  });
  const rows = unwrapNeisRows(data, "mealServiceDietInfo");

  const out = [];
  for (const r of rows) {
    out.push({
      mealName: r.MMEAL_SC_NM,
      dishRaw: r.DDISH_NM || "",
      calInfo: r.CAL_INFO || "",
    });
  }
  return out;
}

// ---------------------------
// Parsing / Rendering
// ---------------------------

function parseDishLines(dishRaw) {
  const normalized = String(dishRaw)
    .replaceAll("<br/>", "\n")
    .replaceAll("<br />", "\n")
    .replaceAll("<br>", "\n")
    .replaceAll("&amp;", "&")
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&#039;", "'");

  const lines = normalized
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const parsed = lines.map((line) => {
    const m = line.match(/\(([\d.\s]+)\)/);
    const nums = m
      ? m[1]
          .split(".")
          .map((x) => x.trim())
          .filter(Boolean)
          .map((x) => Number(x))
          .filter((n) => Number.isFinite(n))
      : [];
    const clean = line.replace(/\(([\d.\s]+)\)/g, "").trim();
    return { text: clean, allergens: uniqueBy(nums, (n) => String(n)) };
  });

  return parsed;
}

function allergyLabel(n) {
  return ALLERGY_MAP.find((x) => x.n === n)?.label || `알레르기 ${n}`;
}

function renderMealCard(cardEl, badgeEl, mealData, dateLabel) {
  const body = cardEl.querySelector(".mealCard__body");
  if (!body) return;

  badgeEl.textContent = dateLabel ? `${dateLabel}` : "-";

  if (!mealData) {
    body.innerHTML = `<div class="mealCard__empty">급식이 제공되지 않는 날이에요 🥲</div>`;
    return;
  }

  const dishes = parseDishLines(mealData.dishRaw);
  if (!dishes.length) {
    body.innerHTML = `<div class="mealCard__empty">급식 정보가 비어있어요.</div>`;
    return;
  }

  const kcal = mealData.calInfo ? escapeHtml(mealData.calInfo) : "";
  const listHtml = dishes
    .map((d) => {
      const pills = (d.allergens || [])
        .slice(0, 18)
        .map((n) => `<span class="pill pill--danger" title="${escapeHtml(allergyLabel(n))}">${n}</span>`)
        .join("");

      return `
        <div class="menuItem">
          <div class="menuItem__name">${escapeHtml(d.text)}</div>
          <div class="menuItem__sub">
            <div class="kcal">${kcal ? `칼로리: ${kcal}` : ""}</div>
            <div class="allergy">${pills}</div>
          </div>
        </div>
      `.trim();
    })
    .join("");

  body.innerHTML = `<div class="menuList">${listHtml}</div>`;
}

function renderAllergyLegend() {
  const el = qs("#allergyLegend");
  el.innerHTML = ALLERGY_MAP.map(
    (x) => `
      <div class="legendItem">
        <div class="legendItem__n">${x.n}</div>
        <div class="legendItem__t">${escapeHtml(x.label)}</div>
      </div>
    `.trim(),
  ).join("");
}

function renderQuickList(container, items, { onSelect, onRemove }) {
  if (!items.length) {
    container.innerHTML = `<div class="mealCard__empty">아직 항목이 없어요.</div>`;
    return;
  }

  container.innerHTML = items
    .map((s) => {
      const id = escapeHtml(`${s.atptCode}:${s.schoolCode}`);
      const meta = `${escapeHtml(regionNameByCode(s.atptCode))} · ${escapeHtml(s.kindName || "")}`;
      return `
        <div class="quickItem" data-id="${id}">
          <div class="quickItem__main">
            <div class="quickItem__name">${escapeHtml(s.schoolName)}</div>
            <div class="quickItem__meta">${meta}</div>
          </div>
          <div class="quickItem__actions">
            <button class="btn btn--primary" type="button" data-action="select">열기</button>
            <button class="btn" type="button" data-action="remove">삭제</button>
          </div>
        </div>
      `.trim();
    })
    .join("");

  container.querySelectorAll(".quickItem").forEach((row) => {
    row.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      const action = btn.getAttribute("data-action");
      const id = row.getAttribute("data-id");
      const item = items.find((x) => `${x.atptCode}:${x.schoolCode}` === id);
      if (!item) return;
      if (action === "select") onSelect(item);
      if (action === "remove") onRemove(item);
    });
  });
}

// ---------------------------
// App state
// ---------------------------

let selectedSchool = null; // { atptCode, atptName, schoolCode, schoolName, kindName }
let favorites = [];
let recents = [];

let schoolSearchAbort = { id: 0 };
let mealAbort = { id: 0 };

// ---------------------------
// UI handlers
// ---------------------------

function populateRegions() {
  const sel = qs("#regionSelect");
  sel.innerHTML = "";

  const opt0 = document.createElement("option");
  opt0.value = "";
  opt0.textContent = "지역을 선택하세요";
  sel.appendChild(opt0);

  for (const r of REGIONS) {
    const opt = document.createElement("option");
    opt.value = r.code;
    opt.textContent = r.name;
    sel.appendChild(opt);
  }
}

function setSelectedSchool(school) {
  selectedSchool = school;

  const nameEl = qs("#selectedSchool").querySelector(".selectedSchool__name");
  const metaEl = qs("#selectedSchoolMeta");

  if (!school) {
    nameEl.textContent = "선택된 학교 없음";
    metaEl.textContent = "지역/코드 정보가 여기에 표시됩니다.";
    qs("#btnFavorite").disabled = true;
    qs("#btnRefreshMeal").disabled = true;
    return;
  }

  nameEl.textContent = school.schoolName;
  metaEl.textContent = `${regionNameByCode(school.atptCode)} · ${school.kindName || ""} · 코드 ${
    school.schoolCode
  }`;

  qs("#btnFavorite").disabled = false;
  qs("#btnRefreshMeal").disabled = false;

  saveJson(STORAGE_KEYS.lastSchool, school);
  pushRecent(school);
  syncFavoriteButton();
}

function syncFavoriteButton() {
  const btn = qs("#btnFavorite");
  if (!selectedSchool) {
    btn.textContent = "즐겨찾기";
    btn.disabled = true;
    return;
  }
  const exists = favorites.some(
    (x) => x.atptCode === selectedSchool.atptCode && x.schoolCode === selectedSchool.schoolCode,
  );
  btn.textContent = exists ? "즐겨찾기 해제" : "즐겨찾기";
}

function pushRecent(school) {
  const key = `${school.atptCode}:${school.schoolCode}`;
  recents = [school, ...recents.filter((x) => `${x.atptCode}:${x.schoolCode}` !== key)].slice(0, 10);
  saveJson(STORAGE_KEYS.recents, recents);
  renderRecents();
}

function toggleFavorite() {
  if (!selectedSchool) return;
  const key = `${selectedSchool.atptCode}:${selectedSchool.schoolCode}`;
  const exists = favorites.some((x) => `${x.atptCode}:${x.schoolCode}` === key);
  favorites = exists ? favorites.filter((x) => `${x.atptCode}:${x.schoolCode}` !== key) : [selectedSchool, ...favorites];
  favorites = uniqueBy(favorites, (x) => `${x.atptCode}:${x.schoolCode}`).slice(0, 20);
  saveJson(STORAGE_KEYS.favorites, favorites);
  syncFavoriteButton();
  renderFavorites();
}

function renderFavorites() {
  renderQuickList(qs("#favoritesList"), favorites, {
    onSelect: (s) => {
      setSelectedSchool(s);
      refreshMeals();
    },
    onRemove: (s) => {
      favorites = favorites.filter(
        (x) => `${x.atptCode}:${x.schoolCode}` !== `${s.atptCode}:${s.schoolCode}`,
      );
      saveJson(STORAGE_KEYS.favorites, favorites);
      syncFavoriteButton();
      renderFavorites();
    },
  });
}

function renderRecents() {
  renderQuickList(qs("#recentsList"), recents, {
    onSelect: (s) => {
      setSelectedSchool(s);
      refreshMeals();
    },
    onRemove: (s) => {
      recents = recents.filter((x) => `${x.atptCode}:${x.schoolCode}` !== `${s.atptCode}:${s.schoolCode}`);
      saveJson(STORAGE_KEYS.recents, recents);
      renderRecents();
    },
  });
}

function openSuggest(items) {
  const box = qs("#schoolSuggest");
  if (!items.length) {
    box.classList.remove("is-open");
    box.innerHTML = "";
    return;
  }

  box.innerHTML = items
    .map((s) => {
      const id = escapeHtml(`${s.atptCode}:${s.schoolCode}`);
      const meta = `${escapeHtml(s.kindName || "")} · ${escapeHtml(s.atptName || regionNameByCode(s.atptCode))}`;
      const addr = s.addr ? ` · ${escapeHtml(s.addr)}` : "";
      return `
        <div class="suggest__item" role="option" data-id="${id}">
          <div class="suggest__name">${escapeHtml(s.schoolName)}</div>
          <div class="suggest__meta">${meta}${addr}</div>
        </div>
      `.trim();
    })
    .join("");

  box.classList.add("is-open");
  box.querySelectorAll(".suggest__item").forEach((row) => {
    row.addEventListener("click", () => {
      const id = row.getAttribute("data-id");
      const item = items.find((x) => `${x.atptCode}:${x.schoolCode}` === id);
      if (!item) return;
      qs("#schoolSearchInput").value = item.schoolName;
      box.classList.remove("is-open");
      setSelectedSchool(item);
      refreshMeals();
    });
  });
}

async function doSchoolSearch() {
  const regionCode = qs("#regionSelect").value;
  const schoolType = qs("#schoolTypeSelect").value;
  const q = qs("#schoolSearchInput").value.trim();

  if (!regionCode) {
    setStatus("먼저 지역(교육청)을 선택해 주세요.", "error");
    openSuggest([]);
    return;
  }
  if (!q || q.length < 2) {
    setStatus("학교명을 2글자 이상 입력해 주세요.", "info");
    openSuggest([]);
    return;
  }

  const myId = ++schoolSearchAbort.id;
  setStatus("학교를 검색 중이에요…");

  try {
    const items = await searchSchools({ regionCode, schoolName: q, schoolType });
    if (myId !== schoolSearchAbort.id) return;

    if (!items.length) {
      setStatus("검색 결과가 없어요. 학교명을 조금 다르게 입력해 보세요.", "info");
      openSuggest([]);
      return;
    }

    setStatus(`검색 결과 ${items.length}개 · 목록에서 학교를 선택해 주세요.`);
    openSuggest(items);
  } catch (e) {
    if (myId !== schoolSearchAbort.id) return;
    setStatus(`학교 검색 실패: ${String(e.message || e)}`, "error");
    openSuggest([]);
  }
}

async function refreshMeals() {
  const school = selectedSchool;
  if (!school) return;

  const dateValue = qs("#dateInput").value || todayInputValue();
  const ymd = ymdFromDateInput(dateValue);
  const dateLabel = formatDateLabel(dateValue);

  const myId = ++mealAbort.id;
  setStatus("급식을 불러오는 중이에요…");
  setMealCardsLoading(dateLabel);

  try {
    const meals = await fetchMeals({ regionCode: school.atptCode, schoolCode: school.schoolCode, ymd });
    if (myId !== mealAbort.id) return;

    const map = {
      조식: meals.find((m) => m.mealName === "조식"),
      중식: meals.find((m) => m.mealName === "중식"),
      석식: meals.find((m) => m.mealName === "석식"),
    };

    renderMealCard(qs("#mealCardBreakfast"), qs("#badgeBreakfast"), map.조식 || null, dateLabel);
    renderMealCard(qs("#mealCardLunch"), qs("#badgeLunch"), map.중식 || null, dateLabel);
    renderMealCard(qs("#mealCardDinner"), qs("#badgeDinner"), map.석식 || null, dateLabel);

    setStatus(meals.length ? "급식을 불러왔어요." : "급식이 제공되지 않는 날이에요 🥲");
  } catch (e) {
    if (myId !== mealAbort.id) return;
    setStatus(`급식 조회 실패: ${String(e.message || e)}`, "error");
    setMealCardsError();
  }
}

function setMealCardsLoading(dateLabel) {
  const cards = [
    { card: qs("#mealCardBreakfast"), badge: qs("#badgeBreakfast") },
    { card: qs("#mealCardLunch"), badge: qs("#badgeLunch") },
    { card: qs("#mealCardDinner"), badge: qs("#badgeDinner") },
  ];
  for (const c of cards) {
    c.badge.textContent = dateLabel || "-";
    const body = c.card.querySelector(".mealCard__body");
    if (body) body.innerHTML = `<div class="mealCard__empty">로딩 중…</div>`;
  }
}

function setMealCardsError() {
  const cards = [qs("#mealCardBreakfast"), qs("#mealCardLunch"), qs("#mealCardDinner")];
  for (const card of cards) {
    const body = card.querySelector(".mealCard__body");
    if (body) body.innerHTML = `<div class="mealCard__empty">API 오류가 발생했어요. 잠시 후 다시 시도해 주세요.</div>`;
  }
}

function bindEvents() {
  qs("#btnSearchSchool").addEventListener("click", () => doSchoolSearch());

  qs("#schoolSearchInput").addEventListener(
    "input",
    debounce(() => {
      doSchoolSearch();
    }, 280),
  );

  qs("#schoolSearchInput").addEventListener("keydown", (e) => {
    if (e.key === "Enter") doSchoolSearch();
    if (e.key === "Escape") qs("#schoolSuggest").classList.remove("is-open");
  });

  document.addEventListener("click", (e) => {
    const suggest = qs("#schoolSuggest");
    const input = qs("#schoolSearchInput");
    if (suggest.contains(e.target) || input.contains(e.target)) return;
    suggest.classList.remove("is-open");
  });

  qs("#regionSelect").addEventListener("change", () => {
    openSuggest([]);
    qs("#schoolSearchInput").value = "";
    setStatus("지역을 선택했어요. 학교명을 입력해 검색해 보세요.");
  });

  qs("#schoolTypeSelect").addEventListener("change", () => {
    openSuggest([]);
    const q = qs("#schoolSearchInput").value.trim();
    if (q.length >= 2) doSchoolSearch();
  });

  qs("#btnFavorite").addEventListener("click", () => toggleFavorite());

  qs("#dateInput").addEventListener("change", () => {
    if (selectedSchool) refreshMeals();
  });
  qs("#btnRefreshMeal").addEventListener("click", () => refreshMeals());

  qs("#btnClearFavorites").addEventListener("click", () => {
    favorites = [];
    saveJson(STORAGE_KEYS.favorites, favorites);
    syncFavoriteButton();
    renderFavorites();
  });
  qs("#btnClearRecents").addEventListener("click", () => {
    recents = [];
    saveJson(STORAGE_KEYS.recents, recents);
    renderRecents();
  });

  // modal
  qs("#btnHelp").addEventListener("click", () => qs("#helpModal").showModal());
  qs("#btnCloseHelp").addEventListener("click", () => qs("#helpModal").close());
  qs("#helpModal").addEventListener("click", (e) => {
    if (e.target === qs("#helpModal")) qs("#helpModal").close();
  });
}

function hydrateFromStorage() {
  favorites = loadJson(STORAGE_KEYS.favorites, []);
  recents = loadJson(STORAGE_KEYS.recents, []);
  const last = loadJson(STORAGE_KEYS.lastSchool, null);
  renderFavorites();
  renderRecents();
  if (last && last.atptCode && last.schoolCode) setSelectedSchool(last);
}

function init() {
  populateRegions();
  renderAllergyLegend();
  bindEvents();
  qs("#dateInput").value = todayInputValue();

  hydrateFromStorage();

  const last = loadJson(STORAGE_KEYS.lastSchool, null);
  qs("#regionSelect").value = last?.atptCode ? last.atptCode : "B10";

  if (selectedSchool) {
    qs("#btnRefreshMeal").disabled = false;
    qs("#btnFavorite").disabled = false;
    syncFavoriteButton();
    sleep(80).then(() => refreshMeals());
    setStatus("마지막으로 본 학교를 불러왔어요.");
  } else {
    setStatus("지역과 학교 유형을 고른 뒤 학교명을 입력해 검색해 보세요.");
  }
}

init();
