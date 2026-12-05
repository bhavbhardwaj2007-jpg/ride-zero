// Ride Zero — real place search + real route distance + estimated fares + deep links.
// Free services used: Photon (place search) and the OSRM demo server (route).
// Both are fine for testing; for a public launch use your own keys/servers.

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const form = $("#ride-form");
const results = $("#results");
const statsBox = $("#stats");
const faresBox = $("#fares");
const routeSummary = $("#route-summary");
const actions = $("#actions");
const routeNote = $("#route-note");
const formError = $("#form-error");
const submitBtn = $("#submit-btn");
const pickupInput = $("#pickup");
const dropInput = $("#drop");

const esc = (t) => String(t).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const shortName = (label) => String(label).split(",")[0].trim();
const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ---------------------------------------------------------
   Place search (Photon) + accessible autocomplete
   --------------------------------------------------------- */
async function searchPlaces(q) {
  // bbox limits results to India
  const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=5&bbox=68.1,6.7,97.4,35.7`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("search failed");
  const data = await res.json();
  return data.features.map((f) => {
    const p = f.properties;
    const parts = [...new Set([p.name, p.street, p.district, p.city, p.state].filter(Boolean))];
    return {
      label: parts.join(", "),
      title: parts[0] || "Unnamed place",
      sub: parts.slice(1).join(", "),
      lat: f.geometry.coordinates[1],
      lon: f.geometry.coordinates[0],
    };
  });
}

function setupAutocomplete(input, list) {
  let timer, places = [], active = -1;

  const close = () => {
    list.hidden = true; list.innerHTML = ""; places = []; active = -1;
    input.setAttribute("aria-expanded", "false");
    input.removeAttribute("aria-activedescendant");
  };
  const setActive = (i) => {
    const items = $$("li", list);
    items.forEach((li, j) => li.classList.toggle("active", j === i));
    active = i;
    if (i >= 0 && items[i]) {
      input.setAttribute("aria-activedescendant", items[i].id);
      items[i].scrollIntoView({ block: "nearest" });
    } else input.removeAttribute("aria-activedescendant");
  };
  const choose = (i) => {
    const p = places[i];
    if (!p) return;
    input.value = p.label;
    input.dataset.lat = p.lat;
    input.dataset.lon = p.lon;
    close();
    // Move on to the next empty field for a smooth flow
    if (input === pickupInput && !dropInput.value) dropInput.focus();
  };

  input.addEventListener("input", () => {
    delete input.dataset.lat; delete input.dataset.lon;
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 3) return close();
    timer = setTimeout(async () => {
      try {
        const found = await searchPlaces(q);
        if (input.value.trim() !== q) return; // a newer query replaced this one
        places = found;
        active = -1;
        list.innerHTML = places.map((p, i) =>
          `<li role="option" id="${list.id}-${i}"><span class="s-title">${esc(p.title)}</span>${p.sub ? `<span class="s-sub">${esc(p.sub)}</span>` : ""}</li>`
        ).join("");
        list.hidden = places.length === 0;
        input.setAttribute("aria-expanded", String(places.length > 0));
        $$("li", list).forEach((li, i) => {
          li.addEventListener("pointerdown", (e) => { e.preventDefault(); choose(i); });
          li.addEventListener("pointermove", () => { if (active !== i) setActive(i); });
        });
      } catch { close(); }
    }, 300);
  });

  input.addEventListener("keydown", (e) => {
    if (list.hidden) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((active + 1) % places.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((active - 1 + places.length) % places.length); }
    else if (e.key === "Enter" && active >= 0) { e.preventDefault(); choose(active); }
    else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", () => setTimeout(close, 150));
}

setupAutocomplete(pickupInput, $("#pickup-list"));
setupAutocomplete(dropInput, $("#drop-list"));

// Swap pickup and drop
$("#swap").addEventListener("click", (e) => {
  const btn = e.currentTarget;
  const grab = (i) => ({ v: i.value, lat: i.dataset.lat, lon: i.dataset.lon });
  const put = (i, s) => { i.value = s.v; s.lat ? (i.dataset.lat = s.lat) : delete i.dataset.lat; s.lon ? (i.dataset.lon = s.lon) : delete i.dataset.lon; };
  const a = grab(pickupInput), b = grab(dropInput);
  put(pickupInput, b); put(dropInput, a);
  btn.classList.toggle("flip");
});

/* ---------------------------------------------------------
   Current location (browser Geolocation API; needs HTTPS or localhost)
   --------------------------------------------------------- */
const locateBtn = $("#use-current-location");
const locateLabel = $("#locate-label");
const locationStatus = $("#location-status");

async function reverseGeocode(lat, lon) {
  try {
    const res = await fetch(`https://photon.komoot.io/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}`);
    if (!res.ok) throw new Error("Reverse geocoding unavailable");
    const data = await res.json();
    const feature = data.features && data.features[0];
    if (!feature) return "My current location";
    const p = feature.properties || {};
    const parts = [p.name, p.street, p.suburb, p.city || p.town || p.village, p.state].filter(Boolean);
    return [...new Set(parts)].join(", ") || "My current location";
  } catch {
    return "My current location";
  }
}

const resetLocateBtn = () => { locateBtn.disabled = false; locateLabel.textContent = "Use my current location"; };

locateBtn.addEventListener("click", () => {
  locationStatus.textContent = "";
  if (!("geolocation" in navigator)) {
    locationStatus.textContent = "Location is not supported by this browser.";
    return;
  }
  locateBtn.disabled = true;
  locateLabel.textContent = "Finding your location…";

  navigator.geolocation.getCurrentPosition(async (position) => {
    const { latitude: lat, longitude: lon } = position.coords;
    const label = await reverseGeocode(lat, lon);
    pickupInput.value = label;
    pickupInput.dataset.lat = String(lat);
    pickupInput.dataset.lon = String(lon);
    locationStatus.textContent = "Pickup set.";
    resetLocateBtn();
    if (!dropInput.value) dropInput.focus();
  }, (error) => {
    const messages = {
      1: "Location permission was denied. Allow it in your browser settings and try again.",
      2: "Your location could not be determined. Check GPS or network and retry.",
      3: "Location request timed out. Please try again.",
    };
    locationStatus.textContent = messages[error.code] || "Unable to get your location. Please try again.";
    resetLocateBtn();
  }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
});

/* ---------------------------------------------------------
   Route + estimated fares
   --------------------------------------------------------- */
function haversineKm(a, b) {
  const r = (d) => (d * Math.PI) / 180;
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lon - a.lon) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

async function getRoute(a, b) {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${a.lon},${a.lat};${b.lon},${b.lat}?overview=full&geometries=geojson`;
    const res = await fetch(url);
    const data = await res.json();
    const route = data.routes[0];
    return { km: route.distance / 1000, min: Math.round(route.duration / 60), approx: false, geo: route.geometry.coordinates.map(([x, y]) => [y, x]) };
  } catch {
    const km = haversineKm(a, b) * 1.3; // rough road factor
    return { km, min: Math.round((km / 25) * 60), approx: true };
  }
}

function uberLink(a, b) {
  const q = (k, v) => `${k}=${encodeURIComponent(v)}`;
  return "https://m.uber.com/ul/?action=setPickup&" + [
    q("pickup[latitude]", a.lat), q("pickup[longitude]", a.lon), q("pickup[nickname]", a.label),
    q("dropoff[latitude]", b.lat), q("dropoff[longitude]", b.lon), q("dropoff[nickname]", b.label),
  ].join("&");
}

// These are transparent planning assumptions, NOT official provider tariffs or live quotes.
// Tune these ranges for your launch city after collecting verified fare samples.
const estimateRates = {
  Bike: {
    Uber:   { base: [20, 30], perKm: [5, 8] },
    Ola:    { base: [20, 30], perKm: [5, 8] },
    Rapido: { base: [15, 25], perKm: [4, 7] },
  },
  Auto: {
    Uber:   { base: [25, 35], perKm: [9, 13] },
    Ola:    { base: [25, 35], perKm: [9, 13] },
    Rapido: { base: [20, 30], perKm: [8, 12] },
  },
  Car: {
    Uber:   { base: [45, 65], perKm: [12, 17] },
    Ola:    { base: [45, 65], perKm: [12, 18] },
    Rapido: { base: [40, 60], perKm: [11, 16] },
  },
};

const providers = [
  { name: "Uber", href: (a, b) => uberLink(a, b) },
  { name: "Ola", href: () => "https://book.olacabs.com/" },
  { name: "Rapido", href: () => "https://www.rapido.bike/" },
];

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
const money = (n) => `₹${inr.format(Math.round(n))}`;
const arrowUpRight = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9"/></svg>';

function setLoading(on) {
  submitBtn.disabled = on;
  submitBtn.classList.toggle("loading", on);
  $(".btn-label", submitBtn).textContent = on ? "Finding route…" : "Compare rides";
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  formError.hidden = true;

  const vehicle = $('input[name="vehicle"]:checked').value;
  if (!pickupInput.dataset.lat || !dropInput.dataset.lat) {
    formError.textContent = "Please pick both places from the suggestion list.";
    formError.hidden = false;
    return;
  }
  const a = { label: pickupInput.value.trim(), lat: +pickupInput.dataset.lat, lon: +pickupInput.dataset.lon };
  const b = { label: dropInput.value.trim(), lat: +dropInput.dataset.lat, lon: +dropInput.dataset.lon };

  setLoading(true);
  let route;
  try { route = await getRoute(a, b); } finally { setLoading(false); }

  routeSummary.textContent = `${shortName(a.label)} → ${shortName(b.label)}`;
  routeSummary.title = `${a.label} → ${b.label}`;

  const hrs = Math.floor(route.min / 60);
  const timeValue = hrs ? `${hrs} h ${route.min % 60}` : `~${route.min}`;
  statsBox.innerHTML = `
    <div class="stat"><span class="stat-value">${route.km.toFixed(1)}<small>km</small></span><span class="stat-label">${route.approx ? "Approximate road distance" : "Road distance"}</span></div>
    <div class="stat"><span class="stat-value">${timeValue}<small>min</small></span><span class="stat-label">Estimated travel time</span></div>`;

  faresBox.innerHTML = providers.map((p, i) => {
    const r = estimateRates[vehicle][p.name];
    const low = r.base[0] + route.km * r.perKm[0];
    const high = r.base[1] + route.km * r.perKm[1];
    return `<li class="fare" style="--i:${i}">
      <span class="fare-name">${p.name}</span>
      <span class="fare-price">${money(low)}–${money(high)}</span>
      <span class="fare-sub">${esc(vehicle)} · ${money(r.base[0])}–${money(r.base[1])} base + ${money(r.perKm[0])}–${money(r.perKm[1])}/km</span>
      <a class="fare-open" href="${p.href(a, b)}" target="_blank" rel="noopener">Open ${p.name} ${arrowUpRight}</a>
    </li>`;
  }).join("");

  actions.innerHTML = `
    <a class="pill" href="https://www.google.com/maps/dir/?api=1&origin=${a.lat},${a.lon}&destination=${b.lat},${b.lon}" target="_blank" rel="noopener">View on Google Maps</a>
    <button class="pill" type="button" id="copy-route">Copy route</button>`;
  $("#copy-route").addEventListener("click", (e) => {
    const btn = e.currentTarget;
    navigator.clipboard?.writeText(`${a.label} → ${b.label}`).catch(() => {});
    btn.textContent = "Copied";
    setTimeout(() => { btn.textContent = "Copy route"; }, 2000);
  });

  routeNote.textContent = "Estimates are calculated from editable sample rates, not live quotes from Uber, Ola or Rapido, and may change with city, traffic, waiting, demand, taxes and availability. Open each app to confirm the actual fare. Ride Zero is independent and not affiliated with these providers.";

  // Re-trigger the entrance animation on every search
  results.hidden = true; void results.offsetHeight; results.hidden = false;
  drawMap(a, b, route);
  saveRecent(a, b);
  results.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth", block: "start" });
});

/* ---------------------------------------------------------
   Map (Leaflet + OpenStreetMap tiles)
   --------------------------------------------------------- */
let map, layer;
function drawMap(a, b, route) {
  $("#map").hidden = !window.L; // no empty box if the map library could not load
  if (!window.L) return;
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false, zoomControl: true });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: "© OpenStreetMap contributors" }).addTo(map);
  }
  if (layer) layer.remove();
  const css = getComputedStyle(document.documentElement);
  const accent = css.getPropertyValue("--btn").trim() || "#0066f5";
  const pts = route.geo || [[a.lat, a.lon], [b.lat, b.lon]];
  layer = L.layerGroup([
    L.polyline(pts, { color: accent, weight: 5, lineCap: "round", lineJoin: "round", dashArray: route.geo ? null : "8 8" }),
    L.circleMarker([a.lat, a.lon], { radius: 8, color: "#fff", weight: 3, fillColor: accent, fillOpacity: 1 }).bindTooltip("Pickup"),
    L.circleMarker([b.lat, b.lon], { radius: 8, color: "#fff", weight: 3, fillColor: "#1d1d1f", fillOpacity: 1 }).bindTooltip("Drop"),
  ]).addTo(map);
  setTimeout(() => { map.invalidateSize(); map.fitBounds(L.latLngBounds(pts), { padding: [32, 32] }); }, 100);
}

/* ---------------------------------------------------------
   Recent searches (kept in this browser only)
   --------------------------------------------------------- */
const recentBox = $("#recent");
const getRecent = () => { try { return JSON.parse(localStorage.getItem("recent") || "[]"); } catch { return []; } };
function saveRecent(a, b) {
  const list = [{ a, b }, ...getRecent().filter((r) => r.a.label !== a.label || r.b.label !== b.label)].slice(0, 3);
  try { localStorage.setItem("recent", JSON.stringify(list)); } catch {}
  showRecent();
}
function showRecent() {
  const list = getRecent();
  recentBox.innerHTML = list.length ? '<span class="recent-label">Recent</span>' : "";
  list.forEach((r) => {
    const chip = document.createElement("button");
    chip.type = "button"; chip.className = "chip";
    chip.textContent = `${shortName(r.a.label)} → ${shortName(r.b.label)}`;
    chip.title = `${r.a.label} → ${r.b.label}`;
    chip.addEventListener("click", () => {
      [[pickupInput, r.a], [dropInput, r.b]].forEach(([i, p]) => { i.value = p.label; i.dataset.lat = p.lat; i.dataset.lon = p.lon; });
    });
    recentBox.appendChild(chip);
  });
}
showRecent();

/* ---------------------------------------------------------
   Theme (remembers choice)
   --------------------------------------------------------- */
const themeBtn = $("#theme-toggle");
const paintTheme = () => {
  const dark = document.documentElement.dataset.theme === "dark";
  themeBtn.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme");
};
paintTheme();
themeBtn.addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try { localStorage.setItem("theme", next); } catch {}
  paintTheme();
  if (map && layer) { // recolour the route line for the new theme
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--btn").trim();
    layer.eachLayer((l) => { if (l.setStyle) l.setStyle(l instanceof L.Polyline && !(l instanceof L.CircleMarker) ? { color: accent } : {}); });
  }
});

/* ---------------------------------------------------------
   Navigation: scrolled border + mobile menu
   --------------------------------------------------------- */
const nav = $("#nav");
const menuBtn = $("#menu-btn");
const onScroll = () => nav.classList.toggle("scrolled", window.scrollY > 8);
onScroll();
addEventListener("scroll", onScroll, { passive: true });

const setMenu = (open) => {
  document.body.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
};
menuBtn.addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
$$("#nav-links a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
addEventListener("keydown", (e) => { if (e.key === "Escape") setMenu(false); });
matchMedia("(min-width: 861px)").addEventListener("change", (e) => { if (e.matches) setMenu(false); });

/* ---------------------------------------------------------
   Scroll reveal (staggered inside [data-stagger] groups)
   --------------------------------------------------------- */
$$("[data-stagger]").forEach((group) => $$(".reveal", group).forEach((el, i) => el.style.setProperty("--i", i)));
if ("IntersectionObserver" in window) {
  const io = new IntersectionObserver((entries) => entries.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
  }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" });
  $$(".reveal").forEach((el) => io.observe(el));
} else {
  $$(".reveal").forEach((el) => el.classList.add("in"));
}

/* ---------------------------------------------------------
   FAQ accordion (smooth height, one open at a time)
   --------------------------------------------------------- */
$$(".faq-item").forEach((item) => {
  const q = $(".faq-q", item);
  q.addEventListener("click", () => {
    const open = !item.classList.contains("open");
    $$(".faq-item.open").forEach((o) => { if (o !== item) { o.classList.remove("open"); $(".faq-q", o).setAttribute("aria-expanded", "false"); } });
    item.classList.toggle("open", open);
    q.setAttribute("aria-expanded", String(open));
  });
});
