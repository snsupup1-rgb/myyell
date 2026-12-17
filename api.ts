// Myエール API（Supabase Edge Function「api」）
// ファンは LINE の IDトークン、運営・事務所・候補生はログインで発行したトークンで本人確認します。
import postgres from "npm:postgres@3.4.4";

const env = (k: string) => Deno.env.get(k) ?? "";
// 日付（date型）は "2027-02-14" の文字列のまま返す
const sql = postgres(env("SUPABASE_DB_URL"), {
  prepare: false, max: 3, idle_timeout: 20,
  types: { date: { to: 1082, from: [1082], serialize: (x: string) => x, parse: (x: string) => x } },
});
const SUPABASE_URL = env("SUPABASE_URL");
const SERVICE_KEY = env("SUPABASE_SERVICE_ROLE_KEY");
const SESSION_KEY = env("SESSION_SECRET") || SERVICE_KEY;
const ALLOWED_ORIGIN = env("ALLOWED_ORIGIN") || "*";
// 開発用：本番では絶対に設定しない
const DEV_FAKE_AUTH = env("DEV_FAKE_AUTH") === "1";

class E extends Error { constructor(public status: number, msg: string) { super(msg); } }
const fail = (status: number, msg: string): never => { throw new E(status, msg); };

const cors = {
  "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
  "Access-Control-Allow-Headers": "content-type, x-id-token, x-session, authorization, apikey, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "content-type": "application/json; charset=utf-8" } });

// ---------- 小さな道具 ----------
const enc = new TextEncoder();
const hex = (b: ArrayBuffer | Uint8Array) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
const b64u = (s: string) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64u = (s: string) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/"))));
function jstNow() { return new Date(Date.now() + 9 * 3600e3); }
// 景品の受け取り：デビュー日の当日だけ。デビューせずに辞めた子の景品は、事務所のライブがある日に無料で渡す
// used=使用済み / live=ライブの日に受け取り / tbd=デビュー日未定 / wait=デビュー日まで待ち / ready=今日受け取れる / expired=デビュー日を過ぎた
function recvState(k: { used_at?: unknown; debut?: string | null; stage?: string | null }, today = jstDay()) {
  if (k.used_at) return "used";
  if (!k.stage || k.stage === "left") return "live";
  if (!k.debut) return "tbd";
  if (today < k.debut) return "wait";
  return today === k.debut ? "ready" : "expired";
}
const STAGES = ["trainee", "debuted", "left"];
function jstDay(offsetDays = 0) { const d = jstNow(); d.setUTCDate(d.getUTCDate() + offsetDays); return d.toISOString().slice(0, 10); }
function randStr(n: number, abc = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789") {
  const r = crypto.getRandomValues(new Uint8Array(n)); let s = "";
  for (const x of r) s += abc[x % abc.length];
  return s;
}
const rand4 = () => String(crypto.getRandomValues(new Uint32Array(1))[0] % 10000).padStart(4, "0");
function str(v: unknown, max: number, name: string, required = true): string {
  const s = typeof v === "string" ? v.trim() : "";
  if (required && !s) fail(400, `${name}を入れてください`);
  if (s.length > max) fail(400, `${name}は${max}文字までです`);
  return s;
}
function uuid(v: unknown): string {
  if (typeof v !== "string" || !/^[0-9a-f-]{36}$/i.test(v)) fail(400, "IDが正しくありません");
  return v as string;
}
function randomPick<T>(a: T[]): T { return a[crypto.getRandomValues(new Uint32Array(1))[0] % a.length]; }
function randUnit() { return crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296; }

async function hmac(data: string) {
  const k = await crypto.subtle.importKey("raw", enc.encode(SESSION_KEY), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, enc.encode(data)));
}
function safeEq(a: string, b: string) {
  if (a.length !== b.length) return false;
  let r = 0; for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}
async function hashPass(pass: string, saltHex?: string) {
  const salt = saltHex ? new Uint8Array(saltHex.match(/../g)!.map((h) => parseInt(h, 16))) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${hex(salt)}$${hex(bits)}`;
}
async function checkPass(pass: string, stored: string | null) {
  if (!stored) return false;
  const [, , salt, h] = stored.split("$");
  const again = await hashPass(pass, salt);
  return safeEq(again.split("$")[3], h);
}

// ---------- 運営・事務所・候補生のトークン ----------
type Staff = { r: "ops" | "agency" | "trainee"; id: string; ag?: string; nm: string; exp: number };
async function makeSession(s: Omit<Staff, "exp">) {
  const body = b64u(JSON.stringify({ ...s, exp: Date.now() + 12 * 3600e3 }));
  return `${body}.${await hmac(body)}`;
}
async function readSession(tok: string | null): Promise<Staff> {
  if (!tok) fail(401, "ログインしてください");
  const [body, sig] = tok!.split(".");
  if (!body || !sig || !safeEq(await hmac(body), sig)) fail(401, "ログインしなおしてください");
  const s = JSON.parse(unb64u(body)) as Staff;
  if (s.exp < Date.now()) fail(401, "ログインの期限が切れました。ログインしなおしてください");
  return s;
}
const loginTries = new Map<string, { n: number; t: number }>();
function tooMany(id: string) {
  const v = loginTries.get(id); if (!v) return false;
  if (Date.now() - v.t > 15 * 60e3) { loginTries.delete(id); return false; }
  return v.n >= 8;
}
function noteFail(id: string) { const v = loginTries.get(id) ?? { n: 0, t: Date.now() }; v.n++; loginTries.set(id, v); }

// ---------- ファン（LINE）の本人確認 ----------
const idCache = new Map<string, { sub: string; name: string; t: number }>();
async function lineUser(tok: string | null, channelId = "") {
  if (!tok) fail(401, "LINEでひらいてください");
  if (DEV_FAKE_AUTH && tok!.startsWith("dev:")) { const [, sub, name] = tok!.split(":"); return { sub, name: name || "テスト" }; }
  const ck = `${channelId}|${tok}`;
  const c = idCache.get(ck); if (c && Date.now() - c.t < 5 * 60e3) return c;
  const r = await fetch("https://api.line.me/oauth2/v2.1/verify", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ id_token: tok!, client_id: channelId || env("LINE_LOGIN_CHANNEL_ID") }),
  });
  if (!r.ok) fail(401, "LINEのログインが切れました。ひらきなおしてください");
  const j = await r.json();
  const v = { sub: String(j.sub), name: String(j.name ?? ""), t: Date.now() };
  idCache.set(ck, v);
  if (idCache.size > 500) idCache.clear();
  return v;
}
// ---------- 事務所ごとのアプリ（1社ずつ独立：公式LINE・ファン・データは事務所ごと、サーバーは1つ） ----------
type Ag = { id: string; name: string; slug: string; liff_id: string; line_channel_id: string; maintenance: boolean; maint_msg: string; win_rate: number | null };
async function agencyFor(p: Record<string, unknown>, allowMaint = false) {
  const slug = String(p.ag ?? "").toLowerCase();
  if (!/^[a-z0-9-]{2,30}$/.test(slug)) fail(404, "このアプリのURLがちがいます");
  const [a] = await sql`select id, name, slug, liff_id, line_channel_id, maintenance, maint_msg, win_rate, active from agencies where slug = ${slug}`;
  if (!a || !a.active) fail(404, "このアプリのURLがちがいます");
  const [g] = await sql`select value from settings where key = 'maintenance'`;
  if (g?.value === "1") { a.maintenance = true; if (!a.maint_msg) { const [m] = await sql`select value from settings where key = 'maint_msg'`; a.maint_msg = m?.value ?? ""; } }
  if (a.maintenance && !allowMaint) fail(503, a.maint_msg || "ただいまメンテナンス中です。しばらくお待ちください");
  return a as unknown as Ag;
}
async function fanOf(req: Request, ag: Ag) {
  const u = await lineUser(req.headers.get("x-id-token"), ag.line_channel_id);
  const [f] = await sql`
    insert into fans(agency_id, line_user_id, name, invite_code) values (${ag.id}, ${u.sub}, ${u.name}, ${randStr(4) + "-" + randStr(4)})
    on conflict (agency_id, line_user_id) do update set name = excluded.name, last_seen = now()
    returning *`;
  return f as unknown as { id: string; name: string; nickname: string | null; chara: number | null; invite_code: string; invited_count: number; invited_by: string | null; bonus_spins: number };
}

// ---------- 写真 ----------
async function savePhoto(dataUrl: unknown, folder: string): Promise<string> {
  if (typeof dataUrl !== "string") fail(400, "写真が読めません");
  const m = (dataUrl as string).match(/^data:image\/(jpeg|png|webp);base64,(.+)$/);
  if (!m) fail(400, "写真は JPG・PNG・WEBP にしてください");
  const bin = Uint8Array.from(atob(m![2]), (c) => c.charCodeAt(0));
  if (bin.length > 4 * 1024 * 1024) fail(400, "写真が大きすぎます（4MBまで）");
  const ext = m![1] === "jpeg" ? "jpg" : m![1];
  const path = `${folder}/${crypto.randomUUID()}.${ext}`;
  const r = await fetch(`${SUPABASE_URL}/storage/v1/object/photos/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${SERVICE_KEY}`, apikey: SERVICE_KEY, "content-type": `image/${m![1]}`, "x-upsert": "false" },
    body: bin,
  });
  if (!r.ok) fail(500, "写真を保存できませんでした");
  return `${SUPABASE_URL}/storage/v1/object/public/photos/${path}`;
}

// ---------- スプレッドシートへの書き込み（事務所ごと） ----------
async function toSheet(agencyId: string | null, payload: Record<string, unknown>) {
  if (!agencyId) return;
  const [a] = await sql`select name, sheet_url from agencies where id = ${agencyId}`;
  const url = a?.sheet_url as string;
  if (!url || !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) return;
  const job = fetch(url, { method: "POST", headers: { "content-type": "text/plain;charset=utf-8" }, body: JSON.stringify({ ...payload, agency: a.name }), redirect: "follow" })
    .catch(() => {});
  // deno-lint-ignore no-explicit-any
  const er = (globalThis as any).EdgeRuntime;
  if (er?.waitUntil) er.waitUntil(job); else await Promise.race([job, new Promise((r) => setTimeout(r, 3000))]);
}

// ---------- 共通の読み出し ----------
async function spinsLeft(fan: { id: string; bonus_spins: number }) {
  const [s] = await sql`select used from spins where fan_id = ${fan.id} and day = ${jstDay()}`;
  const used = s?.used ?? 0;
  return Math.max(0, 1 - used) + fan.bonus_spins;
}
async function publicTrainees(agencyId: string) {
  return await sql`
    select t.id, t.name, t.debut, t.pr, t.photo_url, t.color, a.name as agency, a.id as agency_id,
      (select count(*)::int from diaries d where d.trainee_id = t.id and not d.hidden) as diaries
    from trainees t join agencies a on a.id = t.agency_id
    where t.public and t.stage <> 'left' and a.active and a.id = ${agencyId} order by t.debut nulls last, t.sort, t.created_at`;
}
async function diaryList(opts: { agencyId?: string; traineeIds?: string[]; fanId?: string; staffKey?: string; includeHidden?: boolean; limit?: number; before?: string }) {
  const lim = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  return await sql`
    select d.id, d.trainee_id, d.body, d.photo_url, d.created_at, d.hidden, t.name as trainee, t.photo_url as trainee_photo,
      (select count(*)::int from yells y where y.diary_id = d.id) as yells,
      ${opts.fanId ? sql`exists(select 1 from yells y where y.diary_id = d.id and y.fan_id = ${opts.fanId})` : sql`false`} as mine,
      ${opts.staffKey ? sql`exists(select 1 from yells y where y.diary_id = d.id and y.staff_key = ${opts.staffKey})` : sql`false`} as staff_mine
    from diaries d join trainees t on t.id = d.trainee_id join agencies a on a.id = t.agency_id
    where ${opts.includeHidden ? sql`true` : sql`not d.hidden and t.public and a.active`}
      ${opts.traineeIds ? sql`and d.trainee_id = any(${opts.traineeIds}::uuid[])` : sql``}
      ${opts.agencyId ? sql`and t.agency_id = ${opts.agencyId}` : sql``}
      ${opts.before ? sql`and d.created_at < ${opts.before}` : sql``}
    order by d.created_at desc limit ${lim}`;
}

// ---------- ファン向け ----------
async function fanAction(a: string, p: Record<string, unknown>, req: Request) {
  const ag = await agencyFor(p);
  const fan = await fanOf(req, ag);
  switch (a) {
    case "boot": {
      const oshi = await sql`select trainee_id, since, oshi_no from oshi where fan_id = ${fan.id}`;
      const [st] = await sql`select (select count(*)::int from yells where fan_id = ${fan.id}) as yells,
        (select count(*)::int from collection where fan_id = ${fan.id}) as spins`;
      return {
        fan: { name: fan.name, nickname: fan.nickname, chara: fan.chara, invite_code: fan.invite_code, invited_count: fan.invited_count, invited: !!fan.invited_by },
        agency: { name: ag.name, slug: ag.slug, liff_id: ag.liff_id },
        trainees: await publicTrainees(ag.id), oshi, spinsLeft: await spinsLeft(fan), stats: st, today: jstDay(),
        owabi: await sql`select o.trainee_id, t.name as trainee, t.photo_url as trainee_photo, t.color, a.name as agency
          from owabi o join trainees t on t.id = o.trainee_id join agencies a on a.id = t.agency_id
          where o.fan_id = ${fan.id} and o.used_at is null order by o.created_at`,
      };
    }
    case "diaries": {
      let ids: string[] | undefined;
      if (p.trainee_id) ids = [uuid(p.trainee_id)];
      else if (p.mine) {
        ids = (await sql`select trainee_id from oshi where fan_id = ${fan.id}`).map((r) => r.trainee_id as string);
        if (!ids.length) ids = undefined;
      }
      return { diaries: await diaryList({ agencyId: ag.id, traineeIds: ids, fanId: fan.id, limit: Number(p.limit) || 30, before: typeof p.before === "string" ? p.before : undefined }) };
    }
    case "owabi_spin": {
      // お詫びガチャ：辞めた推し1人につき1回。お詫び用の景品（事務所が別に設定）から必ず1つ
      const tid = uuid(p.trainee_id);
      const [o] = await sql`update owabi set used_at = now() where fan_id = ${fan.id} and trainee_id = ${tid} and used_at is null returning trainee_id`;
      if (!o) fail(400, "このお詫びガチャは引けません（もう引いたか、まだありません）");
      const [t] = await sql`select t.id, t.agency_id, t.name from trainees t where t.id = ${tid} and t.agency_id = ${ag.id}`;
      if (!t) fail(404, "この候補生は見つかりません");
      const cands = await sql`select p.* from prizes p where p.agency_id = ${t.agency_id} and p.kind = 'owabi' and p.active and p.stock > 0
        and (p.trainee_id is null or p.trainee_id = ${tid})`;
      let tk = null;
      for (const pz of [...cands].sort(() => randUnit() - 0.5)) {
        tk = await issueTicket(fan, pz as unknown as { id: string; agency_id: string; name: string }, tid);
        if (tk) break;
      }
      if (tk) {
        await sql`update owabi set ticket_no = ${tk.no} where fan_id = ${fan.id} and trainee_id = ${tid}`;
        return { result: "win", ticket: tk, owabi: true };
      }
      return { result: "thanks", trainee: t.name, owabi: true };
    }
    case "oshi": {
      const tid = uuid(p.trainee_id);
      if (p.on) {
        const [t] = await sql`select t.id from trainees t join agencies a on a.id = t.agency_id where t.id = ${tid} and t.agency_id = ${ag.id} and t.public and t.stage <> 'left' and a.active`;
        if (!t) fail(404, "この候補生は見つかりません");
        const row = await sql.begin(async (tx) => {
          const [have] = await tx`select since, oshi_no from oshi where fan_id = ${fan.id} and trainee_id = ${tid}`;
          if (have) return have;
          const [{ oshi_seq }] = await tx`update trainees set oshi_seq = oshi_seq + 1 where id = ${tid} returning oshi_seq`;
          const [o] = await tx`insert into oshi(fan_id, trainee_id, since, oshi_no) values (${fan.id}, ${tid}, ${jstDay()}, ${oshi_seq}) returning since, oshi_no`;
          return o;
        });
        return { oshi: { trainee_id: tid, ...row } };
      }
      await sql`delete from oshi where fan_id = ${fan.id} and trainee_id = ${tid}`;
      return { oshi: null };
    }
    case "yell": {
      const did = uuid(p.diary_id);
      const [d] = await sql`select d.id from diaries d join trainees t on t.id = d.trainee_id where d.id = ${did} and t.agency_id = ${ag.id} and not d.hidden and t.public`;
      if (!d) fail(404, "この日記は見つかりません");
      const r = await sql`insert into yells(diary_id, fan_id) values (${did}, ${fan.id}) on conflict do nothing returning id`;
      const [{ n }] = await sql`select count(*)::int as n from yells where diary_id = ${did}`;
      return { ok: r.length > 0, yells: n };
    }
    case "spin": return await spin(fan, ag);
    case "collection": {
      const items = await sql`
        select c.id, c.body, c.ticket_no, c.created_at, c.trainee_id, t.name as trainee, t.photo_url as trainee_photo, t.color,
          k.prize, k.expires, k.usable_from, k.used_at, k.won_at, a.name as agency, t.debut, t.stage
        from collection c left join trainees t on t.id = c.trainee_id left join tickets k on k.no = c.ticket_no
        left join agencies a on a.id = k.agency_id
        where c.fan_id = ${fan.id} order by c.created_at desc limit 200`;
      const today = jstDay();
      return { items: items.map((i) => i.ticket_no ? { ...i, recv: recvState(i, today) } : i) };
    }
    case "register": {
      const nickname = str(p.nickname, 12, "ニックネーム");
      const chara = Math.trunc(Number(p.chara));
      if (!(chara >= 1 && chara <= 10)) fail(400, "キャラを選んでください");
      await sql`update fans set nickname = ${nickname}, chara = ${chara} where id = ${fan.id}`;
      return { ok: true, nickname, chara };
    }
    case "saved": {
      const cid = Number(p.id);
      if (!Number.isInteger(cid) || cid <= 0) fail(400, "IDが正しくありません");
      const r = await sql`update collection set saved = true where id = ${cid} and fan_id = ${fan.id} and not saved returning hitokoto_id`;
      if (r.length && r[0].hitokoto_id) await sql`update hitokoto set saves = saves + 1 where id = ${r[0].hitokoto_id}`;
      return { ok: true };
    }
    case "invite": {
      const code = str(p.code, 12, "紹介コード").toUpperCase();
      if (fan.invited_by) fail(400, "紹介コードはもう使っています");
      if (code === fan.invite_code) fail(400, "自分のコードは使えません");
      const [inv] = await sql`select id from fans where invite_code = ${code} and agency_id = ${ag.id}`;
      if (!inv) fail(404, "紹介コードが見つかりません");
      await sql.begin(async (tx) => {
        const r = await tx`update fans set invited_by = ${inv.id}, bonus_spins = bonus_spins + 1 where id = ${fan.id} and invited_by is null returning id`;
        if (!r.length) fail(400, "紹介コードはもう使っています");
        await tx`update fans set bonus_spins = bonus_spins + 1, invited_count = invited_count + 1 where id = ${inv.id}`;
      });
      return { ok: true };
    }
  }
  fail(400, "知らない操作です");
}

// 景品チケットを1枚出す（在庫を1つ減らして、台帳・コレクション・スプレッドシートに記録）
async function issueTicket(fan: { id: string; name: string; nickname: string | null }, pz: { id: string; agency_id: string; name: string }, tid: string | null) {
  const [{ ok: got }] = await sql`select take_prize(${pz.id}) as ok`;
  if (!got) return null;
  // 景品の受け渡しはデビュー日の当日だけ（デビュー日が変わったら、受け取り日も一緒に変わる）
  const [dt] = tid ? await sql`select debut, stage from trainees where id = ${tid}` : [null];
  const debut = dt?.stage === "left" ? null : (dt?.debut as string | null) ?? null;
  const exp = debut ?? jstDay();
  let no = "";
  for (let i = 0; i < 5; i++) {
    no = `MY-${rand4()}-${rand4()}`;
    const r = await sql`insert into tickets(no, fan_id, fan_name, agency_id, trainee_id, prize, expires, usable_from)
      values (${no}, ${fan.id}, ${fan.nickname || fan.name}, ${pz.agency_id}, ${tid}, ${pz.name}, ${exp}, ${debut}) on conflict do nothing returning no`;
    if (r.length) break; no = "";
  }
  if (!no) return null;
  await sql`insert into collection(fan_id, trainee_id, ticket_no) values (${fan.id}, ${tid}, ${no})`;
  const [tk] = await sql`select k.*, t.name as trainee, t.photo_url as trainee_photo, t.color, a.name as agency, t.debut, t.stage
    from tickets k left join trainees t on t.id = k.trainee_id left join agencies a on a.id = k.agency_id where k.no = ${no}`;
  const left = dt?.stage === "left";
  await toSheet(pz.agency_id, { type: "win", no, prize: pz.name, trainee: tk.trainee ?? "", fan: fan.nickname || fan.name, won: jstDay(),
    from: left ? "ライブがある日" : debut ?? "デビュー日（未定）", expires: left ? "ライブがある日（無料）" : "当日のみ" });
  return { ...tk, recv: recvState(tk) };
}

// 推しが辞めたとき：推していたファンに「お詫びガチャ」を1回ずつ渡し、LINEでお知らせする
async function onLeft(tid: string) {
  const [t] = await sql`select t.name, a.name as agency, a.line_token, a.liff_id from trainees t join agencies a on a.id = t.agency_id where t.id = ${tid}`;
  const got = await sql`insert into owabi(fan_id, trainee_id) select fan_id, trainee_id from oshi where trainee_id = ${tid}
    on conflict do nothing returning fan_id`;
  const ids = got.map((r) => r.fan_id as string);
  let notified = 0;
  const tok = (t.line_token as string) || env("LINE_MESSAGING_TOKEN"); // 事務所ごとの公式LINEから送る
  if (tok && ids.length) {
    const users = (await sql`select line_user_id from fans where id = any(${ids}::uuid[])`).map((r) => r.line_user_id as string);
    const app = t.liff_id ? `https://liff.line.me/${t.liff_id}` : env("APP_URL");
    const text = `【Myエール】${t.name}さん（${t.agency}）は、活動を終えることになりました。\nこれまで応援してくださり、本当にありがとうございました。\n\nお詫びとして「お詫びガチャ」を1回引けます。${app ? `\n${app}` : "アプリを開いて、ガチャの画面から引いてください。"}`;
    for (let i = 0; i < users.length; i += 500) {
      const r = await fetch("https://api.line.me/v2/bot/message/multicast", {
        method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json", "X-Line-Retry-Key": crypto.randomUUID() },
        body: JSON.stringify({ to: users.slice(i, i + 500), messages: [{ type: "text", text }] }),
      });
      if (r.ok) notified += Math.min(500, users.length - i);
    }
  }
  return { granted: ids.length, notified, line: !!tok };
}

async function spin(fan: { id: string; name: string; nickname: string | null }, ag: Ag) {
  // 景品はデビュー日に渡すので、デビュー日を過ぎた推しの景品は出さない
  const oshiT = (await sql`select o.trainee_id, t.agency_id from oshi o join trainees t on t.id = o.trainee_id
    join agencies a on a.id = t.agency_id where o.fan_id = ${fan.id} and t.public and t.stage = 'trainee' and a.active
    and (t.debut is null or t.debut >= ${jstDay()})`) as unknown as { trainee_id: string; agency_id: string }[];
  const ok = await sql`select use_spin(${fan.id}, ${jstDay()}) as ok`;
  if (!ok[0].ok) fail(400, "今日のガチャはおわりです。また明日！");
  const [{ value }] = await sql`select value from settings where key = 'win_rate'`;
  const rate = Math.min(Math.max(Number(ag.win_rate ?? value) || 0, 0), 1); // 事務所ごとの確率（未設定なら全体の確率）
  const tIds = oshiT.map((o) => o.trainee_id), aIds = [...new Set(oshiT.map((o) => o.agency_id))];
  let result: Record<string, unknown> | null = null;
  if (aIds.length && randUnit() < rate) { // 当たりは推しの事務所の景品だけ
    const cands = await sql`select p.* from prizes p join agencies a on a.id = p.agency_id
      where p.active and p.kind = 'normal' and p.stock > 0 and a.active
      ${aIds.length ? sql`and p.agency_id = any(${aIds}::uuid[]) and (p.trainee_id is null or p.trainee_id = any(${tIds}::uuid[]))` : sql``}`;
    if (cands.length) {
      const pz = randomPick(cands as unknown as { id: string; agency_id: string; trainee_id: string | null; name: string }[]);
      const tid = pz.trainee_id ?? (oshiT.find((o) => o.agency_id === pz.agency_id)?.trainee_id ?? null);
      const tk = await issueTicket(fan, pz, tid);
      if (tk) result = { result: "win", ticket: tk };
    }
  }
  if (!result) {
    const pool = await sql`select h.id, h.body, h.trainee_id, t.name as trainee, t.photo_url as trainee_photo, t.color
      from hitokoto h join trainees t on t.id = h.trainee_id join agencies a on a.id = t.agency_id
      where h.status = 'approved' and t.public and a.active and t.agency_id = ${ag.id}
      ${tIds.length ? sql`and h.trainee_id = any(${tIds}::uuid[])` : sql``}`;
    if (pool.length) {
      const h = randomPick(pool as unknown as { id: string; body: string; trainee_id: string }[]);
      const [c] = await sql`insert into collection(fan_id, trainee_id, hitokoto_id, body) values (${fan.id}, ${h.trainee_id}, ${h.id}, ${h.body}) returning id`;
      result = { result: "msg", hitokoto: h, collection_id: Number(c.id) };
    } else {
      result = { result: "msg", hitokoto: null };
    }
  }
  const [f] = await sql`select id, bonus_spins from fans where id = ${fan.id}`;
  return { ...result, spinsLeft: await spinsLeft(f as unknown as { id: string; bonus_spins: number }), date: jstDay() };
}

// ---------- 運営・事務所・候補生 ----------
function need(s: Staff, ...roles: Staff["r"][]) { if (!roles.includes(s.r)) fail(403, "この操作はできません"); }
async function agencyScope(s: Staff, agencyId: string) { if (s.r === "agency" && s.id !== agencyId) fail(403, "ほかの事務所のデータは触れません"); if (s.r === "trainee" && s.ag !== agencyId) fail(403, "この操作はできません"); }
async function traineeScope(s: Staff, traineeId: string) {
  const [t] = await sql`select id, agency_id from trainees where id = ${traineeId}`;
  if (!t) fail(404, "候補生が見つかりません");
  if (s.r === "agency" && t.agency_id !== s.id) fail(403, "ほかの事務所の候補生です");
  if (s.r === "trainee" && t.id !== s.id) fail(403, "この操作はできません");
  return t;
}

async function staffAction(a: string, p: Record<string, unknown>, req: Request) {
  if (a === "login") {
    const id = str(p.id, 40, "ログインID"), pass = str(p.pass, 100, "パスワード");
    if (tooMany(id)) fail(429, "何度もまちがえたので、15分ほど待ってください");
    let s: Omit<Staff, "exp"> | null = null;
    if (id.toLowerCase() === "bizlab") {
      const op = env("OPS_PASSWORD");
      if (op && op.length >= 8 && safeEq(pass, op)) s = { r: "ops", id: "ops", nm: "BizLab運営" };
    } else {
      const [ag] = await sql`select id, name, pass_hash from agencies where login_id = ${id} and active`;
      if (ag && await checkPass(pass, ag.pass_hash)) s = { r: "agency", id: ag.id, nm: ag.name };
      if (!s) {
        const [t] = await sql`select t.id, t.name, t.agency_id, t.pass_hash from trainees t join agencies a on a.id = t.agency_id where t.login_id = ${id} and t.stage <> 'left' and a.active`;
        if (t && await checkPass(pass, t.pass_hash)) s = { r: "trainee", id: t.id, ag: t.agency_id, nm: t.name };
      }
    }
    if (!s) { noteFail(id); await new Promise((r) => setTimeout(r, 600)); fail(401, "IDかパスワードがちがいます"); }
    loginTries.delete(id);
    return { token: await makeSession(s!), role: s!.r, name: s!.nm, id: s!.id, agency_id: s!.ag ?? (s!.r === "agency" ? s!.id : null) };
  }

  const s = await readSession(req.headers.get("x-session"));
  const staffKey = s.r === "ops" ? "ops" : s.r === "agency" ? `ag:${s.id}` : null;

  switch (a) {
    // ----- ダッシュボード -----
    case "dash": {
      need(s, "ops", "agency");
      const ag = s.r === "agency" ? s.id : null;
      const tf = ag ? sql`and t.agency_id = ${ag}` : sql``;
      const [c] = await sql`select
        ${ag ? sql`(select count(distinct o.fan_id)::int from oshi o join trainees t on t.id = o.trainee_id where t.agency_id = ${ag})` : sql`(select count(*)::int from fans)`} as fans,
        ${ag ? sql`(select count(distinct o.fan_id)::int from oshi o join trainees t on t.id = o.trainee_id where t.agency_id = ${ag} and o.created_at >= now() - interval '1 day')` : sql`(select count(*)::int from fans where created_at >= now() - interval '1 day')`} as fans_new,
        (select count(*)::int from oshi o join trainees t on t.id = o.trainee_id where true ${tf}) as oshi,
        (select count(*)::int from yells y join diaries d on d.id = y.diary_id join trainees t on t.id = d.trainee_id where y.created_at >= ${jstDay() + "T00:00:00+09:00"} ${tf}) as yells_today,
        (select count(*)::int from diaries d join trainees t on t.id = d.trainee_id where d.created_at >= ${jstDay() + "T00:00:00+09:00"} ${tf}) as diaries_today,
        ${ag ? sql`0` : sql`(select coalesce(sum(used),0)::int from spins where day = ${jstDay()})`} as spins_today,
        (select count(*)::int from tickets k where k.used_at is null ${ag ? sql`and k.agency_id = ${ag}` : sql``}) as tickets_open,
        (select count(*)::int from hitokoto h join trainees t on t.id = h.trainee_id where h.status = 'pending' ${tf}) as hito_pending`;
      const days = await sql`select to_char((created_at at time zone 'Asia/Tokyo')::date, 'MM/DD') as d, count(*)::int as n
        from fans where created_at >= now() - interval '7 days' group by 1 order by 1`;
      const status = await sql`select t.id, t.name, a.name as agency, t.public, t.stage,
          (select max(created_at) from diaries d where d.trainee_id = t.id) as last_diary,
          (select count(*)::int from yells y join diaries d on d.id = y.diary_id where d.trainee_id = t.id) as yells,
          (select count(*)::int from oshi o where o.trainee_id = t.id) as oshi
        from trainees t join agencies a on a.id = t.agency_id where a.active ${tf} order by a.name, t.sort, t.name`;
      return { counts: c, days, status, today: jstDay() };
    }
    // ----- 分析（事務所ごと） -----
    case "analytics": {
      need(s, "ops", "agency");
      const ag = s.r === "agency" ? s.id : (p.agency_id ? uuid(p.agency_id) : null);
      const tf = ag ? sql`and t.agency_id = ${ag}` : sql``;
      const d7 = jstDay(-6), d30 = jstDay(-29), d14 = jstDay(-13);
      const jd = (col: string) => sql`(${sql(col)} at time zone 'Asia/Tokyo')::date`;
      const days = await sql`
        with d as (select generate_series(${d30}::date, ${jstDay()}::date, interval '1 day')::date as day),
        y as (select ${jd("y.created_at")} as day, y.fan_id, y.staff_key from yells y join diaries di on di.id = y.diary_id join trainees t on t.id = di.trainee_id where y.created_at >= ${d30 + "T00:00:00+09:00"} ${tf}),
        o as (select o.since as day from oshi o join trainees t on t.id = o.trainee_id where o.since >= ${d30} ${tf}),
        di as (select ${jd("di.created_at")} as day from diaries di join trainees t on t.id = di.trainee_id where di.created_at >= ${d30 + "T00:00:00+09:00"} ${tf}),
        g as (select ${jd("c.created_at")} as day from collection c join trainees t on t.id = c.trainee_id where c.created_at >= ${d30 + "T00:00:00+09:00"} ${tf})
        select to_char(d.day, 'YYYY-MM-DD') as day,
          (select count(*)::int from y where y.day = d.day and y.fan_id is not null) as yells,
          (select count(*)::int from y where y.day = d.day and y.staff_key is not null) as staff_yells,
          (select count(distinct y.fan_id)::int from y where y.day = d.day and y.fan_id is not null) as active_fans,
          (select count(*)::int from o where o.day = d.day) as new_oshi,
          (select count(*)::int from di where di.day = d.day) as diaries,
          (select count(*)::int from g where g.day = d.day) as gacha
        from d order by d.day`;
      const trainees = await sql`select t.id, t.name, t.photo_url, t.debut, t.public, t.stage,
          (select count(*)::int from oshi o where o.trainee_id = t.id) as oshi,
          (select count(*)::int from oshi o where o.trainee_id = t.id and o.since >= ${d7}) as oshi_7d,
          (select count(*)::int from yells y join diaries d on d.id = y.diary_id where d.trainee_id = t.id) as yells,
          (select count(*)::int from yells y join diaries d on d.id = y.diary_id where d.trainee_id = t.id and y.created_at >= ${d7 + "T00:00:00+09:00"}) as yells_7d,
          (select count(*)::int from yells y join diaries d on d.id = y.diary_id where d.trainee_id = t.id and y.created_at >= ${d14 + "T00:00:00+09:00"} and y.created_at < ${d7 + "T00:00:00+09:00"}) as yells_prev7d,
          (select count(*)::int from diaries d where d.trainee_id = t.id) as diaries,
          (select count(*)::int from diaries d where d.trainee_id = t.id and d.created_at >= ${d30 + "T00:00:00+09:00"}) as diaries_30d,
          (select count(distinct ${jd("d.created_at")})::int from diaries d where d.trainee_id = t.id and d.created_at >= ${d30 + "T00:00:00+09:00"}) as diary_days_30,
          (select count(*)::int from yells y join diaries d on d.id = y.diary_id where d.trainee_id = t.id and d.created_at >= ${d30 + "T00:00:00+09:00"}) as yells_on_30d_diaries,
          (select max(created_at) from diaries d where d.trainee_id = t.id) as last_diary,
          (select count(*)::int from hitokoto h where h.trainee_id = t.id and h.status = 'approved') as hito_ok,
          (select coalesce(sum(h.saves), 0)::int from hitokoto h where h.trainee_id = t.id) as hito_saves
        from trainees t join agencies a on a.id = t.agency_id where a.active ${tf} order by t.sort, t.created_at`;
      const topHito = await sql`select h.body, t.name as trainee, h.saves,
          (select count(*)::int from collection c where c.hitokoto_id = h.id) as draws
        from hitokoto h join trainees t on t.id = h.trainee_id where h.status = 'approved' ${tf}
        order by h.saves desc, draws desc limit 8`;
      const topDiaries = await sql`select d.id, d.body, d.created_at, t.name as trainee,
          (select count(*)::int from yells y where y.diary_id = d.id) as yells
        from diaries d join trainees t on t.id = d.trainee_id where not d.hidden and d.created_at >= ${d30 + "T00:00:00+09:00"} ${tf}
        order by yells desc, d.created_at desc limit 5`;
      const [ow] = await sql`select count(*)::int as granted, count(o.used_at)::int as used from owabi o join trainees t on t.id = o.trainee_id
        where true ${ag ? sql`and t.agency_id = ${ag}` : sql``}`;
      const prizes = await sql`select k.prize, count(*)::int as won, count(k.used_at)::int as used,
          count(*) filter (where k.used_at is null and t.stage in ('trainee','debuted') and t.debut < ${jstDay()})::int as expired
        from tickets k left join trainees t on t.id = k.trainee_id where true ${ag ? sql`and k.agency_id = ${ag}` : sql``}
        group by k.prize order by won desc`;
      const [fans] = await sql`select
          (select count(distinct o.fan_id)::int from oshi o join trainees t on t.id = o.trainee_id where true ${tf}) as fans,
          (select count(distinct o.fan_id)::int from oshi o join trainees t on t.id = o.trainee_id where o.since >= ${d7} ${tf}) as fans_new_7d,
          (select count(distinct y.fan_id)::int from yells y join diaries d on d.id = y.diary_id join trainees t on t.id = d.trainee_id where y.fan_id is not null and y.created_at >= ${d7 + "T00:00:00+09:00"} ${tf}) as active_7d,
          (select count(distinct y.fan_id)::int from yells y join diaries d on d.id = y.diary_id join trainees t on t.id = d.trainee_id where y.fan_id is not null and y.created_at >= ${d14 + "T00:00:00+09:00"} and y.created_at < ${d7 + "T00:00:00+09:00"} ${tf}) as active_prev7d`;
      return { days, trainees, topHito, topDiaries, prizes, owabi: ow, fans, today: jstDay() };
    }
    // ----- 事務所 -----
    case "agencies": {
      need(s, "ops");
      return { agencies: await sql`select a.id, a.name, a.slug, a.contact, a.sheet_url, a.login_id, a.active, a.created_at,
        (select count(*)::int from trainees t where t.agency_id = a.id) as trainees from agencies a order by a.created_at` };
    }
    case "agency_save": {
      need(s, "ops");
      const name = str(p.name, 60, "事務所名"), contact = str(p.contact, 200, "連絡先", false), sheet = str(p.sheet_url, 300, "スプレッドシートURL", false);
      if (sheet && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(sheet)) fail(400, "スプレッドシートURLは Apps Script の「ウェブアプリ」のURL（https://script.google.com/macros/s/…/exec）にしてください");
      const active = p.active !== false;
      if (p.id) {
        const [r] = await sql`update agencies set name = ${name}, contact = ${contact}, sheet_url = ${sheet}, active = ${active} where id = ${uuid(p.id)} returning id`;
        if (!r) fail(404, "事務所が見つかりません");
        return { id: r.id };
      }
      const [r] = await sql`insert into agencies(name, contact, sheet_url, active) values (${name}, ${contact}, ${sheet}, ${active}) returning id`;
      return { id: r.id };
    }
    case "agency_issue": {
      need(s, "ops");
      const id = uuid(p.id), pass = randStr(10);
      const [cur] = await sql`select login_id from agencies where id = ${id}`;
      if (!cur) fail(404, "事務所が見つかりません");
      const login = cur.login_id || `A${randStr(5)}`;
      await sql`update agencies set login_id = ${login}, pass_hash = ${await hashPass(pass)} where id = ${id}`;
      return { login_id: login, pass };
    }
    // ----- 候補生 -----
    case "trainees": {
      need(s, "ops", "agency");
      const ag = s.r === "agency" ? s.id : (p.agency_id ? uuid(p.agency_id) : null);
      return { trainees: await sql`select t.id, t.agency_id, a.name as agency, t.name, t.debut, t.pr, t.photo_url, t.color, t.public, t.stage, t.sort, t.login_id,
        (select count(*)::int from oshi o where o.trainee_id = t.id) as oshi
        from trainees t join agencies a on a.id = t.agency_id ${ag ? sql`where t.agency_id = ${ag}` : sql``} order by a.name, t.sort, t.created_at` };
    }
    case "trainee_save": {
      need(s, "ops");
      const agencyId = uuid(p.agency_id), name = str(p.name, 40, "名前"), pr = str(p.pr, 300, "ひとこと紹介", false);
      const debut = typeof p.debut === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.debut) ? p.debut : null;
      const color = typeof p.color === "string" && /^#[0-9a-fA-F]{6}$/.test(p.color) ? p.color : "#E8487D";
      const sort = Number.isFinite(Number(p.sort)) ? Math.trunc(Number(p.sort)) : 0;
      const stage = STAGES.includes(String(p.stage)) ? String(p.stage) : "trainee";
      const pub = p.public === true && stage !== "left";
      const [before] = p.id ? await sql`select stage from trainees where id = ${uuid(p.id)}` : [null];
      const photo = p.photo ? await savePhoto(p.photo, "trainees") : null;
      if (p.id) {
        const [r] = await sql`update trainees set agency_id = ${agencyId}, name = ${name}, pr = ${pr}, debut = ${debut}, color = ${color}, sort = ${sort}, public = ${pub}, stage = ${stage}
          ${photo ? sql`, photo_url = ${photo}` : sql``} where id = ${uuid(p.id)} returning id`;
        if (r && stage === "left" && before?.stage !== "left") await onLeft(r.id);
        if (!r) fail(404, "候補生が見つかりません");
        return { id: r.id };
      }
      const [r] = await sql`insert into trainees(agency_id, name, pr, debut, color, sort, public, stage, photo_url)
        values (${agencyId}, ${name}, ${pr}, ${debut}, ${color}, ${sort}, ${pub}, ${stage}, ${photo ?? ""}) returning id`;
      return { id: r.id };
    }
    case "trainee_stage": {
      // 事務所も、自分の候補生の「デビュー済み・辞めた」を切りかえられる。データは消さずに分析に残す
      need(s, "ops", "agency");
      const t = await traineeScope(s, uuid(p.id));
      const stage = STAGES.includes(String(p.stage)) ? String(p.stage) : fail(400, "状態がちがいます");
      const [before] = await sql`select stage from trainees where id = ${t.id}`;
      await sql`update trainees set stage = ${stage}, public = ${stage === "left" ? false : sql`public`} where id = ${t.id}`;
      const owabi = stage === "left" && before.stage !== "left" ? await onLeft(t.id) : null;
      return { ok: true, owabi };
    }
    case "trainee_issue": {
      need(s, "ops", "agency");
      const id = uuid(p.id); const t = await traineeScope(s, id);
      const pass = randStr(8);
      const [cur] = await sql`select login_id from trainees where id = ${t.id}`;
      const login = cur.login_id || `T${randStr(5)}`;
      await sql`update trainees set login_id = ${login}, pass_hash = ${await hashPass(pass)} where id = ${t.id}`;
      return { login_id: login, pass };
    }
    // ----- 日記 -----
    case "diaries": {
      let ids: string[] | undefined;
      if (s.r === "trainee") ids = [s.id];
      else if (p.trainee_id) { await traineeScope(s, uuid(p.trainee_id)); ids = [p.trainee_id as string]; }
      else if (s.r === "agency") ids = (await sql`select id from trainees where agency_id = ${s.id}`).map((r) => r.id as string);
      if (ids && !ids.length) return { diaries: [] };
      return { diaries: await diaryList({ traineeIds: ids, staffKey: staffKey ?? undefined, includeHidden: true, limit: Number(p.limit) || 50, before: typeof p.before === "string" ? p.before : undefined }) };
    }
    case "diary_add": {
      const tid = s.r === "trainee" ? s.id : uuid(p.trainee_id);
      await traineeScope(s, tid);
      // 写メ日記：写真は必ず1枚、コメントはなくてもOK
      if (!p.photo) fail(400, "写真をえらんでください");
      const body = str(p.body, 1000, "コメント", false);
      const photo = await savePhoto(p.photo, "diaries");
      const [r] = await sql`insert into diaries(trainee_id, body, photo_url, written_by) values (${tid}, ${body}, ${photo}, ${s.r}) returning id`;
      return { id: r.id };
    }
    case "diary_hide": {
      need(s, "ops", "agency");
      const [d] = await sql`select trainee_id from diaries where id = ${uuid(p.id)}`;
      if (!d) fail(404, "日記が見つかりません");
      await traineeScope(s, d.trainee_id);
      await sql`update diaries set hidden = ${p.hidden === true} where id = ${p.id as string}`;
      return { ok: true };
    }
    case "staff_yell": {
      need(s, "ops", "agency");
      const [d] = await sql`select trainee_id from diaries where id = ${uuid(p.diary_id)}`;
      if (!d) fail(404, "日記が見つかりません");
      await traineeScope(s, d.trainee_id);
      const r = await sql`insert into yells(diary_id, staff_key) values (${p.diary_id as string}, ${staffKey}) on conflict do nothing returning id`;
      return { ok: r.length > 0 };
    }
    // ----- ひとこと -----
    case "hito": {
      const st = typeof p.status === "string" && ["pending", "approved", "rejected"].includes(p.status) ? p.status : null;
      const f = s.r === "trainee" ? sql`and h.trainee_id = ${s.id}` : s.r === "agency" ? sql`and t.agency_id = ${s.id}` : sql``;
      return { items: await sql`select h.id, h.body, h.status, h.created_at, h.trainee_id, t.name as trainee, t.photo_url as trainee_photo, a.name as agency
        from hitokoto h join trainees t on t.id = h.trainee_id join agencies a on a.id = t.agency_id
        where true ${f} ${st ? sql`and h.status = ${st}` : sql``} order by h.created_at desc limit 300` };
    }
    case "hito_add": {
      const tid = s.r === "trainee" ? s.id : uuid(p.trainee_id);
      await traineeScope(s, tid);
      const body = str(p.body, 60, "ひとこと");
      const status = s.r === "trainee" ? "pending" : "approved";
      const [r] = await sql`insert into hitokoto(trainee_id, body, status) values (${tid}, ${body}, ${status}) returning id, status`;
      return r;
    }
    case "hito_set": {
      need(s, "ops", "agency");
      const [h] = await sql`select trainee_id from hitokoto where id = ${uuid(p.id)}`;
      if (!h) fail(404, "ひとことが見つかりません");
      await traineeScope(s, h.trainee_id);
      const st = p.status === "approved" ? "approved" : p.status === "rejected" ? "rejected" : fail(400, "状態がちがいます");
      await sql`update hitokoto set status = ${st as string} where id = ${p.id as string}`;
      return { ok: true };
    }
    // ----- 景品・確率 -----
    case "prizes": {
      need(s, "ops", "agency");
      const [w] = await sql`select value from settings where key = 'win_rate'`;
      return { win_rate: Number(w?.value ?? 0), prizes: await sql`select p.*, a.name as agency, t.name as trainee from prizes p join agencies a on a.id = p.agency_id
        left join trainees t on t.id = p.trainee_id ${s.r === "agency" ? sql`where p.agency_id = ${s.id}` : sql``} order by a.name, p.created_at` };
    }
    case "prize_save": {
      need(s, "ops", "agency");
      const agencyId = s.r === "agency" ? s.id : uuid(p.agency_id);
      const name = str(p.name, 60, "景品名"), stock = Math.max(0, Math.min(100000, Math.trunc(Number(p.stock) || 0)));
      const tid = p.trainee_id ? uuid(p.trainee_id) : null;
      if (tid) { const t = await traineeScope(s, tid); if (t.agency_id !== agencyId) fail(400, "候補生と事務所が合いません"); }
      const active = p.active !== false;
      const kind = p.kind === "owabi" ? "owabi" : "normal"; // owabi＝推しが辞めたときの「お詫びガチャ」用
      if (p.id) {
        const [r] = await sql`update prizes set name = ${name}, stock = ${stock}, trainee_id = ${tid}, active = ${active}, kind = ${kind}
          where id = ${uuid(p.id)} and agency_id = ${agencyId} returning id`;
        if (!r) fail(404, "景品が見つかりません");
        return { id: r.id };
      }
      const [r] = await sql`insert into prizes(agency_id, trainee_id, name, stock, active, kind) values (${agencyId}, ${tid}, ${name}, ${stock}, ${active}, ${kind}) returning id`;
      return { id: r.id };
    }
    case "win_rate": {
      need(s, "ops");
      const v = Number(p.value);
      if (!(v >= 0 && v <= 1)) fail(400, "当たりの確率は0〜100%で入れてください");
      await sql`insert into settings(key, value) values ('win_rate', ${String(v)}) on conflict (key) do update set value = excluded.value`;
      return { ok: true };
    }
    // ----- チケット台帳 -----
    case "tickets": {
      need(s, "ops", "agency");
      const ag = s.r === "agency" ? s.id : (p.agency_id ? uuid(p.agency_id) : null);
      const rows = await sql`select k.no, k.prize, k.fan_name, k.won_at, k.used_at, a.name as agency, t.name as trainee, t.debut, t.stage
        from tickets k left join agencies a on a.id = k.agency_id left join trainees t on t.id = k.trainee_id
        ${ag ? sql`where k.agency_id = ${ag}` : sql``} order by k.won_at desc limit 2000`;
      const today = jstDay();
      return { tickets: rows.map((k) => ({ ...k, recv: recvState(k, today) })) };
    }
    case "ticket_use": {
      need(s, "ops", "agency");
      const no = str(p.no, 20, "チケット番号").toUpperCase();
      const [k] = await sql`select k.agency_id, k.prize, k.fan_name, k.used_at, t.debut, t.stage
        from tickets k left join trainees t on t.id = k.trainee_id where k.no = ${no}`;
      if (!k) fail(404, "このチケット番号はありません");
      if (s.r === "agency" && k.agency_id !== s.id) fail(403, "ほかの事務所のチケットです");
      if (p.used !== false) {
        const st = recvState({ debut: k.debut, stage: k.stage }), d = String(k.debut ?? "").replace(/-/g, "/");
        if (st === "wait") fail(400, `この景品は ${d}（デビュー日）にお渡しします`);
        if (st === "tbd") fail(400, "デビュー日がまだ決まっていないので、お渡しできません");
        if (st === "expired") fail(400, `受け取りはデビュー日（${d}）だけでした`);
      }
      const used = p.used !== false;
      await sql`update tickets set used_at = ${used ? sql`now()` : null} where no = ${no}`;
      await toSheet(k.agency_id, { type: used ? "used" : "unused", no });
      return { ok: true, no, prize: k.prize, fan: k.fan_name, was_used: !!k.used_at };
    }
    // ----- 配信（LINE の全員送信） -----
    case "broadcast": {
      need(s, "ops");
      const text = str(p.text, 500, "メッセージ");
      const [ba] = await sql`select line_token from agencies where id = ${uuid(p.agency_id)}`;
      if (!ba) fail(400, "配信する事務所を選んでください");
      const tok = (ba.line_token as string) || "";
      if (!tok) fail(400, "この事務所の公式LINEの配信設定がまだです（保守センターで設定）");
      const r = await fetch("https://api.line.me/v2/bot/message/broadcast", {
        method: "POST", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json", "X-Line-Retry-Key": crypto.randomUUID() },
        body: JSON.stringify({ messages: [{ type: "text", text }] }),
      });
      if (!r.ok) fail(502, `LINEに送れませんでした（${r.status}）`);
      return { ok: true };
    }
    // ----- 保守センター（BizLabだけ）：全事務所の状態・LINE設定・メンテナンス -----
    case "center": {
      need(s, "ops");
      const ags = await sql`select a.id, a.name, a.slug, a.active, a.maintenance, a.maint_msg, a.liff_id, a.line_channel_id, a.line_add_url,
          (a.line_token <> '') as token_set, a.win_rate,
          (select count(*)::int from trainees t where t.agency_id = a.id and t.stage <> 'left') as trainees,
          (select count(*)::int from fans f where f.agency_id = a.id) as fans,
          (select count(*)::int from fans f where f.agency_id = a.id and f.last_seen > now() - interval '7 days') as active_7d,
          (select max(d.created_at) from diaries d join trainees t on t.id = d.trainee_id where t.agency_id = a.id) as last_diary,
          (select count(*)::int from inquiries q where q.agency_id = a.id and q.status <> 'done') as open_inq
        from agencies a order by a.created_at`;
      const st = Object.fromEntries((await sql`select key, value from settings where key in ('maintenance','maint_msg','win_rate')`).map((r) => [r.key, r.value]));
      return { agencies: ags, maintenance: st.maintenance === "1", maint_msg: st.maint_msg ?? "", win_rate: Number(st.win_rate ?? 0) };
    }
    case "agency_line_save": {
      need(s, "ops");
      const id = uuid(p.id);
      const slug = String(p.slug ?? "").trim().toLowerCase();
      if (!/^[a-z0-9-]{2,30}$/.test(slug)) fail(400, "URL名は半角の英小文字・数字・ハイフンで2〜30文字にしてください");
      const liff = str(p.liff_id, 60, "LIFF ID", false), ch = str(p.line_channel_id, 20, "チャネルID", false);
      if (liff && !/^[0-9]+-[A-Za-z0-9]+$/.test(liff)) fail(400, "LIFF IDの形がちがいます（例：1234567890-AbCdEfGh）");
      if (ch && !/^[0-9]+$/.test(ch)) fail(400, "チャネルIDは数字だけです");
      const wr = p.win_rate === null || p.win_rate === "" || p.win_rate === undefined ? null : Number(p.win_rate);
      if (wr !== null && !(wr >= 0 && wr <= 1)) fail(400, "確率は0〜100%で入れてください");
      const [dup] = await sql`select id from agencies where slug = ${slug} and id <> ${id}`;
      if (dup) fail(400, "このURL名はほかの事務所が使っています");
      const add = str(p.line_add_url, 200, "友だち追加URL", false);
      if (add && !/^https:\/\/(lin\.ee|line\.me)\/[\w@%./?=&-]+$/.test(add)) fail(400, "友だち追加URLは https://lin.ee/… の形で入れてください");
      const tok = typeof p.line_token === "string" && p.line_token.trim() ? p.line_token.trim() : null;
      const [r] = await sql`update agencies set slug = ${slug}, liff_id = ${liff}, line_channel_id = ${ch}, win_rate = ${wr}, line_add_url = ${add}
        ${tok ? sql`, line_token = ${tok}` : sql``} ${p.clear_token === true ? sql`, line_token = ''` : sql``} where id = ${id} returning id`;
      if (!r) fail(404, "事務所が見つかりません");
      return { ok: true };
    }
    case "maintenance": {
      need(s, "ops");
      const on = p.on === true, msg = str(p.msg, 200, "お知らせ文", false);
      if (p.scope === "all") {
        await sql`insert into settings(key, value) values ('maintenance', ${on ? "1" : "0"}), ('maint_msg', ${msg})
          on conflict (key) do update set value = excluded.value`;
      } else {
        const [r] = await sql`update agencies set maintenance = ${on}, maint_msg = ${msg} where id = ${uuid(p.agency_id)} returning id`;
        if (!r) fail(404, "事務所が見つかりません");
      }
      return { ok: true };
    }
    // ----- 問い合わせ窓口（事務所 → BizLab） -----
    case "inq_list": {
      need(s, "ops", "agency");
      const ag = s.r === "agency" ? s.id : null;
      return { inquiries: await sql`select q.*, a.name as agency from inquiries q join agencies a on a.id = q.agency_id
        ${ag ? sql`where q.agency_id = ${ag}` : sql``} order by (q.status = 'done'), q.updated_at desc limit 300` };
    }
    case "inq_add": {
      need(s, "ops", "agency");
      const agId = s.r === "agency" ? s.id : uuid(p.agency_id);
      const kind = ["trouble", "question", "request", "other"].includes(String(p.kind)) ? String(p.kind) : "other";
      const title = str(p.title, 80, "件名"), body = str(p.body, 2000, "内容");
      const [r] = await sql`insert into inquiries(agency_id, kind, title, body, created_by) values (${agId}, ${kind}, ${title}, ${body}, ${s.nm ?? s.r}) returning id`;
      return { id: r.id };
    }
    case "inq_set": {
      need(s, "ops");
      const status = ["open", "doing", "done"].includes(String(p.status)) ? String(p.status) : fail(400, "状態がちがいます");
      const reply = str(p.reply, 2000, "返信", false);
      const [r] = await sql`update inquiries set status = ${status}, reply = ${reply}, updated_at = now() where id = ${uuid(p.id)} returning id`;
      if (!r) fail(404, "問い合わせが見つかりません");
      return { ok: true };
    }
    case "myapp": {
      // 事務所が自社の公式LINE（友だち追加のQR）を確認する
      need(s, "agency");
      const [a] = await sql`select name, slug, line_add_url, maintenance from agencies where id = ${s.id}`;
      return { app: a };
    }
    case "me": return { role: s.r, name: s.nm, id: s.id, agency_id: s.ag ?? (s.r === "agency" ? s.id : null) };
  }
  fail(400, "知らない操作です");
}

const FAN_ACTIONS = new Set(["boot", "register", "diaries", "oshi", "yell", "spin", "owabi_spin", "collection", "invite", "saved"]);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "POST only" }, 405);
  try {
    const len = Number(req.headers.get("content-length") || 0);
    if (len > 6 * 1024 * 1024) fail(413, "データが大きすぎます");
    const p = await req.json().catch(() => ({})) as Record<string, unknown>;
    const a = String(p.a ?? "");
    let out;
    if (a === "app") {
      // ファン画面がLINEにつなぐ前に読む、事務所ごとの設定（公開してよいものだけ）
      const g = await agencyFor(p, true);
      out = { name: g.name, slug: g.slug, liff_id: g.liff_id, maintenance: g.maintenance, maint_msg: g.maintenance ? (g.maint_msg || "ただいまメンテナンス中です。しばらくお待ちください") : "" };
    } else out = p.who === "fan" && FAN_ACTIONS.has(a) ? await fanAction(a, p, req) : await staffAction(a, p, req);
    return json(out);
  } catch (e) {
    if (e instanceof E) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "うまくいきませんでした。少し待ってからもう一度ためしてください" }, 500);
  }
});
