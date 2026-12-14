export const nodeReference = (id, lab = false) => `ethos:${lab ? 'lab:' : ''}${encodeURIComponent(id)}`;

export function parseNodeReference(reference) {
  if (typeof reference !== 'string' || !reference.startsWith('ethos:')) return null;
  const lab = reference.startsWith('ethos:lab:');
  try {
    const id = decodeURIComponent(reference.slice(lab ? 'ethos:lab:'.length : 'ethos:'.length));
    if (id && nodeReference(id, lab) === reference) return { id, lab };
  } catch { /* Malformed escape sequences cannot identify a node. */ }
  return null;
}
