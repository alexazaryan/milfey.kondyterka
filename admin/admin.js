import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
   getAuth,
   signInWithEmailAndPassword,
   signOut,
   onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import {
   getFirestore,
   collection,
   addDoc,
   updateDoc,
   getDocs,
   deleteDoc,
   doc,
   query,
   orderBy,
   setDoc,
   getDoc,
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

const firebaseConfig = {
   apiKey: "AIzaSyBMScsarZua1lDu29-oc4P74-Km3GItMsg",
   authDomain: "milfey-kondyterka.firebaseapp.com",
   projectId: "milfey-kondyterka",
   storageBucket: "milfey-kondyterka.firebasestorage.app",
   messagingSenderId: "68782081603",
   appId: "1:68782081603:web:c8ebf7a592707fe3cd76f6",
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

const PRODUCT_LIMIT = 50;

let editingId = null;
let existingPhotos = ["", "", ""]; // фото, які вже збережені (при редагуванні)
let inStock = true; // наявність товару у формі

window.setStock = function (value) {
   inStock = value;
   document.querySelectorAll("#p-stock button").forEach((b) => {
      b.classList.toggle("active", (b.dataset.stock === "1") === value);
   });
};

/* ===================== ЛОГІН ===================== */
window.login = async function () {
   const email = document.getElementById("email").value;
   const password = document.getElementById("password").value;
   try {
      await signInWithEmailAndPassword(auth, email, password);
   } catch (e) {
      document.getElementById("login-error").textContent =
         "Невірний email або пароль";
   }
};

window.logout = async function () {
   await signOut(auth);
};

window.togglePassword = function () {
   const input = document.getElementById("password");
   input.type = input.type === "password" ? "text" : "password";
};

/* ===================== СТАН ВХОДУ ===================== */
// Firebase пам'ятає вхід: після оновлення сторінки одразу показуємо адмінку
onAuthStateChanged(auth, (user) => {
   if (user) {
      showAdmin();
   } else {
      document.getElementById("login-screen").style.display = "flex";
      document.getElementById("admin-screen").style.display = "none";
   }
});

/* ===================== ПОКАЗАТИ АДМІНКУ ===================== */
function showAdmin() {
   document.getElementById("login-screen").style.display = "none";
   document.getElementById("admin-screen").style.display = "block";
   loadProducts();
   loadCoverPhotos();
   loadOrderRulesAdmin();
}

/* ===================== СТИСНЕННЯ ФОТО ===================== */
function compressImage(file, maxWidth = 800, quality = 0.82) {
   return new Promise((resolve) => {
      const img = new Image();
      const url = URL.createObjectURL(file);
      img.onload = () => {
         URL.revokeObjectURL(url);
         let w = img.width;
         let h = img.height;
         if (w > maxWidth) {
            h = Math.round((h * maxWidth) / w);
            w = maxWidth;
         }
         const canvas = document.createElement("canvas");
         canvas.width = w;
         canvas.height = h;
         canvas.getContext("2d").drawImage(img, 0, 0, w, h);
         resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.src = url;
   });
}

/* ===================== IMAGEKIT ===================== */
async function uploadPhoto(file) {
   const base64 = await compressImage(file);
   const token = await auth.currentUser.getIdToken();
   const res = await fetch("/api/upload", {
      method: "POST",
      headers: {
         "Content-Type": "application/json",
         Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ file: base64.split(",")[1] }),
   });
   const data = await res.json().catch(() => ({}));
   if (!data.ok) throw new Error(data.error || "фото не завантажилось");
   return data.url;
}

/* ===================== ДОДАТИ / ОНОВИТИ ТОВАР ===================== */
function clearFieldErrors() {
   ["p-name", "p-desc", "p-price", "p-retail", "p-weight"].forEach((id) => {
      document.getElementById(id).classList.remove("field-error");
   });
   document
      .querySelectorAll(".photo-slot-error")
      .forEach((el) => el.classList.remove("photo-slot-error"));
}

window.saveProduct = async function () {
   const name = document.getElementById("p-name").value.trim();
   const desc = document.getElementById("p-desc").value.trim();
   const price = document.getElementById("p-price").value.trim();
   const retailPrice = document.getElementById("p-retail").value.trim();
   const weight = document.getElementById("p-weight").value.trim();
   const unit = document.getElementById("p-unit").value;
   const category = document.getElementById("p-category").value;
   const badge = document.getElementById("p-badge").value;
   const status = document.getElementById("form-status");

   const photoFiles = [
      document.getElementById("p-photo-0").files[0],
      document.getElementById("p-photo-1").files[0],
      document.getElementById("p-photo-2").files[0],
   ];

   const hasAnyPhoto =
      photoFiles[0] ||
      existingPhotos[0] ||
      existingPhotos[1] ||
      existingPhotos[2];

   clearFieldErrors();
   let hasError = false;

   if (!name) {
      document.getElementById("p-name").classList.add("field-error");
      hasError = true;
   }
   if (!desc) {
      document.getElementById("p-desc").classList.add("field-error");
      hasError = true;
   }
   if (!price || Number(price) <= 0) {
      document.getElementById("p-price").classList.add("field-error");
      hasError = true;
   }
   if (!retailPrice || Number(retailPrice) <= 0) {
      document.getElementById("p-retail").classList.add("field-error");
      hasError = true;
   }
   if (!weight) {
      document.getElementById("p-weight").classList.add("field-error");
      hasError = true;
   }
   if (!hasAnyPhoto) {
      document
         .getElementById("p-photo-0")
         .closest(".file-label")
         .classList.add("photo-slot-error");
      hasError = true;
   }

   if (hasError) {
      status.textContent = "⚠️ Заповніть виділені поля!";
      status.className = "form-status error";
      return;
   }

   if (!editingId) {
      const snapshotCount = (await getDocs(collection(db, "products"))).size;
      if (snapshotCount >= PRODUCT_LIMIT) {
         status.textContent =
            "⚠️ Досягнуто ліміт 50 товарів. Зверніться до розробника для збільшення ліміту.";
         status.className = "form-status error";
         return;
      }
   }

   status.textContent = editingId ? "Оновлення..." : "Завантаження фото...";
   status.className = "form-status";

   try {
      // фото: якщо вибрано новий файл — вантажимо, інакше лишаємо старий (при редагуванні)
      const photos = [];
      for (let i = 0; i < 3; i++) {
         if (photoFiles[i]) {
            photos.push(await uploadPhoto(photoFiles[i]));
         } else if (existingPhotos[i]) {
            photos.push(existingPhotos[i]);
         }
      }

      const data = {
         name,
         desc,
         price: Number(price),
         retailPrice: Number(retailPrice),
         weight,
         unit,
         category,
         badge,
         inStock,
         photos,
         photoUrl: photos[0] || "", // для сумісності зі старими картками
      };

      if (editingId) {
         await updateDoc(doc(db, "products", editingId), data);
         status.textContent = "✅ Товар оновлено!";
      } else {
         data.createdAt = Date.now();
         await addDoc(collection(db, "products"), data);
         status.textContent = "✅ Товар додано!";
      }

      status.className = "form-status success";
      setTimeout(() => {
         status.textContent = "";
         status.className = "form-status";
      }, 4000);

      resetForm();
      loadProducts();
   } catch (e) {
      status.textContent = "❌ Помилка: " + e.message;
      status.className = "form-status error";
   }
};

function resetForm() {
   editingId = null;
   existingPhotos = ["", "", ""];
   document.getElementById("p-name").value = "";
   document.getElementById("p-desc").value = "";
   document.getElementById("p-price").value = "";
   document.getElementById("p-retail").value = "";
   document.getElementById("p-weight").value = "";
   document.getElementById("p-unit").value = "кг";
   document.getElementById("p-category").value = "tort";
   document.getElementById("p-badge").value = "";
   setStock(true);
   document.getElementById("name-count").textContent = "0/35";
   document.getElementById("desc-count").textContent = "0/500";

   for (let i = 0; i < 3; i++) {
      document.getElementById(`p-photo-${i}`).value = "";
      const prev = document.getElementById(`photo-preview-${i}`);
      prev.style.display = "none";
      prev.src = "";
   }

   document.getElementById("save-btn").textContent = "Додати товар";
   document.getElementById("form-title").textContent = "Додати товар";
}

window.cancelEdit = function () {
   resetForm();
   loadProducts();
};

/* ===================== СПИСОК ТОВАРІВ ===================== */
const CATEGORY_LABELS = {
   tort: "🎂 Вафельні торти",
   horishky: "🥜 Горішки та трубочки",
   pechyvo: "🍪 Печиво та десерти",
};

async function loadProducts() {
   const list = document.getElementById("products-list");
   list.innerHTML = '<p class="loading">Завантаження...</p>';
   const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
   const snapshot = await getDocs(q);
   if (snapshot.empty) {
      list.innerHTML =
         '<p class="no-products">Товарів ще немає. Додайте перший!</p>';
      return;
   }
   list.innerHTML = "";
   snapshot.forEach((docSnap) => {
      const p = docSnap.data();
      const mainPhoto = (p.photos && p.photos[0]) || p.photoUrl || "";
      const has = p.inStock !== false;
      list.innerHTML += `
      <div class="product-card${has ? "" : " off"}">
        <img src="${mainPhoto}" alt="${p.name}" />
        <div class="product-info">
          <h4>${p.name}</h4>
          <p>${p.desc}</p>
          <div class="price-chips">
            <div class="price-chip editable" data-id="${docSnap.id}" data-field="price"><span class="price-chip-label">Опт</span><b data-v="${p.price}">${p.price} грн</b></div>
            ${p.retailPrice ? `<div class="price-chip retail editable" data-id="${docSnap.id}" data-field="retailPrice"><span class="price-chip-label">Роздріб</span><b data-v="${p.retailPrice}">${p.retailPrice} грн</b></div>` : `<div class="price-chip missing editable" data-id="${docSnap.id}" data-field="retailPrice"><span class="price-chip-label">Роздріб</span><b data-v="">не вказано</b></div>`}
            <label class="sw"><input type="checkbox" data-id="${docSnap.id}" ${has ? "checked" : ""} /><i></i><b>${has ? "Є в наявності" : "Немає в наявності"}</b></label>
          </div>
          <span class="product-category">${CATEGORY_LABELS[p.category] || "—"}</span>
          ${p.badge === "new" ? '<span class="product-category" style="color:#3eb0d8">🆕 Новинка</span>' : ""}
          ${p.badge === "hit" ? '<span class="product-category" style="color:#ff6b9d">🔥 Хіт</span>' : ""}
        </div>
        <div class="card-actions">
          <button class="edit-btn" onclick='editProduct("${docSnap.id}")'>Редагувати</button>
          <button class="delete-btn" onclick="deleteProduct('${docSnap.id}')">Видалити</button>
        </div>
      </div>`;
   });

   checkLimit(snapshot.size);
   window._productsCache = snapshot.docs.map((d) => ({
      id: d.id,
      ...d.data(),
   }));
}

function checkLimit(count) {
   const saveBtn = document.getElementById("save-btn");
   const limitMsg = document.getElementById("limit-msg");

   if (count >= PRODUCT_LIMIT && !editingId) {
      saveBtn.disabled = true;
      limitMsg.style.display = "block";
   } else {
      saveBtn.disabled = false;
      limitMsg.style.display = "none";
   }
}

/* ===================== ШВИДКА ЗМІНА ЦІНИ ===================== */
// Натиснули на ціну в картці: поле + ✓ / ✕. Зберігається тільки по ✓ або Enter.
document.getElementById("products-list").addEventListener("click", (e) => {
   const chip = e.target.closest(".price-chip.editable");
   if (!chip || chip.classList.contains("editing")) return;
   const b = chip.querySelector("b");
   const input = document.createElement("input");
   input.type = "number";
   input.min = "1";
   input.inputMode = "decimal";
   input.className = "price-input";
   input.value = b.dataset.v;
   const btns = document.createElement("div");
   btns.className = "price-btns";
   btns.innerHTML =
      '<button type="button" class="price-ok" aria-label="Зберегти">✓</button><button type="button" class="price-no" aria-label="Скасувати">✕</button>';
   chip.classList.add("editing");
   b.style.display = "none";
   chip.append(input, btns);
   input.focus();
   input.select();

   let done = false;
   const finish = async (save) => {
      if (done) return;
      done = true;
      const value = Number(input.value);
      input.remove();
      btns.remove();
      b.style.display = "";
      chip.classList.remove("editing");
      if (!save || !(value > 0) || String(value) === b.dataset.v) return;

      const { id, field } = chip.dataset;
      const oldText = b.textContent;
      b.textContent = "...";
      try {
         await updateDoc(doc(db, "products", id), { [field]: value });
      } catch (err) {
         b.textContent = oldText;
         alert("❌ Ціна не збереглась: " + err.message);
         return;
      }
      b.dataset.v = String(value);
      b.textContent = value + " грн";
      if (field === "retailPrice") {
         chip.classList.remove("missing");
         chip.classList.add("retail");
      }
      chip.classList.add("saved");
      setTimeout(() => chip.classList.remove("saved"), 1500);

      const cached = (window._productsCache || []).find((p) => p.id === id);
      if (cached) cached[field] = value;
      // якщо цей товар зараз відкритий у формі — оновлюємо і там, щоб не повернути стару ціну
      if (editingId === id) {
         document.getElementById(field === "price" ? "p-price" : "p-retail").value = value;
      }
   };
   btns.addEventListener("pointerdown", (ev) => ev.preventDefault());
   btns.querySelector(".price-ok").addEventListener("click", (ev) => {
      ev.stopPropagation();
      finish(true);
   });
   btns.querySelector(".price-no").addEventListener("click", (ev) => {
      ev.stopPropagation();
      finish(false);
   });
   input.addEventListener("keydown", (k) => {
      if (k.key === "Enter") finish(true);
      if (k.key === "Escape") finish(false);
   });
   input.addEventListener("blur", () => finish(false));
});

/* ===================== НАЯВНІСТЬ У СПИСКУ ===================== */
// Тумблер у картці товару: натискання відкриває питання, відповідь задає наявність
function askStock(productName, onAnswer) {
   const ov = document.createElement("div");
   ov.className = "stock-ov";
   ov.innerHTML =
      '<div class="stock-box"><h3>Товар є в наявності?</h3><p></p><div><button type="button" class="no">Ні</button><button type="button" class="yes">Так</button></div></div>';
   ov.querySelector("p").textContent = productName;
   const answer = (value) => {
      ov.remove();
      onAnswer(value);
   };
   ov.querySelector(".yes").onclick = () => answer(true);
   ov.querySelector(".no").onclick = () => answer(false);
   document.body.appendChild(ov);
}

document.getElementById("products-list").addEventListener("change", (e) => {
   const input = e.target.closest(".sw input");
   if (!input) return;
   const card = input.closest(".product-card");
   const label = input.closest(".sw").querySelector("b");
   const id = input.dataset.id;
   const show = (value) => {
      input.checked = value;
      card.classList.toggle("off", !value);
      label.textContent = value ? "Є в наявності" : "Немає в наявності";
   };
   const was = !input.checked;
   show(was); // тумблер не змінюється, поки немає відповіді
   askStock(card.querySelector("h4").textContent, async (value) => {
      if (value === was) return;
      show(value);
      input.disabled = true;
      try {
         await updateDoc(doc(db, "products", id), { inStock: value });
         const cached = (window._productsCache || []).find((p) => p.id === id);
         if (cached) cached.inStock = value;
         // якщо цей товар зараз відкритий у формі — оновлюємо і там
         if (editingId === id) setStock(value);
      } catch (err) {
         show(was);
         alert("❌ Наявність не збереглась: " + err.message);
      }
      input.disabled = false;
   });
});

/* ===================== ВИДАЛИТИ ===================== */
window.deleteProduct = async function (id) {
   if (!confirm("Видалити цей товар?")) return;
   await deleteDoc(doc(db, "products", id));
   loadProducts();
};

/* ===================== РЕДАГУВАТИ ===================== */
window.editProduct = async function (id) {
   const p = (window._productsCache || []).find((x) => x.id === id);
   if (!p) return;

   editingId = id;
   const photos =
      p.photos && p.photos.length ? p.photos : p.photoUrl ? [p.photoUrl] : [];
   existingPhotos = [photos[0] || "", photos[1] || "", photos[2] || ""];

   document.getElementById("p-name").value = p.name || "";
   document.getElementById("p-desc").value = p.desc || "";
   document.getElementById("p-price").value = p.price || "";
   document.getElementById("p-retail").value = p.retailPrice || "";
   document.getElementById("p-weight").value = p.weight || "";
   document.getElementById("p-unit").value = p.unit || "кг";
   document.getElementById("p-category").value = p.category || "tort";
   document.getElementById("p-badge").value = p.badge || "";
   setStock(p.inStock !== false);
   document.getElementById("name-count").textContent =
      (p.name || "").length + "/35";
   document.getElementById("desc-count").textContent =
      (p.desc || "").length + "/500";

   for (let i = 0; i < 3; i++) {
      const prev = document.getElementById(`photo-preview-${i}`);
      document.getElementById(`p-photo-${i}`).value = "";
      if (existingPhotos[i]) {
         prev.src = existingPhotos[i];
         prev.style.display = "block";
      } else {
         prev.style.display = "none";
      }
   }

   document.getElementById("save-btn").textContent = "Зберегти зміни";
   document.getElementById("form-title").textContent = "Редагування товару";
   window.scrollTo({ top: 0, behavior: "smooth" });
};

/* ===================== ЛІЧИЛЬНИКИ ===================== */
document.getElementById("p-name").addEventListener("input", function () {
   document.getElementById("name-count").textContent =
      this.value.length + "/35";
   this.classList.remove("field-error");
});
document.getElementById("p-desc").addEventListener("input", function () {
   document.getElementById("desc-count").textContent =
      this.value.length + "/500";
   this.classList.remove("field-error");
});
document.getElementById("p-price").addEventListener("input", function () {
   this.classList.remove("field-error");
});
document.getElementById("p-retail").addEventListener("input", function () {
   this.classList.remove("field-error");
});
document.getElementById("p-weight").addEventListener("input", function () {
   this.classList.remove("field-error");
});

/* ===================== ПРЕВЬЮ ФОТО (0,1,2) ===================== */
for (let i = 0; i < 3; i++) {
   document
      .getElementById(`p-photo-${i}`)
      .addEventListener("change", function () {
         const preview = document.getElementById(`photo-preview-${i}`);
         if (this.files[0]) {
            preview.src = URL.createObjectURL(this.files[0]);
            preview.style.display = "block";
            this.closest(".file-label").classList.remove("photo-slot-error");
         }
      });
}

/* ===================== ОБКЛАДИНКИ КАТЕГОРІЙ ===================== */
window.toggleCoverAccordion = function () {
   const body = document.getElementById("cover-accordion-body");
   const arrow = document.getElementById("cover-accordion-arrow");
   const isOpen = body.classList.toggle("open");
   arrow.textContent = isOpen ? "▴" : "▾";
};

const CATEGORY_IDS = ["tort", "horishky", "pechyvo"];
let existingCoverPhotos = { tort: "", horishky: "", pechyvo: "" };

async function loadCoverPhotos() {
   try {
      const snap = await getDoc(doc(db, "settings", "categoryCovers"));
      if (snap.exists()) {
         const data = snap.data();
         CATEGORY_IDS.forEach((id) => {
            existingCoverPhotos[id] = data[id] || "";
            const preview = document.getElementById(`cover-preview-${id}`);
            const removeBtn = document.getElementById(`cover-remove-${id}`);
            if (data[id]) {
               preview.src = data[id];
               preview.style.display = "block";
               removeBtn.style.display = "inline-block";
            } else {
               preview.style.display = "none";
               removeBtn.style.display = "none";
            }
         });
      }
   } catch (e) {
      console.error("Помилка завантаження обкладинок:", e);
   }
}

for (const id of CATEGORY_IDS) {
   document
      .getElementById(`cover-photo-${id}`)
      .addEventListener("change", function () {
         const preview = document.getElementById(`cover-preview-${id}`);
         if (this.files[0]) {
            preview.src = URL.createObjectURL(this.files[0]);
            preview.style.display = "block";
         }
      });
}

window.removeCoverPhoto = function (id) {
   existingCoverPhotos[id] = "";
   document.getElementById(`cover-photo-${id}`).value = "";
   document.getElementById(`cover-preview-${id}`).style.display = "none";
   document.getElementById(`cover-remove-${id}`).style.display = "none";
};

window.saveCoverPhotos = async function () {
   const status = document.getElementById("cover-status");
   status.textContent = "Завантаження...";
   status.className = "form-status";

   try {
      const data = {};
      for (const id of CATEGORY_IDS) {
         const fileInput = document.getElementById(`cover-photo-${id}`);
         if (fileInput.files[0]) {
            data[id] = await uploadPhoto(fileInput.files[0]);
         } else {
            data[id] = existingCoverPhotos[id] || "";
         }
      }

      await setDoc(doc(db, "settings", "categoryCovers"), data);

      existingCoverPhotos = data;
      CATEGORY_IDS.forEach((id) => {
         document.getElementById(`cover-photo-${id}`).value = "";
         const removeBtn = document.getElementById(`cover-remove-${id}`);
         removeBtn.style.display = data[id] ? "inline-block" : "none";
      });

      status.textContent = "✅ Обкладинки збережено!";
      status.className = "form-status success";
      setTimeout(() => {
         status.textContent = "";
         status.className = "form-status";
      }, 4000);
   } catch (e) {
      status.textContent = "❌ Помилка: " + e.message;
      status.className = "form-status error";
   }
};


/* ===================== МІНІМАЛЬНІ СУМИ ЗАМОВЛЕННЯ ===================== */
window.toggleRulesAccordion = function () {
   const body = document.getElementById("rules-accordion-body");
   const arrow = document.getElementById("rules-accordion-arrow");
   const isOpen = body.classList.toggle("open");
   arrow.textContent = isOpen ? "▴" : "▾";
};

async function loadOrderRulesAdmin() {
   const def = { minNova: 900, minPickup: 900, minKyiv: 1000 };
   try {
      const snap = await getDoc(doc(db, "settings", "orderRules"));
      if (snap.exists()) Object.assign(def, snap.data());
   } catch (e) {
      console.error("Помилка завантаження мінімальних сум:", e);
   }
   document.getElementById("rule-nova").value = def.minNova;
   document.getElementById("rule-pickup").value = def.minPickup;
   document.getElementById("rule-kyiv").value = def.minKyiv;
}

window.saveOrderRules = async function () {
   const status = document.getElementById("rules-status");
   const minNova = Number(document.getElementById("rule-nova").value);
   const minPickup = Number(document.getElementById("rule-pickup").value);
   const minKyiv = Number(document.getElementById("rule-kyiv").value);
   if (!(minNova > 0) || !(minPickup > 0) || !(minKyiv > 0)) {
      status.textContent = "⚠️ Вкажіть суму більше 0 у кожному полі";
      status.className = "form-status error";
      return;
   }
   try {
      await setDoc(doc(db, "settings", "orderRules"), {
         minNova,
         minPickup,
         minKyiv,
      });
      status.textContent = "✅ Суми збережено!";
      status.className = "form-status success";
      setTimeout(() => {
         status.textContent = "";
         status.className = "form-status";
      }, 4000);
   } catch (e) {
      status.textContent = "❌ Помилка: " + e.message;
      status.className = "form-status error";
   }
};


/* ===================== КНОПКА «ВГОРУ» ===================== */
(function () {
   const btn = document.getElementById("scrollTopBtn");
   if (!btn) return;
   window.addEventListener("scroll", () => {
      btn.classList.toggle("visible", window.scrollY > 300);
   });
   btn.addEventListener("click", () =>
      window.scrollTo({ top: 0, behavior: "smooth" }),
   );
})();
