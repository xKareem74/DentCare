/**
 * Bilingual (English / Arabic) post-procedure instruction templates.
 * Each template maps to a CDT procedure category for auto-suggestion.
 *
 * Section types:
 *   'do'      → green header, checkmark bullets
 *   'dont'    → red header, ✗ bullets
 *   'warning' → amber header, ⚠ bullets
 *   'info'    → blue header, ℹ bullets
 */

export const INSTRUCTION_TEMPLATES = [
  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_extraction',
    name: 'Post-Extraction Care',
    nameAr: 'تعليمات ما بعد الخلع',
    color: '#f43f5e',
    bgColor: '#fff1f2',
    category: 'Oral Surgery',
    sections: [
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Bite firmly on the gauze pad placed by your dentist for 30–45 minutes.',
            ar: 'اعض بإحكام على قطعة الشاش التي وضعها طبيبك لمدة 30–45 دقيقة.',
          },
          {
            en: 'Keep your head elevated — use an extra pillow when resting.',
            ar: 'حافظ على رفع رأسك — استخدم وسادة إضافية عند الاستراحة.',
          },
          {
            en: 'Apply an ice pack to your cheek for 10 minutes on, 10 minutes off during the first 24 hours.',
            ar: 'ضع كيس ثلج على خدّك 10 دقائق ثم ارفعه 10 دقائق خلال أول 24 ساعة.',
          },
          {
            en: 'Take prescribed medications on time, even if pain is mild.',
            ar: 'تناول الأدوية الموصوفة في مواعيدها حتى لو كان الألم خفيفاً.',
          },
          {
            en: 'Eat soft, cool foods (yoghurt, ice cream, mashed potato) for the first 24 hours.',
            ar: 'تناول أطعمة طرية وباردة (زبادي، آيس كريم، بطاطا مهروسة) خلال أول 24 ساعة.',
          },
          {
            en: 'Brush your remaining teeth gently, avoiding the extraction site.',
            ar: 'تفرش أسنانك الباقية برفق مع تجنب منطقة الخلع.',
          },
          {
            en: 'After 24 hours, rinse gently with warm salt water (½ teaspoon salt in a glass of water) after meals.',
            ar: 'بعد 24 ساعة، اشطف برفق بالماء المملح الدافئ (½ ملعقة صغيرة ملح في كوب ماء) بعد كل وجبة.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT rinse, spit, or use a straw for at least 24 hours — this can dislodge the blood clot.',
            ar: 'لا تشطف أو تبصق أو تستخدم أنبوب الشرب لمدة 24 ساعة على الأقل — قد يزعزع جلطة الدم.',
          },
          {
            en: 'Do NOT smoke for at least 48 hours (ideally 72 hours).',
            ar: 'لا تدخن لمدة 48 ساعة على الأقل (ويُفضَّل 72 ساعة).',
          },
          {
            en: 'Do NOT eat hot, hard, or crunchy foods until the area has healed.',
            ar: 'لا تأكل أطعمة ساخنة أو صلبة أو مقرمشة حتى يلتئم الجرح.',
          },
          {
            en: 'Do NOT touch or probe the socket with your tongue or finger.',
            ar: 'لا تلمس أو تفحص التجويف بلسانك أو إصبعك.',
          },
          {
            en: 'Do NOT exercise vigorously for 24–48 hours.',
            ar: 'لا تمارس تمارين رياضية مجهدة لمدة 24–48 ساعة.',
          },
        ],
      },
      {
        title: 'Contact us immediately if you notice',
        titleAr: 'تواصل معنا فوراً إذا لاحظت',
        type: 'warning',
        items: [
          {
            en: 'Bleeding that does not stop after 1 hour of firm pressure.',
            ar: 'نزيف لا يتوقف بعد ساعة من الضغط المستمر.',
          },
          {
            en: 'Severe or worsening pain after the first 2–3 days (possible dry socket).',
            ar: 'ألم شديد أو متزايد بعد 2–3 أيام (محتمل التهاب السنخ الجاف).',
          },
          {
            en: 'Swelling or fever above 38°C.',
            ar: 'تورم أو ارتفاع في الحرارة فوق 38 درجة مئوية.',
          },
          { en: 'Bad taste or smell from the socket.', ar: 'طعم أو رائحة كريهة من التجويف.' },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_rct',
    name: 'Post-Root Canal Care',
    nameAr: 'تعليمات ما بعد علاج العصب',
    color: '#ef4444',
    bgColor: '#fff5f5',
    category: 'Endodontics',
    sections: [
      {
        title: 'What to expect',
        titleAr: 'ماذا تتوقع',
        type: 'info',
        items: [
          {
            en: 'Mild to moderate soreness around the tooth for 2–5 days is normal.',
            ar: 'ألم خفيف إلى متوسط حول السن لمدة 2–5 أيام أمر طبيعي.',
          },
          {
            en: 'The tooth may feel slightly different to bite on until it is permanently restored.',
            ar: 'قد تشعر بفرق طفيف عند العض على السن حتى يتم ترميمها بشكل دائم.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Take the prescribed painkillers and/or antibiotics as directed.',
            ar: 'تناول المسكنات و/أو المضادات الحيوية الموصوفة كما هو موجّه.',
          },
          {
            en: 'Keep the area clean — brush and floss gently around the tooth.',
            ar: 'حافظ على نظافة المنطقة — تفرش وتنظّف بالخيط بلطف حول السن.',
          },
          {
            en: 'Schedule your crown or permanent restoration appointment as soon as possible.',
            ar: 'احجز موعد التاج أو الترميم الدائم في أقرب وقت ممكن.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT chew hard or crunchy food on the treated tooth until it is fully restored.',
            ar: 'لا تعض بالأكل الصلب أو المقرمش على السن المعالج حتى يتم ترميمه بشكل كامل.',
          },
          {
            en: 'Do NOT skip or delay the crown appointment — an unrestored root-canal tooth can crack.',
            ar: 'لا تؤجل أو تتجاهل موعد التاج — السن المعالج بدون تاج قد ينكسر.',
          },
        ],
      },
      {
        title: 'Contact us immediately if you notice',
        titleAr: 'تواصل معنا فوراً إذا لاحظت',
        type: 'warning',
        items: [
          { en: 'Swelling of the face, gum, or jaw.', ar: 'تورم في الوجه أو اللثة أو الفك.' },
          { en: 'The temporary filling falls out.', ar: 'سقوط الحشوة المؤقتة.' },
          {
            en: 'Pain that is severe and not relieved by medication.',
            ar: 'ألم شديد لا يتحسن مع الأدوية.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_whitening',
    name: 'Post-Whitening Care',
    nameAr: 'تعليمات ما بعد تبييض الأسنان',
    color: '#f59e0b',
    bgColor: '#fffbeb',
    category: 'Adjunctive General',
    sections: [
      {
        title: 'What to expect',
        titleAr: 'ماذا تتوقع',
        type: 'info',
        items: [
          {
            en: 'Mild sensitivity to hot, cold, or sweet foods for 24–48 hours is normal.',
            ar: 'حساسية خفيفة للحرارة والبرودة والأطعمة الحلوة لمدة 24–48 ساعة أمر طبيعي.',
          },
          {
            en: 'The whitening effect continues to develop for 24–48 hours after treatment.',
            ar: 'يستمر تأثير التبييض في التحسن لمدة 24–48 ساعة بعد الجلسة.',
          },
        ],
      },
      {
        title: 'White diet — first 48 hours',
        titleAr: 'الحمية البيضاء — أول 48 ساعة',
        type: 'do',
        items: [
          {
            en: 'Stick to white or pale-coloured foods: chicken, fish, rice, pasta, bananas, pears.',
            ar: 'التزم بالأطعمة البيضاء أو الفاتحة: دجاج، سمك، أرز، معكرونة، موز، كمثرى.',
          },
          {
            en: 'Drink water, milk, or clear/white drinks only.',
            ar: 'اشرب الماء أو الحليب أو المشروبات الشفافة فقط.',
          },
          {
            en: 'Use a sensitivity toothpaste (e.g. Sensodyne) twice daily.',
            ar: 'استخدم معجون أسنان للحساسية (مثل سنسوداين) مرتين يومياً.',
          },
        ],
      },
      {
        title: 'Avoid for 48 hours',
        titleAr: 'تجنب لمدة 48 ساعة',
        type: 'dont',
        items: [
          {
            en: 'Tea, coffee, red wine, cola, and dark-coloured juices.',
            ar: 'الشاي والقهوة ونبيذ أحمر والكولا والعصائر ذات الألوان الداكنة.',
          },
          {
            en: 'Tobacco or smoking (causes immediate re-staining).',
            ar: 'التبغ أو التدخين (يسبب إعادة التلوين الفوري).',
          },
          {
            en: 'Coloured sauces (ketchup, soy sauce, balsamic).',
            ar: 'الصلصات الملونة (كاتشاب، صوص الصويا، بلسمك).',
          },
          {
            en: 'Acidic foods (citrus, vinegar) — they increase sensitivity.',
            ar: 'الأطعمة الحمضية (الحمضيات، الخل) — تزيد الحساسية.',
          },
        ],
      },
      {
        title: 'Maintaining your results',
        titleAr: 'الحفاظ على النتيجة',
        type: 'info',
        items: [
          {
            en: 'Brush twice daily and floss once daily.',
            ar: 'تفرش مرتين يومياً وتنظّف بالخيط مرة في اليوم.',
          },
          {
            en: 'Use a whitening toothpaste to extend results.',
            ar: 'استخدم معجون أسنان للتبييض للحفاظ على النتيجة.',
          },
          {
            en: 'Avoid staining foods/drinks long-term. Use a straw for cold drinks.',
            ar: 'تجنب الأطعمة والمشروبات الملونة على المدى الطويل. استخدم ماصة للمشروبات الباردة.',
          },
          {
            en: 'A touch-up treatment may be needed every 6–12 months.',
            ar: 'قد تحتاج إلى جلسة تجديد كل 6–12 شهراً.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'snap_on_smile',
    name: 'Snap-On Smile Care',
    nameAr: 'العناية بالابتسامة المركّبة (سناب أون)',
    color: '#8b5cf6',
    bgColor: '#f5f3ff',
    category: 'Prosthodontics',
    sections: [
      {
        title: 'Inserting & removing',
        titleAr: 'التركيب والخلع',
        type: 'info',
        items: [
          {
            en: 'To insert: place on teeth and press gently with your fingers until it snaps into place.',
            ar: 'للتركيب: ضعه على أسنانك واضغط برفق بأصابعك حتى يثبت في مكانه.',
          },
          {
            en: 'To remove: use your fingernails on the back teeth to gently lift it off — never use sharp objects.',
            ar: 'للخلع: استخدم أظافرك عند الأسنان الخلفية لرفعه برفق — لا تستخدم أدوات حادة.',
          },
        ],
      },
      {
        title: 'Cleaning',
        titleAr: 'التنظيف',
        type: 'do',
        items: [
          { en: 'Rinse under cool water after each removal.', ar: 'اشطفه بماء بارد بعد كل خلع.' },
          {
            en: 'Clean daily with a soft toothbrush and mild liquid soap or the provided cleaning tablet.',
            ar: 'نظّفه يومياً بفرشاة ناعمة وصابون سائل خفيف أو قرص التنظيف المرفق.',
          },
          {
            en: 'Store in the protective case when not in use.',
            ar: 'احفظه في العلبة الواقية عند عدم الاستخدام.',
          },
          {
            en: 'Brush your own teeth thoroughly before inserting the appliance.',
            ar: 'تفرش أسنانك جيداً قبل وضع الجهاز.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT eat hard, sticky, or crunchy foods while wearing it — it is a cosmetic appliance, not a biting device.',
            ar: 'لا تأكل أطعمة صلبة أو لزجة أو مقرمشة أثناء ارتدائه — إنه جهاز تجميلي وليس للمضغ.',
          },
          {
            en: 'Do NOT use hot water for cleaning — it may warp the appliance.',
            ar: 'لا تستخدم الماء الساخن للتنظيف — قد يشوّه الجهاز.',
          },
          {
            en: 'Do NOT use whitening toothpaste or bleach — they can scratch or discolour it.',
            ar: 'لا تستخدم معجون التبييض أو المبيض — قد يخدش الجهاز أو يغير لونه.',
          },
          {
            en: 'Do NOT sleep with it in (unless specifically instructed).',
            ar: 'لا تنم وأنت ترتديه (إلا إذا نصحك طبيبك بذلك).',
          },
        ],
      },
      {
        title: 'Contact us if',
        titleAr: 'تواصل معنا إذا',
        type: 'warning',
        items: [
          {
            en: 'The appliance cracks, chips, or no longer fits properly.',
            ar: 'تشقّق الجهاز أو تكسّر أو لم يعد يلائم أسنانك.',
          },
          {
            en: 'You experience gum irritation that does not resolve within a few days.',
            ar: 'استمرت تهيّج اللثة لأكثر من بضعة أيام.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_implant',
    name: 'Post-Implant Care',
    nameAr: 'تعليمات ما بعد زراعة الأسنان',
    color: '#ec4899',
    bgColor: '#fdf2f8',
    category: 'Implants',
    sections: [
      {
        title: 'First 24 hours',
        titleAr: 'أول 24 ساعة',
        type: 'info',
        items: [
          {
            en: 'Expect some bleeding, swelling, and discomfort — this is normal.',
            ar: 'توقّع بعض النزيف والتورم والإزعاج — هذا طبيعي.',
          },
          {
            en: 'Swelling typically peaks at 48–72 hours before improving.',
            ar: 'يبلغ التورم ذروته عادةً في 48–72 ساعة ثم يتحسن.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Bite on gauze for 45–60 minutes to control bleeding.',
            ar: 'اعض على الشاش لمدة 45–60 دقيقة للتحكم في النزيف.',
          },
          {
            en: 'Apply ice packs (20 minutes on / 20 minutes off) for the first 24–48 hours.',
            ar: 'ضع أكياس ثلج (20 دقيقة ثم 20 دقيقة) خلال أول 24–48 ساعة.',
          },
          {
            en: 'Take all prescribed medications as directed.',
            ar: 'تناول جميع الأدوية الموصوفة حسب التوجيهات.',
          },
          {
            en: 'Eat soft foods only: soups, yoghurt, scrambled eggs, soft pasta.',
            ar: 'تناول أطعمة طرية فقط: حساء، زبادي، بيض مخفوق، معكرونة طرية.',
          },
          {
            en: 'Gently rinse with chlorhexidine mouthwash after 24 hours (as prescribed).',
            ar: 'اشطف برفق بغسول الكلورهيكسيدين بعد 24 ساعة (كما هو موصوف).',
          },
          {
            en: 'Keep the implant site clean using the prescribed oral hygiene routine.',
            ar: 'حافظ على نظافة منطقة الزرعة باتباع روتين العناية الفموية الموصوف.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT rinse vigorously or use a straw for 24 hours.',
            ar: 'لا تشطف بقوة أو تستخدم أنبوب الشرب لمدة 24 ساعة.',
          },
          {
            en: 'Do NOT smoke or use tobacco — it significantly impairs healing and implant integration.',
            ar: 'لا تدخن أو تستخدم التبغ — يضعف التئام الجروح وتثبيت الزرعة بشكل كبير.',
          },
          {
            en: 'Do NOT eat hard or crunchy food on the implant side.',
            ar: 'لا تأكل أطعمة صلبة أو مقرمشة على جانب الزرعة.',
          },
          {
            en: 'Do NOT exercise intensively for 3–5 days.',
            ar: 'لا تمارس تمارين مكثفة لمدة 3–5 أيام.',
          },
          {
            en: 'Do NOT skip follow-up appointments — osseointegration monitoring is essential.',
            ar: 'لا تتغيب عن مواعيد المتابعة — متابعة تثبيت الزرعة ضرورية.',
          },
        ],
      },
      {
        title: 'Contact us immediately if you notice',
        titleAr: 'تواصل معنا فوراً إذا لاحظت',
        type: 'warning',
        items: [
          {
            en: 'Implant feels loose or has moved.',
            ar: 'شعرت بأن الزرعة متحركة أو انتقلت من مكانها.',
          },
          { en: 'Fever over 38.5°C.', ar: 'ارتفاع درجة الحرارة فوق 38.5 درجة مئوية.' },
          {
            en: 'Severe uncontrolled pain or swelling spreading to the neck or eye.',
            ar: 'ألم شديد أو تورم يمتد للرقبة أو العين.',
          },
          {
            en: 'Pus or foul discharge from the site.',
            ar: 'صديد أو إفرازات كريهة من موضع الزرعة.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_scaling',
    name: 'Post-Scaling & Cleaning Care',
    nameAr: 'تعليمات ما بعد تنظيف الأسنان',
    color: '#8b5cf6',
    bgColor: '#f5f3ff',
    category: 'Periodontics',
    sections: [
      {
        title: 'What to expect',
        titleAr: 'ماذا تتوقع',
        type: 'info',
        items: [
          {
            en: 'Mild sensitivity and slight gum tenderness for 2–3 days is normal.',
            ar: 'حساسية خفيفة وإيلام خفيف في اللثة لمدة 2–3 أيام أمر طبيعي.',
          },
          {
            en: 'Gums may appear to recede slightly — this is the swelling resolving, not real recession.',
            ar: 'قد تبدو اللثة وكأنها انحسرت قليلاً — هذا بسبب زوال الانتفاخ وليس انحساراً حقيقياً.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Rinse gently with warm salt water (½ teaspoon in a glass) 2–3 times daily.',
            ar: 'اشطف برفق بماء دافئ مملح (½ ملعقة صغيرة في كوب) 2–3 مرات يومياً.',
          },
          {
            en: 'Use a soft-bristled toothbrush and brush gently for the first few days.',
            ar: 'استخدم فرشاة ذات شعيرات ناعمة وتفرش برفق لأول بضعة أيام.',
          },
          {
            en: 'Floss daily — it is the most important tool for gum health.',
            ar: 'استخدم الخيط يومياً — إنه أهم أداة لصحة اللثة.',
          },
          {
            en: 'Use any prescribed antibacterial mouthwash.',
            ar: 'استخدم أي غسول فم مضاد للبكتيريا موصوف لك.',
          },
          {
            en: 'Maintain your recall schedule (every 3–6 months as advised).',
            ar: 'احافظ على مواعيد المتابعة الدورية (كل 3–6 أشهر كما نصح طبيبك).',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Avoid very hot or very cold foods for 24–48 hours.',
            ar: 'تجنب الأطعمة الساخنة جداً أو الباردة جداً لمدة 24–48 ساعة.',
          },
          {
            en: 'Avoid hard or crunchy foods for 24 hours.',
            ar: 'تجنب الأطعمة الصلبة أو المقرمشة لمدة 24 ساعة.',
          },
          {
            en: 'Avoid smoking — it is the primary cause of gum disease and impairs healing.',
            ar: 'تجنب التدخين — إنه السبب الرئيسي لأمراض اللثة ويعيق الشفاء.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_filling',
    name: 'Post-Filling Care',
    nameAr: 'تعليمات ما بعد الحشو',
    color: '#f59e0b',
    bgColor: '#fffbeb',
    category: 'Restorative',
    sections: [
      {
        title: 'What to expect',
        titleAr: 'ماذا تتوقع',
        type: 'info',
        items: [
          {
            en: 'Some sensitivity to hot, cold, and sweet foods for a few days is normal.',
            ar: 'حساسية خفيفة للحرارة والبرودة والحلويات لبضعة أيام أمر طبيعي.',
          },
          {
            en: 'If anesthetic was used, numbness will wear off in 1–3 hours.',
            ar: 'إذا تم استخدام مخدر، ستزول أثاره في غضون 1–3 ساعات.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Wait until numbness fully wears off before eating.',
            ar: 'انتظر حتى يزول التخدير تماماً قبل الأكل.',
          },
          {
            en: 'Bite normally — if the bite feels high, contact us for an adjustment.',
            ar: 'اعض بشكل طبيعي — إذا شعرت أن العض مرتفع، تواصل معنا لتعديل الحشوة.',
          },
          {
            en: 'Brush and floss normally around the filled tooth.',
            ar: 'تفرش وتنظّف بالخيط بشكل طبيعي حول السن المحشوّة.',
          },
          {
            en: 'Use a sensitivity toothpaste if needed.',
            ar: 'استخدم معجون حساسية إذا لزم الأمر.',
          },
        ],
      },
      {
        title: 'Avoid for 24 hours (amalgam fillings only)',
        titleAr: 'تجنب لمدة 24 ساعة (حشوات الأملغم فقط)',
        type: 'dont',
        items: [
          {
            en: 'Avoid chewing hard foods on the filled tooth for 24 hours to allow full setting.',
            ar: 'تجنب مضغ الأطعمة الصلبة على السن المحشوّة لمدة 24 ساعة للسماح للحشوة بالتصلب الكامل.',
          },
        ],
      },
      {
        title: 'Contact us if',
        titleAr: 'تواصل معنا إذا',
        type: 'warning',
        items: [
          {
            en: 'The filling feels high or your bite is uneven after 2–3 days.',
            ar: 'كانت الحشوة مرتفعة أو العض غير منتظم بعد 2–3 أيام.',
          },
          {
            en: 'Sensitivity worsens or does not improve after 2 weeks.',
            ar: 'تفاقمت الحساسية أو لم تتحسن بعد أسبوعين.',
          },
          { en: 'Part of the filling breaks or falls out.', ar: 'تكسّر جزء من الحشوة أو سقطت.' },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_crown',
    name: 'Crown & Bridge Care',
    nameAr: 'العناية بالتاج والجسر',
    color: '#06b6d4',
    bgColor: '#ecfeff',
    category: 'Prosthodontics',
    sections: [
      {
        title: 'Temporary crown/bridge',
        titleAr: 'التاج / الجسر المؤقت',
        type: 'info',
        items: [
          {
            en: 'The temporary is fragile — treat it with care until your permanent crown arrives.',
            ar: 'التاج المؤقت هش — تعامل معه بحرص حتى يصل التاج الدائم.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Chew on the opposite side where possible while the temporary is in place.',
            ar: 'اعض على الجانب الآخر قدر الإمكان أثناء وجود التاج المؤقت.',
          },
          {
            en: 'Clean around the crown with a soft brush and floss gently (slide floss out sideways — do not snap up).',
            ar: 'نظّف حول التاج بفرشاة ناعمة ونظّف بالخيط برفق (أزل الخيط جانبياً — لا ترفعه بقوة للأعلى).',
          },
          {
            en: 'Keep your next appointment for fitting the permanent crown.',
            ar: 'حافظ على موعدك القادم لتركيب التاج الدائم.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Sticky or chewy foods (toffee, gum, caramel) — they can pull off the temporary.',
            ar: 'الأطعمة اللزجة (تافي، علكة، كراميل) — قد تسحب التاج المؤقت.',
          },
          {
            en: 'Very hard foods (ice, hard sweets, nuts) — they can crack the crown.',
            ar: 'الأطعمة الصلبة جداً (ثلج، حلوى صلبة، مكسرات) — قد تكسر التاج.',
          },
          {
            en: 'Using your crown to open packaging or bite nails.',
            ar: 'استخدام التاج لفتح العبوات أو قضم الأظافر.',
          },
        ],
      },
      {
        title: 'Contact us if',
        titleAr: 'تواصل معنا إذا',
        type: 'warning',
        items: [
          {
            en: 'The temporary crown comes off — bring it with you to the appointment.',
            ar: 'سقط التاج المؤقت — أحضره معك إلى الموعد.',
          },
          {
            en: 'You feel persistent pain or pressure under the crown.',
            ar: 'شعرت بألم أو ضغط مستمر تحت التاج.',
          },
          {
            en: 'The crown feels high or your bite has changed.',
            ar: 'شعرت أن التاج مرتفع أو تغيّر العض لديك.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'braces_care',
    name: 'Orthodontic Appliance Care',
    nameAr: 'العناية بجهاز التقويم',
    color: '#14b8a6',
    bgColor: '#f0fdfa',
    category: 'Orthodontics',
    sections: [
      {
        title: 'After adjustment visits',
        titleAr: 'بعد جلسات التعديل',
        type: 'info',
        items: [
          {
            en: 'Soreness for 2–4 days after each adjustment visit is normal — soft foods and pain relief help.',
            ar: 'ألم خفيف لمدة 2–4 أيام بعد كل جلسة تعديل أمر طبيعي — الأطعمة الطرية والمسكنات تساعد.',
          },
        ],
      },
      {
        title: 'Daily cleaning',
        titleAr: 'التنظيف اليومي',
        type: 'do',
        items: [
          {
            en: 'Brush after every meal using a soft brush at 45° angle around each bracket.',
            ar: 'تفرش بعد كل وجبة بفرشاة ناعمة بزاوية 45° حول كل براكيت.',
          },
          {
            en: 'Use an interdental brush to clean under wires and between brackets.',
            ar: 'استخدم فرشاة بين الأسنان لتنظيف ما تحت الأسلاك وبين البراكيت.',
          },
          {
            en: 'Floss once daily using a floss threader or orthodontic floss.',
            ar: 'نظّف بالخيط مرة يومياً باستخدام موجّه الخيط أو خيط التقويم الخاص.',
          },
          {
            en: 'Use fluoride mouthwash nightly to prevent decalcification (white spots).',
            ar: 'استخدم غسول فم بالفلوريد ليلاً للوقاية من نقص التكلّس (البقع البيضاء).',
          },
        ],
      },
      {
        title: 'Foods to avoid',
        titleAr: 'أطعمة يجب تجنبها',
        type: 'dont',
        items: [
          {
            en: 'Hard foods: raw carrots, apples (bite into), hard sweets, ice, nuts.',
            ar: 'الأطعمة الصلبة: الجزر الخام، التفاح (قضمه مباشرة)، الحلوى الصلبة، الثلج، المكسرات.',
          },
          {
            en: 'Sticky foods: chewing gum, toffee, caramel, dried fruit.',
            ar: 'الأطعمة اللزجة: العلكة، التافي، الكراميل، الفواكه المجففة.',
          },
          { en: 'Chewy bread or pizza crusts.', ar: 'خبز مطاطي أو حواف البيتزا المطاطية.' },
          {
            en: 'Fizzy and sugary drinks (increase decay risk significantly).',
            ar: 'المشروبات الغازية والسكرية (تزيد خطر التسوس بشكل كبير).',
          },
        ],
      },
      {
        title: 'Contact us if',
        titleAr: 'تواصل معنا إذا',
        type: 'warning',
        items: [
          {
            en: 'A bracket comes loose or a wire breaks or pokes your cheek.',
            ar: 'انفصل براكيت أو انكسر سلك أو أنه يؤذي خدّك.',
          },
          { en: 'You lose or break a retainer.', ar: 'فقدت أو كسرت جهاز التثبيت.' },
          {
            en: 'Soreness persists beyond 5 days after an adjustment.',
            ar: 'استمر الألم أكثر من 5 أيام بعد جلسة التعديل.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'denture_care',
    name: 'Denture Care',
    nameAr: 'العناية بطقم الأسنان',
    color: 'text.secondary',
    bgColor: 'background.default',
    category: 'Prosthodontics',
    sections: [
      {
        title: 'New denture — what to expect',
        titleAr: 'طقم جديد — ماذا تتوقع',
        type: 'info',
        items: [
          {
            en: 'Soreness, excess saliva, and minor speech changes for the first few weeks are normal.',
            ar: 'ألم خفيف، زيادة اللعاب، وتغيّرات بسيطة في الكلام خلال الأسابيع الأولى أمر طبيعي.',
          },
          {
            en: 'Multiple adjustment appointments may be needed — do not adjust the denture yourself.',
            ar: 'قد تحتاج إلى عدة مواعيد لتعديل الطقم — لا تحاول تعديله بنفسك.',
          },
        ],
      },
      {
        title: 'Daily care',
        titleAr: 'العناية اليومية',
        type: 'do',
        items: [
          {
            en: 'Remove the denture and clean it after every meal.',
            ar: 'أخرج الطقم ونظّفه بعد كل وجبة.',
          },
          {
            en: 'Clean with a soft denture brush and mild soap or denture cleaner — not regular toothpaste.',
            ar: 'نظّفه بفرشاة طقم ناعمة وصابون خفيف أو منظّف طقم خاص — ليس معجون الأسنان العادي.',
          },
          {
            en: 'Rinse your mouth and gums with warm water or mouthwash after removing the denture.',
            ar: 'اشطف فمك ولثتك بماء دافئ أو غسول فم بعد خلع الطقم.',
          },
          {
            en: 'Soak the denture overnight in water or denture solution.',
            ar: 'نقّع الطقم طوال الليل في الماء أو محلول الطقم الخاص.',
          },
          {
            en: 'Handle over a folded towel or basin of water — dentures break easily if dropped.',
            ar: 'أمسك الطقم فوق منشفة مطوية أو حوض ماء — الطقم يتكسر بسهولة عند السقوط.',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT use regular toothpaste — it is abrasive and scratches the denture surface.',
            ar: 'لا تستخدم معجون الأسنان العادي — إنه حبيبي ويخدش سطح الطقم.',
          },
          {
            en: 'Do NOT use very hot water — it can warp the denture.',
            ar: 'لا تستخدم الماء الساخن جداً — قد يشوّه الطقم.',
          },
          {
            en: 'Do NOT sleep with dentures in (unless specifically advised).',
            ar: 'لا تنم وأنت ترتدي الطقم (إلا إذا نصحك طبيبك بذلك).',
          },
          {
            en: 'Do NOT use adhesive excessively — if your denture needs adhesive, see us for refitting.',
            ar: 'لا تستخدم اللاصق بكثرة — إذا احتاج الطقم للاصق، تعال إلينا لإعادة المقاسة.',
          },
        ],
      },
      {
        title: 'Contact us if',
        titleAr: 'تواصل معنا إذا',
        type: 'warning',
        items: [
          {
            en: 'The denture becomes loose, rocks, or causes persistent sore spots.',
            ar: 'أصبح الطقم متحركاً أو مترجرجاً أو يسبب جروحاً مستمرة.',
          },
          {
            en: 'The denture chips, cracks, or a tooth breaks off.',
            ar: 'تشقّق الطقم أو انكسر أو سقطت سنّ منه.',
          },
          {
            en: 'You notice changes in your gums or jaw under the denture.',
            ar: 'لاحظت تغيرات في لثتك أو فكّك تحت الطقم.',
          },
        ],
      },
    ],
  },

  // ──────────────────────────────────────────────────────────────────────────
  {
    id: 'post_perio_surgery',
    name: 'Post-Periodontal Surgery Care',
    nameAr: 'تعليمات ما بعد جراحة اللثة',
    color: '#8b5cf6',
    bgColor: '#f5f3ff',
    category: 'Periodontics',
    sections: [
      {
        title: 'First 24 hours',
        titleAr: 'أول 24 ساعة',
        type: 'info',
        items: [
          {
            en: 'Swelling, bruising, and discomfort are expected and will peak at 48–72 hours.',
            ar: 'التورم والكدمات والألم متوقعة وستبلغ ذروتها في 48–72 ساعة.',
          },
          {
            en: 'A periodontal dressing (pack) may have been placed — do not remove it.',
            ar: 'قد تم وضع ضمادة لثة (باك) — لا تحاول إزالتها.',
          },
        ],
      },
      {
        title: 'Do',
        titleAr: 'يجب عليك',
        type: 'do',
        items: [
          {
            en: 'Apply ice packs for the first 24–48 hours (20 min on / 20 min off).',
            ar: 'ضع أكياس ثلج خلال أول 24–48 ساعة (20 دقيقة ثم 20 دقيقة).',
          },
          {
            en: 'Take all prescribed medications on schedule.',
            ar: 'تناول جميع الأدوية الموصوفة في مواعيدها.',
          },
          { en: 'Rest and keep your head elevated.', ar: 'ارتاح وحافظ على رفع رأسك.' },
          {
            en: 'Rinse very gently with the prescribed chlorhexidine mouthwash after 24 hours.',
            ar: 'اشطف برفق جداً بغسول الكلورهيكسيدين الموصوف بعد 24 ساعة.',
          },
          {
            en: 'Eat soft, cool foods: smoothies, soup, yoghurt, mashed foods.',
            ar: 'تناول أطعمة طرية وباردة: عصائر سميكة، حساء، زبادي، أطعمة مهروسة.',
          },
          {
            en: 'Attend your dressing-removal appointment (usually 7–10 days).',
            ar: 'احضر موعد إزالة الضمادة (عادةً بعد 7–10 أيام).',
          },
        ],
      },
      {
        title: 'Avoid',
        titleAr: 'تجنب',
        type: 'dont',
        items: [
          {
            en: 'Do NOT brush the surgical area until told it is safe to do so.',
            ar: 'لا تفرش منطقة الجراحة حتى يخبرك الطبيب بأن ذلك آمن.',
          },
          {
            en: 'Do NOT disturb the periodontal dressing with your tongue or fingers.',
            ar: 'لا تحرّك ضمادة اللثة بلسانك أو أصابعك.',
          },
          {
            en: 'Do NOT smoke for at least 2 weeks — smoking severely impairs periodontal healing.',
            ar: 'لا تدخن لمدة أسبوعين على الأقل — التدخين يعيق الشفاء بشكل كبير.',
          },
          {
            en: 'Do NOT exercise strenuously for 3–5 days.',
            ar: 'لا تمارس تمارين شديدة لمدة 3–5 أيام.',
          },
          {
            en: 'Avoid hot, hard, spicy, or alcoholic foods and beverages.',
            ar: 'تجنب الأطعمة والمشروبات الساخنة أو الصلبة أو الحارة أو الكحولية.',
          },
        ],
      },
      {
        title: 'Contact us immediately if you notice',
        titleAr: 'تواصل معنا فوراً إذا لاحظت',
        type: 'warning',
        items: [
          {
            en: 'Heavy or persistent bleeding that does not stop with gentle pressure.',
            ar: 'نزيف غزير أو مستمر لا يتوقف بالضغط الخفيف.',
          },
          {
            en: 'The periodontal dressing falls off before your removal appointment.',
            ar: 'سقوط ضمادة اللثة قبل موعد إزالتها.',
          },
          { en: 'Fever, severe swelling, or pus.', ar: 'ارتفاع الحرارة أو تورم شديد أو صديد.' },
          { en: 'Severe pain not controlled by medication.', ar: 'ألم شديد لا تتحكم فيه الأدوية.' },
        ],
      },
    ],
  },
];

/**
 * Returns a template by ID, or null if not found.
 */
export function getTemplateById(id) {
  return INSTRUCTION_TEMPLATES.find((t) => t.id === id) || null;
}

/**
 * Returns the best-matching template for a CDT procedure category name, or null.
 */
export function getTemplateForProcedureCategory(category) {
  if (!category) return null;
  const MAP = {
    'Oral Surgery': 'post_extraction',
    Endodontics: 'post_rct',
    'Adjunctive General': 'post_whitening',
    Periodontics: 'post_scaling',
    Restorative: 'post_filling',
    Prosthodontics: 'post_crown',
    Implants: 'post_implant',
    Orthodontics: 'braces_care',
  };
  const id = MAP[category];
  return id ? getTemplateById(id) : null;
}

/**
 * Derives the CDT category name from a procedure code (e.g. "D3330" → "Endodontics").
 * Used when appointment records have a procedure_code but no category field.
 */
export function getCategoryFromProcedureCode(code) {
  if (!code) return null;
  const digits = parseInt(code.replace(/\D/g, ''), 10);
  if (digits >= 100 && digits <= 999) return 'Diagnostic';
  if (digits >= 1000 && digits <= 1999) return 'Preventive';
  if (digits >= 2000 && digits <= 2999) return 'Restorative';
  if (digits >= 3000 && digits <= 3999) return 'Endodontics';
  if (digits >= 4000 && digits <= 4999) return 'Periodontics';
  if (digits >= 5000 && digits <= 5999) return 'Prosthodontics';
  if (digits >= 6000 && digits <= 6999) return 'Implants';
  if (digits >= 7000 && digits <= 7999) return 'Oral Surgery';
  if (digits >= 8000 && digits <= 8999) return 'Orthodontics';
  return null;
}

/**
 * Per-template emoji icons, shared between the issue dialog and the history list.
 */
export const TEMPLATE_ICONS = {
  post_extraction: '🦷',
  post_rct: '🔬',
  post_whitening: '✨',
  snap_on_smile: '😁',
  post_implant: '🔩',
  post_scaling: '🫧',
  post_filling: '🛠',
  post_crown: '👑',
  braces_care: '📎',
  denture_care: '🫦',
  post_perio_surgery: '🩺',
};
