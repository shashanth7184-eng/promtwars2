/** @type {import('next').NextConfig} */
const nextConfig = {
  // Leaflet touches `window` immediately; strict-mode double-mount in dev
  // would initialise the map twice. Production builds are unaffected.
  reactStrictMode: false,
};
export default nextConfig;
