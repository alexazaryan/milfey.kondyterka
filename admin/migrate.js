// ТИМЧАСОВИЙ файл: перенесення фото з ImgBB в ImageKit. Після перенесення видалити.
// Панель з'являється тільки за адресою /admin?migrate
import { getAuth } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
   getFirestore, collection, getDocs, doc, getDoc, updateDoc,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

if (new URLSearchParams(location.search).has("migrate")) start();

function start() {
   const auth = getAuth();
   const db = getFirestore();
   const isOld = (u) => typeof u === "string" && u.startsWith("https://i.ibb.co/");
   const photosOf = (p) => (p.photos && p.photos.length ? p.photos : p.photoUrl ? [p.photoUrl] : []);
   const copied = new Map(); // старе посилання -> нове

   const box = document.createElement("div");
   box.className = "admin-form";
   box.innerHTML = `
      <h3>Перенесення фото</h3>
      <button type="button" id="m-copy">1. Скопіювати фото</button>
      <p id="m-status" class="form-status"></p>
      <div id="m-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(110px,1fr));gap:8px"></div>
      <button type="button" id="m-apply" style="display:none">2. Всі фото на місці — замінити посилання</button>`;
   document.querySelector(".admin-wrap").prepend(box);
   const $ = (id) => box.querySelector("#" + id);
   const say = (t) => ($("m-status").textContent = t);

   // Фото скачує браузер: серверу Vercel ImgBB відповідає помилкою 503.
   async function download(url) {
      let last = "браузеру не дозволено забрати фото";
      for (const cache of ["reload", "default"]) {
         try {
            const r = await fetch(url, { cache, referrerPolicy: "no-referrer" });
            const blob = await r.blob();
            if (r.ok && blob.type.startsWith("image/")) {
               return await new Promise((resolve, reject) => {
                  const reader = new FileReader();
                  reader.onload = () => resolve(reader.result.split(",")[1]);
                  reader.onerror = () => reject(reader.error);
                  reader.readAsDataURL(blob);
               });
            }
            last = `ImgBB не віддав фото (${r.status})`;
         } catch (e) {}
      }
      throw new Error(last);
   }

   async function readAll() {
      const products = (await getDocs(collection(db, "products"))).docs;
      const coverSnap = await getDoc(doc(db, "settings", "categoryCovers"));
      return { products, covers: coverSnap.exists() ? coverSnap.data() : {} };
   }

   function backup({ products, covers }) {
      const data = {
         products: products.map((d) => ({ id: d.id, name: d.data().name, photos: d.data().photos || [], photoUrl: d.data().photoUrl || "" })),
         covers,
      };
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
      a.download = `milfey-old-links-${Date.now()}.json`;
      a.click();
   }

   $("m-copy").onclick = async () => {
      $("m-copy").disabled = true;
      $("m-apply").style.display = "none";
      try {
         const all = await readAll();
         backup(all);
         const list = [];
         all.products.forEach((d) => photosOf(d.data()).forEach((u) => list.push([u, d.data().name])));
         Object.entries(all.covers).forEach(([id, u]) => list.push([u, "обкладинка: " + id]));
         const todo = list.filter(([u]) => isOld(u));
         $("m-grid").innerHTML = "";
         const errors = [];
         let n = 0;
         for (const [url, name] of todo) {
            say(`Копіюю ${++n} з ${todo.length}...`);
            if (!copied.has(url)) {
               let file;
               try { file = await download(url); }
               catch (e) { errors.push(`${name}: ${e.message}`); continue; }
               const token = await auth.currentUser.getIdToken();
               const res = await fetch("/api/upload", {
                  method: "POST",
                  headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
                  body: JSON.stringify({ file }),
               });
               const data = await res.json().catch(() => ({}));
               if (!data.ok) { errors.push(`${name}: ${data.error || res.status}`); continue; }
               copied.set(url, data.url);
            }
            const card = document.createElement("div");
            const img = document.createElement("img");
            img.src = copied.get(url);
            img.style.width = "100%";
            const label = document.createElement("small");
            label.textContent = name;
            card.append(img, label);
            $("m-grid").append(card);
         }
         say(`Скопійовано ${n - errors.length} з ${todo.length}.` + (errors.length ? " Не вдалося: " + errors.join("; ") : ""));
         if (copied.size) $("m-apply").style.display = "block";
      } catch (e) {
         say("❌ " + e.message);
      }
      $("m-copy").disabled = false;
   };

   $("m-apply").onclick = async () => {
      $("m-apply").disabled = true;
      try {
         const { products, covers } = await readAll(); // свіжі дані, щоб не затерти правки
         const swap = (u) => copied.get(u) || u;
         let count = 0;
         for (const d of products) {
            const old = photosOf(d.data());
            if (!old.some((u) => copied.has(u))) continue;
            const photos = old.map(swap);
            await updateDoc(doc(db, "products", d.id), { photos, photoUrl: photos[0] || "" });
            count++;
         }
         const changed = {};
         Object.entries(covers).forEach(([id, u]) => { if (copied.has(u)) changed[id] = swap(u); });
         if (Object.keys(changed).length) await updateDoc(doc(db, "settings", "categoryCovers"), changed);
         say(`✅ Готово: товарів ${count}, обкладинок ${Object.keys(changed).length}.`);
         $("m-apply").style.display = "none";
      } catch (e) {
         say("❌ " + e.message);
      }
      $("m-apply").disabled = false;
   };
}
