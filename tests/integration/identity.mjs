import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

const origin = "http://127.0.0.1:3000";
const password = "synthetic travel account password";
const airline = "11111111-1111-4111-8111-111111111111";
const hotel = "22222222-2222-4222-8222-222222222222";

async function request(path, status, { method = "GET", json, cookie, requestOrigin = origin } = {}) {
  for (let attempt = 0; ; attempt++) {
    const headers = new Headers({ Origin: requestOrigin });
    if (json) headers.set("Content-Type", "application/json");
    if (cookie) headers.set("Cookie", cookie);
    const response = await fetch(origin + path, {
      method, headers, body: json && JSON.stringify(json), redirect: "manual",
      signal: AbortSignal.timeout(6000),
    });
    if (response.status === 429 && attempt < 4) {
      await setTimeout(1000);
      continue;
    }
    assert.equal(response.status, status, `${method} ${path} failed`);
    return response;
  }
}

async function login(type) {
  const response = await request("/api/v1/auth/login", 204, {
    method: "POST",
    json: { email: `identity-${type}@example.test`, password },
  });
  const cookie = response.headers.get("Set-Cookie");
  assert.match(cookie, /^travelos_session=[A-Za-z0-9_-]{43};/);
  assert.match(cookie, /; HttpOnly(?:;|$)/);
  assert.match(cookie, /; SameSite=Strict(?:;|$)/);
  return cookie.split(";")[0];
}

if (process.argv[2] === "register") {
  for (const type of ["airline", "hotel", "admin", "customer"]) {
    await request("/api/v1/auth/register", 204, {
      method: "POST",
      json: { email: `identity-${type}@example.test`, password, displayName: `Test ${type}` },
    });
  }
  const registration = { email: "identity-customer@example.test", password, displayName: "Test customer" };
  await request("/api/v1/auth/register", 204, { method: "POST", json: registration });
  await request("/api/v1/auth/register", 400, {
    method: "POST", json: { ...registration, admin: true },
  });
} else {
  await request("/api/v1/account", 401);
  await request("/account", 307);
  await request("/admin", 307);
  await request("/api/v1/auth/login", 401, {
    method: "POST", json: { email: "identity-airline@example.test", password: "wrong password" },
  });

  const airlineCookie = await login("airline");
  const hotelCookie = await login("hotel");
  const adminCookie = await login("admin");
  const customerCookie = await login("customer");
  const profile = await (await request("/api/v1/account", 200, { cookie: airlineCookie })).json();
  assert.deepEqual(profile.partners.map(({ id }) => id), [airline]);
  const customer = await (await request("/api/v1/account", 200, { cookie: customerCookie })).json();
  assert.equal(customer.customer, true);
  assert.equal(customer.admin, false);
  assert.deepEqual(customer.partners, []);

  await request(`/api/v1/partners/${airline}`, 200, { cookie: airlineCookie });
  await request(`/api/v1/partners/${hotel}`, 404, { cookie: airlineCookie });
  await request(`/api/v1/partners/${airline}`, 404, { cookie: hotelCookie });
  await request(`/api/v1/partners/${airline}`, 404, { cookie: adminCookie });
  await request(`/partner/${airline}`, 200, { cookie: airlineCookie });
  await request(`/partner/${hotel}`, 404, { cookie: airlineCookie });
  await request("/partner", 404, { cookie: customerCookie });
  await request("/admin", 404, { cookie: airlineCookie });
  await request("/admin", 200, { cookie: adminCookie });

  const patch = { method: "PATCH", json: { displayName: "Updated test airline" }, cookie: airlineCookie };
  await request("/api/v1/account", 403, { ...patch, requestOrigin: "http://untrusted.example.test" });
  await request("/api/v1/account", 400, { ...patch, json: { ...patch.json, userId: customer.id } });
  await request("/api/v1/account", 204, patch);
  const updated = await (await request("/api/v1/account", 200, { cookie: airlineCookie })).json();
  assert.equal(updated.displayName, "Updated test airline");
  const hotelProfile = await (await request("/api/v1/account", 200, { cookie: hotelCookie })).json();
  assert.equal(hotelProfile.displayName, "Test hotel");
  await request("/api/v1/auth/session", 204, { method: "DELETE", cookie: airlineCookie });
  await request("/api/v1/account", 401, { cookie: airlineCookie });
  console.log("Identity, sessions, role guards, and tenant isolation passed.");
}
