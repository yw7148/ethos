import { startStudio } from './studio.mjs';

const endpoint = '/api/studio';

async function readResponse(response) {
  const body = await response.json();
  if (!response.ok) throw new Error(body.error);
  return body;
}

try {
  const { state, lab } = await readResponse(await fetch(endpoint));
  startStudio({ state, lab, async change(revision, action) {
    return readResponse(await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ revision, action }),
    }));
  } });
} catch (error) {
  document.querySelector('.loading').textContent = `가치 지도를 열 수 없습니다. ${error.message}`;
}
