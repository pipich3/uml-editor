export class UpstreamError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
  }
}

export async function postJson(service: string, url: string, body: unknown): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
  } catch (err) {
    throw new UpstreamError(`${service} unreachable: ${(err as Error).message}`);
  }
  if (res.status === 400) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string };
    throw new UpstreamError(error ?? `Invalid request to ${service}`, 400);
  }
  if (!res.ok && res.status !== 422) throw new UpstreamError(`${service} ${new URL(url).pathname} failed: ${res.status}`);
  return res;
}
