# دليل نشر ورفع تطبيق «أكواد نسك»

تم تجهيز المشروع بالكامل بحيث يعمل **كرابط ويب مباشر (PWA)** ويمكن تحويله فورًا إلى **تطبيق Android و iOS** للرفع على **Google Play** و **App Store**.

---

## 1) تعديل الإعدادات بسهولة
كل الإعدادات موجودة في ملف واحد فقط: [`www/config.js`](./www/config.js)
- **اسم التطبيق**: `أكواد نسك`
- **كود صاحب المبادرة**: `NG-dVqx5BVl`
- **رقم الواتساب للدعم**: `+966 55 291 6417` (`https://wa.me/966552916417`)
- **الرابط المشترك للسيرفر (`BACKEND_URL`)**: اختياري — اتركه فاضي للعمل المحلي، أو ضع رابط Google Apps Script لمزامنة الأكواد وعدد مرات الفتح بين كل المستخدمين.

---

## 2) نشره كرابط ويب مباشر تبعته لأي حد (مجاني في دقيقتين)

### الخيار الأسهل: **Netlify Drop**
1. افتح `https://app.netlify.com/drop`
2. اسحب مجلد `www/` وأفلته في الصفحة.
3. ستحصل فورًا على رابط `https://...netlify.app` تقدر تبعته لأي شخص أو تشاركه على الواتساب!

### أو **Vercel / Cloudflare Pages / GitHub Pages**
- ارفع المشروع وحدد مجلد النشر (Publish/Output Directory): `www`.

---

## 3) تفعيل عدّاد الفتح الحقيقي والمزامنة بين جميع المستخدمين (اختياري ومجاني)
لكي يظهر كل كود جديد يضيفه أي شخص لكل المستخدمين، ويعرف كل مستخدم **كوده اتفتح كام مرة حقيقيًا**:
1. أنشئ ملف Google Sheet جديد من `https://sheets.new`.
2. من القائمة العلوية: **Extensions → Apps Script**.
3. الصق محتوى ملف [`google-apps-script/Code.gs`](./google-apps-script/Code.gs) واحفظ.
4. اضغط **Deploy → New deployment → Web app**:
   - **Execute as**: `Me`
   - **Who has access**: `Anyone`
5. انسخ الرابط الناتج وضعه داخل `www/config.js` في الخانة `BACKEND_URL`.
6. *(اختياري)* تقدر تستورد كل الأكواد القديمة في ورقة `Codes` (العمود A: `code`، العمود B: `at`، العمود C: `opens`).

---

## 4) تحويله لتطبيق ورفعه على Google Play و App Store (باستخدام Capacitor)

### المتطلبات:
- تثبيت **Node.js** على جهازك.
- لـ **Android**: حساب مطوّر Google Play ($25 مرة واحدة) + **Android Studio**.
- لـ **iOS**: حساب Apple Developer ($99/سنة) + جهاز **Mac** فيه Xcode (أو خدمة بناء سحابية مثل **Codemagic** أو **GitHub Actions**).

### الأوامر:
```bash
# داخل مجلد nusuk-codes
npm install
npx cap add android
npx cap add ios
npx cap sync
```

### توليد ملف Android (`.aab`) لـ Google Play:
```bash
npx cap open android
```
داخل Android Studio:
- استبدل أيقونة التطبيق بصورة `www/assets/icon-1024.png` (عبر Image Asset).
- اختر **Build → Generate Signed Bundle / APK → Android App Bundle (.aab)**.
- ارفع الملف على **Google Play Console** مع رابط **سياسة الخصوصية** (`https://رابط-موقعك/privacy.html`).

### توليد تطبيق iOS لـ App Store:
```bash
npx cap open ios
```
داخل Xcode:
- اختر حساب Apple Developer في **Signing & Capabilities**.
- أضف الأيقونة `www/assets/icon-1024.png` في `Assets.xcassets/AppIcon`.
- اختر **Product → Archive → Distribute App → App Store Connect**.

> **نصيحة مهمة لمراجعة App Store**: أضف وصفًا واضحًا للتطبيق عند الرفع وأظهر لقطات شاشة للأقسام المتعددة (الأكواد المتاحة + قفل الأكواد المستخدمة + إضافة الأكواد + الأسئلة الشائعة + الدعم المباشر عبر واتساب) وتأكد من رفع `privacy.html` على رابط HTTPS عام.
