export function withoutAccents(value) {
  return String(value ?? '').normalize('NFD').replace(/\u0301/g, '').normalize('NFC');
}
