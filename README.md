# Nodi Rokkha (নদী রক্ষা) — River Guard

*Nodi Rokkha* is a full-stack riverbank erosion early warning and community relief platform built for Bangladesh (*Jamuna, Padma, Meghna, and Teesta* river basins) by *Team CloudFire* for *Hack for Humanity 2026*.

## Live App
- *Portal:* https://nodi-rokkha-654275445845.asia-southeast1.run.app/

## Key Features
- *Interactive Erosion Observatory:* Live Leaflet map and risk dashboard combining CEGIS baselines, physical bank-retreat signals, and ML rainfall/settlement scoring with a safety override.
- *Google Earth Engine Integration:* Automated satellite sync (Sentinel-2 MNDWI, CHIRPS monsoon rainfall, GHSL population density) plus offline CSV upload support.
- *AI-Drafted & Automated Bangla SMS Alerts:* Sends concise UTF-8 Bengali warnings via a custom SMS API gateway (respecting rate limits) with an automatic 48-hour repeat rule for persistent critical zones.
- *Admin Warning & Member Roster:* Verified resident roster with phone numbers, NID details, zone matching, individual *Send SMS* buttons, *Send All* broadcast controls, and automatic model SMS history.
- *Full-Site English ↔️ বাংলা Toggle:* Header language switcher translating every page, modal, label, and dynamic database record into *Noto Sans Bengali* with browser and server caching.
- *Citizen Registration & NID Verification:* Authenticated helpers can batch-register riverside families who do not have smartphones or email.
- *No-Login Relief Fund & Community Reporting:* Anyone can send relief contributions (bKash, Nagad, Visa Card, Bank) or submit emergency riverbank situation reports with photos without registering.
- *River Conditions, Prevention Guide & Events:* Community-submitted river updates (moderated by admins), prevention tips/suggestions, volunteer event sign-ups, and an *Our Team* showcase.

## Tech Stack
- *Frontend:* React 19, TypeScript, Vite, Tailwind CSS, Leaflet
- *Backend:* Node.js, Express (server.ts), Zod validation, rate limiting, security headers
- *AI & Satellite:* Gemini API (@google/genai), Google Earth Engine REST API v1
- *Database & Auth:* Firebase Firestore & Firebase Authentication (hardened rules + ESLint security audit)
- *SMS Delivery:* Custom UTF-8 SMS API Gateway (X-API-Key)

## Team CloudFire
- *Sudipto Mondal* — Full-Stack Lead & Architecture
- *Md.Rafit* — AI & Satellite Data Engineer
- *Sinthia Bizu* — Community Research & Bangla Outreach
