import { initializeApp } from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import {
   getFirestore,
   collection,
   getDocs,
   query,
   orderBy,
   doc,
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
const db = getFirestore(app);

/* ======================
   CATEGORIES
   ====================== */
const CATEGORIES = [
   {
      id: "tort",
      name: "Вафельні торти",
      slogan: "Свято, доступне щодня",
      emoji: "🎂",
   },
   {
      id: "horishky",
      name: "Горішки та трубочки",
      slogan: "Улюблений смак з дитинства",
      emoji: "🥜",
   },
   {
      id: "pechyvo",
      name: "Печиво та десерти",
      slogan: "Вже захочеш ще",
      emoji: "🍪",
   },
];

/* ======================
   РЕЖИМИ ПОКУПКИ (для себе / для бізнесу)
   ====================== */
// Роздрібні замовлення поки закриті. Коли власниця внесе роздрібні ціни —
// змінити false на true, і кнопка «Для себе» запрацює.
const RETAIL_ENABLED = true;

// за замовчуванням «Для себе»; хто сам обрав «Для бізнесу», у того так і лишається
let shopMode = RETAIL_ENABLED ? "retail" : "business";
try {
   if (localStorage.getItem("milfeyMode") === "business")
      shopMode = "business";
} catch (e) {}

// мінімальні суми (змінюються в адмінці)
let orderRules = { minNova: 900, minPickup: 900, minKyiv: 1000 };

let deliveryMethod = "nova"; // nova | pickup | kyiv

function isRetail() {
   return shopMode === "retail";
}

function priceOf(p) {
   if (isRetail() && Number(p.retailPrice) > 0) return Number(p.retailPrice);
   return Number(p.price);
}

function availableMethods() {
   return isRetail() ? ["nova", "pickup"] : ["nova", "pickup", "kyiv"];
}

function minFor(method) {
   if (isRetail()) return 0;
   if (method === "nova") return orderRules.minNova;
   if (method === "pickup") return orderRules.minPickup;
   return orderRules.minKyiv;
}

function overallMin() {
   return Math.min(...availableMethods().map(minFor));
}

function deliveryInfoHTML() {
   const kyiv = !isRetail()
      ? `<div class="delivery-item">
        <span class="delivery-icon">🏙️</span>
        <div>
          <div class="delivery-name">По Києву — від ${orderRules.minKyiv} грн</div>
          <div class="delivery-sub">Доставка безкоштовна</div>
        </div>
      </div>`
      : "";
   const novaMin = isRetail() ? "" : ` — від ${orderRules.minNova} грн`;
   const pickMin = isRetail() ? "" : ` — від ${orderRules.minPickup} грн`;
   return `
      <div class="delivery-item">
        <span class="delivery-icon">📦</span>
        <div>
          <div class="delivery-name">Нова Пошта${novaMin}</div>
          <div class="delivery-sub">Пакування за наш рахунок, доставка за ваш</div>
        </div>
      </div>
      ${kyiv}
      <div class="delivery-item">
        <span class="delivery-icon">🏠</span>
        <div>
          <div class="delivery-name">Самовивіз${pickMin}</div>
          <div class="delivery-sub">вул. Світлицького, 35<br>Пн–Пт, з 10:00 до 17:00</div>
        </div>
      </div>`;
}

function renderModeUI() {
   const box = document.getElementById("modeBox");
   const existing = box && box.querySelector(".mode-switch");
   if (existing) {
      // перемикач вже на сторінці — лише оновлюємо стан, без перемальовування
      const btns = existing.querySelectorAll(".mode-btn");
      btns[0].classList.toggle("active", isRetail());
      btns[1].classList.toggle("active", !isRetail());
      const note = document.getElementById("modeNote");
      if (note) {
         note.classList.remove("mode-note-soon");
         note.textContent = isRetail()
            ? "Роздрібні ціни"
            : `Оптові ціни діють при замовленні від ${orderRules.minNova} грн`;
      }
   } else if (box) {
      box.className = "mode-box";
      box.innerHTML = `<div class="mode-switch">
        <button class="mode-btn ${isRetail() ? "active" : ""}" onclick="setMode('retail')">Для себе${RETAIL_ENABLED ? "" : '<span class="mode-soon">Скоро</span>'}</button>
        <button class="mode-btn ${isRetail() ? "" : "active"}" onclick="setMode('business')">Для бізнесу</button>
      </div>
      <div class="mode-note" id="modeNote">${isRetail() ? "Роздрібні ціни" : `Оптові ціни діють при замовленні від ${orderRules.minNova} грн`}</div>`;
   }
   const ml = document.getElementById("cartModeLine");
   if (ml) {
      ml.className = "cart-mode-line" + (isRetail() ? " retail" : "");
      ml.textContent = isRetail()
         ? "🧁 Роздрібні ціни (для себе)"
         : "🏢 Оптові ціни (для бізнесу)";
   }
   document
      .querySelectorAll(".delivery-info-items")
      .forEach((el) => (el.innerHTML = deliveryInfoHTML()));
}

// оновлює ціни на сторінці «на місці», без перемальовування каталогу
function refreshPrices() {
   document.querySelectorAll("[data-pid]").forEach((el) => {
      const p = products.find((x) => x.id === el.dataset.pid);
      if (p) el.innerHTML = `${priceOf(p)} <small>грн</small>${modeTagHTML()}`;
   });
}

function modeTagHTML() {
   return isRetail()
      ? '<span class="mode-tag retail">РОЗДРІБ</span>'
      : '<span class="mode-tag">ОПТ</span>';
}

window.setMode = function (mode) {
   if (mode === "retail" && !RETAIL_ENABLED) {
      const note = document.getElementById("modeNote");
      if (note) {
         note.textContent = "Роздрібні замовлення скоро запрацюють";
         note.classList.add("mode-note-soon");
         clearTimeout(window._modeNoteTimer);
         window._modeNoteTimer = setTimeout(renderModeUI, 3500);
      }
      return;
   }
   shopMode = mode;
   try {
      localStorage.setItem("milfeyMode", mode);
   } catch (e) {}
   if (!availableMethods().includes(deliveryMethod)) deliveryMethod = "nova";
   renderModeUI();
   refreshPrices();
   updateCartUI();
};

async function loadOrderRules() {
   try {
      const snap = await getDoc(doc(db, "settings", "orderRules"));
      if (snap.exists()) {
         const d = snap.data();
         ["minNova", "minPickup", "minKyiv"].forEach((k) => {
            if (Number(d[k]) > 0) orderRules[k] = Number(d[k]);
         });
      }
   } catch (e) {
      console.error("Помилка завантаження мінімальних сум:", e);
   }
}

/* ======================
   CART STATE
   ====================== */
let cart = {};
let products = [];

/* товар, якого немає в наявності (позначає власниця в адмінці) */
const isOut = (p) => p.inStock === false;
const OUT_TEXT = "Немає в наявності";
const badgeHTML = (p) =>
   isOut(p)
      ? `<div class="product-badge badge-out">${OUT_TEXT}</div>`
      : p.badge
        ? `<div class="product-badge badge-${p.badge}">${p.badge === "new" ? "🆕 Новинка" : "🔥 Хіт продажів"}</div>`
        : "";
const cartHasOut = () => Object.keys(cart).some((id) => products.some((p) => p.id === id && isOut(p)));

/* кошик зберігається в браузері покупця, щоб не зникав після оновлення сторінки */
const CART_KEY = "milfeyCart";

function saveCart() {
   try {
      localStorage.setItem(CART_KEY, JSON.stringify(cart));
   } catch (e) {}
}

/* повертає збережений кошик; товари, яких уже немає в каталозі, відкидаються */
function restoreCart() {
   if (!products.length) return;
   try {
      const saved = JSON.parse(localStorage.getItem(CART_KEY) || "{}");
      Object.entries(saved || {}).forEach(([id, qty]) => {
         if (Number.isInteger(qty) && qty > 0 && products.some((p) => p.id === id)) cart[id] = qty;
      });
   } catch (e) {}
   updateCartUI();
}

/* catalog navigation state */
let catalogState = { view: "categories", category: null, product: null };
let galleryIndex = 0;
let categoryCovers = {}; // кастомні обкладинки з адмінки

/* чи вже виконали початкову маршрутизацію за URL (щоб не робити це двічі) */
let initialRouteApplied = false;

/* ======================
   ROUTING (реальні URL для категорій і товарів)
   ====================== */

/* перетворює поточний catalogState у шлях URL */
function stateToPath(state) {
   if (state.view === "list" && state.category) {
      return `/catalog/${state.category}`;
   }
   if (state.view === "detail" && state.category && state.product) {
      return `/product/${state.category}/${state.product}`;
   }
   return "/";
}

/* записує URL в адресний рядок без перезавантаження сторінки */
function pushRoute(state) {
   const path = stateToPath(state);
   if (window.location.pathname !== path) {
      window.history.pushState(null, "", path);
   }
   updateMetaForState(state);
}

/* оновлює <title> під поточний екран (проста SEO-допомога) */
function updateMetaForState(state) {
   if (state.view === "detail" && state.product) {
      const p = products.find((x) => x.id === state.product);
      if (p) {
         document.title = `${p.name} — Milfey`;
         return;
      }
   }
   if (state.view === "list" && state.category) {
      const cat = categoryInfo(state.category);
      if (cat) {
         document.title = `${cat.name} — Milfey`;
         return;
      }
   }
   document.title = "Milfey — Вафельні торти";
}

/* читає поточний URL і виставляє catalogState (виклик при першому завантаженні та на popstate) */
function applyRouteFromLocation(scroll) {
   const parts = window.location.pathname.split("/").filter(Boolean);

   if (parts[0] === "product" && parts[1] && parts[2]) {
      const cat = categoryInfo(parts[1]);
      const exists = products.some((p) => p.id === parts[2]);
      if (cat && exists) {
         catalogState = {
            view: "detail",
            category: parts[1],
            product: parts[2],
         };
         galleryIndex = 0;
         renderProducts();
         updateMetaForState(catalogState);
         if (scroll) document.getElementById("catalog").scrollIntoView();
         return;
      }
   }

   if (parts[0] === "catalog" && parts[1]) {
      const cat = categoryInfo(parts[1]);
      if (cat) {
         catalogState = { view: "list", category: parts[1], product: null };
         renderProducts();
         updateMetaForState(catalogState);
         if (scroll) document.getElementById("catalog").scrollIntoView();
         return;
      }
   }

   // невідомий або кореневий шлях — показуємо категорії
   catalogState = { view: "categories", category: null, product: null };
   renderProducts();
   updateMetaForState(catalogState);
}

/* назад/вперед у браузері */
window.addEventListener("popstate", () => {
   applyRouteFromLocation(false);
});

/* ======================
   LOAD CATEGORY COVERS
   ====================== */
async function loadCategoryCovers() {
   try {
      const snap = await getDoc(doc(db, "settings", "categoryCovers"));
      if (snap.exists()) categoryCovers = snap.data();
   } catch (e) {
      console.error("Помилка завантаження обкладинок:", e);
   }
}

/* ======================
   LOAD PRODUCTS FROM FIREBASE
   ====================== */
async function loadProducts() {
   try {
      const q = query(collection(db, "products"), orderBy("createdAt", "desc"));
      const [, , snapRes] = await Promise.allSettled([
         loadCategoryCovers(),
         loadOrderRules(),
         getDocs(q),
      ]);
      if (snapRes.status === "rejected") throw snapRes.reason;
      const snapshot = snapRes.value;
      products = snapshot.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
      restoreCart();
      checkPending();

      if (!initialRouteApplied) {
         initialRouteApplied = true;
         applyRouteFromLocation(false);
      } else {
         renderProducts();
      }
   } catch (e) {
      console.error("Помилка завантаження товарів:", e);
      if (!initialRouteApplied) {
         initialRouteApplied = true;
         applyRouteFromLocation(false);
      } else {
         renderProducts();
      }
   }
}

/* ======================
   HELPERS
   ====================== */
function getPhotos(p) {
   if (Array.isArray(p.photos) && p.photos.length) return p.photos;
   if (p.photoUrl) return [p.photoUrl];
   return [];
}

function getMainPhoto(p) {
   return getPhotos(p)[0] || "";
}

function categoryInfo(id) {
   return CATEGORIES.find((c) => c.id === id);
}

/* ======================
   MAIN RENDER SWITCH
   ====================== */
function renderProducts() {
   const grid = document.getElementById("productGrid");
   renderModeUI();

   if (catalogState.view === "categories") renderCategoriesView(grid);
   else if (catalogState.view === "list") {
      renderListView(grid);
      animateCards();
   } else if (catalogState.view === "detail") renderDetailView(grid);
}

/* ======================
   VIEW 1: CATEGORIES
   ====================== */
function renderCategoriesView(grid) {
   grid.innerHTML = `<div class="category-grid">${CATEGORIES.map((c) => {
      const photo = categoryCoverPhoto(c.id);
      return `
    <div class="category-card" onclick="selectCategory('${c.id}')">
      <div class="category-card-anim">
        <div class="category-cover" data-cat="${c.id}" ${photo ? `data-lazy-cover="${photo}"` : ""}>
          <div class="category-cover-icon">${c.emoji}</div>
          <div class="category-cover-overlay"></div>
          <div class="category-cover-content">
            <div class="category-cover-name">${c.name}</div>
            <div class="category-cover-slogan">${c.slogan}</div>
            <button class="btn-teal category-cover-btn" onclick="event.stopPropagation(); selectCategory('${c.id}')">Замовити</button>
          </div>
        </div>
      </div>
    </div>`;
   }).join("")}</div>`;

   lazyLoadCategoryCovers();
}

/* ліниве завантаження фото обкладинок — вантажимо, коли блок видно на ~15% */
function lazyLoadCategoryCovers() {
   const covers = document.querySelectorAll(".category-cover[data-lazy-cover]");
   if (!covers.length) return;

   if (!("IntersectionObserver" in window)) {
      covers.forEach((el) => {
         el.style.setProperty(
            "--cover-photo",
            `url('${el.dataset.lazyCover}')`,
         );
         el.classList.add("has-photo");
      });
      return;
   }

   const io = new IntersectionObserver(
      (entries) => {
         entries.forEach((entry) => {
            if (entry.isIntersecting) {
               const el = entry.target;
               el.style.setProperty(
                  "--cover-photo",
                  `url('${el.dataset.lazyCover}')`,
               );
               el.classList.add("has-photo");
               io.unobserve(el);
            }
         });
      },
      { threshold: 0.15 },
   );

   covers.forEach((el) => io.observe(el));
}

/* обкладинка категорії: спочатку кастомне фото з адмінки, інакше — перше фото товару цієї категорії */
function categoryCoverPhoto(catId) {
   if (categoryCovers[catId]) return categoryCovers[catId];
   const first = products.find((p) => p.category === catId);
   return first ? getMainPhoto(first) : "";
}

window.selectCategory = function (catId) {
   catalogState = { view: "list", category: catId, product: null };
   pushRoute(catalogState);
   renderProducts();
   document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
};

/* ======================
   VIEW 2: PRODUCT LIST (по категорії)
   ====================== */

function truncate(text, max) {
   if (!text) return "";
   return text.length > max ? text.slice(0, max).trim() + "…" : text;
}
function renderListView(grid) {
   const cat = categoryInfo(catalogState.category);
   const list = products.filter((p) => p.category === catalogState.category);

   const header = `
    <div class="catalog-nav">
      <button class="catalog-back" onclick="backToCategories()">←</button>
      <div class="catalog-nav-title">${cat ? cat.name : "Товари"}</div>
    </div>
    <div class="catalog-breadcrumbs">Каталог › ${cat ? cat.name : ""}</div>`;

   if (!list.length) {
      grid.innerHTML = `${header}
        <div class="products-empty">
          <div class="products-empty-icon">🧇</div>
          <p class="products-empty-title">У цій категорії поки немає товарів</p>
        </div>`;
      return;
   }

   grid.innerHTML = `${header}<div class="products">${list
      .map(
         (p, i) => `
    <div class="card ${isOut(p) ? "out" : ""}" style="transition-delay:${i * 100}ms" onclick="selectProduct('${p.id}')">
      <div class="card-img">
        <img src="${getMainPhoto(p)}" alt="${p.name}" loading="lazy" />
        ${badgeHTML(p)}
      </div>
    <div class="card-body">
        <div class="card-name">${p.name}</div>
        <div class="card-desc">${truncate(p.desc, 60)}</div>
        <div class="card-footer">
          <div class="price" data-pid="${p.id}">${priceOf(p)} <small>грн</small>${modeTagHTML()}</div>
          <span class="card-details-link">Детальніше →</span>
        </div>
      </div>
    </div>`,
      )
      .join("")}</div>`;
}

window.backToCategories = function () {
   catalogState = { view: "categories", category: null, product: null };
   pushRoute(catalogState);
   renderProducts();
   document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
};

/* ======================
   VIEW 3: PRODUCT DETAIL
   ====================== */
window.selectProduct = function (id) {
   const p = products.find((x) => x.id === id);
   catalogState = {
      view: "detail",
      category: p ? p.category : catalogState.category,
      product: id,
   };
   pushRoute(catalogState);
   galleryIndex = 0;
   renderProducts();
   document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
};

window.backToList = function () {
   catalogState = {
      view: "list",
      category: catalogState.category,
      product: null,
   };
   pushRoute(catalogState);
   renderProducts();
   document.getElementById("catalog").scrollIntoView({ behavior: "smooth" });
};

function renderDetailView(grid) {
   const p = products.find((x) => x.id === catalogState.product);
   if (!p) {
      grid.innerHTML = "";
      catalogState = { view: "categories", category: null, product: null };
      pushRoute(catalogState);
      renderProducts();
      return;
   }
   const cat = categoryInfo(p.category);
   const photos = getPhotos(p);
   if (galleryIndex >= photos.length) galleryIndex = 0;

   const thumbs = photos
      .map(
         (url, i) => `
    <div class="gallery-thumb ${i === galleryIndex ? "active" : ""}" onclick="setGalleryIndex(${i})">
      <img src="${url}" alt="${p.name}" />
    </div>`,
      )
      .join("");

   grid.innerHTML = `
    <div class="catalog-nav">
      <button class="catalog-back" onclick="backToList()">←</button>
      <div class="catalog-nav-title">Назад до ${cat ? cat.name : "каталогу"}</div>
    </div>
    <div class="catalog-breadcrumbs">Каталог › ${cat ? cat.name : ""} › ${p.name}</div>
    <div class="product-detail ${isOut(p) ? "out" : ""}">
      <div class="product-detail-gallery">
        <div class="product-detail-main" onclick="openLightbox()">
          <img src="${photos[galleryIndex] || ""}" alt="${p.name}" />
          <div class="zoom-hint">🔍</div>
          ${badgeHTML(p)}
        </div>
        ${photos.length > 1 ? `<div class="gallery-thumbs">${thumbs}</div>` : ""}
      </div>
      <div class="product-detail-info">
        <h2 class="product-detail-name">${p.name}</h2>
        <p class="product-detail-desc">${p.desc}</p>
        <div class="product-detail-weight">
          ${p.weight ? "Вага: " + p.weight + (p.unit ? " " + p.unit : "") : ""}
        </div>
        <div class="product-detail-price" data-pid="${p.id}">${priceOf(p)} <small>грн</small>${modeTagHTML()}</div>
       ${isOut(p) ? `<button class="btn-teal btn-full out" disabled>${OUT_TEXT}</button>` : `<button class="btn-teal btn-full ${cart[p.id] ? "added" : ""}" id="btn-${p.id}" onclick="addToCart('${p.id}')">${cart[p.id] ? "✓ Додано" : '<i class="ti ti-shopping-cart"></i> В кошик'}</button>`}

        <div class="detail-spacer"></div>

        <div class="product-detail-delivery">
          <div class="delivery-info-title">🚚 Доставка та самовивіз</div>
          <div class="delivery-info-items">${deliveryInfoHTML()}</div>
        </div>
      </div>
    </div>`;
}

window.setGalleryIndex = function (i) {
   galleryIndex = i;
   renderDetailView(document.getElementById("productGrid"));
};

/* ======================
   LIGHTBOX (повноекранний перегляд фото)
   ====================== */
let lightboxIndex = 0;

function ensureLightboxDOM() {
   if (document.getElementById("lightboxOverlay")) return;

   const overlay = document.createElement("div");
   overlay.id = "lightboxOverlay";
   overlay.className = "lightbox-overlay";
   overlay.innerHTML = `
    <button class="lightbox-close" onclick="closeLightbox()">✕</button>
    <button class="lightbox-arrow lightbox-prev" onclick="lightboxPrev(event)">‹</button>
    <img class="lightbox-img" id="lightboxImg" src="" alt="" />
    <button class="lightbox-arrow lightbox-next" onclick="lightboxNext(event)">›</button>
   `;
   overlay.addEventListener("click", (e) => {
      if (e.target === overlay) closeLightbox();
   });
   document.body.appendChild(overlay);

   /* свайп на мобілці всередині лайтбоксу */
   let startX = 0;
   overlay.addEventListener(
      "touchstart",
      (e) => {
         startX = e.touches[0].clientX;
      },
      { passive: true },
   );
   overlay.addEventListener(
      "touchend",
      (e) => {
         const endX = e.changedTouches[0].clientX;
         const delta = endX - startX;
         if (delta > 60) lightboxPrev();
         else if (delta < -60) lightboxNext();
      },
      { passive: true },
   );
}

window.openLightbox = function () {
   const p = products.find((x) => x.id === catalogState.product);
   if (!p) return;
   const photos = getPhotos(p);
   if (!photos.length) return;

   ensureLightboxDOM();
   lightboxIndex = galleryIndex;
   document.getElementById("lightboxImg").src = photos[lightboxIndex];
   document.getElementById("lightboxOverlay").classList.add("open");
   document.body.style.overflow = "hidden";
};

window.closeLightbox = function () {
   const overlay = document.getElementById("lightboxOverlay");
   if (overlay) overlay.classList.remove("open");
   document.body.style.overflow = "";
};

window.lightboxNext = function (e) {
   if (e) e.stopPropagation();
   const p = products.find((x) => x.id === catalogState.product);
   if (!p) return;
   const photos = getPhotos(p);
   lightboxIndex = (lightboxIndex + 1) % photos.length;
   document.getElementById("lightboxImg").src = photos[lightboxIndex];
};

window.lightboxPrev = function (e) {
   if (e) e.stopPropagation();
   const p = products.find((x) => x.id === catalogState.product);
   if (!p) return;
   const photos = getPhotos(p);
   lightboxIndex = (lightboxIndex - 1 + photos.length) % photos.length;
   document.getElementById("lightboxImg").src = photos[lightboxIndex];
};

document.addEventListener("keydown", (e) => {
   const overlay = document.getElementById("lightboxOverlay");
   if (!overlay || !overlay.classList.contains("open")) return;
   if (e.key === "Escape") closeLightbox();
   if (e.key === "ArrowRight") lightboxNext();
   if (e.key === "ArrowLeft") lightboxPrev();
});

/* ======================
   CARD ANIMATION
   ====================== */
function animateCards() {
   const cards = document.querySelectorAll(".card");
   if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(
         (entries) => {
            entries.forEach((e) => {
               if (e.isIntersecting) {
                  e.target.classList.add("visible");
                  io.unobserve(e.target);
               }
            });
         },
         { threshold: 0.1 },
      );
      cards.forEach((c) => io.observe(c));
   } else {
      cards.forEach((c) => c.classList.add("visible"));
   }
}

/* ======================
   CART
   ====================== */
window.addToCart = function (id) {
   if (cart[id]) return;
   if (products.some((p) => p.id === id && isOut(p))) return;
   cart[id] = 1;
   updateCartUI();
   const btn = document.getElementById("btn-" + id);
   if (btn) {
      btn.textContent = "✓ Додано";
      btn.classList.add("added");
   }
};

window.changeQty = function (id, delta) {
   if (!cart[id]) return;
   if (delta > 0 && products.some((p) => p.id === id && isOut(p))) return;
   cart[id] += delta;
   if (cart[id] <= 0) {
      delete cart[id];
      const btn = document.getElementById("btn-" + id);
      if (btn) {
         btn.textContent = "В кошик";
         btn.classList.remove("added");
      }
   }
   updateCartUI();
};

function updateCartUI() {
   saveCart();
   dropStalePending();
   const total = Object.values(cart).reduce((a, b) => a + b, 0);
   const desktopCount = document.getElementById("cartCountDesktop");
   const mobileCount = document.getElementById("cartCountMobile");
   desktopCount.textContent = total;
   mobileCount.textContent = total;
   desktopCount.classList.toggle("has-items", total > 0);
   mobileCount.classList.toggle("has-items", total > 0);
   renderCartItems();
}

function renderCartItems() {
   const body = document.getElementById("drawerBody");
   const foot = document.getElementById("drawerFoot");
   const keys = Object.keys(cart);
   const modeLine = document.getElementById("cartModeLine");
   if (modeLine) modeLine.style.display = keys.length ? "" : "none";

   if (!keys.length) {
      body.innerHTML = `
      <div class="drawer-empty">
        <div style="font-size:56px;margin-bottom:16px;">🛒</div>
        <p style="font-size:16px;font-weight:900;color:#1a2d35;margin-bottom:8px;">Кошик порожній</p>
        <p style="font-size:14px;color:#4a6f7c;">Додайте щось смачне<br>з нашого каталогу!</p>
        <button class="btn-teal" onclick="toggleCart()" style="margin-top:20px;padding:10px 24px;font-size:14px;">Перейти до каталогу</button>
      </div>`;
      foot.style.display = "none";
      return;
   }

   let sum = 0,
      html = "";
   keys.forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (!p) return;
      const qty = cart[id];
      const pr = priceOf(p);
      const out = isOut(p);
      if (!out) sum += pr * qty;
      html += `
      <div class="cart-item">
        <div class="cart-item-icon"><img src="${getMainPhoto(p)}" alt="${p.name}" style="width:100%;height:100%;object-fit:cover;border-radius:10px;" /></div>
        <div class="cart-item-info">
          <div class="cart-item-name">${p.name}</div>
          ${out ? `<div class="cart-item-out">${OUT_TEXT}. Приберіть з кошика, щоб замовити.</div>` : `<div class="cart-item-price">${pr} грн × ${qty} = ${pr * qty} грн</div>`}
        </div>
        <div class="qty-ctrl">
          <button class="qty-btn" onclick="changeQty('${id}',-1)">−</button>
          <span class="qty-num">${qty}</span>
          <button class="qty-btn" onclick="changeQty('${id}',1)">+</button>
        </div>
      </div>`;
   });

   body.innerHTML = pendingHTML() + html;
   foot.style.display = "";
   document.getElementById("totalPrice").textContent = sum + " грн";
   updateCartMinState(sum);
}

/* ======================
   DRAWER / SCREENS
   ====================== */
window.toggleCart = function () {
   const isOpen = document.getElementById("drawer").classList.contains("open");
   document.getElementById("drawer").classList.toggle("open");
   document.getElementById("drawerOverlay").classList.toggle("open");
   document.body.style.overflow = isOpen ? "" : "hidden";
   if (!isOpen) {
      showScreen("screenCart", "left");
      if (paidUnseen) {
         paidUnseen = false;
         showSuccess(true);
      } else checkPending();
   }

   const callBtn = document.getElementById("callBtn");
   if (callBtn) callBtn.style.display = isOpen ? "" : "none";
   // поки відкритий кошик, кнопка асистента згорнута в ярличок і не заважає оформленню
   window.dispatchEvent(new CustomEvent("azb-tuck", { detail: !isOpen }));
};

window.showScreen = function (toId, dir) {
   if (!dir) dir = "right";
   document.querySelectorAll(".drawer-screen").forEach((s) => {
      s.classList.remove("active", "left", "right");
      s.classList.add(
         s.id === toId ? "active" : dir === "right" ? "left" : "right",
      );
   });
   if (toId === "screenOrder") {
      fillOrderSummary();
      renderDeliveryChoice();
      loadPayChoice();
   }
};

/* вибір «зараз / при отриманні» — тільки коли оплата увімкнена в адмінці */
let payOn = false;
let payLater = false;

async function loadPayChoice() {
   try {
      const r = await fetch("/api/pay");
      payOn = Boolean((await r.json()).on);
   } catch (e) {
      payOn = false;
   }
   document.getElementById("groupPay").style.display = payOn ? "" : "none";
}

window.choosePay = function (later) {
   payLater = later;
   document.getElementById("optNow").classList.toggle("active", !later);
   document.getElementById("optLater").classList.toggle("active", later);
};

function fillOrderSummary() {
   const keys = Object.keys(cart);
   let sum = 0,
      html = "";
   keys.forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (!p) return;
      const qty = cart[id];
      const pr = priceOf(p);
      sum += pr * qty;
      html += `<div class="order-summary-item"><span>${p.name} × ${qty}</span><span>${pr * qty} грн</span></div>`;
   });
   html += `<div class="order-summary-total"><span>Разом</span><span>${sum} грн</span></div>`;
   document.getElementById("orderSummary").innerHTML =
      '<div class="order-summary-title">Ваше замовлення</div>' + html;
}

/* ======================
   МІНІМАЛЬНА СУМА + СПОСІБ ДОСТАВКИ
   ====================== */
function updateCartMinState(sum) {
   const btn = document.getElementById("checkoutBtn");
   const msg = document.getElementById("minMsg");
   if (!btn || !msg) return;
   const need = overallMin();
   if (cartHasOut()) {
      btn.disabled = true;
      msg.style.display = "block";
      msg.textContent = "Приберіть з кошика товари, яких немає в наявності";
   } else if (sum < need) {
      btn.disabled = true;
      msg.style.display = "block";
      msg.textContent = `Мінімальна сума ${need} грн. Додайте ще на ${need - sum} грн`;
   } else {
      btn.disabled = false;
      msg.style.display = "none";
   }
}

function cartTotal() {
   let sum = 0;
   Object.keys(cart).forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (p && !isOut(p)) sum += priceOf(p) * cart[id];
   });
   return sum;
}

const METHOD_LABELS = {
   nova: "📦 Нова Пошта",
   pickup: "🏠 Самовивіз",
   kyiv: "🏙️ По Києву",
};

function renderDeliveryChoice() {
   const wrap = document.getElementById("deliveryChoice");
   if (!wrap) return;
   const sum = cartTotal();
   const methods = availableMethods();
   if (!methods.includes(deliveryMethod) || sum < minFor(deliveryMethod)) {
      const ok = methods.find((m) => sum >= minFor(m));
      deliveryMethod = ok || "nova";
   }
   wrap.innerHTML = methods
      .map((m) => {
         const locked = sum < minFor(m);
         const note = locked
            ? `<small>від ${minFor(m)} грн</small>`
            : m === "kyiv"
              ? "<small>безкоштовно</small>"
              : "";
         return `<button type="button" class="delivery-opt ${m === deliveryMethod ? "active" : ""} ${locked ? "locked" : ""}" ${locked ? "disabled" : ""} onclick="chooseDelivery('${m}')">${METHOD_LABELS[m]}${note}</button>`;
      })
      .join("");
   const co = document.getElementById("companyGroup");
   if (co) co.style.display = isRetail() ? "none" : "";
   applyDeliveryFields();
}

window.chooseDelivery = function (m) {
   if (cartTotal() < minFor(m)) return;
   deliveryMethod = m;
   renderDeliveryChoice();
};

function applyDeliveryFields() {
   const show = (id, on) => {
      const el = document.getElementById(id);
      if (el) el.style.display = on ? "" : "none";
   };
   show("rowNova", deliveryMethod === "nova");
   show("groupAddress", deliveryMethod === "kyiv");
   show("pickupNote", deliveryMethod === "pickup");
}

/* ======================
   TELEGRAM
   ====================== */
// Замовлення йде на /api/notify разом зі складом кошика; якщо оплата увімкнена, повертає {id, sum, no}
async function sendOrder(text, items, payLater) {
   try {
      const res = await fetch("/api/notify", {
         method: "POST",
         headers: { "Content-Type": "application/json" },
         body: JSON.stringify({
            text: `🔔 <b>Milfey</b>\n━━━━━━━━━━━━\n<b>Замовлення:</b> ${text}`,
            cart: items,
            retail: isRetail(),
            payLater,
         }),
      });
      return await res.json();
   } catch (err) {
      return { ok: false };
   }
}

// символи < > & ламають HTML-повідомлення Telegram — замінюємо їх
function escTg(value) {
   return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
}

/* ======================
   ORDER FORM
   ====================== */
/* дані покупця запам'ятовуються в його браузері, щоб не вводити щоразу */
const BUYER_KEY = "milfeyBuyer";
const BUYER_FIELDS = ["fName", "fLastName", "fPhone", "fCity", "fNova", "fAddress", "fCompany"];

function saveBuyer() {
   const data = {};
   BUYER_FIELDS.forEach((id) => (data[id] = document.getElementById(id).value.trim()));
   try {
      localStorage.setItem(BUYER_KEY, JSON.stringify(data));
   } catch (e) {}
}

function restoreBuyer() {
   try {
      const data = JSON.parse(localStorage.getItem(BUYER_KEY) || "{}");
      BUYER_FIELDS.forEach((id) => {
         if (typeof data[id] === "string" && data[id]) document.getElementById(id).value = data[id];
      });
   } catch (e) {}
}

// захист від подвійного натискання «Відправити замовлення»
let sending = false;

window.submitOrder = async function () {
   if (sending) return;
   const btn = document.getElementById("sendBtn");
   const label = btn.textContent;
   sending = true;
   btn.disabled = true;
   btn.textContent = "Відправляємо…";
   try {
      await placeOrder();
   } finally {
      sending = false;
      btn.disabled = false;
      btn.textContent = label;
   }
};

async function placeOrder() {
   const sum = cartTotal();
   const min = minFor(deliveryMethod);
   if (sum < min) {
      renderDeliveryChoice();
      return;
   }

   const fields = [{ id: "fName" }, { id: "fLastName" }, { id: "fPhone" }];
   if (deliveryMethod === "nova") fields.push({ id: "fCity" }, { id: "fNova" });
   if (deliveryMethod === "kyiv") fields.push({ id: "fAddress" });
   if (!isRetail()) fields.push({ id: "fCompany" });

   let hasError = false;
   fields.forEach((f) => {
      const el = document.getElementById(f.id);
      const val = el.value.trim();
      if (!val || (f.id === "fPhone" && val.replace(/\D/g, "").length < 10)) {
         el.classList.add("error");
         el.addEventListener("input", () => el.classList.remove("error"), {
            once: true,
         });
         hasError = true;
      } else {
         el.classList.remove("error");
      }
   });

   if (hasError) return;
   saveBuyer();

   // сторінка могла бути відкрита давно — беремо свіжу наявність перед відправкою
   try {
      const snap = await getDocs(query(collection(db, "products"), orderBy("createdAt", "desc")));
      products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
   } catch (e) {
      console.error("Не вдалося перевірити наявність:", e);
   }
   if (cartHasOut()) {
      updateCartUI();
      renderProducts();
      showScreen("screenCart", "left");
      return;
   }

   const val = (id) => escTg(document.getElementById(id).value.trim());
   const name = val("fName");
   const lastName = val("fLastName");
   const phone = val("fPhone");
   // переноси рядків — пробілами: у повідомленні та адмінці коментар читається одним рядком
   const comment = val("fComment").replace(/\s*\n\s*/g, " ");

   let orderText = `🛒 <b>Нове замовлення!</b>\n`;
   orderText += isRetail()
      ? `🧁 <b>Тип:</b> Роздріб (для себе)\n\n`
      : `🏢 <b>Тип:</b> Для бізнесу (опт)\n\n`;
   orderText += `👤 <b>Клієнт:</b> ${name} ${lastName}\n`;
   if (!isRetail()) orderText += `🏪 <b>Заклад / компанія:</b> ${val("fCompany")}\n`;
   orderText += `📞 <b>Телефон:</b> ${phone}\n`;
   if (deliveryMethod === "nova") {
      orderText += `🚚 <b>Доставка:</b> Нова Пошта\n`;
      orderText += `📍 <b>Місто:</b> ${val("fCity")}\n`;
      orderText += `📦 <b>Відділення НП:</b> ${val("fNova")}\n`;
   } else if (deliveryMethod === "kyiv") {
      orderText += `🚚 <b>Доставка:</b> По Києву (безкоштовно)\n`;
      orderText += `📍 <b>Адреса:</b> ${val("fAddress")}\n`;
   } else {
      orderText += `🚚 <b>Доставка:</b> Самовивіз\n`;
   }
   if (comment) orderText += `💬 <b>Коментар:</b> ${comment}\n`;
   const later = payOn && payLater;
   if (later) orderText += `💵 <b>Оплата:</b> при отриманні\n`;
   orderText += `\n🧇 <b>Товари:</b>\n`;

   let total = 0;
   Object.keys(cart).forEach((id) => {
      const p = products.find((x) => x.id === id);
      if (!p) return;
      const qty = cart[id];
      const pr = priceOf(p);
      total += pr * qty;
      orderText += `• ${escTg(p.name)} × ${qty} = ${pr * qty} грн\n`;
   });
   orderText += `\n💰 <b>Разом: ${total} грн</b>`;

   const items = Object.keys(cart).map((id) => ({ id, qty: cart[id] }));
   // нічого не змінили — повертаємо до того ж замовлення, без дубля
   const prev = readPending();
   if (prev && prev.text === orderText && prev.sig === cartSig(cart)) {
      if (await isPaid(prev.id)) {
         finishPaid(prev);
         showSuccess(true);
      } else showPayment(prev, prev.nova);
      return;
   }

   const sent = await sendOrder(orderText, items, later);
   if (!sent.ok) {
      alert(
         "❌ Не вдалося відправити замовлення. Ваш кошик збережено — спробуйте ще раз.",
      );
      return;
   }

   if (sent.pay) {
      // кошик не чистимо, доки замовлення не оплачене
      const pending = { ...sent.pay, nova: deliveryMethod === "nova", sig: cartSig(cart), text: orderText };
      savePending(pending);
      updateCartUI();
      showPayment(pending, pending.nova);
   } else {
      savePending(null);
      clearCart();
      choosePay(false);
      showSuccess(false);
   }
}

/* ======================
   ОПЛАТА
   ====================== */
/* неоплачене замовлення: запам'ятовуємо, щоб можна було повернутися до оплати */
const PAY_KEY = "milfeyPay";
let paidUnseen = false; // оплату побачили при закритому кошику

function cartSig(items) {
   return shopMode + "|" + Object.keys(items).sort().map((id) => id + ":" + items[id]).join(",");
}

function readPending() {
   try {
      const p = JSON.parse(localStorage.getItem(PAY_KEY) || "null");
      return p && p.id ? p : null;
   } catch (e) {
      return null;
   }
}

function savePending(p) {
   try {
      if (p) localStorage.setItem(PAY_KEY, JSON.stringify(p));
      else localStorage.removeItem(PAY_KEY);
   } catch (e) {}
}

// кошик змінили — стара сума вже не відповідає, плашку прибираємо
function dropStalePending() {
   if (!products.length) return;
   const p = readPending();
   if (p && p.sig !== cartSig(cart)) savePending(null);
}

function pendingHTML() {
   const p = readPending();
   if (!p) return "";
   return `<div class="pay-wait">
      <div>Замовлення${p.no ? " № " + p.no : ""} · ${p.sum} грн не оплачено</div>
      <button class="btn-teal btn-full" onclick="resumePayment()">Продовжити оплату</button>
    </div>`;
}

function clearCart() {
   cart = {};
   updateCartUI();
   if (catalogState.view === "detail") renderDetailView(document.getElementById("productGrid"));
}

// замовлення оплачене: прибираємо плашку і кошик (якщо в ньому те саме, що оплатили)
function finishPaid(p) {
   if (!p) return;
   const now = readPending();
   if (now && now.id === p.id) savePending(null);
   let items = cart;
   if (!products.length) {
      try {
         items = JSON.parse(localStorage.getItem(CART_KEY) || "{}");
      } catch (e) {}
   }
   if (cartSig(items) !== p.sig) return;
   if (products.length) return clearCart();
   cart = {};
   saveCart();
}

async function checkPending() {
   const p = readPending();
   if (!p || !(await isPaid(p.id))) return;
   finishPaid(p);
   if (document.getElementById("drawer").classList.contains("open")) showSuccess(true);
   else paidUnseen = true;
}

// стрілка «назад» з оплати: на дані покупця (якщо кошик порожній — у кошик)
window.backToOrder = function () {
   showScreen(Object.keys(cart).length ? "screenOrder" : "screenCart", "left");
};

window.resumePayment = function () {
   const p = readPending();
   if (!p) return updateCartUI();
   showPayment(p, p.nova);
};

const QR_LIB = "https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js";
let payTimer = null;

function showSuccess(paid) {
   clearInterval(payTimer);
   document.querySelector("#screenSuccess .success-text.bold").textContent = paid
      ? "Оплату отримано. Ваше замовлення прийнято!"
      : "Ваше замовлення прийнято!";
   showScreen("screenSuccess", "right");
}

async function isPaid(id) {
   try {
      const r = await fetch(`/api/pay?o=${id}&check=1`);
      return Boolean((await r.json()).paid);
   } catch (e) {
      return false;
   }
}

// чекаємо на оплату (наприклад, з телефону по QR), не довше 15 хвилин
function waitPayment(id) {
   clearInterval(payTimer);
   const saved = readPending();
   const order = saved && saved.id === id ? saved : null;
   let left = 225;
   payTimer = setInterval(async () => {
      const shown = ["screenPay", "screenFail"].some((s) => document.getElementById(s).classList.contains("active"));
      if (--left < 0 || !shown) return clearInterval(payTimer);
      if (await isPaid(id)) {
         finishPaid(order);
         showSuccess(true);
      }
   }, 4000);
}

function drawQR(url) {
   const box = document.getElementById("payQr");
   const draw = () => {
      const qr = window.qrcode(0, "M");
      qr.addData(url);
      qr.make();
      box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
   };
   box.innerHTML = "";
   if (window.qrcode) return draw();
   const s = document.createElement("script");
   s.src = QR_LIB;
   s.onload = draw;
   document.head.appendChild(s);
}

function showPayment(pay, nova) {
   const url = `${location.origin}/api/pay?o=${pay.id}`;
   document.getElementById("payNo").textContent = pay.no ? `Замовлення № ${pay.no}` : "Замовлення";
   document.getElementById("paySum").textContent = pay.sum + " грн";
   document.getElementById("payNova").style.display = nova ? "" : "none";
   document.getElementById("payBtn").href = url;
   drawQR(url);
   showScreen("screenPay", "right");
   waitPayment(pay.id);
}

// повернення з LiqPay: /?paid=ID
async function initPayReturn() {
   const id = new URLSearchParams(location.search).get("paid");
   if (!id || !/^[A-Za-z0-9]{10,40}$/.test(id)) return;
   history.replaceState(null, "", "/");
   const saved = readPending();
   toggleCart();
   let paid = await isPaid(id);
   for (let i = 0; !paid && i < 4; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      paid = await isPaid(id);
   }
   if (paid) {
      if (saved && saved.id === id) finishPaid(saved);
      return showSuccess(true);
   }
   document.getElementById("retryBtn").onclick = () => {
      const p = readPending();
      if (p && p.id === id) showPayment(p, p.nova);
      else location.href = `/api/pay?o=${id}`;
   };
   showScreen("screenFail", "right");
   waitPayment(id);
}

/* ======================
   ABOUT MODAL
   ====================== */
window.toggleAbout = function () {
   document.getElementById("aboutOverlay").classList.toggle("open");
   const isOpen = document
      .getElementById("aboutOverlay")
      .classList.contains("open");
   document.body.style.overflow = isOpen ? "hidden" : "";

   const callBtn = document.getElementById("callBtn");
   if (callBtn) callBtn.style.display = isOpen ? "none" : "";
};

window.closeOnBg = function (e, id, fn) {
   if (e.target.id === id) fn();
};

/* ======================
   MOBILE MENU
   ====================== */
window.toggleMenu = function () {
   document.getElementById("mobileMenu").classList.toggle("open");
   document.getElementById("burgerBtn").classList.toggle("open");
};

/* ======================
   PHONE PREFIX
   ====================== */
function initPhone() {
   const ph = document.getElementById("fPhone");
   if (!ph) return;
   ph.value = "+380";
   ph.addEventListener("focus", function () {
      if (!this.value) this.value = "+380";
   });
}

/* ======================
   SWIPE BACK (mobile)
   ====================== */
function initSwipeBack() {
   const grid = document.getElementById("productGrid");
   if (!grid) return;

   let startX = 0;
   let startY = 0;
   let tracking = false;

   grid.addEventListener(
      "touchstart",
      (e) => {
         if (catalogState.view === "categories") return;
         startX = e.touches[0].clientX;
         startY = e.touches[0].clientY;
         tracking = true;
      },
      { passive: true },
   );

   grid.addEventListener(
      "touchend",
      (e) => {
         if (!tracking) return;
         tracking = false;
         const endX = e.changedTouches[0].clientX;
         const endY = e.changedTouches[0].clientY;
         const deltaX = endX - startX;
         const deltaY = endY - startY;

         // свайп вправо (палець зліва направо), переважно горизонтальний рух
         if (deltaX > 70 && Math.abs(deltaX) > Math.abs(deltaY) * 1.5) {
            if (catalogState.view === "detail") backToList();
            else if (catalogState.view === "list") backToCategories();
         }
      },
      { passive: true },
   );
}

/* ======================
   INIT
   ====================== */
initPhone();
restoreBuyer();
const commentBox = document.getElementById("fComment");
commentBox.addEventListener("input", () => {
   commentBox.style.height = "auto";
   commentBox.style.height = commentBox.scrollHeight + 4 + "px";
});
// зберігаємо одразу під час введення
BUYER_FIELDS.forEach((id) => document.getElementById(id).addEventListener("input", saveBuyer));
renderModeUI();
renderCartItems();
loadProducts();
initSwipeBack();
initPayReturn();
// покупець повернувся на вкладку магазину після оплати
document.addEventListener("visibilitychange", () => {
   if (!document.hidden) checkPending();
});

/* ======================
   HERO PARALLAX 3D
   ====================== */
const heroImg = document.querySelector(".hero-img img");
if (heroImg) {
   document.querySelector(".hero").addEventListener("mousemove", (e) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width - 0.5;
      const y = (e.clientY - rect.top) / rect.height - 0.5;
      heroImg.style.transform = `
   translate(${x * 60}px, ${y * 40}px)
   rotateY(${x * 30}deg)
   rotateX(${-y * 30}deg)
   scale(${1 + Math.abs(x) * 0.1 + Math.abs(y) * 0.1})
`;
   });
   document.querySelector(".hero").addEventListener("mouseleave", () => {
      heroImg.style.transform = "translate(0,0) rotateY(0) rotateX(0) scale(1)";
   });
}

// FAQ
window.toggleFaq = function (btn) {
   const item = btn.closest(".faq-item");
   const wasOpen = item.classList.contains("open");
   document
      .querySelectorAll(".faq-item.open")
      .forEach((el) => el.classList.remove("open"));
   if (!wasOpen) item.classList.add("open");
};

/* ======================
   PARTNER BANNER / FORM
   ====================== */
setTimeout(() => {
   const banner = document.getElementById("partnerBanner");
   if (banner) banner.classList.add("show");
}, 3000);

window.closePartnerBanner = function (e) {
   e.stopPropagation();
   document.getElementById("partnerBanner").classList.remove("show");
};

window.openPartnerForm = function () {
   const banner = document.getElementById("partnerBanner");
   if (banner) banner.classList.remove("show");
   document.getElementById("partnerOverlay").classList.add("open");
   document.body.style.overflow = "hidden";
   const callBtn = document.getElementById("callBtn");
   if (callBtn) callBtn.style.display = "none";
};

window.closePartnerForm = function () {
   document.getElementById("partnerOverlay").classList.remove("open");
   document.body.style.overflow = "";
   const callBtn = document.getElementById("callBtn");
   if (callBtn) callBtn.style.display = "";
};

window.selectTime = function (btn) {
   document
      .querySelectorAll(".time-btn")
      .forEach((b) => b.classList.remove("active"));
   btn.classList.add("active");
};

window.submitPartnerForm = async function () {
   const nameEl = document.getElementById("pName");
   const phoneEl = document.getElementById("pPhone");
   const btn = document.querySelector("#partnerOverlay .btn-teal");
   let hasError = false;

   [nameEl, phoneEl].forEach((el) => {
      const val = el.value.trim();
      if (!val || (el === phoneEl && val.replace(/\D/g, "").length < 10)) {
         el.classList.add("error");
         el.addEventListener("input", () => el.classList.remove("error"), {
            once: true,
         });
         hasError = true;
      } else {
         el.classList.remove("error");
      }
   });
   if (hasError) return;

   const activeTimeBtn = document.querySelector(".time-btn.active");
   const fields = {
      "Ім'я та прізвище": escTg(nameEl.value.trim()),
      Телефон: escTg(phoneEl.value.trim()),
   };
   if (activeTimeBtn) fields["Зручний час"] = activeTimeBtn.textContent;

   const sent = await sendTelegramNotification(fields, "Milfey — Співпраця");
   if (!sent) {
      alert("❌ Не вдалося відправити заявку. Спробуйте ще раз.");
      return;
   }

   btn.textContent = "✓ Заявку відправлено";
   btn.style.background = "var(--green)";
   btn.disabled = true;

   nameEl.value = "";
   phoneEl.value = "";
   document
      .querySelectorAll(".time-btn")
      .forEach((b) => b.classList.remove("active"));

   setTimeout(() => {
      closePartnerForm();
      btn.textContent = "Відправити заявку →";
      btn.style.background = "";
      btn.disabled = false;
   }, 2000);
};
// мой
