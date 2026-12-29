/* Pays a finished 24 h cycle: every slice of the cycle is paid at the miner the wallet really held at that time. */
const { db } = require('./core'); const { jettonBalance } = require('./ton');
const DEC = () => 10 ** Number(process.env.JETTON_DECIMALS || 9);
async function transfers(owner, fromSec) {
  if (!process.env.JETTON_MASTER) return [];
  const u = new URL('/api/v3/jetton/transfers', process.env.TON_API_BASE || 'https://toncenter.com');
  Object.entries({ owner_address: owner, jetton_master: process.env.JETTON_MASTER, start_utime: Math.floor(fromSec), limit: 200, sort: 'asc' }).forEach(([k, v]) => u.searchParams.set(k, v));
  const r = await fetch(u, { headers: process.env.TONCENTER_API_KEY ? { 'X-API-Key': process.env.TONCENTER_API_KEY } : {} });
  if (!r.ok) throw new Error('CHAIN_UNAVAILABLE');
  return ((await r.json()).jetton_transfers || []).filter(t => !t.transaction_aborted);
}
function calc({ from, now, bal, tr, rate, own, dec, floor }) {
  const delta = t => ((String(t.destination).toUpperCase() === own ? 1 : 0) - (String(t.source).toUpperCase() === own ? 1 : 0)) * Number(t.amount) / dec;
  if (tr.length >= 200) return rate(Math.min(bal, floor)) * (now - from) / 864e5; // too many transfers to replay: pay at the lower balance
  let b = Math.max(0, bal - tr.reduce((a, t) => a + delta(t), 0)), prev = from, total = 0;
  for (const t of tr) { const at = t.transaction_now * 1e3; if (at > now) break; const x = Math.max(from, at); total += rate(b) * (x - prev) / 864e5; b = Math.max(0, b + delta(t)); prev = x; }
  return total + rate(b) * (now - prev) / 864e5;
}
async function accrue(uid) {
  const { data: p, error } = await db().from('profiles').select('wallet_address,cycle_start,mining_paid_at,onchain_balance').eq('id', uid).single();
  if (error) throw new Error(error.message);
  if (!p.mining_paid_at || !p.cycle_start) throw new Error('NOT_VERIFIED');
  if (!p.wallet_address) throw new Error('WALLET_REQUIRED');
  const from = Date.parse(p.cycle_start), end = from + 864e5;
  if (Date.now() < end) throw new Error('NOT_READY');
  const { data: lv } = await db().from('levels').select('hold,daily').order('hold');
  const rate = b => { let d = 0; for (const l of lv) if (Number(l.hold) <= b) d = Number(l.daily); return d; }; // DOOM per day of the highest unlocked miner
  const bal = await jettonBalance(p.wallet_address), tr = await transfers(p.wallet_address, from / 1e3);
  return { amt: calc({ from, now: end, bal, tr, rate, own: String(p.wallet_address).toUpperCase(), dec: DEC(), floor: Number(p.onchain_balance) }), bal };
}
module.exports = { accrue, calc };
