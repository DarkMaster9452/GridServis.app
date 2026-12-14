/* POST /api/checkout — založí platbu v Stripe a presmeruje na bránu.

   plan = demo (0 €), mesiac alebo rok. Demo je tiež objednávka, len za
   nulovú sumu: Checkout pri nej nepýta kartu, iba e-mail. Stiahnutie
   sa sprístupní až po dokončení tejto objednávky. */

var { PLANY, stripe, adresaWebu, nastavene, pocetPc, polozky } = require('./_stripe');

function telo(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try { return JSON.parse(req.body); } catch (e) { /* nie je JSON */ }
    return Object.fromEntries(new URLSearchParams(req.body));
  }
  return {};
}

function chceJson(req) {
  return String(req.headers.accept || '').indexOf('application/json') !== -1;
}

module.exports = async function (req, res) {
  var plan = String((req.query && req.query.plan) || telo(req).plan || '');
  var p = Object.prototype.hasOwnProperty.call(PLANY, plan) ? PLANY[plan] : null;

  res.setHeader('Cache-Control', 'no-store');

  if (!p) {
    res.status(400).json({ chyba: 'Neznámy plán.' });
    return;
  }

  /* Predaj plnej verzie cez web je zamknutý, kým nie je PREDAJ=1.
     Demo za 0 € ostáva dostupné. Zámok je aj na serveri, aby sa nedal
     obísť odoslaním formulára mimo stránky (gen.py: PREDAJ). */
  if (p.obdobie && process.env.PREDAJ !== '1') {
    if (chceJson(req)) { res.status(403).json({ chyba: 'Objednávky cez web sú zatiaľ zatvorené. Napíšte mi súkromne.' }); return; }
    res.redirect(303, p.spat + '?chyba=predaj');
    return;
  }

  /* Digitálny obsah sa sprístupní hneď po zaplatení, takže kupujúci musí
     pri platených plánoch výslovne odsúhlasiť, že tým stráca právo na
     odstúpenie do 14 dní (§ 19 ods. 1 zákona č. 108/2024 Z. z.).
     Checkbox je na stránke povinný; server to kontroluje znova, aby sa to
     nedalo obísť odoslaním formulára mimo prehliadača. Demo za 0 € súhlas
     nepotrebuje, pri ňom nevzniká platobná povinnosť. */
  var suhlas = String((req.query && req.query.suhlas) || telo(req).suhlas || '');
  var suhlasil = suhlas === '1' || suhlas === 'on' || suhlas === 'true';

  if (p.obdobie && !suhlasil) {
    if (chceJson(req)) { res.status(400).json({ chyba: 'Chýba súhlas so začatím sťahovania.' }); return; }
    res.redirect(303, p.spat + '?chyba=suhlas');
    return;
  }

  if (!nastavene()) {
    /* Bez kľúča sa platba založiť nedá. Stránka na to upozorní a ponúkne
       objednávku e-mailom. */
    if (chceJson(req)) { res.status(503).json({ chyba: 'Platobná brána nie je nastavená.' }); return; }
    res.redirect(303, p.spat + '?chyba=brana');
    return;
  }

  /* počet počítačov — prvý za plnú cenu, každý ďalší za príplatok */
  var pocitace = p.dalsi ? pocetPc((req.query && req.query.pocitace) || telo(req).pocitace) : 1;

  var web = adresaWebu(req);

  try {
    var poziadavka = {
      mode: p.obdobie ? 'subscription' : 'payment',
      locale: 'sk',
      /* Pri nulovej sume Checkout kartu nepýta sám, od verzie API
         2023-08-16 je to predvolené správanie jednorazovej platby.
         Parameter payment_method_collection sa sem neposiela, v tomto
         režime ho Stripe neberie. */
      billing_address_collection: 'auto',
      /* automatic_tax sa sem zámerne neposiela: odkedy má účet zapnuté
         Managed Payments, Stripe daň rieši sám a explicitné enabled:false
         reláciu rovno odmietne ("automatic_tax[enabled] must be true when
         Managed Payments is enabled. Omit this parameter..."). */
      success_url: web + '/hotovo.html?relacia={CHECKOUT_SESSION_ID}',
      cancel_url: web + p.spat + '?zrusene=1',
      /* Dôkaz o súhlase zostáva pri objednávke v Stripe — keby ho niekto
         neskôr spochybnil, je dohľadateľné, kedy ho kupujúci odklikol. */
      metadata: {
        plan: plan, pocitace: String(pocitace),
        suhlas_odstupenie: suhlasil ? new Date().toISOString() : 'neziada sa'
      },
      line_items: polozky(p, pocitace)
    };
    /* nech je plán vidieť aj na predplatnom, nielen na objednávke */
    if (p.obdobie) poziadavka.subscription_data = { metadata: { plan: plan, pocitace: String(pocitace) } };

    var relacia = await stripe('/checkout/sessions', poziadavka);

    if (chceJson(req)) { res.status(200).json({ url: relacia.url }); return; }
    res.redirect(303, relacia.url);
  } catch (e) {
    /* Hláška zo Stripe ide do logu funkcie (Vercel → Logs) a skrátená
       aj na stránku, aby bolo pri nastavovaní vidieť, čo mu vadí. */
    console.error('checkout:', plan, e.message);
    if (chceJson(req)) {
      res.status(e.stav || 502).json({ chyba: 'Platbu sa nepodarilo založiť.', dovod: e.message });
      return;
    }
    res.redirect(303, p.spat + '?chyba=platba&dovod=' +
      encodeURIComponent(String(e.message || '').slice(0, 150)));
  }
};
