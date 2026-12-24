/* حاسبات العناية — ICU Calc
   كل معادلة في التطبيق مأخوذة من مصدر مذكور مع الحاسبة نفسها.
   لا يوجد سيرفر ولا تتبّع؛ كل شيء يعمل على الجهاز. */

const VER = '1.6';
const $ = s => document.querySelector(s);

/* ---------- helpers ---------- */
const AR_D = '٠١٢٣٤٥٦٧٨٩';
const N = x => {
  if (x === null || x === undefined || x === '') return NaN;
  const s = String(x).replace(/[٠-٩]/g, d => AR_D.indexOf(d)).replace(/[٫،]/g, '.').replace(/,/g, '.');
  const v = parseFloat(s);
  return isFinite(v) ? v : NaN;
};
const ok = x => isFinite(x);
const r1 = x => String(Math.round(x * 10) / 10);
const r2 = x => (Math.round(x * 100) / 100).toFixed(2);
const r0 = x => String(Math.round(x));
const all = (v, ks) => ks.every(k => ok(N(v[k])));

/* ---------- groups ---------- */
const GROUPS = [
  { id: 'shock',  t: 'صدمة ودورة',        e: 'Shock & haemodynamics',   ic: '🫀' },
  { id: 'vent',   t: 'تهوية وأكسجين',     e: 'Ventilation & oxygenation', ic: '🫁' },
  { id: 'abg',    t: 'ABG وحموضة',        e: 'ABG & acid–base',         ic: '🧪' },
  { id: 'met',    t: 'DKA وإلكتروليت',    e: 'DKA, electrolytes & renal', ic: '💧' },
  { id: 'blood',  t: 'نقل دم',            e: 'Transfusion',             ic: '🩸' },
  { id: 'scores', t: 'درجات وتهدئة',      e: 'Scores & sedation',       ic: '🧠' },
  { id: 'drips',  t: 'قطرات وجرعات',      e: 'Drips & doses',           ic: '💉' },
  { id: 'refs',   t: 'مراجع وأدوات',      e: 'Reference',               ic: '📋' }
];

/* ---------- calculators ---------- */
const CALCS = [];

/* ===== 1. shock ===== */
CALCS.push({
  id: 'si', g: 'shock', t: 'Shock Index', e: 'HR ÷ SBP', s: 'SI = HR / SBP',
  inp: [{ k: 'hr', l: 'Heart rate', u: 'نبضة/د', ph: '96' }, { k: 'sbp', l: 'Systolic BP', u: 'mmHg', ph: '108' }],
  src: [{ t: 'MDCalc — Shock Index', u: 'https://www.mdcalc.com/calc/1316/shock-index' },
        { t: 'Koch et al, OAEM 2019', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6698590/' }],
  run(v) {
    if (!all(v, ['hr', 'sbp'])) return null;
    const hr = N(v.hr), sbp = N(v.sbp);
    if (sbp <= 0) return null;
    const x = hr / sbp;
    let tone = 'ok', mean = 'داخل الطبيعي (٠.٥–٠.٧).';
    if (x < 0.5) { tone = 'warn'; mean = 'أقل من الطبيعي — شوفها مع بطء النبض أو أدوية بتخفّضه، أو ضغط مرتفع.'; }
    else if (x <= 0.7) { tone = 'ok'; mean = 'داخل الطبيعي.'; }
    else if (x <= 0.9) { tone = 'warn'; mean = 'فوق الطبيعي — ابدأ تشك في نقص حجم كامن قبل ما الضغط يقع.'; }
    else if (x <= 1.0) { tone = 'warn'; mean = 'مرتفع — الصدمة الخفية محتملة، راجع الـperfusion والـlactate.'; }
    else if (x <= 1.4) { tone = 'bad'; mean = 'مرتفع بشكل خطر — مرتبط بزيادة الوفيات والحاجة لنقل دم وضغط أقل.'; }
    else { tone = 'bad'; mean = 'مرتفع بشدة — في دراسات الرضوح الوفيات في الشريحة دي حوالي ٤٠٪.'; }
    return { tone, val: r2(x), unit: '', mean, lines: ['الطبيعي ٠.٥–٠.٧', 'فوق ١.٠ = خطر أعلى', 'فوق ١.٤ = خطر شديد'] };
  }
});

CALCS.push({
  id: 'map', g: 'shock', t: 'Mean Arterial Pressure', e: 'MAP', s: 'MAP = (SBP + 2 × DBP) / 3',
  inp: [{ k: 'sbp', l: 'Systolic BP', u: 'mmHg', ph: '110' }, { k: 'dbp', l: 'Diastolic BP', u: 'mmHg', ph: '65' }],
  src: [{ t: 'StatPearls — Physiology, MAP', u: 'https://www.ncbi.nlm.nih.gov/books/NBK538226/' },
        { t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['sbp', 'dbp'])) return null;
    const s = N(v.sbp), d = N(v.dbp), m = (s + 2 * d) / 3, pp = s - d;
    let tone = 'ok', mean = 'داخل المدى المقبول (٧٠–١٠٠).';
    if (m < 65) { tone = 'bad'; mean = 'تحت الهدف ٦٥ — العضو ممكن يبقى مش متروّي كفاية.'; }
    else if (m < 70) { tone = 'warn'; mean = 'قريب من الحد — راقب الـurine output والـmentation.'; }
    else if (m > 100) { tone = 'warn'; mean = 'مرتفع — شوف الـafterload والألم والـsedation.'; }
    return { tone, val: r0(m), unit: 'mmHg', mean, lines: [`Pulse pressure = ${r0(pp)} mmHg`] };
  }
});

CALCS.push({
  id: 'msi', g: 'shock', t: 'Modified Shock Index', e: 'HR ÷ MAP', s: 'MSI = HR / MAP',
  inp: [{ k: 'hr', l: 'Heart rate', u: 'نبضة/د', ph: '110' }, { k: 'sbp', l: 'Systolic BP', u: 'mmHg', ph: '95' }, { k: 'dbp', l: 'Diastolic BP', u: 'mmHg', ph: '55' }],
  src: [{ t: 'Liu et al, World J Emerg Med 2012', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4129788/' },
        { t: 'Koch et al, OAEM 2019 (bands & OR)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6698590/' }],
  run(v) {
    if (!all(v, ['hr', 'sbp', 'dbp'])) return null;
    const hr = N(v.hr), map = (N(v.sbp) + 2 * N(v.dbp)) / 3, x = hr / map;
    let tone = 'ok', mean = 'داخل المدى ٠.٧–١.٣.';
    if (x < 0.7) { tone = 'warn'; mean = 'أقل من ٠.٧ — برضه مرتبط بوفيات أعلى (حالات عصبية وسبتيك معين).'; }
    else if (x <= 1.3) { tone = 'ok'; mean = 'داخل المدى.'; }
    else { tone = 'bad'; mean = 'فوق ١.٣ — حالة hypodynamic، احتمال دخول ICU ووفاة أعلى (OR ≈ ٤.٥).'; }
    return { tone, val: r2(x), unit: '', mean, lines: [`MAP المستخدم = ${r0(map)} mmHg`, 'المدى الطبيعي ٠.٧–١.٣'] };
  }
});

/* ===== 2. vent ===== */
CALCS.push({
  id: 'pf', g: 'vent', t: 'P/F Ratio', e: 'PaO₂ ÷ FiO₂', s: 'P/F = PaO2 / (FiO2/100)',
  inp: [{ k: 'pao2', l: 'PaO₂', u: 'mmHg', ph: '90' }, { k: 'fio2', l: 'FiO₂', u: '%', ph: '40' }],
  src: [{ t: 'Berlin 2.0 / PALICC-2 review', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12607997/' }],
  run(v) {
    if (!all(v, ['pao2', 'fio2']) || N(v.fio2) <= 0) return null;
    const x = N(v.pao2) / (N(v.fio2) / 100);
    let tone = 'ok', mean = 'أعلى من ٣٠٠ — نطاق أكسجة مقبول، ومش داخل نطاقات ARDS.';
    if (x <= 100) { tone = 'bad'; mean = 'نطاق أكسجة شديد (≤١٠٠) — لو الحالة ARDS يبقى ARDS شديد.'; }
    else if (x <= 200) { tone = 'bad'; mean = 'نطاق أكسجة متوسط (١٠١–٢٠٠) — لو الحالة ARDS يبقى ARDS متوسط.'; }
    else if (x <= 300) { tone = 'warn'; mean = 'نطاق أكسجة خفيف (٢٠١–٣٠٠) — لو الحالة ARDS يبقى ARDS خفيف.'; }
    return { tone, val: r0(x), unit: 'mmHg', mean,
      lines: ['الرقم لوحده مش تشخيص: Berlin كمان بيطلب بداية خلال أسبوع، ارتشاح ثنائي على الأشعة مش متفسر بـeffusion أو collapse أو nodule، وأصل مش قلبي بحت، وPEEP ≥ ٥',
              'النطاقات: خفيف ٢٠١–٣٠٠ · متوسط ١٠١–٢٠٠ · شديد ≤١٠٠'] };
  }
});

CALCS.push({
  id: 'oi', g: 'vent', t: 'Oxygenation Index', e: 'OI', s: 'OI = (FiO₂ × MAPaw × 100) / PaO₂',
  inp: [{ k: 'fio2', l: 'FiO₂', u: '%', ph: '60' }, { k: 'mapaw', l: 'Mean airway pressure', u: 'cmH₂O', ph: '14' }, { k: 'pao2', l: 'PaO₂', u: 'mmHg', ph: '70' }],
  src: [{ t: 'PALICC — Stanford ARDS page', u: 'https://med.stanford.edu/pedcriticalcare/healthcareprofresources/resources/clinicaltools/ards.html' },
        { t: 'Paediatric ARDS management review', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9217163/' }],
  run(v) {
    if (!all(v, ['fio2', 'mapaw', 'pao2']) || N(v.pao2) <= 0) return null;
    const x = (N(v.fio2) / 100) * N(v.mapaw) * 100 / N(v.pao2);
    let tone = 'ok', mean = 'أقل من ٤.';
    if (x >= 16) { tone = 'bad'; mean = '≥١٦ — شديد حسب تعريف PALICC للأطفال.'; }
    else if (x >= 8) { tone = 'warn'; mean = '٨–<١٦ — متوسط حسب PALICC.'; }
    else if (x >= 4) { tone = 'warn'; mean = '٤–<٨ — خفيف حسب PALICC.'; }
    return { tone, val: r1(x), unit: '', mean, lines: ['الشرائح دي للأطفال (PALICC) — مفيش حد متفق عليه للكبار', 'في الكبار استخدم P/F كالرقم الأساسي'] };
  }
});

CALCS.push({
  id: 'osi', g: 'vent', t: 'Oxygen Saturation Index', e: 'OSI', s: 'OSI = (FiO₂ × MAPaw × 100) / SpO₂',
  inp: [{ k: 'fio2', l: 'FiO₂', u: '%', ph: '60' }, { k: 'mapaw', l: 'Mean airway pressure', u: 'cmH₂O', ph: '14' }, { k: 'spo2', l: 'SpO₂', u: '%', ph: '94' }],
  src: [{ t: 'Berlin 2.0 / PALICC-2 review', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC12607997/' }],
  run(v) {
    if (!all(v, ['fio2', 'mapaw', 'spo2']) || N(v.spo2) <= 0) return null;
    const x = (N(v.fio2) / 100) * N(v.mapaw) * 100 / N(v.spo2);
    let tone = x >= 12 ? 'bad' : 'ok';
    return { tone, val: r1(x), unit: '', mean: x >= 12 ? '≥١٢ — شديد حسب PALICC-2.' : 'أقل من ١٢.', lines: ['بديل OI لما مفيش ABG', 'الشرائح paediatric'] };
  }
});

CALCS.push({
  id: 'dp', g: 'vent', t: 'Driving Pressure', e: 'Pplat − PEEP', s: 'ΔP = Pplat − PEEP',
  inp: [{ k: 'pplat', l: 'Plateau pressure', u: 'cmH₂O', ph: '22' }, { k: 'peep', l: 'PEEP', u: 'cmH₂O', ph: '8' }],
  src: [{ t: 'Amato et al, NEJM 2015', u: 'https://www.nejm.org/doi/full/10.1056/NEJMsa1410639' },
        { t: 'Driving pressure review', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC7449829/' }],
  run(v) {
    if (!all(v, ['pplat', 'peep'])) return null;
    const x = N(v.pplat) - N(v.peep);
    let tone = 'ok', mean = 'تحت ١٥ — داخل النافذة الآمنة.';
    if (x >= 20) { tone = 'bad'; mean = '٢٠ أو أكتر — ضغط عالي على الرئة، راجع الـtidal volume والـPEEP.'; }
    else if (x >= 15) { tone = 'warn'; mean = 'من ١٥ — بره النافذة الآمنة اللي اتربطت بوفيات أعلى.'; }
    if (x < 0) { tone = 'bad'; mean = 'سالب — راجع الأرقام، Pplat لازم تكون أكبر من PEEP.'; }
    return { tone, val: r0(x), unit: 'cmH₂O', mean, lines: ['الهدف الشائع < ١٥', 'Pplat نفسها الهدف ≤ ٣٠ (ARDSNet)'] };
  }
});

CALCS.push({
  id: 'cstat', g: 'vent', t: 'Static Compliance', e: 'Cstat', s: 'Cstat = VT / (Pplat − PEEP)',
  inp: [{ k: 'vt', l: 'Tidal volume', u: 'mL', ph: '420' }, { k: 'pplat', l: 'Plateau pressure', u: 'cmH₂O', ph: '22' }, { k: 'peep', l: 'PEEP', u: 'cmH₂O', ph: '8' }],
  src: [{ t: 'StatPearls — Pulmonary Compliance', u: 'https://www.ncbi.nlm.nih.gov/books/NBK538324/' },
        { t: 'Respiratory mechanics review (normal 50–70)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8360707/' }],
  run(v) {
    if (!all(v, ['vt', 'pplat', 'peep'])) return null;
    const d = N(v.pplat) - N(v.peep);
    if (d <= 0) return { tone: 'bad', val: '—', unit: '', mean: 'Pplat لازم تكون أكبر من PEEP.', lines: [] };
    const x = N(v.vt) / d;
    let tone = 'ok', mean = 'داخل المدى ٥٠–٧٠ مل/سمH₂O.';
    if (x < 40) { tone = 'bad'; mean = 'أقل من ٤٠ — مطابقة ARDS (رئة متيبسة).'; }
    else if (x < 50) { tone = 'warn'; mean = 'أقل من الطبيعي شوية.'; }
    else if (x > 70) { tone = 'warn'; mean = 'أعلى من الطبيعي — شوف لو فيه hyperinflation أو تسريب.'; }
    return { tone, val: r0(x), unit: 'mL/cmH₂O', mean, lines: ['الطبيعي ٥٠–٧٠ · ARDS عادة < ٤٠', 'الرقم بيتقاس على مريض مش بيتنفس من نفسه'] };
  }
});

CALCS.push({
  id: 'pbw', g: 'vent', t: 'Predicted Body Weight + أول إعداد', e: 'PBW & initial VT', s: 'PBW = 50 + 2.3 × (inches − 60) للرجال · 45.5 + 2.3 × (inches − 60) للستات',
  inp: [{ k: 'ht', l: 'Height', u: 'cm', ph: '170' }, { k: 'sex', l: 'النوع', type: 'sel', opts: [['m', 'ذكر'], ['f', 'أنثى']], def: 'm' }],
  src: [{ t: 'ARDSNet PBW tables', u: 'https://www.ardsnet.org/files/pbwtables_2005-02-02.pdf' },
        { t: 'ARDSNet ventilator protocol', u: 'https://www.ardsnet.org/files/ventilator_protocol_2008-07.pdf' }],
  run(v) {
    if (!all(v, ['ht'])) return null;
    const inches = N(v.ht) / 2.54;
    const pbw = (v.sex === 'f' ? 45.5 : 50) + 2.3 * (inches - 60);
    if (!ok(pbw) || pbw <= 0) return null;
    return {
      tone: 'neutral', val: r0(pbw), unit: 'kg',
      mean: `الـVT عند ٦ مل/كجم = ${r0(pbw * 6)} مل · عند ٨ = ${r0(pbw * 8)} مل`,
      lines: [`الحد الأدنى في البروتوكول ٤ مل/كجم = ${r0(pbw * 4)} مل`,
              'الهدف Pplat ≤ ٣٠ — لو أعلى قلّل ١ مل/كجم لحد ٤',
              'الـPBW بتتحسب من الطول مش من الوزن الحالي']
    };
  }
});

CALCS.push({
  id: 'mv', g: 'vent', t: 'Minute Ventilation', e: 'MV', s: 'MV = RR × VT',
  inp: [{ k: 'rr', l: 'Respiratory rate', u: '/د', ph: '16' }, { k: 'vt', l: 'Tidal volume', u: 'mL', ph: '420' }],
  src: [{ t: 'ARDSNet ventilator protocol', u: 'https://www.ardsnet.org/files/ventilator_protocol_2008-07.pdf' }],
  run(v) {
    if (!all(v, ['rr', 'vt'])) return null;
    const x = N(v.rr) * N(v.vt) / 1000;
    return { tone: 'neutral', val: r1(x), unit: 'L/min', mean: 'قارنه بالـPaCO₂: لو عالي والـPaCO₂ عالي يبقى محتاج تهوية أكتر.', lines: ['الشائع في الكبار ٥–٨ لتر/دقيقة تقريبًا'] };
  }
});

CALCS.push({
  id: 'rsbi', g: 'vent', t: 'Rapid Shallow Breathing Index', e: 'RSBI (f/VT)', s: 'RSBI = RR / VT باللتر',
  inp: [{ k: 'rr', l: 'Respiratory rate', u: '/د', ph: '22' }, { k: 'vt', l: 'Tidal volume', u: 'mL', ph: '350' }],
  src: [{ t: 'Yang & Tobin, NEJM 1991', u: 'https://www.nejm.org/doi/full/10.1056/NEJM199105233242101' },
        { t: 'AARC SBT guideline 2023', u: 'https://journals.sagepub.com/doi/full/10.4187/respcare.11735' }],
  run(v) {
    if (!all(v, ['rr', 'vt']) || N(v.vt) <= 0) return null;
    const x = N(v.rr) / (N(v.vt) / 1000);
    let tone = 'ok', mean = 'أقل من ١٠٠ — بيساعد على النجاح في الـSBT.';
    if (x > 105) { tone = 'warn'; mean = 'أعلى من ١٠٥ — تنفس سريع وسطحي، احتمال فشل الـweaning أعلى.'; }
    return { tone, val: r0(x), unit: '/L', mean, lines: ['العتبة الكلاسيكية ١٠٥', 'AARC ٢٠٢٣: مش لازم يتقاس عشان تقرر SBT — اعتبره مؤشر مساعد'] };
  }
});

CALCS.push({
  id: 'aa', g: 'vent', t: 'A–a Gradient', e: 'Alveolar–arterial O₂ gradient', s: '(A–a) = FiO₂ × (760 − 47) − PaCO₂/0.8 − PaO₂',
  inp: [{ k: 'fio2', l: 'FiO₂', u: '%', ph: '21' }, { k: 'pco2', l: 'PaCO₂', u: 'mmHg', ph: '40' }, { k: 'pao2', l: 'PaO₂', u: 'mmHg', ph: '85' }, { k: 'age', l: 'العمر', u: 'سنة', ph: '30' }],
  src: [{ t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' },
        { t: 'Merck — alveolar gas equations', u: 'https://www.merckmanuals.com/professional/multimedia/table/equations-for-calculating-alveolar-oxygen-pressure-and-alveolar-to-arterial-oxygen-gradient' }],
  run(v) {
    if (!all(v, ['fio2', 'pco2', 'pao2'])) return null;
    const pao2alv = (N(v.fio2) / 100) * (760 - 47) - N(v.pco2) / 0.8;
    const x = pao2alv - N(v.pao2);
    const age = N(v.age);
    let tone = 'neutral', mean = 'الطبيعي أقل من ٢٠ (وبيزيد مع العمر).';
    if (ok(age) && age > 0) {
      const exp = age / 4 + 4;
      mean = `المتوقع لعمره حوالي ${r0(exp)} — واللي عندك ${r0(x)}.`;
      tone = x > exp + 10 ? 'warn' : 'ok';
    } else if (x > 20) { tone = 'warn'; mean = 'أعلى من ٢٠ — خلل في تبادل الغازات.'; }
    return { tone, val: r0(x), unit: 'mmHg', mean, lines: [`PAO₂ المحسوبة = ${r0(pao2alv)} mmHg`, 'القاعدة الشائعة: العمر ÷ ٤ + ٤ (وفي مراجع بتقول العمر ÷ ٣)'] };
  }
});

/* ===== 3. ABG ===== */
CALCS.push({
  id: 'abg', g: 'abg', t: 'تحليل ABG والتحقق من صلاحيته', e: 'ABG validity + interpretation', s: 'Henderson–Hasselbalch + compensation + anion gap',
  wide: true,
  inp: [
    { k: 'ph', l: 'pH', u: '', ph: '7.30' },
    { k: 'pco2', l: 'PaCO₂', u: 'mmHg', ph: '28' },
    { k: 'hco3', l: 'HCO₃⁻', u: 'mmol/L', ph: '13' },
    { k: 'pao2', l: 'PaO₂', u: 'mmHg', ph: '88' },
    { k: 'fio2', l: 'FiO₂', u: '%', ph: '21' },
    { k: 'na', l: 'Na⁺ (اختياري)', u: 'mmol/L', ph: '138' },
    { k: 'cl', l: 'Cl⁻ (اختياري)', u: 'mmol/L', ph: '103' },
    { k: 'alb', l: 'Albumin (اختياري)', u: 'g/dL', ph: '3.5' }
  ],
  src: [{ t: 'ATS — Interpretation of ABGs (6-step, H–H check)', u: 'https://site.thoracic.org/assemblies/cc/clinical-education/interpretation-of-abgs' },
        { t: 'Merck — compensation table', u: 'https://www.merckmanuals.com/professional/multimedia/table/primary-changes-and-compensations-in-simple-acid-base-disorders' },
        { t: 'StatPearls — anion gap & delta', u: 'https://www.ncbi.nlm.nih.gov/books/NBK448090/' }],
  run(v) {
    if (!all(v, ['ph', 'pco2', 'hco3'])) return null;
    const pH = N(v.ph), pco2 = N(v.pco2), hco3 = N(v.hco3);
    const pao2 = N(v.pao2), fio2 = ok(N(v.fio2)) ? N(v.fio2) / 100 : 0.21;
    const blocks = [];

    /* --- 1. validity --- */
    const hMeas = Math.pow(10, 9 - pH);
    const hHH = 24 * pco2 / hco3;
    const ratio = hHH / hMeas;
    const hco3Expected = 24 * pco2 / hMeas;
    let tone = 'ok', title = 'الأرقام متسقة', detail = 'الـH⁺ المحسوب من الـpH يطابق الـH⁺ المحسوب من Henderson–Hasselbalch.';
    if (ratio > 1.25 || ratio < 0.80) {
      tone = 'bad'; title = 'الـABG غير صالح';
      detail = `الـH⁺ المتوقع من الـpH = ${r0(hMeas)}، ومن الـPaCO₂/HCO₃ = ${r0(hHH)}. الأرقام مش من نفس العينة — راجع النقل أو اطلب إعادة.`;
    } else if (ratio > 1.12 || ratio < 0.89) {
      tone = 'warn'; title = 'الأرقام متقاربة بس مش مضبوطة';
      detail = `فرق بسيط بين الـH⁺ من الـpH (${r0(hMeas)}) والـH⁺ من الـPaCO₂/HCO₃ (${r0(hHH)}). تأكد من الأرقام قبل ما تعتمد على التحليل.`;
    }

    const extra = [];
    const pao2max = fio2 * (760 - 47) - pco2 / 0.8;
    if (ok(pao2)) {
      if (pao2 > pao2max + 5) {
        extra.push({ tone: 'bad', t: `PaO₂ أعلى من الحد الممكن رياضيًا (${r0(pao2max)} على FiO₂ ${r0(fio2 * 100)}%) — هواء في السرنجة أو FiO₂ غلط.` });
        tone = 'bad';
      }
      if (fio2 <= 0.22 && pao2 > 110) extra.push({ tone: 'warn', t: 'PaO₂ أعلى من الممكن على هواء الغرفة — شك في FiO₂ أو هواء في العينة.' });
      if (pao2 < 60 && fio2 <= 0.25) extra.push({ tone: 'warn', t: 'PaO₂ منخفض على هواء الغرفة — تأكد إن العينة شريانية مش وريدية (الوريدي عادة أقل بكتير في الأكسجين).' });
    }
    if (pH < 6.8 || pH > 7.8) { extra.push({ tone: 'bad', t: 'pH بره المدى الممكن عمليًا (٦.٨–٧.٨) — راجع الرقم.' }); tone = 'bad'; }
    if (pco2 < 10 || pco2 > 120) extra.push({ tone: 'bad', t: 'PaCO₂ بره المدى الممكن (١٠–١٢٠) — راجع الرقم.' });
    if (hco3 < 3 || hco3 > 50) extra.push({ tone: 'bad', t: 'HCO₃ بره المدى الممكن (٣–٥٠) — راجع الرقم.' });

    blocks.push({ kind: 'banner', tone, title, detail, extra });

    /* --- 2. primary disorder --- */
    let disorder = '', disTone = 'neutral', disLines = [];
    const acid = pH < 7.35, alk = pH > 7.45;
    const metAcid = hco3 < 22, metAlk = hco3 > 26, respAcid = pco2 > 45, respAlk = pco2 < 35;
    if (acid && metAcid && respAcid) { disorder = 'acidosis مختلطة (metabolic + respiratory)'; disTone = 'bad'; }
    else if (acid && metAcid) { disorder = 'Metabolic acidosis'; disTone = 'warn'; }
    else if (acid && respAcid) { disorder = 'Respiratory acidosis'; disTone = 'warn'; }
    else if (alk && metAlk && respAlk) { disorder = 'alkalosis مختلطة (metabolic + respiratory)'; disTone = 'bad'; }
    else if (alk && metAlk) { disorder = 'Metabolic alkalosis'; disTone = 'warn'; }
    else if (alk && respAlk) { disorder = 'Respiratory alkalosis'; disTone = 'warn'; }
    else if (pH >= 7.35 && pH <= 7.45) { disorder = 'pH في المدى — ممكن يكون compensated أو mixed'; disTone = 'ok'; }
    else { disorder = 'مش واضح — راجع الأرقام'; }

    /* --- 3. compensation --- */
    let compTxt = '', compTone = 'neutral', compBig = '—';
    if (metAcid && !respAcid) {
      const exp = 1.5 * hco3 + 8, lo = exp - 2, hi = exp + 2;
      compTxt = `Winter: PaCO₂ المتوقع ${r0(lo)}–${r0(hi)}، واللي عندك ${r0(pco2)}. `;
      if (pco2 > hi + 1) { compTxt += 'الـPaCO₂ أعلى من المتوقع — فيه respiratory acidosis إضافي.'; compTone = 'warn'; }
      else if (pco2 < lo - 1) { compTxt += 'الـPaCO₂ أقل من المتوقع — فيه respiratory alkalosis إضافي.'; compTone = 'warn'; }
      else { compTxt += 'الـcompensation مناسب.'; compTone = 'ok'; compBig = 'متوافق'; }
      if (compTone !== 'ok') compBig = 'مش متوافق';
    } else if (metAlk && !respAlk) {
      const exp = 0.7 * hco3 + 20, lo = exp - 5, hi = Math.min(exp + 5, 55);
      compTxt = `Metabolic alkalosis: PaCO₂ المتوقع ${r0(lo)}–${r0(hi)}، واللي عندك ${r0(pco2)}. `;
      compTxt += (pco2 < lo - 1 || pco2 > hi + 1) ? 'مش متوافق — فيه disorder تاني.' : 'الـcompensation مناسب.';
      compTone = (pco2 < lo - 1 || pco2 > hi + 1) ? 'warn' : 'ok';
      compBig = compTone === 'ok' ? 'متوافق' : 'مش متوافق';
    } else if (respAcid && !metAcid) {
      const ac = 24 + 0.1 * (pco2 - 40), ch = 24 + 0.35 * (pco2 - 40);
      compTxt = `HCO₃ المتوقع: حاد ${r0(ac)}، مزمن ${r0(ch)}، واللي عندك ${r0(hco3)}. `;
      const acute = Math.abs(hco3 - ac) < Math.abs(hco3 - ch);
      compTxt += acute ? 'أقرب للحاد.' : 'أقرب للمزمن.';
      compTone = 'ok'; compBig = acute ? 'حاد' : 'مزمن';
    } else if (respAlk && !metAlk) {
      const ac = 24 - 0.2 * (40 - pco2), ch = 24 - 0.41 * (40 - pco2);
      compTxt = `HCO₃ المتوقع: حاد ${r0(ac)}، مزمن ${r0(ch)}، واللي عندك ${r0(hco3)}. `;
      const acute2 = Math.abs(hco3 - ac) < Math.abs(hco3 - ch);
      compTxt += acute2 ? 'أقرب للحاد.' : 'أقرب للمزمن.';
      compTone = 'ok'; compBig = acute2 ? 'حاد' : 'مزمن';
    } else if (!acid && !alk) {
      compTxt = 'الـpH طبيعي — لو الـHCO₃ والـPaCO₂ الاتنين مش طبيعيين في اتجاهين متعاكسين، ده mixed disorder متعوّض.';
      compBig = 'طبيعي'; compTone = 'ok';
    }

    blocks.push({ kind: 'blk', title: 'الاضطراب الأساسي', big: disorder, tone: disTone, lines: [`pH ${pH} · PaCO₂ ${r0(pco2)} · HCO₃ ${r0(hco3)}`] });
    if (compTxt) blocks.push({ kind: 'blk', title: 'التعويض (Compensation)', big: compBig, tone: compTone, lines: [compTxt] });

    /* --- 4. anion gap --- */
    const na = N(v.na), cl = N(v.cl), alb = N(v.alb);
    if (ok(na) && ok(cl)) {
      const ag = na - (cl + hco3);
      const agc = ok(alb) ? ag + 2.5 * (4 - alb) : ag;
      const dl = (24 - hco3) !== 0 ? (agc - 12) / (24 - hco3) : NaN;
      const gl = [`Anion gap = ${r0(ag)} (الطبيعي ٨–١٢)`];
      if (ok(alb)) gl.push(`بعد تصحيح الألبومين = ${r0(agc)}`);
      if (ok(dl)) {
        gl.push(`Delta ratio = ${r2(dl)}`);
        gl.push(dl < 1 ? 'أقل من ١ — فيه NAGMA إضافي.' : (dl > 2 ? 'أكبر من ٢ — فيه metabolic alkalosis إضافي.' : 'بين ١ و٢ — HAGMA صافي.'));
      }
      blocks.push({ kind: 'blk', title: 'Anion gap', big: r0(agc), tone: agc > 12 ? 'warn' : 'ok', lines: gl });
    }

    /* --- 5. oxygenation --- */
    if (ok(pao2)) {
      const pf = pao2 / fio2;
      blocks.push({ kind: 'blk', title: 'الأكسجة', big: r0(pf), tone: pf <= 300 ? 'warn' : 'ok', lines: [`P/F = ${r0(pf)} على FiO₂ ${r0(fio2 * 100)}%`] });
    }

    return { blocks };
  }
});

CALCS.push({
  id: 'ag', g: 'abg', t: 'Anion Gap و Delta Ratio', e: 'AG', s: 'AG = Na − (Cl + HCO₃) · corrected = AG + 2.5 × (4 − albumin)',
  inp: [{ k: 'na', l: 'Na⁺', u: 'mmol/L', ph: '138' }, { k: 'cl', l: 'Cl⁻', u: 'mmol/L', ph: '103' }, { k: 'hco3', l: 'HCO₃⁻', u: 'mmol/L', ph: '14' }, { k: 'alb', l: 'Albumin', u: 'g/dL', ph: '3.5' }],
  src: [{ t: 'StatPearls — Anion gap', u: 'https://www.ncbi.nlm.nih.gov/books/NBK448090/' },
        { t: 'UCSF — corrected AG', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['na', 'cl', 'hco3'])) return null;
    const hco3 = N(v.hco3), ag = N(v.na) - (N(v.cl) + hco3);
    const alb = N(v.alb);
    const agc = ok(alb) ? ag + 2.5 * (4 - alb) : ag;
    const dl = (24 - hco3) !== 0 ? (agc - 12) / (24 - hco3) : NaN;
    let tone = 'ok', mean = 'داخل الطبيعي (٨–١٢).';
    if (agc > 12) { tone = 'bad'; mean = 'مرتفع — HAGMA، دوّر على الـlactate والـketones والـcreatinine.'; }
    else if (agc < 8) { tone = 'warn'; mean = 'منخفض — شوف الألبومين والمختبر.'; }
    const lines = [`الطبيعي ٨–١٢`];
    if (ok(alb)) lines.push(`تصحيح الألبومين: +${r1(agc - ag)}`);
    if (ok(dl)) lines.push(`Delta ratio = ${r2(dl)} — ${dl < 1 ? 'NAGMA إضافي' : (dl > 2 ? 'metabolic alkalosis إضافي' : 'HAGMA صافي')}`);
    return { tone, val: r0(agc), unit: 'mmol/L', mean, lines };
  }
});

CALCS.push({
  id: 'comp', g: 'abg', t: 'Expected Compensation', e: 'compensation', s: 'Winter + الجداول القياسية',
  inp: [{ k: 'hco3', l: 'HCO₃⁻', u: 'mmol/L', ph: '14' }, { k: 'pco2', l: 'PaCO₂', u: 'mmHg', ph: '30' },
        { k: 'type', l: 'الاضطراب الأساسي', type: 'sel', opts: [['auto', 'تلقائي'], ['ma', 'Metabolic acidosis'], ['mk', 'Metabolic alkalosis'], ['ra', 'Respiratory acidosis'], ['rk', 'Respiratory alkalosis']], def: 'auto' }],
  src: [{ t: 'Merck — compensation table', u: 'https://www.merckmanuals.com/professional/multimedia/table/primary-changes-and-compensations-in-simple-acid-base-disorders' },
        { t: 'ABG fundamentals (linear forms)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9416819/' }],
  run(v) {
    if (!all(v, ['hco3', 'pco2'])) return null;
    const hco3 = N(v.hco3), pco2 = N(v.pco2);
    let type = v.type;
    if (type === 'auto') {
      type = hco3 < 22 ? 'ma' : (hco3 > 26 ? 'mk' : (pco2 > 45 ? 'ra' : (pco2 < 35 ? 'rk' : 'ma')));
    }
    let lo, hi, label, unit = 'mmHg';
    if (type === 'ma') { const e = 1.5 * hco3 + 8; lo = e - 2; hi = e + 2; label = 'PaCO₂ المتوقع (Winter)'; }
    else if (type === 'mk') { const e = 0.7 * hco3 + 20; lo = e - 5; hi = Math.min(e + 5, 55); label = 'PaCO₂ المتوقع'; }
    else if (type === 'ra') { const a = 24 + 0.1 * (pco2 - 40), c = 24 + 0.35 * (pco2 - 40); return { tone: 'neutral', val: `${r0(a)}–${r0(c)}`, unit: 'HCO₃', mean: 'حاد (الرقم الأول) ومزمن (التاني).', lines: ['حاد: +١ لكل ١٠ في PaCO₂ · مزمن: +٣.٥ لكل ١٠'] }; }
    else { const a = 24 - 0.2 * (40 - pco2), c = 24 - 0.41 * (40 - pco2); return { tone: 'neutral', val: `${r0(a)}–${r0(c)}`, unit: 'HCO₃', mean: 'حاد (الرقم الأول) ومزمن (التاني).', lines: ['حاد: −٢ لكل ١٠ · مزمن: −٤ لكل ١٠'] }; }
    const measured = pco2;
    let tone = 'ok', mean = 'القياس جوه المدى المتوقع.';
    if (measured > hi + 1) { tone = 'warn'; mean = 'أعلى من المتوقع — respiratory acidosis إضافي.'; }
    else if (measured < lo - 1) { tone = 'warn'; mean = 'أقل من المتوقع — respiratory alkalosis إضافي.'; }
    return { tone, val: `${r0(lo)}–${r0(hi)}`, unit, mean: `${label}. القياس عندك ${r0(measured)}. ${mean}`, lines: [] };
  }
});

CALCS.push({
  id: 'bd', g: 'abg', t: 'Bicarbonate Deficit', e: 'HCO₃ deficit', s: 'Deficit = 0.5 × الوزن × (الهدف − HCO₃)',
  inp: [{ k: 'wt', l: 'Weight', u: 'kg', ph: '70' }, { k: 'hco3', l: 'HCO₃⁻ الحالي', u: 'mmol/L', ph: '10' }, { k: 'goal', l: 'HCO₃ الهدف', u: 'mmol/L', ph: '15', def: '15' }],
  src: [{ t: 'Medscape — metabolic acidosis treatment', u: 'https://emedicine.medscape.com/article/242975-treatment' },
        { t: 'Velissaris et al, Crit Care Res Pract 2015', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC4534594/' }],
  run(v) {
    if (!all(v, ['wt', 'hco3'])) return null;
    const goal = ok(N(v.goal)) ? N(v.goal) : 15;
    const d = 0.5 * N(v.wt) * (goal - N(v.hco3));
    if (d <= 0) return { tone: 'ok', val: '0', unit: 'mEq', mean: 'مفيش عجز بالهدف المختار.', lines: [] };
    return { tone: 'neutral', val: r0(d), unit: 'mEq', mean: `اده ٥٠–٧٥٪ من الرقم ده (${r0(d * 0.5)}–${r0(d * 0.75)} mEq) وأعد التقييم.`,
      lines: ['الهدف المعتاد ١٢–١٥ مش ٢٤', '٨.٤٪ أمبول ٥٠ مل = ٥٠ mEq', 'الرقم تقديري — البيكربونات بتتوزع على ٠.٥ من الوزن'] };
  }
});

/* ===== 4. met / DKA ===== */
CALCS.push({
  id: 'dka', g: 'met', t: 'مسار DKA خطوة بخطوة', e: 'DKA pathway', s: 'FRIII 0.1 u/kg/hr · K⁺ حسب المستوى · 10% dextrose تحت 14 mmol/L',
  inp: [{ k: 'wt', l: 'Weight (تقديري)', u: 'kg', ph: '70' }, { k: 'k', l: 'Potassium الحالي', u: 'mmol/L', ph: '4.2' }],
  src: [{ t: 'JBDS DKA guideline 2023', u: 'https://www.diabetes.org.uk/sites/default/files/2023-03/JBDS%2002%20DKA%20Guideline%20with%20qr%20code.pdf' },
        { t: 'ADA — Hyperglycemic crises consensus', u: 'https://diabetesjournals.org/care/article/47/8/1257/156808/Hyperglycemic-Crises-in-Adults-With-Diabetes-A' }],
  run(v) {
    const wt = N(v.wt), k = N(v.k);
    const ins = ok(wt) ? wt * 0.1 : NaN;
    const ins2 = ok(wt) ? wt * 0.05 : NaN;
    let kTxt = 'ادخل البوتاسيوم.', kTone = 'neutral';
    if (ok(k)) {
      if (k > 5.5) { kTxt = 'أعلى من ٥.٥ — مفيش بوتاسيوم في المحلول، واعمل ECG.'; kTone = 'warn'; }
      else if (k >= 3.5) { kTxt = 'بين ٣.٥ و٥.٥ — ضيف ٤٠ mmol/L بوتاسيوم في محلول الإنفusion.'; kTone = 'ok'; }
      else { kTxt = 'أقل من ٣.٥ — بلّغ الطبيب قبل بدء الإنسولين؛ الإنسولين هينزّل البوتاسيوم أكتر.'; kTone = 'bad'; }
    }
    return {
      tone: 'neutral',
      val: ok(ins) ? r1(ins) : '—', unit: 'unit/hr',
      mean: ok(ins) ? `الإنسولين: ${r1(ins)} وحدة/ساعة (٠.١ وحدة/كجم/ساعة). تحت ١٤ mmol/L خفّض لـ${r1(ins2)} وحدة/ساعة.` : 'ادخل الوزن.',
      lines: [
        '١) سوائل: ٠.٩٪ سالين — ٥٠٠ مل بسرعة لو الضغط أقل من ٩٠، وبعدين ١ لتر في الساعة الأولى.',
        '٢) إنسولين: ٥٠ وحدة في ٥٠ مل سالين = ١ وحدة/مل، بمضخة ثابتة ٠.١ وحدة/كجم/ساعة.',
        '٣) بوتاسيوم: ' + kTxt,
        '٤) جلوكوز الدم كل ساعة، وketones كل ساعة لو متاح؛ تحت ١٤ mmol/L ضيف ١٠٪ dextrose ١٢٥ مل/ساعة وقلّل الإنسولين لـ٠.٠٥ وحدة/كجم/ساعة.',
        '٥) الهدف: نزول الـketones ≥ ٠.٥ mmol/L/ساعة أو البيكربونات ترتفع ٣ mmol/L/ساعة، والجلوكوز ينزل ٣ mmol/L/ساعة.',
        '٦) البيكربونات: متعطيهاش روتينيًا؛ بتبقى في الحالات الشديدة جدًا بقرار الطبيب.',
        '٧) ما تخرجش المريض غير لما الـanion gap يقفل والـketones تبقى أقل من ٠.٦ mmol/L.'
      ]
    };
  }
});

CALCS.push({
  id: 'nacorr', g: 'met', t: 'Corrected Sodium', e: 'Na في فرط السكر', s: 'Na (مصحح) = Na + 0.016 × (glucose − 100)',
  inp: [{ k: 'na', l: 'Na⁺', u: 'mmol/L', ph: '132' }, { k: 'gl', l: 'Glucose', u: 'mg/dL', ph: '450' }],
  src: [{ t: 'Katz 1973 — Merck calculator', u: 'https://www.merckmanuals.com/en-ca/professional/multimedia/clinical-calculator/sodium-correction-in-hyperglycemia-katz-1973' }],
  run(v) {
    if (!all(v, ['na', 'gl'])) return null;
    const x = N(v.na) + 0.016 * (N(v.gl) - 100);
    let tone = 'ok', mean = 'داخل المدى ١٣٥–١٤٥.';
    if (x < 135) { tone = 'warn'; mean = 'منخفض بعد التصحيح — الصوديوم الحقيقي أقل من المقروء.'; }
    else if (x > 145) { tone = 'bad'; mean = 'مرتفع بعد التصحيح — فرط صوديوم حقيقي، خد بالك من سرعة التصحيح.'; }
    let warn = '';
    if (x > 145) warn = 'نزول الصوديوم مش أكتر من ١٠ mmol/L في ٢٤ ساعة (وفي مراجع ١٢) — التصحيح السريع بيعمل وذمة دماغية.';
    else if (x < 130) warn = 'الرفع مش أكتر من ١٠ mmol/L في أول ٢٤ ساعة و٨ بعدها — التصحيح السريع بيعمل osmotic demyelination.';
    return { tone, val: r0(x), unit: 'mmol/L', mean, warn, lines: ['معامل Katz ٠.٠١٦ · في مراجع بتستخدم ٠.٠٢٤ (Hillier) — الفرق بسيط'] };
  }
});

CALCS.push({
  id: 'fwd', g: 'met', t: 'Free Water Deficit', e: 'hypernatremia', s: 'Deficit = k × الوزن × (Na/140 − 1)',
  inp: [{ k: 'na', l: 'Na⁺', u: 'mmol/L', ph: '155' }, { k: 'wt', l: 'Weight', u: 'kg', ph: '70' }, { k: 'sex', l: 'النوع', type: 'sel', opts: [['m', 'ذكر'], ['f', 'أنثى']], def: 'm' }],
  src: [{ t: 'StatPearls — Hypernatremia', u: 'https://www.ncbi.nlm.nih.gov/books/NBK441960/' },
        { t: 'UCSF (k = 0.5/0.4)', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['na', 'wt'])) return null;
    const k = v.sex === 'f' ? 0.5 : 0.6;
    const x = k * N(v.wt) * (N(v.na) / 140 - 1);
    if (x <= 0) return { tone: 'ok', val: '0', unit: 'L', mean: 'مفيش عجز ماء لو الصوديوم طبيعي أو أقل.', lines: [] };
    return { tone: 'warn', val: r1(x), unit: 'L', mean: 'التصحيح على ٤٨ ساعة، ونزول الصوديوم مش أكتر من ١٠ mmol/L في ٢٤ ساعة.',
      warn: 'حد النزول الآمن: ١٠ mmol/L في ٢٤ ساعة (AAFP ٢٠٢٣) — أسرع من كده = وذمة دماغية.',
      lines: ['k = ٠.٦ ذكر / ٠.٥ أنثى (وفي مراجع ٠.٥/٠.٤)'] };
  }
});

CALCS.push({
  id: 'cacorr', g: 'met', t: 'Corrected Calcium', e: 'Ca مع الألبومين', s: 'Ca (مصحح) = Ca + 0.8 × (4 − albumin)',
  inp: [{ k: 'ca', l: 'Calcium الكلي', u: 'mg/dL', ph: '8.2' }, { k: 'alb', l: 'Albumin', u: 'g/dL', ph: '2.5' }],
  src: [{ t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['ca', 'alb'])) return null;
    const x = N(v.ca) + 0.8 * (4 - N(v.alb));
    let tone = 'ok', mean = 'داخل المدى ٨.٥–١٠.٥.';
    if (x < 8.5) { tone = 'warn'; mean = 'منخفض بعد التصحيح.'; }
    else if (x > 10.5) { tone = 'warn'; mean = 'مرتفع بعد التصحيح.'; }
    return { tone, val: r1(x), unit: 'mg/dL', mean, lines: ['الطبيعي ٨.٥–١٠.٥ mg/dL'] };
  }
});

CALCS.push({
  id: 'osm', g: 'met', t: 'Osmolality و Osmolal Gap', e: '2Na + glucose/18 + BUN/2.8', s: 'Osm = 2×Na + glucose/18 + BUN/2.8',
  inp: [{ k: 'na', l: 'Na⁺', u: 'mmol/L', ph: '138' }, { k: 'gl', l: 'Glucose', u: 'mg/dL', ph: '110' }, { k: 'bun', l: 'BUN', u: 'mg/dL', ph: '14' }, { k: 'meas', l: 'Measured osm (اختياري)', u: 'mOsm/kg', ph: '' }],
  src: [{ t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['na', 'gl', 'bun'])) return null;
    const x = 2 * N(v.na) + N(v.gl) / 18 + N(v.bun) / 2.8;
    let tone = 'ok', mean = 'داخل ٢٧٠–٢٩٠.';
    if (x < 270) { tone = 'warn'; mean = 'منخفض.'; }
    else if (x > 290) { tone = 'warn'; mean = 'مرتفع.'; }
    const lines = ['الطبيعي ٢٧٠–٢٩٠ mOsm/kg'];
    const m = N(v.meas);
    if (ok(m)) {
      const gap = m - x;
      lines.push(`Osmolal gap = ${r0(gap)} (الطبيعي أقل من ١٠)`);
      if (gap >= 10) { tone = 'bad'; mean = 'الـgap ١٠ أو أكتر — دوّر على سُمّية (methanol، ethylene glycol، mannitol).'; }
    }
    return { tone, val: r0(x), unit: 'mOsm/kg', mean, lines };
  }
});

CALCS.push({
  id: 'fena', g: 'met', t: 'Fractional Excretion of Sodium', e: 'FENa', s: 'FENa = (UNa/SNa) ÷ (UCr/SCr) × 100',
  inp: [{ k: 'una', l: 'Urine Na', u: 'mmol/L', ph: '20' }, { k: 'sna', l: 'Serum Na', u: 'mmol/L', ph: '138' }, { k: 'ucr', l: 'Urine creatinine', u: 'mg/dL', ph: '80' }, { k: 'scr', l: 'Serum creatinine', u: 'mg/dL', ph: '1.8' }],
  src: [{ t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['una', 'sna', 'ucr', 'scr']) || N(v.sna) <= 0 || N(v.ucr) <= 0) return null;
    const x = (N(v.una) / N(v.sna)) / (N(v.ucr) / N(v.scr)) * 100;
    let tone = 'neutral', mean = 'أقل من ١٪ — نمط prerenal.';
    if (x >= 2) { tone = 'warn'; mean = '٢٪ أو أكتر — نمط intrinsic (ATN).'; }
    else if (x >= 1) { tone = 'warn'; mean = 'بين ١ و٢ — مش قاطع.'; }
    return { tone, val: r2(x), unit: '%', mean, lines: ['بتتفسر في حالة oliguria (أقل من ٤٠٠ مل/يوم)', 'الـdiuretics بترفعها'] };
  }
});

CALCS.push({
  id: 'crcl', g: 'met', t: 'Creatinine Clearance', e: 'Cockcroft–Gault', s: 'CrCl = (140 − age) × الوزن ÷ (SCr × 72) × 0.85 للستات',
  inp: [{ k: 'age', l: 'Age', u: 'سنة', ph: '60' }, { k: 'wt', l: 'Weight', u: 'kg', ph: '70' }, { k: 'scr', l: 'Serum creatinine', u: 'mg/dL', ph: '1.2' }, { k: 'sex', l: 'النوع', type: 'sel', opts: [['m', 'ذكر'], ['f', 'أنثى']], def: 'm' }],
  src: [{ t: 'UCSF Hospital Handbook', u: 'https://hospitalhandbook.ucsf.edu/appendix-formulas/appendix-formulas' }],
  run(v) {
    if (!all(v, ['age', 'wt', 'scr']) || N(v.scr) <= 0) return null;
    let x = ((140 - N(v.age)) * N(v.wt)) / (N(v.scr) * 72);
    if (v.sex === 'f') x *= 0.85;
    let tone = 'ok', mean = 'وظيفة كلوية كويسة.';
    if (x < 15) { tone = 'bad'; mean = 'أقل من ١٥ — قصور كلوي شديد، راجع كل جرعة دواء.'; }
    else if (x < 30) { tone = 'bad'; mean = '١٥–٣٠ — قصور كلوي شديد، تعديل جرعات.'; }
    else if (x < 60) { tone = 'warn'; mean = '٣٠–٥٩ — تعديل جرعات في أدوية كتير.'; }
    else if (x < 90) { tone = 'warn'; mean = '٦٠–٨٩ — خفيف، راجع الأدوية اللي بتتراكم.'; }
    return { tone, val: r0(x), unit: 'mL/min', mean, lines: ['الطبيعي ١٠٠–١٢٥ (رجال) · ٨٥–١٠٥ (ستات)', 'الوزن هنا الفعلي؛ لو المريض أوبيس استخدم وزن معدّل'] };
  }
});

/* ===== 5. transfusion ===== */
CALCS.push({
  id: 'hbup', g: 'blood', t: 'Expected Haemoglobin Rise', e: 'Hb بعد نقل الدم', s: 'الزيادة ≈ 1.0 g/dL لكل وحدة · المدى 0.7–1.3',
  inp: [{ k: 'hb', l: 'Hb الحالي', u: 'g/dL', ph: '7.5' }, { k: 'u', l: 'عدد الوحدات', u: 'unit', ph: '2' }],
  src: [{ t: 'Transfusion — 38,019 transfusion (1.04 ± 0.89 g/dL)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6764268/' },
        { t: 'Transfusion 2021 — weight effect', u: 'https://onlinelibrary.wiley.com/doi/10.1111/trf.16338' }],
  run(v) {
    if (!all(v, ['hb', 'u'])) return null;
    const hb = N(v.hb), u = N(v.u);
    const mid = hb + u, lo = hb + 0.7 * u, hi = hb + 1.3 * u;
    let tone = 'neutral', mean = `المتوقع ${r1(lo)}–${r1(hi)} g/dL (المتوسط ${r1(mid)}).`;
    if (mid > 10) { tone = 'warn'; mean += ' فوق ١٠ g/dL — راجع الداعي للنقل.'; }
    return { tone, val: r1(mid), unit: 'g/dL', mean, warn: mid > 10 ? 'فوق ١٠ g/dL — راجع الداعي للنقل قبل ما تنقل.' : '',
      lines: ['الزيادة أقل في الأوزان الكبيرة وفي النزف المستمر', 'افحص Hb بعد ١٢–٢٤ ساعة'] };
  }
});

CALCS.push({
  id: 'hbneed', g: 'blood', t: 'وحدات مطلوبة للهدف', e: 'units to target', s: 'الوحدات = (الهدف − الحالي) ÷ 1.0',
  inp: [{ k: 'hb', l: 'Hb الحالي', u: 'g/dL', ph: '7.2' }, { k: 'target', l: 'Hb الهدف', u: 'g/dL', ph: '9' }],
  src: [{ t: 'Hb increment per unit', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC6764268/' }],
  run(v) {
    if (!all(v, ['hb', 'target'])) return null;
    const d = N(v.target) - N(v.hb);
    if (d <= 0) return { tone: 'ok', val: '0', unit: 'unit', mean: 'الهدف أقل من أو يساوي الحالي.', lines: [] };
    const n = Math.ceil(d);
    return { tone: 'neutral', val: String(n), unit: 'unit', mean: `كل وحدة بترفع حوالي ١ g/dL — التقدير ${n} وحدة للهدف.`, lines: ['النقل بوحدة واحدة ثم إعادة تقييم هو الأأمن'] };
  }
});

/* ===== 6. scores ===== */
CALCS.push({
  id: 'gcs', g: 'scores', t: 'Glasgow Coma Scale', e: 'GCS', s: 'E4 + V5 + M6',
  inp: [
    { k: 'e', l: 'Eye', type: 'sel', def: '4', opts: [['4', '4 — بيفتح لوحده'], ['3', '3 — على النداء'], ['2', '2 — على الألم'], ['1', '1 — مفيش']] },
    { k: 'v', l: 'Verbal', type: 'sel', def: '5', opts: [['5', '5 — متوجه'], ['4', '4 — مرتبك'], ['3', '3 — كلمات غير مناسبة'], ['2', '2 — أصوات'], ['1', '1 — مفيش'], ['t', 'T — أنبوب']] },
    { k: 'm', l: 'Motor', type: 'sel', def: '6', opts: [['6', '6 — بينفذ الأوامر'], ['5', '5 — بيبعد الألم'], ['4', '4 — سحب'], ['3', '3 — ثني غير طبيعي'], ['2', '2 — فرد'], ['1', '1 — مفيش']] }
  ],
  src: [{ t: 'StatPearls — Glasgow Coma Scale', u: 'https://www.ncbi.nlm.nih.gov/books/NBK513298/' },
        { t: 'TBI severity table', u: 'https://ncbi.nlm.nih.gov/books/NBK299235/table/ch32_t32.1/' }],
  run(v) {
    const e = N(v.e), m = N(v.m), vt = v.v === 't' ? NaN : N(v.v);
    const total = e + (ok(vt) ? vt : 0) + m;
    let tone = 'ok', mean = 'خفيف (١٣–١٥).';
    if (total <= 8) { tone = 'bad'; mean = 'شديد (٣–٨) — فكر في تأمين المجرى الهوائي.'; }
    else if (total <= 12) { tone = 'warn'; mean = 'متوسط (٩–١٢).'; }
    const gl = [`E${e} · V${v.v === 't' ? 'T' : vt} · M${m}`, 'اكتب المكونات منفصلة — التوتال لوحده بيضيّع المعلومة'];
    if (v.v === 't') gl.push('V = T (أنبوب) — التوتال محسوب من غير الـverbal، اكتبه في الورقة زي ما هو');
    return { tone, val: String(total), unit: '/15', mean, lines: gl };
  }
});

CALCS.push({
  id: 'rass', g: 'scores', t: 'Richmond Agitation–Sedation Scale', e: 'RASS', s: 'من +4 لـ −5',
  info: true,
  src: [{ t: 'Sessler et al — RASS', u: 'https://www.asahq.org/-/media/sites/asahq/files/public/about-asa/governance-and-committees/caesar-covid/richmond-aggitation-sedation-scale-initial-publication_3-20-2020.pdf' }],
  table: [
    ['+4', 'عدواني، عنيف تجاه الفريق'],
    ['+3', 'عدواني جدًا، بيشد الأنابيب'],
    ['+2', 'حركة متكررة بدون هدف'],
    ['+1', 'قلق، مش مستقر'],
    ['0', 'صاحي وهادي'],
    ['−1', 'بينام بس بيصحى على الصوت'],
    ['−2', 'تهدئة خفيفة، بيصحى على اللمس'],
    ['−3', 'تهدئة متوسطة، بيستجيب للحركة'],
    ['−4', 'تهدئة عميقة، بيستجيب للألم'],
    ['−5', 'مش بيستجيب']
  ],
  note: 'الهدف المعتاد في العناية: ٠ لـ −٢ أو حسب بروتوكول الوحدة.'
});

CALCS.push({
  id: 'cam', g: 'scores', t: 'CAM-ICU', e: 'delirium screen', s: 'خصيصتان أساسيتان + واحدة ثانوية',
  inp: [
    { k: 'rass', l: 'RASS', type: 'sel', def: '0', opts: [['4', '+4'], ['3', '+3'], ['2', '+2'], ['1', '+1'], ['0', '0'], ['-1', '−1'], ['-2', '−2'], ['-3', '−3'], ['-4', '−4'], ['-5', '−5']] },
    { k: 'f1', l: '١) بداية حادة أو تغيّر متقلب في الحالة الذهنية', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] },
    { k: 'f2', l: '٢) عدم انتباه (اختبار الحروف أو الصور)', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] },
    { k: 'f3', l: '٣) تفكير غير منظم', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] },
    { k: 'f4', l: '٤) تغيّر مستوى الوعي', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] }
  ],
  src: [{ t: 'CAM-ICU validity review', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC10661047/' }],
  run(v) {
    const rass = N(v.rass);
    if (rass <= -4) return { tone: 'warn', val: 'مش ممكن', unit: '', mean: 'RASS −٤ أو أقل — المريض في غيبوبة، أعِد التقييم بعد ما يصحى.', lines: [] };
    const f1 = v.f1 === '1', f2 = v.f2 === '1', f3 = v.f3 === '1', f4 = v.f4 === '1';
    const pos = f1 && f2 && (f3 || f4);
    return pos
      ? { tone: 'bad', val: 'إيجابي', unit: '', mean: 'فيه delirium — بلّغ الفريق وابدأ خطة التعامل.', lines: ['ابدأ بالسبب: ألم، نقص أكسجين، دواء، احتباس بول، اضطراب نوم'] }
      : { tone: 'ok', val: 'سلبي', unit: '', mean: (f1 && f2) ? 'مفيش delirium في الفحص ده.' : 'سلبي (شرط من الأساسيات ناقص).', lines: ['أعِد الفحص كل شيفت'] };
  }
});

CALCS.push({
  id: 'braden', g: 'scores', t: 'Braden Scale', e: 'pressure ulcer risk', s: '٦ بنود · ٦–٢٣',
  inp: [
    { k: 's', l: 'Sensory perception', type: 'sel', def: '3', opts: [['1', '١ — محدود تمامًا'], ['2', '٢ — محدود جدًا'], ['3', '٣ — محدود'], ['4', '٤ — سليم']] },
    { k: 'm', l: 'Moisture', type: 'sel', def: '3', opts: [['1', '١ — رطب دايمًا'], ['2', '٢ — رطب كتير'], ['3', '٣ — رطب أحيانًا'], ['4', '٤ — نادرًا']] },
    { k: 'a', l: 'Activity', type: 'sel', def: '2', opts: [['1', '١ — في السرير'], ['2', '٢ — كرسي'], ['3', '٣ — بيمشي أحيانًا'], ['4', '٤ — بيمشي كتير']] },
    { k: 'mo', l: 'Mobility', type: 'sel', def: '2', opts: [['1', '١ — مش بيتحرك'], ['2', '٢ — حركة محدودة جدًا'], ['3', '٣ — محدودة'], ['4', '٤ — كاملة']] },
    { k: 'n', l: 'Nutrition', type: 'sel', def: '3', opts: [['1', '١ — سيء جدًا'], ['2', '٢ — غير كافي'], ['3', '٣ — كافي'], ['4', '٤ — ممتاز']] },
    { k: 'f', l: 'Friction & shear', type: 'sel', def: '2', opts: [['1', '١ — مشكلة'], ['2', '٢ — مشكلة محتملة'], ['3', '٣ — مفيش مشكلة']] }
  ],
  src: [{ t: 'Braden & Bergstrom — AHRQ deck', u: 'https://www.ahrq.gov/sites/default/files/wysiwyg/professionals/systems/hospital/pressure_ulcer_prevention/webinars/webinar5_pu_riskassesst-tools.pdf' }],
  run(v) {
    const t = N(v.s) + N(v.m) + N(v.a) + N(v.mo) + N(v.n) + N(v.f);
    let tone = 'ok', mean = 'أعلى من ١٨ — مش في خطر عالي.';
    if (t <= 9) { tone = 'bad'; mean = 'خطر شديد جدًا.'; }
    else if (t <= 12) { tone = 'bad'; mean = 'خطر عالي.'; }
    else if (t <= 14) { tone = 'warn'; mean = 'خطر متوسط.'; }
    else if (t <= 18) { tone = 'warn'; mean = 'خطر خفيف.'; }
    return { tone, val: String(t), unit: '/23', mean, lines: ['١٨ أو أقل = في خطر (المصدر)', 'البند اللي درجته ١ هو أهم حاجة تتصلح'] };
  }
});

CALCS.push({
  id: 'morse', g: 'scores', t: 'Morse Fall Scale', e: 'fall risk', s: '٦ بنود · ٠–١٢٥',
  inp: [
    { k: 'h', l: 'تاريخ سقوط سابق', type: 'sel', def: '0', opts: [['0', 'لا'], ['25', 'أيوه']] },
    { k: 'dx', l: 'تشخيص ثانوي', type: 'sel', def: '0', opts: [['0', 'لا'], ['15', 'أيوه']] },
    { k: 'aid', l: 'أداة الحركة', type: 'sel', def: '0', opts: [['0', 'مفيش / سرير / مساعدة'], ['15', 'عكاز أو مشاية'], ['30', 'بيتسند على الأثاث']] },
    { k: 'iv', l: 'خط وريدي أو محاليل', type: 'sel', def: '0', opts: [['0', 'لا'], ['20', 'أيوه']] },
    { k: 'gait', l: 'المشي', type: 'sel', def: '0', opts: [['0', 'طبيعي / سرير'], ['10', 'ضعيف'], ['20', 'متعثر']] },
    { k: 'ms', l: 'الحالة الذهنية', type: 'sel', def: '0', opts: [['0', 'عارف حدوده'], ['15', 'بيبالغ أو بينسى']] }
  ],
  src: [{ t: 'Morse Fall Scale — original pocket card', u: 'https://www.patientsafety.va.gov/docs/fallstoolkit/morse_falls_pocket_card.pdf' }],
  run(v) {
    const t = ['h', 'dx', 'aid', 'iv', 'gait', 'ms'].reduce((s, k) => s + N(v[k]), 0);
    let tone = 'ok', mean = 'خطر منخفض.';
    if (t >= 45) { tone = 'bad'; mean = 'خطر عالي — إجراءات وقاية كاملة.'; }
    else if (t >= 25) { tone = 'warn'; mean = 'خطر متوسط — إجراءات إضافية.'; }
    return { tone, val: String(t), unit: '/125', mean, lines: ['الشرائح الشائعة: أقل من ٢٥ منخفض · ٢٥–٤٤ متوسط · ٤٥ أو أكتر عالي'] };
  }
});

CALCS.push({
  id: 'qsofa', g: 'scores', t: 'qSOFA', e: 'quick SOFA', s: 'RR ≥ 22 · SBP ≤ 100 · GCS < 15',
  inp: [
    { k: 'rr', l: 'Respiratory rate ≥ 22', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] },
    { k: 'sbp', l: 'SBP ≤ 100 mmHg', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] },
    { k: 'gcs', l: 'GCS < 15', type: 'sel', def: '0', opts: [['0', 'لا'], ['1', 'أيوه']] }
  ],
  src: [{ t: 'Sepsis-3, JAMA 2016', u: 'https://jamanetwork.com/journals/jama/fullarticle/2492881' },
        { t: 'Surviving Sepsis 2021', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC8486643/' }],
  run(v) {
    const t = N(v.rr) + N(v.sbp) + N(v.gcs);
    let tone = 'ok', mean = 'أقل من ٢ — مش مثير للقلق بحسب qSOFA.';
    if (t >= 2) { tone = 'bad'; mean = '٢ أو أكتر — خطر نتائج سيئة أعلى، راجع المريض للسبسيس فورًا.'; }
    return { tone, val: String(t), unit: '/3', mean, lines: ['Surviving Sepsis ٢٠٢١: مش موصى باستخدامه أداة فحص وحيدة — استخدم NEWS أو SIRS أو تقييم كامل'] };
  }
});

/* ===== 7. drips ===== */
const DRUGS = [
  { id: 'nor', t: 'Noradrenaline', concs: [16, 32, 40, 80] },
  { id: 'adr', t: 'Adrenaline', concs: [4, 20, 40] },
  { id: 'dop', t: 'Dopamine', concs: [800, 1600, 4000] },
  { id: 'dob', t: 'Dobutamine', concs: [1000, 2000, 5000] },
  { id: 'nit', t: 'Nitroglycerin', concs: [40, 100, 200] },
  { id: 'vas', t: 'Vasopressin', concs: [0.2, 1], fixed: true },
  { id: 'ins', t: 'Insulin', concs: [1], fixed: true }
];

CALCS.push({
  id: 'drip', g: 'drips', t: 'Vasopressor / Inotrope — mL/hr', e: 'dose → rate', s: 'mL/hr = الجرعة × الوزن × 60 ÷ التركيز',
  inp: [
    { k: 'drug', l: 'الدواء', type: 'sel', def: 'nor', opts: DRUGS.map(d => [d.id, d.t]) },
    { k: 'conc', l: 'التركيز في المحلول', u: 'µg/mL', ph: '40' },
    { k: 'dose', l: 'الجرعة', u: 'µg/kg/min', ph: '0.1' },
    { k: 'wt', l: 'Weight', u: 'kg', ph: '70' }
  ],
  src: [{ t: 'Pfizer Levophed labelling (worked table)', u: 'https://labeling.pfizer.com/ShowLabeling.aspx?id=12864' },
        { t: 'NHS Scotland peripheral noradrenaline (16 µg/mL)', u: 'https://www.cem.scot.nhs.uk/adult/noradrah.pdf' }],
  run(v) {
    const d = DRUGS.find(x => x.id === v.drug) || DRUGS[0];
    const conc = N(v.conc), dose = N(v.dose), wt = N(v.wt);
    if (!ok(conc) || conc <= 0 || !ok(dose)) return null;
    let rate, unit = 'mL/hr', mean;
    if (d.fixed) {
      rate = dose / conc;
      mean = `${d.t}: ${r1(rate)} مل/ساعة عند ${conc} وحدة/مل.`;
    } else {
      if (!ok(wt)) return null;
      rate = dose * wt * 60 / conc;
      mean = `${r1(rate)} مل/ساعة عند ${conc} ميكروجرام/مل لوزن ${r0(wt)} كجم.`;
    }
    const alts = (d.concs || []).filter(c => c !== conc).map(c => {
      const rr = d.fixed ? dose / c : dose * wt * 60 / c;
      return `${r1(rr)} مل/ساعة عند ${c}`;
    });
    return {
      tone: 'neutral', val: r1(rate), unit,
      chip: `${d.t} · ${conc} ${d.fixed ? 'unit/mL' : 'µg/mL'}`,
      mean,
      lines: alts.length ? ['نفس الجرعة بتركيزات تانية: ' + alts.join(' · ')] : [],
      warn: 'راجع تركيز الأمبول على العلبة قبل الحساب — نفس الدواء بيتحضر بتركيزات مختلفة في وحدات مختلفة.'
    };
  }
});

CALCS.push({
  id: 'dripback', g: 'drips', t: 'من mL/hr للجرعة', e: 'rate → dose', s: 'الجرعة = mL/hr × التركيز ÷ (الوزن × 60)',
  inp: [{ k: 'rate', l: 'المعدل على المضخة', u: 'mL/hr', ph: '12' }, { k: 'conc', l: 'التركيز', u: 'µg/mL', ph: '40' }, { k: 'wt', l: 'Weight', u: 'kg', ph: '70' }],
  src: [{ t: 'Pfizer Levophed labelling', u: 'https://labeling.pfizer.com/ShowLabeling.aspx?id=12864' }],
  run(v) {
    if (!all(v, ['rate', 'conc', 'wt']) || N(v.wt) <= 0) return null;
    const dose = N(v.rate) * N(v.conc) / (N(v.wt) * 60);
    return { tone: 'neutral', val: r2(dose), unit: 'µg/kg/min', mean: `الجرعة اللي المريض واخدها ${r2(dose)} ميكروجرام/كجم/دقيقة.`, lines: [] };
  }
});

CALCS.push({
  id: 'unitconv', g: 'drips', t: 'محوّل وحدات', e: 'unit converter', s: 'كتلة · حجم · جرعة بالوزن',
  inp: [
    { k: 'cat', l: 'النوع', type: 'sel', def: 'mass', opts: [['mass', 'كتلة (µg · mg · g)'], ['vol', 'حجم (mL · L)'], ['dose', 'جرعة بالوزن (mg/kg → mg)']] },
    { k: 'val', l: 'القيمة', u: '', ph: '1' },
    { k: 'from', l: 'من', type: 'sel', def: 'mg', opts: [['mcg', 'µg'], ['mg', 'mg'], ['g', 'g'], ['ml', 'mL'], ['l', 'L']] },
    { k: 'to', l: 'إلى', type: 'sel', def: 'mcg', opts: [['mcg', 'µg'], ['mg', 'mg'], ['g', 'g'], ['ml', 'mL'], ['l', 'L']] },
    { k: 'wt', l: 'Weight (للجرعة بالوزن)', u: 'kg', ph: '70' }
  ],
  src: [{ t: 'حساب مباشر بين الوحدات', u: '' }],
  run(v) {
    const x = N(v.val);
    if (!ok(x)) return null;
    if (v.cat === 'dose') {
      const wt = N(v.wt);
      if (!ok(wt)) return null;
      return { tone: 'neutral', val: r1(x * wt), unit: 'mg', mean: `${x} mg/kg × ${r0(wt)} كجم = ${r1(x * wt)} mg.`, lines: [] };
    }
    const F = { mcg: 1e-3, mg: 1, g: 1000, ml: 1, l: 1000 };
    const y = x * F[v.from] / F[v.to];
    const out = Math.round(y * 10000) / 10000;
    return { tone: 'neutral', val: String(out), unit: v.to, mean: `${x} ${v.from} = ${out} ${v.to}`, lines: [] };
  }
});

/* ===== 8. refs ===== */
CALCS.push({
  id: 'normal', g: 'refs', t: 'القيم المرجعية', e: 'normal values', s: 'قيم شائعة للبالغين',
  info: true,
  src: [{ t: 'AACB harmonised blood gas intervals', u: 'https://aacb.asn.au/common/Uploaded%20files/aacb/guidelines%20and%20position%20statements/guidelines/AACB-endorsed%20Harmonisation%20Guidelines/202604%20GD01%20Harmonised%20Arterial%20and%20Venous%20Blood%20Gas%20RIs.pdf' }],
  table: [
    ['pH', '7.35 – 7.45'],
    ['PaCO₂', '35 – 45 mmHg'],
    ['HCO₃⁻', '22 – 26 mmol/L'],
    ['PaO₂', '80 – 100 mmHg'],
    ['SaO₂', '95 – 100 %'],
    ['Base excess', '−2 – +2'],
    ['Na⁺', '135 – 145 mmol/L'],
    ['K⁺', '3.5 – 5.0 mmol/L'],
    ['Cl⁻', '95 – 107 mmol/L'],
    ['Ca²⁺ (total)', '8.5 – 10.5 mg/dL'],
    ['Glucose (صائم)', '70 – 110 mg/dL'],
    ['Creatinine', '0.6 – 1.3 mg/dL'],
    ['BUN', '7 – 20 mg/dL'],
    ['Lactate', 'أقل من 2 mmol/L'],
    ['Hb (رجال)', '13 – 17 g/dL'],
    ['Hb (ستات)', '12 – 15 g/dL'],
    ['WBC', '4 – 11 ×10³/µL'],
    ['Platelets', '150 – 400 ×10³/µL'],
    ['INR', '0.8 – 1.2'],
    ['MAP', '70 – 100 mmHg']
  ],
  note: 'دي قيم مرجعية شائعة؛ معمل وحدتك ممكن يكون مختلف — اعتمد على ورقة المعمل.'
});

CALCS.push({
  id: 'fluid', g: 'refs', t: 'Fluid Balance', e: 'توازن السوائل', s: 'الداخل − (البول + الفقد التاني)',
  inp: [{ k: 'inn', l: 'الداخل (محاليل + فم)', u: 'mL', ph: '2500' }, { k: 'ur', l: 'البول', u: 'mL', ph: '1800' }, { k: 'oth', l: 'فقد تاني (تصريف، ترجيع، أنبوب)', u: 'mL', ph: '200' }, { k: 'wt', l: 'Weight', u: 'kg', ph: '70' }],
  src: [{ t: 'StatPearls — Insensible Fluid Loss', u: 'https://www.ncbi.nlm.nih.gov/books/NBK544219/' }],
  run(v) {
    if (!all(v, ['inn', 'ur'])) return null;
    const oth = ok(N(v.oth)) ? N(v.oth) : 0;
    const bal = N(v.inn) - (N(v.ur) + oth);
    const wt = N(v.wt);
    const ins = ok(wt) ? `${r0(wt * 0.5)} مل/ساعة تقريبًا` : '٦٠٠–٨٠٠ مل/يوم';
    let tone = 'ok', mean = 'متوازن.';
    if (bal > 1000) { tone = 'warn'; mean = 'زيادة سائلة — راجع الوذمة والتنفس والأكسجين.'; }
    else if (bal < -1000) { tone = 'warn'; mean = 'نقص سائل — راجع النبض والضغط والـurine output.'; }
    return { tone, val: (bal > 0 ? '+' : '') + r0(bal), unit: 'mL', mean, lines: [`الفقد غير المحسوس التقديري: ${ins} (المصدر: ٤٠–٨٠٠ مل/يوم)`] };
  }
});


/* ===== 9. drips additions (v1.4) ===== */
CALCS.push({
  id: 'gtt', g: 'drips', t: 'Drip rate — gtt/min', e: 'من غير مضخة', s: 'gtt/min = الحجم × drop factor ÷ (الوقت بالدقايق)',
  inp: [{ k: 'vol', l: 'حجم المحلول', u: 'mL', ph: '500' }, { k: 'hrs', l: 'الوقت', u: 'ساعة', ph: '6' },
        { k: 'df', l: 'Drop factor', type: 'sel', def: '20', opts: [['10', '10'], ['15', '15'], ['20', '20'], ['60', '60 — micro']] }],
  src: [{ t: 'Nursing Skills — IV infusions (NCBI)', u: 'https://www.ncbi.nlm.nih.gov/books/NBK593207/' },
        { t: 'StatPearls — Dose Calculation', u: 'https://www.ncbi.nlm.nih.gov/books/NBK430836/' }],
  run(v) {
    if (!all(v, ['vol', 'hrs']) || N(v.hrs) <= 0) return null;
    const gtt = N(v.vol) * N(v.df) / (N(v.hrs) * 60);
    const mlhr = N(v.vol) / N(v.hrs);
    return { tone: 'neutral', val: r0(gtt), unit: 'gtt/min',
      mean: `${r0(gtt)} نقطة في الدقيقة — يعني ${r0(mlhr)} مل/ساعة.`,
      lines: ['Drop factor من العلبة: ١٠/١٥/٢٠ للـmacro و٦٠ للـmicro', 'لو في مضخة استخدم مل/ساعة مش النقط'] };
  }
});

CALCS.push({
  id: 'kcl', g: 'drips', t: 'Potassium infusion rate', e: 'KCl — mmol/hr', s: 'mmol/hr = (mmol في الكيس ÷ الحجم) × المعدل',
  inp: [{ k: 'mmol', l: 'البوتاسيوم في الكيس', u: 'mmol', ph: '40' }, { k: 'vol', l: 'حجم الكيس', u: 'mL', ph: '1000' }, { k: 'rate', l: 'المعدل', u: 'mL/hr', ph: '125' }],
  src: [{ t: 'BNF — Potassium chloride (max 20 mmol/hour)', u: 'https://bnf.nice.org.uk/drugs/potassium-chloride/' }],
  run(v) {
    if (!all(v, ['mmol', 'vol', 'rate']) || N(v.vol) <= 0) return null;
    const conc = N(v.mmol) / N(v.vol) * 1000;
    const perHr = conc * N(v.rate) / 1000;
    let tone = 'ok', mean = 'داخل الحد الآمن (٢٠ mmol/ساعة أو أقل).';
    if (perHr > 20) { tone = 'bad'; mean = 'فوق ٢٠ mmol/ساعة — الحد الأقصى في BNF، قلّل المعدل.'; }
    else if (perHr > 10) { tone = 'warn'; mean = 'بين ١٠ و٢٠ mmol/ساعة — محتاج مراقبة قلبية ومراجعة الطبيب.'; }
    let warn = '';
    if (conc > 40) warn = `التركيز ${r0(conc)} mmol/L — فوق ٤٠ mmol/L مش للخط الطرفي (BNF)؛ لازم خط مركزي أو تخفيف.`;
    return { tone, val: r1(perHr), unit: 'mmol/hr', mean, warn,
      lines: [`التركيز المحسوب ${r0(conc)} mmol/L`, 'الحد الأقصى ٢٠ mmol/ساعة · الطرفي ≤ ٤٠ mmol/L'] };
  }
});

CALCS.push({
  id: 'abw', g: 'drips', t: 'Adjusted Body Weight', e: 'وزن الجرعات في السمنة', s: 'ABW = IBW + 0.4 × (الوزن الحالي − IBW)',
  inp: [{ k: 'ht', l: 'Height', u: 'cm', ph: '170' }, { k: 'sex', l: 'النوع', type: 'sel', opts: [['m', 'ذكر'], ['f', 'أنثى']], def: 'm' }, { k: 'wt', l: 'الوزن الحالي', u: 'kg', ph: '110' }],
  src: [{ t: 'Drug dosing in obese adults (Aust Prescr 2017)', u: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5662437/' },
        { t: 'Antimicrobial dosing in extremes of body weight', u: 'https://phw.nhs.wales/app/uploads/sites/2/2025/05/All-Wales-Antimicrobial-Dosing-in-Extremes-of-Body-Weight-in-adults.pdf' }],
  run(v) {
    if (!all(v, ['ht', 'wt'])) return null;
    const inches = N(v.ht) / 2.54;
    const ibw = (v.sex === 'f' ? 45.5 : 50) + 2.3 * (inches - 60);
    const abw = ibw + 0.4 * (N(v.wt) - ibw);
    const bmi = N(v.wt) / Math.pow(N(v.ht) / 100, 2);
    let tone = 'neutral', mean = `وزن الجرعات ${r1(abw)} كجم (IBW ${r0(ibw)}).`;
    if (N(v.wt) <= ibw) mean = `الوزن الحالي أقل من الـIBW — استخدم الوزن الفعلي (${r0(N(v.wt))} كجم) مش الـABW.`;
    else if (bmi < 30) mean = `BMI ${r1(bmi)} — مش في نطاق السمنة؛ الوزن الفعلي هو الأساس غالبًا.`;
    return { tone, val: r1(abw), unit: 'kg', mean,
      lines: [`IBW = ${r0(ibw)} كجم · الوزن الحالي ${r0(N(v.wt))} كجم · BMI ${r1(bmi)}`,
              'الـABW بتستخدم في أدوية معينة — مش لكل دواء؛ راجع بروتوكول الدواء نفسه'] };
  }
});

/* ================= UI ================= */
const app = $('#app'), hdr = $('#hdr');
const byId = id => CALCS.find(c => c.id === id);
const groupOf = id => GROUPS.find(g => g.id === id);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const store = {
  get(k, d) { try { const v = localStorage.getItem('icucalc:' + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('icucalc:' + k, JSON.stringify(v)); } catch (e) {} }
};

const favs = {
  list() { return store.get('favs', []); },
  has(id) { return this.list().indexOf(id) > -1; },
  toggle(id) {
    const l = this.list(), i = l.indexOf(id);
    if (i > -1) l.splice(i, 1); else l.unshift(id);
    store.set('favs', l);
    return i === -1;
  }
};

const hist = {
  list() { return store.get('hist', []); },
  add(e) {
    const l = this.list();
    if (l[0] && l[0].id === e.id && JSON.stringify(l[0].v) === JSON.stringify(e.v)) return;
    l.unshift(e);
    store.set('hist', l.slice(0, 40));
  },
  clear() { store.set('hist', []); }
};

/* theme */
function applyTheme() {
  const t = store.get('theme', 'auto');
  const dark = t === 'dark' || (t === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
function toggleTheme() {
  const now = document.documentElement.dataset.theme === 'dark';
  store.set('theme', now ? 'light' : 'dark');
  applyTheme();
  render();
}
applyTheme();

function header(html) { hdr.innerHTML = html; }
const backBtn = (hash, label) => `<button class="back" onclick="location.hash='${hash}'">↩ ${esc(label)}</button>`;
const themeBtn = () => `<button class="hbtn" id="themebtn" title="الوضع الليلي">${document.documentElement.dataset.theme === 'dark' ? '☀︎' : '☾'}</button>`;

function rowHTML(c) {
  const on = favs.has(c.id);
  return `<div class="rowwrap">
    <a class="row" href="#c/${c.id}">
      <div><div class="rt">${esc(c.t)}</div><div class="rs">${esc(c.e || '')}</div></div>
      <span class="chev">›</span>
    </a>
    <button class="star ${on ? 'on' : ''}" data-fav="${c.id}" aria-label="مفضلة">${on ? '★' : '☆'}</button>
  </div>`;
}

/* ---- home ---- */
function renderHome() {
  document.body.classList.remove('calc-fixed');
  header(`<div class="hrow"><h1>حاسبات العناية</h1>${themeBtn()}<span class="sub">ICU Calc</span></div>
    <div class="search"><input id="q" type="search" placeholder="دوّر على حاسبة… (shock، ABG، drips)" autocomplete="off"></div>`);
  const last = store.get('last', null);
  const lastCalc = last ? byId(last) : null;
  const favList = favs.list().map(byId).filter(Boolean);
  const h = hist.list();
  app.innerHTML = `
    ${favList.length ? `<div class="sectitle">المفضلة</div>${favList.map(rowHTML).join('')}` : ''}
    ${lastCalc && !favList.some(c => c.id === lastCalc.id) ? `<div class="sectitle">آخر حاسبة</div>${rowHTML(lastCalc)}` : ''}
    <div class="sectitle">الأقسام</div>
    <div class="grid" id="tiles">
      ${GROUPS.map(g => {
        const n = CALCS.filter(c => c.g === g.id).length;
        return `<a class="tile" href="#g/${g.id}"><div class="ic">${g.ic}</div><div class="tt">${esc(g.t)}</div><div class="ee">${esc(g.e)}</div><div class="n">${n} حاسبة</div></a>`;
      }).join('')}
    </div>
    <div class="sectitle">سجل الحسابات</div>
    <a class="row" href="#h"><div><div class="rt">آخر الحسابات</div><div class="rs">${h.length ? `${h.length} حساب محفوظ على الجهاز` : 'لسه مفيش حسابات'}</div></div><span class="chev">›</span></a>
    <div id="sr"></div>`;
  const q = $('#q');
  q.addEventListener('input', () => {
    const s = q.value.trim().toLowerCase();
    if (!s) { $('#tiles').style.display = ''; $('#sr').innerHTML = ''; return; }
    $('#tiles').style.display = 'none';
    const hits = CALCS.filter(c => (c.t + ' ' + (c.e || '') + ' ' + (c.s || '')).toLowerCase().includes(s));
    $('#sr').innerHTML = hits.length
      ? `<div class="sectitle">${hits.length} نتيجة</div>` + hits.map(c => `<a class="row" href="#c/${c.id}"><div><div class="rt">${esc(c.t)}</div><div class="rs">${esc(c.e || '')} · ${esc(groupOf(c.g).t)}</div></div><span class="chev">›</span></a>`).join('')
      : `<div class="empty">مفيش حاسبة بالاسم ده</div>`;
  });
}

/* ---- group ---- */
function renderGroup(gid) {
  document.body.classList.remove('calc-fixed');
  const g = groupOf(gid);
  if (!g) return renderHome();
  header(`${backBtn('', 'الأقسام')}${themeBtn()}<h2 class="ctitle">${esc(g.t)}</h2><p class="csub">${esc(g.e)}</p>`);
  app.innerHTML = CALCS.filter(c => c.g === gid).map(rowHTML).join('');
}

/* ---- history ---- */
function renderHistory() {
  document.body.classList.remove('calc-fixed');
  header(`${backBtn('', 'الأقسام')}<h2 class="ctitle">السجل</h2><p class="csub">آخر الحسابات على الجهاز</p>`);
  const list = hist.list();
  if (!list.length) { app.innerHTML = `<div class="empty">لسه مفيش حسابات محفوظة</div>`; return; }
  app.innerHTML = list.map((e, i) => {
    const c = byId(e.id); if (!c) return '';
    const d = new Date(e.ts);
    const t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    return `<a class="row" href="#c/${e.id}" data-hist="${i}">
      <div><div class="rt">${esc(c.t)} — ${esc(e.val)} ${esc(e.unit || '')}</div><div class="rs">${t} · ${esc(c.e || '')}</div></div>
      <span class="chev">›</span></a>`;
  }).join('') + `<button class="btn" id="clrh">مسح السجل</button>`;
  $('#clrh').addEventListener('click', () => { hist.clear(); renderHistory(); });
  app.querySelectorAll('[data-hist]').forEach(el => el.addEventListener('click', () => {
    const e = hist.list()[Number(el.dataset.hist)];
    if (e) store.set('v:' + e.id, e.v);
  }));
}

/* ---- calc ---- */
function renderCalc(id) {
  const c = byId(id);
  if (!c) return renderHome();
  store.set('last', c.id);
  const g = groupOf(c.g);
  const on = favs.has(c.id);
  header(`${backBtn('g/' + g.id, g.t)}<div class="hrow"><h2 class="ctitle">${esc(c.t)}</h2>
    <button class="hbtn star ${on ? 'on' : ''}" data-fav="${c.id}" aria-label="مفضلة">${on ? '★' : '☆'}</button>${themeBtn()}</div>
    <p class="csub">${esc(c.s || c.e || '')}</p>`);

  if (c.info) {
    app.innerHTML = `<div class="ref">${c.table.map(r => `<div><span>${esc(r[0])}</span><span>${esc(r[1])}</span></div>`).join('')}</div>
      ${c.note ? `<p class="note">${esc(c.note)}</p>` : ''}${srcHTML(c)}`;
    return;
  }

  const saved = store.get('v:' + c.id, {});
  const fields = c.inp.map(f => {
    const val = saved[f.k] !== undefined ? saved[f.k] : (f.def !== undefined ? f.def : '');
    if (f.type === 'sel') {
      return `<div class="field"><label>${esc(f.l)}</label><div class="inp"><select data-k="${f.k}">
        ${f.opts.map(o => `<option value="${esc(o[0])}" ${String(val) === String(o[0]) ? 'selected' : ''}>${esc(o[1])}</option>`).join('')}
      </select></div></div>`;
    }
    return `<div class="field"><label>${esc(f.l)}</label><div class="inp">
      <input data-k="${f.k}" type="text" inputmode="decimal" enterkeyhint="done" placeholder="${esc(f.ph || '')}" value="${esc(val)}" autocomplete="off">
      <span class="u">${esc(f.u || '')}</span></div></div>`;
  }).join('');

  const wide = !!c.wide;
  document.body.classList.toggle('calc-fixed', !wide);
  app.innerHTML = `<div class="fade">${wide ? '<div id="out"></div>' : ''}${fields}${wide ? '' : '<div id="out"></div>'}
    <button class="btn" id="clr">مسح الأرقام</button></div>`;

  const vals = () => { const v = {}; app.querySelectorAll('[data-k]').forEach(el => { v[el.dataset.k] = el.value; }); return v; };
  let timer = null;
  const paint = () => {
    const v = vals();
    store.set('v:' + c.id, v);
    let r = null;
    try { r = c.run(v); } catch (e) { r = null; }
    $('#out').innerHTML = r ? resultHTML(c, r) : `<div class="result t-neutral"><div class="mean">ادخل الأرقام المطلوبة.</div></div>`;
    if (r && r.val !== undefined && String(r.val).trim() && r.val !== '—') {
      clearTimeout(timer);
      timer = setTimeout(() => { hist.add({ id: c.id, ts: Date.now(), v, val: r.val, unit: r.unit || '' }); }, 1500);
    }
  };
  app.querySelectorAll('[data-k]').forEach(el => { el.addEventListener('input', paint); el.addEventListener('change', paint); });
  $('#clr').addEventListener('click', () => {
    app.querySelectorAll('[data-k]').forEach(el => {
      if (el.tagName === 'SELECT') { const f = c.inp.find(x => x.k === el.dataset.k); el.value = f.def !== undefined ? f.def : el.options[0].value; }
      else el.value = '';
    });
    paint();
  });
  paint();
}

function resultHTML(c, r) {
  if (r.blocks) {
    return r.blocks.map(b => {
      if (b.kind === 'banner') {
        const extra = (b.extra || []).map(e => `<div style="margin-top:8px;font-weight:600">${esc(e.t)}</div>`).join('');
        return `<div class="banner ${b.tone}"><span class="bt">${esc(b.title)}</span>${esc(b.detail)}${extra}</div>`;
      }
      return `<div class="blk"><h3>${esc(b.title)}</h3>
        <div class="big t-${b.tone || 'neutral'}"><span class="v" style="font-size:26px">${esc(b.big)}</span></div>
        <ul class="lines">${(b.lines || []).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
    }).join('') + srcHTML(c);
  }
  const chip = r.chip ? `<div class="chip">${esc(r.chip)}</div>` : '';
  const warn = r.warn ? `<div class="banner warn" style="margin:10px 0 0;font-size:13px">${esc(r.warn)}</div>` : '';
  const lines = (r.lines || []).filter(Boolean).map(l => `<li>${esc(l)}</li>`).join('');
  const more = (lines || warn) ? `<details class="more"><summary>تفاصيل</summary>${lines ? `<ul class="lines">${lines}</ul>` : ''}${warn}</details>` : '';
  const copyText = `${c.t}: ${r.val}${r.unit ? ' ' + r.unit : ''}${r.chip ? ' (' + r.chip + ')' : ''} — ${r.mean || ''}`;
  return `<div class="result">
    <div class="reshead">${chip}<button class="copy" data-copy="${esc(copyText)}">نسخ</button></div>
    <div class="big t-${r.tone || 'neutral'}"><span class="v">${esc(r.val)}</span><span class="un">${esc(r.unit || '')}</span></div>
    <div class="mean t-${r.tone || 'neutral'}">${esc(r.mean || '')}</div>
    ${more}
    ${srcHTML(c)}
  </div>`;
}

function srcHTML(c) {
  if (!c.src || !c.src.length) return '';
  const items = c.src.filter(s => s.u).map(s => `<a href="${esc(s.u)}" target="_blank" rel="noopener">${esc(s.t)}</a>`).join(' · ');
  return items ? `<div class="src">المصدر: ${items}</div>` : '';
}

/* delegated actions */
document.addEventListener('click', async (ev) => {
  const t = ev.target.closest('[data-fav]');
  if (t) { ev.preventDefault(); favs.toggle(t.dataset.fav); render(); return; }
  const th = ev.target.closest('#themebtn');
  if (th) { toggleTheme(); return; }
  const cp = ev.target.closest('[data-copy]');
  if (cp) {
    const text = cp.dataset.copy;
    try { await navigator.clipboard.writeText(text); } catch (e) {
      const ta = document.createElement('textarea'); ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand('copy'); } catch (e2) {}
      ta.remove();
    }
    cp.textContent = 'اتنسخ ✓';
    setTimeout(() => { cp.textContent = 'نسخ'; }, 1400);
  }
});

/* router */
function render() {
  const h = location.hash.replace(/^#/, '');
  if (h.startsWith('c/')) renderCalc(h.slice(2));
  else if (h.startsWith('g/')) renderGroup(h.slice(2));
  else if (h === 'h') renderHistory();
  else renderHome();
  window.scrollTo({ top: 0 });
}
window.addEventListener('hashchange', render);
$('#ver').textContent = VER;
render();

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
}
