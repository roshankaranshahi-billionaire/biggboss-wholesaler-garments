const demoImagePool = Array.from(
  { length: 30 },
  (_, index) => `assets/jeans${index + 1}-jpg.png`
);

const sizesList = ["28-34", "30-36", "32-38"];
const coloursList = ["Dark Indigo", "Jet Black", "Ice Blue", "Charcoal Grey"];
const stylesList = [
  "Slim Stretch Denim",
  "Classic Straight Jeans",
  "Urban Faded Denim",
  "Heavy Twill Cargo Denim",
  "Malai Cotton Chino",
  "Retro Wash Denim"
];

// 2. Map each of the 30 bundles directly to its own image (ready for Admin panel image overrides later)
const initialProducts = Array.from({ length: 30 }, (_, index) => {
  const num = index + 1;
  const styleName = stylesList[index % stylesList.length];
  const size = sizesList[index % sizesList.length];
  const colour = coloursList[index % coloursList.length];
  const pcsPerBundle = [8, 10, 12][index % 3];
  const bundlePrice = 4200 + (index % 6) * 350;
  const stockBundles = 4 + ((index * 3) % 18);

  return {
    id: num,
    name: `${styleName} #${num}`,
    barcode: `BBJ-${1000 + num}`,
    size,
    colour,
    pcsPerBundle,
    bundlePrice,
    stockBundles,
    image: index === 29 ? "assets/jeans30-jpg.jpeg" : demoImagePool[index],
  };
});

const BATCH_SIZE = 30;
let visibleCount = BATCH_SIZE;

let products = structuredClone(initialProducts);
let cart = {}; // { [productId]: bundleQty }
let remainingSeconds = 20 * 60;

const productGrid = document.getElementById("productGrid");
const loadMoreWrap = document.getElementById("loadMoreWrap");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const catalogCountLabel = document.getElementById("catalogCountLabel");
const searchInput = document.getElementById("searchInput");
const sizeFilter = document.getElementById("sizeFilter");
const colourFilter = document.getElementById("colourFilter");
const cartDrawer = document.getElementById("cartDrawer");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const openCartBtn = document.getElementById("openCartBtn");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const headerBucketCount = document.getElementById("headerBucketCount");
const totalBundlesEl = document.getElementById("totalBundles");
const totalPiecesEl = document.getElementById("totalPieces");
const totalAmountEl = document.getElementById("totalAmount");
const checkoutBtn = document.getElementById("checkoutBtn");
const staffLoginBtn = document.getElementById("staffLoginBtn");
const sessionTimerEl = document.getElementById("sessionTimer");

const imagePreviewModal = document.getElementById("imagePreviewModal");
const halfPreviewSheet = document.getElementById("halfPreviewSheet");
const previewImg = document.getElementById("previewImg");
const previewMeta = document.getElementById("previewMeta");

function formatINR(amount) {
  return "₹" + amount.toLocaleString("en-IN");
}

function getFilteredProducts() {
  const query = searchInput.value.trim().toLowerCase();
  const selectedSize = sizeFilter.value;
  const selectedColour = colourFilter.value;

  return products.filter((item) => {
    const matchesQuery =
      !query ||
      item.name.toLowerCase().includes(query) ||
      item.barcode.toLowerCase().includes(query) ||
      item.colour.toLowerCase().includes(query);
    const matchesSize = selectedSize === "ALL" || item.size === selectedSize;
    const matchesColour = selectedColour === "ALL" || item.colour === selectedColour;
    return matchesQuery && matchesSize && matchesColour;
  });
}

function addBundleToCart(productId) {
  const product = products.find((p) => p.id === productId);
  if (!product || product.stockBundles <= 0) return;

  product.stockBundles -= 1;
  cart[productId] = (cart[productId] || 0) + 1;
  renderAll();
}

function updateBundleQty(productId, delta) {
  const product = products.find((p) => p.id === productId);
  const currentQty = cart[productId] || 0;
  if (!product) return;

  if (delta > 0) {
    if (product.stockBundles <= 0) return;
    product.stockBundles -= 1;
    cart[productId] = currentQty + 1;
  } else if (delta < 0 && currentQty > 0) {
    product.stockBundles += 1;
    if (currentQty === 1) {
      delete cart[productId];
    } else {
      cart[productId] = currentQty - 1;
    }
  }
  renderAll();
}

function openHalfScreenPreview(productId) {
  const item = products.find((p) => p.id === productId);
  if (!item) return;

  previewImg.src = item.image;
  previewImg.alt = `${item.name} (${item.colour})`;
  previewMeta.innerHTML = `
    <span><strong>${item.name}</strong> • ${item.barcode} • Size ${item.size} • ${item.colour}</span>
    <span><strong>${formatINR(item.bundlePrice)}</strong>/bundle • Tap once to close</span>
  `;
  imagePreviewModal.hidden = false;
}

function closeHalfScreenPreview() {
  imagePreviewModal.hidden = true;
  previewImg.src = "";
}

function renderProducts() {
  const filtered = getFilteredProducts();

  if (filtered.length === 0) {
    productGrid.innerHTML = `<p class="catalog-note">No jeans bundles match your filter.</p>`;
    loadMoreWrap.hidden = true;
    return;
  }

  const batch = filtered.slice(0, visibleCount);

  productGrid.innerHTML = batch
    .map((item) => {
      const perPiece = Math.round(item.bundlePrice / item.pcsPerBundle);
      const isLow = item.stockBundles > 0 && item.stockBundles <= 5;
      const inCartQty = cart[item.id] || 0;

      return `
        <article class="product-card">
          <div>
            <div class="product-img-wrap">
              <img
                src="${item.image}"
                alt="${item.name} (${item.colour})"
                loading="lazy"
                data-preview-id="${item.id}"
              />
            </div>
            <div class="product-body">
              <div class="product-top-row">
                <span class="barcode-tag">Barcode: ${item.barcode}</span>
                <span class="stock-badge ${isLow ? "low" : ""}">
                  ${item.stockBundles} bundles left
                </span>
              </div>
              <h2 class="product-name">${item.name}</h2>
              <div class="specs-grid">
                <div>Size: <strong>${item.size}</strong></div>
                <div>Colour: <strong>${item.colour}</strong></div>
                <div>Bundle: <strong>${item.pcsPerBundle} pcs</strong></div>
                <div>In Bucket: <strong>${inCartQty} ${inCartQty === 1 ? "bundle" : "bundles"}</strong></div>
              </div>
              <div class="price-row">
                <span class="bundle-price">${formatINR(item.bundlePrice)} <small style="font-weight:500;color:#5c6475">/ bundle</small></span>
                <span class="per-pc-hint">~${formatINR(perPiece)}/pc</span>
              </div>
            </div>
          </div>
          <div class="card-actions">
            <button
              type="button"
              class="card-minus-btn"
              title="Drop 1 bundle from bucket"
              aria-label="Drop 1 bundle of ${item.name}"
              ${inCartQty <= 0 ? "disabled" : ""}
              onclick="updateBundleQty(${item.id}, -1)"
            >
              −
            </button>
            <button
              type="button"
              class="btn-primary card-add-btn"
              ${item.stockBundles <= 0 ? "disabled" : ""}
              onclick="addBundleToCart(${item.id})"
            >
              ${item.stockBundles > 0 ? "+ Add 1 Bundle" : "Sold Out"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  const remaining = filtered.length - batch.length;
  if (remaining > 0) {
    loadMoreWrap.hidden = false;
    loadMoreBtn.textContent = `Load More (${Math.min(BATCH_SIZE, remaining)} next)`;
    catalogCountLabel.textContent = `Showing ${batch.length} of ${filtered.length} items`;
  } else {
    loadMoreWrap.hidden = filtered.length <= BATCH_SIZE;
    catalogCountLabel.textContent = `Showing all ${filtered.length} items`;
  }
}

let lastTapTime = 0;
let lastTapId = null;

/* Mobile finger double-tap (within 320ms on the same image) */
productGrid.addEventListener("touchend", (event) => {
  const img = event.target.closest("img[data-preview-id]");
  if (!img) return;

  const now = Date.now();
  const id = Number(img.dataset.previewId);

  if (lastTapId === id && now - lastTapTime < 320) {
    event.preventDefault();
    openHalfScreenPreview(id);
    lastTapTime = 0;
    lastTapId = null;
  } else {
    lastTapTime = now;
    lastTapId = id;
  }
});

/* Desktop mouse double-click */
productGrid.addEventListener("dblclick", (event) => {
  const img = event.target.closest("img[data-preview-id]");
  if (!img) return;
  openHalfScreenPreview(Number(img.dataset.previewId));
});

/* Single tap anywhere on the open half-screen preview closes it */
imagePreviewModal.addEventListener("click", closeHalfScreenPreview);
halfPreviewSheet.addEventListener("click", closeHalfScreenPreview);

loadMoreBtn.addEventListener("click", () => {
  visibleCount += BATCH_SIZE;
  renderProducts();
});

function renderCart() {
  const entries = Object.entries(cart);
  let totalBundles = 0;
  let totalPieces = 0;
  let totalAmount = 0;

  if (entries.length === 0) {
    cartItemsList.innerHTML = `<p class="catalog-note">Your bucket is empty. Add jeans bundles to see live stock deduction.</p>`;
  } else {
    cartItemsList.innerHTML = entries
      .map(([productId, qty]) => {
        const product = products.find((p) => p.id === Number(productId));
        if (!product) return "";
        const pcs = qty * product.pcsPerBundle;
        const subtotal = qty * product.bundlePrice;
        totalBundles += qty;
        totalPieces += pcs;
        totalAmount += subtotal;

        return `
          <div class="cart-item">
            <div>
              <div class="cart-item-title">${product.name} (${product.barcode})</div>
              <div class="cart-item-meta">
                ${product.colour} • Size ${product.size} • ${pcs} pcs • ${formatINR(subtotal)}
              </div>
              <div class="cart-item-meta">Remaining stock: ${product.stockBundles} bundles</div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" onclick="updateBundleQty(${product.id}, -1)">-</button>
              <strong>${qty}</strong>
              <button
                type="button"
                class="qty-btn"
                ${product.stockBundles <= 0 ? "disabled" : ""}
                onclick="updateBundleQty(${product.id}, 1)"
              >+</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  headerBucketCount.textContent = totalBundles;
  totalBundlesEl.textContent = totalBundles;
  totalPiecesEl.textContent = `${totalPieces} pcs`;
  totalAmountEl.textContent = formatINR(totalAmount);
}

function renderAll() {
  renderProducts();
  renderCart();
}

function openCart() {
  cartDrawer.classList.add("open");
  cartDrawer.setAttribute("aria-hidden", "false");
  drawerBackdrop.hidden = false;
}

function closeCart() {
  cartDrawer.classList.remove("open");
  cartDrawer.setAttribute("aria-hidden", "true");
  drawerBackdrop.hidden = true;
}

openCartBtn.addEventListener("click", openCart);
closeCartBtn.addEventListener("click", closeCart);
drawerBackdrop.addEventListener("click", closeCart);

searchInput.addEventListener("input", () => {
  visibleCount = BATCH_SIZE;
  renderProducts();
});
sizeFilter.addEventListener("change", () => {
  visibleCount = BATCH_SIZE;
  renderProducts();
});
colourFilter.addEventListener("change", () => {
  visibleCount = BATCH_SIZE;
  renderProducts();
});

checkoutBtn.addEventListener("click", () => {
  const bundles = Number(totalBundlesEl.textContent);
  if (bundles === 0) {
    alert("Add at least one jeans bundle to your bucket first.");
    return;
  }
  alert(`Preview Invoice Ready: ${bundles} bundle(s), ${totalPiecesEl.textContent}, Total ${totalAmountEl.textContent}.`);
});

staffLoginBtn.addEventListener("click", () => {
  alert("Staff Login screen (Owner/Admin, Photo & Catalog Editor, VIP Link & Billing) comes next in Phase 3.");
});

setInterval(() => {
  if (remainingSeconds > 0) {
    remainingSeconds -= 1;
    const mins = String(Math.floor(remainingSeconds / 60)).padStart(2, "0");
    const secs = String(remainingSeconds % 60).padStart(2, "0");
    sessionTimerEl.textContent = `VIP Window: ${mins}:${secs}`;
  } else {
    sessionTimerEl.textContent = "VIP Window: Expired";
  }
}, 1000);

renderAll();

function hideSplashScreen() {
  const splash = document.getElementById("splashScreen");
  if (!splash) return;
  splash.classList.add("fade-out");
  setTimeout(() => {
    splash.remove();
  }, 400);
}

setTimeout(hideSplashScreen, 900);