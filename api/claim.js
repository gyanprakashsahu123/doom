const { rpc, getState, route } = require('../lib/core');
const { accrue } = require('../lib/mining');
module.exports = route(async ({ uid, body }) => {
  if (body.action === 'ref') return { amount: await rpc('claim_ref', { uid }), state: await getState(uid) };
  const { amt, bal } = await accrue(uid); // the wallet's real balance history decides the amount
  return { amount: await rpc('claim_cycle', { uid, amt, bal }), state: await getState(uid) };
});
