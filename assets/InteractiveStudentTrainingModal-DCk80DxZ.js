import{n as e}from"./rolldown-runtime-WkwZ5CU-.js";import{H as t,O as n,Y as r,_ as i,_t as a,a as o,at as s,ct as c,dt as l,f as ee,lt as u,mt as d,n as te,o as f,ot as p,p as m,y as ne}from"./icons-DVlPW3pc.js";import{A as h,D as g,E as _,M as v,O as y,T as b,k as x,w as S}from"./index-D29ymoU_.js";import{t as C}from"./react-vendor-Cglwz5V0.js";var w=e(a(),1),T=y.map(e=>e.snellen),E=[`6/6`,`6/7.5`,`6/9.5`,`6/12`,`6/18`,`6/24`,`6/36`,`6/60`,`أقل من 6/60`,x],D={smartOd:`6/6`,smartOs:`6/6`,paperOd:`6/6`,paperOs:`6/6`,hirschbergMM:0,mrd1MM:4,asthenopiaScore:0,externalEyeFindings:[],diabetes:!1,eyePain:!1},O=[{...D,id:`case-normal`,title:`فحص ضمن الحدود`,story:`العينان 6/6 في المحطتين، القياسان طبيعيان، ولا توجد أعراض أو علامات خارجية.`},{...D,id:`case-review-acuity`,title:`حدة 6/12`,story:`أسوأ عينة هي 6/12، وكل القياسات الأخرى ضمن الحدود.`,smartOd:`6/12`,paperOd:`6/12`},{...D,id:`case-urgent-acuity`,title:`حدة 6/36`,story:`أسوأ عينة هي 6/36، بينما القياسات العين طبيعية.`,smartOd:`6/36`,paperOd:`6/36`},{...D,id:`case-untestable`,title:`طفل غير قابل للفحص`,story:`تعذّر فحص العين اليمنى، وسُجّل الرمز 88 في المحطة الرقمية.`,smartOd:x},{...D,id:`case-iod`,title:`فرق بين العينين 0.20`,story:`العين اليمنى 6/6 واليسرى 6/9.5 في المحطتين، وفرق LogMAR يساوي 0.20.`,smartOs:`6/9.5`,paperOs:`6/9.5`},{...D,id:`case-asthenopia`,title:`ثلاثة أعراض إجهاد`,story:`الحدة 6/6 في العينين، لكن الفاحص سجّل ثلاثاً من علامات الإجهاد البصري.`,asthenopiaScore:3},{...D,id:`case-diabetes`,title:`سكري معروف`,story:`الحدة 6/6 في العينين، وفي فرز ما قبل الفحص سُجّل سكري معروف.`,diabetes:!0},{...D,id:`case-redness`,title:`احمرار ملتحمة حاد`,story:`الحدة 6/6 في العينين، وسُجّل احمرار ملتحمة حاد أو إفرازات قيحية.`,externalEyeFindings:[`SCLERAL_REDNESS`]},{...D,id:`case-pain`,title:`ألم أو حكة شديدة`,story:`الحدة 6/6 في العينين، وفي فرز ما قبل الفحص سُجّل ألم أو حكة شديدة.`,eyePain:!0},{...D,id:`case-leukocoria`,title:`انعكاس حدقي أبيض`,story:`الحدة 6/6 في العينين، وسُجّل انعكاس حدقي أبيض أو غير طبيعي.`,externalEyeFindings:[`LEUKOCORIA`]},{...D,id:`case-hirschberg`,title:`عدم تماثل 1.0 مم`,story:`الحدة 6/6 في العينين، وعدم تماثل انعكاس القرنية يساوي 1.0 مم.`,hirschbergMM:1},{...D,id:`case-mrd1`,title:`MRD₁ يساوي 2.4 مم`,story:`الحدة 6/6 في العينين، ومسافة الجفن العلوي الدنيا تساوي 2.4 مم.`,mrd1MM:2.4}],k=[{id:0,short:`المعايرة`,station:`قبل الزيارة · مرة واحدة`,title:`ثبّت قياس الشاشة قبل أول تلميذ`,subtitle:`مطابقة مرجع فيزيائي على الجهاز نفسه، ثم تثبيت إعداد العرض.`,narration:`قبل أول تلميذ، ثبّت قياس الشاشة على هذا الجهاز. افتح الأدوات ثم المعايرة. اختر مرجعاً فيزيائياً: بطاقة طولها 85.60 مليمتر، أو مسطرة طولها 50 مليمتر. طابق طول المرجع مع الشريط الظاهر، ثم استخدم زري زيادة أو نقصان بكسل واحد حتى تتطابق الحواف تماماً. لا تعتمد على القيمة الافتراضية؛ فهي تقدير رياضي وليست معايرة. إذا غيّرت الجهاز أو تكبير المتصفح أو المسافة، أعد المطابقة. لكل جهاز إعداده الخاص.`,steps:[`افتح «🧰 الأدوات» من الشريط العلوي، ثم لوحة المعايرة.`,`اختر مرجع القياس: بطاقة 85.60 مم أو مسطرة 50.00 مم.`,`طابق المرجع الفيزيائي مع الشريط، ثم اضبط العرض بالزر «+1» أو «-1».`,`اختر مسافة الفحص المستخدمة: 2.0 أو 3.0 متر.`,`لا تغيّر الجهاز أو تكبير المتصفح بعد المعايرة.`],attention:[`القيمة الافتراضية 3.78 بكسل/ملم تقدير ابتدائي، وليست دليل تحقق.`,`تغيير المسافة أو نوع المرجع يلغي حالة التحقق ويطلب مطابقة جديدة.`,`احفظ نسخة السجلات بانتظام؛ المعايرة وحدها لا تنقل بياناتك.`],checklist:[`المرجع الفيزيائي مطابق للعرض على الشاشة.`,`المسافة المختارة صحيحة.`,`تكبير المتصفح وحجم النافذة ثابتان.`],screenshot:`screenshots/admin-calibration.png`,screenshotAlt:`لقطة حقيقية من لوحة معايرة الشاشة في التطبيق`},{id:1,short:`الاستقبال`,station:`الخطوة 1 · التلميذ`,title:`الهوية والموافقة والمسار`,subtitle:`كود فريد، موافقة مسجّلة، ومسار محطتين يتبع الرقم.`,narration:`ابدأ بشريط «الجلسة الحالية». أدخل المدرسة والقطاع وكود الفاحص وفاحص المحطة الورقية والمركز الصحي. يمكن تسجيل الفاحص الثاني عند استخدام التعمية الثنائية. اضغط «كود تلقائي» ليولّد التطبيق كوداً بصيغة حروف ورقم مثل BAB-A4F-101؛ لا تستخدم كود جهاز آخر ولا تكرر كوداً محفوظاً. حدد الصف والعمر والجنس وحالة النظارة. سجّل موافقة ولي الأمر، وأجب عن فرز منظمة الصحة العالمية أو استخدم «تعبئة سريعة» للطفل السليم. الرقم الفردي يبدأ بالمحطة الورقية، والزوجي يبدأ بالرقمية، ويعرض التطبيق المسار قبل البدء.`,steps:[`اضبط بيانات الجلسة والفاحصين والمركز الصحي.`,`اضغط «كود تلقائي» وراجع الصيغة BAB-‹بادئة جهاز›-‹رقم›.`,`سجّل الصف والعمر والجنس والنظارة.`,`سجّل موافقة ولي الأمر: «موجودة وموقّعة».`,`أكمل فرز منظمة الصحة العالمية، أو استخدم «تعبئة سريعة» للطفل السليم.`,`اقرأ مسار الفحص الظاهر قبل الانتقال.`],attention:[`إطار الدراسة من 101 إلى 460. يواصل العد عند الحاجة ويعرض التطبيق تنبيهاً لتجاوز الإطار.`,`الرقم الفردي = ${b}، والرقم الزوجي = ${S}.`,`الموافقة الخطية لولي الأمر شرط لبدء الفحص.`,`التعبئة السريعة مخصصة للطفل السليم، وكل إجابة تبقى قابلة للتعديل.`],checklist:[`بيانات الجلسة كاملة.`,`الكود فريد ومتوافق مع الصيغة الحالية.`,`الموافقة والفرز الأولي مكتملان.`,`المسار المقروء يطابق رقم الكود.`],screenshot:`screenshots/step1-registration.png`,screenshotAlt:`لقطة حقيقية لشاشة تسجيل التلميذ وموافقة ولي الأمر`},{id:2,short:`الورقي`,station:`الخطوة 1 · فحص ورقي 6m`,title:`المؤقت، العينان، والرمز 88`,subtitle:`عشر نتائج ممكنة، ويبدأ المؤقت تلقائياً عند أول اختيار.`,narration:`في المحطة الورقية استخدم اللوحة على مسافة ستة أمتار. يمكن بدء المؤقت بزر «بدء المؤقت»، لكن أول اختيار لحدة العين يبدأ المؤقت تلقائياً ويسجل بداية المحطة. سجّل النتيجة لكل عين من الخيارات العشرة، من 6/6 حتى أقل من 6/60. إذا لم يكن الفحص ممكناً فاختر 88؛ الرمز يعني أن الفحص الميداني غير ممكن ويفرض الإحالة، ولا تكتب حدة تقديرية. بعد تسجيل النتيجتين انتقل وفق المسار المحدد. مؤقت الراحة البصرية متاح لمدة دقيقتين، لكنه غير حاجب ولا يمنع الانتقال.`,steps:[`ثبّت اللوحة على 6 أمتار وحدّد المسافة على الأرض.`,`اضغط «بدء المؤقت»، أو اتركه ليبدأ مع أول اختيار حدة.`,`سجّل OD ثم OS من رقائق الحدة العشر.`,`إن تعذّر الفحص، اختر 88 «غير قابل للفحص».`,`راجع النتيجتين قبل المتابعة.`,`استخدم مؤقت الراحة البصري عند الحاجة؛ فهو دقيقتان ولا يمنع الانتقال.`],attention:[`الرقائق المتاحة: ${E.join(`، `)}.`,`الرمز 88 ليس قياساً ولا قيمة LogMAR عادية.`,`بعد بدء المحطة تُقفل بيانات الهوية والجلسة ولا تُعدّل.`],checklist:[`المسافة 6 أمتار.`,`المؤقت يعمل وظهر وقت موجب.`,`نتيجة OD وOS مسجّلتان.`,`النتيجة 88 مستخدمة فقط عند تعذر الفحص.`],screenshot:`screenshots/step1-paper.png`,screenshotAlt:`لقطة حقيقية لمحطة الفحص الورقي ومؤقتها`},{id:3,short:`الرقمي`,station:`الخطوة 2 · فحص تكيفي`,title:`ابدأ بوابة الفاحص، ثم خوارزمية الرموز`,subtitle:`HOTV أو حرف E، وكل عين على حدة: OD ثم OS، بثلاث إجابات صحيحة من أربع لكل سطر.`,narration:`تبدأ المحطة الرقمية ببطاقة بوابة. راجع كود الفاحص، وثبّت الطفل على المسافة المعتمدة، وغطِّ العين اليسرى، ثم اضغط «ابدأ الآن» لفحص العين اليمنى OD؛ عندها فقط يبدأ المؤقت ويظهر الرمز. يختار التطبيق HOTV للعمر من خمس إلى ثماني سنوات أو للصفوف من الأول إلى الثالث، وحرف E في بقية الحالات. يبدأ كل عين من 6/60 ويتدرج سطراً واحداً في كل مرة. يُعرض حتى أربعة رموز في السطر: ثلاث إجابات صحيحة تجيز السطر، وإجابتان خاطئتان توقفانه وتثبتان آخر سطر نجح فعلياً. بعد اكتمال OD تتوقف مؤقتاً وتظهر بوابة إلزامية لتبديل الغطاء؛ غطِّ العين اليمنى واكشف اليسرى ثم اضغط «ابدأ فحص العين اليسرى». لا يبدأ OS تلقائياً. إذا لم يتعاون الطفل استخدم الرمز 88 لكل عين.`,steps:[`راجع كود الفاحص في بطاقة البدء واضبطه إذا لزم.`,`ثبّت الطفل على المسافة المعتمدة وغطِّ العين اليسرى لفحص OD.`,`اضغط «ابدأ الآن»؛ يبدأ المؤقت ويظهر أول رمز للعين اليمنى.`,`لا تلمّح أو تساعد؛ دع الطفل يختار بنفسه.`,`تابع السطر: ثلاث إجابات صحيحة تجيزه، وإجابتان خاطئتان توقفانه.`,`بعد نتيجة OD، استخدم بوابة تبديل الغطاء ثم ابدأ فحص OS.`,`إن تعذّر الفحص، استخدم زر الرمز 88 للعين الحالية.`],attention:[`سلّم التطبيق: ${T.join(`، `)}.`,`كل سطر يُعرض بالترتيب من 6/60 صعوداً؛ لا توجد قفزات سريعة بين السطور.`,`لا يبدأ فحص العين اليسرى قبل تأكيد تبديل الغطاء من البوابة.`,`لا يمكن تبديل الرمز بعد قفل المحطة.`,`زر تبديل الفاحص الثاني متاح للتمويه المزدوج عند إدخال فاحص بديل.`],checklist:[`كود الفاحص ظاهر في بطاقة البدء قبل بدء الفحص.`,`المسافة ثابتة والعين غير المفحوصة مغطاة.`,`اكتملت العين اليمنى OD أولاً، ثم بدأت العين اليسرى OS من بوابة مستقلة.`,`نتيجة العينين مثبتة بعد اختبار كل عين على حدة.`],screenshot:`screenshots/step2-acuity.png`,screenshotAlt:`لقطة حقيقية من فحص النظر الرقمي التكيفي`},{id:4,short:`الكاميرا`,station:`الخطوة 3 · صورة العين`,title:`صورة قريبة ثابتة، ثم قياس موثّق`,subtitle:`40–60 سم، إضاءة بلا انعكاس مباشر، وقياس يدوي عند الحاجة.`,narration:`في محطة صورة العين، ضع وجه الطفل داخل الدائرتين على بعد 40 إلى 60 سنتيمتراً. استخدم الكاميرا الخلفية افتراضياً، وثبّت الهاتف، واطلب إضاءة موزعة بلا انعكاس مباشر على القرنية. عندما يقول التطبيق إن الصورة ثابتة وجاهزة، يلتقط ثلاث إطارات كاملة الدقة. راجع النتيجة: Hirschberg هو فرق موضع الانعكاس بين العينين بعد تعديل Angle-Kappa الثابت، وMRD1 هو مسافة الجفن العلوي من الحدقة. إذا لم تتعرف الخطوة على حد الجفن، حدّده يدوياً. الرقم 1 يعني قراءة تلقائية، و2 محاولة ثانية، و3 تحديد يدوي. لا تعتمد على القيمة الآلية وحدها؛ أكّد القياس الفعلي. افحص العلامات الخارجية الخمس، وحدّد وجود أي منها.`,steps:[`افتح الكاميرا، واجعل وجه الطفل داخل الدائرتين على بعد 40–60 سم.`,`استخدم إضاءة موزعة، وأزل الانعكاسات المباشرة، وثبّت الهاتف.`,`انتظر «ثابت وجاهز للالتقاط»، ثم صوّر.`,`راجع Hirschberg وMRD1، وعيّن حد الجفن يدوياً عند الحاجة.`,`اختر مصدر القراءة: 1 تلقائي، 2 إعادة، 3 يدوي.`,`افحص العلامات الخارجية الخمس وسجّل ما تراه.`],attention:[`إحالة خلال 48 ساعة: انعكاس حدقي أبيض أو غير طبيعي، عتامة أو تندب القرنية، تفاوت واضح في حجم الحدقتين، انحراف أو حول ظاهر.`,`مراجعة خلال أسبوعين: احمرار ملتحمة حاد أو إفرازات قيحية.`,`عدم تماثل الانعكاس 1.0 مم فأكثر يضيف سبباً عاجلاً.`,`MRD1 أقل من 2.5 مم يضيف سبباً عاجلاً.`],checklist:[`الوجه داخل الإطار والمسافة 40–60 سم.`,`الصورة ثابتة ولا يوجد انعكاس مباشر.`,`Hirschberg وMRD1 موثّقان.`,`العلامات الخارجية الخمس مراجَعة.`],screenshot:`screenshots/step3-biometry.png`,screenshotAlt:`لقطة حقيقية لمحطة صورة العين وقياسات Hirschberg وMRD1`},{id:5,short:`القرار`,station:`الخطوة 4 · القرار`,title:`اقرأ القرار وأسبابه، لا العنوان وحده`,subtitle:`أولوية خلال 48 ساعة، أو مراجعة خلال أسبوعين، أو لا إشارة ضمن حدود النموذج.`,narration:`في المحطة الرابعة يعرض التطبيق القرار مع أسبابه. يتعامل المحرك مع أسوأ نتيجة بين المحطتين، وأكبر فرق بين العينين، وHirschberg وMRD1، والعلامات الخارجية، والسكري، والألم الحاد، وأعراض الإجهاد. الإحالة العاجلة تعني رمز 88، أو Hirschberg يساوي 1.0 مم فأكثر، أو MRD1 أقل من 2.5 مم، أو حدة 6/36 أو أسوأ، أو علامة خارجية عاجلة، أو ألم أو حكة شديدة. المراجعة تعني حدة 6/12 أو أسوأ، أو فرق العينين 0.20 لوغمار فأكثر، أو احمرار ملتحمة، أو سكري معروف، أو ثلاث علامات إجهاد من خمس. وجود سبب عاجل يتقدم على بقية الأسباب. إذا لم تظهر إشارة فلا يعني ذلك أن الطفل سليم طبياً؛ غياب إشارة النموذج ليس تشخيصاً.`,steps:[`اقرأ مستوى القرار في أعلى شاشة النتيجة.`,`اقرأ سطر الأسباب كاملاً.`,`طابق كل سبب بالمدخل المسجّل في الملف.`,`لو ظهر سبب عاجل واحد، استخدم التوجيه العاجل.`,`سلّم ولي الأمر التوجيه المعروض دون تشخيص إضافي.`],attention:[`حد المراجعة: ${g.toFixed(2)} لوغمار، أي 6/12 أو أسوأ.`,`حد الإحالة العاجلة: ${h.toFixed(2)} لوغمار، أي 6/36 أو أسوأ.`,`فرق العينين: ${_.toFixed(2)} لوغمار فأكثر.`,`الإجهاد البصري: 3 من 5 فأكثر.`,`غياب إشارة النموذج ليس تشخيصاً، ولا يلغي التقييم عند وجود أعراض أو مخاوف.`],checklist:[`قرأت القرار والأسباب.`,`كل سبب مرتبط بمدخل مسجّل.`,`التوجيه المُسلَّم يطابق المستوى المعروض.`],screenshot:`screenshots/step4-result.png`,screenshotAlt:`لقطة حقيقية من شاشة القرار السريري وأسبابه`},{id:6,short:`البطاقة`,station:`الخطوة 4 · التسليم`,title:`محاكاة ما يراه الطفل، وبطاقة موجّهة`,subtitle:`الجزء العلوي مموّه، ومعلومات التوجيه أسفله واضحة.`,narration:`تعرض لوحة السبورة الجزء العلوي بنص يزداد تمويهه مع ارتفاع LogMAR المسجلة، لشرح الفاحص للولي الأمر ما يراه الطفل تقريباً. يبقى الرمز 88 بلا تمويه، بل برسالة واضحة تعني أن الطفل غير قابل للقياس الميداني ويحتاج تقييماً. أسفل اللوحة توجد معلومات بطاقة ولي الأمر بصورة واضحة: كود التلميذ والمدرسة وتاريخ الفحص والقرار والمركز الصحي وأسوأ حدة مسجلة. لا تعرض البطاقة الاسم الكامل ولا صورة العين ولا القياسات الخام. نزّل البطاقة من الزر الموجود أسفل اللوحة، ثم اشرح رسالتين عمليتين: تسعون دقيقة في الهواء الطلق يومياً، وقاعدة عشرين في عشرين.`,steps:[`راجع محاكاة السبورة وقارن التمويه بحدة التلميذ.`,`نزّل بطاقة ولي الأمر من زر التحميل.`,`راجع كود التلميذ والمدرسة والتاريخ والقرار والمركز الصحي.`,`اشرح قاعدة التسعين دقيقة الخارجية وقاعدة 20-20-20.`,`حدد موعد المراجعة وفق التوجيه المعروض.`],attention:[`التمويه يشرح أثر ضعف الرؤية، وليس مؤشراً تشخيصياً.`,`معلومات ولي الأمر أسفل اللوحة غير مموّهة.`,`لا تسلّم صورة العين أو القياسات الخام خارج البطاقة.`],checklist:[`البطاقة نُزّلت وبياناتها صحيحة.`,`قرار التوجيه واضح لولي الأمر.`,`رسالتان العمليتان مشروحتان.`,`موعد المراجعة ومركز الصحة محددان.`],screenshot:`screenshots/step4-blackboard.png`,screenshotAlt:`لقطة حقيقية من محاكاة السبورة وبطاقة ولي الأمر`},{id:7,short:`المزامنة`,station:`أي وقت · الجهاز`,title:`محلياً أولاً، ثم مزامنة باسمك فقط`,subtitle:`الحفظ محلي، والمزامنة تتطلب حساباً موثقاً.`,narration:`يعمل التطبيق دون إنترنت. عند حفظ كل سجل يكتبه التطبيق محلياً على الجهاز أولاً. المزامنة مرحلة نقل لاحقة، وليست شرطاً لإكمال الفحص. سجّل الدخول بحسابك ثم اضغط زر المزامنة في الشريط العلوي. كل سجل مربوط بمعرّف حسابك داخل قاعدة البيانات؛ لذلك يرى الفاحص سجلاته فقط، بينما يرى المشرف كل السجلات. لا توجد مزامنة عامة بمفتاح غير مسجّل. تُرفع صورة العين داخل مجلد يحمل معرّفك في حاوية خاصة، وتُقرأ برابط موقّع صالح لمدة ساعة. اقفل الجلسة بالبصمة للعودة السريعة، أو اخرج نهائياً لتبديل الحساب. الخروج يبقي السجلات المحلية على الجهاز.`,steps:[`أكمل الفحص دون إنترنت؛ السجل يُحفظ محلياً تلقائياً.`,`سجّل الدخول بحسابك عند الحاجة.`,`اضغط زر «مزامنة السجلات» في الشريط العلوي.`,`راجع «سجلاتي» للفاحص أو لوحة الإدارة للمشرف.`,`للقفل السريع: «🔒 قفل الجلسة» (وبصمة عند دعم الجهاز). لتبديل المستخدم: «🚪 خروج نهائي».`],attention:[`السجل المحلي هو المصدر الأول، والمزامنة عملية نقل لا شرط عمل.`,`الفاحص لا يرى سجلات غيره.`,`لا تُرفع صورة العين إلا بعد تسجيل الدخول.`,`الخروج النهائي يلغي جلسة Supabase وربط البصمة، ولا يحذف السجلات المحلية.`],checklist:[`كل السجلات محفوظة محلياً.`,`تم تسجيل الدخول قبل المزامنة.`,`السجلات المعلّقة مرفوعة ومحدّثة.`],screenshot:`screenshots/cloud-login.png`,screenshotAlt:`لقطة حقيقية من نافذة تسجيل حساب الفاحص للمزامنة الآمنة`}],A=[{id:`sc1`,emoji:`🧒`,title:`تلميذ في الصف الأول يخاف القراءة بصوت عالٍ`,tag:`العمر 5–8 سنوات · الصفوف 1–3`,situation:`تلميذ عمره ست سنوات في الصف الأول، يخاف القراءة بصوت عالٍ ويتلعثم. يعرض التطبيق حروف HOTV، وهو صامت وينظر إلى الأرض.`,rule:`التطبيق يختار HOTV تلقائياً لهذا العمر أو لهذا الصف. اختيار الرمز مبني على العمر والصف، لا على انطباع الفاحص في أثناء الفحص.`,click:`اترك الاختيار التلقائي على HOTV. راجع كود الفاحص في بطاقة البدء، وثبّت الطفل على المسافة، غطِّ العين غير المفحوصة، ثم اضغط «ابدأ الآن».`,tip:`اجلس بمستوى عين الطفل، ولا تلمّح إلى الإجابة. الانتظار الهادئ أفضل من تكرار الطلب.`,screenshot:`screenshots/step2-acuity.png`,screenshotAlt:`لقطة حقيقية من فحص HOTV في التطبيق`},{id:`sc2`,emoji:`📈`,title:`فشل السطر الأول ثم تبديل العين`,tag:`سلّم النظر · فحص كامل`,situation:`فشل الطفل في أول سطر 6/60، فثبّت التطبيق «أقل من 6/60». الفاحص المبتدئ يتساءل: هل يعيد السلّم أو يقفز إلى سطر أعلى؟`,rule:`كل سطر يُعرض بالترتيب من 6/60 صعوداً. السطر ينجح بثلاث إجابات صحيحة من أربع، ويفشل بإجابتين خاطئتين، وتُسجَّل آخر حدة نجح فيها الطفل فعلياً. لا توجد قفزات سريعة تُختصر بها السطور، ولا يُعاد السطر بعد إغلاقه.`,click:`أكمل العين الحالية حتى تتوقف عند أول سطر فاشل، ثم استخدم بوابة تبديل الغطاء لبدء العين الأخرى. لا تتجاوز سطراً ولا تكرر سطراً سبق حسمه.`,tip:`الفحص الكامل لكل عين أهم من الوصول السريع إلى 6/6. الفشل في 6/60 نتيجة مقيدة تُسجَّل كما هي، وليست بداية تشخيص.`,screenshot:`screenshots/step2-completed.png`,screenshotAlt:`لقطة حقيقية لنتيجة فحص النظر بعد اكتمال العينين`},{id:`sc3`,emoji:`😢`,title:`طفل يبكي ويرفض فتح عينه`,tag:`غير قابل للفحص · الرمز 88`,situation:`طفل يبكي ويرفض فتح عينه، وكل محاولة جديدة تزيد بكاءه. الأهل قلقون والطابور ينتظر.`,rule:`لا إجبار على الفحص. الرمز 88 يعني أن الفحص الميداني غير ممكن، ويفرض الإحالة، ولا تُسجَّل نتيجة وهمية.`,click:`اختر 88 في المحطة المناسبة، أكمل بقيية المتطلبات، واقرأ سبب الإحالة في شاشة النتيجة. لا تكتب 6/6 ولا 6/60 تقديرياً.`,tip:`جرّب تهدئة قصيرة. إذا لم تنجح فالقرار الأخلاقي الصحيح هو 88. السلامة أولاً.`,screenshot:`screenshots/step2-code88.png`,screenshotAlt:`لقطة حقيقية لزر الرمز 88 في الفحص الرقمي`},{id:`sc4`,emoji:`🤕`,title:`رؤية 6/6 مع صداع وحكّة`,tag:`الإجهاد البصري الخفي`,situation:`يقرأ الطفل 6/6 بسهولة لكنه يفرك عينيه ويشكو من صداع بعد القراءة. النتيجة تبدو طبيعية ويريد الفاحص إنهاء الفحص بسرعة.`,rule:`حتى مع 6/6، يسجّل المحرك مراجعة عند 3 علامات إجهاد من خمس، من دون شرط إضافي من فرز WHO.`,click:`راجع علامات الإجهاد الخمس في المحطة الثالثة. عند 3 فأكثر ستظهر في النتيجة علامة مراجعة حتى لو كانت حدة العين 6/6.`,tip:`اسأل عن الصداع والحكّة والتقريب أثناء القراءة، وسجّلها. الفحص الجيد يسأل ولا يفترض.`,screenshot:`screenshots/step3-symptoms.png`,screenshotAlt:`لقطة حقيقية من قائمة أعراض الإجهاد البصري في التطبيق`},{id:`sc5`,emoji:`🪟`,title:`وهج الشباك على القرنية`,tag:`جودة الصورة · إعادة تصوير`,situation:`أثناء صورة انعكاس القرنية يظهر وهج قوي من الشباك على القرنية. الصورة غير واضحة والطفل يتحرك.`,rule:`الطمس والانعكاس تنبيهان غير حاجبين: يحتفظ التطبيق بالقياسات ويطلب مراجعتها. استخدم المحاولة الثانية (2) أو التحديد اليدوي (3)، وسجّل مصدر القياس.`,click:`أعد التصوير بعد تعديل زاوية الهاتف أو الإضاءة. إذا بقيت الجودة غير كافية فاستخدم القياس اليدوي ووثّقه.`,tip:`غيّر موقعك أنت لا موقع الطفل. أزل الانعكاسات المباشرة وثبّت الهاتف.`,screenshot:`screenshots/step3-biometry.png`,screenshotAlt:`لقطة حقيقية من محطة صورة العين وإرشادات الإضاءة`},{id:`sc6`,emoji:`👁️`,title:`انحراف ظاهر في صورة العين`,tag:`علامة خارجية · إحالة 48 ساعة`,situation:`في صورة انعكاس القرنية لاحظت انحرافاً واضحاً في اتجاه العين، والطفل يشتكي من ازدواج الصورة.`,rule:`«انحراف أو حول ظاهر بالعين المجردة» إحدى العلامات الخارجية التي تستدعي مراجعة طبيب عيون خلال 48 ساعة.`,click:`حدّد العلامة في قائمة الفحص الخارجي. راجع أيضاً بؤرة الانعكاس: عدم تماثل 1.0 مم فأكثر يضيف سبباً عاجلاً مستقلاً.`,tip:`علامة واحدة تكفي. لا تنتظر اكتمال بقية القياسات قبل تسجيلها.`,screenshot:`screenshots/step3-external.png`,screenshotAlt:`لقطة حقيقية من قائمة علامات الفحص الخارجي الخمس`},{id:`sc7`,emoji:`☁️`,title:`انقطاع الشبكة أثناء الحفظ`,tag:`عمل محلي · مزامنة لاحقة`,situation:`انقطعت الشبكة في نهاية الدائرة المدرسية، وأنجزت الفحص وخجلت من الضغط على «مزامنة».`,rule:`الحفظ المحلي هو الأساس. انقطاع الشبكة لا يمنع حفظ السجل على الجهاز، والمزامنة لا تُنفَّذ بحساب غير مسجّل.`,click:`احفظ السجل محلياً كما هو. عد إلى الشبكة، سجّل الدخول، ثم اضغط زر المزامنة. راجع حالة السجل قبل إغلاق التطبيق.`,tip:`صدّر نسخة احتياطية قبل مسح بيانات المتصفح أو تغيير الجهاز.`,screenshot:`screenshots/cloud-login.png`,screenshotAlt:`لقطة حقيقية من نافذة تسجيل حساب الفاحص قبل المزامنة`}],re=String.raw`
.train-overlay {
  --tr-ink: #15324a;
  --tr-muted: #64748b;
  --tr-line: #dce6ef;
  --tr-blue: #0b57d0;
  --tr-blue-dark: #073b94;
  --tr-teal: #0f766e;
  --tr-teal-soft: #ecfdf8;
  --tr-amber: #a16207;
  --tr-amber-soft: #fffbeb;
  --tr-red: #b42318;
  --tr-red-soft: #fff1f0;
  --tr-green: #176b3a;
  --tr-green-soft: #ecfdf3;
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: grid;
  place-items: center;
  padding: clamp(8px, 2vw, 24px);
  overflow: hidden;
  color: var(--tr-ink);
  background: rgba(5, 20, 34, 0.72);
  backdrop-filter: blur(8px);
  direction: rtl;
  font-family: 'Cairo', system-ui, -apple-system, 'Segoe UI', sans-serif;
}

.train-dialog {
  display: flex;
  flex-direction: column;
  width: min(1180px, 100%);
  max-height: 94dvh;
  overflow: hidden;
  border: 1px solid rgba(255, 255, 255, 0.55);
  border-radius: 26px;
  background: #f7fafc;
  box-shadow: 0 38px 100px -34px rgba(2, 12, 27, 0.9);
  animation: trainDialogIn 180ms ease-out;
}

@keyframes trainDialogIn {
  from { opacity: 0; transform: translateY(12px) scale(0.99); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

/* ---------- Header ---------- */
.train-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 14px 18px;
  color: #fff;
  background:
    radial-gradient(520px 180px at 12% 0%, rgba(45, 212, 191, 0.26), transparent 65%),
    linear-gradient(118deg, #092b43 0%, #0b4a6f 52%, #0b57d0 100%);
}

.train-header__identity {
  display: flex;
  align-items: center;
  gap: 12px;
  min-width: 0;
}

.train-header__mark {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  border: 1px solid rgba(255, 255, 255, 0.35);
  border-radius: 15px;
  color: #0b3550;
  background: linear-gradient(145deg, #f8d477, #f2b84b);
  box-shadow: 0 12px 28px -14px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.65);
}

.train-header__copy { min-width: 0; }

.train-header h2 {
  margin: 0;
  font-size: clamp(17px, 2vw, 21px);
  font-weight: 900;
  line-height: 1.35;
}

.train-header p {
  margin: 3px 0 0;
  color: #d5e9f7;
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.55;
}

.train-header__actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex: 0 0 auto;
}

.train-voice-toggle,
.train-close {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 39px;
  padding: 0 12px;
  border: 1px solid rgba(255, 255, 255, 0.3);
  border-radius: 999px;
  color: #fff;
  background: rgba(255, 255, 255, 0.1);
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
  transition: background 150ms ease, transform 150ms ease, color 150ms ease;
}

.train-voice-toggle:hover,
.train-close:hover { background: rgba(255, 255, 255, 0.22); }
.train-voice-toggle:active,
.train-close:active { transform: translateY(1px); }
.train-voice-toggle.is-on { color: #0b4264; background: #fff; }
.train-voice-toggle:disabled { opacity: 0.52; cursor: not-allowed; }
.train-close { width: 39px; padding: 0; }

/* ---------- Mode bar ---------- */
.train-modebar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 9px 14px;
  border-bottom: 1px solid var(--tr-line);
  background: #fff;
}

.train-modes {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding: 4px;
  border-radius: 14px;
  background: #edf3f8;
}

.train-modes button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 35px;
  padding: 7px 12px;
  border: 0;
  border-radius: 11px;
  color: #526579;
  background: transparent;
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 850;
  cursor: pointer;
  transition: color 150ms ease, background 150ms ease, box-shadow 150ms ease;
}

.train-modes button:hover { color: var(--tr-blue); }
.train-modes button.is-active {
  color: var(--tr-blue);
  background: #fff;
  box-shadow: 0 3px 11px rgba(15, 42, 68, 0.13);
}

.train-reset,
.train-score {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 34px;
  padding: 7px 11px;
  border: 1px solid var(--tr-line);
  border-radius: 999px;
  color: #526579;
  background: #fff;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 850;
}

.train-reset { cursor: pointer; }
.train-reset:hover { color: var(--tr-blue); border-color: #93c5fd; }
.train-score {
  color: #fff;
  border-color: transparent;
  background: var(--tr-teal);
  white-space: nowrap;
}
.train-score--large { min-height: 42px; padding: 9px 15px; font-size: 13px; }

/* ---------- Body ---------- */
.train-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 14px clamp(11px, 2vw, 20px) 22px;
  overscroll-behavior: contain;
  scrollbar-width: thin;
  scrollbar-color: #b7c7d8 transparent;
}
.train-body::-webkit-scrollbar { width: 9px; }
.train-body::-webkit-scrollbar-thumb { border-radius: 999px; background: #b7c7d8; }

/* ---------- Unit rail ---------- */
.train-rail {
  display: grid;
  grid-template-columns: repeat(8, minmax(0, 1fr));
  gap: 6px;
  margin-bottom: 12px;
}

.train-rail__item {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 8px;
  border: 1px solid var(--tr-line);
  border-radius: 13px;
  color: #526579;
  background: #fff;
  font-family: inherit;
  text-align: right;
  cursor: pointer;
  transition: border-color 150ms ease, color 150ms ease, background 150ms ease, transform 150ms ease;
}
.train-rail__item:hover { color: var(--tr-blue); border-color: #93c5fd; transform: translateY(-1px); }

.train-rail__num {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 25px;
  height: 25px;
  border-radius: 50%;
  color: #526579;
  background: #edf3f8;
  font-size: 11px;
  font-weight: 900;
}

.train-rail__label {
  overflow: hidden;
  font-size: 10.5px;
  font-weight: 850;
  line-height: 1.25;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.train-rail__item.is-done .train-rail__num { color: var(--tr-green); background: #dcfce7; }
.train-rail__item.is-active {
  color: #fff;
  border-color: var(--tr-blue);
  background: var(--tr-blue);
  box-shadow: 0 9px 19px -13px rgba(11, 87, 208, 0.9);
}
.train-rail__item.is-active .train-rail__num { color: #fff; background: rgba(255, 255, 255, 0.2); }

/* ---------- Unit card ---------- */
.train-stage {
  overflow: hidden;
  border: 1px solid var(--tr-line);
  border-radius: 21px;
  background: #fff;
  box-shadow: 0 18px 40px -34px rgba(15, 38, 61, 0.5);
}

.train-stage__head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  padding: 14px 17px 12px;
  border-bottom: 1px dashed var(--tr-line);
}

.train-stage__badge {
  display: inline-flex;
  align-items: center;
  flex: 0 0 auto;
  padding: 6px 10px;
  border-radius: 999px;
  color: var(--tr-blue-dark);
  background: #e8f0fe;
  font-size: 10px;
  font-weight: 900;
  white-space: nowrap;
}

.train-stage__heading { min-width: 0; }
.train-stage__heading h3 {
  margin: 0;
  color: var(--tr-ink);
  font-size: clamp(16px, 2vw, 19px);
  font-weight: 900;
  line-height: 1.4;
}
.train-stage__heading p {
  margin: 3px 0 0;
  color: var(--tr-muted);
  font-size: 11.5px;
  font-weight: 600;
  line-height: 1.65;
}

.train-stage__grid {
  display: grid;
  grid-template-columns: minmax(245px, 0.78fr) minmax(0, 1.22fr);
  gap: 17px;
  align-items: start;
  padding: 17px;
}

.train-shot { margin: 0; }
.train-shot__frame {
  overflow: hidden;
  padding: 8px;
  border: 1px solid #cdd9e5;
  border-radius: 22px;
  background: linear-gradient(145deg, #eef4f9, #dce8f2);
  box-shadow: inset 0 1px 0 #fff, 0 18px 35px -24px rgba(15, 38, 61, 0.5);
}
.train-shot__frame img {
  display: block;
  width: 100%;
  max-height: 530px;
  object-fit: contain;
  border-radius: 15px;
  background: #fff;
  box-shadow: 0 8px 24px -15px rgba(15, 38, 61, 0.45);
}
.train-shot figcaption {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  margin-top: 8px;
  color: var(--tr-muted);
  font-size: 10px;
  font-weight: 750;
}

.train-coach {
  display: flex;
  flex-direction: column;
  gap: 11px;
  min-width: 0;
}

.train-voice {
  padding: 13px 14px;
  border: 1px solid #bfe3dc;
  border-radius: 17px;
  background: linear-gradient(135deg, #f3fffc, #ecfdf8);
}
.train-voice__label {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--tr-teal);
  font-size: 11px;
  font-weight: 900;
}
.train-voice__text {
  margin: 7px 0 0;
  color: #30495c;
  font-size: 12.5px;
  font-weight: 600;
  line-height: 1.95;
}
.train-voice__actions {
  display: flex;
  flex-wrap: wrap;
  gap: 7px;
  margin-top: 10px;
}
.train-speak-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 35px;
  padding: 0 12px;
  border: 1px solid var(--tr-teal);
  border-radius: 999px;
  color: #fff;
  background: var(--tr-teal);
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 850;
  cursor: pointer;
}
.train-speak-btn:hover { background: #115e59; }
.train-speak-btn--ghost { color: var(--tr-teal); background: #fff; }
.train-speak-btn--ghost:hover { background: #f0fdfa; }
.train-speak-btn:disabled { opacity: 0.45; cursor: not-allowed; }
.train-voice__hint {
  margin: 7px 0 0;
  color: #52756f;
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.55;
}

.train-block {
  padding: 12px 13px;
  border: 1px solid var(--tr-line);
  border-radius: 16px;
  background: #fff;
}
.train-block h4 {
  display: flex;
  align-items: center;
  gap: 6px;
  margin: 0 0 9px;
  color: var(--tr-ink);
  font-size: 11.5px;
  font-weight: 900;
}
.train-block--warn { border-color: #f2d18a; background: var(--tr-amber-soft); }
.train-block--warn h4 { color: var(--tr-amber); }
.train-block--pass { border-color: #bfe6c9; background: var(--tr-green-soft); }
.train-block--pass h4 { color: var(--tr-green); }

.train-step-list,
.train-attention-list,
.train-check-list {
  display: grid;
  gap: 7px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.train-step-list li {
  display: flex;
  align-items: flex-start;
  gap: 8px;
}
.train-step-list li > span {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 22px;
  height: 22px;
  margin-top: 1px;
  border-radius: 50%;
  color: var(--tr-blue);
  background: #e8f0fe;
  font-size: 9.5px;
  font-weight: 900;
}
.train-step-list p {
  margin: 0;
  color: #3f566a;
  font-size: 11px;
  font-weight: 650;
  line-height: 1.75;
}
.train-attention-list li,
.train-check-list li {
  position: relative;
  padding-inline-start: 18px;
  color: #4b5563;
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.7;
}
.train-attention-list li::before {
  content: '!';
  position: absolute;
  inset-inline-start: 0;
  top: 1px;
  display: grid;
  place-items: center;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  color: #fff;
  background: #d97706;
  font-size: 9px;
  font-weight: 900;
}
.train-check-list li::before {
  content: '✓';
  position: absolute;
  inset-inline-start: 0;
  top: 1px;
  color: var(--tr-green);
  font-weight: 900;
}

.train-stage__lower {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  padding: 0 17px 15px;
}

.train-stage__nav,
.train-case-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 9px;
  padding: 10px 17px;
  border-top: 1px solid var(--tr-line);
  background: #f8fafc;
}
.train-nav-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  min-height: 37px;
  padding: 0 14px;
  border: 1px solid var(--tr-line);
  border-radius: 999px;
  color: #3f566a;
  background: #fff;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 850;
  cursor: pointer;
}
.train-nav-btn:hover:not(:disabled) { color: var(--tr-blue); border-color: #93c5fd; }
.train-nav-btn--primary { color: #fff; border-color: var(--tr-blue); background: var(--tr-blue); }
.train-nav-btn--primary:hover:not(:disabled) { color: #fff; border-color: var(--tr-blue-dark); background: var(--tr-blue-dark); }
.train-nav-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.train-stage__progress { color: var(--tr-muted); font-size: 10px; font-weight: 750; }

/* ---------- Scenarios ---------- */
.train-scenarios__head,
.train-practice__head,
.train-resources__head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 13px;
}
.train-scenarios__intro,
.train-practice__head > div:first-child { min-width: 0; }
.train-scenarios__intro h3,
.train-practice__head h3,
.train-resources__head h3 {
  margin: 0;
  color: var(--tr-ink);
  font-size: clamp(16px, 2vw, 19px);
  font-weight: 900;
  line-height: 1.45;
}
.train-scenarios__intro p,
.train-practice__head p,
.train-resources__head p {
  margin: 4px 0 0;
  color: var(--tr-muted);
  font-size: 11px;
  font-weight: 600;
  line-height: 1.7;
}
.train-kicker {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  margin-bottom: 5px;
  color: var(--tr-teal);
  font-size: 10px;
  font-weight: 900;
}

.train-scenario-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 11px;
  align-items: start;
}
.train-scenario {
  overflow: hidden;
  border: 1px solid var(--tr-line);
  border-radius: 17px;
  background: #fff;
  transition: border-color 160ms ease, box-shadow 160ms ease;
}
.train-scenario.is-open {
  border-color: #8fd2c4;
  box-shadow: 0 14px 30px -25px rgba(15, 118, 110, 0.8);
}
.train-scenario__head {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 11px 12px;
  border: 0;
  color: var(--tr-ink);
  background: linear-gradient(135deg, #f8fafc, #eef6ff);
  font-family: inherit;
  text-align: right;
  cursor: pointer;
}
.train-scenario__emoji {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 35px;
  height: 35px;
  border: 1px solid var(--tr-line);
  border-radius: 11px;
  background: #fff;
  font-size: 17px;
}
.train-scenario__titles { flex: 1; min-width: 0; }
.train-scenario__titles strong {
  display: block;
  font-size: 11.5px;
  font-weight: 900;
  line-height: 1.5;
}
.train-scenario__titles small {
  display: block;
  margin-top: 1px;
  color: var(--tr-muted);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.45;
}
.train-scenario__chev {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: #526579;
  background: #e2e8f0;
  font-size: 15px;
  font-weight: 900;
}
.train-scenario.is-open .train-scenario__chev { color: var(--tr-teal); background: #ccfbf1; }
.train-scenario__body {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 10px 12px 12px;
}
.train-scenario__evidence {
  margin: 0 0 2px;
  overflow: hidden;
  border: 1px solid var(--tr-line);
  border-radius: 12px;
  background: #f8fafc;
}
.train-scenario__evidence img {
  display: block;
  width: 100%;
  height: 142px;
  object-fit: cover;
  object-position: top;
  background: #eef4f9;
}
.train-scenario__evidence figcaption {
  padding: 5px 8px;
  color: var(--tr-muted);
  font-size: 8.5px;
  font-weight: 750;
  text-align: center;
}
.train-scenario__block {
  padding: 9px 10px;
  border-inline-start: 3px solid;
  border-radius: 11px;
  background: #f8fafc;
}
.train-scenario__block span {
  display: block;
  margin-bottom: 3px;
  font-size: 8.5px;
  font-weight: 900;
}
.train-scenario__block p {
  margin: 0;
  color: #334155;
  font-size: 10.5px;
  font-weight: 650;
  line-height: 1.8;
}
.train-scenario__block--a { border-color: #94a3b8; }
.train-scenario__block--a span { color: #475569; }
.train-scenario__block--b { border-color: #60a5fa; background: #eff6ff; }
.train-scenario__block--b span { color: #1d4ed8; }
.train-scenario__block--c { border-color: #34d399; background: var(--tr-teal-soft); }
.train-scenario__block--c span { color: #047857; }
.train-scenario__block--d { border-color: #fbbf24; background: var(--tr-amber-soft); }
.train-scenario__block--d span { color: #b45309; }
.train-scenario__answer {
  display: flex;
  flex-direction: column;
  gap: 7px;
  animation: trainReveal 180ms ease-out;
}
@keyframes trainReveal {
  from { opacity: 0; transform: translateY(-4px); }
  to { opacity: 1; transform: translateY(0); }
}
.train-reveal {
  padding: 9px;
  border: 1px dashed #94a3b8;
  border-radius: 10px;
  color: var(--tr-blue);
  background: #fff;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 850;
  cursor: pointer;
}
.train-reveal:hover { border-color: #60a5fa; background: #eff6ff; }
.train-scenario__speak {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  align-self: flex-start;
  padding: 6px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  color: var(--tr-blue);
  background: #eff6ff;
  font-family: inherit;
  font-size: 9.5px;
  font-weight: 850;
  cursor: pointer;
}
.train-scenario__speak:disabled { opacity: 0.45; cursor: not-allowed; }

/* ---------- Decision practice ---------- */
.train-practice { max-width: 980px; margin-inline: auto; }
.train-case-nav {
  display: grid;
  grid-template-columns: repeat(12, minmax(0, 1fr));
  gap: 5px;
  margin-bottom: 11px;
}
.train-case-nav button {
  display: grid;
  place-items: center;
  min-height: 34px;
  padding: 0;
  border: 1px solid var(--tr-line);
  border-radius: 10px;
  color: #526579;
  background: #fff;
  font-family: inherit;
  font-size: 10.5px;
  font-weight: 900;
  cursor: pointer;
}
.train-case-nav button:hover { color: var(--tr-blue); border-color: #93c5fd; }
.train-case-nav button.is-active {
  color: #fff;
  border-color: var(--tr-blue);
  background: var(--tr-blue);
}
.train-case-card {
  overflow: hidden;
  border: 1px solid var(--tr-line);
  border-radius: 19px;
  background: #fff;
  box-shadow: 0 18px 40px -34px rgba(15, 38, 61, 0.55);
}
.train-case-card > header { padding: 16px 17px 13px; border-bottom: 1px dashed var(--tr-line); }
.train-case-card > header > span { color: var(--tr-blue); font-size: 10px; font-weight: 900; }
.train-case-card > header h4 { margin: 4px 0 3px; color: var(--tr-ink); font-size: 17px; font-weight: 900; }
.train-case-card > header p { margin: 0; color: var(--tr-muted); font-size: 11.5px; font-weight: 650; line-height: 1.75; }
.train-case-inputs {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 7px;
  padding: 13px 17px;
  background: #f8fafc;
}
.train-case-inputs > div {
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid #e5edf4;
  border-radius: 11px;
  background: #fff;
}
.train-case-inputs small { display: block; color: var(--tr-muted); font-size: 8.5px; font-weight: 800; }
.train-case-inputs strong {
  display: block;
  margin-top: 3px;
  overflow-wrap: anywhere;
  color: #253d51;
  font-size: 10.5px;
  font-weight: 900;
  line-height: 1.55;
}
.train-outcome-picker { display: grid; gap: 8px; padding: 15px 17px 10px; }
.train-outcome {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  padding: 10px 11px;
  border: 1px solid var(--tr-line);
  border-radius: 12px;
  color: #40566a;
  background: #fff;
  font-family: inherit;
  font-size: 11px;
  font-weight: 800;
  text-align: right;
  cursor: pointer;
  transition: border-color 150ms ease, background 150ms ease, transform 150ms ease;
}
.train-outcome:hover:not(:disabled) { transform: translateX(-2px); }
.train-outcome:disabled { cursor: default; }
.train-outcome__radio {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 20px;
  height: 20px;
  border: 2px solid #cbd5e1;
  border-radius: 50%;
  color: #fff;
}
.train-outcome--urgent.is-selected { border-color: #ef9a92; background: var(--tr-red-soft); }
.train-outcome--urgent.is-selected .train-outcome__radio { border-color: var(--tr-red); background: var(--tr-red); }
.train-outcome--review.is-selected { border-color: #f0c96d; background: var(--tr-amber-soft); }
.train-outcome--review.is-selected .train-outcome__radio { border-color: #d97706; background: #d97706; }
.train-outcome--pass.is-selected { border-color: #83d6aa; background: var(--tr-green-soft); }
.train-outcome--pass.is-selected .train-outcome__radio { border-color: var(--tr-green); background: var(--tr-green); }
.train-check-answer {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 41px;
  margin: 3px 17px 15px;
  border: 0;
  border-radius: 12px;
  color: #fff;
  background: var(--tr-blue);
  font-family: inherit;
  font-size: 11.5px;
  font-weight: 900;
  cursor: pointer;
}
.train-check-answer:disabled { opacity: 0.42; cursor: not-allowed; }
.train-verdict {
  margin: 3px 17px 15px;
  padding: 12px 13px;
  border: 1px solid;
  border-radius: 13px;
}
.train-verdict--urgent { color: #7a2019; border-color: #efaaa3; background: var(--tr-red-soft); }
.train-verdict--review { color: #754b08; border-color: #efd08b; background: var(--tr-amber-soft); }
.train-verdict--pass { color: #14532d; border-color: #a9dfc1; background: var(--tr-green-soft); }
.train-verdict__head { display: flex; align-items: flex-start; gap: 8px; }
.train-verdict__head span { display: block; margin-bottom: 2px; font-size: 9px; font-weight: 900; }
.train-verdict__head strong { display: block; font-size: 12px; font-weight: 900; line-height: 1.5; }
.train-verdict p { margin: 8px 0 0; font-size: 10.5px; font-weight: 650; line-height: 1.8; }
.train-verdict small { display: block; margin-top: 6px; font-size: 9px; font-weight: 750; }

/* ---------- Resources ---------- */
.train-resources { max-width: 980px; margin-inline: auto; }
.train-resource-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.train-resource-card {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 13px;
  border: 1px solid var(--tr-line);
  border-radius: 15px;
  color: inherit;
  background: #fff;
  text-decoration: none;
  transition: transform 150ms ease, box-shadow 150ms ease, border-color 150ms ease;
}
.train-resource-card:hover { transform: translateY(-2px); border-color: #9fd6cc; box-shadow: 0 10px 24px -17px rgba(2, 12, 27, 0.42); }
.train-resource-card--feature { grid-column: 1 / -1; border-color: #a8c7f8; background: linear-gradient(135deg, #f5f9ff, #e8f0fe); }
.train-resource-card__icon {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 39px;
  height: 39px;
  border-radius: 12px;
  color: var(--tr-blue);
  background: #fff;
  box-shadow: 0 5px 13px -9px rgba(15, 38, 61, 0.45);
}
.train-resource-card strong { display: block; color: var(--tr-ink); font-size: 11.5px; font-weight: 900; line-height: 1.5; }
.train-resource-card small { display: block; margin-top: 2px; color: var(--tr-muted); font-size: 9.5px; font-weight: 650; line-height: 1.6; }
.train-facts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 8px;
  margin-top: 12px;
}
.train-facts > div { padding: 10px 11px; border: 1px solid var(--tr-line); border-radius: 13px; background: #fff; }
.train-facts strong { display: block; color: var(--tr-teal); font-size: 10px; font-weight: 900; }
.train-facts span { display: block; margin-top: 3px; color: var(--tr-muted); font-size: 9.5px; font-weight: 650; line-height: 1.65; }
.train-resources__note { margin: 12px 0 0; color: var(--tr-muted); font-size: 10px; font-weight: 700; line-height: 1.7; }

/* ---------- Responsive ---------- */
@media (max-width: 960px) {
  .train-stage__grid { grid-template-columns: 1fr; }
  .train-shot { max-width: 390px; margin-inline: auto; }
  .train-rail { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .train-case-nav { grid-template-columns: repeat(6, minmax(0, 1fr)); }
  .train-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}

@media (max-width: 720px) {
  .train-overlay { padding: 0; }
  .train-dialog { width: 100%; height: 100dvh; max-height: 100dvh; border: 0; border-radius: 0; }
  .train-header { padding: 11px 13px; }
  .train-header__mark { width: 40px; height: 40px; border-radius: 13px; }
  .train-header p { display: none; }
  .train-voice-toggle { width: 39px; padding: 0; }
  .train-voice-toggle span { display: none; }
  .train-modebar { align-items: flex-start; padding: 8px 10px; }
  .train-modes { width: 100%; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .train-modes button { padding: 7px 6px; font-size: 9.5px; }
  .train-modebar > .train-score,
  .train-modebar > .train-reset { margin-inline-start: auto; }
  .train-body { padding: 11px 9px 18px; }
  .train-rail { display: flex; gap: 5px; overflow-x: auto; padding-bottom: 4px; scrollbar-width: none; }
  .train-rail::-webkit-scrollbar { display: none; }
  .train-rail__item { flex: 0 0 auto; padding: 7px 9px; }
  .train-stage__head { padding: 12px 12px 10px; }
  .train-stage__badge { white-space: normal; }
  .train-stage__grid { padding: 12px; gap: 12px; }
  .train-stage__lower { grid-template-columns: 1fr; padding: 0 12px 12px; }
  .train-stage__nav { padding: 9px 12px; }
  .train-stage__progress { display: none; }
  .train-nav-btn { padding: 0 10px; font-size: 9.5px; }
  .train-scenarios__head,
  .train-practice__head,
  .train-resources__head { align-items: flex-start; flex-direction: column; gap: 7px; }
  .train-scenario-grid,
  .train-resource-grid { grid-template-columns: 1fr; }
  .train-resource-card--feature { grid-column: auto; }
  .train-case-inputs { grid-template-columns: repeat(2, minmax(0, 1fr)); padding: 11px 12px; }
  .train-outcome-picker { padding-inline: 12px; }
  .train-case-card > header { padding-inline: 12px; }
  .train-check-answer { margin-inline: 12px; }
  .train-verdict { margin-inline: 12px; }
  .train-case-actions { padding-inline: 10px; }
  .train-facts { grid-template-columns: 1fr; }
}

@media (max-width: 420px) {
  .train-header h2 { font-size: 15px; }
  .train-header__mark { width: 37px; height: 37px; }
  .train-close { width: 36px; min-height: 36px; }
  .train-voice-toggle { width: 36px; min-height: 36px; }
  .train-modes button svg { display: none; }
  .train-stage__head { flex-direction: column; }
  .train-case-nav { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  .train-case-inputs { grid-template-columns: 1fr; }
  .train-case-actions .train-reset { padding-inline: 8px; }
}

@media (prefers-reduced-motion: reduce) {
  .train-dialog,
  .train-scenario__answer { animation: none !important; }
  .train-rail__item,
  .train-resource-card,
  .train-outcome { transition: none; }
}
`,j=C(),M=[{value:`MODEL_PRIORITY`,label:`أولوية عاجلة (48 ساعة — مقترح محلي)`,shortLabel:`أولوية عاجلة (48 ساعة)`,tone:`urgent`},{value:`MODEL_REVIEW`,label:`مراجعة — المركز الصحي خلال أسبوعين`,shortLabel:`مراجعة خلال أسبوعين`,tone:`review`},{value:`MODEL_NO_FLAG`,label:`لا توجد إشارة ضمن حدود النموذج`,shortLabel:`لا توجد إشارة`,tone:`pass`}],N=e=>M.find(t=>t.value===e)??M[2],ie=e=>`${e.title}. الموقف: ${e.situation} القاعدة: ${e.rule} التطبيق: ${e.click} ${e.tip}`,ae=e=>v(e.smartOd,e.smartOs,e.hirschbergMM,e.mrd1MM,e.asthenopiaScore,{paperOd:e.paperOd,paperOs:e.paperOs,externalEyeFindings:e.externalEyeFindings,whoPreScreen:{diabetes:e.diabetes?`YES`:`NO`,eyePainOrSevereItch:e.eyePain?`YES`:`NO`,childAssent:`YES`}}),oe=e=>({LEUKOCORIA:`انعكاس حدقي أبيض أو غير طبيعي`,CORNEAL_HAZINESS:`عتامة أو تندب القرنية`,SCLERAL_REDNESS:`احمرار ملتحمة حاد أو إفرازات قيحية`,ANISOCORIA:`تفاوت واضح في حجم الحدقتين`,EYE_MISALIGNMENT:`انحراف أو حول ظاهر بالعين المجردة`})[e]??e,P=({isOpen:e,onClose:a})=>{let[h,g]=(0,w.useState)(`walkthrough`),[_,v]=(0,w.useState)(0),[y,b]=(0,w.useState)([]),[x,S]=(0,w.useState)(!0),[C,T]=(0,w.useState)(null),[E,D]=(0,w.useState)(0),[P,F]=(0,w.useState)(null),[I,L]=(0,w.useState)(!1),[R,z]=(0,w.useState)(0),[B,V]=(0,w.useState)(0),H=(0,w.useRef)(null),[U]=(0,w.useState)(()=>typeof window<`u`&&`speechSynthesis`in window),W=k[_],G=O[E],K=(0,w.useMemo)(()=>ae(G),[G]),q=N(K.urgency),se=P?N(P):null,J=P===K.urgency,Y=`stage-${W.id}`,X=(0,w.useCallback)(()=>{U&&(window.speechSynthesis.cancel(),T(null))},[U]),Z=(0,w.useCallback)((e,t)=>{if(!U||!x)return;window.speechSynthesis.cancel();let n=new SpeechSynthesisUtterance(e),r=window.speechSynthesis.getVoices(),i=r.find(e=>/^ar[-_]IQ/i.test(e.lang))||r.find(e=>/^ar[-_]SA/i.test(e.lang))||r.find(e=>/^ar/i.test(e.lang));i&&(n.voice=i),n.lang=i?.lang||`ar-SA`,n.rate=.92,n.pitch=1,n.onend=()=>T(e=>e===t?null:e),n.onerror=()=>T(e=>e===t?null:e),T(t),window.speechSynthesis.speak(n)},[U,x]),ce=()=>{U&&(x&&X(),S(e=>!e))};if((0,w.useEffect)(()=>{if(!e)return;let t=e=>{e.key===`Escape`&&a()};window.addEventListener(`keydown`,t);let n=document.body.style.overflow;document.body.style.overflow=`hidden`;let r=window.requestAnimationFrame(()=>H.current?.focus());return()=>{window.removeEventListener(`keydown`,t),window.cancelAnimationFrame(r),document.body.style.overflow=n}},[e,a]),(0,w.useEffect)(()=>{e&&(X(),T(null))},[_,e,X]),(0,w.useEffect)(()=>{e&&(X(),T(null))},[h,e,X]),(0,w.useEffect)(()=>()=>{U&&window.speechSynthesis.cancel()},[U]),!e)return null;let Q=e=>{b(t=>t.includes(e)?t.filter(t=>t!==e):[...t,e]),X()},le=()=>{P&&!I&&(L(!0),V(e=>e+1),P===K.urgency&&z(e=>e+1))},$=e=>{D(e),F(null),L(!1),X()},ue=()=>{D(0),F(null),L(!1),z(0),V(0),X()},de=U?x?`القراءة الصوتية تعمل داخل الجهاز، بلا ملفات صوتية خارجية.`:`الصوت مكتوم. فعّله من أعلى النافذة لسماع التوجيه.`:`هذا الجهاز لا يدعم القراءة الصوتية. اقرأ النص مباشرة أو استخدم قارئ الشاشة.`,fe=`${W.narration} الخطوات: ${W.steps.join(` `)}`;return(0,j.jsxs)(`div`,{className:`train-overlay`,dir:`rtl`,onMouseDown:e=>{e.target===e.currentTarget&&a()},children:[(0,j.jsx)(`style`,{children:re}),(0,j.jsxs)(`section`,{className:`train-dialog`,role:`dialog`,"aria-modal":`true`,"aria-labelledby":`interactive-training-title`,children:[(0,j.jsxs)(`header`,{className:`train-header`,children:[(0,j.jsxs)(`div`,{className:`train-header__identity`,children:[(0,j.jsx)(`div`,{className:`train-header__mark`,"aria-hidden":`true`,children:(0,j.jsx)(s,{size:25})}),(0,j.jsxs)(`div`,{className:`train-header__copy`,children:[(0,j.jsx)(`h2`,{id:`interactive-training-title`,children:`مركز تدريب الفاحصين`}),(0,j.jsx)(`p`,{children:`8 وحدات ميدانية · 7 حالات · 12 تمرين قرار · لقطات حقيقية من التطبيق`})]})]}),(0,j.jsxs)(`div`,{className:`train-header__actions`,children:[(0,j.jsxs)(`button`,{type:`button`,className:`train-voice-toggle${x?` is-on`:``}`,onClick:ce,disabled:!U,"aria-pressed":x,title:U?`تشغيل أو كتم القراءة الصوتية`:`القراءة الصوتية غير مدعومة`,children:[U&&x?(0,j.jsx)(f,{size:17}):(0,j.jsx)(o,{size:17}),(0,j.jsx)(`span`,{children:U&&x?`الصوت مفعّل`:`الصوت مكتوم`})]}),(0,j.jsx)(`button`,{ref:H,type:`button`,className:`train-close`,onClick:a,"aria-label":`إغلاق مركز التدريب`,children:(0,j.jsx)(te,{size:19})})]})]}),(0,j.jsxs)(`div`,{className:`train-modebar`,children:[(0,j.jsxs)(`div`,{className:`train-modes`,role:`tablist`,"aria-label":`أقسام مركز التدريب`,children:[(0,j.jsxs)(`button`,{type:`button`,role:`tab`,"aria-selected":h===`walkthrough`,className:h===`walkthrough`?`is-active`:``,onClick:()=>g(`walkthrough`),children:[(0,j.jsx)(d,{size:15}),` الجولة`]}),(0,j.jsxs)(`button`,{type:`button`,role:`tab`,"aria-selected":h===`scenarios`,className:h===`scenarios`?`is-active`:``,onClick:()=>g(`scenarios`),children:[(0,j.jsx)(t,{size:15}),` حالات ميدانية`]}),(0,j.jsxs)(`button`,{type:`button`,role:`tab`,"aria-selected":h===`decision`,className:h===`decision`?`is-active`:``,onClick:()=>g(`decision`),children:[(0,j.jsx)(i,{size:15}),` اختبر قرارك`]}),(0,j.jsxs)(`button`,{type:`button`,role:`tab`,"aria-selected":h===`resources`,className:h===`resources`?`is-active`:``,onClick:()=>g(`resources`),children:[(0,j.jsx)(r,{size:15}),` مرجع سريع`]})]}),h===`scenarios`&&(0,j.jsxs)(`button`,{type:`button`,className:`train-reset`,onClick:()=>{b([]),X()},children:[(0,j.jsx)(n,{size:14}),` إعادة`]}),h===`decision`&&(0,j.jsxs)(`div`,{className:`train-score`,"aria-live":`polite`,children:[B,` إجابة · `,R,` صحيحة`]})]}),(0,j.jsxs)(`div`,{className:`train-body`,children:[h===`walkthrough`&&(0,j.jsxs)(j.Fragment,{children:[(0,j.jsx)(`nav`,{className:`train-rail`,"aria-label":`وحدات الجولة`,children:k.map((e,t)=>(0,j.jsxs)(`button`,{type:`button`,className:`train-rail__item${t===_?` is-active`:``}${t<_?` is-done`:``}`,onClick:()=>v(t),"aria-current":t===_?`step`:void 0,children:[(0,j.jsx)(`span`,{className:`train-rail__num`,children:t<_?(0,j.jsx)(l,{size:13}):t+1}),(0,j.jsx)(`span`,{className:`train-rail__label`,children:e.short})]},e.id))}),(0,j.jsxs)(`article`,{className:`train-stage`,children:[(0,j.jsxs)(`header`,{className:`train-stage__head`,children:[(0,j.jsx)(`span`,{className:`train-stage__badge`,children:W.station}),(0,j.jsxs)(`div`,{className:`train-stage__heading`,children:[(0,j.jsx)(`h3`,{children:W.title}),(0,j.jsx)(`p`,{children:W.subtitle})]})]}),(0,j.jsxs)(`div`,{className:`train-stage__grid`,children:[(0,j.jsxs)(`figure`,{className:`train-shot`,children:[(0,j.jsx)(`div`,{className:`train-shot__frame`,children:(0,j.jsx)(`img`,{src:`./${W.screenshot}`,alt:W.screenshotAlt,loading:`lazy`})}),(0,j.jsxs)(`figcaption`,{children:[(0,j.jsx)(p,{size:14,"aria-hidden":`true`}),`لقطة حقيقية من التطبيق الحالي`]})]}),(0,j.jsxs)(`div`,{className:`train-coach`,children:[(0,j.jsxs)(`div`,{className:`train-voice`,children:[(0,j.jsxs)(`div`,{className:`train-voice__label`,children:[(0,j.jsx)(ne,{size:16,"aria-hidden":`true`}),(0,j.jsx)(`span`,{children:`التوجيه المختصر`})]}),(0,j.jsx)(`p`,{className:`train-voice__text`,children:W.narration}),(0,j.jsxs)(`div`,{className:`train-voice__actions`,children:[(0,j.jsxs)(`button`,{type:`button`,className:`train-speak-btn`,onClick:()=>C===Y?X():Z(fe,Y),disabled:!x||!U,children:[U?(0,j.jsx)(f,{size:15}):(0,j.jsx)(o,{size:15}),C===Y?`أوقف القراءة`:`اسمع التوجيه والخطوات`]}),C&&C!==Y&&(0,j.jsx)(`button`,{type:`button`,className:`train-speak-btn train-speak-btn--ghost`,onClick:X,children:`إيقاف`})]}),(0,j.jsx)(`p`,{className:`train-voice__hint`,children:de})]}),(0,j.jsxs)(`section`,{className:`train-block`,children:[(0,j.jsxs)(`h4`,{children:[(0,j.jsx)(s,{size:16}),` ماذا تفعل؟`]}),(0,j.jsx)(`ol`,{className:`train-step-list`,children:W.steps.map((e,t)=>(0,j.jsxs)(`li`,{children:[(0,j.jsx)(`span`,{children:t+1}),(0,j.jsx)(`p`,{children:e})]},`${e}-${t}`))})]})]})]}),(0,j.jsxs)(`div`,{className:`train-stage__lower`,children:[(0,j.jsxs)(`section`,{className:`train-block train-block--warn`,children:[(0,j.jsxs)(`h4`,{children:[(0,j.jsx)(m,{size:16}),` لا تخلط بين هذه القواعد`]}),(0,j.jsx)(`ul`,{className:`train-attention-list`,children:W.attention.map((e,t)=>(0,j.jsx)(`li`,{children:e},`${e}-${t}`))})]}),(0,j.jsxs)(`section`,{className:`train-block train-block--pass`,children:[(0,j.jsxs)(`h4`,{children:[(0,j.jsx)(p,{size:16}),` قبل أن تنتقل`]}),(0,j.jsx)(`ul`,{className:`train-check-list`,children:W.checklist.map((e,t)=>(0,j.jsx)(`li`,{children:e},`${e}-${t}`))})]})]}),(0,j.jsxs)(`div`,{className:`train-stage__nav`,children:[(0,j.jsxs)(`button`,{type:`button`,className:`train-nav-btn`,onClick:()=>v(e=>Math.max(0,e-1)),disabled:_===0,children:[(0,j.jsx)(c,{size:16}),` الوحدة السابقة`]}),(0,j.jsxs)(`span`,{className:`train-stage__progress`,children:[`الوحدة `,_+1,` من `,k.length]}),_<k.length-1?(0,j.jsxs)(`button`,{type:`button`,className:`train-nav-btn train-nav-btn--primary`,onClick:()=>v(e=>Math.min(k.length-1,e+1)),children:[`الوحدة التالية `,(0,j.jsx)(u,{size:16})]}):(0,j.jsxs)(`button`,{type:`button`,className:`train-nav-btn train-nav-btn--primary`,onClick:()=>g(`decision`),children:[`اختبر قرارك الآن `,(0,j.jsx)(i,{size:16})]})]})]})]}),h===`scenarios`&&(0,j.jsxs)(`div`,{className:`train-scenarios`,children:[(0,j.jsxs)(`div`,{className:`train-scenarios__head`,children:[(0,j.jsxs)(`div`,{className:`train-scenarios__intro`,children:[(0,j.jsx)(`h3`,{children:`حالات واقعية: ماذا تفعل الآن؟`}),(0,j.jsx)(`p`,{children:`اقرأ الموقف والقاعدة أولاً. خمّن الإجراء، ثم افتح الحل وقارنه بخطوات التطبيق.`})]}),(0,j.jsxs)(`span`,{className:`train-score`,children:[y.length,` / `,A.length,` مكشوفة`]})]}),(0,j.jsx)(`div`,{className:`train-scenario-grid`,children:A.map((e,t)=>{let n=y.includes(e.id),r=`scenario-${e.id}`;return(0,j.jsxs)(`article`,{className:`train-scenario${n?` is-open`:``}`,children:[(0,j.jsxs)(`button`,{type:`button`,className:`train-scenario__head`,onClick:()=>Q(e.id),"aria-expanded":n,"aria-controls":`scenario-body-${e.id}`,children:[(0,j.jsx)(`span`,{className:`train-scenario__emoji`,"aria-hidden":`true`,children:e.emoji}),(0,j.jsxs)(`span`,{className:`train-scenario__titles`,children:[(0,j.jsxs)(`strong`,{children:[t+1,`. `,e.title]}),(0,j.jsx)(`small`,{children:e.tag})]}),(0,j.jsx)(`span`,{className:`train-scenario__chev`,"aria-hidden":`true`,children:n?`−`:`+`})]}),(0,j.jsxs)(`div`,{className:`train-scenario__body`,id:`scenario-body-${e.id}`,children:[(0,j.jsxs)(`figure`,{className:`train-scenario__evidence`,children:[(0,j.jsx)(`img`,{src:`./${e.screenshot}`,alt:e.screenshotAlt,loading:`lazy`}),(0,j.jsx)(`figcaption`,{children:`دليل مرئي من التطبيق الحالي`})]}),(0,j.jsxs)(`section`,{className:`train-scenario__block train-scenario__block--a`,children:[(0,j.jsx)(`span`,{children:`الموقف`}),(0,j.jsx)(`p`,{children:e.situation})]}),(0,j.jsxs)(`section`,{className:`train-scenario__block train-scenario__block--b`,children:[(0,j.jsx)(`span`,{children:`القاعدة`}),(0,j.jsx)(`p`,{children:e.rule})]}),n?(0,j.jsxs)(`div`,{className:`train-scenario__answer`,children:[(0,j.jsxs)(`section`,{className:`train-scenario__block train-scenario__block--c`,children:[(0,j.jsx)(`span`,{children:`الإجراء الصحيح`}),(0,j.jsx)(`p`,{children:e.click})]}),(0,j.jsxs)(`section`,{className:`train-scenario__block train-scenario__block--d`,children:[(0,j.jsx)(`span`,{children:`نصيحة ميدانية`}),(0,j.jsx)(`p`,{children:e.tip})]}),(0,j.jsxs)(`button`,{type:`button`,className:`train-scenario__speak`,onClick:()=>C===r?X():Z(ie(e),r),disabled:!x||!U,children:[(0,j.jsx)(f,{size:14}),` اسمع الحالة كاملة`]})]}):(0,j.jsx)(`button`,{type:`button`,className:`train-reveal`,onClick:()=>Q(e.id),children:`خمّن الإجراء… ثم أظهر الحل`})]})]},e.id)})})]}),h===`decision`&&(0,j.jsxs)(`div`,{className:`train-practice`,children:[(0,j.jsxs)(`div`,{className:`train-practice__head`,children:[(0,j.jsxs)(`div`,{children:[(0,j.jsxs)(`span`,{className:`train-kicker`,children:[(0,j.jsx)(i,{size:15}),` تمرين على محرك القرار الحقيقي`]}),(0,j.jsx)(`h3`,{children:`اختر القرار الذي سيعرضه التطبيق`}),(0,j.jsx)(`p`,{children:`لا توجد إجابات مكتوبة يدوياً. بعد اختيارك، يستدعي مركز التدريب دالة القرار نفسها المستخدمة في حفظ السجل، ثم يقارن النتيجة.`})]}),(0,j.jsxs)(`div`,{className:`train-score train-score--large`,children:[(0,j.jsx)(ee,{size:16}),` `,R,` / `,B]})]}),(0,j.jsx)(`nav`,{className:`train-case-nav`,"aria-label":`حالات تمرين القرار`,children:O.map((e,t)=>(0,j.jsx)(`button`,{type:`button`,className:t===E?`is-active`:``,onClick:()=>$(t),"aria-label":`الحالة ${t+1}: ${e.title}`,"aria-current":t===E?`step`:void 0,children:t+1},e.id))}),(0,j.jsxs)(`article`,{className:`train-case-card`,children:[(0,j.jsxs)(`header`,{children:[(0,j.jsxs)(`span`,{children:[`الحالة `,E+1,` من `,O.length]}),(0,j.jsx)(`h4`,{children:G.title}),(0,j.jsx)(`p`,{children:G.story})]}),(0,j.jsxs)(`div`,{className:`train-case-inputs`,children:[(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`رقمي OD / OS`}),(0,j.jsxs)(`strong`,{dir:`ltr`,children:[G.smartOd,` / `,G.smartOs]})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`ورقي OD / OS`}),(0,j.jsxs)(`strong`,{dir:`ltr`,children:[G.paperOd,` / `,G.paperOs]})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`Hirschberg`}),(0,j.jsxs)(`strong`,{children:[G.hirschbergMM.toFixed(2),` mm`]})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`MRD₁`}),(0,j.jsxs)(`strong`,{children:[G.mrd1MM.toFixed(1),` mm`]})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`الإجهاد`}),(0,j.jsxs)(`strong`,{children:[G.asthenopiaScore,` / 5`]})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`small`,{children:`علامات / فرز`}),(0,j.jsxs)(`strong`,{children:[G.externalEyeFindings.map(oe).join(`، `)||`لا شيء`,G.diabetes?` · سكري`:``,G.eyePain?` · ألم حاد`:``]})]})]}),(0,j.jsx)(`div`,{className:`train-outcome-picker`,role:`radiogroup`,"aria-label":`القرار المتوقع`,children:M.map(e=>(0,j.jsxs)(`button`,{type:`button`,role:`radio`,"aria-checked":P===e.value,className:`train-outcome train-outcome--${e.tone}${P===e.value?` is-selected`:``}`,onClick:()=>{I||F(e.value)},disabled:I,children:[(0,j.jsx)(`span`,{className:`train-outcome__radio`,"aria-hidden":`true`,children:P===e.value&&(0,j.jsx)(l,{size:13})}),(0,j.jsx)(`span`,{children:e.label})]},e.value))}),I?(0,j.jsxs)(`div`,{className:`train-verdict train-verdict--${q.tone}`,role:`status`,"aria-live":`polite`,children:[(0,j.jsxs)(`div`,{className:`train-verdict__head`,children:[J?(0,j.jsx)(p,{size:22}):(0,j.jsx)(m,{size:22}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`span`,{children:J?`إجابة صحيحة`:`راجع السبب`}),(0,j.jsx)(`strong`,{children:q.label})]})]}),(0,j.jsx)(`p`,{children:K.detailsAr}),(0,j.jsxs)(`small`,{children:[`إجابتك: `,se?.shortLabel,`.`]})]}):(0,j.jsxs)(`button`,{type:`button`,className:`train-check-answer`,onClick:le,disabled:!P,children:[(0,j.jsx)(s,{size:17}),` تحقق من قراري`]}),(0,j.jsxs)(`div`,{className:`train-case-actions`,children:[(0,j.jsxs)(`button`,{type:`button`,className:`train-nav-btn`,onClick:()=>$((E-1+O.length)%O.length),children:[(0,j.jsx)(c,{size:16}),` الحالة السابقة`]}),(0,j.jsxs)(`button`,{type:`button`,className:`train-reset`,onClick:ue,children:[(0,j.jsx)(n,{size:14}),` من البداية`]}),(0,j.jsxs)(`button`,{type:`button`,className:`train-nav-btn train-nav-btn--primary`,onClick:()=>$((E+1)%O.length),children:[`الحالة التالية `,(0,j.jsx)(u,{size:16})]})]})]})]}),h===`resources`&&(0,j.jsxs)(`div`,{className:`train-resources`,children:[(0,j.jsxs)(`div`,{className:`train-resources__head`,children:[(0,j.jsxs)(`span`,{className:`train-kicker`,children:[(0,j.jsx)(d,{size:15}),` مرجع مركز التدريب`]}),(0,j.jsx)(`h3`,{children:`أدلة وروابط ووقائع تشغيل`}),(0,j.jsx)(`p`,{children:`ملخص واضح لما هو منفذ في التطبيق، مع روابط المراجع الرسمية.`})]}),(0,j.jsxs)(`div`,{className:`train-resource-grid`,children:[(0,j.jsxs)(`a`,{className:`train-resource-card train-resource-card--feature`,href:`./guide.html`,target:`_blank`,rel:`noopener noreferrer`,children:[(0,j.jsx)(`span`,{className:`train-resource-card__icon`,"aria-hidden":`true`,children:(0,j.jsx)(d,{size:21})}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`الدليل المصور الكامل`}),(0,j.jsx)(`small`,{children:`يفتح في صفحة مستقلة، ويمكن حفظه أو طباعته من داخل الدليل.`})]})]}),(0,j.jsxs)(`a`,{className:`train-resource-card`,href:`https://iris.who.int/handle/10665/375590`,target:`_blank`,rel:`noopener noreferrer`,children:[(0,j.jsx)(`span`,{className:`train-resource-card__icon`,"aria-hidden":`true`,children:(0,j.jsx)(r,{size:21})}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`WHO 2025 Vision Screening Implementation Handbook`}),(0,j.jsx)(`small`,{children:`الدليل الرسمي لمنظمة الصحة العالمية للفحص المدرسي للبصر.`})]})]}),(0,j.jsxs)(`a`,{className:`train-resource-card`,href:`https://www.equator-network.org/reporting-guidelines/spirit-ai/`,target:`_blank`,rel:`noopener noreferrer`,children:[(0,j.jsx)(`span`,{className:`train-resource-card__icon`,"aria-hidden":`true`,children:(0,j.jsx)(s,{size:21})}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`EQUATOR · SPIRIT-AI`}),(0,j.jsx)(`small`,{children:`إرشادات إعداد تقارير البحوث السريرية المدعومة بالذكاء الاصطناعي.`})]})]}),(0,j.jsxs)(`a`,{className:`train-resource-card`,href:`https://www.equator-network.org/reporting-guidelines/stard-ai/`,target:`_blank`,rel:`noopener noreferrer`,children:[(0,j.jsx)(`span`,{className:`train-resource-card__icon`,"aria-hidden":`true`,children:(0,j.jsx)(i,{size:21})}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`EQUATOR · STARD-AI`}),(0,j.jsx)(`small`,{children:`معايير الإبلاغ عن دراسات دقة التشخيص بالذكاء الاصطناعي.`})]})]})]}),(0,j.jsxs)(`div`,{className:`train-facts`,children:[(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`يعمل دون إنترنت`}),(0,j.jsx)(`span`,{children:`الحفظ المحلي متاح بعد فتح التطبيق؛ المزامنة تحتاج جلسة.`})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`صور العين خاصة`}),(0,j.jsx)(`span`,{children:`مسار الصورة داخل حسابك، والرابط الموقّع صالح لمدة ساعة.`})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`السجلات مملوكة للحساب`}),(0,j.jsx)(`span`,{children:`الفاحص يرى سجلاته فقط، بينما يرى المشرف جميع السجلات.`})]}),(0,j.jsxs)(`div`,{children:[(0,j.jsx)(`strong`,{children:`ليس تشخيصاً`}),(0,j.jsx)(`span`,{children:`غياب إشارة النموذج لا ينفي وجود مشكلة بصرية.`})]})]}),(0,j.jsx)(`p`,{className:`train-resources__note`,children:`هذه أداة فرز مدرسي وتوثيق بحثي. لا تستبدل تقييماً سريرياً مؤهلاً، ولا تشرح قراراً لا يظهر في التطبيق.`})]})]})]})]})};export{P as InteractiveStudentTrainingModal};