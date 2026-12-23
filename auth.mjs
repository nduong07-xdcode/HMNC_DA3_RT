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

const toggleMode = document.getElementById("toggle-mode");
const repeat = document.getElementById("repeat-password");
let registering = false;

function setMode(signUp) {
  registering = signUp;
  document.querySelector("h1").textContent = signUp ? "Tạo tài khoản HMNC" : "Đăng nhập HMNC";
  submit.textContent = signUp ? "Đăng ký" : "Đăng nhập";
  toggleMode.textContent = signUp ? "Quay lại đăng nhập" : "Đăng ký tài khoản";
  password.value = repeat.value = "";
  password.autocomplete = signUp ? "new-password" : "current-password";
  password.minLength = signUp ? 8 : 0;
  repeat.labels[0].hidden = repeat.hidden = repeat.disabled = !signUp;
  repeat.required = signUp;
  status.textContent = signUp ? "Dùng chung cho DA1–DA4. Mật khẩu cần ít nhất 8 ký tự." : "";
}

toggleMode.addEventListener("click", () => setMode(!registering));

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (registering && password.value !== repeat.value) {
    status.textContent = "Hai mật khẩu chưa khớp. Hãy nhập lại.";
    repeat.focus();
    return;
  }
  submit.disabled = toggleMode.disabled = true;
  const credentials = {
    email: document.getElementById("email").value.trim(),
    password: password.value,
  };
  try {
    const { data, error } = registering
      ? await supabase.auth.signUp(credentials)
      : await supabase.auth.signInWithPassword(credentials);
    password.value = repeat.value = "";
    if (error) {
      const messages = {
        weak_password: "Mật khẩu chưa đủ mạnh. Hãy thử mật khẩu dài hơn.",
        over_email_send_rate_limit: "Đã đạt giới hạn gửi thư. Vui lòng thử lại sau.",
        email_address_not_authorized: "Hệ thống chưa thể gửi thư xác nhận tới địa chỉ này. Hãy liên hệ quản trị viên.",
        email_not_confirmed: "Vui lòng xác nhận email trước khi đăng nhập.",
        user_already_exists: "Tài khoản đã tồn tại. Hãy chuyển sang đăng nhập.",
      };
      status.textContent = messages[error.code] || (registering
        ? "Không thể đăng ký. Hãy kiểm tra email và thử lại."
        : "Không thể đăng nhập. Hãy kiểm tra email và mật khẩu.");
      return;
    }
    if (registering && !data.session) {
      setMode(false);
      status.textContent = "Kiểm tra hộp thư và thư rác. Mở liên kết xác nhận, rồi quay lại đây để đăng nhập. Nếu đã có tài khoản, bạn có thể đăng nhập ngay.";
      return;
    }
    setMode(false);
    await render();
  } catch {
    password.value = repeat.value = "";
    status.textContent = "Không thể hoàn tất yêu cầu. Vui lòng thử lại.";
  } finally {
    submit.disabled = toggleMode.disabled = false;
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
    auth: { storageKey: "hmnc-sso-central", flowType: "pkce", detectSessionInUrl: false },
  });
  const params = new URLSearchParams(location.search);
  const code = params.get("code");
  if (!authorizationId && (code || params.has("error") || location.hash.includes("error="))) {
    history.replaceState(null, "", location.pathname);
    const result = code ? await supabase.auth.exchangeCodeForSession(code) : null;
    await render();
    status.textContent = result?.data?.session
      ? "Đã xác nhận email. Hãy quay lại dự án và chọn Đăng nhập qua HMNC SSO."
      : "Hãy thử đăng nhập nếu đã xác nhận email. Nếu liên kết hết hạn, hãy đăng ký lại.";
  } else {
    await render();
  }
} catch {
  status.textContent = "Không thể mở trang đăng nhập. Vui lòng thử lại.";
}
