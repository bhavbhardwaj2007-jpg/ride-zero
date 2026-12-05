RIDE ZERO — STARTER WEBSITE (redesigned)

Plain HTML, CSS and JavaScript. No build step.

HOW TO RUN
1. Extract the ZIP file.
2. Open the folder and double-click index.html (Chrome or Edge).
   Better: open the folder in VS Code and use Live Server.
   Deploying to Vercel/Netlify/GitHub Pages: upload the whole folder as-is.

FILES
- index.html : page structure
- style.css  : all design (colours/spacing are variables at the top of the file)
- script.js  : place search (Photon), route (OSRM), fare estimates, map, menu, animations
- assets/    : logo files (mark, wordmark light/dark, full logo, icons, social image)
- favicon.ico

DESIGN NOTES
- One accent colour taken from the logo (--accent / --btn in style.css).
- Light and dark themes (follows the device; the moon/sun button overrides it).
- Motion respects "reduce motion" accessibility settings.

LOGO FILES (assets/)
- logo-mark.png        the Z + pin symbol (transparent)
- wordmark-light.png   "RideZero" for light backgrounds
- wordmark-dark.png    "RideZero" for dark backgrounds
- logo-full.png        stacked logo (transparent)
- og-image.png         link-preview image (1200x630)
- favicon / app icons  favicon.ico, favicon-32.png, apple-touch-icon.png, icon-192.png, icon-512.png

IMPORTANT
- Needs internet: place search and routing use free public OpenStreetMap-based services
  meant for light testing; use your own keys/servers before a public launch.
- Fares shown are Ride Zero's own indicative estimates from sample rates, NOT live
  provider prices. Edit the `estimateRates` object near the top of script.js to tune them.
- This project does NOT connect to Uber, Ola or Rapido, does not book rides, and does not
  fetch live driver availability. Do not scrape provider apps or use private endpoints.
- "Ride Zero" is a working name; check domain and trademark availability before launch.
- "Use my current location" works on HTTPS (e.g. Vercel) or localhost, not from a file:// page.
