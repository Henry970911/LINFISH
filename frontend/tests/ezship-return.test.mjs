import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onRequestPost } from '../functions/ezship/callback.js';

test('ezShip 回傳以片段轉交，不將門市資料放進查詢字串', async () => {
  const form = new URLSearchParams({ processID: '1234567890', webPara: 'nonce', stCate: 'TFM', stCode: '123456', stName: '測試店', stAddr: '台北市' });
  const response = await onRequestPost({ request: new Request('https://shop.example/ezship/callback', { method: 'POST', body: form }) });
  assert.equal(response.status, 303);
  const url = new URL(response.headers.get('Location'), 'https://shop.example');
  assert.equal(url.search, '');
  assert.equal(new URLSearchParams(url.hash.slice(1)).get('stName'), '測試店');
});
