const STORAGE_KEY = "bb_live_catalog_v1";

const demoImagePool = Array.from(
  { length: 30 },
  (_, index) => `assets/jeans${index + 1}-jpg.png`
);

// Clean stock-only product records (details are baked into the uploaded photo)
const initialProducts = Array.from({ length: 30 }, (_, index) => {
  const num = index + 1;
  const unitPrice = 355 + (index % 6) * 45;
  const totalStock = 10 + ((index * 3) % 25);

  return {
    id: num,
    unitPrice,
    totalStock,      // Physical stock entered by Admin / Photo Uploader
    pendingStock: 0, // Reserved in active Bucket / pending orders
    image: index === 29 ? "assets/jeans30-jpg.jpeg" : demoImagePool[index],
  };
});

function loadState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (saved && Array.isArray(saved.products)) {
      return {
        products: saved.products,
        cart: saved.cart || {},
      };
    }
  } catch (err) {
    console.warn("Storage fallback:", err);
  }
  return {
    products: structuredClone(initialProducts),
    cart: {},
  };
}

function saveState() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ products, cart }));
  } catch (err) {
    console.warn("Unable to save state:", err);
  }
}

const BATCH_SIZE = 30;
let visibleCount = BATCH_SIZE;

const initialState = loadState();
let products = initialState.products;
let cart = initialState.cart; // { [productId]: stockQty }

const productGrid = document.getElementById("productGrid");
const loadMoreWrap = document.getElementById("loadMoreWrap");
const loadMoreBtn = document.getElementById("loadMoreBtn");
const catalogCountLabel = document.getElementById("catalogCountLabel");
const cartDrawer = document.getElementById("cartDrawer");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const openCartBtn = document.getElementById("openCartBtn");
const closeCartBtn = document.getElementById("closeCartBtn");
const cartItemsList = document.getElementById("cartItemsList");
const headerBucketCount = document.getElementById("headerBucketCount");
const totalStockQtyEl = document.getElementById("totalStockQty");
const totalAmountEl = document.getElementById("totalAmount");
const checkoutBtn = document.getElementById("checkoutBtn");
const staffLoginBtn = document.getElementById("staffLoginBtn");

const imagePreviewModal = document.getElementById("imagePreviewModal");
const halfPreviewSheet = document.getElementById("halfPreviewSheet");
const previewImg = document.getElementById("previewImg");
const previewMeta = document.getElementById("previewMeta");

function formatINR(amount) {
  return "₹" + amount.toLocaleString("en-IN");
}

// Available Stock = Total Physical Stock - Pending / Reserved Stock
function getAvailableStock(item) {
  return Math.max(0, Number(item.totalStock || 0) - Number(item.pendingStock || 0));
}

// Admin / Photo Uploader helper: Add or set physical stock while keeping pending orders intact
function adjustPhysicalStock(productId, deltaOrNewTotal, mode = "add") {
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  if (mode === "set") {
    product.totalStock = Math.max(product.pendingStock, Number(deltaOrNewTotal) || 0);
  } else {
    product.totalStock = Math.max(product.pendingStock, product.totalStock + Number(deltaOrNewTotal || 0));
  }
  saveState();
  renderAll();
}

// Admin / Photo Uploader helper: Release cancelled pending order units back to live available stock
function restockCancelledPending(productId, cancelQty) {
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  const release = Math.min(product.pendingStock, Math.max(0, Number(cancelQty) || 0));
  product.pendingStock -= release;
  saveState();
  renderAll();
}

function addStockToCart(productId) {
  const product = products.find((p) => p.id === productId);
  if (!product || getAvailableStock(product) <= 0) return;

  product.pendingStock += 1;
  cart[productId] = (cart[productId] || 0) + 1;
  saveState();
  renderAll();
}

function updateStockQty(productId, delta) {
  const product = products.find((p) => p.id === productId);
  const currentQty = cart[productId] || 0;
  if (!product) return;

  if (delta > 0) {
    if (getAvailableStock(product) <= 0) return;
    product.pendingStock += 1;
    cart[productId] = currentQty + 1;
  } else if (delta < 0 && currentQty > 0) {
    product.pendingStock = Math.max(0, product.pendingStock - 1);
    if (currentQty === 1) {
      delete cart[productId];
    } else {
      cart[productId] = currentQty - 1;
    }
  }
  saveState();
  renderAll();
}

function openHalfScreenPreview(productId) {
  const item = products.find((p) => p.id === productId);
  if (!item) return;

  const available = getAvailableStock(item);
  previewImg.src = item.image;
  previewImg.alt = `Item #${item.id}`;
  previewMeta.innerHTML = `
    <span><strong>Item #${item.id}</strong> • Available Stock: <strong>${available}</strong></span>
    <span><strong>${formatINR(item.unitPrice)}</strong> • Tap once to close</span>
  `;
  imagePreviewModal.hidden = false;
}

function closeHalfScreenPreview() {
  imagePreviewModal.hidden = true;
  previewImg.src = "";
}

function renderProducts() {
  if (products.length === 0) {
    productGrid.innerHTML = `<p class="catalog-note">No stock available right now.</p>`;
    loadMoreWrap.hidden = true;
    return;
  }

  const batch = products.slice(0, visibleCount);

  productGrid.innerHTML = batch
    .map((item) => {
      const available = getAvailableStock(item);
      const isLow = available > 0 && available <= 5;
      const inCartQty = cart[item.id] || 0;

      return `
        <article class="product-card" data-product-id="${item.id}">
          <div>
            <div class="product-img-wrap">
              <img
                src="${item.image}"
                alt="Catalog Item #${item.id}"
                loading="lazy"
                data-preview-id="${item.id}"
              />
            </div>
            <div class="product-body">
              <div class="product-top-row">
                <span class="stock-badge ${isLow ? "low" : ""}">
                  ${available} stock left
                </span>
                <span class="in-bucket-pill">
                  In Bucket: ${inCartQty}
                </span>
              </div>
              <div class="price-row">
                <span class="stock-price">${formatINR(item.unitPrice)}</span>
              </div>
            </div>
          </div>
          <div class="card-actions">
            <button
              type="button"
              class="card-minus-btn"
              title="Remove 1 from bucket"
              aria-label="Remove 1 stock of Item #${item.id}"
              ${inCartQty <= 0 ? "disabled" : ""}
              onclick="updateStockQty(${item.id}, -1)"
            >
              −
            </button>
            <button
              type="button"
              class="btn-primary card-add-btn"
              ${available <= 0 ? "disabled" : ""}
              onclick="addStockToCart(${item.id})"
            >
              ${available > 0 ? "+ Add 1 Stock" : "Out of Stock"}
            </button>
          </div>
        </article>
      `;
    })
    .join("");

  const remaining = products.length - batch.length;
  if (remaining > 0) {
    loadMoreWrap.hidden = false;
    loadMoreBtn.textContent = `Load More (${Math.min(BATCH_SIZE, remaining)} next)`;
    catalogCountLabel.textContent = `Showing ${batch.length} of ${products.length} items`;
  } else {
    loadMoreWrap.hidden = products.length <= BATCH_SIZE;
    catalogCountLabel.textContent = `Showing all ${products.length} items`;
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
  let totalQty = 0;
  let totalAmount = 0;

  if (entries.length === 0) {
    cartItemsList.innerHTML = `<p class="catalog-note">Your bucket is empty. Add stock to see live deduction.</p>`;
  } else {
    cartItemsList.innerHTML = entries
      .map(([productId, qty]) => {
        const product = products.find((p) => p.id === Number(productId));
        if (!product) return "";
        const subtotal = qty * product.unitPrice;
        const available = getAvailableStock(product);
        totalQty += qty;
        totalAmount += subtotal;

        return `
          <div class="cart-item">
            <div class="cart-item-left">
              <img src="${product.image}" alt="Item #${product.id}" class="cart-item-thumb" />
              <div>
                <div class="cart-item-title">Item #${product.id} • ${formatINR(product.unitPrice)}</div>
                <div class="cart-item-meta">
                  Qty: ${qty} • Subtotal: ${formatINR(subtotal)}
                </div>
                <div class="cart-item-meta">Remaining stock: ${available}</div>
              </div>
            </div>
            <div class="qty-controls">
              <button type="button" class="qty-btn" onclick="updateStockQty(${product.id}, -1)">-</button>
              <strong>${qty}</strong>
              <button
                type="button"
                class="qty-btn"
                ${available <= 0 ? "disabled" : ""}
                onclick="updateStockQty(${product.id}, 1)"
              >+</button>
            </div>
          </div>
        `;
      })
      .join("");
  }

  headerBucketCount.textContent = totalQty;
  totalStockQtyEl.textContent = totalQty;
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

checkoutBtn.addEventListener("click", () => {
  const qty = Number(totalStockQtyEl.textContent);
  if (qty === 0) {
    alert("Add at least 1 stock item to your bucket first.");
    return;
  }
  alert(`Preview Invoice Ready: ${qty} stock item(s), Total ${totalAmountEl.textContent}.`);
});

// --- Task 3.1: Backend-Verified Staff Auth + Self-Service Change Password ---
const staffLoginModal = document.getElementById("staffLoginModal");
const closeLoginModalBtn = document.getElementById("closeLoginModalBtn");
const staffLoginForm = document.getElementById("staffLoginForm");
const loginUserIdInput = document.getElementById("loginUserId");
const loginPasswordInput = document.getElementById("loginPassword");
const loginErrorMsg = document.getElementById("loginErrorMsg");

const staffWorkspaceModal = document.getElementById("staffWorkspaceModal");
const closeWorkspaceBtn = document.getElementById("closeWorkspaceBtn");
const activeRoleBadge = document.getElementById("activeRoleBadge");
const activeStaffName = document.getElementById("activeStaffName");
const toggleChangePassBtn = document.getElementById("toggleChangePassBtn");
const staffLogoutBtn = document.getElementById("staffLogoutBtn");
const changePasswordBox = document.getElementById("changePasswordBox");
const tempPassNotice = document.getElementById("tempPassNotice");
const changePasswordForm = document.getElementById("changePasswordForm");
const changePassStatus = document.getElementById("changePassStatus");
const roleWorkspaceBody = document.getElementById("roleWorkspaceBody");

let currentStaffUser = null;

// Localhost preview fallback (used only on 127.0.0.1 / localhost before Hostinger PHP is live)
const IS_LOCAL_PREVIEW = ["127.0.0.1", "localhost"].includes(window.location.hostname);
const LOCAL_USERS_KEY = "bb_local_staff_preview_v1";

function getLocalPreviewUsers() {
  const saved = JSON.parse(localStorage.getItem(LOCAL_USERS_KEY) || "null");
  if (saved) return saved;
  const defaults = {
    "BB-ADMIN": { id: 1, user_code: "BB-ADMIN", full_name: "Main Owner / Admin", role: "admin", pass: "TempAdmin@123", must_change_password: true },
    "BB-PHOTO": { id: 2, user_code: "BB-PHOTO", full_name: "Photo & Stock Uploader", role: "photo_editor", pass: "TempPhoto@123", must_change_password: true },
    "BB-SALES": { id: 3, user_code: "BB-SALES", full_name: "VIP Link & Billing Operator", role: "billing_operator", pass: "TempSales@123", must_change_password: true },
  };
  localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(defaults));
  return defaults;
}

const ROLE_LABELS = {
  admin: "Main Admin / Owner",
  photo_editor: "Photo & Catalog Editor",
  billing_operator: "VIP Link & Billing Operator",
};

const VIP_LINKS_KEY = "bb_vip_links_v1";
const ORDERS_KEY = "bb_pending_orders_v1";

let vipLinks = JSON.parse(localStorage.getItem(VIP_LINKS_KEY) || "[]");
let pendingOrders = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
let draftBatchUploads = []; // { id, name, image, unitPrice, totalStock }
let activeWorkspaceTab = null;

function saveWorkspaceData() {
  try {
    localStorage.setItem(VIP_LINKS_KEY, JSON.stringify(vipLinks));
    localStorage.setItem(ORDERS_KEY, JSON.stringify(pendingOrders));
  } catch (err) {
    console.warn("Workspace storage warning:", err);
  }
}

function getNextProductId() {
  return products.reduce((maxId, item) => Math.max(maxId, Number(item.id) || 0), 0) + 1;
}

function getDefaultTabForRole(role) {
  if (role === "photo_editor") return "photo";
  if (role === "billing_operator") return "billing";
  return "photo"; // admin sees both tabs
}

function renderPhotoStockPanel() {
  const isSelecting = bulkActionMode === "replace" || bulkActionMode === "delete";
  const selectedCount = selectedReplaceIds.size;

  const selectionBarHtml = `
    <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
      <span>${
        isSelecting
          ? `${bulkActionMode === "replace" ? "Replace" : "Delete"} mode: <strong>${selectedCount}</strong> selected`
          : "Tap Replace or Delete to select items"
      }</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap;">
        <button type="button" class="mini-btn primary" onclick="startOrRunBulkAction('replace')">
          ${bulkActionMode === "replace" ? `Replace (${selectedCount})` : "Replace"}
        </button>
        <button type="button" class="mini-btn danger" onclick="startOrRunBulkAction('delete')">
          ${bulkActionMode === "delete" ? `Delete (${selectedCount})` : "Delete"}
        </button>
        ${
          isSelecting
            ? `<button type="button" class="mini-btn" onclick="cancelBulkMode()">Cancel</button>`
            : ""
        }
      </div>
    </div>
  `;

  const manageHtml = products
    .slice()
    .reverse()
    .map((item) => {
      const avail = getAvailableStock(item);
      const isChecked = selectedReplaceIds.has(Number(item.id));
      const hasPending = Number(item.pendingStock) > 0;

      return `
        <div class="stock-manage-row">
          <div style="display:flex;align-items:center;gap:10px;">
            ${
              isSelecting
                ? `<input
                    type="checkbox"
                    aria-label="Select Item #${item.id}"
                    ${isChecked ? "checked" : ""}
                    onchange="toggleReplaceSelection(${item.id}, this.checked)"
                    style="width:18px;height:18px;cursor:pointer;flex-shrink:0;"
                  />`
                : ""
            }
            <img
              src="${item.image}"
              alt="Item #${item.id}"
              title="Tap photo to replace slot"
              onclick="openSlotPhotoReplacer(${item.id})"
              style="width:52px;height:52px;object-fit:cover;border-radius:6px;border:1px solid var(--border);cursor:pointer;flex-shrink:0;"
            />
            <div>
              <strong>Item #${item.id}</strong> • ${formatINR(item.unitPrice)}<br />
              <span>Physical: <strong>${item.totalStock}</strong> | Pending: <strong>${item.pendingStock}</strong> | Live: <strong>${avail}</strong></span>
            </div>
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
            <button type="button" class="mini-btn" onclick="openSlotPhotoReplacer(${item.id})">Replace</button>
            <button type="button" class="mini-btn" onclick="adjustPhysicalStock(${item.id}, 5, 'add')">+5 Stock</button>
            <button type="button" class="mini-btn" onclick="promptSetStock(${item.id})">Set Stock</button>
            <button type="button" class="mini-btn ${hasPending ? "danger" : ""}" onclick="promptReleasePending(${item.id})" ${hasPending ? "" : "disabled"}>Release Pending</button>
            <button type="button" class="mini-btn danger" onclick="deleteProductItem(${item.id})">Delete</button>
          </div>
        </div>
      `;
    })
    .join("");

  const draftHtml = draftBatchUploads
    .map(
      (d, idx) => `
        <div class="batch-row">
          <img src="${d.image}" alt="${d.name}" />
          <div>
            <strong>Photo #${idx + 1}</strong> <span style="color:var(--muted);">(${d.name})</span>
            <div class="batch-inputs">
              <label>Price ₹ <input type="number" min="1" value="${d.unitPrice}" onchange="updateDraftItem('${d.id}', 'unitPrice', this.value)" /></label>
              <label>Stock <input type="number" min="1" value="${d.totalStock}" onchange="updateDraftItem('${d.id}', 'totalStock', this.value)" /></label>
            </div>
          </div>
          <button type="button" class="mini-btn danger" onclick="removeDraftItem('${d.id}')">Remove</button>
        </div>
      `
    )
    .join("");

  return `
    <div class="ws-grid-2">
      <div class="sub-panel">
        <h3 class="sub-panel-title">10-Photo Batch Uploader (Task 3.2)</h3>
        <p class="catalog-note">Select up to 10 product photos, set unit price (₹) and opening stock, then publish to catalog.</p>
        <input type="file" id="batchPhotoInput" accept="image/*" multiple style="margin-top:8px;" />
        <p id="batchUploadNotice" class="catalog-note" style="margin-top:6px;">${draftBatchUploads.length} / 10 photo(s) staged</p>
        <div class="batch-preview-list">${draftHtml || `<p class="catalog-note">No photos selected yet.</p>`}</div>
        <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
          <button type="button" class="btn-primary" onclick="publishBatchPhotos()" ${draftBatchUploads.length === 0 ? "disabled" : ""}>Publish ${draftBatchUploads.length} Item(s)</button>
          <button type="button" class="btn-outline" onclick="clearDraftBatch()" ${draftBatchUploads.length === 0 ? "disabled" : ""}>Clear</button>
        </div>
      </div>

      <div class="sub-panel">
        <h3 class="sub-panel-title">Live Stock & Pending Release</h3>
        <p class="catalog-note">Add incoming stock, set exact physical stock, or release cancelled pending units.</p>
        ${selectionBarHtml}
        <div class="stock-manage-list">${manageHtml}</div>
      </div>
    </div>
  `;
}
function renderVipBillingPanel() {
  const bucketEntries = Object.entries(cart);
  let bucketQty = 0;
  let bucketTotal = 0;
  bucketEntries.forEach(([pid, qty]) => {
    const p = products.find((x) => x.id === Number(pid));
    if (p) {
      bucketQty += Number(qty);
      bucketTotal += Number(qty) * Number(p.unitPrice);
    }
  });

  const vipHtml = vipLinks.length
    ? vipLinks
        .map(
          (v) => `
            <div class="vip-row">
              <div>
                <strong>${v.buyerName || "VIP Buyer"}</strong> (${v.code})<br />
                <span>Phone: ${v.phone || "—"} • ${v.note || "Wholesale Access"}</span>
              </div>
              <div style="display:flex;gap:6px;">
                <button type="button" class="mini-btn" onclick="copyVipLink('${v.code}')">Copy Link</button>
                <button type="button" class="mini-btn danger" onclick="deleteVipLink('${v.code}')">Delete</button>
              </div>
            </div>
          `
        )
        .join("")
    : `<p class="catalog-note">No VIP links generated yet.</p>`;

  const ordersHtml = pendingOrders.length
    ? pendingOrders
        .map(
          (ord) => `
            <div class="order-row">
              <div>
                <strong>Order #${ord.id}</strong> • ${ord.buyerName || "Walk-in / VIP"}<br />
                <span>Qty: <strong>${ord.totalQty}</strong> • Amount: <strong>${formatINR(ord.totalAmount)}</strong> • Status: <strong>${ord.status}</strong></span>
              </div>
              ${
                ord.status === "PENDING"
                  ? `<div style="display:flex;gap:6px;">
                      <button type="button" class="mini-btn primary" onclick="confirmBilledOrder('${ord.id}')">Mark Billed</button>
                      <button type="button" class="mini-btn danger" onclick="cancelPendingOrder('${ord.id}')">Cancel & Restock</button>
                    </div>`
                  : `<span>${ord.status}</span>`
              }
            </div>
          `
        )
        .join("")
    : `<p class="catalog-note">No orders logged yet.</p>`;

  return `
    <div class="ws-grid-2">
      <div class="sub-panel">
        <h3 class="sub-panel-title">VIP Buyer Link Generator (Task 3.3)</h3>
        <form onsubmit="createVipLink(event)" class="inline-form" style="margin-bottom:8px;">
          <input type="text" id="vipBuyerName" placeholder="Buyer / Shop Name" required />
          <input type="text" id="vipBuyerPhone" placeholder="WhatsApp / Phone" />
          <input type="text" id="vipBuyerNote" placeholder="Note (e.g. Jeans Lot A)" />
          <button type="submit" class="btn-primary">Generate VIP Link</button>
        </form>
        <div class="vip-list">${vipHtml}</div>
      </div>

      <div class="sub-panel">
        <h3 class="sub-panel-title">Billing & Pending Order Settlement</h3>
        <p class="catalog-note">Active Bucket: <strong>${bucketQty}</strong> pcs • <strong>${formatINR(bucketTotal)}</strong></p>
        <form onsubmit="createOrderFromBucket(event)" class="inline-form" style="margin:8px 0;">
          <input type="text" id="orderBuyerName" placeholder="Customer Name for Bill" required />
          <button type="submit" class="btn-primary" ${bucketQty === 0 ? "disabled" : ""}>Log Pending Order</button>
        </form>
        <div class="order-list">${ordersHtml}</div>
      </div>
    </div>
  `;
}
let replaceStartIndex = null;
let replaceTargetIds = [];
let selectedReplaceIds = new Set();
let bulkActionMode = null; // null | "replace" | "delete"

function startOrRunBulkAction(mode) {
  if (!currentStaffUser) return;

  if (bulkActionMode !== mode) {
    bulkActionMode = mode;
    selectedReplaceIds.clear();
    renderRoleWorkspace(currentStaffUser);
    return;
  }

  const ids = Array.from(selectedReplaceIds);
  if (!ids.length) {
    alert(`Select at least 1 item first, or tap ${mode === "replace" ? "Replace" : "Delete"} again to cancel.`);
    bulkActionMode = null;
    renderRoleWorkspace(currentStaffUser);
    return;
  }

  if (mode === "delete") {
    const blocked = ids
      .map((id) => products.find((p) => Number(p.id) === Number(id)))
      .filter((p) => p && p.pendingStock > 0);

    if (blocked.length > 0) {
      alert(`Cannot delete item(s) with pending stock (#${blocked.map((b) => b.id).join(", #")}).`);
      return;
    }

    if (!confirm(`Delete ${ids.length} selected item(s) permanently?`)) return;

    const idSet = new Set(ids.map(Number));
    products = products.filter((p) => !idSet.has(Number(p.id)));
    ids.forEach((id) => delete cart[id]);
    selectedReplaceIds.clear();
    bulkActionMode = null;
    saveState();
    renderAll();
    renderRoleWorkspace(currentStaffUser);
    return;
  }

  if (mode === "replace") {
    bindSlotReplaceInput();
    const input = document.getElementById("slotReplaceInput");
    if (!input) return;
    replaceStartIndex = null;
    replaceTargetIds = ids;
    input.value = "";
    input.click();
  }
}

function cancelBulkMode() {
  bulkActionMode = null;
  selectedReplaceIds.clear();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function toggleReplaceSelection(productId, checked) {
  const id = Number(productId);
  if (checked) {
    if (selectedReplaceIds.size >= 10) {
      alert("You can select up to 10 items at a time.");
      if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
      return;
    }
    selectedReplaceIds.add(id);
  } else {
    selectedReplaceIds.delete(id);
  }
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function openSlotPhotoReplacer(productId) {
  if (!currentStaffUser) return;
  const idx = products.findIndex((p) => Number(p.id) === Number(productId));
  if (idx === -1) return;

  bindSlotReplaceInput();
  const input = document.getElementById("slotReplaceInput");
  if (!input) return;

  replaceTargetIds = [];
  replaceStartIndex = idx;
  input.value = "";
  input.click();
}

function bindSlotReplaceInput() {
  const input = document.getElementById("slotReplaceInput");
  if (!input || input.dataset.bound === "true") return;
  input.dataset.bound = "true";

  input.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) {
      input.value = "";
      return;
    }

    const toDataUrl = async (file) => {
      const compressedFile = await compressImageFile(file);
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(compressedFile);
      });
    };

    if (replaceTargetIds.length > 0) {
      const expectedCount = replaceTargetIds.length;
      if (files.length !== expectedCount) {
        alert(`You selected ${expectedCount} item(s). Please pick exactly ${expectedCount} photo(s).`);
        input.value = "";
        return;
      }

      const targetIds = [...replaceTargetIds];
      replaceTargetIds = [];

      for (let i = 0; i < expectedCount; i++) {
        const product = products.find((p) => Number(p.id) === Number(targetIds[i]));
        if (product) {
          product.image = await toDataUrl(files[i]);
        }
      }

      selectedReplaceIds.clear();
      bulkActionMode = null;
    } else if (replaceStartIndex !== null) {
      const startIdx = replaceStartIndex;
      replaceStartIndex = null;
      const maxToReplace = Math.min(files.length, 10, products.length - startIdx);

      for (let i = 0; i < maxToReplace; i++) {
        products[startIdx + i].image = await toDataUrl(files[i]);
      }
    }

    input.value = "";
    saveState();
    renderAll();
    if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  });
}

bindSlotReplaceInput();
async function compressImageFile(file, maxWidth = 1080, quality = 0.78) {
  if (!file || !file.type.startsWith("image/")) return file;

  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxWidth / bitmap.width);
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", quality)
  );

  if (!blob || blob.size >= file.size) return file;

  const safeName = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], safeName, { type: "image/jpeg" });
}

function bindPhotoUploaderInput() {
  const input = document.getElementById("batchPhotoInput");
  if (!input) return;

  input.addEventListener("change", async (e) => {
    const files = Array.from(e.target.files || []);
    const remainingSlots = 10 - draftBatchUploads.length;
    if (remainingSlots <= 0) {
      alert("Maximum 10 photos allowed per batch.");
      input.value = "";
      return;
    }

    const selected = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      alert(`Only ${remainingSlots} more photo(s) added (10-photo batch limit).`);
    }

    for (const file of selected) {
      const compressedFile = await compressImageFile(file);
      const reader = new FileReader();
      reader.onload = () => {
        draftBatchUploads.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          name: compressedFile.name,
          image: reader.result,
          unitPrice: 400,
          totalStock: 10,
        });
        if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
      };
      reader.readAsDataURL(compressedFile);
    }
    input.value = "";
  });
}


function updateDraftItem(draftId, field, value) {
  const target = draftBatchUploads.find((d) => d.id === draftId);
  if (!target) return;
  target[field] = Math.max(1, Number(value) || 1);
}

function removeDraftItem(draftId) {
  draftBatchUploads = draftBatchUploads.filter((d) => d.id !== draftId);
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function clearDraftBatch() {
  draftBatchUploads = [];
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function publishBatchPhotos() {
  if (draftBatchUploads.length === 0) return;
  let nextId = getNextProductId();

  const newItems = draftBatchUploads.map((d) => ({
    id: nextId++,
    unitPrice: Math.max(1, Number(d.unitPrice) || 400),
    totalStock: Math.max(1, Number(d.totalStock) || 10),
    pendingStock: 0,
    image: d.image,
  }));

  products = [...newItems, ...products];

  const count = draftBatchUploads.length;
  draftBatchUploads = [];
  saveState();
  renderAll();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  alert(`${count} catalog item(s) published!`);
}

function promptSetStock(productId) {
  const p = products.find((x) => x.id === productId);
  if (!p) return;
  const val = prompt(`Set total physical stock for Item #${productId} (Pending reserved: ${p.pendingStock}):`, p.totalStock);
  if (val === null) return;
  adjustPhysicalStock(productId, Number(val), "set");
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function promptReleasePending(productId) {
  const p = products.find((x) => x.id === productId);
  if (!p || p.pendingStock <= 0) return;
  const val = prompt(`Release how many cancelled pending units for Item #${productId}? (Max: ${p.pendingStock})`, p.pendingStock);
  if (val === null) return;
  restockCancelledPending(productId, Number(val));
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function deleteProductItem(productId) {
  const p = products.find((x) => Number(x.id) === Number(productId));
  if (!p) return;
  if (p.pendingStock > 0) {
    alert(`Cannot delete Item #${productId} while ${p.pendingStock} unit(s) are pending in a bucket/order.`);
    return;
  }
  if (!confirm(`Delete Item #${productId} permanently from catalog?`)) return;

  products = products.filter((x) => Number(x.id) !== Number(productId));
  delete cart[productId];
  saveState();
  renderAll();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function createVipLink(event) {
  event.preventDefault();
  const buyerName = document.getElementById("vipBuyerName").value.trim();
  const phone = document.getElementById("vipBuyerPhone").value.trim();
  const note = document.getElementById("vipBuyerNote").value.trim();
  const code = "VIP-" + Math.random().toString(36).substring(2, 7).toUpperCase();

  vipLinks.unshift({ code, buyerName, phone, note, createdAt: new Date().toISOString() });
  saveWorkspaceData();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function copyVipLink(code) {
  const url = new URL(window.location.href);
  url.searchParams.set("vip", code);
  navigator.clipboard?.writeText(url.toString()).catch(() => {});
  alert(`VIP Link:\n${url.toString()}`);
}

function deleteVipLink(code) {
  vipLinks = vipLinks.filter((v) => v.code !== code);
  saveWorkspaceData();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function createOrderFromBucket(event) {
  event.preventDefault();
  const buyerName = document.getElementById("orderBuyerName").value.trim();
  const items = Object.entries(cart)
    .map(([productId, qty]) => {
      const p = products.find((x) => x.id === Number(productId));
      return p && qty > 0 ? { productId: p.id, qty: Number(qty), unitPrice: Number(p.unitPrice) } : null;
    })
    .filter(Boolean);

  if (items.length === 0) return;
  const totalQty = items.reduce((s, x) => s + x.qty, 0);
  const totalAmount = items.reduce((s, x) => s + x.qty * x.unitPrice, 0);

  pendingOrders.unshift({
    id: Math.floor(1000 + Math.random() * 9000),
    buyerName,
    items,
    totalQty,
    totalAmount,
    status: "PENDING",
  });

  // Clear active bucket while keeping pendingStock reserved until billed or cancelled
  cart = {};
  saveState();
  saveWorkspaceData();
  renderAll();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function confirmBilledOrder(orderId) {
  const ord = pendingOrders.find((o) => String(o.id) === String(orderId));
  if (!ord || ord.status !== "PENDING") return;

  ord.items.forEach((line) => {
    const p = products.find((x) => x.id === Number(line.productId));
    if (p) {
      p.pendingStock = Math.max(0, p.pendingStock - line.qty);
      p.totalStock = Math.max(0, p.totalStock - line.qty);
    }
  });
  ord.status = "BILLED";
  saveState();
  saveWorkspaceData();
  renderAll();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}

function cancelPendingOrder(orderId) {
  const ord = pendingOrders.find((o) => String(o.id) === String(orderId));
  if (!ord || ord.status !== "PENDING") return;

  ord.items.forEach((line) => {
    restockCancelledPending(line.productId, line.qty);
  });
  ord.status = "CANCELLED";
  saveWorkspaceData();
  if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
}
 
  let activeAdminDrawer = null; // null | "batch" | "vip"
  let selectedVipWhatsappPhones = [];

  function toggleAdminDrawer(drawerName) {
    activeAdminDrawer = activeAdminDrawer === drawerName ? null : drawerName;
    if (drawerName === "replace") {
      if (bulkActionMode === "replace") {
        cancelBulkMode();
      } else {
        bulkActionMode = "replace";
        selectedReplaceIds.clear();
      }
    } else if (drawerName === "delete") {
      if (bulkActionMode === "delete") {
        cancelBulkMode();
      } else {
        bulkActionMode = "delete";
        selectedReplaceIds.clear();
      }
    } else if (bulkActionMode === "replace" || bulkActionMode === "delete") {
      cancelBulkMode();
    }
    if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  }

  function toggleVipWhatsappNumber(phone, checked) {
    const clean = String(phone || "").trim();
    if (!clean) return;
    if (checked) {
      if (selectedVipWhatsappPhones.includes(clean)) return;
      if (selectedVipWhatsappPhones.length >= 10) {
        alert("You can select up to 10 WhatsApp numbers at a time.");
        if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
        return;
      }
      selectedVipWhatsappPhones.push(clean);
    } else {
      selectedVipWhatsappPhones = selectedVipWhatsappPhones.filter((p) => p !== clean);
    }
    if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  }

  function addCustomVipWhatsappNumber() {
    const input = document.getElementById("vipCustomWhatsappInput");
    if (!input) return;
    const digits = input.value.replace(/\D/g, "");
    if (digits.length < 10) {
      alert("Enter a valid WhatsApp phone number (at least 10 digits).");
      return;
    }
    if (!selectedVipWhatsappPhones.includes(digits) && selectedVipWhatsappPhones.length >= 10) {
      alert("Maximum 10 WhatsApp numbers can be selected at a time.");
      return;
    }
    if (!selectedVipWhatsappPhones.includes(digits)) {
      selectedVipWhatsappPhones.push(digits);
    }
    input.value = "";
    if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  }

  function buildStoreVipLink() {
    const baseUrl = `${window.location.origin}${window.location.pathname}`;
    const token = `vip-${Date.now().toString(36)}`;
    return `${baseUrl}?vip=${encodeURIComponent(token)}`;
  }

  function generateAndCopyVipLink() {
    const out = document.getElementById("generatedVipLinkInput");
    const link = buildStoreVipLink();
    if (out) out.value = link;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(link).catch(() => {});
    }
  }

  function sendVipLinkViaWhatsApp() {
    const linkInput = document.getElementById("generatedVipLinkInput");
    const link = (linkInput && linkInput.value.trim()) || buildStoreVipLink();
    if (linkInput) linkInput.value = link;

    if (selectedVipWhatsappPhones.length === 0) {
      alert("Select at least 1 WhatsApp number (up to 10 at a time).");
      return;
    }
    if (selectedVipWhatsappPhones.length > 10) {
      alert("Please select at most 10 WhatsApp numbers at a time.");
      return;
    }

    const msg = encodeURIComponent(`VIP Store Access Link: ${link}`);
    const firstPhone = selectedVipWhatsappPhones[0].replace(/\D/g, "");
    const waUrl = `https://wa.me/${firstPhone}?text=${msg}`;
    window.open(waUrl, "_blank", "noopener,noreferrer");
  }

  function renderVipQuickDrawer() {
    const vipCandidates = Array.isArray(vipLinks)
      ? vipLinks
          .map((v) => v.phone || v.whatsapp || v.mobile || v.customer_phone || "")
          .filter(Boolean)
      : [];
    const uniquePhones = Array.from(new Set([...vipCandidates, ...selectedVipWhatsappPhones]));
    const defaultLink = buildStoreVipLink();

    const phoneChecksHtml = uniquePhones.length
      ? uniquePhones
          .map((phone) => {
            const isChecked = selectedVipWhatsappPhones.includes(phone);
            return `
              <label style="display:inline-flex;align-items:center;gap:6px;padding:6px 10px;border:1px solid var(--border);border-radius:8px;background:#fff;cursor:pointer;font-size:0.84rem;">
                <input type="checkbox" ${isChecked ? "checked" : ""} onchange="toggleVipWhatsappNumber('${phone}', this.checked)" />
                <span>${phone}</span>
              </label>
            `;
          })
          .join("")
      : `<span class="catalog-note">No saved VIP numbers yet—add numbers below (max 10).</span>`;

    return `
      <div class="sub-panel" style="margin-bottom:14px;">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <h3 class="sub-panel-title" style="margin:0;">VIP Link & WhatsApp Broadcast (Max 10 Numbers)</h3>
          <button type="button" class="mini-btn" onclick="toggleAdminDrawer('vip')">Close</button>
        </div>
        <p class="catalog-note" style="margin-top:4px;">Create an online store VIP link and choose up to 10 WhatsApp numbers at a time.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
          <input id="generatedVipLinkInput" type="text" value="${defaultLink}" readonly style="flex:1;min-width:220px;padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:0.85rem;" />
          <button type="button" class="mini-btn primary" onclick="generateAndCopyVipLink()">New & Copy Link</button>
        </div>
        <div style="margin-top:12px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;">
            <strong>WhatsApp Numbers Selected: ${selectedVipWhatsappPhones.length} / 10</strong>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">${phoneChecksHtml}</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">
            <input id="vipCustomWhatsappInput" type="tel" placeholder="Add WhatsApp number (e.g. 9198XXXXXXXX)" style="padding:8px 10px;border:1px solid var(--border);border-radius:8px;font-size:0.85rem;min-width:220px;" />
            <button type="button" class="mini-btn" onclick="addCustomVipWhatsappNumber()">+ Add Number</button>
            <button type="button" class="mini-btn primary" onclick="sendVipLinkViaWhatsApp()">Send VIP Link on WhatsApp</button>
          </div>
        </div>
      </div>
    `;
  }

  function renderRoleWorkspace(user) {
    activeRoleBadge.textContent = ROLE_LABELS[user.role] || user.role;
    activeStaffName.textContent = `${user.full_name} (${user.user_code})`;
    staffLoginBtn.textContent = `Dashboard (${user.user_code})`;

    if (user.must_change_password) {
      changePasswordBox.hidden = false;
      tempPassNotice.hidden = false;
    } else {
      tempPassNotice.hidden = true;
    }

    const isAdmin = user.role === "admin";
    const topActionsHtml = isAdmin
      ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:12px;">
          <strong>Stock & Catalog</strong>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button type="button" class="mini-btn ${bulkActionMode === "replace" ? "primary" : ""}" onclick="toggleAdminDrawer('replace')">
              Replace
            </button>
            <button type="button" class="mini-btn ${bulkActionMode === "delete" ? "danger" : ""}" onclick="toggleAdminDrawer('delete')">
              Delete
            </button>
            <button type="button" class="mini-btn ${activeAdminDrawer === "batch" ? "primary" : ""}" onclick="toggleAdminDrawer('batch')">
              Publish Photo
            </button>
            <button type="button" class="mini-btn ${activeAdminDrawer === "vip" ? "primary" : ""}" onclick="toggleAdminDrawer('vip')">
              VIP Link
            </button>
          </div>
        </div>
      `
      : "";

    const vipDrawerHtml = isAdmin && activeAdminDrawer === "vip" ? renderVipQuickDrawer() : "";
    const bodyHtml = isAdmin
      ? renderPhotoStockPanel(activeAdminDrawer === "batch")
      : renderPhotoStockPanel(false);

    roleWorkspaceBody.innerHTML = `${topActionsHtml}${vipDrawerHtml}${bodyHtml}`;
    bindPhotoUploaderInput();
  }

  function renderPhotoStockPanel(showBatchUploader = false) {
    const isSelecting = bulkActionMode === "replace" || bulkActionMode === "delete";
    const selectedCount = selectedReplaceIds.size;

    const selectionBarHtml = isSelecting
      ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
          <span>${bulkActionMode === "replace" ? "Replace" : "Delete"} mode: <strong>${selectedCount}</strong> selected</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button type="button" class="mini-btn ${bulkActionMode === "replace" ? "primary" : "danger"}" onclick="startOrRunBulkAction('${bulkActionMode}')">
              ${bulkActionMode === "replace" ? `Run Replace (${selectedCount})` : `Run Delete (${selectedCount})`}
            </button>
            <button type="button" class="mini-btn" onclick="cancelBulkMode(); if (currentStaffUser) renderRoleWorkspace(currentStaffUser);">Cancel</button>
          </div>
        </div>
      `
      : "";

    const manageHtml = products
      .slice()
      .reverse()
      .map((item) => {
        const avail = getAvailableStock(item);
        const isChecked = selectedReplaceIds.has(Number(item.id));
        const hasPending = Number(item.pendingStock) > 0;

        return `
          <div class="stock-manage-row">
            <div>
              <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:6px;">
                <strong>Item #${item.id}</strong> • <strong>${formatINR(item.unitPrice)}</strong>
                ${
                  isSelecting
                    ? `<input
                        type="checkbox"
                        aria-label="Select Item #${item.id}"
                        ${isChecked ? "checked" : ""}
                        onchange="toggleReplaceSelection(${item.id}, this.checked)"
                        style="width:18px;height:18px;cursor:pointer;flex-shrink:0;"
                      />`
                    : ""
                }
              </div>
              <img
                src="${item.image}"
                alt="Item #${item.id}"
                title="Tap photo to replace slot"
                onclick="openSlotPhotoReplacer(${item.id})"
                class="stock-card-thumb"
              />
              <div style="margin-top:8px;line-height:1.35;">
                <span>Physical: <strong>${item.totalStock}</strong> | Pending: <strong>${item.pendingStock}</strong> | Live: <strong>${avail}</strong></span>
              </div>
            </div>
            <div class="stock-card-actions">
              <button type="button" class="mini-btn" onclick="adjustPhysicalStock(${item.id}, 5, 'add')">+5 Stock</button>
              <button type="button" class="mini-btn" onclick="promptSetStock(${item.id})">Set Stock</button>
              <button type="button" class="mini-btn full-span ${hasPending ? "danger" : ""}" onclick="promptReleasePending(${item.id})" ${hasPending ? "" : "disabled"}>Release Pending</button>
            </div>
          </div>
        `;
      })
      .join("");

    const draftHtml = draftBatchUploads
      .map(
        (d, idx) => `
          <div class="batch-row">
            <img src="${d.image}" alt="${d.name}" />
            <div>
              <strong>Photo #${idx + 1}</strong> <span style="color:var(--muted);">(${d.name})</span>
              <div class="batch-inputs">
                <label>Price ₹ <input type="number" min="1" value="${d.unitPrice}" onchange="updateDraftItem('${d.id}', 'unitPrice', this.value)" /></label>
                <label>Stock <input type="number" min="1" value="${d.totalStock}" onchange="updateDraftItem('${d.id}', 'totalStock', this.value)" /></label>
              </div>
            </div>
            <button type="button" class="mini-btn danger" onclick="removeDraftItem('${d.id}')">Remove</button>
          </div>
        `
      )
      .join("");

    const batchPanelHtml = showBatchUploader
      ? `
        <div class="sub-panel" style="margin-bottom:14px;">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
            <h3 class="sub-panel-title" style="margin:0;">10-Photo Batch Uploader (Task 3.2)</h3>
            <button type="button" class="mini-btn" onclick="toggleAdminDrawer('batch')">Close</button>
          </div>
          <p class="catalog-note">Select up to 10 product photos, set unit price (₹) and opening stock, then publish to catalog.</p>
          <input type="file" id="batchPhotoInput" accept="image/*" multiple style="margin-top:8px;" />
          <p id="batchUploadNotice" class="catalog-note" style="margin-top:6px;">${draftBatchUploads.length} / 10 photo(s) staged</p>
          <div class="batch-preview-list">${draftHtml || `<p class="catalog-note">No photos selected yet.</p>`}</div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button type="button" class="btn-primary" onclick="publishBatchPhotos()" ${draftBatchUploads.length === 0 ? "disabled" : ""}>Publish ${draftBatchUploads.length} Item(s)</button>
            <button type="button" class="btn-outline" onclick="clearDraftBatch()" ${draftBatchUploads.length === 0 ? "disabled" : ""}>Clear</button>
          </div>
        </div>
      `
      : "";

    return `
      ${batchPanelHtml}
      <div class="sub-panel">
        <h3 class="sub-panel-title">Live Stock & Pending Release</h3>
        <p class="catalog-note">Add incoming stock, set exact physical stock, or release cancelled pending units.</p>
        ${selectionBarHtml}
        <div class="stock-manage-list">${manageHtml}</div>
      </div>
    `;
  }
   
  function switchWorkspaceTab(tabName) {
    activeWorkspaceTab = tabName;
    if (currentStaffUser) renderRoleWorkspace(currentStaffUser);
  }
  async function handleStaffLogin(event) {
    event.preventDefault();
    loginErrorMsg.hidden = true;

    const userId = loginUserIdInput.value.trim().toUpperCase();
    const password = loginPasswordInput.value;

    try {
      if (IS_LOCAL_PREVIEW) {
        const users = getLocalPreviewUsers();
        const found = users[userId];
        if (!found || found.pass !== password) {
          throw new Error("Invalid User ID or Password.");
        }
        currentStaffUser = { ...found };
      } else {
        const res = await fetch("api/login.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ user_id: userId, password }),
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || "Login failed.");
        }
        currentStaffUser = data.user;
      }

      staffLoginForm.reset();
      staffLoginModal.hidden = true;
      renderRoleWorkspace(currentStaffUser);
      staffWorkspaceModal.hidden = false;
    } catch (err) {
      loginErrorMsg.textContent = err.message;
      loginErrorMsg.hidden = false;
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    changePassStatus.hidden = true;

    const currentPassword = document.getElementById("currentPasswordInput").value;
    const newPassword = document.getElementById("newPasswordInput").value;
    const confirmPassword = document.getElementById("confirmPasswordInput").value;

    if (newPassword !== confirmPassword) {
      changePassStatus.textContent = "New password and confirm password do not match.";
      changePassStatus.hidden = false;
      return;
    }

  try {
    if (IS_LOCAL_PREVIEW) {
      const users = getLocalPreviewUsers();
      const record = users[currentStaffUser.user_code];
      if (!record || record.pass !== currentPassword) {
        throw new Error("Current password is incorrect.");
      }
      record.pass = newPassword;
      record.must_change_password = false;
      localStorage.setItem(LOCAL_USERS_KEY, JSON.stringify(users));
      currentStaffUser.must_change_password = false;
    } else {
      const res = await fetch("api/change-password.php", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to update password.");
      }
      currentStaffUser = data.user;
    }

    changePasswordForm.reset();
    tempPassNotice.hidden = true;
    changePasswordBox.hidden = true;
    alert("Password updated successfully!");
  } catch (err) {
    changePassStatus.textContent = err.message;
    changePassStatus.hidden = false;
  }
}

async function handleStaffLogout() {
  if (!IS_LOCAL_PREVIEW) {
    await fetch("api/logout.php", { method: "POST" }).catch(() => {});
  }
  currentStaffUser = null;
  staffLoginBtn.textContent = "Staff Login";
  staffWorkspaceModal.hidden = true;
}

staffLoginBtn.addEventListener("click", () => {
  if (currentStaffUser) {
    renderRoleWorkspace(currentStaffUser);
    staffWorkspaceModal.hidden = false;
  } else {
    loginErrorMsg.hidden = true;
    staffLoginModal.hidden = false;
  }
});

closeLoginModalBtn.addEventListener("click", () => {
  staffLoginModal.hidden = true;
});

closeWorkspaceBtn.addEventListener("click", () => {
  staffWorkspaceModal.hidden = true;
});

toggleChangePassBtn.addEventListener("click", () => {
  changePasswordBox.hidden = !changePasswordBox.hidden;
  changePassStatus.hidden = true;
});

staffLoginForm.addEventListener("submit", handleStaffLogin);
changePasswordForm.addEventListener("submit", handleChangePassword);
staffLogoutBtn.addEventListener("submit", handleStaffLogout);
staffLogoutBtn.addEventListener("click", handleStaffLogout);

if (!IS_LOCAL_PREVIEW) {
  fetch("api/me.php")
    .then((r) => r.json())
    .then((data) => {
      if (data.ok && data.user) {
        currentStaffUser = data.user;
        staffLoginBtn.textContent = `Dashboard (${data.user.user_code})`;
      }
    })
    .catch(() => {});
}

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