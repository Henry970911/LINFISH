const params = new URLSearchParams(location.hash.slice(1));
history.replaceState(null, '', location.pathname);
if (window.opener) {
  const result = { type: 'ezship-store' };
  for (const key of ['processID', 'webPara', 'stCate', 'stCode', 'stName', 'stAddr']) result[key] = params.get(key) || '';
  window.opener.postMessage(result, location.origin);
  window.close();
}
