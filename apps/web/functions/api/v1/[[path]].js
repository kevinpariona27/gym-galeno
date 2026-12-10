export function onRequest({ request, env }) {
  return env.GYM_API.fetch(request);
}
