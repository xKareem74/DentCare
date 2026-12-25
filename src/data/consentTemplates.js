/**
 * Consent form wording.
 *
 * These are starting points, not legal advice — every clinic edits them to
 * match what its own regulator and insurer require, which is why the text is
 * editable in the dialog before signing and is stored with the signed form
 * rather than referenced by id. A form has to still say what the patient
 * actually agreed to years later, even after this file has changed.
 *
 * Bilingual for the same reason the appointment reminders are: patients here
 * read one or the other.
 */

const shared = {
  risksIntro:
    'No dental treatment is entirely without risk. The following may occur, and I have had the opportunity to ask questions about them:',
  risksIntroAr:
    'لا يخلو أي علاج أسنان من المخاطر تماماً. قد يحدث ما يلي، وقد أتيحت لي الفرصة لطرح الأسئلة بشأنه:',
  closing:
    'I confirm that the treatment has been explained to me in terms I understand, that my questions have been answered, and that I consent to it going ahead.',
  closingAr:
    'أؤكد أن العلاج قد شُرح لي بعبارات أفهمها، وأنه تمت الإجابة على أسئلتي، وأنني أوافق على إجرائه.',
};

const build = ({ intro, introAr, risks, risksAr, extra = '', extraAr = '' }) => ({
  en: [
    intro,
    '',
    shared.risksIntro,
    ...risks.map((r) => `• ${r}`),
    extra ? `\n${extra}` : '',
    '',
    shared.closing,
  ]
    .filter((line) => line !== null)
    .join('\n'),
  ar: [
    introAr,
    '',
    shared.risksIntroAr,
    ...risksAr.map((r) => `• ${r}`),
    extraAr ? `\n${extraAr}` : '',
    '',
    shared.closingAr,
  ]
    .filter((line) => line !== null)
    .join('\n'),
});

export const CONSENT_TEMPLATES = [
  {
    key: 'extraction',
    title: 'Consent to Tooth Extraction',
    titleAr: 'إقرار بالموافقة على خلع الأسنان',
    ...build({
      intro:
        'I consent to the extraction of the tooth or teeth identified below, and to any anaesthetic required to carry it out.',
      introAr: 'أوافق على خلع السن أو الأسنان المحددة أدناه، وعلى أي تخدير لازم لإجراء ذلك.',
      risks: [
        'Pain, swelling and bruising for several days afterwards',
        'Bleeding that may take time to settle',
        'Infection of the socket, which may need further treatment',
        'Injury to nearby teeth, fillings or crowns',
        'Numbness of the lip, chin or tongue, which is usually temporary but can be lasting',
        'A fragment of root being left in place where removing it would cause more harm',
        'An opening into the sinus when upper back teeth are removed',
      ],
      risksAr: [
        'ألم وتورّم وكدمات لعدة أيام بعد الإجراء',
        'نزيف قد يستغرق وقتاً حتى يتوقف',
        'التهاب مكان الخلع، وقد يحتاج إلى علاج إضافي',
        'إصابة الأسنان أو الحشوات أو التيجان المجاورة',
        'تنميل في الشفة أو الذقن أو اللسان، غالباً مؤقت وقد يستمر',
        'بقاء جزء من الجذر إذا كان استخراجه سيسبب ضرراً أكبر',
        'فتحة في الجيب الأنفي عند خلع الأضراس العلوية الخلفية',
      ],
    }),
  },
  {
    key: 'root_canal',
    title: 'Consent to Root Canal Treatment',
    titleAr: 'إقرار بالموافقة على علاج الجذور',
    ...build({
      intro:
        'I consent to root canal treatment of the tooth identified below. I understand it is usually carried out over more than one visit.',
      introAr: 'أوافق على علاج جذور السن المحدد أدناه. وأفهم أنه يتم عادةً على أكثر من جلسة.',
      risks: [
        'The treatment may not save the tooth, and extraction may still be needed',
        'An instrument may separate inside the canal',
        'The tooth may become brittle and require a crown',
        'Discomfort between visits and after completion',
        'A canal may be blocked or curved such that it cannot be fully cleaned',
      ],
      risksAr: [
        'قد لا ينجح العلاج في إنقاذ السن وقد يظل الخلع ضرورياً',
        'قد تنكسر أداة داخل القناة',
        'قد يصبح السن هشاً ويحتاج إلى تركيب تاج',
        'ألم بين الجلسات وبعد انتهاء العلاج',
        'قد تكون القناة مسدودة أو منحنية بحيث يتعذر تنظيفها بالكامل',
      ],
      extra:
        'I understand that a tooth treated this way normally needs a crown to protect it, and that this is a separate treatment and a separate cost.',
      extraAr:
        'أفهم أن السن المعالج بهذه الطريقة يحتاج عادةً إلى تاج لحمايته، وأن ذلك علاج منفصل بتكلفة منفصلة.',
    }),
  },
  {
    key: 'implant',
    title: 'Consent to Dental Implant',
    titleAr: 'إقرار بالموافقة على زراعة الأسنان',
    ...build({
      intro:
        'I consent to the surgical placement of a dental implant, and to the associated procedures explained to me.',
      introAr: 'أوافق على الزراعة الجراحية لغرسة أسنان وعلى الإجراءات المرتبطة بها التي شُرحت لي.',
      risks: [
        'The implant may fail to integrate with the bone and need removal',
        'Infection at the implant site',
        'Injury to nerves, causing numbness that can be lasting',
        'Injury to the sinus in the upper jaw, sometimes needing a bone graft',
        'Treatment taking several months from placement to final restoration',
        'The need for further surgery if healing does not go as expected',
      ],
      risksAr: [
        'قد تفشل الغرسة في الاندماج مع العظم وتحتاج إلى إزالة',
        'التهاب في موضع الغرسة',
        'إصابة الأعصاب مسببة تنميلاً قد يستمر',
        'إصابة الجيب الأنفي في الفك العلوي وقد تستدعي ترقيع عظم',
        'استغراق العلاج عدة أشهر من الزراعة حتى التركيب النهائي',
        'الحاجة إلى جراحة إضافية إذا لم يسر الالتئام كما هو متوقع',
      ],
    }),
  },
  {
    key: 'anaesthesia',
    title: 'Consent to Local Anaesthesia',
    titleAr: 'إقرار بالموافقة على التخدير الموضعي',
    ...build({
      intro:
        'I consent to the administration of local anaesthetic for my dental treatment. I have declared any allergies and any medication I am taking.',
      introAr:
        'أوافق على إعطاء مخدر موضعي لعلاج أسناني. وقد أفصحت عن أي حساسية وأي أدوية أتناولها.',
      risks: [
        'Numbness lasting several hours, occasionally longer',
        'Soreness or bruising at the injection site',
        'A rapid heartbeat for a short period',
        'Accidental biting of a numb lip, cheek or tongue',
        'Rarely, an allergic reaction',
      ],
      risksAr: [
        'تنميل يستمر لعدة ساعات، وأحياناً أطول',
        'ألم أو كدمة في موضع الحقن',
        'تسارع في ضربات القلب لفترة قصيرة',
        'عض الشفة أو الخد أو اللسان بالخطأ أثناء التنميل',
        'نادراً، حدوث رد فعل تحسسي',
      ],
    }),
  },
  {
    key: 'general',
    title: 'General Consent to Treatment',
    titleAr: 'إقرار عام بالموافقة على العلاج',
    ...build({
      intro:
        'I consent to the course of dental treatment described below, and to the examinations, x-rays and anaesthetic needed to carry it out.',
      introAr:
        'أوافق على خطة العلاج الموضحة أدناه، وعلى الفحوصات والأشعة والتخدير اللازمة لتنفيذها.',
      risks: [
        'Treatment may need to change once work is under way and more is known',
        'The estimated cost may change if the plan changes',
        'Sensitivity or discomfort after treatment',
        'Existing fillings or crowns may need replacing',
      ],
      risksAr: [
        'قد تتغير خطة العلاج بعد بدء العمل وظهور معطيات جديدة',
        'قد تتغير التكلفة التقديرية إذا تغيرت الخطة',
        'حساسية أو ألم بعد العلاج',
        'قد تحتاج الحشوات أو التيجان الحالية إلى استبدال',
      ],
    }),
  },
];

export const templateByKey = (key) => CONSENT_TEMPLATES.find((t) => t.key === key) || null;

export default CONSENT_TEMPLATES;
