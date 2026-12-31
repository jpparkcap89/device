/**
 * 율포초등학교 정보기기 유지보수 - 백엔드 (구글 시트 DB + JSON API)
 * 화면(프론트엔드): https://device.yulpo.es.kr (깃허브 jpparkcap89/device)
 *
 * 시트 구조는 기존과 같습니다.
 *  - 유지보수_DB : 상태 | 접수일 | 위치 | 접수자 | 연락처 | 고장내역 | 완료일 | 조치내용 | 사진
 *  - Settings   : 학교명 | 업체명 | (사용 안 함) | 연락처 | 방문일 | 공지
 *
 * 비밀번호는 [프로젝트 설정 > 스크립트 속성] 에 둡니다. 둘 다 있어야 로그인할 수 있습니다.
 *  - ADMIN_PASSWORD : 관리자 (연락처·사진 보기, 삭제, 설정)
 *  - USER_PASSWORD  : 사용자 (현황 보기, 수리 접수, 상태 변경, 조치 입력)
 * 이름이 _ 로 끝나는 함수는 웹 화면에서 직접 부를 수 없습니다.
 */
const SHEET_NAME = "유지보수_DB";
const SETTINGS_SHEET_NAME = "Settings";
const SITE_URL = "https://device.yulpo.es.kr";
const STATUSES = ["접수", "진행 중", "완료"];
const PW_PROP = { admin: "ADMIN_PASSWORD", user: "USER_PASSWORD" };
const SESSION_SEC = 21600; // 로그인 유지: 6시간
const MAX_FAIL = 30;       // 10분 안에 비밀번호를 이만큼 틀리면 잠시 잠금

function doGet() {
  return HtmlService.createHtmlOutput(
    '<div style="font-family:Pretendard,\'Noto Sans KR\',sans-serif;text-align:center;padding:80px 20px;color:#24324a">' +
    '<h2>🛠️ 정보기기 유지보수 앱이 새 주소로 옮겼습니다</h2>' +
    '<p><a target="_top" style="display:inline-block;margin-top:12px;padding:12px 24px;border-radius:999px;background:#3b63f6;color:#fff;text-decoration:none;font-weight:700" href="' +
    SITE_URL + '">device.yulpo.es.kr 열기</a></p></div>')
    .setTitle("정보기기 유지보수 - 새 주소 안내")
    .addMetaTag("viewport", "width=device-width, initial-scale=1");
}

function doPost(e) {
  let out;
  try {
    const req = JSON.parse(e.postData.contents);
    out = { ok: true, data: route_(String(req.action || ""), req.payload || {}, String(req.token || "")) };
  } catch (err) {
    out = { ok: false, error: err.message || String(err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

function route_(action, p, token) {
  if (action === "login") return login_(p.password);
  const role = role_(token), admin = role === "admin";
  if (!role) throw new Error("로그인이 필요합니다.");
  switch (action) {
    case "bootstrap": return { admin: admin, app: getAppData_(), list: getList_(admin), qr: password_("user") }; // qr: 접속 QR 에 넣을 사용자 비밀번호 (로그인한 뒤에만 보냄)
    case "list": return { admin: admin, list: getList_(admin) };
    case "logout": CacheService.getScriptCache().remove("ses_" + token); return {};
    case "add": return withLock_(function () { return add_(p); });
    // 상태 변경과 조치 입력은 로그인한 교직원이면 관리자 비밀번호 없이 할 수 있습니다.
    case "status": return withLock_(function () { return setStatus_(p); });
    case "note": return withLock_(function () { return setNote_(p); });
  }
  const adminActions = { remove: remove_, settings: saveSettings_ };
  if (!Object.prototype.hasOwnProperty.call(adminActions, action)) throw new Error("알 수 없는 요청입니다.");
  if (!admin) throw new Error("관리자 로그인이 필요합니다.");
  return withLock_(function () { return adminActions[action](p); });
}

/* ---------- 공통 ---------- */
function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(15000)) throw new Error("다른 작업이 진행 중입니다. 잠시 뒤 다시 시도해 주세요.");
  try { return fn(); } finally { SpreadsheetApp.flush(); lock.releaseLock(); }
}
function sheet_(name) {
  const s = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name);
  if (!s) throw new Error(name + " 시트를 찾을 수 없습니다.");
  return s;
}
// 모든 입력값 앞에 ' 를 붙여 글자 그대로 저장합니다. (1-4 가 날짜로, =A1 이 수식으로 바뀌는 것을 막음)
function text_(v, max) {
  const s = String(v === undefined || v === null ? "" : v).trim().slice(0, max || 2000);
  return s ? "'" + s : "";
}
// 예전에 날짜로 바뀌어 저장된 값(1-4 → 1월 4일)을 다시 "1-4" 로 읽습니다.
function plain_(v) {
  if (v === undefined || v === null) return "";
  return v instanceof Date ? Utilities.formatDate(v, Session.getScriptTimeZone(), "M-d") : String(v);
}
// 날짜를 yyyy-MM-dd 로 읽습니다. 잘못 입력된 값은 뜻이 분명할 때만 바로잡고, 알 수 없으면 빈칸을 돌려줍니다.
function day_(v) {
  if (v === "" || v === undefined || v === null) return "";
  let s;
  if (v instanceof Date) {
    const y = v.getFullYear();
    // 날짜 서식 칸에 20251217 처럼 숫자만 넣으면 5만 몇 년으로 바뀝니다. 원래 숫자로 되돌립니다.
    s = y > 50000 ? String(Math.round((Date.UTC(y, v.getMonth(), v.getDate()) - Date.UTC(1899, 11, 30)) / 86400000))
      : y + "-" + (v.getMonth() + 1) + "-" + v.getDate();
  } else s = String(v).trim();
  const m = /^(20\d\d)(\d\d)(\d\d)$/.exec(s)                                // 20261015
    || /^(20\d\d)\D+(\d{1,2})\D+(\d{1,2})(?!\d)/.exec(s)                    // 2026-10-15, 2026. 10. 15
    || /^(20\d\d)(\d{1,2})[-.\/](\d\d)$/.exec(s)                            // 202611-26, 20264.29
    || /^(200[2-4]\d)-(\d{1,2})-(\d{1,2})$/.exec(s);                        // 20026-05-13 (0을 한 번 더 누름)
  if (!m) return "";
  const y = Number(m[1].length === 5 ? "20" + m[1].slice(3) : m[1]), mo = Number(m[2]), d = Number(m[3]);
  const t = new Date(y, mo - 1, d);
  if (t.getMonth() !== mo - 1 || t.getDate() !== d) return "";
  return y + "-" + ("0" + mo).slice(-2) + "-" + ("0" + d).slice(-2);
}
function today_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyy-MM-dd"); }
function maskName_(s) {
  s = String(s || "").trim();
  if (s.length < 2) return s;
  if (s.length === 2) return s[0] + "○";
  return s[0] + "○".repeat(s.length - 2) + s[s.length - 1];
}
// 행 번호가 밀렸을 때 엉뚱한 행을 고치지 않도록 내용으로 만든 확인 값
function rowKey_(r) {
  const src = [day_(r[1]), r[2], r[3], r[5]].join("|");
  return Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, src, Utilities.Charset.UTF_8)).slice(0, 12);
}

/* ---------- 로그인 ---------- */
function password_(role) {
  return String(PropertiesService.getScriptProperties().getProperty(PW_PROP[role]) || "").trim();
}
// 세션에 비밀번호의 해시를 함께 적어 두어, 비밀번호를 바꾸면 기존 로그인이 모두 풀립니다.
function mark_(role) {
  const h = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, role + "|" + password_(role), Utilities.Charset.UTF_8);
  return role + "|" + Utilities.base64EncodeWebSafe(h);
}
function role_(token) {
  const v = token ? CacheService.getScriptCache().get("ses_" + token) : null;
  if (!v) return "";
  const role = v.split("|")[0];
  return PW_PROP[role] && password_(role) && v === mark_(role) ? role : "";
}
function open_(role) {
  const token = Utilities.getUuid() + Utilities.getUuid();
  CacheService.getScriptCache().put("ses_" + token, mark_(role), SESSION_SEC);
  return token;
}
function login_(pw) {
  const cache = CacheService.getScriptCache();
  const fails = Number(cache.get("fails") || 0);
  if (fails >= MAX_FAIL) throw new Error("비밀번호를 여러 번 틀려 잠시 잠겼습니다. 10분 뒤 다시 시도해 주세요.");
  const admin = password_("admin"), user = password_("user");
  if (!admin || !user) throw new Error("스크립트 속성에 ADMIN_PASSWORD 와 USER_PASSWORD 를 먼저 입력해 주세요.");
  if (admin === user) throw new Error("관리자 비밀번호와 사용자 비밀번호를 서로 다르게 정해 주세요.");
  const v = String(pw || "").trim(), role = v === admin ? "admin" : v === user ? "user" : "";
  if (!role) {
    cache.put("fails", String(fails + 1), 600);
    throw new Error("비밀번호가 틀렸습니다.");
  }
  return { token: open_(role), admin: role === "admin" };
}

/* ---------- 조회 ---------- */
function getAppData_() {
  const r = sheet_(SETTINGS_SHEET_NAME).getRange(2, 1, 1, 7).getValues()[0];
  return {
    schoolName: String(r[0] || "율포초등학교"),
    company: { name: String(r[1] || "-"), phone: String(r[3] || ""), visitDay: plain_(r[4]) || "-" },
    notices: String(r[5] || "").split("\n").map(function (n) { return n.trim(); }).filter(String)
  };
}
// 연락처와 사진 주소는 관리자에게만 보내고, 이름은 가운데를 가립니다.
function getList_(admin) {
  const rows = sheet_(SHEET_NAME).getDataRange().getValues();
  const out = [];
  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    if (!r[0] && !r[1] && !r[2] && !r[5]) continue;
    const o = {
      row: i + 1, key: rowKey_(r), status: String(r[0] || "접수"), received: day_(r[1]),
      location: plain_(r[2]), from: admin ? String(r[3] || "") : maskName_(r[3]),
      desc: plain_(r[5]), fixed: day_(r[6]), note: plain_(r[7]), hasPhoto: !!r[8]
    };
    if (admin) {
      let c = String(r[4] === undefined || r[4] === null ? "" : r[4]).trim();
      if (/^[1-9]\d{8,}$/.test(c)) c = "0" + c;
      o.contacts = c;
      o.photo = String(r[8] || "");
    }
    out.push(o);
  }
  return out;
}

/* ---------- 접수 ---------- */
function add_(p) {
  const location = text_(p.location, 100), from = text_(p.from, 50), desc = text_(p.descriptions, 2000);
  const contacts = String(p.contacts || "").trim().slice(0, 30);
  if (!location || !from || !contacts || !desc) throw new Error("필수 항목을 모두 입력해 주세요.");
  const url = p.photo && p.photo.data ? savePhoto_(p.photo) : "";
  sheet_(SHEET_NAME).appendRow(["접수", today_(), location, from, "'" + contacts, desc, "", "", url]);
  return {};
}
function savePhoto_(photo) {
  const m = /^image\/(jpeg|png|webp|gif)$/.exec(String(photo.type || ""));
  if (!m) throw new Error("사진 파일만 올릴 수 있습니다.");
  if (String(photo.data).length > 7000000) throw new Error("사진 용량이 너무 큽니다.");
  const name = "유지보수_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + "." + m[1].replace("jpeg", "jpg");
  const blob = Utilities.newBlob(Utilities.base64Decode(photo.data), photo.type, name);
  const parents = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId()).getParents();
  const file = (parents.hasNext() ? parents.next() : DriveApp.getRootFolder()).createFile(blob);
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return file.getUrl();
}

/* ---------- 상태·조치 (교직원) / 삭제·설정 (관리자) ---------- */
function checkedRow_(p) {
  const s = sheet_(SHEET_NAME), row = Number(p.row);
  if (!(row >= 2 && row <= s.getLastRow()) || Math.floor(row) !== row) throw new Error("접수 내역을 찾을 수 없습니다.");
  if (rowKey_(s.getRange(row, 1, 1, 9).getValues()[0]) !== p.key) throw new Error("목록이 바뀌었습니다. 새로 고친 뒤 다시 시도해 주세요.");
  return { s: s, row: row };
}
function setStatus_(p) {
  if (STATUSES.indexOf(p.status) < 0) throw new Error("잘못된 상태입니다.");
  const t = checkedRow_(p), cell = t.s.getRange(t.row, 7);
  t.s.getRange(t.row, 1).setValue(p.status);
  if (p.status !== "완료") cell.setValue("");
  else if (!cell.getValue()) cell.setValue(today_());
  return { fixed: day_(cell.getValue()) };
}
function setNote_(p) {
  const t = checkedRow_(p);
  t.s.getRange(t.row, 8).setValue(text_(p.note, 2000));
  return {};
}
function remove_(p) {
  const t = checkedRow_(p);
  t.s.deleteRow(t.row);
  return {};
}
function saveSettings_(p) {
  const s = sheet_(SETTINGS_SHEET_NAME);
  const na = String(p.newAdmin || "").trim(), nu = String(p.newUser || "").trim();
  if ((na && na.length < 6) || (nu && nu.length < 6)) throw new Error("새 비밀번호는 6자 이상으로 정해 주세요.");
  if ((na || password_("admin")) === (nu || password_("user"))) throw new Error("관리자 비밀번호와 사용자 비밀번호를 서로 다르게 정해 주세요.");
  s.getRange(2, 1, 1, 2).setValues([[text_(p.schoolName, 50), text_(p.companyName, 50)]]);
  s.getRange(2, 4, 1, 3).setValues([["'" + String(p.phone || "").trim().slice(0, 30), text_(p.visitDay, 100), text_(p.notices, 5000)]]);
  const next = {};
  if (na) next.ADMIN_PASSWORD = na;
  if (nu) next.USER_PASSWORD = nu;
  if (na || nu) PropertiesService.getScriptProperties().setProperties(next);
  return { app: getAppData_(), qr: password_("user"), token: na ? open_("admin") : "" };
}
