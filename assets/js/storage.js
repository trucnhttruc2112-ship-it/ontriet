const prefix = 'triet:slides-v2:';
const memory = new Map();
let persistent = true;

export function read(key, fallback) {
  if (memory.has(key)) return memory.get(key);
  try {
    return JSON.parse(localStorage.getItem(prefix + key)) ?? fallback;
  } catch {
    persistent = false;
    return fallback;
  }
}

export function write(key, value) {
  memory.set(key, value);
  if (persistent) {
    try {
      localStorage.setItem(prefix + key, JSON.stringify(value));
    } catch {
      persistent = false;
    }
  }
  return persistent;
}

export function canPersist() {
  return persistent;
}
