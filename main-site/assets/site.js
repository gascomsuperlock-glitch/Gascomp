// The only script on the static site. Pages work without it: the menu is a native <details>
// and the search variant lists every item.
(function () {
  "use strict";

  // Mobile menu: Escape closes it and returns focus, following a link closes it, and the
  // summary label says what activating it will do.
  var menu = document.querySelector("details.main-mobile-nav");
  if (menu) {
    var summary = menu.querySelector("summary");
    var label = function () {
      if (summary) summary.setAttribute("aria-label", menu.open ? "Tutup menu" : "Buka menu");
    };
    menu.addEventListener("toggle", label);
    menu.addEventListener("keydown", function (event) {
      if (event.key !== "Escape" || !menu.open) return;
      menu.open = false;
      if (summary) summary.focus();
    });
    menu.addEventListener("click", function (event) {
      var target = event.target;
      if (target && target.closest && target.closest("nav a[href]")) menu.open = false;
    });
    label();
  }

  // Search: the server rewrites `?q=` to the page that lists every item; matching titles stay
  // and the rest are removed, so the page holds only the results, as a server-rendered result
  // page would. The rule is the same as the server-side one it replaces: the title contains
  // the trimmed, lower-cased query.
  var query = (new URLSearchParams(window.location.search).get("q") || "").slice(0, 80);
  var needle = query.trim().toLocaleLowerCase();
  var input = document.querySelector('form.main-search input[name="q"]');
  if (input) input.value = query;
  // Only the page that lists every item carries the empty-state paragraph. Any other page with
  // cards (a paginated page, the home page) shows a subset and must be left alone.
  var empty = document.querySelector("[data-search-empty]");
  var list = document.querySelector("[data-search-list]");
  if (!empty || !list || !needle) return;
  var shown = 0;
  list.querySelectorAll("[data-search-item]").forEach(function (item) {
    var match = (item.getAttribute("data-search-text") || "").toLocaleLowerCase().includes(needle);
    if (match) shown += 1;
    else item.remove();
  });
  empty.textContent = "Tidak ada hasil untuk \u201c" + query + "\u201d.";
  empty.hidden = shown > 0;
  if (shown === 0) list.remove();
})();
