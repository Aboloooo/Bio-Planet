// Short feedback message at the bottom of the screen (optionally with an undo-style action).
window.bpToast = (function () {
  let timer = null;
  return function (message, action) {
    const toast = document.getElementById("toast");
    if (!toast) return;
    const actionBtn = document.getElementById("toastAction");
    document.getElementById("toastMessage").textContent = message;
    actionBtn.hidden = !action;
    actionBtn.onclick = null;
    if (action) {
      actionBtn.textContent = action.label;
      actionBtn.onclick = () => {
        toast.hidden = true;
        action.onClick();
      };
    }
    toast.hidden = false;
    clearTimeout(timer);
    timer = setTimeout(() => (toast.hidden = true), action ? 6000 : 4000);
  };
})();

// Product photos use small copies (products/thumbs, products/medium) made on the Pi.
// If a small copy is missing, fall back to the original photo once.
document.addEventListener("error", (event) => {
  const img = event.target;
  if (img && img.tagName === "IMG" && img.dataset.full && !img.dataset.fellBack) {
    img.dataset.fellBack = "1";
    img.src = img.dataset.full;
  }
}, true);

// Search bar: slide away when scrolling down, come back when scrolling up.
(function () {
  let lastY = window.scrollY;
  let ticking = false;
  const setHeaderHeight = () => {
    const header = document.querySelector(".shop-header");
    if (header) document.documentElement.style.setProperty("--header-h", `${header.offsetHeight}px`);
    const sw = document.querySelector(".app-switcher");
    if (sw) document.documentElement.style.setProperty("--switcher-h", `${sw.offsetHeight}px`);
  };
  // Measured once (and on resize), not on every scroll frame: reading sizes while
  // scrolling forces the browser to redo the page layout, which stutters on a Pi.
  let headerH = 76;
  let switcherTop = null;
  let lastSwitcherH = null;
  const measure = () => {
    headerH = document.querySelector(".shop-header")?.offsetHeight || 76;
    const sw = document.querySelector(".app-switcher");
    if (sw && !sw.classList.contains("is-stuck")) switcherTop = sw.getBoundingClientRect().top + window.scrollY;
  };
  const setSwitcherH = (sw) => {
    const h = sw.offsetHeight;
    if (h !== lastSwitcherH) { lastSwitcherH = h; document.documentElement.style.setProperty("--switcher-h", `${h}px`); }
  };
  const update = () => {
    ticking = false;
    const sw = document.querySelector(".app-switcher");
    if (sw) {
      if (switcherTop === null) measure();
      const stuck = window.scrollY > 4 && window.scrollY + headerH + 1 >= switcherTop;
      if (stuck !== sw.classList.contains("is-stuck")) {
        sw.classList.toggle("is-stuck", stuck);
        setSwitcherH(sw); // only when the bar changes, not on every frame
      }
    }
    const bar = document.querySelector(".search-container");
    const finder = document.getElementById("finderPanel");
    if (!bar || !finder || finder.hidden) return;
    const y = window.scrollY;
    const delta = y - lastY;
    if (y < 120 || delta < -4) bar.classList.remove("is-hidden"); // near the top, or scrolling up: show
    else if (delta > 4) bar.classList.add("is-hidden"); // scrolling down: hide
    lastY = y;
  };
  window.addEventListener("scroll", () => {
    if (!ticking) { ticking = true; window.requestAnimationFrame(update); }
  }, { passive: true });
  window.addEventListener("resize", () => { setHeaderHeight(); switcherTop = null; });
  document.addEventListener("DOMContentLoaded", setHeaderHeight);
  // Typing in the search should always keep it visible.
  document.addEventListener("focusin", (e) => {
    if (e.target && e.target.id === "searchInput") document.querySelector(".search-container")?.classList.remove("is-hidden");
  });
})();

$(document).ready(function () {
  let products = [];
  let currentLang = "fr";
  let currentCategory = "all";
  let keyboardStatusTimeoutId = null;

  // Translations
  const translations = {
    en: {
      searchPlaceholder: "Search by product name or ID...",
      idLabel: "Product ID",
      idCopied: (id) => `ID ${id} copied`,
      copyId: "Copy ID",
      copyIdLabel: (id) => `Copy ID ${id}`,
      addToTracker: "Add to expiry tracker",
      hint: "Enter this ID on the scale or at the till.",
      noId: "ID missing",
      all: "All",
      fruits: "Fruits",
      vegetables: "Vegetables",
      sweets: "Sweets",
      bread: "Bread",
      nuts: "Nuts",
      sec: "Sec",
      etc: "Other",
      productsFound: "products found",
      productId: "Product ID:",
      category: "Category:",
      copy: "Copy",
      copied: "Copied!",
      loading: "Loading products...",
      loadError: "Error loading products. Please check data.json file.",
      noResults: "No products found.",
      noResultsHelp: "Try a different search or category.",
      productCardLabel: "Open details for",
      missingTitle: "Missing product?",
      missingHelp: "Leave a quick note and we will add it.",
      missingProductLabel: "Product name",
      missingDetailsLabel: "Details (optional)",
      missingSubmit: "Send note",
      missingSuccess: "Thanks. Your note has been saved.",
      missingError: "Could not save your note. Please try again.",
      missingRequired: "Please enter a product name.",
      openKeyboard: "Open keyboard",
      keyboardNoTouch:
        "No touch input detected. On-screen keyboard usually stays hidden when a physical keyboard is available.",
      keyboardNoApi:
        "This browser does not support direct virtual keyboard control. Tap the search field to trigger the system keyboard.",
      keyboardBlocked:
        "The browser blocked opening the virtual keyboard API on this device.",
      keyboardRequested:
        "Keyboard request sent. If no keyboard appears, check your device touch keyboard settings.",
      keyboardLikelySetting:
        "Input is focused, but keyboard did not open. The system touch keyboard setting is likely disabled.",
      keyboardFocusFailed:
        "Could not focus the search field. Please tap directly inside the field.",
    },
    fr: {
      searchPlaceholder: "Rechercher un produit ou un ID…",
      idLabel: "Identifiant produit",
      idCopied: (id) => `ID ${id} copié`,
      copyId: "Copier l'ID",
      copyIdLabel: (id) => `Copier l'ID ${id}`,
      addToTracker: "Ajouter au suivi des dates",
      hint: "Saisissez cet ID sur la balance ou à la caisse.",
      noId: "ID manquant",
      all: "Tous",
      fruits: "Fruits",
      vegetables: "Légumes",
      sweets: "Sucreries",
      bread: "Pain",
      nuts: "Noix",
      sec: "Sec",
      etc: "Autre",
      productsFound: "produits trouvés",
      productId: "ID Produit:",
      category: "Categorie:",
      copy: "Copier",
      copied: "Copie!",
      loading: "Chargement des produits...",
      loadError:
        "Erreur de chargement des produits. Verifiez le fichier data.json.",
      noResults: "Aucun produit trouvé.",
      noResultsHelp: "Essayez une autre recherche ou catégorie.",
      productCardLabel: "Ouvrir les détails pour",
      missingTitle: "Produit manquant ?",
      missingHelp: "Laissez une note et nous l'ajouterons rapidement.",
      missingProductLabel: "Nom du produit",
      missingDetailsLabel: "Détails (optionnel)",
      missingSubmit: "Envoyer la note",
      missingSuccess: "Merci. Votre note a été enregistrée.",
      missingError: "Impossible d'enregistrer la note. Réessayez.",
      missingRequired: "Veuillez saisir un nom de produit.",
      openKeyboard: "Ouvrir le clavier",
      keyboardNoTouch:
        "Aucun mode tactile detecte. Le clavier virtuel reste souvent masque si un clavier physique est disponible.",
      keyboardNoApi:
        "Ce navigateur ne prend pas en charge le controle direct du clavier virtuel. Touchez le champ de recherche pour ouvrir le clavier systeme.",
      keyboardBlocked:
        "Le navigateur a bloque l'ouverture du clavier virtuel sur cet appareil.",
      keyboardRequested:
        "Demande d'ouverture envoyee. Si le clavier n'apparait pas, verifiez les parametres du clavier tactile.",
      keyboardLikelySetting:
        "Le champ est actif, mais le clavier ne s'ouvre pas. Le parametre clavier tactile du systeme est probablement desactive.",
      keyboardFocusFailed:
        "Impossible d'activer le champ de recherche. Touchez directement le champ.",
    },
    nl: {
      searchPlaceholder: "Zoek op productnaam of ID...",
      idLabel: "Product-ID",
      idCopied: (id) => `ID ${id} gekopieerd`,
      copyId: "ID kopiëren",
      copyIdLabel: (id) => `ID ${id} kopiëren`,
      addToTracker: "Toevoegen aan vervaldatums",
      hint: "Voer deze ID in op de weegschaal of aan de kassa.",
      noId: "ID ontbreekt",
      all: "Alle",
      fruits: "Fruit",
      vegetables: "Groenten",
      sweets: "Zoetigheden",
      bread: "Brood",
      nuts: "Noten",
      sec: "Sec",
      etc: "Overig",
      productsFound: "producten gevonden",
      productId: "Product ID:",
      category: "Categorie:",
      copy: "Kopieren",
      copied: "Gekopieerd!",
      loading: "Producten laden...",
      loadError: "Fout bij het laden van producten. Controleer data.json.",
      noResults: "Geen producten gevonden.",
      noResultsHelp: "Probeer een andere zoekopdracht of categorie.",
      productCardLabel: "Details openen voor",
      missingTitle: "Product ontbreekt?",
      missingHelp: "Laat een notitie achter en we voegen het toe.",
      missingProductLabel: "Productnaam",
      missingDetailsLabel: "Details (optioneel)",
      missingSubmit: "Notitie verzenden",
      missingSuccess: "Bedankt. Je notitie is opgeslagen.",
      missingError: "Notitie opslaan mislukt. Probeer opnieuw.",
      missingRequired: "Vul een productnaam in.",
      openKeyboard: "Toetsenbord openen",
      keyboardNoTouch:
        "Geen aanraakinvoer gedetecteerd. Het schermtoetsenbord blijft meestal verborgen wanneer een fysiek toetsenbord beschikbaar is.",
      keyboardNoApi:
        "Deze browser ondersteunt geen directe bediening van het virtuele toetsenbord. Tik op het zoekveld om het systeemtoetsenbord te openen.",
      keyboardBlocked:
        "De browser heeft het openen van het virtuele toetsenbord op dit apparaat geblokkeerd.",
      keyboardRequested:
        "Toetsenbordaanvraag verzonden. Als er niets verschijnt, controleer de instellingen van het schermtoetsenbord.",
      keyboardLikelySetting:
        "Het invoerveld heeft focus, maar het toetsenbord opent niet. De systeeminstelling voor het schermtoetsenbord is waarschijnlijk uitgeschakeld.",
      keyboardFocusFailed:
        "Het zoekveld kon geen focus krijgen. Tik direct in het veld.",
    },
  };

  function showKeyboardStatus(message, type = "info") {
    const status = $("#keyboardStatus");

    if (keyboardStatusTimeoutId) {
      clearTimeout(keyboardStatusTimeoutId);
      keyboardStatusTimeoutId = null;
    }

    status.removeClass("info success warning error");
    status.addClass(type).text(message);

    keyboardStatusTimeoutId = setTimeout(() => {
      status.removeClass("info success warning error").text("");
      keyboardStatusTimeoutId = null;
    }, 7000);
  }

  // Initialize
  loadProducts();
  setupEventListeners();
  updateLanguage();

  async function loadProducts() {
    try {
      $("#productGrid").html(
        '<div class="loading-state"></div><div class="loading-state"></div><div class="loading-state"></div><div class="loading-state"></div>',
      );
      const response = await fetch("data.json");
      products = await response.json();
      normalizeProductData();
      updateCategoryCounts();
      updateHeaderMeta();
      displayProducts();
    } catch (error) {
      console.error("Error loading products:", error);
      $("#productGrid").html(
        `<div class="error">${translations[currentLang].loadError}</div>`,
      );
    }
  }

  // Lowercase, strip accents (é -> e, ç -> c, ë -> e...) and collapse spaces,
  // so "cerise" matches "cérises" and "chene" matches "chêne".
  function normalizeForSearch(value) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
  }

  // All cards are built once (and again only when the language or the product list
  // changes). Search and categories just hide / show them: much lighter on the Pi
  // than rebuilding 150+ cards and their photos on every key press.
  let builtFor = null;
  let cardNodes = [];

  function buildAllCards(grid) {
    const t = translations[currentLang];
    const cards = products.map((product, index) => {
      const hasId = product.id && product.id !== "#";
      return `
          <div class="product-card" data-index="${index}" data-id="${product.id}" role="button" tabindex="0" aria-label="${product.displayName}, ID ${hasId ? product.id : t.noId}">
            <img src="products/thumbs/${product.image}" data-full="products/${product.image}" alt="${product.displayName}" class="product-image" loading="lazy" decoding="async" width="320" height="240">
            <div class="product-info">
              <div class="product-name">${product.displayName}</div>
              <div class="card-id-box">
                <span class="card-id-label">ID</span>
                <span class="card-id">${hasId ? product.id : t.noId}</span>
              </div>
            </div>
          </div>`;
    });
    grid.html(cards.join("") + '<div class="no-results" hidden></div>');
    cardNodes = grid.children(".product-card").toArray();
    builtFor = { lang: currentLang, list: products };
  }

  function displayProducts(filter = "") {
    const grid = $("#productGrid");
    if (!builtFor || builtFor.lang !== currentLang || builtFor.list !== products) buildAllCards(grid);

    const normalizedFilter = normalizeForSearch(filter);
    let shown = 0;
    products.forEach((p, index) => {
      const visible =
        (currentCategory === "all" || p.category === currentCategory) &&
        (!normalizedFilter || p.searchName.includes(normalizedFilter) || p.searchId.includes(normalizedFilter));
      if (cardNodes[index].hidden === visible) cardNodes[index].hidden = !visible; // touch only what changes
      if (visible) shown += 1;
    });

    // Update count
    $("#productCount").text(`${shown} ${translations[currentLang].productsFound}`);

    // Nothing found: message + "missing product" note
    const empty = grid.children(".no-results")[0];
    $("#missingNoteSection").prop("hidden", shown !== 0);
    if (shown === 0) {
      empty.innerHTML = `<strong>${translations[currentLang].noResults}</strong><span>${translations[currentLang].noResultsHelp}</span>`;
    }
    empty.hidden = shown !== 0;
  }

  function showProductModal(productId) {
    const product = products.find((p) => p.id === productId);
    if (!product) return;

    $("#modalImage")
      .attr("data-full", `products/${product.image}`)
      .attr("src", `products/medium/${product.image}`)
      .attr("alt", product.displayName);
    $("#modalName").text(product.displayName);
    $("#modalId").text(product.id);
    $("#modalCategory").text(
      translations[currentLang][product.category] || product.category,
    );

    $("#productModal").attr("aria-hidden", "false").fadeIn(200);
    $("body").css("overflow", "hidden");
    $(".close").trigger("focus");
  }

  function closeProductModal() {
    $("#productModal").attr("aria-hidden", "true").fadeOut(200);
    $("body").css("overflow", "auto");
    $("#searchInput").trigger("focus");
  }

  function updateCategoryCounts() {
    $(".category-btn").each(function () {
      const cat = $(this).data("category");
      const n = cat === "all" ? products.length : products.filter((p) => p.category === cat).length;
      $(this).find(".chip-count").text(n);
    });
  }

  function updateHeaderMeta() {
    const now = new Date();
    $("#currentDate").text(now.toLocaleDateString(currentLang));
    $("#productCountHeader").text(
      `${products.length} ${translations[currentLang].productsFound}`,
    );
  }

  function setupEventListeners() {
    // Search input
    $("#searchInput").on("input", function () {
      displayProducts($(this).val());
    });

    // Clear search
    $("#clearSearch").on("click", function () {
      $("#searchInput").val("").focus();
      displayProducts();
    });

    // The search keyboard (on-screen, touch) is wired up with the tracker keyboard below.

    // Category filter
    $(".category-btn").on("click", function () {
      $(".category-btn").removeClass("active");
      $(this).addClass("active");
      currentCategory = $(this).data("category");
      displayProducts($("#searchInput").val());
    });

    // Language switcher
    $(".lang-btn").on("click", function () {
      $(".lang-btn").removeClass("active");
      $(this).addClass("active");
      currentLang = $(this).data("lang");
      updateLanguage();
      updateHeaderMeta();
      displayProducts($("#searchInput").val());
    });

    // Product card open handlers
    $("#productGrid").on("click", ".product-card", function () {
      // attr() keeps the ID as a string; .data() would turn "80231" into a number and the lookup would fail.
      const id = String($(this).attr("data-id"));
      showProductModal(id);
    });

    $("#productGrid").on("keydown", ".product-card", function (e) {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        const id = String($(this).attr("data-id"));
        showProductModal(id);
      }
    });

    // Modal close
    $(".close, #productModal").on("click", function (e) {
      if ($(e.target).hasClass("modal") || $(e.target).hasClass("close")) {
        closeProductModal();
      }
    });

    // Open the expiry tracker with this product already filled in.
    $("#addToTrackerBtn").on("click", function () {
      const name = $("#modalName").text();
      const id = $("#modalId").text();
      closeProductModal();
      document.getElementById("expiryTab").click();
      $("#expiryProductName").val(name);
      $("#expiryProductId").val(/^\d+$/.test(id) ? id : "");
      setTimeout(() => document.getElementById("expiryDate").focus(), 50);
    });

    // Keyboard shortcuts
    $(document).on("keydown", function (e) {
      // Escape closes modal
      if (e.key === "Escape" && $("#productModal").is(":visible")) {
        closeProductModal();
      }

      // Ctrl/Cmd + F focuses search
      if ((e.ctrlKey || e.metaKey) && e.key === "f") {
        e.preventDefault();
        $("#searchInput").focus();
      }
    });

    // Auto-focus search on page load
    setTimeout(() => $("#searchInput").focus(), 100);

    // Missing product note submit
    $("#missingNoteForm").on("submit", async function (e) {
      e.preventDefault();

      const product = $("#missingProductName").val().trim();
      const details = $("#missingProductDetails").val().trim();
      const statusEl = $("#missingNoteStatus");
      const submitBtn = $("#submitMissingNote");

      statusEl.removeClass("error").text("");

      if (!product) {
        statusEl
          .addClass("error")
          .text(translations[currentLang].missingRequired);
        return;
      }

      submitBtn.prop("disabled", true);

      try {
        const response = await fetch("save_note.php", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            product,
            details,
            lang: currentLang,
          }),
        });

        if (!response.ok) {
          throw new Error("Request failed");
        }

        const result = await response.json();
        if (!result.success) {
          throw new Error("Save failed");
        }

        statusEl
          .removeClass("error")
          .text(translations[currentLang].missingSuccess);
        $("#missingNoteForm")[0].reset();
      } catch (error) {
        console.error("Error saving note:", error);
        statusEl.addClass("error").text(translations[currentLang].missingError);
      } finally {
        submitBtn.prop("disabled", false);
      }
    });
  }

  function updateLanguage() {
    // Update UI texts
    $("#searchInput").attr(
      "placeholder",
      translations[currentLang].searchPlaceholder,
    );
    $("#addToTrackerBtn").text(translations[currentLang].addToTracker);
    $("#modalIdLabel").text(translations[currentLang].idLabel);
    $("#modalHint").text(translations[currentLang].hint);
    $("#missingNoteTitle").text(translations[currentLang].missingTitle);
    $("#missingNoteHelp").text(translations[currentLang].missingHelp);
    $("#missingProductLabel").text(
      translations[currentLang].missingProductLabel,
    );
    $("#missingDetailsLabel").text(
      translations[currentLang].missingDetailsLabel,
    );
    $("#submitMissingNote").text(translations[currentLang].missingSubmit);
    $("#openKeyboardBtn")
      .attr("aria-label", translations[currentLang].openKeyboard)
      .attr("title", translations[currentLang].openKeyboard);

    // Update category buttons
    $('[data-category="all"] .chip-label').text(translations[currentLang].all);
    $('[data-category="fruits"] .chip-label').text(translations[currentLang].fruits);
    $('[data-category="vegetables"] .chip-label').text(
      translations[currentLang].vegetables,
    );
    $('[data-category="sweets"] .chip-label').text(translations[currentLang].sweets);
    $('[data-category="bread"] .chip-label').text(translations[currentLang].bread);
    $('[data-category="nuts"] .chip-label').text(translations[currentLang].nuts);
    $('[data-category="sec"] .chip-label').text(translations[currentLang].sec);
    $('[data-category="etc"] .chip-label').text(translations[currentLang].etc);
  }

  function normalizeProductData() {
    const smartTitleCase = (value) => {
      const cleaned = String(value || "")
        .trim()
        .replace(/\s+/g, " ");

      return cleaned
        .split(" ")
        .map((token) => {
          // Keep short uppercase product codes like BPX, EU, BIO.
          if (/^[A-Z0-9]{2,4}$/.test(token)) {
            return token;
          }

          return token
            .toLowerCase()
            .split("-")
            .map((part) =>
              part
                .split("'")
                .map((piece) =>
                  piece
                    ? piece.charAt(0).toUpperCase() + piece.slice(1)
                    : piece,
                )
                .join("'"),
            )
            .join("-");
        })
        .join(" ");
    };

    products = products.map((product) => ({
      ...product,
      displayName: smartTitleCase(product.name),
      searchName: normalizeForSearch(product.name),
      searchId: normalizeForSearch(product.id),
    }));
  }
});

// Expiry tracking is isolated from the product finder and uses localStorage only.
(() => {
  const STORAGE_KEY = "bioPlanetExpiryEntries";
  const ALERT_LEAD_DAYS = 10;
  const form = document.getElementById("expiryForm");
  if (!form) return;

  const entriesBody = document.getElementById("expiryEntries");
  const emptyState = document.getElementById("expiryEmptyState");
  const entryCount = document.getElementById("expiryEntryCount");
  const collectedFilterToggle = document.getElementById(
    "collectedFilterToggle",
  );
  const collectionToggle = document.getElementById("collectionToggle");
  const collectionPanel = document.getElementById("collectionPanel");
  const collectionEntries = document.getElementById("collectionEntries");
  const collectionEmptyState = document.getElementById("collectionEmptyState");
  const collectionHeading = document.getElementById("collectionHeading");
  const storageError = document.getElementById("expiryStorageError");
  const removeConfirmOverlay = document.getElementById("removeConfirmOverlay");
  const removeConfirmMessage = document.getElementById("removeConfirmMessage");
  let pendingRemoveId = null;
  const recentlyCollected = new Set();
  let showCollected = false;

  const labels = {
    en: {
      locale: "en-GB",
      finderTab: "Product Finder",
      finderSubtitle: "Product ID Finder",
      chooseApp: "Choose app",
      trackerTab: "Expiry Tracker",
      trackerSubtitle: "Expiry Date Tracker",
      trackerTitle: "Expiry Date Tracker",
      eyebrow: "Stock rotation",
      rowNumber: "Row Number",
      chooseRow: "Enter number",
      productName: "Product Name",
      noteDetails: "Details",
      productNamePlaceholder: "e.g. Organic Milk",
      productId: "Product ID",
      productIdPlaceholder: "e.g. 123456",
      expiryDate: "Expiry Date",
      expiryDatePlaceholder: "Choose a date",
      addProduct: "Add Product",
      trackedProducts: "Tracked products",
      trackedProductsHelp: "Alerts start 10 days before expiry",
      showCollected: "Show Collected",
      hideCollected: "Hide Collected",
      tableHeaders: [
        "Row",
        "Product Name",
        "Product ID",
        "Expiry Date",
        "Alert Date",
        "Status",
      ],
      typing: "Typing:",
      keyboardGenericTitle: "On-screen keyboard",
      keyboardTitle: (name) => `Enter ${name}`,
      searchField: "a product name or ID",
      bannerConnectedTitle: (n) => `Wi-Fi connected to “${n}”`,
      bannerConnectedMsg: (m) => `For security, Wi-Fi turns itself off after 15 min (${m} min left).`,
      bannerSendingTitle: "Sending backups…",
      bannerSendingMsg: (n) => `${n} backup${n > 1 ? "s" : ""} waiting · do not disconnect while sending`,
      bannerSentTitle: "Backups sent ✓",
      bannerSentMsg: (t) => `Wi-Fi turns off automatically in ${t}.`,
      bannerFailedTitle: "Could not send the backups",
      bannerFailedMsg: "The backups stay on the device and will go at the next connection.",
      bannerLimitTitle: (t) => `Wi-Fi turns off in ${t}`,
      bannerLimitMsg: "The 15-minute limit is almost reached. Stay connected only if needed.",
      bannerMaintTitle: "Maintenance in progress",
      bannerMaintMsg: "Someone is connected remotely: Wi-Fi stays on until the maintenance is over.",
      bannerDisconnect: "Disconnect Wi-Fi",
      bannerStay: "Stay connected",
      bannerStayMore: "Stay 15 min more",
      bannerRetry: "Try again",
      wifiAutoOffToast: "Wi-Fi turned off automatically (security)",
      wifi: "Wi-Fi",
      wifiStatusConnected: (n) => `Wi-Fi: connected to ${n}`,
      wifiStatusOff: "Wi-Fi: not connected",
      wifiStatusConnecting: "Wi-Fi: connecting…",
      wifiUnavailable: "Wi-Fi not available on this device",
      wifiNotConnected: "Not connected",
      wifiOfflineHint: "The kiosk works without Wi-Fi. Connect to send the backups.",
      wifiConnectedSub: (q) => `Connected · ${q} signal`,
      signalStrong: "strong",
      signalMedium: "medium",
      signalWeak: "weak",
      wifiDisconnect: "Disconnect",
      wifiOthers: "Other networks",
      wifiAvailable: "Available networks",
      wifiRefresh: "Refresh",
      wifiSearching: "Looking for networks…",
      wifiNone: "No network found. Tap “Refresh”.",
      wifiSaved: "Saved",
      wifiTech: "Technical info",
      wifiIp: "IP address",
      wifiName: "Name",
      wifiTechHint: "For maintenance only. This part stays closed and folds away when the panel closes.",
      wifiConnectTo: (n) => `Connect to “${n}”`,
      wifiPassword: "Wi-Fi password",
      wifiShowPassword: "Show password",
      wifiCancel: "Cancel",
      wifiConnect: "Connect",
      wifiRetry: "Try again",
      wifiConnecting: "Connecting…",
      wifiWrongPassword: "Wrong password. Check it and try again.",
      wifiTooShort: "The password needs at least 8 characters.",
      wifiFailed: "Could not connect. Try again later.",
      wifiConnectedToast: (n) => `Connected to “${n}” · sending backups`,
      wifiDisconnectedToast: "Wi-Fi disconnected",
      keySpace: "space",
      keyShift: "Shift",
      power: "Power",
      powerMains: "Running on mains power",
      powerBattery: (p) => `Battery ${p} %`,
      powerCharging: "charging",
      powerFull: "fully charged",
      powerOnBattery: "running on battery",
      powerLow: (p) => `Battery low (${p} %): plug in the charger`,
      powerUnder: "Power supply too weak: use the official Raspberry Pi power supply (5.1 V, 3 A)",
      powerUnderPast: "The power supply was too weak since start-up",
      rotateScreen: "Turn the screen upside down",
      rotatedTo: () => "Screen turned around",
      displaySize: "Display size",
      displaySmaller: "Smaller",
      displayBigger: "Bigger",
      displayReset: "Normal size (100 %)",
      close: "Close",
      openTextKeyboard: "Open custom keyboard for product name",
      openNumberKeyboard: "Open numeric keypad for product ID",
      keyboardCancel: "Close without saving",
      keyboardDone: "✓ Done",
      keyboardDoneLabel: "Done",
      keyboardLanguageLabel: "Change keyboard language",
      keyboardShiftLabel: "Toggle uppercase",
      keyboardBackspaceLabel: "Backspace",
      deleteKey: "DEL",
      space: "Space",
      rowPickerTitle: "Choose shelf row",
      rowPickerDone: "Done",
      rowPickerLabel: "Shelf row number",
      rowPickerSelected: "Selected row",
      calendarPrevious: "Previous month",
      calendarNext: "Next month",
      calendarCancel: "Cancel",
      weekdays: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
      toggle: (count) => `📋 View Today's Collection List (${count})`,
      heading: "Today's Collection List",
      closePanel: "Close",
      empty: "No products to collect.",
      collected: "✅ COLLECTED",
      collect: "🔴 COLLECT NOW",
      soon: "🟡 EXPIRING SOON",
      expired: "⚫ EXPIRED",
      ok: "🟢 OK",
      markCollected: "✅ Mark as Collected",
      markedCollected: "✅ Collected",
      remove: "🗑 Remove",
      removeLabel: (name) => `Remove ${name} from expiry tracker`,
      removeTitle: "Remove tracked product?",
      removePrompt: (name) =>
        `Remove ${name} from active tracking? A history record will be kept.`,
      cancel: "Cancel",
      confirmRemove: "🗑 Remove",
      fields: [
        "Row",
        "Product Name",
        "Product ID",
        "Expiry Date",
        "Days Remaining",
      ],
      days: (count) => `${count} day${count === 1 ? "" : "s"} remaining`,
      overdue: (count) => `${count} day${count === 1 ? "" : "s"} overdue`,
      items: (count) => `${count} ${count === 1 ? "item" : "items"}`,
      noEntries: "No expiry dates recorded.",
      noVisibleEntries: "No collected entries are currently shown.",
      storageError: "Expiry entries could not be saved in this browser.",
      serverSyncError:
        "Expiry entries are saved locally, but the server JSON file could not be updated.",
    },
    fr: {
      locale: "fr-BE",
      finderTab: "Recherche de produits",
      finderSubtitle: "Recherche d'ID produit",
      chooseApp: "Choisir une application",
      trackerTab: "Suivi des dates",
      trackerSubtitle: "Suivi des dates d'expiration",
      trackerTitle: "Suivi des dates d'expiration",
      eyebrow: "Rotation du stock",
      rowNumber: "Numéro de rangée",
      chooseRow: "Saisir le numéro",
      productName: "Nom du produit",
      noteDetails: "Détails",
      productNamePlaceholder: "ex. Lait bio",
      productId: "ID produit",
      productIdPlaceholder: "ex. 123456",
      expiryDate: "Date d'expiration",
      expiryDatePlaceholder: "Choisir une date",
      addProduct: "Ajouter le produit",
      trackedProducts: "Produits suivis",
      trackedProductsHelp: "Alertes 10 jours avant expiration",
      showCollected: "Afficher collectés",
      hideCollected: "Masquer collectés",
      tableHeaders: [
        "Rangée",
        "Nom du produit",
        "ID produit",
        "Expiration",
        "Date d'alerte",
        "Statut",
      ],
      typing: "Saisie:",
      keyboardGenericTitle: "Clavier virtuel",
      keyboardTitle: (name) => `Saisir ${name}`,
      searchField: "un nom ou un ID de produit",
      bannerConnectedTitle: (n) => `Wi-Fi connecté à « ${n} »`,
      bannerConnectedMsg: (m) => `Pour la sécurité, le Wi-Fi se coupe tout seul après 15 min (encore ${m} min).`,
      bannerSendingTitle: "Envoi des sauvegardes…",
      bannerSendingMsg: (n) => `${n} sauvegarde${n > 1 ? "s" : ""} en attente · ne pas déconnecter pendant l'envoi`,
      bannerSentTitle: "Sauvegardes envoyées ✓",
      bannerSentMsg: (t) => `Le Wi-Fi se coupe automatiquement dans ${t}.`,
      bannerFailedTitle: "Envoi des sauvegardes impossible",
      bannerFailedMsg: "Les sauvegardes restent sur l'appareil et partiront à la prochaine connexion.",
      bannerLimitTitle: (t) => `Le Wi-Fi se coupe dans ${t}`,
      bannerLimitMsg: "Limite de 15 min atteinte bientôt. Restez connecté seulement si c'est nécessaire.",
      bannerMaintTitle: "Maintenance en cours",
      bannerMaintMsg: "Quelqu'un est connecté à distance : le Wi-Fi reste allumé jusqu'à la fin de la maintenance.",
      bannerDisconnect: "Déconnecter le Wi-Fi",
      bannerStay: "Rester connecté",
      bannerStayMore: "Rester 15 min de plus",
      bannerRetry: "Réessayer",
      wifiAutoOffToast: "Wi-Fi coupé automatiquement (sécurité)",
      wifi: "Wi-Fi",
      wifiStatusConnected: (n) => `Wi-Fi : connecté à ${n}`,
      wifiStatusOff: "Wi-Fi : pas connecté",
      wifiStatusConnecting: "Wi-Fi : connexion…",
      wifiUnavailable: "Wi-Fi indisponible sur cet appareil",
      wifiNotConnected: "Pas connecté",
      wifiOfflineHint: "Le kiosque fonctionne sans Wi-Fi. Connectez-vous pour envoyer les sauvegardes.",
      wifiConnectedSub: (q) => `Connecté · signal ${q}`,
      signalStrong: "fort",
      signalMedium: "moyen",
      signalWeak: "faible",
      wifiDisconnect: "Déconnecter",
      wifiOthers: "Autres réseaux",
      wifiAvailable: "Réseaux disponibles",
      wifiRefresh: "Actualiser",
      wifiSearching: "Recherche des réseaux…",
      wifiNone: "Aucun réseau trouvé. Touchez « Actualiser ».",
      wifiSaved: "Enregistré",
      wifiTech: "Infos techniques",
      wifiIp: "Adresse IP",
      wifiName: "Nom",
      wifiTechHint: "Pour la maintenance uniquement. Cette partie reste fermée et se replie quand le panneau se ferme.",
      wifiConnectTo: (n) => `Se connecter à « ${n} »`,
      wifiPassword: "Mot de passe du Wi-Fi",
      wifiShowPassword: "Afficher le mot de passe",
      wifiCancel: "Annuler",
      wifiConnect: "Se connecter",
      wifiRetry: "Réessayer",
      wifiConnecting: "Connexion…",
      wifiWrongPassword: "Mot de passe incorrect. Vérifiez-le et réessayez.",
      wifiTooShort: "Le mot de passe doit contenir au moins 8 caractères.",
      wifiFailed: "Connexion impossible. Réessayez plus tard.",
      wifiConnectedToast: (n) => `Connecté à « ${n} » · sauvegardes en cours d'envoi`,
      wifiDisconnectedToast: "Wi-Fi déconnecté",
      keySpace: "espace",
      keyShift: "Maj",
      power: "Alimentation",
      powerMains: "Branché sur secteur",
      powerBattery: (p) => `Batterie ${p} %`,
      powerCharging: "en charge",
      powerFull: "chargée",
      powerOnBattery: "sur batterie",
      powerLow: (p) => `Batterie faible (${p} %) : branchez le chargeur`,
      powerUnder: "Alimentation trop faible : utilisez l'alimentation officielle Raspberry Pi (5,1 V, 3 A)",
      powerUnderPast: "L'alimentation a été trop faible depuis le démarrage",
      rotateScreen: "Retourner l'écran",
      rotatedTo: () => "Écran retourné",
      displaySize: "Taille de l'affichage",
      displaySmaller: "Plus petit",
      displayBigger: "Plus grand",
      displayReset: "Taille normale (100 %)",
      close: "Fermer",
      openTextKeyboard: "Ouvrir le clavier virtuel pour le nom du produit",
      openNumberKeyboard: "Ouvrir le pavé numérique pour l'ID produit",
      keyboardCancel: "Fermer sans enregistrer",
      keyboardDone: "✓ Terminé",
      keyboardDoneLabel: "Terminé",
      keyboardLanguageLabel: "Changer la langue du clavier",
      keyboardShiftLabel: "Basculer en majuscules",
      keyboardBackspaceLabel: "Retour arrière",
      deleteKey: "SUPPR",
      space: "Espace",
      rowPickerTitle: "Choisir une rangée",
      rowPickerDone: "Terminé",
      rowPickerLabel: "Numéro de rangée",
      rowPickerSelected: "Rangée sélectionnée",
      calendarPrevious: "Mois précédent",
      calendarNext: "Mois suivant",
      calendarCancel: "Annuler",
      weekdays: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
      toggle: (count) => `📋 Liste de collecte du jour (${count})`,
      heading: "Liste de collecte du jour",
      closePanel: "Fermer",
      empty: "Aucun produit à collecter.",
      collected: "✅ COLLECTÉ",
      collect: "🔴 COLLECTER MAINTENANT",
      soon: "🟡 EXPIRE BIENTÔT",
      expired: "⚫ EXPIRÉ",
      ok: "🟢 OK",
      markCollected: "✅ Marquer comme collecté",
      markedCollected: "✅ Collecté",
      remove: "🗑 Retirer",
      removeLabel: (name) => `Retirer ${name} du suivi des dates`,
      removeTitle: "Retirer le produit suivi ?",
      removePrompt: (name) =>
        `Retirer ${name} du suivi actif ? Une trace sera conservée.`,
      cancel: "Annuler",
      confirmRemove: "🗑 Retirer",
      fields: [
        "Rangée",
        "Nom du produit",
        "ID produit",
        "Date d'expiration",
        "Jours restants",
      ],
      days: (count) =>
        `${count} jour${count === 1 ? "" : "s"} restant${count === 1 ? "" : "s"}`,
      overdue: (count) => `En retard de ${count} jour${count === 1 ? "" : "s"}`,
      items: (count) => `${count} article${count === 1 ? "" : "s"}`,
      noEntries: "Aucune date d'expiration enregistrée.",
      noVisibleEntries: "Aucun produit collecté n'est affiché.",
      storageError: "Impossible d'enregistrer les dates dans ce navigateur.",
      serverSyncError:
        "Les dates sont enregistrées localement, mais le fichier JSON du serveur n'a pas pu être mis à jour.",
    },
    nl: {
      locale: "nl-BE",
      finderTab: "Productzoeker",
      finderSubtitle: "Product-ID zoeken",
      chooseApp: "App kiezen",
      trackerTab: "Vervaldatumtracker",
      trackerSubtitle: "Vervaldatums bijhouden",
      trackerTitle: "Vervaldatums bijhouden",
      eyebrow: "Voorraadrotatie",
      rowNumber: "Rijnummer",
      chooseRow: "Nummer invoeren",
      productName: "Productnaam",
      noteDetails: "Details",
      productNamePlaceholder: "bijv. Biologische melk",
      productId: "Product-ID",
      productIdPlaceholder: "bijv. 123456",
      expiryDate: "Vervaldatum",
      expiryDatePlaceholder: "Kies een datum",
      addProduct: "Product toevoegen",
      trackedProducts: "Gevolgde producten",
      trackedProductsHelp: "Meldingen 10 dagen voor vervaldatum",
      showCollected: "Toon verzamelde",
      hideCollected: "Verberg verzamelde",
      tableHeaders: [
        "Rij",
        "Productnaam",
        "Product-ID",
        "Vervaldatum",
        "Meldingsdatum",
        "Status",
      ],
      typing: "Typen:",
      keyboardGenericTitle: "Schermtoetsenbord",
      keyboardTitle: (name) => `${name} invoeren`,
      searchField: "een productnaam of ID",
      bannerConnectedTitle: (n) => `Wifi verbonden met „${n}”`,
      bannerConnectedMsg: (m) => `Voor de veiligheid gaat de wifi na 15 min vanzelf uit (nog ${m} min).`,
      bannerSendingTitle: "Back-ups versturen…",
      bannerSendingMsg: (n) => `${n} back-up${n > 1 ? "s" : ""} in de wachtrij · niet verbreken tijdens het versturen`,
      bannerSentTitle: "Back-ups verstuurd ✓",
      bannerSentMsg: (t) => `De wifi gaat automatisch uit over ${t}.`,
      bannerFailedTitle: "Back-ups versturen mislukt",
      bannerFailedMsg: "De back-ups blijven op het toestel en gaan mee bij de volgende verbinding.",
      bannerLimitTitle: (t) => `De wifi gaat uit over ${t}`,
      bannerLimitMsg: "De limiet van 15 min is bijna bereikt. Blijf alleen verbonden als het nodig is.",
      bannerMaintTitle: "Onderhoud bezig",
      bannerMaintMsg: "Iemand is op afstand verbonden: de wifi blijft aan tot het onderhoud klaar is.",
      bannerDisconnect: "Wifi verbreken",
      bannerStay: "Verbonden blijven",
      bannerStayMore: "Nog 15 min blijven",
      bannerRetry: "Opnieuw",
      wifiAutoOffToast: "Wifi automatisch uitgeschakeld (veiligheid)",
      wifi: "Wifi",
      wifiStatusConnected: (n) => `Wifi: verbonden met ${n}`,
      wifiStatusOff: "Wifi: niet verbonden",
      wifiStatusConnecting: "Wifi: verbinden…",
      wifiUnavailable: "Wifi niet beschikbaar op dit toestel",
      wifiNotConnected: "Niet verbonden",
      wifiOfflineHint: "De kiosk werkt zonder wifi. Maak verbinding om de back-ups te versturen.",
      wifiConnectedSub: (q) => `Verbonden · ${q} signaal`,
      signalStrong: "sterk",
      signalMedium: "gemiddeld",
      signalWeak: "zwak",
      wifiDisconnect: "Verbreken",
      wifiOthers: "Andere netwerken",
      wifiAvailable: "Beschikbare netwerken",
      wifiRefresh: "Vernieuwen",
      wifiSearching: "Netwerken zoeken…",
      wifiNone: "Geen netwerk gevonden. Tik op „Vernieuwen”.",
      wifiSaved: "Opgeslagen",
      wifiTech: "Technische info",
      wifiIp: "IP-adres",
      wifiName: "Naam",
      wifiTechHint: "Alleen voor onderhoud. Dit deel blijft dicht en klapt in wanneer het venster sluit.",
      wifiConnectTo: (n) => `Verbinden met „${n}”`,
      wifiPassword: "Wifi-wachtwoord",
      wifiShowPassword: "Wachtwoord tonen",
      wifiCancel: "Annuleren",
      wifiConnect: "Verbinden",
      wifiRetry: "Opnieuw",
      wifiConnecting: "Verbinden…",
      wifiWrongPassword: "Onjuist wachtwoord. Controleer het en probeer opnieuw.",
      wifiTooShort: "Het wachtwoord moet minstens 8 tekens hebben.",
      wifiFailed: "Verbinden mislukt. Probeer later opnieuw.",
      wifiConnectedToast: (n) => `Verbonden met „${n}” · back-ups worden verstuurd`,
      wifiDisconnectedToast: "Wifi verbroken",
      keySpace: "spatie",
      keyShift: "Shift",
      power: "Voeding",
      powerMains: "Op netstroom",
      powerBattery: (p) => `Batterij ${p} %`,
      powerCharging: "wordt opgeladen",
      powerFull: "volledig opgeladen",
      powerOnBattery: "op batterij",
      powerLow: (p) => `Batterij bijna leeg (${p} %): sluit de lader aan`,
      powerUnder: "Voeding te zwak: gebruik de officiële Raspberry Pi-voeding (5,1 V, 3 A)",
      powerUnderPast: "De voeding was te zwak sinds het opstarten",
      rotateScreen: "Scherm omdraaien",
      rotatedTo: () => "Scherm omgedraaid",
      displaySize: "Weergavegrootte",
      displaySmaller: "Kleiner",
      displayBigger: "Groter",
      displayReset: "Normale grootte (100 %)",
      close: "Sluiten",
      openTextKeyboard: "Aangepast toetsenbord voor productnaam openen",
      openNumberKeyboard: "Numeriek toetsenblok voor product-ID openen",
      keyboardCancel: "Sluiten zonder opslaan",
      keyboardDone: "✓ Gereed",
      keyboardDoneLabel: "Gereed",
      keyboardLanguageLabel: "Toetsenbordtaal wijzigen",
      keyboardShiftLabel: "Hoofdletters wisselen",
      keyboardBackspaceLabel: "Backspace",
      deleteKey: "WIS",
      space: "Spatie",
      rowPickerTitle: "Kies een voorraadrij",
      rowPickerDone: "Gereed",
      rowPickerLabel: "Voorraadrij",
      rowPickerSelected: "Geselecteerde rij",
      calendarPrevious: "Vorige maand",
      calendarNext: "Volgende maand",
      calendarCancel: "Annuleren",
      weekdays: ["Ma", "Di", "Wo", "Do", "Vr", "Za", "Zo"],
      toggle: (count) => `📋 Lijst van vandaag (${count})`,
      heading: "Lijst van vandaag",
      closePanel: "Sluiten",
      empty: "Geen producten om te verzamelen.",
      collected: "✅ VERZAMELD",
      collect: "🔴 NU VERZAMELEN",
      soon: "🟡 VERLOOPT BINNENKORT",
      expired: "⚫ VERLOPEN",
      ok: "🟢 OK",
      markCollected: "✅ Markeren als verzameld",
      markedCollected: "✅ Verzameld",
      remove: "🗑 Verwijderen",
      removeLabel: (name) => `${name} uit de vervaldatumtracker verwijderen`,
      removeTitle: "Gevolgd product verwijderen?",
      removePrompt: (name) =>
        `${name} uit de actieve lijst verwijderen? De geschiedenis blijft bewaard.`,
      cancel: "Annuleren",
      confirmRemove: "🗑 Verwijderen",
      fields: [
        "Rij",
        "Productnaam",
        "Product-ID",
        "Vervaldatum",
        "Dagen resterend",
      ],
      days: (count) => `${count} dag${count === 1 ? "" : "en"} resterend`,
      overdue: (count) => `${count} dag${count === 1 ? "" : "en"} verlopen`,
      items: (count) => `${count} artikelen`,
      noEntries: "Geen vervaldatums geregistreerd.",
      noVisibleEntries:
        "Er worden momenteel geen verzamelde producten getoond.",
      storageError:
        "Vervaldatums konden niet in deze browser worden opgeslagen.",
      serverSyncError:
        "Vervaldatums zijn lokaal opgeslagen, maar het JSON-serverbestand kon niet worden bijgewerkt.",
    },
  };

  // Redesign wording: one word per idea (collecter / supprimer du suivi), no emoji in labels.
  Object.assign(labels.fr, {
    heading: "À collecter aujourd'hui",
    empty: "Rien à collecter aujourd'hui. Les produits apparaissent ici moins de 3 jours avant leur date d'expiration.",
    collected: "Collecté", collect: "À collecter", soon: "Expire bientôt", expired: "Expiré", ok: "OK",
    markCollected: "Marquer collecté", markedCollected: "Collecté",
    remove: "Supprimer", removeLabel: (name) => `Supprimer ${name} du suivi`,
    removeTitle: "Supprimer du suivi ?",
    removePrompt: (name) => `Supprimer « ${name} » du suivi ? L'historique est conservé.`,
    cancel: "Garder", confirmRemove: "Supprimer",
    showCollected: "Voir les collectés", hideCollected: "Masquer les collectés",
    trackedProducts: "Tous les produits suivis", addProduct: "Ajouter au suivi", trackerTitle: "Suivi des dates",
    rowNumber: "Rangée",
    tiles: ["À collecter", "Expire bientôt", "OK", "Collectés"],
    tileHints: ["moins de 3 jours", "10 jours ou moins", "plus de 10 jours", ""],
    period: "Période", from: "Du", to: "Au", clear: "Effacer",
    inPeriod: (n) => `${n} produit${n === 1 ? "" : "s"} dans la période`,
    collectAll: (n) => `Marquer ${n} collecté${n === 1 ? "" : "s"}`,
    collectedMany: (n) => `${n} produit${n === 1 ? "" : "s"} marqué${n === 1 ? "" : "s"} collecté${n === 1 ? "" : "s"}`,
    trackedProductsHelp: "Expire bientôt : 10 jours ou moins · À collecter : moins de 3 jours",
    rowShort: "Rangée", expiresOn: (d) => `expire le ${d}`, collectedToast: (n) => `${n} marqué collecté`, undo: "Annuler",
  });
  Object.assign(labels.en, {
    heading: "To collect today",
    empty: "Nothing to collect today. Products appear here less than 3 days before they expire.",
    collected: "Collected", collect: "Collect", soon: "Expiring soon", expired: "Expired", ok: "OK",
    markCollected: "Mark collected", markedCollected: "Collected", remove: "Delete", confirmRemove: "Delete", cancel: "Keep",
    removeTitle: "Delete from tracker?", showCollected: "Show collected", hideCollected: "Hide collected",
    trackedProducts: "All tracked products", addProduct: "Add to tracker", trackerTitle: "Expiry tracker", rowNumber: "Row",
    tiles: ["To collect", "Expiring soon", "OK", "Collected"],
    tileHints: ["under 3 days", "10 days or less", "over 10 days", ""],
    period: "Period", from: "From", to: "To", clear: "Clear",
    inPeriod: (n) => `${n} product${n === 1 ? "" : "s"} in this period`,
    collectAll: (n) => `Mark ${n} collected`,
    collectedMany: (n) => `${n} product${n === 1 ? "" : "s"} marked collected`,
    trackedProductsHelp: "Expiring soon: 10 days or less · To collect: under 3 days",
    rowShort: "Row", expiresOn: (d) => `expires ${d}`, collectedToast: (n) => `${n} marked collected`, undo: "Undo",
  });
  Object.assign(labels.nl, {
    heading: "Vandaag te verzamelen",
    empty: "Vandaag niets te verzamelen. Producten verschijnen hier minder dan 3 dagen voor de vervaldatum.",
    collected: "Verzameld", collect: "Verzamelen", soon: "Verloopt binnenkort", expired: "Verlopen", ok: "OK",
    markCollected: "Markeer verzameld", markedCollected: "Verzameld", remove: "Verwijderen", confirmRemove: "Verwijderen", cancel: "Behouden",
    showCollected: "Toon verzamelde", hideCollected: "Verberg verzamelde",
    trackedProducts: "Alle gevolgde producten", addProduct: "Toevoegen", trackerTitle: "Vervaldatums", rowNumber: "Rij",
    tiles: ["Te verzamelen", "Verloopt binnenkort", "OK", "Verzameld"],
    tileHints: ["minder dan 3 dagen", "10 dagen of minder", "meer dan 10 dagen", ""],
    period: "Periode", from: "Van", to: "Tot", clear: "Wissen",
    inPeriod: (n) => `${n} product${n === 1 ? "" : "en"} in deze periode`,
    collectAll: (n) => `${n} markeren als verzameld`,
    collectedMany: (n) => `${n} product${n === 1 ? "" : "en"} gemarkeerd als verzameld`,
    trackedProductsHelp: "Verloopt binnenkort: 10 dagen of minder · Te verzamelen: minder dan 3 dagen",
    rowShort: "Rij", expiresOn: (d) => `vervalt ${d}`, collectedToast: (n) => `${n} gemarkeerd als verzameld`, undo: "Ongedaan maken",
  });

  function formatShortDate(key) {
    const [y, m, d] = key.split("-").map(Number);
    return new Intl.DateTimeFormat(currentLocale(), { day: "numeric", month: "short" }).format(new Date(y, m - 1, d));
  }

  // Status rules (set by the store owner, Nov 2026):
  //   À collecter   = not collected and expiring in less than 3 days (expired included)
  //   Expire bientôt = not collected and expiring in 10 days or less
  const COLLECT_DAYS = 3;
  const SOON_DAYS = 10;
  function entryStatus(entry, today) {
    if (entry.collected) return "collected";
    const days = daysBetween(today, entry.expiryDate);
    if (days < 0) return "expired";
    if (days < COLLECT_DAYS) return "collect";
    if (days <= SOON_DAYS) return "soon";
    return "ok";
  }
  const isToCollect = (entry, today) => !entry.collected && daysBetween(today, entry.expiryDate) < COLLECT_DAYS;

  const filterFrom = document.getElementById("filterFrom");
  const filterTo = document.getElementById("filterTo");
  const filterClear = document.getElementById("filterClear");
  const filterSummary = document.getElementById("filterSummary");
  const collectRange = document.getElementById("collectRange");
  const inRange = (entry) =>
    (!filterFrom.value || entry.expiryDate >= filterFrom.value) &&
    (!filterTo.value || entry.expiryDate <= filterTo.value);

  function renderSummary(today) {
    const box = document.getElementById("expirySummary");
    if (!box) return;
    const active = entries.filter((e) => !e.removed);
    const open = active.filter((e) => !e.collected);
    const due = open.filter((e) => daysBetween(today, e.expiryDate) < COLLECT_DAYS).length;
    const soon = open.filter((e) => daysBetween(today, e.expiryDate) <= SOON_DAYS).length;
    const ok = open.filter((e) => daysBetween(today, e.expiryDate) > SOON_DAYS).length;
    const done = active.length - open.length;
    const names = translate("tiles");
    const hints = translate("tileHints");
    box.replaceChildren();
    [[due, "collect"], [soon, "soon"], [ok, "ok"], [done, "collected"]].forEach(([n, kind], i) => {
      const tile = document.createElement("div");
      tile.className = `summary-tile ${kind}`;
      appendTextElement(tile, "strong", "", String(n));
      appendTextElement(tile, "span", "", names[i]);
      if (hints[i]) appendTextElement(tile, "small", "", hints[i]);
      box.append(tile);
    });
  }

  function currentLanguage() {
    return document.querySelector(".lang-btn.active")?.dataset.lang || "en";
  }

  function translate(key, ...args) {
    const value = labels[currentLanguage()]?.[key] ?? labels.en[key] ?? key;
    return typeof value === "function" ? value(...args) : value;
  }

  function currentLocale() {
    return translate("locale");
  }

  window.translateTracker = translate;

  function translateTrackerUi() {
    const setText = (selector, key) => {
      const element = document.querySelector(selector);
      if (element) element.textContent = translate(key);
    };
    const setAttribute = (selector, attribute, key) => {
      const element = document.querySelector(selector);
      if (element) element.setAttribute(attribute, translate(key));
    };

    setText(
      "#shopSubtitle",
      document.getElementById("expiryPanel").hidden
        ? "finderSubtitle"
        : "trackerSubtitle",
    );
    document.documentElement.lang = currentLocale();
    setAttribute(".app-switcher", "aria-label", "chooseApp");
    setText("#finderTabLabel", "finderTab");
    setText("#expiryTabLabel", "trackerTab");
    setText("#expiryEyebrow", "eyebrow");
    setText("#expiryTitle", "trackerTitle");
    setText("#expiryRowLabel", "rowNumber");
    setText("#rowPickerHint", "chooseRow");
    setText("#expiryProductNameLabel", "productName");
    setText("#expiryProductIdLabel", "productId");
    setText("#expiryDateLabel", "expiryDate");
    setText("#expirySaveButton", "addProduct");
    setText("#trackedProductsHeading", "trackedProducts");
    setText("#trackedProductsHelp", "trackedProductsHelp");
    setText(
      "#collectedFilterToggle",
      showCollected ? "hideCollected" : "showCollected",
    );
    document
      .getElementById("collectedFilterToggle")
      .setAttribute("aria-pressed", String(showCollected));
    [
      "#expiryHeaderRow",
      "#expiryHeaderName",
      "#expiryHeaderId",
      "#expiryHeaderDate",
      "#expiryHeaderAlert",
      "#expiryHeaderStatus",
    ].forEach((selector, index) => {
      const element = document.querySelector(selector);
      if (element) element.textContent = translate("tableHeaders")[index];
    });
    setText(
      "#expiryEmptyState",
      entries.some((entry) => entry.removed === false)
        ? "noVisibleEntries"
        : "noEntries",
    );
    document.getElementById("expiryProductName").placeholder = translate(
      "productNamePlaceholder",
    );
    document.getElementById("expiryProductId").placeholder = translate(
      "productIdPlaceholder",
    );
    document.getElementById("expiryDate").placeholder = translate(
      "expiryDatePlaceholder",
    );
    setAttribute("#expiryDate", "aria-label", "expiryDate");
    setAttribute("#rowPickerTrigger", "title", "chooseRow");
    setAttribute(
      '[data-keyboard-target="expiryProductName"]',
      "aria-label",
      "openTextKeyboard",
    );
    setAttribute(
      '[data-keyboard-target="expiryProductName"]',
      "title",
      "openTextKeyboard",
    );
    setAttribute(
      '[data-keyboard-target="expiryProductId"]',
      "aria-label",
      "openNumberKeyboard",
    );
    setAttribute(
      '[data-keyboard-target="expiryProductId"]',
      "title",
      "openNumberKeyboard",
    );
    setText("#keyboardTypingLabel", "typing");
    const keyboardTitleElement = document.getElementById("keyboardTitle");
    const keyboardFieldKey =
      keyboardTitleElement.dataset.fieldId === "expiryProductName"
        ? "productName"
        : "productId";
    keyboardTitleElement.textContent =
      !document.getElementById("touchKeyboard").hidden &&
      keyboardTitleElement.dataset.fieldId
        ? translate("keyboardTitle", translate(keyboardFieldKey))
        : translate("keyboardGenericTitle");
    setAttribute("#touchKeyboardCancel", "aria-label", "keyboardCancel");
    setText("#touchKeyboardDone", "keyboardDone");
    setAttribute("#touchKeyboardDone", "aria-label", "keyboardDoneLabel");
    setAttribute("#keyboardLanguage", "aria-label", "keyboardLanguageLabel");
    setText("#rowPickerTitle", "rowPickerTitle");
    setAttribute("#rowPickerClose", "aria-label", "rowPickerDone");
    setAttribute("#rowWheel", "aria-label", "rowPickerLabel");
    setAttribute("#rowPickerTrigger", "aria-label", "chooseRow");
    setText("#rowPickerSelectedLabel", "rowPickerSelected");
    setAttribute('[data-calendar-move="-1"]', "aria-label", "calendarPrevious");
    setAttribute('[data-calendar-move="1"]', "aria-label", "calendarNext");
    setText("#calendarCancelButton", "calendarCancel");
    translate("weekdays").forEach((weekday, index) => {
      const dayIndex = String((index + 1) % 7);
      const weekdayElement = document.querySelector(
        `[data-weekday="${dayIndex}"]`,
      );
      if (weekdayElement) weekdayElement.textContent = weekday;
    });
    setText("#collectionEmptyState", "empty");
    document.getElementById("expiryEntryCount").textContent = translate(
      "items",
      entries.filter((entry) => entry.removed === false).length,
    );
    setText("#removeConfirmTitle", "removeTitle");
    setText("#cancelRemove", "cancel");
    setText("#confirmRemove", "confirmRemove");
    const pendingEntry = entries.find((entry) => entry.id === pendingRemoveId);
    if (pendingEntry)
      removeConfirmMessage.textContent = translate(
        "removePrompt",
        pendingEntry.productName,
      );
    if (!storageError.hidden)
      storageError.textContent = translate(
        storageError.dataset.messageKey || "storageError",
      );
  }

  function todayKey() {
    const today = new Date();
    const year = today.getFullYear();
    const month = String(today.getMonth() + 1).padStart(2, "0");
    const day = String(today.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function shiftDate(dateString, days) {
    const [year, month, day] = dateString.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day + days));
    return date.toISOString().slice(0, 10);
  }

  function daysBetween(fromDate, toDate) {
    const [fromYear, fromMonth, fromDay] = fromDate.split("-").map(Number);
    const [toYear, toMonth, toDay] = toDate.split("-").map(Number);
    const from = Date.UTC(fromYear, fromMonth - 1, fromDay);
    const to = Date.UTC(toYear, toMonth - 1, toDay);
    return Math.round((to - from) / 86400000);
  }

  function normalizeEntries(saved) {
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (entry) =>
          entry &&
          typeof entry.id === "string" &&
          typeof entry.rowNumber === "string" &&
          typeof entry.productName === "string" &&
          typeof entry.productId === "string" &&
          /^\d{4}-\d{2}-\d{2}$/.test(entry.expiryDate) &&
          /^\d{4}-\d{2}-\d{2}$/.test(entry.alertDate),
      )
      .map((entry) => ({
        ...entry,
        collected: entry.collected === true,
        removed: entry.removed === true,
        updatedAt: typeof entry.updatedAt === "string" ? entry.updatedAt : "",
      }));
  }

  function loadEntries() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
      const normalized = normalizeEntries(saved);
      if (
        normalized.some(
          (entry, index) =>
            typeof saved[index]?.collected !== "boolean" ||
            typeof saved[index]?.removed !== "boolean",
        )
      ) {
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
        } catch (error) {
          // Keep valid in-memory entries if the browser cache is unavailable.
        }
      }
      return normalized;
    } catch (error) {
      return [];
    }
  }

  let entries = loadEntries();
  let serverSyncQueue = Promise.resolve();
  let serverSyncFailed = false;

  function mergeEntrySets(serverEntries, localEntries) {
    const merged = new Map(serverEntries.map((entry) => [entry.id, entry]));
    localEntries.forEach((localEntry) => {
      const serverEntry = merged.get(localEntry.id);
      const localTimestamp = Date.parse(localEntry.updatedAt) || 0;
      const serverTimestamp = Date.parse(serverEntry?.updatedAt) || 0;
      if (!serverEntry || localTimestamp > serverTimestamp) {
        merged.set(localEntry.id, localEntry);
      }
    });
    return [...merged.values()];
  }

  function syncEntriesToServer(snapshot) {
    const body = JSON.stringify({ entries: snapshot });
    serverSyncQueue = serverSyncQueue
      .catch(() => {})
      .then(async () => {
        const response = await fetch("expiry_storage.php", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          cache: "no-store",
          body,
        });
        const result = await response.json();
        if (!response.ok || !result.success) {
          throw new Error("Server JSON write failed");
        }
        serverSyncFailed = false;
        storageError.hidden = true;
      })
      .catch(() => {
        serverSyncFailed = true;
        showStorageError("serverSyncError");
      });
    return serverSyncQueue;
  }

  async function loadServerEntries() {
    try {
      const response = await fetch("expiry_storage.php", { cache: "no-store" });
      const result = await response.json();
      if (!response.ok || !result.success || !Array.isArray(result.entries)) {
        throw new Error("Server JSON read failed");
      }

      if (!result.exists) {
        if (entries.length > 0) syncEntriesToServer(entries);
        return;
      }

      const serverEntries = normalizeEntries(result.entries);
      const mergedEntries = mergeEntrySets(serverEntries, entries);
      const localIsNewer =
        JSON.stringify(mergedEntries) !== JSON.stringify(serverEntries);
      entries = mergedEntries;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(entries));
      } catch (error) {
        showStorageError("storageError");
      }
      renderEntries();
      if (localIsNewer) syncEntriesToServer(entries);
    } catch (error) {
      serverSyncFailed = true;
      showStorageError("serverSyncError");
      renderEntries();
    }
  }

  function saveEntries() {
    try {
      const updatedAt = new Date().toISOString();
      const updatedEntries = entries.map((entry) => ({ ...entry, updatedAt }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(updatedEntries));
      entries = updatedEntries;
      storageError.hidden = true;
      syncEntriesToServer(updatedEntries);
      return true;
    } catch (error) {
      showStorageError("storageError");
      return false;
    }
  }

  function appendTextElement(parent, tagName, className, text) {
    const element = document.createElement(tagName);
    if (className) element.className = className;
    element.textContent = text;
    parent.append(element);
    return element;
  }

  function showStorageError(messageKey = "storageError") {
    storageError.hidden = false;
    storageError.dataset.messageKey = messageKey;
    storageError.textContent = translate(messageKey);
  }

  function dueEntriesFor(today) {
    return entries
      .filter(
        (entry) =>
          entry.removed === false && isToCollect(entry, today),
      )
      .sort((first, second) =>
        first.expiryDate.localeCompare(second.expiryDate),
      );
  }

  function renderCollectionList(today) {
    const activeDue = dueEntriesFor(today);
    const visibleDue = [...activeDue];
    recentlyCollected.forEach((id) => {
      const entry = entries.find((candidate) => candidate.id === id);
      if (
        entry &&
        entry.collected === true &&
        entry.removed === false &&
        daysBetween(today, entry.expiryDate) < COLLECT_DAYS
      ) {
        visibleDue.push(entry);
      }
    });

    collectionToggle.textContent = translate("toggle", activeDue.length);
    collectionToggle.disabled = activeDue.length === 0;
    collectionHeading.textContent = translate("heading");
    document.getElementById("closeCollectionPanel").textContent =
      translate("closePanel");
    document
      .getElementById("closeCollectionPanel")
      .setAttribute("aria-label", translate("closePanel"));
    collectionEmptyState.textContent = translate("empty");
    collectionEmptyState.hidden = visibleDue.length > 0;
    collectionPanel.hidden = false;
    collectionHeading.dataset.count = String(activeDue.length);

    collectionEntries.replaceChildren();
    const headers = translate("fields");
    visibleDue.forEach((entry) => {
      const isDone = entry.collected === true;
      const days = daysBetween(today, entry.expiryDate);
      const item = document.createElement("article");
      item.className = `collection-item${isDone ? " collected-done" : ""}`;
      item.dataset.entryId = entry.id;

      const shelf = document.createElement("div");
      shelf.className = "collection-shelf";
      appendTextElement(shelf, "span", "", translate("rowShort"));
      appendTextElement(shelf, "strong", "", entry.rowNumber);
      item.append(shelf);

      const details = document.createElement("div");
      details.className = "collection-item-details";
      appendTextElement(details, "strong", "collection-name", entry.productName);
      appendTextElement(
        details,
        "span",
        "collection-meta",
        `ID ${entry.productId} · ${translate("expiresOn", formatShortDate(entry.expiryDate))} · ${
          days < 0 ? translate("overdue", Math.abs(days)) : translate("days", days)
        }`,
      );
      item.append(details);
      const status = days < 0 ? "expired" : "collect";
      appendTextElement(item, "span", `expiry-status ${status}`, translate(status));

      if (isDone) {
        appendTextElement(
          item,
          "span",
          "collection-done-badge",
          translate("markedCollected"),
        );
      } else {
        const collectButton = appendTextElement(
          item,
          "button",
          "mark-collected-btn",
          translate("markCollected"),
        );
        collectButton.type = "button";
        collectButton.dataset.collectId = entry.id;
      }
      collectionEntries.append(item);
    });
  }

  function renderEntries() {
    const today = todayKey();
    const visibleEntries = entries.filter((entry) => entry.removed === false);
    const displayedEntries = visibleEntries.filter(
      (entry) => (showCollected || entry.collected === false) && inRange(entry),
    );
    renderFilter(visibleEntries);
    translateTrackerUi();
    entriesBody.replaceChildren();
    entryCount.textContent = translate("items", visibleEntries.length);
    emptyState.textContent =
      visibleEntries.length > 0
        ? translate("noVisibleEntries")
        : translate("noEntries");
    emptyState.hidden = displayedEntries.length > 0;
    collectedFilterToggle.hidden = !visibleEntries.some(
      (entry) => entry.collected === true,
    );

    let previousMonth = "";
    displayedEntries
      .slice()
      .sort((first, second) =>
        first.expiryDate.localeCompare(second.expiryDate),
      )
      .forEach((entry) => {
        const monthKey = entry.expiryDate.slice(0, 7);
        if (monthKey !== previousMonth) {
          const [year, month] = monthKey.split("-").map(Number);
          const monthHeading = new Intl.DateTimeFormat(currentLocale(), {
            month: "long",
            year: "numeric",
          }).format(new Date(year, month - 1, 1));
          const groupRow = document.createElement("tr");
          groupRow.className = "expiry-month-group";
          const groupCell = document.createElement("th");
          groupCell.colSpan = 6;
          groupCell.scope = "rowgroup";
          groupCell.textContent = monthHeading;
          groupRow.append(groupCell);
          entriesBody.append(groupRow);
          previousMonth = monthKey;
        }
        const statusClass = entryStatus(entry, today);
        const row = document.createElement("tr");
        [
          entry.rowNumber,
          entry.productName,
          entry.productId,
          entry.expiryDate,
          entry.alertDate,
        ].forEach((value) => {
          appendTextElement(row, "td", "", value);
        });

        const statusCell = document.createElement("td");
        const statusText = translate(statusClass);
        appendTextElement(
          statusCell,
          "span",
          `expiry-status ${statusClass}`,
          statusText,
        );

        if (!entry.collected) {
          const rowCollect = appendTextElement(statusCell, "button", "expiry-collect-btn", translate("markCollected"));
          rowCollect.type = "button";
          rowCollect.dataset.collectId = entry.id;
          rowCollect.setAttribute("aria-label", `${translate("markCollected")} : ${entry.productName}`);
        }
        const removeButton = appendTextElement(
          statusCell,
          "button",
          "expiry-remove-btn",
          translate("remove"),
        );
        removeButton.type = "button";
        removeButton.dataset.removeId = entry.id;
        removeButton.setAttribute(
          "aria-label",
          translate("removeLabel", entry.productName),
        );
        row.append(statusCell);
        entriesBody.append(row);
      });

    renderCollectionList(today);
    renderSummary(today);
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const formData = new FormData(form);
    const rowNumber = String(formData.get("rowNumber")).trim();
    const productName = String(formData.get("productName")).trim();
    const productId = String(formData.get("productId")).trim();
    const expiryDate = String(formData.get("expiryDate"));
    if (
      !/^\d+$/.test(rowNumber) ||
      Number(rowNumber) < 1 ||
      !productName ||
      !productId ||
      !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)
    )
      return;

    const id =
      window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    entries.push({
      id,
      rowNumber,
      productName,
      productId,
      expiryDate,
      alertDate: shiftDate(expiryDate, -ALERT_LEAD_DAYS),
      collected: false,
      removed: false,
    });

    if (saveEntries()) {
      form.reset();
      renderEntries();
      document.getElementById("expiryRow").focus();
    } else {
      entries = entries.filter((entry) => entry.id !== id);
    }
  });

  entriesBody.addEventListener("click", (event) => {
    const removeButton = event.target.closest("button[data-remove-id]");
    if (!removeButton) return;
    const entry = entries.find(
      (candidate) => candidate.id === removeButton.dataset.removeId,
    );
    if (!entry) return;
    pendingRemoveId = entry.id;
    document.getElementById("removeConfirmTitle").textContent =
      translate("removeTitle");
    removeConfirmMessage.textContent = translate(
      "removePrompt",
      entry.productName,
    );
    document.getElementById("cancelRemove").textContent = translate("cancel");
    document.getElementById("confirmRemove").textContent =
      translate("confirmRemove");
    removeConfirmOverlay.hidden = false;
    document.getElementById("confirmRemove").focus();
  });

  function closeRemoveConfirm() {
    removeConfirmOverlay.hidden = true;
    pendingRemoveId = null;
  }

  document
    .getElementById("cancelRemove")
    .addEventListener("click", closeRemoveConfirm);
  removeConfirmOverlay.addEventListener("click", (event) => {
    if (event.target === removeConfirmOverlay) closeRemoveConfirm();
  });
  document.getElementById("confirmRemove").addEventListener("click", () => {
    const entry = entries.find((candidate) => candidate.id === pendingRemoveId);
    if (!entry) {
      closeRemoveConfirm();
      return;
    }
    entry.removed = true;
    if (saveEntries()) {
      closeRemoveConfirm();
      renderEntries();
    } else {
      entry.removed = false;
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !removeConfirmOverlay.hidden)
      closeRemoveConfirm();
  });

  function renderFilter(visibleEntries) {
    const active = Boolean(filterFrom.value || filterTo.value);
    filterClear.hidden = !active;
    document.getElementById("dateFilterLabel").textContent = translate("period");
    filterFrom.placeholder = translate("from"); filterFrom.setAttribute("aria-label", translate("from"));
    filterTo.placeholder = translate("to"); filterTo.setAttribute("aria-label", translate("to"));
    filterClear.textContent = translate("clear");
    const fmt = (key) => (key ? formatShortDate(key) : "");
    filterFrom.dataset.display = fmt(filterFrom.value);
    filterTo.dataset.display = fmt(filterTo.value);
    const matching = visibleEntries.filter((e) => inRange(e) && (showCollected || !e.collected));
    const toCollect = matching.filter((e) => !e.collected);
    filterSummary.textContent = active ? translate("inPeriod", matching.length) : "";
    collectRange.hidden = !active || toCollect.length === 0;
    collectRange.textContent = translate("collectAll", toCollect.length);
  }
  [filterFrom, filterTo].forEach((input) => input.addEventListener("change", () => renderEntries()));
  filterClear.addEventListener("click", () => { filterFrom.value = ""; filterTo.value = ""; renderEntries(); });
  collectRange.addEventListener("click", () => {
    const ids = entries.filter((e) => !e.removed && !e.collected && inRange(e)).map((e) => e.id);
    if (!ids.length) return;
    ids.forEach((id) => { const e = entries.find((c) => c.id === id); if (e) e.collected = true; });
    if (!saveEntries()) return;
    renderEntries();
    window.bpToast(translate("collectedMany", ids.length), {
      label: translate("undo"),
      onClick: () => {
        ids.forEach((id) => { const e = entries.find((c) => c.id === id); if (e) e.collected = false; });
        saveEntries();
        renderEntries();
      },
    });
  });

  entriesBody.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-collect-id]");
    if (button) collectEntry(button.dataset.collectId);
  });

  collectionEntries.addEventListener("click", (event) => {
    const collectButton = event.target.closest("button[data-collect-id]");
    if (collectButton) collectEntry(collectButton.dataset.collectId);
  });

  function collectEntry(id) {
    const entry = entries.find((candidate) => candidate.id === id);
    if (!entry || entry.collected || entry.removed) return;

    entry.collected = true;
    if (!saveEntries()) {
      entry.collected = false;
      return;
    }

    recentlyCollected.add(entry.id);
    renderEntries();
    window.bpToast(translate("collectedToast", entry.productName), {
      label: translate("undo"),
      onClick: () => {
        // saveEntries() replaces entries with copies, so look the entry up again by id.
        const current = entries.find((candidate) => candidate.id === entry.id);
        if (!current) return;
        current.collected = false;
        recentlyCollected.delete(entry.id);
        saveEntries();
        renderEntries();
      },
    });
    window.setTimeout(() => {
      recentlyCollected.delete(entry.id);
      renderEntries();
    }, 700);
  }

  collectionToggle.addEventListener("click", () => {
    if (collectionToggle.disabled) return;
    collectionPanel.hidden = !collectionPanel.hidden;
    collectionToggle.setAttribute(
      "aria-expanded",
      String(!collectionPanel.hidden),
    );
  });

  document
    .getElementById("closeCollectionPanel")
    .addEventListener("click", () => {
      collectionPanel.hidden = true;
      collectionToggle.setAttribute("aria-expanded", "false");
      collectionToggle.focus();
    });

  collectedFilterToggle.addEventListener("click", () => {
    showCollected = !showCollected;
    renderEntries();
  });

  document.querySelectorAll(".lang-btn").forEach((button) => {
    button.addEventListener("click", () => window.setTimeout(renderEntries, 0));
  });

  renderEntries();
  loadServerEntries();
  window.setInterval(() => {
    renderEntries();
    if (serverSyncFailed) syncEntriesToServer(entries);
  }, 60000);
})();

(() => {
  const finderTab = document.getElementById("finderTab");
  const expiryTab = document.getElementById("expiryTab");
  const finderPanel = document.getElementById("finderPanel");
  const expiryPanel = document.getElementById("expiryPanel");
  const shopSubtitle = document.getElementById("shopSubtitle");
  if (!finderTab || !expiryTab || !finderPanel || !expiryPanel) return;
  const translate = window.translateTracker;

  const tabs = [finderTab, expiryTab];
  const panels = [finderPanel, expiryPanel];
  const keyboardOverlay = document.getElementById("touchKeyboard");
  const keyboardKeys = document.getElementById("touchKeys");
  const keyboardTitle = document.getElementById("keyboardTitle");
  const keyboardPreviewValue = document.getElementById("keyboardPreviewValue");
  const keyboardLanguageButton = document.getElementById("keyboardLanguage");
  const keyboardDoneButton = document.getElementById("touchKeyboardDone");
  const keyboardCancelButton = document.getElementById("touchKeyboardCancel");
  const calendarOverlay = document.getElementById("expiryCalendar");
  const calendarTitle = document.getElementById("calendarTitle");
  const calendarDays = document.getElementById("calendarDays");
  const expiryDateInput = document.getElementById("expiryDate");
  const rowInput = document.getElementById("expiryRow");
  const rowDisplay = document.getElementById("rowNumberDisplay");
  const rowPickerTrigger = document.getElementById("rowPickerTrigger");
  const rowPickerOverlay = document.getElementById("rowPickerOverlay");
  const rowPickerClose = document.getElementById("rowPickerClose");
  const rowWheel = document.getElementById("rowWheel");
  const rowPickerSelection = document.getElementById("rowPickerSelection");
  let keyboardTarget = null;
  let keyboardTrigger = null;
  let keyboardType = "text";
  let keyboardLanguage = "en";
  let keyboardOriginalValue = "";
  let keyboardOriginalInputMode = "text";
  let calendarMonth = new Date();
  let calendarTarget = null; // the input the calendar is filling
  let isShifted = false;
  let keyboardStart = 0;
  let keyboardEnd = 0;
  let rowScrollFrame = false;

  function closeKeyboard(cancelChanges = false) {
    if (keyboardTarget) {
      if (cancelChanges) {
        keyboardTarget.value = keyboardOriginalValue;
        keyboardTarget.dispatchEvent(new Event("input", { bubbles: true }));
      }
      keyboardTarget.inputMode = keyboardOriginalInputMode;
      keyboardTarget = null;
    }
    keyboardOverlay.hidden = true;
    const trigger = keyboardTrigger;
    keyboardTrigger = null;
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function closeTouchOverlays() {
    closeKeyboard(false);
    calendarOverlay.hidden = true;
    rowPickerOverlay.hidden = true;
  }

  function selectApp(index, focusTab = false) {
    closeTouchOverlays();
    tabs.forEach((tab, tabIndex) => {
      const isActive = tabIndex === index;
      tab.classList.toggle("active", isActive);
      tab.setAttribute("aria-selected", String(isActive));
      tab.tabIndex = isActive ? 0 : -1;
      panels[tabIndex].hidden = !isActive;
      panels[tabIndex].classList.toggle("active", isActive);
    });
    shopSubtitle.textContent = translate(
      index === 0 ? "finderSubtitle" : "trackerSubtitle",
    );
    if (focusTab) tabs[index].focus();
  }

  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => selectApp(index));
    tab.addEventListener("keydown", (event) => {
      let nextIndex = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown")
        nextIndex = (index + 1) % tabs.length;
      if (event.key === "ArrowLeft" || event.key === "ArrowUp")
        nextIndex = (index + tabs.length - 1) % tabs.length;
      if (event.key === "Home") nextIndex = 0;
      if (event.key === "End") nextIndex = tabs.length - 1;
      if (nextIndex !== null) {
        event.preventDefault();
        selectApp(nextIndex, true);
      }
    });
  });

  function renderKeyboard() {
    keyboardKeys.replaceChildren();
    const layouts = {
      en: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
      fr: ["azertyuiop", "qsdfghjklm", "wxcvbn"],
      nl: ["qwertyuiop", "asdfghjkl", "zxcvbnm"],
    };
    const rows =
      keyboardType === "numeric"
        ? [
            ["1", "2", "3"],
            ["4", "5", "6"],
            ["7", "8", "9"],
            ["DEL", "0", "✓"],
          ]
        : [
            [..."1234567890"],
            [...layouts[keyboardLanguage][0]],
            [...layouts[keyboardLanguage][1]],
            ["shift", ...layouts[keyboardLanguage][2], "⌫"],
            ["-", "_", "@", ".", ",", "'", "é", "à", "è", "ç", "ù", "space"],
          ];

    keyboardLanguageButton.hidden = keyboardType === "numeric";
    keyboardLanguageButton.textContent = keyboardLanguage.toUpperCase();

    rows.forEach((row) => {
      const keyRow = document.createElement("div");
      keyRow.className = "touch-key-row";
      if (keyboardType === "numeric") keyRow.classList.add("numeric-key-row");
      row.forEach((key) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "touch-key";
        button.dataset.keyValue = key;
        if (key === "space") {
          button.textContent = translate("space");
          button.classList.add("space-key");
        } else if (key === "✓") {
          button.textContent = "✓";
          button.setAttribute("aria-label", translate("keyboardDoneLabel"));
          button.classList.add("utility-key", "keyboard-submit-key");
        } else if (key === "shift") {
          button.textContent = "⇧";
          button.setAttribute("aria-label", translate("keyboardShiftLabel"));
          button.classList.add("utility-key");
        } else if (key === "⌫" || key === "DEL") {
          button.textContent = key === "DEL" ? translate("deleteKey") : "⌫";
          button.setAttribute(
            "aria-label",
            translate("keyboardBackspaceLabel"),
          );
          button.classList.add("utility-key");
        } else {
          button.textContent = isShifted ? key.toUpperCase() : key;
        }
        keyRow.append(button);
      });
      keyboardKeys.append(keyRow);
    });
  }

  function updateKeyboardPreview() {
    if (!keyboardTarget) return;
    keyboardPreviewValue.textContent = `"${keyboardTarget.value}"`;
    keyboardStart =
      keyboardTarget.selectionStart ?? keyboardTarget.value.length;
    keyboardEnd = keyboardTarget.selectionEnd ?? keyboardStart;
  }

  function openKeyboard(input, trigger) {
    keyboardTarget = input;
    keyboardTrigger = trigger;
    keyboardType = input.dataset.keyboard;
    keyboardStart = input.value.length;
    keyboardEnd = keyboardStart;
    input.setSelectionRange(keyboardStart, keyboardEnd);
    keyboardOriginalValue = input.value;
    keyboardOriginalInputMode = input.inputMode || "text";
    keyboardLanguage =
      document.querySelector(".lang-btn.active")?.dataset.lang || "en";
    keyboardTitle.dataset.fieldId = input.id;
    input.inputMode = "none";
    const fieldKey =
      input.id === "searchInput" ? "searchField"
        : input.id === "expiryProductName" || input.id === "missingProductName" ? "productName"
        : input.id === "missingProductDetails" ? "noteDetails"
        : input.id === "expiryRowEntry" ? "rowNumber" : "productId";
    keyboardTitle.textContent = translate("keyboardTitle", translate(fieldKey));
    isShifted = false;
    updateKeyboardPreview();
    renderKeyboard();
    calendarOverlay.hidden = true;
    rowPickerOverlay.hidden = true;
    keyboardOverlay.hidden = false;
  }

  function insertKeyboardValue(value) {
    if (!keyboardTarget) return;
    const input = keyboardTarget;
    if (value === "✓") {
      closeKeyboard(false);
      return;
    }
    if (value === "shift") {
      isShifted = !isShifted;
      renderKeyboard();
      return;
    }

    const start = keyboardStart;
    const end = keyboardEnd;
    const maxLength = input.maxLength > 0 ? input.maxLength : Infinity;
    let nextValue = input.value;
    let nextPosition = start;
    let refreshKeyboard = false;

    if (value === "⌫" || value === "DEL") {
      const deleteStart = start === end ? Math.max(0, start - 1) : start;
      nextValue = `${input.value.slice(0, deleteStart)}${input.value.slice(end)}`;
      nextPosition = deleteStart;
    } else {
      const character =
        value === "space" ? " " : isShifted ? value.toUpperCase() : value;
      refreshKeyboard = isShifted;
      const available = maxLength - (input.value.length - (end - start));
      const insertion = character.slice(0, Math.max(0, available));
      nextValue = `${input.value.slice(0, start)}${insertion}${input.value.slice(end)}`;
      nextPosition = start + insertion.length;
      if (isShifted) isShifted = false;
    }

    input.value = nextValue;
    keyboardStart = nextPosition;
    keyboardEnd = nextPosition;
    input.setSelectionRange(keyboardStart, keyboardEnd);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    updateKeyboardPreview();
    if (refreshKeyboard) renderKeyboard();
  }

  keyboardKeys.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-key-value]");
    if (button) insertKeyboardValue(button.dataset.keyValue);
  });

  keyboardDoneButton.addEventListener("click", () => closeKeyboard(false));
  keyboardCancelButton.addEventListener("click", () => closeKeyboard(true));
  keyboardLanguageButton.addEventListener("click", () => {
    const order = ["en", "fr", "nl"];
    keyboardLanguage =
      order[(order.indexOf(keyboardLanguage) + 1) % order.length];
    document
      .querySelector(`.lang-btn[data-lang="${keyboardLanguage}"]`)
      ?.click();
    renderKeyboard();
  });

  keyboardOverlay.addEventListener("click", (event) => {
    if (event.target === keyboardOverlay) closeKeyboard(false);
  });

  document
    .querySelectorAll("#expiryForm input[data-keyboard]")
    .forEach((input) => {
      input.addEventListener("input", updateKeyboardPreview);
    });

  document.querySelectorAll(".touch-keyboard-trigger").forEach((trigger) => {
    trigger.addEventListener("click", () => {
      const input = document.getElementById(trigger.dataset.keyboardTarget);
      if (input) openKeyboard(input, trigger);
    });
  });

  // Search bar: the kiosk has no system keyboard, so tapping the search field
  // (or its keyboard button) opens the on-screen keyboard. Results filter as you type.
  const searchField = document.getElementById("searchInput");
  const searchKeyboardButton = document.getElementById("openKeyboardBtn");
  if (searchField) {
    searchField.addEventListener("click", () => {
      if (keyboardOverlay.hidden) openKeyboard(searchField, searchField);
    });
    searchKeyboardButton?.addEventListener("click", () => openKeyboard(searchField, searchField));
  }

  // "Missing product" note: same on-screen keyboard (the kiosk has no system keyboard)
  for (const id of ["missingProductName", "missingProductDetails"]) {
    const field = document.getElementById(id);
    if (!field) continue;
    field.addEventListener("click", () => {
      if (keyboardOverlay.hidden) openKeyboard(field, field);
    });
  }

  // Kiosk display controls (rotate + scale). Only shown when the app runs inside
  // kiosk.html, which owns the rotation and scale (window.parent.bpDisplay).
  (function setupDisplayControls() {
    let display = null;
    try {
      display = window.parent !== window ? window.parent.bpDisplay : null;
    } catch (error) {
      display = null;
    }
    const controls = document.getElementById("displayControls");
    if (!display || !controls) return;
    controls.hidden = false;

    // Kiosk: never show a mouse pointer (the desktop mode keeps a normal one)
    document.documentElement.classList.add("kiosk-no-pointer");

    const rotateButton = document.getElementById("rotateScreenBtn");
    const scaleButton = document.getElementById("scaleScreenBtn");
    const overlay = document.getElementById("scaleOverlay");
    const value = document.getElementById("scaleValue");
    const down = document.getElementById("scaleDown");
    const up = document.getElementById("scaleUp");
    const STEP = 0.1;

    function label() {
      rotateButton.setAttribute("aria-label", translate("rotateScreen"));
      rotateButton.title = translate("rotateScreen");
      scaleButton.setAttribute("aria-label", translate("displaySize"));
      scaleButton.title = translate("displaySize");
      document.getElementById("scaleTitle").textContent = translate("displaySize");
      document.getElementById("scaleClose").setAttribute("aria-label", translate("close"));
      down.setAttribute("aria-label", translate("displaySmaller"));
      up.setAttribute("aria-label", translate("displayBigger"));
      document.getElementById("scaleReset").textContent = translate("displayReset");
    }

    function show() {
      const scale = display.get().scale;
      value.textContent = `${Math.round(scale * 100)} %`;
      down.disabled = scale <= display.MIN_SCALE + 0.001;
      up.disabled = scale >= display.MAX_SCALE - 0.001;
    }

    function closeScale() {
      overlay.hidden = true;
      scaleButton.focus({ preventScroll: true });
    }

    rotateButton.addEventListener("click", () => {
      const next = display.rotate();
      window.bpToast?.(translate("rotatedTo", next.rotation));
    });
    scaleButton.addEventListener("click", () => {
      closeTouchOverlays();
      show();
      overlay.hidden = false;
      down.focus({ preventScroll: true });
    });
    down.addEventListener("click", () => { display.setScale(display.get().scale - STEP); show(); });
    up.addEventListener("click", () => { display.setScale(display.get().scale + STEP); show(); });
    document.getElementById("scaleReset").addEventListener("click", () => { display.reset(); show(); });
    document.getElementById("scaleClose").addEventListener("click", closeScale);
    overlay.addEventListener("click", (event) => { if (event.target === overlay) closeScale(); });
    document.addEventListener("keydown", (event) => { if (event.key === "Escape" && !overlay.hidden) closeScale(); });
    document.querySelectorAll(".lang-btn").forEach((button) => button.addEventListener("click", () => setTimeout(() => { label(); renderPower(); }, 0)));
    label();

    // Power indicator: plug on mains; battery level once a battery is fitted;
    // warning when the power supply is too weak. Refreshed every 30 s.
    const powerButton = document.getElementById("powerStatus");
    const SVG = (body, size = 22) =>
      `<svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
    const ICON_PLUG = SVG('<path d="M12 22v-5"></path><path d="M9 8V2"></path><path d="M15 8V2"></path><path d="M18 8v5a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4V8Z"></path>');
    const ICON_WARN = SVG('<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"></path><path d="M12 9v4"></path><path d="M12 17h.01"></path>');
    const ICON_BOLT = SVG('<path d="M13 2 4 14h7l-1 8 9-12h-7z"></path>', 16);
    const ICON_MAINS = `${ICON_PLUG}<span class="power-badge" aria-hidden="true"><svg viewBox="0 0 24 24" width="13" height="13" focusable="false" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"></path></svg></span>`;
    const iconBattery = (percent) =>
      SVG(`<rect x="2" y="7" width="17" height="10" rx="2"></rect><path d="M22 11v2"></path><rect x="4.5" y="9.5" width="${(12 * percent / 100).toFixed(1)}" height="5" rx="0.5" fill="currentColor" stroke="none"></rect>`, 26);
    let power = null;
    let plugInTimer = null; // set while the "just plugged in" icon is shown
    let warnedBelow = 101;
    let warnedUnderVoltage = false;

    function describePower(state) {
      if (!state) return translate("power");
      const parts = [];
      if (state.underVoltage) parts.push(translate("powerUnder"));
      if (state.battery) {
        const b = state.battery;
        const detail = b.charging ? translate("powerCharging") : b.full ? translate("powerFull")
          : state.external === false ? translate("powerOnBattery") : "";
        parts.push(detail ? `${translate("powerBattery", b.percent)} · ${detail}` : translate("powerBattery", b.percent));
      } else {
        parts.push(translate("powerMains"));
      }
      if (!state.underVoltage && state.underVoltageSinceBoot) parts.push(translate("powerUnderPast"));
      return parts.join(" — ");
    }

    function renderPower() {
      if (!power || plugInTimer) return;
      const b = power.battery;
      const low = b && !b.charging && b.percent <= 20;
      powerButton.className = "display-btn power-btn";
      if (power.underVoltage) powerButton.classList.add("power--warn");
      else if (low) powerButton.classList.add("power--low");
      else if (b && (b.charging || b.full)) powerButton.classList.add("power--charging");
      else if (!b) powerButton.classList.add("power--mains");
      // Only fixed markup and numbers from the endpoint go into the button
      powerButton.innerHTML = power.underVoltage ? ICON_WARN
        : b ? `${iconBattery(b.percent)}<span class="power-text">${b.percent} %</span>${b.charging ? ICON_BOLT : ""}`
        : ICON_MAINS;
      const text = describePower(power);
      powerButton.setAttribute("aria-label", text);
      powerButton.title = text;
      powerButton.hidden = false;
    }

    function alertIfNeeded() {
      const b = power.battery;
      if (power.underVoltage && !warnedUnderVoltage) window.bpToast?.(translate("powerUnder"));
      warnedUnderVoltage = power.underVoltage;
      if (!b || b.charging || power.external === true) { warnedBelow = 101; return; }
      for (const threshold of [5, 15]) {
        if (b.percent <= threshold && warnedBelow > threshold) {
          warnedBelow = threshold;
          window.bpToast?.(translate("powerLow", b.percent));
          break;
        }
      }
    }

    async function refreshPower() {
      try {
        const response = await fetch("power_status.php", { cache: "no-store" });
        const state = await response.json();
        if (!response.ok || !state.success) return;
        state.battery = state.battery && Number.isFinite(state.battery.percent)
          ? { percent: Math.round(state.battery.percent), charging: state.battery.charging === true, full: state.battery.full === true }
          : null;
        const justPluggedIn = power && power.battery && state.battery && power.external !== true && state.external === true;
        power = state;
        if (justPluggedIn) showPluggedIn();
        else renderPower();
        alertIfNeeded();
        schedulePower();
      } catch (error) {
        schedulePower(); // keep the last known state and try again
      }
    }

    // Charger plugged in (battery fitted): show the mains icon with its badge popping in,
    // then fade into the battery-charging state.
    function showPluggedIn() {
      clearTimeout(plugInTimer);
      powerButton.className = "display-btn power-btn power--mains power--just-plugged";
      powerButton.innerHTML = ICON_MAINS;
      const text = translate("powerMains");
      powerButton.setAttribute("aria-label", text);
      powerButton.title = text;
      plugInTimer = setTimeout(() => {
        plugInTimer = null;
        renderPower();
        powerButton.classList.add("power--fade-in");
      }, 2000);
    }

    // Every 5 s while a battery is fitted (to catch plugging in quickly), else every 30 s
    let powerPoll = null;
    function schedulePower() {
      clearTimeout(powerPoll);
      powerPoll = setTimeout(refreshPower, power && power.battery ? 5000 : 30000);
    }

    powerButton.addEventListener("click", () => window.bpToast?.(describePower(power)));
    refreshPower();

    // ── Wi-Fi (kiosk only): header button, panel with networks, password step ──
    // Network names come from outside (any nearby network): always set as text.
    const wifiButton = document.getElementById("wifiStatus");
    const WIFI_ICONS = {
      strong: '<path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M1.42 9a16 16 0 0 1 21.16 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><path d="M12 20h.01"></path>',
      medium: '<path d="M5 12.55a11 11 0 0 1 14.08 0"></path><path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><path d="M12 20h.01"></path>',
      weak: '<path d="M8.53 16.11a6 6 0 0 1 6.95 0"></path><path d="M12 20h.01"></path>',
      off: '<path d="M12 20h.01"></path><path d="M8.5 16.43a5 5 0 0 1 7 0"></path><path d="M2 8.82a15 15 0 0 1 4.17-2.65"></path><path d="M10.66 5c4.01-.36 8.14.9 11.34 3.76"></path><path d="M16.85 11.25a10 10 0 0 1 2.22 1.68"></path><path d="M5 13a10 10 0 0 1 5.24-2.76"></path><path d="m2 2 20 20"></path>',
      loader: '<path d="M21 12a9 9 0 1 1-6.22-8.56"></path>',
      lock: '<rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path>',
      chev: '<path d="m9 18 6-6-6-6"></path>',
      chevd: '<path d="m6 9 6 6 6-6"></path>',
      x: '<path d="M18 6 6 18"></path><path d="m6 6 12 12"></path>',
      refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"></path><path d="M21 3v6h-6"></path>',
      info: '<circle cx="12" cy="12" r="10"></circle><path d="M12 16v-4"></path><path d="M12 8h.01"></path>',
      eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"></path><circle cx="12" cy="12" r="3"></circle>',
      alert: '<circle cx="12" cy="12" r="10"></circle><path d="M12 8v4"></path><path d="M12 16h.01"></path>',
      backspace: '<path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Z"></path><path d="m18 9-6 6"></path><path d="m12 9 6 6"></path>'
    };
    const wifiIcon = (name, size = 22, extraClass = "") =>
      `<svg class="${extraClass}" viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${WIFI_ICONS[name]}</svg>`;
    const strength = (signal) => (signal >= 67 ? "strong" : signal >= 34 ? "medium" : "weak");
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text != null) node.textContent = text;
      return node;
    };
    const withIcon = (node, icon, size, cls) => { node.insertAdjacentHTML("afterbegin", wifiIcon(icon, size, cls)); return node; };

    let wifi = null;          // last status from the Pi
    let wifiNetworks = null;  // last scan (null = scanning)
    let wifiBusy = false;     // connecting / disconnecting
    let techOpen = false;

    async function wifiGet(action) {
      const response = await fetch(`wifi.php?action=${action}`, { cache: "no-store" });
      return response.json();
    }
    async function wifiPost(body) {
      const response = await fetch("wifi.php", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Bioplanet": "1" },
        body: JSON.stringify(body),
        cache: "no-store"
      });
      return response.json();
    }

    function renderWifiButton() {
      if (!wifi) return;
      wifiButton.hidden = false;
      const connected = wifi.available !== false && wifi.state === "connected";
      const connecting = wifiBusy || wifi.state === "connecting";
      wifiButton.className = "display-btn wifi-btn" + (connecting ? "" : connected ? " wifi--on" : " wifi--off");
      wifiButton.innerHTML = connecting ? wifiIcon("loader", 22, "wifi-spin")
        : connected ? wifiIcon(strength(wifi.signal || 0)) : wifiIcon("off");
      const label = connecting ? translate("wifiStatusConnecting")
        : connected ? translate("wifiStatusConnected", wifi.ssid) : wifi.available === false ? translate("wifiUnavailable") : translate("wifiStatusOff");
      wifiButton.setAttribute("aria-label", label);
      wifiButton.title = label;
    }

    async function refreshWifi() {
      try {
        wifi = await wifiGet("status");
        renderWifiButton();
        if (!wifiOverlay.hidden && wifiPasswordView.hidden) renderWifiPanel();
      } catch (error) {
        // keep the last known state
      }
    }

    // Overlay with two views: the panel, and the password step
    const wifiOverlay = el("div", "touch-overlay wifi-overlay");
    wifiOverlay.hidden = true;
    const wifiPanel = el("section", "wifi-dialog");
    wifiPanel.setAttribute("role", "dialog");
    wifiPanel.setAttribute("aria-modal", "true");
    const wifiPasswordView = el("section", "wifi-dialog wifi-dialog--password");
    wifiPasswordView.setAttribute("role", "dialog");
    wifiPasswordView.setAttribute("aria-modal", "true");
    wifiPasswordView.hidden = true;
    wifiOverlay.append(wifiPanel, wifiPasswordView);
    document.body.appendChild(wifiOverlay);

    function titleRow(icon, text, onClose) {
      const row = el("div", "wifi-title");
      const h = withIcon(el("h2", null, text), icon, 24);
      const close = el("button", "wifi-close");
      close.type = "button";
      close.setAttribute("aria-label", translate("close"));
      close.innerHTML = wifiIcon("x");
      close.addEventListener("click", onClose);
      row.append(h, close);
      return row;
    }

    function renderWifiPanel() {
      const connected = wifi && wifi.state === "connected";
      wifiPanel.replaceChildren();
      wifiPanel.setAttribute("aria-label", translate("wifi"));
      wifiPanel.appendChild(titleRow("strong", translate("wifi"), closeWifi));

      // Current connection
      const current = el("div", "wifi-current" + (connected ? "" : " wifi-current--off"));
      current.insertAdjacentHTML("beforeend", wifiIcon(connected ? strength(wifi.signal || 0) : "off", 28));
      const text = el("div", "wifi-current-text");
      if (wifi && wifi.available === false) {
        text.append(el("div", "wifi-current-name", translate("wifiUnavailable")));
      } else if (connected) {
        const q = { strong: "signalStrong", medium: "signalMedium", weak: "signalWeak" }[strength(wifi.signal || 0)];
        text.append(el("div", "wifi-current-name", wifi.ssid), el("div", "wifi-current-sub", translate("wifiConnectedSub", translate(q))));
      } else {
        text.append(el("div", "wifi-current-name", translate("wifiNotConnected")), el("div", "wifi-current-sub", translate("wifiOfflineHint")));
      }
      current.appendChild(text);
      if (connected) {
        const disconnect = el("button", "btn btn--secondary", translate("wifiDisconnect"));
        disconnect.type = "button";
        disconnect.disabled = wifiBusy;
        disconnect.addEventListener("click", disconnectWifi);
        current.appendChild(disconnect);
      }
      wifiPanel.appendChild(current);

      // Networks in range
      if (!wifi || wifi.available !== false) {
        const head = el("div", "wifi-list-head");
        head.appendChild(el("span", "wifi-caps", translate(connected ? "wifiOthers" : "wifiAvailable")));
        const refresh = withIcon(el("button", "btn btn--ghost wifi-refresh", translate("wifiRefresh")), "refresh", 18);
        refresh.type = "button";
        refresh.disabled = wifiNetworks === null;
        refresh.addEventListener("click", scanWifi);
        head.appendChild(refresh);
        wifiPanel.appendChild(head);

        const list = el("div", "wifi-list");
        if (wifiNetworks === null) {
          list.appendChild(withIcon(el("div", "wifi-empty", translate("wifiSearching")), "loader", 20, "wifi-spin"));
        } else {
          const others = wifiNetworks.filter((n) => !(connected && n.ssid === wifi.ssid));
          if (!others.length) list.appendChild(el("div", "wifi-empty", translate("wifiNone")));
          for (const net of others) {
            const row = el("button", "wifi-row");
            row.type = "button";
            row.insertAdjacentHTML("beforeend", wifiIcon(strength(net.signal), 22, "wifi-row-signal"));
            row.appendChild(el("span", "wifi-row-name", net.ssid));
            if (net.saved) row.appendChild(el("span", "wifi-row-saved", translate("wifiSaved")));
            if (net.secure) row.insertAdjacentHTML("beforeend", wifiIcon("lock", 18, "wifi-row-meta"));
            row.insertAdjacentHTML("beforeend", wifiIcon("chev", 20, "wifi-row-meta"));
            row.disabled = wifiBusy;
            row.addEventListener("click", () => (net.saved || !net.secure ? connectWifi(net.ssid, "") : openPassword(net.ssid)));
            list.appendChild(row);
          }
        }
        wifiPanel.appendChild(list);
      }

      // Technical info: closed by default, folds away when the panel closes
      const tech = el("button", "wifi-tech" + (techOpen ? " is-open" : ""));
      tech.type = "button";
      tech.setAttribute("aria-expanded", String(techOpen));
      tech.insertAdjacentHTML("beforeend", wifiIcon("info", 18));
      tech.appendChild(el("span", null, translate("wifiTech")));
      tech.insertAdjacentHTML("beforeend", wifiIcon(techOpen ? "chevd" : "chev", 18));
      tech.addEventListener("click", () => { techOpen = !techOpen; renderWifiPanel(); });
      wifiPanel.appendChild(tech);
      if (techOpen) {
        const box = el("dl", "wifi-ip");
        box.append(el("dt", null, translate("wifiIp")), el("dd", "wifi-ip-big", (wifi && wifi.ip) || "—"));
        box.append(el("dt", null, translate("wifiName")), el("dd", null, (wifi && wifi.hostname) || "—"));
        const hint = withIcon(el("div", "wifi-hint", translate("wifiTechHint")), "info", 18);
        wifiPanel.append(box, hint);
      }
    }

    async function scanWifi() {
      wifiNetworks = null;
      renderWifiPanel();
      try {
        const result = await wifiGet("scan");
        wifiNetworks = Array.isArray(result.networks) ? result.networks : [];
      } catch (error) {
        wifiNetworks = [];
      }
      if (!wifiOverlay.hidden && wifiPasswordView.hidden) renderWifiPanel();
    }

    function openWifi() {
      closeTouchOverlays();
      techOpen = false;
      wifiPasswordView.hidden = true;
      wifiPanel.hidden = false;
      wifiOverlay.hidden = false;
      renderWifiPanel();
      wifiPanel.querySelector(".wifi-close")?.focus({ preventScroll: true });
      refreshWifi();
      scanWifi();
    }

    function closeWifi() {
      wifiOverlay.hidden = true;
      techOpen = false;
      passwordInput.value = "";
      wifiButton.focus({ preventScroll: true });
    }

    // Password step with its own on-screen keyboard (letters, capitals, digits, symbols)
    let passwordFor = "";
    let shift = false;
    let symbols = false;
    let layout = "azerty";
    const passwordInput = el("input", "wifi-password-input");
    passwordInput.type = "password";
    passwordInput.autocomplete = "off";
    passwordInput.setAttribute("inputmode", "none");
    passwordInput.maxLength = 63;
    passwordInput.id = "wifiPasswordInput";

    function keyButton(label, onPress, cls = "") {
      const key = el("button", "wifi-key " + cls, label);
      key.type = "button";
      key.addEventListener("pointerdown", (event) => event.preventDefault()); // keep the caret in the field
      key.addEventListener("click", onPress);
      return key;
    }
    function typeChar(ch) {
      if (passwordInput.value.length >= 63) return;
      passwordInput.value += ch;
      if (shift) { shift = false; renderPassword(false); }
    }
    function renderKeyboard() {
      const kb = el("div", "wifi-keyboard");
      const rows = symbols
        ? ["1234567890", "@#$%&*-+()", "!\"':;/?_=.,"]
        : layout === "azerty" ? ["azertyuiop", "qsdfghjklm", "wxcvbn"] : ["qwertyuiop", "asdfghjkl", "zxcvbnm"];
      rows.forEach((chars, i) => {
        const row = el("div", "wifi-key-row");
        if (i === 2) row.appendChild(keyButton(symbols ? "" : `⇧ ${translate("keyShift")}`, () => { if (!symbols) { shift = !shift; renderPassword(false); } }, "wifi-key--wide" + (shift ? " is-on" : "") + (symbols ? " is-blank" : "")));
        for (const c of chars) {
          const ch = shift ? c.toUpperCase() : c;
          row.appendChild(keyButton(ch, () => typeChar(ch)));
        }
        if (i === 2) {
          const back = keyButton("", () => { passwordInput.value = passwordInput.value.slice(0, -1); }, "wifi-key--wide");
          back.innerHTML = wifiIcon("backspace", 22);
          back.setAttribute("aria-label", "⌫");
          row.appendChild(back);
        }
        kb.appendChild(row);
      });
      const last = el("div", "wifi-key-row");
      last.appendChild(keyButton(symbols ? "ABC" : "123 #", () => { symbols = !symbols; shift = false; renderPassword(false); }, "wifi-key--wide"));
      last.appendChild(keyButton(translate("keySpace"), () => typeChar(" "), "wifi-key--space"));
      last.appendChild(keyButton(layout === "azerty" ? "AZERTY" : "QWERTY", () => { layout = layout === "azerty" ? "qwerty" : "azerty"; renderPassword(false); }, "wifi-key--wide"));
      kb.appendChild(last);
      return kb;
    }
    let passwordError = "";
    function renderPassword(focus = true) {
      wifiPasswordView.replaceChildren();
      wifiPasswordView.setAttribute("aria-label", translate("wifiConnectTo", passwordFor));
      wifiPasswordView.appendChild(titleRow("lock", translate("wifiConnectTo", passwordFor), backToPanel));
      const field = el("div", "wifi-field");
      const label = el("label", null, translate("wifiPassword"));
      label.htmlFor = "wifiPasswordInput";
      const box = el("div", "wifi-input" + (passwordError ? " has-error" : ""));
      const eye = el("button", "wifi-eye");
      eye.type = "button";
      eye.setAttribute("aria-label", translate("wifiShowPassword"));
      eye.setAttribute("aria-pressed", String(passwordInput.type === "text"));
      eye.innerHTML = wifiIcon("eye", 20);
      eye.addEventListener("click", () => { passwordInput.type = passwordInput.type === "password" ? "text" : "password"; renderPassword(false); });
      box.append(passwordInput, eye);
      field.append(label, box);
      if (passwordError) field.appendChild(withIcon(el("div", "wifi-error", passwordError), "alert", 18));
      const actions = el("div", "wifi-actions");
      const cancel = el("button", "btn btn--secondary", translate("wifiCancel"));
      cancel.type = "button";
      cancel.addEventListener("click", backToPanel);
      const go = el("button", "btn btn--primary", wifiBusy ? translate("wifiConnecting") : passwordError ? translate("wifiRetry") : translate("wifiConnect"));
      go.type = "button";
      go.disabled = wifiBusy;
      go.insertAdjacentHTML("afterbegin", wifiIcon(wifiBusy ? "loader" : "strong", 20, wifiBusy ? "wifi-spin" : ""));
      go.addEventListener("click", () => {
        if (passwordInput.value.length < 8) { passwordError = translate("wifiTooShort"); renderPassword(); return; }
        connectWifi(passwordFor, passwordInput.value);
      });
      actions.append(cancel, go);
      wifiPasswordView.append(field, renderKeyboard(), actions);
      if (focus) passwordInput.focus({ preventScroll: true });
    }
    passwordInput.addEventListener("keydown", (event) => { if (event.key === "Enter") wifiPasswordView.querySelector(".btn--primary")?.click(); });

    function openPassword(ssid) {
      passwordFor = ssid;
      passwordInput.value = "";
      passwordInput.type = "password";
      passwordError = "";
      shift = false;
      symbols = false;
      layout = (document.querySelector(".lang-btn.active")?.dataset.lang || "fr") === "fr" ? "azerty" : "qwerty";
      wifiPanel.hidden = true;
      wifiPasswordView.hidden = false;
      renderPassword();
    }
    function backToPanel() {
      passwordInput.value = "";
      wifiPasswordView.hidden = true;
      wifiPanel.hidden = false;
      renderWifiPanel();
    }

    async function connectWifi(ssid, password) {
      if (wifiBusy) return;
      wifiBusy = true;
      passwordError = "";
      renderWifiButton();
      if (!wifiPasswordView.hidden) renderPassword(false); else renderWifiPanel();
      let result = { success: false, error: "failed" };
      try {
        result = await wifiPost({ action: "connect", ssid, password });
      } catch (error) {
        // network error talking to the Pi itself: shown as a failure below
      }
      wifiBusy = false;
      await refreshWifi();
      if (result.success) {
        passwordInput.value = "";
        closeWifi();
        window.bpToast?.(translate("wifiConnectedToast", ssid));
        return;
      }
      const message = result.error === "wrong_password" ? translate("wifiWrongPassword") : translate("wifiFailed");
      if (!wifiPasswordView.hidden) {
        passwordError = message;
        renderPassword(false);
      } else if (result.error === "wrong_password") {
        openPassword(ssid); // saved password no longer works: ask for it
        passwordError = message;
        renderPassword(false);
      } else {
        renderWifiPanel();
        window.bpToast?.(message);
      }
    }

    async function disconnectWifi() {
      if (wifiBusy) return;
      wifiBusy = true;
      renderWifiButton();
      renderWifiPanel();
      try { await wifiPost({ action: "disconnect" }); } catch (error) { /* shown by the status refresh */ }
      wifiBusy = false;
      await refreshWifi();
      renderWifiPanel();
      window.bpToast?.(translate("wifiDisconnectedToast"));
    }

    wifiButton.addEventListener("click", openWifi);
    wifiOverlay.addEventListener("click", (event) => { if (event.target === wifiOverlay && !wifiBusy) closeWifi(); });
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape" || wifiOverlay.hidden || wifiBusy) return;
      if (!wifiPasswordView.hidden) backToPanel(); else closeWifi();
    });
    document.querySelectorAll(".lang-btn").forEach((button) => button.addEventListener("click", () => setTimeout(() => {
      renderWifiButton();
      if (wifiOverlay.hidden) return;
      if (!wifiPasswordView.hidden) renderPassword(false); else renderWifiPanel();
    }, 0)));
    refreshWifi();
    // Each check starts a small helper on the Pi: every 60 s normally, every 5 s with the panel open
    // Without the Wi-Fi guard (older install), check the Wi-Fi itself every 60 s
    setInterval(() => { if (wifiOverlay.hidden && !(live && live.wifi)) refreshWifi(); }, 60000);
    setInterval(() => { if (!wifiOverlay.hidden && !wifiBusy) refreshWifi(); }, 5000);

    // ── Wi-Fi reminder banner + backup progress (kiosk only) ──
    // Reads kiosk_status.php (two small files written by the Wi-Fi guard and the
    // backup): cheap enough to ask every 1-2 s while connected.
    Object.assign(WIFI_ICONS, {
      upload: '<path d="M12 13v8"></path><path d="m8 17 4-4 4 4"></path><path d="M4.39 15.39A5 5 0 0 1 7 6.1 7 7 0 0 1 20 9.5a4.5 4.5 0 0 1-1.62 8.68"></path>',
      checkCircle: '<circle cx="12" cy="12" r="10"></circle><path d="m8 12 3 3 5-6"></path>',
      clock: '<circle cx="12" cy="12" r="10"></circle><path d="M12 6v6l4 2"></path>',
      wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>'
    });
    const banner = document.getElementById("wifiBanner");
    let live = null;            // last kiosk_status.php answer
    let clockOffset = 0;        // server time - local time (ms)
    let shownPercent = 0;
    let lastAutoOffSeen = null;
    let pollTimer = null;

    const serverNow = () => (Date.now() + clockOffset) / 1000;
    const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };

    function bannerState() {
      const w = live && live.wifi;
      if (!w || !w.connected) return null;
      const b = (live && live.backup) || {};
      const now = serverNow();
      const fresh = b.at && now - b.at < 300;
      if (b.state === "sending" && fresh) return "sending";
      if (w.maintenance) return "maintenance";
      if (w.reason === "limit" && w.deadline && w.deadline - now <= (w.warnBefore || 120)) return "limit";
      if (b.state === "sent" && w.autoOffAt && w.since && b.at >= w.since) return "sent";
      if (b.state === "failed" && w.since && b.at >= w.since) return "failed";
      return "connected";
    }

    async function disconnectNow() { await disconnectWifi(); pollLive(); }

    async function bannerPost(action) {
      try { await wifiPost({ action }); } catch (error) { /* the next status shows the result */ }
      pollLive(1000); // the guard needs a moment to apply it: check again shortly
    }

    function bannerButton(label, kind, onClick) {
      const button = el("button", `btn btn--${kind}`, label);
      button.type = "button";
      button.addEventListener("click", onClick);
      return button;
    }

    function renderBanner() {
      const state = bannerState();
      const w = live && live.wifi;
      const b = (live && live.backup) || {};
      const now = serverNow();
      if (!state) {
        if (!banner.hidden) { banner.hidden = true; banner.replaceChildren(); updateBannerHeight(); }
        return;
      }
      const look = { connected: "warn", limit: "warn", sending: "info", maintenance: "info", sent: "ok", failed: "error" }[state];
      const icon = { connected: "strong", limit: "clock", sending: "upload", maintenance: "wrench", sent: "checkCircle", failed: "alert" }[state];
      let title, message;
      const actions = [];
      if (state === "connected") {
        title = translate("bannerConnectedTitle", w.ssid || "");
        message = translate("bannerConnectedMsg", Math.max(1, Math.ceil((w.limitAt - now) / 60)));
        actions.push(bannerButton(translate("bannerDisconnect"), "primary", disconnectNow));
      } else if (state === "limit") {
        title = translate("bannerLimitTitle", mmss(w.deadline - now));
        message = translate("bannerLimitMsg");
        actions.push(bannerButton(translate("bannerStayMore"), "secondary", () => bannerPost("stay")));
        actions.push(bannerButton(translate("bannerDisconnect"), "primary", disconnectNow));
      } else if (state === "sending") {
        title = translate("bannerSendingTitle");
        message = translate("bannerSendingMsg", b.pending || 1);
      } else if (state === "maintenance") {
        title = translate("bannerMaintTitle");
        message = translate("bannerMaintMsg");
        actions.push(bannerButton(translate("bannerDisconnect"), "primary", disconnectNow));
      } else if (state === "sent") {
        title = translate("bannerSentTitle");
        message = translate("bannerSentMsg", mmss(w.autoOffAt - now));
        actions.push(bannerButton(translate("bannerStay"), "secondary", () => bannerPost("stay")));
        actions.push(bannerButton(translate("bannerDisconnect"), "primary", disconnectNow));
      } else {
        title = translate("bannerFailedTitle");
        message = translate("bannerFailedMsg");
        actions.push(bannerButton(translate("bannerRetry"), "secondary", () => bannerPost("push")));
      }

      // Same state as before: only update the texts (keeps the progress bar animating smoothly)
      if (banner.dataset.state === state && !banner.hidden) {
        banner.querySelector(".wifi-banner-title").textContent = title;
        banner.querySelector(".wifi-banner-msg").textContent = message;
        if (state === "sending") updateProgress(b.percent || 0);
        return;
      }
      banner.dataset.state = state;
      banner.className = `wifi-banner wifi-banner--${look}`;
      banner.replaceChildren();
      const row = el("div", "wifi-banner-row");
      row.insertAdjacentHTML("beforeend", wifiIcon(icon, 26));
      const text = el("div", "wifi-banner-text");
      text.append(el("div", "wifi-banner-title", title), el("div", "wifi-banner-msg", message));
      row.appendChild(text);
      if (state === "sending") row.appendChild(el("div", "wifi-banner-percent", "0 %"));
      if (actions.length) { const box = el("div", "wifi-banner-actions"); box.append(...actions); row.appendChild(box); }
      banner.appendChild(row);
      if (state === "sending") {
        const track = el("div", "wifi-banner-track");
        track.setAttribute("role", "progressbar");
        track.setAttribute("aria-valuemin", "0");
        track.setAttribute("aria-valuemax", "100");
        track.appendChild(el("div", "wifi-banner-fill"));
        banner.appendChild(track);
        shownPercent = 0;
        updateProgress(b.percent || 0);
      }
      banner.hidden = false;
      updateBannerHeight();
    }

    function updateProgress(percent) {
      shownPercent = Math.max(shownPercent, Math.min(100, Math.round(percent))); // never goes backwards
      const fill = banner.querySelector(".wifi-banner-fill");
      const label = banner.querySelector(".wifi-banner-percent");
      const track = banner.querySelector(".wifi-banner-track");
      if (fill) fill.style.width = `${shownPercent}%`;
      if (label) label.textContent = `${shownPercent} %`;
      if (track) track.setAttribute("aria-valuenow", String(shownPercent));
    }

    function updateBannerHeight() {
      const h = banner.hidden ? 0 : banner.offsetHeight + 12;
      document.documentElement.style.setProperty("--banner-h", `${h}px`);
    }

    async function pollLive(nextIn = null) {
      clearTimeout(pollTimer);
      try {
        const response = await fetch("kiosk_status.php", { cache: "no-store" });
        const data = await response.json();
        if (data && data.success) {
          live = data;
          clockOffset = data.now * 1000 - Date.now();
          const w = data.wifi;
          if (w) {
            // the header Wi-Fi button follows the guard (no need to start the helper)
            wifi = Object.assign({}, wifi || {}, { available: true, state: w.connected ? "connected" : "disconnected", ssid: w.ssid, signal: w.signal });
            renderWifiButton();
            if (lastAutoOffSeen !== null && w.lastAutoOff && w.lastAutoOff !== lastAutoOffSeen) {
              window.bpToast?.(translate("wifiAutoOffToast"));
              if (!wifiOverlay.hidden && wifiPasswordView.hidden) renderWifiPanel();
            }
            lastAutoOffSeen = w.lastAutoOff || 0;
          }
          renderBanner();
        }
      } catch (error) {
        // keep the last state
      }
      const state = bannerState();
      pollTimer = setTimeout(() => pollLive(), nextIn || (state === "sending" ? 1000 : state ? 2000 : 8000));
    }

    // Countdowns tick every second between status checks
    setInterval(() => { if (!banner.hidden) renderBanner(); }, 1000);
    window.addEventListener("resize", updateBannerHeight);
    document.querySelectorAll(".lang-btn").forEach((button) => button.addEventListener("click", () => setTimeout(() => {
      banner.dataset.state = "";
      renderBanner();
    }, 0)));
    pollLive();
  })();

  const rowFragment = document.createDocumentFragment();
  for (let rowNumber = 1; rowNumber <= 170; rowNumber += 1) {
    const option = document.createElement("div");
    option.className = "row-wheel-option";
    option.dataset.row = String(rowNumber);
    option.setAttribute("role", "option");
    option.setAttribute("aria-selected", "false");
    option.textContent = String(rowNumber);
    rowFragment.append(option);
  }
  rowWheel.append(rowFragment);

  function updateRowSelection() {
    const rowNumber = Math.min(
      170,
      Math.max(1, Math.round(rowWheel.scrollTop / 40) + 1),
    );
    rowInput.value = String(rowNumber);
    rowDisplay.textContent = String(rowNumber);
    rowPickerSelection.textContent = String(rowNumber);
    rowWheel.querySelectorAll(".row-wheel-option").forEach((option) => {
      const selected = Number(option.dataset.row) === rowNumber;
      option.classList.toggle("selected", selected);
      option.setAttribute("aria-selected", String(selected));
    });
  }

  document.getElementById("expiryForm").addEventListener("reset", () => {
    window.setTimeout(() => {
      rowWheel.scrollTop = (Number(rowInput.value || 1) - 1) * 40;
      updateRowSelection();
    }, 0);
  });

  rowWheel.addEventListener("scroll", () => {
    if (rowScrollFrame) return;
    rowScrollFrame = true;
    window.requestAnimationFrame(() => {
      updateRowSelection();
      rowScrollFrame = false;
    });
  });

  rowWheel.addEventListener("click", (event) => {
    const option = event.target.closest(".row-wheel-option");
    if (!option) return;
    rowWheel.scrollTo({
      top: (Number(option.dataset.row) - 1) * 40,
      behavior: "smooth",
    });
  });

  function closeRowPicker() {
    rowPickerOverlay.hidden = true;
    rowPickerTrigger.focus({ preventScroll: true });
  }

  // Shelf row is typed on the number pad, like the product ID (owner request).
  const rowEntry = document.getElementById("expiryRowEntry");
  const ROW_MAX = 170;
  function syncRowFromEntry() {
    const n = parseInt(rowEntry.value, 10);
    if (Number.isFinite(n) && n >= 1) {
      const row = String(Math.min(n, ROW_MAX));
      rowInput.value = row;
      rowDisplay.textContent = row;
    }
  }
  rowEntry.addEventListener("input", syncRowFromEntry);
  rowPickerTrigger.addEventListener("click", () => {
    rowEntry.value = "";
    openKeyboard(rowEntry, rowPickerTrigger);
  });
  document.getElementById("expiryForm").addEventListener("reset", () => {
    setTimeout(() => { rowEntry.value = ""; rowDisplay.textContent = rowInput.value || "1"; }, 0);
  });
  rowPickerClose.addEventListener("click", closeRowPicker);
  rowPickerOverlay.addEventListener("click", (event) => {
    if (event.target === rowPickerOverlay) closeRowPicker();
  });

  function localDateKey(year, month, day) {
    return `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  }

  function renderCalendar() {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    calendarTitle.textContent = calendarMonth.toLocaleDateString(
      translate("locale"),
      { month: "long", year: "numeric" },
    );
    calendarDays.replaceChildren();

    const firstWeekday = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const today = new Date();
    const todayKey = localDateKey(
      today.getFullYear(),
      today.getMonth(),
      today.getDate(),
    );

    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;
    for (let index = 0; index < totalCells; index += 1) {
      const day = index - firstWeekday + 1;
      if (day < 1 || day > daysInMonth) {
        const emptyCell = document.createElement("span");
        emptyCell.className = "calendar-empty";
        calendarDays.append(emptyCell);
        continue;
      }

      const dateKey = localDateKey(year, month, day);
      const button = document.createElement("button");
      button.type = "button";
      button.className = "calendar-day";
      button.dataset.date = dateKey;
      button.textContent = String(day);
      button.setAttribute(
        "aria-label",
        new Date(year, month, day).toLocaleDateString(translate("locale"), {
          dateStyle: "full",
        }),
      );
      if (dateKey === todayKey) button.classList.add("today");
      if (calendarTarget && calendarTarget.value === dateKey) button.classList.add("selected");
      calendarDays.append(button);
    }
  }

  function openCalendar(input) {
    calendarTarget = input;
    const selectedParts = input.value.match(
      /^(\d{4})-(\d{2})-(\d{2})$/,
    );
    calendarMonth = selectedParts
      ? new Date(Number(selectedParts[1]), Number(selectedParts[2]) - 1, 1)
      : new Date(new Date().getFullYear(), new Date().getMonth(), 1);
    renderCalendar();
    keyboardOverlay.hidden = true;
    calendarOverlay.hidden = false;
  }
  expiryDateInput.addEventListener("click", () => openCalendar(expiryDateInput));
  ["filterFrom", "filterTo"].forEach((id) => {
    const input = document.getElementById(id);
    if (input) input.addEventListener("click", () => openCalendar(input));
  });

  calendarOverlay.addEventListener("click", (event) => {
    if (
      event.target === calendarOverlay ||
      event.target.closest("[data-calendar-action='close']")
    ) {
      calendarOverlay.hidden = true;
      (calendarTarget || expiryDateInput).focus({ preventScroll: true });
      return;
    }

    const monthButton = event.target.closest("[data-calendar-move]");
    if (monthButton) {
      calendarMonth.setMonth(
        calendarMonth.getMonth() + Number(monthButton.dataset.calendarMove),
      );
      renderCalendar();
      return;
    }

    const dayButton = event.target.closest("button[data-date]");
    if (dayButton) {
      const target = calendarTarget || expiryDateInput;
      target.value = dayButton.dataset.date;
      target.dispatchEvent(new Event("change", { bubbles: true }));
      calendarOverlay.hidden = true;
      target.focus({ preventScroll: true });
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTouchOverlays();
  });

  document.querySelectorAll(".lang-btn").forEach((button) => {
    button.addEventListener("click", () => {
      window.setTimeout(() => {
        if (
          keyboardTarget &&
          !keyboardOverlay.hidden &&
          keyboardType === "text"
        ) {
          keyboardLanguage = button.dataset.lang;
          const fieldKey =
            keyboardTarget.id === "expiryProductName"
              ? "productName"
              : keyboardTarget.id === "expiryRowEntry"
                ? "rowNumber"
                : "productId";
          keyboardTitle.textContent = translate(
            "keyboardTitle",
            translate(fieldKey),
          );
          renderKeyboard();
        }
        if (!calendarOverlay.hidden) renderCalendar();
      }, 0);
    });
  });
})();

// Language: one button showing the current language, opening a small menu.
(function () {
  const toggle = document.getElementById("langToggle");
  const menu = document.getElementById("langMenu");
  const current = document.getElementById("langCurrent");
  if (!toggle || !menu) return;
  const items = [...menu.querySelectorAll(".lang-btn")];
  const toggleLabel = { fr: "Langue", nl: "Taal", en: "Language" };

  function sync() {
    const active = menu.querySelector(".lang-btn.active") || items[0];
    current.textContent = active.dataset.lang.toUpperCase();
    const name = active.querySelector(".lang-name")?.textContent || "";
    toggle.setAttribute("aria-label", `${toggleLabel[active.dataset.lang] || "Language"} : ${name}`);
    menu.setAttribute("aria-label", toggleLabel[active.dataset.lang] || "Language");
    items.forEach((item) => item.setAttribute("aria-checked", String(item === active)));
  }

  function open() {
    menu.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    (menu.querySelector(".lang-btn.active") || items[0]).focus({ preventScroll: true });
  }

  function close(focusToggle) {
    if (menu.hidden) return;
    menu.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    if (focusToggle) toggle.focus({ preventScroll: true });
  }

  toggle.addEventListener("click", () => (menu.hidden ? open() : close(true)));
  // The language buttons keep their own handlers; here we only close and update the label
  items.forEach((item) => item.addEventListener("click", () => setTimeout(() => { sync(); close(true); }, 0)));
  document.addEventListener("pointerdown", (event) => {
    if (!menu.hidden && !menu.contains(event.target) && !toggle.contains(event.target)) close(false);
  });
  document.addEventListener("keydown", (event) => {
    if (menu.hidden) return;
    if (event.key === "Escape") close(true);
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const i = items.indexOf(document.activeElement);
      const next = event.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[next].focus();
    }
  });
  // Language changes from elsewhere (e.g. the on-screen keyboard's language key)
  new MutationObserver(sync).observe(menu, { subtree: true, attributes: true, attributeFilter: ["class"] });
  sync();
})();
