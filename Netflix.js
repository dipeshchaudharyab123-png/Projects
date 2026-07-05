/* ==========================================================================
   NETFLIX CLONE — SCRIPT
   ========================================================================== */

document.addEventListener("DOMContentLoaded", () => {
  initHeaderScroll();
  initSearch();
  initProfileDropdown();
  initNavLinks();
  initMobileNav();
  initRowArrows();
  initHeroButtons();
  initCardClicks();
  initEscapeKey();
});

/* --------------------------------------------------------------------------
   1. HEADER — solid background after scrolling past the hero
   -------------------------------------------------------------------------- */
function initHeaderScroll() {
  const header = document.getElementById("header");
  if (!header) return;

  let ticking = false;

  const updateHeader = () => {
    if (window.scrollY > 60) {
      header.classList.add("scrolled");
    } else {
      header.classList.remove("scrolled");
    }
    ticking = false;
  };

  window.addEventListener("scroll", () => {
    if (!ticking) {
      requestAnimationFrame(updateHeader);
      ticking = true;
    }
  });

  updateHeader(); // set correct state on load (e.g. page refreshed mid-scroll)
}

/* --------------------------------------------------------------------------
   2. SEARCH — click the icon to expand the input, click away to collapse
   -------------------------------------------------------------------------- */
function initSearch() {
  const searchBtn = document.querySelector(".search-btn");
  const searchInput = document.querySelector(".search-input");
  if (!searchBtn || !searchInput) return;

  searchBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    const isActive = searchInput.classList.toggle("active");
    if (isActive) searchInput.focus();
  });

  document.addEventListener("click", (e) => {
    const clickedInside =
      searchInput.contains(e.target) || searchBtn.contains(e.target);
    if (!clickedInside && !searchInput.value.trim()) {
      searchInput.classList.remove("active");
    }
  });

  searchInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && searchInput.value.trim()) {
      console.log("Searching for:", searchInput.value.trim());
      // Hook up a real search/filter function here later.
    }
  });
}

/* --------------------------------------------------------------------------
   3. PROFILE DROPDOWN — click avatar to toggle, click away to close
   -------------------------------------------------------------------------- */
function initProfileDropdown() {
  const profileMenu = document.querySelector(".profile-menu");
  const profileToggle = document.querySelector(".profile-toggle");
  if (!profileMenu || !profileToggle) return;

  profileToggle.addEventListener("click", (e) => {
    e.stopPropagation();
    profileMenu.classList.toggle("open");
  });

  document.addEventListener("click", (e) => {
    if (!profileMenu.contains(e.target)) {
      profileMenu.classList.remove("open");
    }
  });
}

/* --------------------------------------------------------------------------
   4. NAV LINKS — mark the clicked link as active
   -------------------------------------------------------------------------- */
function initNavLinks() {
  const links = document.querySelectorAll(".nav-links a");
  if (!links.length) return;

  links.forEach((link) => {
    link.addEventListener("click", (e) => {
      e.preventDefault();
      links.forEach((l) => l.classList.remove("active"));
      link.classList.add("active");

      // Sync the mobile dropdown so it matches
      const mobileSelect = document.querySelector(".mobile-nav select");
      if (mobileSelect) mobileSelect.value = link.textContent.trim();
    });
  });
}

/* --------------------------------------------------------------------------
   5. MOBILE NAV — dropdown stands in for the nav links on small screens
   -------------------------------------------------------------------------- */
function initMobileNav() {
  const mobileSelect = document.querySelector(".mobile-nav select");
  if (!mobileSelect) return;

  mobileSelect.addEventListener("change", (e) => {
    const links = document.querySelectorAll(".nav-links a");
    links.forEach((l) => {
      l.classList.toggle("active", l.textContent.trim() === e.target.value);
    });
    console.log("Navigate to:", e.target.value);
    // Hook up real page/section navigation here later.
  });
}

/* --------------------------------------------------------------------------
   6. ROW ARROWS — scroll each row's slider, and hide arrows at the ends
   -------------------------------------------------------------------------- */
function initRowArrows() {
  const rows = document.querySelectorAll(".row");

  rows.forEach((row) => {
    const slider = row.querySelector(".row-slider");
    const leftArrow = row.querySelector(".row-arrow-left");
    const rightArrow = row.querySelector(".row-arrow-right");
    if (!slider || !leftArrow || !rightArrow) return;

    const scrollDistance = () => slider.clientWidth * 0.9;

    const updateArrowVisibility = () => {
      const maxScroll = slider.scrollWidth - slider.clientWidth - 2; // small buffer
      leftArrow.style.visibility = slider.scrollLeft <= 0 ? "hidden" : "visible";
      rightArrow.style.visibility =
        slider.scrollLeft >= maxScroll ? "hidden" : "visible";
    };

    rightArrow.addEventListener("click", () => {
      slider.scrollBy({ left: scrollDistance(), behavior: "smooth" });
    });

    leftArrow.addEventListener("click", () => {
      slider.scrollBy({ left: -scrollDistance(), behavior: "smooth" });
    });

    slider.addEventListener("scroll", updateArrowVisibility);
    window.addEventListener("resize", updateArrowVisibility);

    updateArrowVisibility(); // hide the left arrow initially
  });
}

/* --------------------------------------------------------------------------
   7. HERO BUTTONS — Play / More Info placeholders
   -------------------------------------------------------------------------- */
function initHeroButtons() {
  const playBtn = document.querySelector(".btn-play");
  const infoBtn = document.querySelector(".btn-info");

  if (playBtn) {
    playBtn.addEventListener("click", () => {
      console.log("Play clicked — hook up a video player or modal here.");
    });
  }

  if (infoBtn) {
    infoBtn.addEventListener("click", () => {
      console.log("More Info clicked — hook up a details modal here.");
    });
  }
}

/* --------------------------------------------------------------------------
   8. CARDS — click a poster to log its title (stand-in for a details modal)
   -------------------------------------------------------------------------- */
function initCardClicks() {
  const cards = document.querySelectorAll(".card");

  cards.forEach((card) => {
    card.addEventListener("click", () => {
      const title = card.querySelector("img")?.alt || "Untitled";
      console.log("Card clicked:", title);
      // Hook up a details modal / preview player here later.
    });
  });
}

/* --------------------------------------------------------------------------
   9. ESCAPE KEY — close search and dropdown from anywhere
   -------------------------------------------------------------------------- */
function initEscapeKey() {
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;

    const searchInput = document.querySelector(".search-input");
    const profileMenu = document.querySelector(".profile-menu");

    if (searchInput && !searchInput.value.trim()) {
      searchInput.classList.remove("active");
    }
    if (profileMenu) {
      profileMenu.classList.remove("open");
    }
  });
}