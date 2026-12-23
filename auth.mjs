import { apps, publishableKey, supabaseUrl } from "./config.mjs";

const authorizationId = new URLSearchParams(location.search).get("authorization_id");
const status = document.getElementById("status");
const form = document.getElementById("sign-in");
const password = document.getElementById("password");
const consent = document.getElementById("consent");
const account = document.getElementById("account");
const approve = document.getElementById("approve");
const deny = document.getElementById("deny");
const signOut = document.getElementById("sign-out");
const submit = form.querySelector("button[type=submit]");
let supabase;
let activeApp;

function callbackAddress(value) {
  const url = new URL(value);
  url.search = "";
  url.hash = "";
  return url.href;
}

function redirectToApp(value, allowedCallbacks) {
  if (!allowedCallbacks.includes(callbackAddress(value))) {
    throw new Error("Callback is outside the registered HMNC apps");
  }
  location.replace(value);
}

async function render() {
  form.hidden = true;
  consent.hidden = true;
  signOut.hidden = true;
  account.hidden = true;
  status.textContent = "Đang kiểm tra phiên đăng nhập…";
  const { data } = await supabase.auth.getUser();
  const user = data?.user;
  if (!user) {
    form.hidden = false;
    status.textContent = "";
    return;
  }

  account.textContent = user.email || "Tài khoản HMNC";
  account.hidden = false;
  signOut.hidden = false;
  status.textContent = "";
  if (!authorizationId) return;

  const { data: details, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
  if (error || !details) {
    status.textContent = "Yêu cầu đăng nhập đã hết hạn. Hãy mở lại ứng dụng để thử lại.";
    return;
  }
  if (details.redirect_url) {
    redirectToApp(details.redirect_url, apps.flatMap((app) => app.callbacks));
    return;
  }

  activeApp = apps.find((app) => app.clientId && app.clientId === details.client?.id);
  if (!activeApp || !activeApp.callbacks.includes(details.redirect_uri)) {
    status.textContent = "Ứng dụng này chưa được đăng ký với HMNC SSO.";
    return;
  }
  document.getElementById("request").textContent = "Đăng nhập vào " + activeApp.name;
  consent.hidden = false;
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  submit.disabled = true;
  try {
    const { error } = await supabase.auth.signInWithPassword({
      email: document.getElementById("email").value.trim(),
      password: password.value,
    });
    password.value = "";
    if (error) {
      status.textContent = "Không thể đăng nhập. Hãy kiểm tra email, mật khẩu và trạng thái tài khoản.";
      return;
    }
    await render();
  } catch {
    password.value = "";
    status.textContent = "Không thể hoàn tất đăng nhập. Vui lòng thử lại.";
  } finally {
    submit.disabled = false;
  }
});

async function decide(allowed) {
  if (!activeApp) return;
  approve.disabled = true;
  deny.disabled = true;
  signOut.disabled = true;
  try {
    const oauth = supabase.auth.oauth;
    const { data, error } = allowed
      ? await oauth.approveAuthorization(authorizationId, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(authorizationId, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) throw new Error("Authorization failed");
    redirectToApp(data.redirect_url, activeApp.callbacks);
  } catch {
    status.textContent = "Không thể hoàn tất yêu cầu. Hãy mở lại ứng dụng để thử lại.";
  } finally {
    approve.disabled = false;
    deny.disabled = false;
    signOut.disabled = false;
  }
}

approve.addEventListener("click", () => void decide(true));
deny.addEventListener("click", () => void decide(false));

signOut.addEventListener("click", async () => {
  signOut.disabled = true;
  consent.hidden = true;
  try {
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) throw error;
    await render();
    status.textContent = "Bạn đã đăng xuất khỏi phiên trung tâm.";
  } catch {
    status.textContent = "Không thể đăng xuất. Vui lòng thử lại.";
  } finally {
    signOut.disabled = false;
  }
});

try {
  const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2.121.0?bundle");
  supabase = createClient(supabaseUrl, publishableKey, {
    auth: { storageKey: "hmnc-sso-central", detectSessionInUrl: false },
  });
  await render();
} catch {
  status.textContent = "Không thể mở trang đăng nhập. Vui lòng thử lại.";
}
