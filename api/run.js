// Edge function: proxies the browser to your live Dify workflow.
// The Dify API key only ever lives here, server-side, as an environment
// variable. It is never sent to the browser.

export const config = { runtime: 'edge' };

export default async function handler(req) {
  if (req.method !== 'POST') {
    return json({ error: 'Method not allowed' }, 405);
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: 'Request body must be JSON.' }, 400);
  }

  const topic = typeof body?.research_topic === 'string' ? body.research_topic.trim() : '';
  if (!topic) {
    return json({ error: 'research_topic is required.' }, 400);
  }

  const apiKey = process.env.DIFY_API_KEY;
  if (!apiKey) {
    return json(
      { error: 'Server is missing DIFY_API_KEY. Set it in your hosting provider\u2019s environment variables.' },
      500
    );
  }
  const baseUrl = (process.env.DIFY_BASE_URL || 'https://api.dify.ai/v1').replace(/\/+$/, '');

  let upstream;
  try {
    upstream = await fetch(`${baseUrl}/workflows/run`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: { research_topic: topic },
        response_mode: 'streaming',
        user: `web-${Math.random().toString(36).slice(2, 10)}`,
      }),
    });
  } catch (err) {
    return json({ error: `Could not reach Dify at ${baseUrl}: ${err.message}` }, 502);
  }

  if (!upstream.ok || !upstream.body) {
    const detail = await upstream.text().catch(() => '');
    return json(
      { error: 'Dify rejected the request.', status: upstream.status, detail: detail.slice(0, 1000) },
      502
    );
  }

  // Pass the SSE stream straight through to the browser.
  return new Response(upstream.body, {
    status: 200,
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
    },
  });
}

function json(obj, status) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}
