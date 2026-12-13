// Privacy page for parents and teachers (#/privacy). Plain words, both languages.
// Keep this page true: when something changes (for example the AI voice is switched on,
// or the data moves to another server), update this text in the same change.

const TEXT = {
  en: `
    <h2>Privacy</h2>
    <p class="muted small">Last updated: December 2026</p>

    <h3>What Irtaqi keeps</h3>
    <ul>
      <li>The student's name (and Arabic name if the teacher adds it).</li>
      <li>Recitation records: surah, ayahs, grades, mistakes, akhlaq, homework and the teacher's notes.</li>
      <li>Attendance.</li>
      <li>For teachers: name, email and which school and halaqat they teach.</li>
      <li>For parents who link a Google account: their email and which child it is linked to.</li>
    </ul>
    <p>Irtaqi does <b>not</b> ask for the child's photo, birth date, address, or phone number.</p>

    <h3>Where it is kept</h3>
    <p>On a Supabase database server (in the United States). Data is sent over an encrypted connection.
    Irtaqi has no ads and never sells or shares data.</p>

    <h3>Who can see it</h3>
    <ul>
      <li>The child's teachers, and the managers of the child's school.</li>
      <li>The parents, through a secret link. Anyone who has the link can see the child's page,
      so please do not post it in a group. If it was shared by mistake, ask the teacher for a
      <b>new link</b>: the old one stops working at once.</li>
      <li>Parents can also link their Google account to their child. The teacher then sees that
      parent's email, and can close the link so only linked parents can open the page.</li>
      <li>Teachers from other schools cannot see it.</li>
    </ul>

    <h3>Voice recording</h3>
    <p>When a teacher taps the microphone, the phone's own speech recognition turns the voice into text:
    in Chrome this is done by Google, in Safari by Apple. Irtaqi does not save the audio, only the text
    the teacher checks and saves. Teachers can always type instead of speaking.</p>
    <p>An AI voice option (OpenAI) exists in the code but is <b>not switched on</b>. If it is switched on,
    this page will say so first.</p>

    <h3>Notifications</h3>
    <p>If a parent turns on notifications, the phone's notification address is kept only to send
    news about their child. Turning notifications off in the phone's settings stops them.</p>

    <h3>Deleting data</h3>
    <p>A parent can ask the school to delete their child's data. The teacher or manager can then delete
    the student, which removes the student's records.</p>

    <h3>Questions</h3>
    <p>Please contact your child's school.</p>`,

  ar: `
    <h2>الخصوصية</h2>
    <p class="muted small">آخر تحديث: ديسمبر 2026</p>

    <h3>ما الذي يحفظه «ارتقِ»</h3>
    <ul>
      <li>اسم الطالب (واسمه بالعربي إن أضافه المعلم).</li>
      <li>سجل التسميع: السورة والآيات والدرجات والأخطاء والأخلاق والواجب وملاحظات المعلم.</li>
      <li>الحضور والغياب.</li>
      <li>للمعلمين: الاسم والبريد الإلكتروني، والمدرسة والحلقات التي يدرّسونها.</li>
      <li>لأولياء الأمور الذين يربطون حساب Google: البريد الإلكتروني، والطفل المرتبط به.</li>
    </ul>
    <p>لا يطلب «ارتقِ» صورة الطفل ولا تاريخ ميلاده ولا عنوانه ولا رقم هاتفه.</p>

    <h3>أين تُحفظ البيانات</h3>
    <p>على خادم قاعدة بيانات Supabase (في الولايات المتحدة)، وتُرسَل عبر اتصال مشفّر.
    لا يوجد في «ارتقِ» إعلانات، ولا تُباع البيانات ولا تُشارَك مع أحد.</p>

    <h3>من يستطيع رؤيتها</h3>
    <ul>
      <li>معلمو الطفل، ومديرو مدرسته.</li>
      <li>ولي الأمر عبر رابط سرّي. كل من يملك الرابط يستطيع رؤية صفحة الطفل، فلا تنشره في مجموعة.
      إذا أُرسل بالخطأ، اطلب من المعلم <b>رابطاً جديداً</b>، فيتوقف الرابط القديم فوراً.</li>
      <li>يمكن لولي الأمر أيضاً ربط حسابه في Google بطفله. عندها يرى المعلم بريد ولي الأمر، ويستطيع إغلاق
      الرابط بحيث لا يفتح الصفحة إلا أولياء الأمور المرتبطون.</li>
      <li>معلمو المدارس الأخرى لا يستطيعون رؤيتها.</li>
    </ul>

    <h3>التسجيل بالصوت</h3>
    <p>عندما يضغط المعلم على الميكروفون، يحوّل الهاتف الصوت إلى نص بخدمته الخاصة:
    في Chrome تقوم بذلك Google، وفي Safari تقوم به Apple. لا يحفظ «ارتقِ» الصوت، بل النص فقط بعد أن
    يراجعه المعلم ويحفظه. ويمكن للمعلم دائماً الكتابة بدل الكلام.</p>
    <p>يوجد في الكود خيار صوت بالذكاء الاصطناعي (OpenAI) لكنه <b>غير مفعّل</b>. إذا فُعّل، ستذكر هذه الصفحة ذلك أولاً.</p>

    <h3>الإشعارات</h3>
    <p>إذا فعّل ولي الأمر الإشعارات، يُحفظ عنوان الإشعارات في هاتفه فقط لإرسال أخبار طفله.
    ويمكن إيقافها من إعدادات الهاتف.</p>

    <h3>حذف البيانات</h3>
    <p>يمكن لولي الأمر أن يطلب من المدرسة حذف بيانات طفله، فيحذف المعلم أو المدير الطالب، وتُحذف سجلاته.</p>

    <h3>للاستفسار</h3>
    <p>تواصل مع مدرسة طفلك.</p>`,
};

export function privacyHtml(lang) {
  return TEXT[lang === 'ar' ? 'ar' : 'en'];
}
