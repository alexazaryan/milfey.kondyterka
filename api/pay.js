// Оплата замовлень на сайті через LiqPay.
// GET  /api/pay                  — чи увімкнена оплата
// GET  /api/pay?o=ID             — перехід на сторінку оплати LiqPay (кнопка і QR)
// GET  /api/pay?o=ID&check=1     — чи оплачено
// GET  /api/pay?admin=1          — налаштування для адмінки (тільки власниця)
// POST {pub, priv, on}           — зберегти налаштування (тільки власниця)
// POST data + signature          — повідомлення від LiqPay про оплату
const crypto = require("crypto");
const lib = require("./_lib");

const FIREBASE_API_KEY = "AIzaSyBMScsarZua1lDu29-oc4P74-Km3GItMsg"; // публічний ключ сайту

// Ключі оплати може бачити й міняти лише пошта з налаштування ADMIN_EMAIL у Vercel
async function isOwner(req) {
   const idToken = String(req.headers.authorization || "").replace(/^Bearer /, "");
   const owner = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
   if (!idToken || !owner) return false;
   const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) },
   );
   const d = await r.json().catch(() => ({}));
   return Boolean(r.ok && d.users && d.users[0] && String(d.users[0].email).toLowerCase() === owner);
}

const sign = (priv, data, algo) => crypto.createHash(algo).update(priv + data + priv).digest("base64");
const grn = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " грн";
const tg = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function page(res, code, body) {
   res.setHeader("Content-Type", "text/html; charset=utf-8");
   res.setHeader("Cache-Control", "no-store");
   return res.status(code).send(
      `<!doctype html><html lang="uk"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Milfey — оплата</title><body style="font-family:sans-serif;text-align:center;padding:40px 20px;background:#fff8e7;color:#1a2d35">${body}</body></html>`,
   );
}

async function callback(data, signature, res) {
   const s = await lib.paySettings();
   // перевіряємо ключами навіть при вимкненій оплаті: гроші могли вже списатися
   const priv = s.priv;
   if (!priv || ![sign(priv, data, "sha1"), sign(priv, data, "sha3-256")].includes(signature))
      return res.status(403).json({ ok: false });

   const p = JSON.parse(Buffer.from(data, "base64").toString("utf8"));
   const test = p.status === "sandbox" && s.pub.startsWith("sandbox_");
   if (!(p.status === "success" || p.status === "wait_accept" || test)) return res.status(200).json({ ok: true });
   if (!/^[A-Za-z0-9]{10,40}$/.test(p.order_id || "")) return res.status(200).json({ ok: true });

   const o = await lib.getDoc("orders/" + p.order_id);
   if (!o || o.paid || p.currency !== "UAH" || Number(p.amount) < o.paySum) return res.status(200).json({ ok: true });
   await lib.setFields("orders/" + p.order_id, { paid: true });

   const token = process.env.TG_TOKEN;
   const chat = process.env.TG_CHAT_ID;
   if (token && chat) {
      let text = `✅ <b>Оплачено: ${grn(o.paySum)}</b>${test ? " (тест)" : ""}\n`;
      text += `Замовлення${o.no ? " № " + o.no : ""}`;
      // весь заказ приходит только сейчас, после оплаты
      text += o.tgText ? `\n\n${o.tgText}` : `: ${tg(o.name)}\n📞 ${tg(o.phone)}`;
      if (o.total !== o.paySum) text += `\n⚠️ У замовленні вказано ${grn(o.total)} — перевірте суму`;
      // это единственное сообщение о заказе, поэтому при сбое Telegram пробуем ещё раз
      for (let i = 0; i < 3; i++) {
         const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
         }).catch(() => null);
         if (r && r.ok) break;
      }
   }
   return res.status(200).json({ ok: true });
}

module.exports = async (req, res) => {
   const fail = (code, error) => res.status(code).json({ ok: false, error });
   res.setHeader("Cache-Control", "no-store");
   try {
      const q = req.query || {};

      // повернення покупця з LiqPay (GET або POST) — ведемо назад на сайт
      if (q.back) {
         const back = /^[A-Za-z0-9]{10,40}$/.test(q.back) ? "/?paid=" + q.back : "/";
         res.writeHead(303, { Location: back });
         return res.end();
      }

      if (req.method === "GET") {
         if (q.admin) {
            if (!lib.account()) return fail(500, "не задано FIREBASE_SERVICE_ACCOUNT");
            if (!(await isOwner(req))) return fail(401, "немає доступу");
            const s = (await lib.getDoc("settings/pay")) || {};
            return res.status(200).json({ ok: true, on: Boolean(s.on), pub: s.pub || "", hasKey: Boolean(s.priv) });
         }
         const s = await lib.paySettings();
         if (!q.o) return res.status(200).json({ on: s.on });

         const id = String(q.o);
         if (!/^[A-Za-z0-9]{10,40}$/.test(id)) return page(res, 404, "<h2>Замовлення не знайдено</h2>");
         const o = lib.account() ? await lib.getDoc("orders/" + id) : null;
         if (q.check) return res.status(200).json({ paid: Boolean(o && o.paid) });
         if (!o || !o.paySum) return page(res, 404, "<h2>Замовлення не знайдено</h2>");
         if (o.paid) return page(res, 200, "<h2>Це замовлення вже оплачено ✓</h2>");
         if (!s.on) return page(res, 200, "<h2>Онлайн-оплата зараз вимкнена</h2>");

         const host = "https://" + req.headers.host;
         const data = Buffer.from(
            JSON.stringify({
               version: 3,
               public_key: s.pub,
               action: "pay",
               amount: o.paySum,
               currency: "UAH",
               description: "Milfey: замовлення" + (o.no ? " № " + o.no : ""),
               order_id: id,
               language: "uk",
               result_url: `${host}/api/pay?back=${id}`,
               server_url: `${host}/api/pay`,
            }),
         ).toString("base64");
         return page(
            res,
            200,
            `<p>Переходимо до оплати…</p><form id="f" method="POST" action="https://www.liqpay.ua/api/3/checkout" accept-charset="utf-8"><input type="hidden" name="data" value="${data}"><input type="hidden" name="signature" value="${sign(s.priv, data, "sha1")}"><button>Оплатити</button></form><script>document.getElementById("f").submit()</script>`,
         );
      }

      if (req.method !== "POST") return fail(405, "method");
      let body = req.body || {};
      if (typeof body === "string") {
         body = body.startsWith("{") ? JSON.parse(body) : Object.fromEntries(new URLSearchParams(body));
      }
      if (body.data && body.signature) return callback(String(body.data), String(body.signature), res);

      if (!lib.account()) return fail(500, "не задано FIREBASE_SERVICE_ACCOUNT");
      if (!process.env.ADMIN_EMAIL) return fail(500, "не задано ADMIN_EMAIL");
      if (!(await isOwner(req))) return fail(401, "немає доступу");

      const s = (await lib.getDoc("settings/pay")) || {};
      const save = {};
      if (typeof body.pub === "string") save.pub = body.pub.trim().slice(0, 100);
      if (typeof body.priv === "string" && body.priv.trim()) save.priv = lib.seal(body.priv.trim().slice(0, 200));
      if (typeof body.on === "boolean") {
         if (body.on && !((save.pub ?? s.pub) && (save.priv || s.priv))) return fail(400, "Спочатку збережіть ключі");
         save.on = body.on;
      }
      if (Object.keys(save).length) await lib.setFields("settings/pay", save);
      return res.status(200).json({ ok: true });
   } catch (e) {
      console.error("pay", e && e.message);
      return fail(502, "помилка сервера");
   }
};
