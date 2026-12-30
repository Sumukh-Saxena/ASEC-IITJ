// Browser authentication lives in an HttpOnly cookie. Only appearance uses this adapter.
const key = 'asec.appearance';

export async function getGenericPassword() {
  const password = localStorage.getItem(key);
  return password === null ? false : { username: 'theme', password };
}

export async function setGenericPassword(_username, value) {
  localStorage.setItem(key, value);
  return true;
}

export async function resetGenericPassword() {
  localStorage.removeItem(key);
  return true;
}
