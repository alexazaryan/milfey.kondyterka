// Отправка уведомлений в Telegram-бот магазина.
// Токен и ID чата берутся из настроек Vercel: TG_TOKEN и TG_CHAT_ID — в коде их нет.
// Сюда пишет сайт (заказы из корзины, «Співпраця») и AI-ассистент AzaCode (заказы через чат).
// Если сообщение — это заказ (с сайта или через AI-ассистента), он ещё и сохраняется в Firestore (orders)
// для вкладки «Замовлення» в админке. Сбой сохранения не мешает отправке в Telegram.
// Если на сайте включена оплата, сумма к оплате считается здесь по ценам из базы,
// а заказ с сайта уходит в Telegram только после оплаты (его отправляет api/pay.js).
const lib = require("./_lib");

const FB_PROJECT = "milfey-kondyterka";
const FB_KEY = "AIzaSyBMScsarZua1lDu29-oc4P74-Km3GItMsg"; // публичный ключ веба, он же в admin/firebase.js

const NON_LETTER = "[^A-Za-zА-Яа-яІіЇїЄєҐґ]*";

function plainText(s) {
   return String(s)
      .replace(/<[^>]+>/g, "")
      .replace(/&lt;/g, "<")
      .replace(/&gt;/g, ">")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, "&");
}

function num(s) {
   const n = parseInt(String(s || "").replace(/[^\d]/g, ""), 10);
   return Number.isFinite(n) ? n : 0;
}

// Разбор текста заказа. Не заказ (например «Співпраця» или заявка на опт) — null.
function parseOrder(text) {
   const plain = plainText(text);
   const fromSite = /Нове замовлення/.test(plain);
   const fromAi = /Замовлення:\s*🤖\s*Через AI-асистента/.test(plain);
   if (!fromSite && !fromAi) return null;

   const lines = plain.split("\n").map((l) => l.trim());
   const get = (label) => {
      const re = new RegExp("^" + NON_LETTER + label + "\\s*:\\s*(.+)$");
      for (const l of lines) {
         const m = l.match(re);
         if (m) return m[1].trim();
      }
      return "";
   };
   const getDelivery = () => {
      const re = new RegExp("^" + NON_LETTER + "(Доставка[^:\\n]*|Отримання)\\s*:\\s*(.*)$");
      for (const l of lines) {
         const m = l.match(re);
         if (m) return { label: m[1].trim(), val: m[2].trim() };
      }
      return { label: "", val: "" };
   };

   const typeRaw = get("Тип");
   const type = /Роздріб/i.test(typeRaw)
      ? "Роздріб (для себе)"
      : /бізнес|опт/i.test(typeRaw)
        ? "Опт (для бізнесу)"
        : "Через AI-асистента";

   const city = get("Місто");
   const np = get("Відділення НП");
   const addr = get("Адреса");
   const dv = getDelivery();
   let delivery;
   if (np) {
      delivery = "Нова Пошта · " + (city ? city + ", " : "") + (/^\d+$/.test(np) ? "відділення " + np : np);
   } else if (addr) {
      delivery = (dv.val.replace(/\s*\(.*\)\s*$/, "") || "Доставка") + " · " + addr;
   } else if (/^Доставка по/.test(dv.label)) {
      delivery = dv.label + (dv.val ? " · " + dv.val : "");
   } else if (dv.label === "Отримання") {
      delivery = dv.val || "Самовивіз";
   } else {
      delivery = dv.val || "—";
   }

   const items = [];
   lines.forEach((l) => {
      if (!l.startsWith("•")) return;
      const body = l.replace(/^•\s*/, "");
      const m = body.match(/^(.+?)\s*×\s*(\d+)\s*=\s*([\d\s\u00a0.,]+)\s*грн/);
      if (m) items.push({ t: (m[1].trim() + " × " + m[2]).slice(0, 200), s: num(m[3]) });
      else items.push({ t: body.slice(0, 200), s: 0 });
   });
   const totalLine = plain.match(/Разом:\s*([\d\s\u00a0]+)/);
   const total = totalLine ? num(totalLine[1]) : items.reduce((a, x) => a + x.s, 0);

   const name = get("Клієнт");
   const phone = get("Телефон");
   if (!name && !phone && !items.length) return null;

   return {
      name: (name || "—").slice(0, 120),
      company: get("Заклад / компанія").slice(0, 120),
      type,
      phone: (phone || "—").slice(0, 40),
      email: get("Email").slice(0, 120),
      delivery: delivery.slice(0, 250),
      comment: get("Коментар").slice(0, 400),
      source: fromSite ? "site" : "ai",
      items: items.slice(0, 40),
      total,
   };
}

async function saveOrder(o) {
   const str = (v) => ({ stringValue: String(v) });
   const fields = {
      name: str(o.name),
      company: str(o.company),
      type: str(o.type),
      phone: str(o.phone),
      email: str(o.email),
      delivery: str(o.delivery),
      comment: str(o.comment),
      source: str(o.source),
      status: { integerValue: "0" },
      total: { integerValue: String(o.total) },
      items: {
         arrayValue: {
            values: o.items.map((x) => ({
               mapValue: { fields: { t: str(x.t), s: { integerValue: String(x.s) } } },
            })),
         },
      },
      createdAt: { timestampValue: new Date().toISOString() },
   };
   const url = `https://firestore.googleapis.com/v1/projects/${FB_PROJECT}/databases/(default)/documents/orders?key=${FB_KEY}`;
   const ctrl = new AbortController();
   const t = setTimeout(() => ctrl.abort(), 6000);
   try {
      const r = await fetch(url, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({ fields }),
         signal: ctrl.signal,
      });
      if (!r.ok) {
         console.error("orders save", r.status, (await r.text()).slice(0, 300));
         return "";
      }
      return String((await r.json()).name || "").split("/").pop();
   } finally {
      clearTimeout(t);
   }
}

// Сумма заказа по ценам из базы: то, что прислал браузер, для оплаты не берём
async function realSum(cart, retail) {
   if (!Array.isArray(cart) || !cart.length || cart.length > 60) return 0;
   let sum = 0;
   for (const x of cart) {
      const id = String((x && x.id) || "");
      const qty = Number(x && x.qty);
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(id) || !Number.isInteger(qty) || qty < 1 || qty > 100000) return 0;
      const p = await lib.getDoc("products/" + id);
      if (!p || p.inStock === false) return 0;
      const price = retail && Number(p.retailPrice) > 0 ? Number(p.retailPrice) : Number(p.price);
      if (!(price > 0)) return 0;
      sum += price * qty;
   }
   return sum;
}

// Помечаем заказ как «к оплате»: сумма и номер. Сбой = заказ остаётся обычным, без оплаты.
async function preparePayment(id, body, text) {
   try {
      if (!(await lib.paySettings()).on) return null;
      const paySum = await realSum(body.cart, Boolean(body.retail));
      if (!paySum) return null;
      const no = await lib.countOrders().catch(() => 0);
      // текст заказа сохраняем: после оплаты он уйдёт в Telegram
      await lib.setFields("orders/" + id, { paySum, no, paid: false, tgText: text });
      return { id, sum: paySum, no };
   } catch (e) {
      console.error("payment prepare", e && e.message);
      return null;
   }
}

module.exports = async (req, res) => {
   if (req.method !== "POST") return res.status(405).json({ ok: false });
   const token = process.env.TG_TOKEN;
   const chat = process.env.TG_CHAT_ID;
   if (!token || !chat) return res.status(500).json({ ok: false, error: "not configured" });

   let body = req.body;
   if (typeof body === "string") {
      try { body = JSON.parse(body); } catch (e) { body = {}; }
   }
   const text = String((body && body.text) || "").slice(0, 3900);
   if (!text.trim()) return res.status(400).json({ ok: false });

   try {
      let order = null;
      try {
         order = parseOrder(text);
      } catch (e) {
         console.error("order parse failed", e && e.message);
      }

      // заказ с сайта при включённой оплате: сохраняем и ждём оплату, в Telegram пока не шлём.
      // Если что-то не получилось — идём обычным путём, чтобы заказ не потерялся.
      let saved = "";
      // «при отриманні» — покупець платить пізніше, тому заказ іде одразу
      if (order && order.source === "site" && !(body && body.payLater === true)) {
         try {
            if ((await lib.paySettings()).on) {
               saved = await saveOrder(order);
               const pay = saved ? await preparePayment(saved, body, text) : null;
               if (pay) return res.status(200).json({ ok: true, pay });
            }
         } catch (e) {
            console.error("payment order failed", e && e.message);
         }
      }

      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({ chat_id: chat, text, parse_mode: "HTML", disable_web_page_preview: true }),
      });
      const data = await r.json().catch(() => ({}));
      if (data.ok && order && !saved) {
         try {
            await saveOrder(order);
         } catch (e) {
            console.error("orders save failed", e && e.message);
         }
      }
      return res.status(data.ok ? 200 : 502).json({ ok: Boolean(data.ok), pay: null });
   } catch (e) {
      return res.status(502).json({ ok: false });
   }
};
