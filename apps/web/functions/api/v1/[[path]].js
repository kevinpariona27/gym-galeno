import { apiResponseHeaders } from '../../../../api/src/response-headers.ts';

export async function onRequest({ request, env }) {
  try {
    return await env.GYM_API.fetch(request);
  } catch {
    console.error('Gym API service binding failed');
    return Response.json({ code: 'internal_error', message: 'Request failed.' }, {
      status: 500, headers: apiResponseHeaders
    });
  }
}
