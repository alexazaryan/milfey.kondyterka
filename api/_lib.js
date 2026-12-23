// Спільне для api/pay.js та api/notify.js. Файли з "_" Vercel не відкриває як адреси.
// Доступ до бази з сервера: змінна FIREBASE_SERVICE_ACCOUNT (вміст JSON-ключа) у налаштуваннях Vercel.
const crypto = require("crypto");

const PROJECT = "milfey-kondyterka";
const DOCS = `https://firestore.googleapis.com/v1/projects/${PROJECT}/databases/(default)/documents`;

function account() {
   try {
      const a = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "");
      return a.client_email && a.private_key ? a : null;
   } catch (e) {
      return null;
   }
}

let cached = { token: "", until: 0 };

async function accessToken() {
   const a = account();
   if (!a) throw new Error("не задано FIREBASE_SERVICE_ACCOUNT");
   if (cached.token && Date.now() < cached.until) return cached.token;
   const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
   const now = Math.floor(Date.now() / 1000);
   const unsigned =
      b64({ alg: "RS256", typ: "JWT" }) +
      "." +
      b64({
         iss: a.client_email,
         scope: "https://www.googleapis.com/auth/datastore",
         aud: "https://oauth2.googleapis.com/token",
         iat: now,
         exp: now + 3600,
      });
   const sign = crypto.createSign("RSA-SHA256").update(unsigned).sign(a.private_key, "base64url");
   const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
         grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
         assertion: unsigned + "." + sign,
      }),
   });
   const d = await r.json().catch(() => ({}));
   if (!d.access_token) throw new Error("ключ Firebase не прийнятий");
   cached = { token: d.access_token, until: Date.now() + 3000 * 1000 };
   return cached.token;
}

async function api(url, method, body) {
   const r = await fetch(url, {
      method,
      headers: { Authorization: "Bearer " + (await accessToken()), "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
   });
   if (r.status === 404 && method === "GET") return null;
   const d = await r.json().catch(() => ({}));
   if (!r.ok) throw new Error("Firestore " + r.status);
   return d;
}

// значення Firestore <-> звичайні значення
function enc(v) {
   if (typeof v === "boolean") return { booleanValue: v };
   if (typeof v === "number") return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
   return { stringValue: String(v) };
}
function dec(v) {
   if (!v) return undefined;
   if ("integerValue" in v) return Number(v.integerValue);
   if ("doubleValue" in v) return v.doubleValue;
   if ("booleanValue" in v) return v.booleanValue;
   return v.stringValue;
}

async function getDoc(path) {
   const d = await api(`${DOCS}/${path}`, "GET");
   if (!d) return null;
   return Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, dec(v)]));
}

async function setFields(path, data) {
   const mask = Object.keys(data).map((k) => "updateMask.fieldPaths=" + k).join("&");
   const fields = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, enc(v)]));
   await api(`${DOCS}/${path}?${mask}`, "PATCH", { fields });
}

async function countOrders() {
   const d = await api(`${DOCS}:runAggregationQuery`, "POST", {
      structuredAggregationQuery: {
         structuredQuery: { from: [{ collectionId: "orders" }] },
         aggregations: [{ alias: "n", count: {} }],
      },
   });
   return Number(d[0].result.aggregateFields.n.integerValue);
}

// Приватний ключ LiqPay лежить у базі тільки зашифрованим
function secretKey() {
   return crypto.createHash("sha256").update(account().private_key).digest();
}
function seal(text) {
   const iv = crypto.randomBytes(12);
   const c = crypto.createCipheriv("aes-256-gcm", secretKey(), iv);
   const data = Buffer.concat([c.update(text, "utf8"), c.final()]);
   return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
function unseal(packed) {
   try {
      const b = Buffer.from(packed, "base64");
      const d = crypto.createDecipheriv("aes-256-gcm", secretKey(), b.subarray(0, 12));
      d.setAuthTag(b.subarray(12, 28));
      return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
   } catch (e) {
      return "";
   }
}

// Налаштування оплати: увімкнена вона тільки з галочкою і обома ключами
async function paySettings() {
   const s = account() ? (await getDoc("settings/pay")) || {} : {};
   const pub = s.pub || "";
   const priv = s.priv ? unseal(s.priv) : "";
   return { on: Boolean(s.on && pub && priv), pub, priv };
}

module.exports = { account, getDoc, setFields, countOrders, seal, paySettings };
