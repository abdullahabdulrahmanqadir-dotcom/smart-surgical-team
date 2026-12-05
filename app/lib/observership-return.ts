const RETURN_KEY = "sst-observership-return";
const TARGET = /^\/(en|ar)\/observership\/(apply|my-application|supervisor)$/;

export function rememberObservershipReturn(path: string) {
  try { if (TARGET.test(path)) sessionStorage.setItem(RETURN_KEY, path); } catch { /* Sign-in still works in a restricted browser. */ }
}

export function afterSiteSignIn(locale: string) {
  let path: string | null = null;
  try {
    path = sessionStorage.getItem(RETURN_KEY);
    sessionStorage.removeItem(RETURN_KEY);
  } catch { /* Fall through to the normal profile. */ }
  const match = path ? TARGET.exec(path) : null;
  return match ? `/${locale}/observership/${match[2]}` : `/${locale}/profile`;
}
