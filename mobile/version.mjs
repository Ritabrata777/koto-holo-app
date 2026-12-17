export async function minimumVersion(url, key, request = fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await request(new URL('/rest/v1/rpc/hs_android_min_version', url), {
      method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
      body: '{}', cache: 'no-store', redirect: 'error', signal: controller.signal,
    });
    if (!response.ok) throw new Error('Version check unavailable');
    const minimum = await response.json();
    if (!Number.isSafeInteger(minimum) || minimum <= 0) {
      throw new Error('Invalid version');
    }
    return minimum;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkVersion(installed, url, key, request = fetch) {
  return installed >= await minimumVersion(url, key, request);
}
