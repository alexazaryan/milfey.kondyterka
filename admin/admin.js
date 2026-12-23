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
const O_TAB_KEY = "milfeyAdminTab"; // запам'ятовує вкладку до виходу з адмінки
const O_STATE_KEY = "milfeyAdminState"; // і екран вкладки «Замовлення» (список / заказ / додавання)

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
   try { sessionStorage.removeItem(O_TAB_KEY); sessionStorage.removeItem(O_STATE_KEY); } catch (e) {}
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
      try { sessionStorage.removeItem(O_TAB_KEY); sessionStorage.removeItem(O_STATE_KEY); } catch (e) {}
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
   oInit();
   loadPay();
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

/* ===================== ЗАМОВЛЕННЯ (вкладка CRM) ===================== */
const O_STATUS = ["Новий", "Відправлено"];
const O_SEG = [["all", "Усі"], ["0", "Нові"], ["1", "Відправлені"]];
let ORD = []; // замовлення, найновіші зверху
let oFilter = "all";
let oShown = 15;
let oView = "list"; // list | order | add
let oLoaded = false;
let oLoadFailed = false;

const oq = (id) => document.getElementById("o-" + id);
const oEsc = (v) =>
   String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
const oMoney = (n) =>
   String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ") + " грн";
const oTot = (o) => o.total || o.it.reduce((a, x) => a + x[1], 0);

function oDate(d) {
   if (!d) return "—";
   const pad = (n) => String(n).padStart(2, "0");
   const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
   const day = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
   const diff = Math.round((day(new Date()) - day(d)) / 864e5);
   if (diff === 0) return "Сьогодні, " + hm;
   if (diff === 1) return "Вчора, " + hm;
   return pad(d.getDate()) + "." + pad(d.getMonth() + 1) + ", " + hm;
}

function oToast(text, undo) {
   const e = oq("toast");
   e.innerHTML = "";
   const sp = document.createElement("span");
   sp.textContent = text;
   e.appendChild(sp);
   if (undo) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Скасувати";
      b.onclick = () => {
         undo();
         e.classList.remove("on");
      };
      e.appendChild(b);
      e.style.pointerEvents = "auto";
   } else {
      e.style.pointerEvents = "none";
   }
   e.classList.add("on");
   clearTimeout(oToast.t);
   oToast.t = setTimeout(
      () => {
         e.classList.remove("on");
         e.style.pointerEvents = "none";
      },
      undo ? 5000 : 1800,
   );
}

function oSaveState(v, id) {
   try {
      sessionStorage.setItem(O_STATE_KEY, JSON.stringify({ v, f: oFilter, id: id || "" }));
   } catch (e) {}
}

function oBadge() {
   const n = ORD.filter((o) => o.st === 0).length;
   const b = oq("bad");
   b.textContent = n;
   b.classList.toggle("o-z", !n);
}

async function loadOrders() {
   try {
      const snap = await getDocs(
         query(collection(db, "orders"), orderBy("createdAt", "desc")),
      );
      const n = snap.size;
      ORD = snap.docs.map((d, i) => {
         const x = d.data();
         const ts = x.createdAt && x.createdAt.toDate ? x.createdAt.toDate() : null;
         return {
            id: d.id,
            no: n - i,
            n: x.name || "—",
            co: x.company || "",
            tp: x.type || "",
            ph: x.phone || "",
            em: x.email || "",
            dl: x.delivery || "—",
            d: oDate(ts),
            st: x.status === 1 ? 1 : 0,
            it: (x.items || []).map((a) => [a.t || "", Math.min(999999999, Math.max(0, Number(a.s) || 0))]),
            total: Math.min(999999999, Math.max(0, Number(x.total) || 0)),
            pay: Number(x.paySum) > 0 ? (x.paid === true ? 1 : 0) : null,
         };
      });
      oLoaded = true;
      oLoadFailed = false;
   } catch (e) {
      console.error("Замовлення не завантажились:", e);
      oLoadFailed = true;
      oToast("Не вдалося завантажити замовлення");
   }
   oBadge();
   if (oView === "list" && oq("cards")) {
      oFilters();
      oCards(false);
   }
}

function oFilters() {
   oq("segb").innerHTML = O_SEG.map(
      (c) =>
         `<button type="button" class="${oFilter === c[0] ? "on" : ""}" data-f="${c[0]}">${c[1]}</button>`,
   ).join("");
   oq("ind").style.transform = `translateX(${O_SEG.findIndex((c) => c[0] === oFilter) * 100}%)`;
   oq("segb")
      .querySelectorAll("button")
      .forEach((b) => {
         b.onclick = () => {
            oFilter = b.dataset.f;
            oShown = 15;
            oSaveState("list");
            oFilters();
            oCards(true);
         };
      });
   oBadge();
}

function oCards(anim) {
   const box = oq("cards");
   if (!box) return;
   const rows = ORD.filter((o) => oFilter === "all" || o.st === +oFilter);
   const lastNew = rows.map((o) => o.st).lastIndexOf(0);
   const n =
      oFilter === "0"
         ? rows.length
         : oFilter === "all"
           ? Math.max(oShown, lastNew + 3)
           : oShown;
   const vis = rows.slice(0, n);
   box.classList.toggle("o-na", !anim);
   if (!rows.length) {
      box.innerHTML =
         '<div class="o-empty">' +
         (!oLoaded
            ? oLoadFailed
               ? "Не вдалося завантажити замовлення"
               : "Завантаження…"
            : oFilter === "0"
              ? "Нових замовлень немає"
              : "Замовлень немає") +
         "</div>";
      return;
   }
   box.innerHTML =
      vis
         .map(
            (o, k) =>
               `<div class="o-wrap" data-id="${oEsc(o.id)}"><div class="o-delp"><button type="button" class="o-trash" aria-label="Видалити"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/></svg></button></div><div class="o-oc" style="animation-delay:${k * 60}ms"><div class="o-c1"><b>${oEsc(o.n)}</b><span>${oEsc(o.d)}</span></div><div class="o-c2"><span class="o-amt">${oMoney(oTot(o))}</span>${o.pay === null ? "" : `<span class="o-pay${o.pay ? "" : " no"}">${o.pay ? "Оплачено" : "Не оплачено"}</span>`}<button type="button" class="o-st o-s${o.st} ${o.st === 1 ? "o-fin" : ""}">${O_STATUS[o.st]}${o.st < 1 ? " ›" : " ✓"}</button></div></div></div>`,
         )
         .join("") +
      (rows.length > vis.length
         ? '<button type="button" class="o-more" id="o-more">Показати ще</button>'
         : "");
   const mb = oq("more");
   if (mb)
      mb.onclick = () => {
         oShown = vis.length + 15;
         oCards(false);
      };
   box.querySelectorAll(".o-wrap").forEach((w) => oBindCard(w));
}

const oById = (id) => ORD.find((o) => o.id === id);
const O_PANEL = 84; // ширина панелі з іконкою кошика

function oCloseSwipes(except) {
   document.querySelectorAll("#o-cards .o-wrap.open").forEach((w) => {
      if (w !== except) {
         w.classList.remove("open");
         w.querySelector(".o-oc").style.transform = "";
      }
   });
}

// Картка: клік — відкрити заказ; тягнемо вбік (палець або миша) — виїжджає «Видалити? Так / Ні»
function oBindCard(w) {
   const card = w.querySelector(".o-oc");
   const id = w.dataset.id;
   let x0 = 0, y0 = 0, dx = 0, drag = false, moved = false, base = 0, pid = null;
   card.addEventListener("pointerdown", (e) => {
      if (e.target.closest(".o-st") || (e.pointerType === "mouse" && e.button !== 0)) return;
      pid = e.pointerId;
      x0 = e.clientX;
      y0 = e.clientY;
      dx = 0;
      drag = false;
      moved = false;
      base = w.classList.contains("open") ? -O_PANEL : 0;
   });
   card.addEventListener("pointermove", (e) => {
      if (pid !== e.pointerId) return;
      const mx = e.clientX - x0, my = e.clientY - y0;
      if (!drag) {
         if (Math.abs(mx) > 8 && Math.abs(mx) > Math.abs(my)) {
            drag = true;
            moved = true;
            oCloseSwipes(w);
            card.style.transition = "none";
            try { card.setPointerCapture(pid); } catch (er) {}
         } else if (Math.abs(my) > 8) {
            pid = null;
            return;
         } else return;
      }
      dx = mx;
      const x = Math.max(-O_PANEL - 24, Math.min(0, base + dx));
      card.style.transform = `translateX(${x}px)`;
   });
   const end = (e) => {
      if (pid !== e.pointerId) return;
      pid = null;
      if (!drag) return;
      drag = false;
      card.style.transition = "";
      const open = base + dx < -O_PANEL / 2;
      w.classList.toggle("open", open);
      card.style.transform = open ? `translateX(${-O_PANEL}px)` : "";
   };
   card.addEventListener("pointerup", end);
   card.addEventListener("pointercancel", end);
   card.addEventListener("click", () => {
      if (moved) { moved = false; return; }
      if (w.classList.contains("open")) {
         w.classList.remove("open");
         card.style.transform = "";
         return;
      }
      oCloseSwipes(w);
      const o = oById(id);
      if (o) oShowOrder(ORD.indexOf(o));
   });
   // Кошик відкриває те саме вікно «Так / Ні», що й у відкритому заказі
   w.querySelector(".o-trash").onclick = () => {
      const o = oById(id);
      if (!o) return;
      oConfirm(
         "Видалити замовлення № " + o.no + "?",
         o.n + " · " + oMoney(oTot(o)) + ". Це не можна скасувати.",
         async () => {
            try {
               await deleteDoc(doc(db, "orders", id));
            } catch (e) {
               console.error("Замовлення не видалено:", e);
               w.classList.remove("open");
               card.style.transform = "";
               return oToast("Не вдалося видалити замовлення");
            }
            // плавно згортаємо картку
            w.style.height = w.offsetHeight + "px";
            void w.offsetWidth;
            w.classList.add("gone");
            w.style.height = "0px";
            ORD = ORD.filter((x) => x.id !== id);
            ORD.forEach((x, i) => { x.no = ORD.length - i; });
            oBadge();
            oToast("Замовлення видалено");
            setTimeout(() => {
               w.remove();
               const box = oq("cards");
               if (box && !box.querySelector(".o-wrap")) { oFilters(); oCards(false); }
            }, 380);
         },
      );
   };
   const st = w.querySelector(".o-st");
   st.onclick = (e) => {
      e.stopPropagation();
      const o = oById(id);
      if (!o) return;
      if (o.st >= 1) return oToast("Вже відправлено");
      oConfirm("Точно відправлено?", "№ " + o.no + " · " + o.n + " · " + oMoney(oTot(o)), () =>
         oChangeStatus(o, 1, () => {
            oBadge();
            oFilters();
            oCards(false);
         }),
      { yes: "Так", green: true });
   };
}

// Ставимо статус одразу, пишемо в базу; якщо не вийшло — повертаємо як було
async function oChangeStatus(o, v, redraw) {
   const was = o.st;
   if (v === was) return;
   o.st = v;
   redraw();
   oToast("№ " + o.no + ": " + (v === 1 ? "відправлено" : "знову новий"));
   try {
      await updateDoc(doc(db, "orders", o.id), { status: v });
   } catch (e) {
      console.error("Статус не збережено:", e);
      o.st = was;
      redraw();
      oToast("Не вдалося зберегти статус");
   }
}

// Плавне вікно «Так / Ні»
function oConfirm(title, text, onYes, opt) {
   opt = opt || {};
   const old = document.getElementById("o-modal");
   if (old) old.remove();
   const m = document.createElement("div");
   m.id = "o-modal";
   m.innerHTML = `<div class="o-mc"><h4>${oEsc(title)}</h4><p>${oEsc(text)}</p><div class="o-mb"><button type="button" class="o-no">Ні</button><button type="button" class="o-yes${opt.green ? " g" : ""}">${oEsc(opt.yes || "Так, видалити")}</button></div></div>`;
   document.body.appendChild(m);
   const close = () => {
      m.classList.remove("on");
      setTimeout(() => m.remove(), 300);
   };
   m.querySelector(".o-no").onclick = close;
   m.onclick = (e) => {
      if (e.target === m) close();
   };
   m.querySelector(".o-yes").onclick = () => {
      m.querySelector(".o-yes").style.pointerEvents = "none";
      close();
      onYes();
   };
   requestAnimationFrame(() => requestAnimationFrame(() => m.classList.add("on")));
}

function oShowList() {
   oView = "list";
   oSaveState("list");
   document.querySelector("#ord .o-tabs").style.display = "";
   oq("body").innerHTML =
      '<button type="button" class="o-add o-spr" id="o-add"><span>+ Додати замовлення</span></button><div class="o-seg"><i class="o-ind" id="o-ind"></i><div class="o-segb" id="o-segb"></div></div><div id="o-cards"></div>';
   oq("add").onclick = oShowAdd;
   oFilters();
   oCards(true);
}

function oAnimView() {
   const b = oq("body");
   b.classList.remove("o-vin");
   void b.offsetWidth;
   b.classList.add("o-vin");
}

function oShowOrder(i) {
   const o = ORD[i];
   if (!o) return;
   oView = "order";
   oSaveState("order", o.id);
   oAnimView();
   document.querySelector("#ord .o-tabs").style.display = "none";
   oq("body").innerHTML = `<button type="button" class="o-back" id="o-bk">← Назад</button>
 <div class="o-box"><div class="o-sw k${o.st}" id="o-sw"><i class="o-swi" style="transform:translateX(${o.st * 100}%)"></i>${O_STATUS.map((s, k) => `<button type="button" data-k="${k}" class="${o.st === k ? "on" : ""}">${s}</button>`).join("")}</div></div>
 <div class="o-box"><div class="o-who">${oEsc(o.n)}</div>${o.co ? `<div class="o-sub">${oEsc(o.co)}</div>` : ""}<a class="o-tel" href="tel:${oEsc(o.ph.replace(/\s/g, ""))}">📞 ${oEsc(o.ph)}</a>${o.em ? `<div class="o-sub">Email: ${oEsc(o.em)}</div>` : ""}<div class="o-sub">${oEsc(o.tp)}</div></div>
 <div class="o-box">${o.it.map((x) => `<div class="o-it"><span>${oEsc(x[0])}</span><b>${oMoney(x[1])}</b></div>`).join("")}<div class="o-tot"><span>Разом</span><span>${oMoney(oTot(o))}</span></div><div class="o-line">🚚 <b>${oEsc(o.dl)}</b></div></div>
 <button type="button" class="o-del" id="o-del">Видалити замовлення</button>`;
   oq("bk").onclick = () => {
      oAnimView();
      oShowList();
   };
   const paint = () => {
      const sw = oq("sw");
      sw.className = "o-sw k" + o.st;
      sw.querySelector(".o-swi").style.transform = `translateX(${o.st * 100}%)`;
      sw.querySelectorAll("button").forEach((x) =>
         x.classList.toggle("on", +x.dataset.k === o.st),
      );
      oBadge();
   };
   oq("sw")
      .querySelectorAll("button")
      .forEach((b) => {
         b.onclick = () => {
            const nw = +b.dataset.k;
            if (nw === o.st) return;
            if (nw === 1)
               oConfirm("Точно відправлено?", "№ " + o.no + " · " + o.n + " · " + oMoney(oTot(o)), () => oChangeStatus(o, 1, paint), { yes: "Так", green: true });
            else
               oConfirm("Скасувати «Відправлено»?", "Замовлення знову стане новим.", () => oChangeStatus(o, 0, paint), { yes: "Так" });
         };
      });
   oq("del").onclick = () =>
      oConfirm(
         "Видалити замовлення № " + o.no + "?",
         o.n + " · " + oMoney(oTot(o)) + ". Це не можна скасувати.",
         async () => {
            try {
               await deleteDoc(doc(db, "orders", o.id));
            } catch (e) {
               console.error("Замовлення не видалено:", e);
               return oToast("Не вдалося видалити замовлення");
            }
            oAnimView();
            oShowList();
            await loadOrders();
            oToast("Замовлення видалено");
         },
      );
   oBadge();
}

function oShowAdd() {
   oView = "add";
   oSaveState("add");
   oAnimView();
   document.querySelector("#ord .o-tabs").style.display = "none";
   oq("body").innerHTML = `<button type="button" class="o-back" id="o-bk">← Назад</button><div class="o-box o-form"><label>Ім'я<input id="o-fn" type="text" placeholder="Ім'я клієнта" autocomplete="off" maxlength="60"></label><label>Телефон<input id="o-fp" type="tel" placeholder="+380671234567" inputmode="tel" autocomplete="off" maxlength="20"></label><label>Що замовили<textarea id="o-fw" placeholder="Наприклад: торт «Горіховий» × 2" maxlength="400"></textarea></label><label>Сума, грн<input id="o-fs" type="text" inputmode="numeric" placeholder="0" autocomplete="off" maxlength="6"></label><label>Місто (Нова Пошта)<input id="o-fc" type="text" placeholder="Київ" autocomplete="off" maxlength="50"></label><label>Відділення НП (номер)<input id="o-fnp" type="text" inputmode="numeric" placeholder="12" autocomplete="off" maxlength="4"></label><label>Інше: самовивіз, по Києву…<input id="o-fo" type="text" placeholder="Необов'язково" autocomplete="off" maxlength="150"></label></div><button type="button" class="o-add" id="o-fsv">Додати замовлення</button>`;
   oq("bk").onclick = () => {
      oAnimView();
      oShowList();
   };
   // Обмеження полів: телефон — цифри/+/пробіл/дужки/дефіс, сума і номер відділення — тільки цифри
   const keep = (id, re) => {
      oq(id).addEventListener("input", (e) => {
         const v = e.target.value.replace(re, "");
         if (v !== e.target.value) e.target.value = v;
         e.target.classList.remove("o-err");
      });
   };
   keep("fp", /[^\d+()\s-]/g);
   keep("fs", /\D/g);
   keep("fnp", /\D/g);
   ["fn", "fw", "fc", "fo"].forEach((id) =>
      oq(id).addEventListener("input", (e) => e.target.classList.remove("o-err")),
   );
   oq("fsv").onclick = async () => {
      const name = oq("fn").value.trim();
      const what = oq("fw").value.trim();
      const phone = oq("fp").value.trim();
      const digits = phone.replace(/\D/g, "").length;
      const sum = parseInt(oq("fs").value, 10) || 0;
      const bad = (id, msg) => {
         oq(id).classList.add("o-err");
         oq(id).focus();
         oToast(msg);
      };
      if (name.length < 2) return bad("fn", "Вкажіть ім'я клієнта");
      if (digits < 10 || digits > 15) return bad("fp", "Телефон: від 10 до 15 цифр");
      if (!what) return bad("fw", "Вкажіть, що замовили");
      if (sum < 1 || sum > 999999) return bad("fs", "Сума: від 1 до 999 999 грн");
      const btn = oq("fsv");
      btn.style.pointerEvents = "none";
      try {
         await addDoc(collection(db, "orders"), {
            name,
            company: "",
            type: "Додано вручну",
            phone,
            email: "",
            delivery: oDelivery(),
            comment: "",
            source: "manual",
            status: 0,
            total: sum,
            items: [{ t: what, s: sum }],
            createdAt: new Date(),
         });
      } catch (e) {
         console.error("Замовлення не додано:", e);
         btn.style.pointerEvents = "";
         return oToast("Не вдалося додати замовлення");
      }
      oFilter = "all";
      oAnimView();
      oShowList();
      await loadOrders();
      oToast("Замовлення додано");
   };
}

// «Нова Пошта · Київ, відділення 12» зі окремих полів; «Інше» — самовивіз, по Києву тощо
function oDelivery() {
   const city = oq("fc").value.trim();
   const np = oq("fnp").value.trim().replace(/^№\s*/, "");
   const other = oq("fo").value.trim();
   const parts = [];
   if (city || np) {
      parts.push(
         "Нова Пошта · " +
            [city, np ? "відділення " + np : ""].filter(Boolean).join(", "),
      );
   }
   if (other) parts.push(other);
   return parts.join(" · ") || "—";
}

window.oTab = function (t, skipLoad) {
   try { sessionStorage.setItem(O_TAB_KEY, t); } catch (e) {}
   oq("tabO").classList.toggle("on", t === "o");
   oq("tabP").classList.toggle("on", t === "p");
   oq("tabK").classList.toggle("on", t === "k");
   oq("paneK").classList.toggle("o-hid", t !== "k");
   oq("paneO").classList.toggle("o-hid", t !== "o");
   oq("paneP").classList.toggle("o-hid", t !== "p");
   document.getElementById("ord").classList.toggle("p", t === "p");
   window.scrollTo({ top: 0 });
   if (!skipLoad && t === "o" && oView === "list") loadOrders();
};

function oInit() {
   let t = "o";
   let st = {};
   try {
      t = ["p", "k"].includes(sessionStorage.getItem(O_TAB_KEY)) ? sessionStorage.getItem(O_TAB_KEY) : "o";
      st = JSON.parse(sessionStorage.getItem(O_STATE_KEY) || "{}") || {};
   } catch (e) {}
   if (["all", "0", "1"].includes(st.f)) oFilter = st.f;
   // Після оновлення сторінки повертаємось на той самий екран
   if (t === "o" && st.v === "add") {
      oShowAdd();
      oTab(t, true);
      loadOrders();
      return;
   }
   oView = "list";
   oShowList();
   oTab(t, true);
   if (t === "o" && st.v === "order" && st.id) {
      loadOrders().then(() => {
         const i = ORD.findIndex((o) => o.id === st.id);
         if (i >= 0 && oView === "list") oShowOrder(i);
      });
   } else {
      loadOrders(); // і на «Товарах» потрібен лічильник нових
   }
}

// Повернулись на вкладку браузера — підтягуємо нові замовлення (тільки зі списку)
document.addEventListener("visibilitychange", () => {
   if (!document.hidden && auth.currentUser && oView === "list") {
      const tabOn = !oq("paneO").classList.contains("o-hid");
      if (tabOn) loadOrders();
   }
});

/* ===================== ОПЛАТА (LiqPay) ===================== */
const pq = (id) => document.getElementById("pay-" + id);
let payOn = false;

async function payApi(method, body) {
   const token = await auth.currentUser.getIdToken();
   const res = await fetch(method === "GET" ? "/api/pay?admin=1" : "/api/pay", {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
   });
   const data = await res.json().catch(() => ({}));
   if (!data.ok) throw new Error(data.error || "помилка сервера");
   return data;
}

async function loadPay() {
   try {
      const d = await payApi("GET");
      payOn = d.on;
      pq("on").checked = d.on;
      pq("pub").value = d.pub;
      pq("priv").value = "";
      pq("priv").placeholder = d.hasKey ? "************" : "";
   } catch (e) {
      console.error("Налаштування оплати не завантажились:", e);
   }
}

pq("save").onclick = async () => {
   const btn = pq("save");
   btn.disabled = true;
   try {
      await payApi("POST", { pub: pq("pub").value, priv: pq("priv").value });
      await loadPay();
      btn.textContent = "✓ Збережено";
      setTimeout(() => (btn.textContent = "Зберегти"), 1500);
   } catch (e) {
      oToast("Не збережено: " + e.message);
   }
   btn.disabled = false;
};

// Галочка змінюється лише після «Так»
pq("on").onchange = () => {
   const on = pq("on").checked;
   pq("on").checked = payOn;
   const ov = document.createElement("div");
   ov.className = "pay-ov";
   ov.innerHTML = `<div class="pay-dlg"><h3>${on ? "Увімкнути" : "Вимкнути"} оплату на сайті?</h3><p class="pay-hint">${on ? "Покупці платитимуть карткою після замовлення." : "Замовлення приходитимуть без оплати."}</p><div><button type="button" class="yes">Так</button><button type="button" class="no">Ні</button></div></div>`;
   document.body.appendChild(ov);
   const close = () => {
      ov.classList.remove("on");
      setTimeout(() => ov.remove(), 300);
   };
   ov.querySelector(".no").onclick = close;
   ov.querySelector(".yes").onclick = async () => {
      close();
      try {
         await payApi("POST", { on });
         payOn = on;
         pq("on").checked = on;
      } catch (e) {
         oToast(e.message);
      }
   };
   requestAnimationFrame(() => requestAnimationFrame(() => ov.classList.add("on")));
};
