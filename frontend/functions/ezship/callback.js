// ezShip submits the selected store to this same-origin endpoint.
export async function onRequestPost({ request }) {
  let form;
  try { form = await request.formData(); } catch { return new Response('Invalid form', { status: 400 }); }
  const result = new URLSearchParams();
  for (const name of ['processID', 'webPara', 'stCate', 'stCode', 'stName', 'stAddr']) {
    const value = form.get(name);
    if (typeof value !== 'string' || value.length > 200) return new Response('Invalid store data', { status: 400 });
    result.set(name, value);
  }
  return new Response(null, { status: 303, headers: { Location: '/ezship-return.html#' + result.toString(), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' } });
}
