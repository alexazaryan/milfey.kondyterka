// Завантаження фото в ImageKit. Секретний ключ: IMAGEKIT_PRIVATE_KEY у налаштуваннях Vercel.
// Приймає { file: base64 } (нове фото з адмінки) або { url } (перенесення старого фото з ImgBB).
// Працює тільки для того, хто увійшов в адмінку (перевіряється токен Firebase).
const FIREBASE_API_KEY = "AIzaSyBMScsarZua1lDu29-oc4P74-Km3GItMsg"; // публічний ключ сайту

async function isSignedIn(idToken) {
   if (!idToken) return false;
   const r = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${FIREBASE_API_KEY}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ idToken }) },
   );
   const data = await r.json().catch(() => ({}));
   return Boolean(r.ok && data.users && data.users.length);
}

module.exports = async (req, res) => {
   const fail = (code, error) => res.status(code).json({ ok: false, error });
   if (req.method !== "POST") return fail(405, "method");
   const key = process.env.IMAGEKIT_PRIVATE_KEY;
   if (!key) return fail(500, "не задано IMAGEKIT_PRIVATE_KEY");

   try {
      const token = String(req.headers.authorization || "").replace(/^Bearer /, "");
      if (!(await isSignedIn(token))) return fail(401, "увійдіть в адмінку ще раз");

      let body = req.body;
      if (typeof body === "string") body = JSON.parse(body);
      let file = body && body.file;
      let name = `photo-${Date.now()}.jpg`;

      if (body && body.url) {
         const url = String(body.url);
         if (!url.startsWith("https://i.ibb.co/")) return fail(400, "не ImgBB посилання");
         const img = await fetch(url);
         const type = img.headers.get("content-type") || "";
         if (!img.ok || !type.startsWith("image/")) return fail(502, `ImgBB не віддав фото (${img.status})`);
         file = Buffer.from(await img.arrayBuffer()).toString("base64");
         name = url.split("/").pop().split("?")[0] || name;
      }
      if (!file) return fail(400, "немає фото");

      const form = new FormData();
      form.append("file", file);
      form.append("fileName", name);
      form.append("folder", "/milfey");

      const r = await fetch("https://upload.imagekit.io/api/v1/files/upload", {
         method: "POST",
         headers: { Authorization: "Basic " + Buffer.from(key + ":").toString("base64") },
         body: form,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok || !data.url) return fail(502, data.message || `ImageKit ${r.status}`);
      return res.status(200).json({ ok: true, url: data.url });
   } catch (e) {
      return fail(502, e.message);
   }
};
