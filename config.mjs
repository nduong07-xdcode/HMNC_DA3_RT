export const supabaseUrl = "https://maaftfxyoydehvzhiscg.supabase.co";
export const publishableKey = "sb_publishable_X8D6TOACzpRmV8l2Su8xsA_rA0CO5mk";

// The callback URLs must also be registered on the corresponding OAuth clients.
export const apps = [
  { name: "DA1", clientId: "c0a38cfe-23c6-4f18-9fc5-286792e032f8", callbacks: ["https://nd-svm-frontend.onrender.com/login/index.html"] },
  { name: "DA2", clientId: "a102d57b-3e23-48cd-86d8-360e52ae5f7c", callbacks: ["https://da2-svm-studio.onrender.com/login/index.html"] },
  { name: "DA3", clientId: "e9613316-10c0-4691-a937-397973de93a3", callbacks: ["https://hmnc-da3-rt-api.onrender.com/login/index.html"] },
  { name: "DA4", clientId: "5d8012c8-78a3-45d2-8640-feb1c1d82aef", callbacks: ["https://hmnc-da4-mm-frontend.onrender.com/login/index.html"] },
];
