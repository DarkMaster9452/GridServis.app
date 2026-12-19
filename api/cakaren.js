/* /api/cakaren — čakací zoznam na spustenie predaja.

     POST { email, suhlas: true, web }  → uloží e-mail a pošle potvrdenie
     GET  ?odhlasit=<email>&p=<podpis>  → odhlásenie jedným klikom (riadok sa zmaže)

   Ukladá sa len e-mail a čas súhlasu (tabuľka cakaren, tools/cakaren.sql).
   IP adresa sa neukladá, slúži len na krátkodobé obmedzenie počtu pokusov
   v pamäti funkcie. Odhlasovací odkaz je podpísaný HMAC, nedá sa uhádnuť.
   Odpoveď je rovnaká, či už e-mail v zozname bol alebo nie. */

var crypto = require('crypto');
var { riadok } = require('./_db');
var { adresaWebu } = require('./_stripe');
var { obalka, odosli, nadpis, odsek, kontaktKarta } = require('./_email-vzhlad');

var ENV = process.env;
var PODPORA = 'support@gridservis.app';
var JE_EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
var OKNO_MS = 10 * 60 * 1000;
var NAJVIAC = 5;
var pokusy = new Map(); // ip -> pole časov

function kluc() {
  var zaklad = ENV.UCET_TAJOMSTVO || ENV.DATABASE_URL || '';
  if (!zaklad) return null;
  return crypto.createHash('sha256').update('gridservis-cakaren|' + zaklad).digest();
}

function podpis(email) {
  return crypto.createHmac('sha256', kluc()).update(email).digest('base64url');
}

function rovnake(a, b) {
  var x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

function telo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { /* nie je JSON */ }
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return {};
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function prilisVela(req) {
  var ip = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'neznama';
  var teraz = Date.now();
  var casy = (pokusy.get(ip) || []).filter(function (t) { return teraz - t < OKNO_MS; });
  casy.push(teraz);
  pokusy.set(ip, casy);
  if (pokusy.size > 500) {
    pokusy.forEach(function (v, k) { if (!v.some(function (t) { return teraz - t < OKNO_MS; })) pokusy.delete(k); });
  }
  return casy.length > NAJVIAC;
}

function stranka(res, stav, nadpisTxt, text) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.status(stav).send('<!doctype html><html lang="sk"><meta charset="utf-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex">' +
    '<title>' + esc(nadpisTxt) + ' — GridServis</title>' +
    '<body style="font-family:system-ui,sans-serif;max-width:34rem;margin:15vh auto;padding:0 1.2rem;color:#0d1117;line-height:1.6">' +
    '<h1 style="font-size:1.5rem">' + esc(nadpisTxt) + '</h1><p>' + esc(text) + '</p>' +
    '<p><a href="/" style="color:#2563eb">Späť na web</a></p></body></html>');
}

async function odhlas(req, res) {
  var email = String(req.query.odhlasit || '').trim().toLowerCase().slice(0, 200);
  if (!JE_EMAIL.test(email) || !rovnake(podpis(email), String(req.query.p || ''))) {
    stranka(res, 400, 'Odkaz nie je platný', 'Odhlasovací odkaz je poškodený alebo neúplný. Napíšte na ' + PODPORA + ' a zo zoznamu vás vyradím.');
    return;
  }
  await riadok('DELETE FROM cakaren WHERE email = $1 RETURNING email', [email]);
  stranka(res, 200, 'Odhlásenie hotové', 'E-mail som zo zoznamu čakateľov vymazal. Už vám nič nepošlem.');
}

module.exports = async function (req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');

  if (!kluc()) { res.status(503).json({ ok: false, chyba: 'Zoznam teraz nefunguje.' }); return; }

  try {
    if (req.method === 'GET' && req.query && req.query.odhlasit) { await odhlas(req, res); return; }
    if (req.method !== 'POST') { res.status(405).json({ ok: false, chyba: 'Nepodporovaná metóda.' }); return; }

    var u = telo(req);
    /* pasca na roboty — skryté pole vyplní len robot */
    if (u.web) { res.status(200).json({ ok: true }); return; }

    var email = String(u.email || '').trim().toLowerCase().slice(0, 200);
    if (!JE_EMAIL.test(email)) {
      res.status(400).json({ ok: false, chyba: 'Zadajte platný e-mail.' });
      return;
    }
    if (u.suhlas !== true && u.suhlas !== 'true' && u.suhlas !== 'on') {
      res.status(400).json({ ok: false, chyba: 'Bez zaškrtnutého súhlasu vás do zoznamu nepridám.' });
      return;
    }
    if (prilisVela(req)) {
      res.status(429).json({ ok: false, chyba: 'Skúšate to príliš často. Skúste to o pár minút.' });
      return;
    }
    if (!ENV.RESEND_API_KEY || !ENV.RESEND_FROM) {
      res.status(503).json({ ok: false, chyba: 'Zoznam teraz nefunguje. Napíšte na ' + PODPORA + '.' });
      return;
    }

    await riadok(
      `INSERT INTO cakaren (email) VALUES ($1)
       ON CONFLICT (email) DO UPDATE SET suhlas_cas = now() RETURNING email`, [email]);

    var web = adresaWebu(req);
    var odkaz = web + '/api/cakaren?odhlasit=' + encodeURIComponent(email) + '&p=' + podpis(email);
    try {
      var r = await odosli({
        from: ENV.RESEND_FROM,
        reply_to: PODPORA,
        to: [email],
        subject: 'Ste v zozname čakateľov — GridServis',
        headers: { 'List-Unsubscribe': '<' + odkaz + '>' },
        html: obalka('Ste v zozname čakateľov',
          nadpis('Ste v zozname', 'čakateľov') +
          odsek('Ďakujem, že ste zanechali e-mail. Keď sa predaj cez web otvorí, ozvem sa vám jedným e-mailom. Nič iné vám neposielam a nič vás nezaväzuje.') +
          odsek('Ak ste sa prihlásili omylom alebo si to rozmyslíte, <a href="' + odkaz + '" style="color:#2563eb;">odhláste sa jedným klikom</a>.') +
          kontaktKarta('Otázky?'),
          '', PODPORA),
        text: 'Ste v zozname čakateľov na GridServis. Keď sa predaj cez web otvorí, ozvem sa vám jedným e-mailom.\n\n' +
          'Odhlásenie jedným klikom: ' + odkaz + '\nOtázky: ' + PODPORA
      });
      if (!r.ok) console.error('cakaren: potvrdenie', r.status);
      /* oznámenie pre predávajúceho */
      await odosli({
        from: ENV.RESEND_FROM, to: [PODPORA], reply_to: email,
        subject: 'Nový čakateľ — GridServis',
        html: obalka('Nový čakateľ', nadpis('Nový', 'čakateľ') + odsek(esc(email)), '', PODPORA),
        text: 'Nový čakateľ: ' + email
      });
    } catch (e) {
      console.error('cakaren: email', e.message);
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error('cakaren:', e.message);
    res.status(502).json({ ok: false, chyba: 'Zapísanie sa nepodarilo. Skúste to znova alebo napíšte na ' + PODPORA + '.' });
  }
};
