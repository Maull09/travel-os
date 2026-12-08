const apiUrl = process.env.API_URL ?? "http://127.0.0.1:8080";

const config = {
  async rewrites() {
    return [{ source: "/api/v1/:path*", destination: `${apiUrl}/api/v1/:path*` }];
  },
};

export default config;
