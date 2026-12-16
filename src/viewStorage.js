export function readView(key, choices, fallback) {
  try {
    const saved = window.sessionStorage.getItem('bery-biz:' + key);
    return saved !== null && (!choices || choices.includes(saved)) ? saved : fallback;
  } catch {
    return fallback;
  }
}

export function saveView(key, value) {
  try {
    window.sessionStorage.setItem('bery-biz:' + key, value);
  } catch {
    // Navigation still works when browser storage is unavailable.
  }
}
