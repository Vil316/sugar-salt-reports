// Where the page finds the shop's database. The publishable key is meant to be public: on its own it can only
// read the pre-order menu and an order whose code you already have. Same values as reports/web/report.js.
window.SSPre = {
  url: 'https://pubrkjkhjfvtoxmvoclu.supabase.co',
  key: 'sb_publishable_FngnHUpUDsnC29QFyawY-g_VPfZFenx',
  // the payment function's address: Supabase gave it the slug 'clever-function' (its display name is preorder)
  fn: 'https://pubrkjkhjfvtoxmvoclu.supabase.co/functions/v1/clever-function',
  // Google Pay: fill in once Google approves the site, e.g. googlePay: { merchantId: 'BCR2DN...', merchantName: 'Sugar & Salt' }
  googlePay: null
};
