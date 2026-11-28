/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Static export: `npm run build` writes plain files to ./dist, which the FastAPI
  // backend serves at http://<laptop>:8000/ (same origin as the API and WebSocket).
  output: "export",
  trailingSlash: true,        // /dashboard/ -> dashboard/index.html, which FastAPI serves
  images: { unoptimized: true },
};

export default nextConfig;
