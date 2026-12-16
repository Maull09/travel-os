import { cookies } from "next/headers";
import { identityRequest } from "../../../identity";

const maxBody = 8192;

async function readBody(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const decoder = new TextDecoder();
  let body = "";
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) return body + decoder.decode();
    size += chunk.value.byteLength;
    if (size > maxBody) {
      await reader.cancel();
      return null;
    }
    body += decoder.decode(chunk.value, { stream: true });
  }
}

function failure(error: string, status: number) {
  return Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request, context: RouteContext<"/api/planner/[action]">) {
  const { action } = await context.params;
  if (action !== "plan" && action !== "apply") return failure("not_found", 404);
  if (request.headers.get("origin") !== (process.env.WEB_ORIGIN ?? new URL(request.url).origin))
    return failure("invalid_origin", 403);
  if (request.headers.get("content-type")?.split(";")[0] !== "application/json")
    return failure("expected_json", 415);

  const token = (await cookies()).get("travelos_session")?.value;
  if (!token) return failure("unauthenticated", 401);
  try {
    const account = await identityRequest("/account");
    if (account?.status === 401) return failure("unauthenticated", 401);
    if (!account?.ok) return failure("planner_unavailable", 503);
    if (!(await account.json()).customer) return failure("forbidden", 403);
    const body = await readBody(request);
    if (body === null) return failure("invalid_body", 413);
    const url = process.env.PLANNER_URL ?? "http://127.0.0.1:8090";
    const abort = new AbortController();
    const upstream = await fetch(`${url}/${action}`, {
      method: "POST", body,
      headers: { "Content-Type": "application/json", Cookie: `travelos_session=${encodeURIComponent(token)}` },
      signal: AbortSignal.any([request.signal, abort.signal, AbortSignal.timeout(16000)]),
      cache: "no-store", redirect: "error",
    });
    if (!upstream.body) return failure("planner_unavailable", 503);
    if (upstream.status === 422) return failure("invalid_preferences", 422);
    const reader = upstream.body.getReader();
    const stream = new ReadableStream({
      async pull(controller) {
        const chunk = await reader.read();
        if (chunk.done) controller.close();
        else controller.enqueue(chunk.value);
      },
      async cancel() {
        abort.abort();
        await reader.cancel().catch(() => undefined);
      },
    });
    return new Response(stream, {
      status: upstream.status,
      headers: { "Cache-Control": "no-store", "Content-Type": upstream.headers.get("content-type") ?? "application/json" },
    });
  } catch {
    return failure("planner_unavailable", 503);
  }
}
