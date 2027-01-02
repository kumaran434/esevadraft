// =========================================================================
// eSevaDraft Domain Module: ui_i18n.js
// Lightweight, Lossless 6-Language UI Switcher (Tamil, English, Hindi,
// Malayalam, Telugu, Kannada) — 100% Non-Destructive, Zero Automation Impact
// =========================================================================

(function () {
    const STORAGE_KEY = 'eseva_ui_lang';
    const SUPPORTED_LANGS = {
        ta: { code: 'ta', name: 'தமிழ்', short: 'தமிழ்' },
        en: { code: 'en', name: 'English', short: 'EN' },
        hi: { code: 'hi', name: 'हिन्दी', short: 'हिन्दी' },
        ml: { code: 'ml', name: 'മലയാളം', short: 'മലയാളം' },
        te: { code: 'te', name: 'తెలుగు', short: 'తెలుగు' },
        kn: { code: 'kn', name: 'ಕನ್ನಡ', short: 'ಕನ್ನಡ' }
    };

    // Complete 100% English dictionary (also acts as clean fallback for hi/ml/te/kn)
    const EN = {
        // Header & Navigation
        'ஆன்லைன்': 'Online',
        'தமிழ்நாடு அரசு சேவைகள் ஏஐ • Smart AI': 'Tamil Nadu e-Seva & Tools • Smart AI',
        'டூல்ஸ்': 'Tools',
        'அரசு சேவை': 'Govt Services',
        'வாடிக்கையாளர்': 'Customers',

        // Govt Services Home Page & 14 Service Cards (Clean English for TN & All-India clarity)
        'அதிகம் பயன்படுபவை': 'Popular',
        'ரேஷன் கார்டு': 'Ration Card',
        'வருவாய்த் துறை': 'Revenue Dept',
        'வருவாய் துறை': 'Revenue Dept',
        'வாக்காளர் (Voter)': 'Voter ID',
        'PAN / ஆதார்': 'PAN / Aadhaar',
        'RTO / லைசன்ஸ்': 'RTO / License',
        'மின்சாரம் (EB)': 'Electricity (EB)',
        'சேவையைத் தேடுங்கள் (எ.கா: வருமானம், முகவரி, சாதி, வாரிசு, income, ration...)': 'Search service (e.g. Ration Card, Income, Community, Address...)',
        'புதிய ரேஷன் கார்டு': 'New Ration Card',
        'புதிய குடும்ப அட்டை': 'New Ration Card',
        'உறுப்பினர் சேர்க்கை': 'Add Member',
        'குடும்ப உறுப்பினர் சேர்க்கை': 'Add Family Member',
        'உறுப்பினர் நீக்கல்': 'Remove Member',
        'உறுப்பினர் நீக்கம்': 'Remove Member',
        'குடும்ப உறுப்பினர் நீக்கம்': 'Remove Family Member',
        'முகவரி மாற்றம்': 'Address Change',
        'குடும்ப அட்டை முகவரி மாற்றம்': 'Ration Card Address Change',
        'குடும்பத் தலைவர் மாற்றம்': 'Change Family Head',
        'மொபைல் எண் மாற்றம்': 'Update Mobile Number',
        'கைபேசி எண் மாற்றம்': 'Update Mobile Number',
        'புதிய CAN பதிவு': 'New CAN Registration',
        'CAN பதிவு': 'CAN Registration',
        'TNeGA CAN பதிவு': 'TNeGA CAN Registration',
        'வருமானச் சான்றிதழ்': 'Income Certificate',
        'சாதிச் சான்றிதழ்': 'Community Certificate',
        'சாதிச் சான்றிதழ் (Community Certificate)': 'Community Certificate',
        'இருப்பிட / பூர்வீகச் சான்றிதழ்': 'Nativity / Residence Certificate',
        'இருப்பிடச் சான்றிதழ்': 'Residence Certificate',
        'முதல் பட்டதாரி சான்றிதழ்': 'First Graduate Certificate',
        'முதல் தலைமுறை பட்டதாரி': 'First Graduate Certificate',
        'OBC சான்றிதழ்': 'OBC Certificate',
        'OBC சான்றிதழ் (இதர பிற்படுத்தப்பட்டோர்)': 'OBC Certificate',
        'வாரிசு சான்றிதழ்': 'Legal Heir Certificate',
        'வாரிசுச் சான்றிதழ்': 'Legal Heir Certificate',
        'விதவைச் சான்றிதழ்': 'Widow Certificate',
        'விதவைச் சான்றிதழ் (Widow Certificate)': 'Widow Certificate',
        'புதிய வாக்காளர் அட்டை': 'New Voter ID',
        'TNeGA வருவாய் சேவை': 'TNeGA Revenue Service',
        'அரசு சேவைகள் (Govt Services)': 'Govt Services',
        'விண்ணப்பிக்கத் தொடங்கு 🚀': 'Start Application',
        'கட்டாயம்': 'Required',
        'விருப்பம்': 'Optional',
        'வரைவாகச் சேமி': 'Save Draft',
        'அரசு போர்ட்டலில் சமர்ப்பி (Submit to Portal)': 'Submit to Govt Portal',
        'நிறுத்து': 'Stop',
        'துடை': 'Clear',
        'உள்நுழைக': 'Sign In',
        'இ-சேவை மையம்': 'e-Seva Center',
        'சுயவிவரம் / மையம் பெயர்': 'Profile / Center Name',
        'உதவி (WhatsApp 9842367866)': 'Help (WhatsApp 9842367866)',
        'கருத்து அனுப்பு (Feedback)': 'Send Feedback',
        'ஆப்பைப் பகிர்க (Share Link)': 'Share App Link',
        'வெளியேறு (Logout)': 'Logout',
        'ஆவண டூல்ஸ் (முகப்பு)': 'Document Tools (Home)',
        'அரசு சேவைகள் (Govt Services)': 'Government Services',
        'வாடிக்கையாளர் (Operator Desk)': 'Customers & Billing Desk',
        'QR கோப்புப் பெட்டி (QR Drop)': 'QR Drop Inbox',
        'அறிவிப்புகள் (Notifications)': 'Notifications',
        'Google மூலம் 1-கிளிக் உள்நுழைக': '1-Click Sign In with Google',
        'கணக்கு & உதவி': 'Account & Help',
        'புதுப்பி': 'Refresh',
        'புதுப்பி (Refresh)': 'Refresh',
        'மூடு': 'Close',
        'மூடுக': 'Close',
        'மறை': 'Hide',
        'சேமி': 'Save',
        'மாற்று': 'Change',
        'நீக்கு': 'Remove',
        'அழி (Clear)': 'Clear',
        'பார்': 'View',

        // Customer Desk & Simple Billing
        'வாடிக்கையாளர் மேலாண்மை (Customer Desk)': 'Customer Desk & Billing',
        'வாடிக்கையாளர் மேலாண்மை': 'Customer Desk',
        'விண்ணப்பங்கள், சேவைகள் மற்றும் தினசரி கணக்கு': 'Applications, Services & Daily Accounts',
        'ரேஷன் கார்டு விண்ணப்பங்கள் மற்றும் வரைவுகள்': 'Applications, Services & Daily Accounts',
        'புது வாடிக்கையாளர்': 'New Customer',
        '+ புது வாடிக்கையாளர்': '+ New Customer',
        'பட்டியல்': 'List',
        'அட்டை': 'Cards',
        'வரிசையாகக் காட்டு (Compact List View)': 'Compact List View',
        'அட்டைகளாகக் காட்டு (Card Grid View)': 'Card Grid View',
        'TNeGA லாகின் பெட்டகம்': 'TNeGA Login Vault',
        'அனைத்தையும் நீக்கு': 'Clear All',
        'அனைத்தும்': 'All',
        'சேமிக்கப்பட்டது': 'Drafts',
        'சமர்ப்பிக்கப்பட்டது': 'Submitted',
        'முடிந்தது': 'Completed',
        'நிலுவையில்': 'Pending',
        'பாதியில் உள்ளது': 'In Progress',
        'சேமித்த வரைவு': 'Saved Draft',
        'குப்பைத்தொட்டி': 'Trash',
        'மையக் கணக்கு': 'Daily Accounts',
        'இன்று': 'Today',
        'இந்த மாதம்': 'This Month',
        'மொத்தம்': 'Total',
        'சேவை கட்டணங்கள்': 'Service Rates',
        'விண்ணப்பங்கள்': 'Jobs',
        'வாங்கிய கட்டணம்': 'Collected',
        'அரசு / செலவு': 'Govt / Cost',
        'நிகர வருமானம்': 'Net Profit',
        'வாடிக்கையாளர் & மொபைல்': 'Customer & Mobile',
        'நடவடிக்கைகள்': 'Actions',
        'நிலை & நேரம்': 'Status & Time',
        'அரசு சேவைகள்': 'Service',
        'தொடர் (Continue)': 'Continue',
        'சான்றிதழ்': 'Certificate',
        'ரசீது PDF': 'Receipt PDF',
        'ரசீது பிரிண்ட்': 'Print Receipt',
        'கட்டணப் பதிவு (₹)': 'Billing Entry (₹)',
        'வாடிக்கையாளரிடம் வாங்கிய தொகை (₹)': 'Amount Collected (₹)',
        'அரசு / போர்ட்டல் செலவு (₹)': 'Govt / Expense Cost (₹)',
        'சேவை கட்டண அமைப்பு (₹)': 'Default Service Rates (₹)',
        'ஒருமுறை செட் செய்தால் ஒவ்வொரு விண்ணப்பத்திற்கும் தானாகக் கணக்கிடும்': 'Set once to auto-calculate fees for every job',
        'கட்டணம் (₹)': 'Fee (₹)',
        'அரசு செலவு (₹)': 'Govt Cost (₹)',
        'வாடிக்கையாளர் பெயர், மொபைல் அல்லது பதிவு எண்...': 'Search customer name, mobile or ref no...',
        'வாடிக்கையாளர் பெயர்': 'Customer Name',
        'மொபைல் எண் (விருப்பம்)': 'Mobile Number (Optional)',
        'சேவை': 'Service',
        'வாங்கிய கட்டணம் (₹)': 'Amount Collected (₹)',
        'செலவு (₹)': 'Cost / Expense (₹)',
        'குறிப்பு / பதிவு எண் (விருப்பம்)': 'Ref / Receipt No (Optional)',
        'நிலை': 'Status',
        'புதிய வாடிக்கையாளர் & பில்': 'New Customer & Bill',
        'நேரடி சேவை': 'Walk-in Service',
        'வாடிக்கையாளர் வரைவுகள் எதுவும் இல்லை': 'No customers recorded yet',
        'முகப்பு பக்கத்திற்குச் சென்று புதிய வாடிக்கையாளர் விண்ணப்பத்தை உடனே தொடங்கலாம்.': 'Click "+ New Customer" above to add a walk-in bill, or start a Govt Service.',

        // 7 Tool Tabs
        '1. PDF சுருக்கி & பிரிப்பான்': '1. PDF Compress & Split',
        '2. PDF ⇄ படங்கள்': '2. PDF ⇄ Images',
        '3. போட்டோ கிராப்': '3. Passport Photo',
        '4. டிஜிட்டல் கையொப்பம்': '4. Digital Signature',
        '5. முன்+பின் / PVC': '5. Front+Back / PVC',
        '5. PVC / முன்+பின்': '5. Front+Back / PVC',
        '5. முன்+பின் மெர்ஜ்': '5. PVC / Front+Back',
        'PVC கார்டு கட் (PDF)': 'PVC Card Cut (PDF)',
        'முன் + பின் படங்கள்': 'Front + Back Photos',
        'ஆதார் / PAN / வாக்காளர் PDF அப்லோட்': 'Upload Aadhaar / PAN / Voter PDF',
        'கிளிக் அல்லது இழுத்துப் போடவும் — தானாக PVC கட் ஆகும்': 'Click or drag & drop — Auto-cuts PVC card',
        'கட் சரிசெய்': 'Adjust Cut',
        '6. PDF இணை / Unlock': '6. PDF Merge / Unlock',
        '7. சைன் வேலிடேட்டர்': '7. Sign Validator',

        // Tool 1: PDF Compress & Split
        'PDF கோப்பை அப்லோட் செய்க': 'Upload PDF File',
        'கிளிக் செய்யவும் அல்லது PDF-ஐ இங்கே இழுத்துப் போடவும் (Up to 100 MB)': 'Click or drag & drop PDF here (Up to 100 MB)',
        'PDF அளவு': 'PDF Size',
        'பக்கப் பிரிப்பு': 'Page Split',
        'பாகம்': 'Parts',
        'வேண்டாம்': 'None',
        'தனிப் பக்கம்': 'Per Page',
        '📥 சுருக்கிப் பதிவிறக்கு (Compress & Download PDF)': 'Compress & Download PDF',
        '✂️ அளவு மாற்றாமல் பிரித்துப் பதிவிறக்கு (Split Only)': 'Split Only (Original Quality)',
        '📥 சுருக்கி & பிரித்துப் பதிவிறக்கு (Compress + Split PDF)': 'Compress & Split PDF',
        'வேறு PDF மாற்று': 'Change PDF',
        'PDF நீக்கு': 'Remove PDF',

        // Tool 2: PDF <-> Images
        'JPG / PNG படங்களை அப்லோட் செய்க (Free Crop வசதி உண்டு)': 'Upload JPG / PNG Images (Free Crop Included)',
        '1 அல்லது 5+ போட்டோக்களைத் தேர்ந்தெடுத்து, வரிசையாக Free Crop செய்து அப்படியே PDF-ஆக மாற்றலாம்': 'Select 1 or multiple images, crop cleanly, and convert to PDF',
        'படம் அப்லோட் செய்தவுடன் Free Crop பாக்ஸ் தானாகத் திறக்கும்': 'Free Crop editor opens automatically after upload',
        '✂️ படங்களை வரிசையாக கிராப் செய் (Free Crop)': 'Crop Images Sequentially',
        'மேலும் சேர்': 'Add More',
        'இடது சுழற்று': 'Rotate Left',
        'வலது சுழற்று': 'Rotate Right',
        'முழு அளவு': 'Full Size',
        'அசல் படம்': 'Original',
        '✕ மூடு (Close)': 'Close',
        '✅ இந்தப் படத்தை கிராப் செய் (Save Crop)': 'Save Crop',
        '✅ சேமி & அடுத்த படம் ➔ (Crop & Next)': 'Save & Next ➔',
        '🪪 1 பக்கத்தில் 2 படம் (மேல்-கீழ் / 2-in-1)': '2 Images per Page (Top & Bottom)',
        '🪪 1 பக்கத்தில் 2 படம் (பக்கவாட்டில்)': '2 Images per Page (Side by Side)',
        '🧩 1 பக்கத்தில் அனைத்துப் படங்களும் (All in 1 Page)': 'All Images on 1 Page',
        '📄 தனித்தனி A4 பக்கங்கள் (1 Per Page)': 'Separate A4 Pages (1 Per Page)',
        '🖼️ கிராப் செய்த அசல் அளவு (Fit Cropped Size)': 'Fit Cropped Size',
        'அசல் தரம் (No Limit)': 'Original Quality (No Limit)',
        'PDF உருவாக்கு': 'Create PDF',
        'ஒவ்வொரு பக்கமும் தெளிவான JPG படமாக இங்கே காட்டப்படும்': 'Each page will be converted to a crisp JPG image here',
        'வேறு PDF': 'Change PDF',
        '🪪 பக்கம் 1 & 2 இணை (2-in-1 JPG)': 'Merge Page 1 & 2 (2-in-1 JPG)',
        '📥 அனைத்து JPG பதிவிறக்கு': 'Download All JPGs',

        // Tool 3: Passport Photo & AI BG Remover
        'புகைப்படம் அப்லோட் செய்க': 'Upload Photo',
        'மவுஸால் இழுத்து (Drag & Zoom) துல்லியமாக கிராப் செய்யலாம்': 'Drag & Zoom for exact passport crop',
        'அளவு தேர்வு (Preset)': 'Photo Size Preset',
        '📐 Free Crop (மவுஸ் அளவு)': 'Free Crop (Custom)',
        '💳 PAN போட்டோ (213×213)': 'PAN Photo (213×213)',
        'பின்னணி': 'Background',
        'அகலம் (W)': 'Width (W)',
        'உயரம் (H)': 'Height (H)',
        'கிராப் & பதிவிறக்கு': 'Crop & Download',
        'அசல் (Original)': 'Original',
        'வெள்ளை (White)': 'White',
        'நீலம் (Passport Blue)': 'Passport Blue',
        'ஸ்கை ப்ளூ (Sky Blue)': 'Sky Blue',
        'வேறு படம் மாற்று': 'Change Photo',
        'படம் நீக்கு': 'Remove Photo',

        // Tool 4: Digital Signature
        'வரைக': 'Draw',
        'டைப்': 'Type',
        'போட்டோ': 'Photo',
        'கையொப்பப் போட்டோ அப்லோட்': 'Upload Signature Photo',
        'வெள்ளை பின்னணி தானாக நீங்கும்': 'White paper background is removed automatically',
        'துல்லியம்': 'Clarity',
        'முன்னோட்டம்': 'Preview',
        'கையொப்பம் இங்கே தெரியும்': 'Signature preview appears here',
        'ஆவணத்தில் கையொப்பம் இடு': 'Place Signature on Document',
        'ஆவணம் அப்லோட் (PDF / JPG / PNG)': 'Upload Document (PDF / JPG / PNG)',
        'கிளிக் அல்லது இழுத்துப் போடவும்': 'Click or drag & drop file',
        'அளவு': 'Size',
        'அனைத்துப் பக்கமும்': 'All Pages',
        '+ கையொப்பம்': '+ Signature',
        'கையொப்பத்தை இழுத்து சரியான இடத்தில் வைக்கவும்': 'Drag signature to the exact position on the page',
        'அசல் தரம்': 'Original Quality',
        'JPG பதிவிறக்கு': 'Download JPG',
        'PDF பதிவிறக்கு': 'Download PDF',
        'பெயரை டைப் செய்க (எ.கா: Kumaran K)': 'Type your name (e.g. Kumaran K)',
        'நீல மை': 'Blue Ink',
        'கருப்பு மை': 'Black Ink',
        'பச்சை மை': 'Green Ink',

        // Tool 5: Front+Back Merge & PVC Auto-Cut
        'Auto PVC கட்': 'Auto PVC Cut',
        '1. முன் பக்கம்': '1. Front Side',
        'முன் பக்கம் அப்லோட்': 'Upload Front Side',
        '2. பின் பக்கம்': '2. Back Side',
        'பின் பக்கம் அப்லோட்': 'Upload Back Side',
        '↔️ பக்கவாட்டில்': 'Side by Side',
        '↕️ மேல் + கீழ்': 'Top + Bottom',
        '🪪 PVC / A4 கார்டு பிரிண்ட்': 'PVC / A4 Card Print',
        '🖼️ JPG பதிவிறக்கு': 'Download JPG',
        '📥 PDF பதிவிறக்கு': 'Download PDF',
        'கிளிப்போர்டிலிருந்து ஒட்டு (Paste)': 'Paste from Clipboard',
        'முன் ↔ பின் மாற்று': 'Swap Front ↔ Back',
        'அனைத்தையும் அழி': 'Clear All',

        // Tool 6: PDF Merge & Unlock
        '📎 பல PDF இணைப்பி (PDF Merge)': 'Merge Multiple PDFs',
        '🔓 e-Aadhaar / PDF பாஸ்வேர்ட் நீக்கி (Unlock)': 'Unlock e-Aadhaar / PDF Password',
        'பல PDF கோப்புகளை இங்கே சேர்க்கவும் (2 முதல் 20 PDF)': 'Add multiple PDF files here (2 to 20 PDFs)',
        'கிளிக் செய்யவும் அல்லது PDF கோப்புகளை இழுத்துப் போடவும் — 100% ஆஃப்லைன்!': 'Click or drag & drop PDF files — 100% Offline',
        'இணைக்க 2 அல்லது அதற்கு மேற்பட்ட PDF-களைத் தேர்ந்தெடுக்கவும்': 'Select 2 or more PDFs to merge',
        '📥 அனைத்து PDF-களையும் இணைத்துப் பதிவிறக்கு': 'Merge & Download PDF',
        '🗑️ அழி': 'Clear',
        'பாஸ்வேர்ட் உள்ள e-Aadhaar / PAN / Bank PDF அப்லோட்': 'Upload Password-Protected e-Aadhaar / PAN / Bank PDF',
        '100% உங்கள் கணினியிலேயே ஆஃப்லைனில் Unlock ஆகும் (பாஸ்வேர்ட் எங்கும் அனுப்பப்படாது)': '100% offline unlock on your PC (password never leaves your device)',
        '🔑 PDF பாஸ்வேர்ட் உள்ளிடவும்:': 'Enter PDF Password:',
        '🔓 Unlock & பதிவிறக்கு': 'Unlock & Download',
        'e-Aadhaar குறிப்பு:': 'e-Aadhaar Tip:',
        'பெயரின் முதல் 4 எழுத்துகள் (CAPITAL) + பிறந்த வருடம் (உதா:': 'First 4 letters of name (CAPITAL) + Birth Year (e.g.',
        'எ.கா: KUMR1993 (e-Aadhaar: முதல் 4 பெரிய எழுத்து + பிறந்த வருடம்)': 'e.g. KUMR1993 (First 4 letters + Birth Year)',

        // Tool 7: Digital Sign Validator
        'டிஜிட்டல் சைன் வேலிடேட்டர் (Green Tick ✅)': 'Digital Sign Validator (Green Tick)',
        'உண்மையான அரசு டிஜிட்டல் கையொப்பம் (PKCS#7 / SHA-256) உள்ள PDF-களை மட்டும் 100% ஆஃப்லைனில் சரிபார்த்து பச்சை டிக் (Signature valid) பதிக்கும்.': 'Verifies genuine government PKCS#7 digital signatures 100% offline and stamps the Green Tick.',
        'புதியது': 'NEW',
        'அரசு சான்றிதழ் PDF-ஐ இங்கே அப்லோட் செய்க (அல்லது இழுத்துப் போடவும்)': 'Upload Govt Certificate PDF here (or drag & drop)',
        'பிறப்பு/இறப்புச் சான்றிதழ், e-Aadhaar, வருமானம்/சாதி சான்றிதழ், பட்டா PDF-ஐ இங்கே போடவும்': 'Supports Birth/Death Cert, e-Aadhaar, Income/Caste Cert, Patta PDF',
        '👁️ சரிபார்க்கப்பட்ட Green Tick PDF மாதிரித் தோற்றம் (Preview)': 'Verified Green Tick PDF Preview',
        '📍 பச்சை டிக் இடத்தை மாற்று (Reposition)': 'Reposition Green Tick',
        '🖱️ கீழே உள்ள சான்றிதழில் பச்சை டிக் வர வேண்டிய இடத்தில் ஒருமுறை கிளிக் செய்யவும்!': 'Click anywhere on the certificate below to place the Green Tick',

        // QR Drop & Print Studio common strings
        'கடை QR Drop': 'Shop QR Drop',
        'போனில் இருந்து நேரடிப் பதிவேற்றம்': 'Phone-to-PC Instant File Drop',
        'நேரடிப் பிரிண்ட்': 'Direct Print',
        'கடை QR போஸ்டர் பிரிண்ட்': 'Print Shop QR Poster',
        'QR கோப்புப் பெட்டி': 'QR Drop Inbox',
        'வந்த கோப்புகள்': 'Received Files',
        'கோப்புகள் எதுவும் இல்லை': 'No files received yet'
    };

    // Native Regional Dictionaries (Core Nav + 7 Tools + Customer Desk + Billing; English fallback for rest)
    const HI = {
        'டூல்ஸ்': 'टूल्स',
        'அரசு சேவை': 'सरकारी सेवा',
        'வாடிக்கையாளர்': 'ग्राहक',
        'உள்நுழைக': 'साइन इन',
        'வெளியேறு (Logout)': 'लॉगआउट',
        'சுயவிவரம் / மையம் பெயர்': 'प्रोफ़ाइल / केंद्र का नाम',
        'கருத்து அனுப்பு (Feedback)': 'फ़ीडबैक भेजें',
        'ஆப்பைப் பகிர்க (Share Link)': 'ऐप शेयर करें',
        'வாடிக்கையாளர் மேலாண்மை (Customer Desk)': 'ग्राहक और बिलिंग डेस्क',
        'விண்ணப்பங்கள், சேவைகள் மற்றும் தினசரி கணக்கு': 'आवेदन, सेवाएं और दैनिक खाता',
        'புது வாடிக்கையாளர்': 'नया ग्राहक',
        '+ புது வாடிக்கையாளர்': '+ नया ग्राहक',
        'புதிய வாடிக்கையாளர் & பில்': 'नया ग्राहक और बिल',
        'பட்டியல்': 'सूची',
        'அட்டை': 'कार्ड',
        'அனைத்தையும் நீக்கு': 'सभी हटाएं',
        'அனைத்தும்': 'सभी',
        'சேமிக்கப்பட்டது': 'ड्राफ्ट',
        'சமர்ப்பிக்கப்பட்டது': 'सबमिट',
        'முடிந்தது': 'पूर्ण',
        'நிலுவையில்': 'लंबित',
        'மையக் கணக்கு': 'दैनिक खाता',
        'இன்று': 'आज',
        'இந்த மாதம்': 'इस महीने',
        'மொத்தம்': 'कुल',
        'சேவை கட்டணங்கள்': 'सेवा शुल्क',
        'விண்ணப்பங்கள்': 'कार्य',
        'வாங்கிய கட்டணம்': 'प्राप्त राशि',
        'அரசு / செலவு': 'खर्च / शुल्क',
        'நிகர வருமானம்': 'शुद्ध लाभ',
        'வாடிக்கையாளர் பெயர்': 'ग्राहक का नाम',
        'மொபைல் எண் (விருப்பம்)': 'मोबाइल नंबर (वैकल्पिक)',
        'சேவை': 'सेवा',
        'வாங்கிய கட்டணம் (₹)': 'प्राप्त राशि (₹)',
        'செலவு (₹)': 'खर्च (₹)',
        'சேமி': 'सेव करें',
        'மூடு': 'बंद करें',
        'மாற்று': 'बदलें',
        'நீக்கு': 'हटाएं',
        '1. PDF சுருக்கி & பிரிப்பான்': '1. PDF कंप्रेस और स्प्लिट',
        '2. PDF ⇄ படங்கள்': '2. PDF ⇄ इमेज',
        '3. போட்டோ கிராப்': '3. पासपोर्ट फोटो',
        '4. டிஜிட்டல் கையொப்பம்': '4. डिजिटल हस्ताक्षर',
        '5. முன்+பின் / PVC': '5. फ्रंट+बैक / PVC',
        '5. PVC / முன்+பின்': '5. फ्रंट+बैक / PVC',
        '5. முன்+பின் மெர்ஜ்': '5. PVC / फ्रंट+बैक',
        'PVC கார்டு கட் (PDF)': 'PVC कार्ड कट (PDF)',
        'முன் + பின் படங்கள்': 'आगे + पीछे फोटो',
        'கட் சரிசெய்': 'कट सुधारें',
        '6. PDF இணை / Unlock': '6. PDF मर्ज / अनलॉक',
        '7. சைன் வேலிடேட்டர்': '7. साइन वैलिडेटर',
        'PDF கோப்பை அப்லோட் செய்க': 'PDF फ़ाइल अपलोड करें',
        'புகைப்படம் அப்லோட் செய்க': 'फोटो अपलोड करें',
        'பின்னணி': 'बैकग्राउंड',
        'வரைக': 'ड्रॉ करें',
        'டைப்': 'टाइप करें',
        'போட்டோ': 'फोटो',
        'முன்னோட்டம்': 'प्रीव्यू',
        'ஆவணத்தில் கையொப்பம் இடு': 'दस्तावेज़ पर हस्ताक्षर करें',
        'Auto PVC கட்': 'Auto PVC कट',
        '1. முன் பக்கம்': '1. आगे का भाग',
        '2. பின் பக்கம்': '2. पीछे का भाग',
        '🪪 PVC / A4 கார்டு பிரிண்ட்': 'PVC / A4 कार्ड प्रिंट',
        'JPG பதிவிறக்கு': 'JPG डाउनलोड',
        'PDF பதிவிறக்கு': 'PDF डाउनलोड',
        '🖼️ JPG பதிவிறக்கு': 'JPG डाउनलोड',
        '📥 PDF பதிவிறக்கு': 'PDF डाउनलोड',
        'கடை QR Drop': 'शॉप QR Drop',
        'ரசீது பிரிண்ட்': 'रसीद प्रिंट'
    };

    const ML = {
        'டூல்ஸ்': 'ടൂളുകൾ',
        'அரசு சேவை': 'സർക്കാർ സേവനം',
        'வாடிக்கையாளர்': 'ഉപഭോക്താക്കൾ',
        'உள்நுழைக': 'സൈൻ ഇൻ',
        'வெளியேறு (Logout)': 'ലോഗൗട്ട്',
        'சுயவிவரம் / மையம் பெயர்': 'പ്രൊഫൈൽ / കേന്ദ്രത്തിന്റെ പേര്',
        'கருத்து அனுப்பு (Feedback)': 'അഭിപ്രായം അയക്കുക',
        'ஆப்பைப் பகிர்க (Share Link)': 'ആപ്പ് ഷെയർ ചെയ്യുക',
        'வாடிக்கையாளர் மேலாண்மை (Customer Desk)': 'ഉപഭോക്താക്കളും ബില്ലിംഗും',
        'விண்ணப்பங்கள், சேவைகள் மற்றும் தினசரி கணக்கு': 'അപേക്ഷകൾ, സേവനങ്ങൾ, പ്രതിദിന കണക്ക്',
        'புது வாடிக்கையாளர்': 'പുതിയ ഉപഭോക്താവ്',
        '+ புது வாடிக்கையாளர்': '+ പുതിയ ഉപഭോക്താവ്',
        'புதிய வாடிக்கையாளர் & பில்': 'പുതിയ ഉപഭോക്താവും ബില്ലും',
        'பட்டியல்': 'പട്ടിക',
        'அட்டை': 'കാർഡ്',
        'அனைத்தையும் நீக்கு': 'എല്ലാം നീക്കുക',
        'அனைத்தும்': 'എല്ലാം',
        'சேமிக்கப்பட்டது': 'ഡ്രാഫ്റ്റ്',
        'சமர்ப்பிக்கப்பட்டது': 'സമർപ്പിച്ചു',
        'முடிந்தது': 'പൂർത്തിയായി',
        'நிலுவையில்': 'ബാക്കിയുള്ളത്',
        'மையக் கணக்கு': 'ദൈനംദിന കണക്ക്',
        'இன்று': 'ഇന്ന്',
        'இந்த மாதம்': 'ഈ മാസം',
        'மொத்தம்': 'ആകെ',
        'சேவை கட்டணங்கள்': 'സേവന നിരക്കുകൾ',
        'விண்ணப்பங்கள்': 'ജോലികൾ',
        'வாங்கிய கட்டணம்': 'ലഭിച്ച തുക',
        'அரசு / செலவு': 'ചെലവ്',
        'நிகர வருமானம்': 'ലാഭം',
        'வாடிக்கையாளர் பெயர்': 'ഉപഭോക്താവിന്റെ പേര്',
        'மொபைல் எண் (விருப்பம்)': 'മൊബൈൽ നമ്പർ (ഐച്ഛികം)',
        'சேவை': 'സേവനം',
        'வாங்கிய கட்டணம் (₹)': 'ലഭിച്ച തുക (₹)',
        'செலவு (₹)': 'ചെലവ് (₹)',
        'சேமி': 'സേവ്',
        'மூடு': 'അടയ്ക്കുക',
        'மாற்று': 'മാറ്റുക',
        'நீக்கு': 'നീക്കുക',
        '1. PDF சுருக்கி & பிரிப்பான்': '1. PDF കംപ്രസ് & സ്പ്ലിറ്റ്',
        '2. PDF ⇄ படங்கள்': '2. PDF ⇄ ചിത്രങ്ങൾ',
        '3. போட்டோ கிராப்': '3. പാസ്പോർട്ട് ഫോട്ടോ',
        '4. டிஜிட்டல் கையொப்பம்': '4. ഡിജിറ്റൽ ഒപ്പ്',
        '5. முன்+பின் / PVC': '5. ഫ്രണ്ട്+ബാക്ക് / PVC',
        '5. PVC / முன்+பின்': '5. ഫ്രണ്ട്+ബാക്ക് / PVC',
        '5. முன்+பின் மெர்ஜ்': '5. PVC / ഫ്രണ്ട്+ബാക്ക്',
        'PVC கார்டு கட் (PDF)': 'PVC കാർഡ് കട്ട് (PDF)',
        'முன் + பின் படங்கள்': 'മുൻ + പിൻ ഫോട്ടോകൾ',
        'கட் சரிசெய்': 'കട്ട് ശരിയാക്കുക',
        '6. PDF இணை / Unlock': '6. PDF മെർജ് / അൺലോക്ക്',
        '7. சைன் வேலிடேட்டர்': '7. സൈൻ വാലിഡേറ്റർ',
        'PDF கோப்பை அப்லோட் செய்க': 'PDF ഫയൽ അപ്‌ലോഡ് ചെയ്യുക',
        'புகைப்படம் அப்லோட் செய்க': 'ഫോട്ടോ അപ്‌ലോഡ് ചെയ്യുക',
        'பின்னணி': 'പശ്ചാത്തലം',
        'வரைக': 'വരയ്ക്കുക',
        'டைப்': 'ടൈപ്പ്',
        'போட்டோ': 'ഫോട്ടോ',
        'முன்னோட்டம்': 'പ്രിവ്യൂ',
        'ஆவணத்தில் கையொப்பம் இடு': 'രേഖയിൽ ഒപ്പിടുക',
        'Auto PVC கட்': 'Auto PVC കട്ട്',
        '1. முன் பக்கம்': '1. മുൻവശം',
        '2. பின் பக்கம்': '2. പിൻവശം',
        '🪪 PVC / A4 கார்டு பிரிண்ட்': 'PVC / A4 കാർഡ് പ്രിന്റ്',
        'JPG பதிவிறக்கு': 'JPG ഡൗൺലോഡ്',
        'PDF பதிவிறக்கு': 'PDF ഡൗൺലോഡ്',
        '🖼️ JPG பதிவிறக்கு': 'JPG ഡൗൺലോഡ്',
        '📥 PDF பதிவிறக்கு': 'PDF ഡൗൺലോഡ്',
        'கடை QR Drop': 'ഷോപ്പ് QR Drop',
        'ரசீது பிரிண்ட்': 'രസീത് പ്രിന്റ്'
    };

    const TE = {
        'டூல்ஸ்': 'టూల్స్',
        'அரசு சேவை': 'ప్రభుత్వ సేవ',
        'வாடிக்கையாளர்': 'కస్టమర్లు',
        'உள்நுழைக': 'సైన్ ఇన్',
        'வெளியேறு (Logout)': 'లాగౌట్',
        'சுயவிவரம் / மையம் பெயர்': 'ప్రొఫైల్ / సెంటర్ పేరు',
        'கருத்து அனுப்பு (Feedback)': 'ఫీడ్‌బ్యాక్ పంపండి',
        'ஆப்பைப் பகிர்க (Share Link)': 'యాప్ షేర్ చేయండి',
        'வாடிக்கையாளர் மேலாண்மை (Customer Desk)': 'కస్టమర్ & బిల్లింగ్ డెస్క్',
        'விண்ணப்பங்கள், சேவைகள் மற்றும் தினசரி கணக்கு': 'దరఖాస్తులు, సేవలు & రోజువారీ లెక్కలు',
        'புது வாடிக்கையாளர்': 'కొత్త కస్టమర్',
        '+ புது வாடிக்கையாளர்': '+ కొత్త కస్టమర్',
        'புதிய வாடிக்கையாளர் & பில்': 'కొత్త కస్టమర్ & బిల్',
        'பட்டியல்': 'జాబితా',
        'அட்டை': 'కార్డ్స్',
        'அனைத்தையும் நீக்கு': 'అన్నీ తొలగించు',
        'அனைத்தும்': 'అన్నీ',
        'சேமிக்கப்பட்டது': 'డ్రాఫ్ట్',
        'சமர்ப்பிக்கப்பட்டது': 'సమర్పించారు',
        'முடிந்தது': 'పూర్తయింది',
        'நிலுவையில்': 'పెండింగ్',
        'மையக் கணக்கு': 'రోజువారీ ఖాతా',
        'இன்று': 'ఈరోజు',
        'இந்த மாதம்': 'ఈ నెల',
        'மொத்தம்': 'మొత్తం',
        'சேவை கட்டணங்கள்': 'సేవా ఛార్జీలు',
        'விண்ணப்பங்கள்': 'పనులు',
        'வாங்கிய கட்டணம்': 'వసూలు',
        'அரசு / செலவு': 'ఖర్చు',
        'நிகர வருமானம்': 'నికర లాభం',
        'வாடிக்கையாளர் பெயர்': 'కస్టమర్ పేరు',
        'மொபைல் எண் (விருப்பம்)': 'మొబైల్ నంబర్ (ఐచ్ఛికం)',
        'சேவை': 'సేవ',
        'வாங்கிய கட்டணம் (₹)': 'వసూలు చేసిన మొత్తం (₹)',
        'செலவு (₹)': 'ఖర్చు (₹)',
        'சேமி': 'సేవ్',
        'மூடு': 'మూసివేయి',
        'மாற்று': 'మార్చు',
        'நீக்கு': 'తొలగించు',
        '1. PDF சுருக்கி & பிரிப்பான்': '1. PDF కంప్రెస్ & స్ప్లిట్',
        '2. PDF ⇄ படங்கள்': '2. PDF ⇄ ఫోటోలు',
        '3. போட்டோ கிராப்': '3. పాస్‌పోర్ట్ ఫోటో',
        '4. டிஜிட்டல் கையொப்பம்': '4. డిజిటల్ సంతకం',
        '5. முன்+பின் / PVC': '5. ఫ్రంట్+బ్యాక్ / PVC',
        '5. PVC / முன்+பின்': '5. ఫ్రంట్+బ్యాక్ / PVC',
        '5. முன்+பின் மெர்ஜ்': '5. PVC / ఫ్రంట్+బ్యాక్',
        'PVC கார்டு கட் (PDF)': 'PVC కార్డ్ కట్ (PDF)',
        'முன் + பின் படங்கள்': 'ముందు + వెనుక ఫోటోలు',
        'கட் சரிசெய்': 'కట్ సరిచేయి',
        '6. PDF இணை / Unlock': '6. PDF మెర్జ్ / అన్‌లాక్',
        '7. சைன் வேலிடேட்டர்': '7. సైన్ వాలిడేటర్',
        'PDF கோப்பை அப்லோட் செய்க': 'PDF ఫైల్ అప్‌లోడ్ చేయండి',
        'புகைப்படம் அப்லோட் செய்க': 'ఫోటో అప్‌లోడ్ చేయండి',
        'பின்னணி': 'బ్యాక్‌గ్రౌండ్',
        'வரைக': 'గీయండి',
        'டைப்': 'టైప్',
        'போட்டோ': 'ఫోటో',
        'முன்னோட்டம்': 'ప్రివ్యూ',
        'ஆவணத்தில் கையொப்பம் இடு': 'డాక్యుమెంట్ పై సంతకం చేయండి',
        'Auto PVC கட்': 'Auto PVC కట్',
        '1. முன் பக்கம்': '1. ముందు వైపు',
        '2. பின் பக்கம்': '2. వెనుక వైపు',
        '🪪 PVC / A4 கார்டு பிரிண்ட்': 'PVC / A4 కార్డ్ ప్రింట్',
        'JPG பதிவிறக்கு': 'JPG డౌన్‌లోడ్',
        'PDF பதிவிறக்கு': 'PDF డౌన్‌లోడ్',
        '🖼️ JPG பதிவிறக்கு': 'JPG డౌన్‌లోడ్',
        '📥 PDF பதிவிறக்கு': 'PDF డౌన్‌లోడ్',
        'கடை QR Drop': 'షాప్ QR Drop',
        'ரசீது பிரிண்ட்': 'రసీదు ప్రింట్'
    };

    const KN = {
        'டூல்ஸ்': 'ಟೂಲ್ಸ್',
        'அரசு சேவை': 'ಸರ್ಕಾರಿ ಸೇವೆ',
        'வாடிக்கையாளர்': 'ಗ್ರಾಹಕರು',
        'உள்நுழைக': 'ಸೈನ್ ಇನ್',
        'வெளியேறு (Logout)': 'ಲಾಗ್ ಔಟ್',
        'சுயவிவரம் / மையம் பெயர்': 'ಪ್ರೊಫೈಲ್ / ಕೇಂದ್ರದ ಹೆಸರು',
        'கருத்து அனுப்பு (Feedback)': 'ಪ್ರತಿಕ್ರಿಯೆ ಕಳುಹಿಸಿ',
        'ஆப்பைப் பகிர்க (Share Link)': 'ಆ್ಯಪ್ ಶೇರ್ ಮಾಡಿ',
        'வாடிக்கையாளர் மேலாண்மை (Customer Desk)': 'ಗ್ರಾಹಕ ಮತ್ತು ಬಿಲ್ಲಿಂಗ್ ಡೆಸ್ಕ್',
        'விண்ணப்பங்கள், சேவைகள் மற்றும் தினசரி கணக்கு': 'ಅರ್ಜಿಗಳು, ಸೇವೆಗಳು ಮತ್ತು ದೈನಂದಿನ ಲೆಕ್ಕ',
        'புது வாடிக்கையாளர்': 'ಹೊಸ ಗ್ರಾಹಕ',
        '+ புது வாடிக்கையாளர்': '+ ಹೊಸ ಗ್ರಾಹಕ',
        'புதிய வாடிக்கையாளர் & பில்': 'ಹೊಸ ಗ್ರಾಹಕ ಮತ್ತು ಬಿಲ್',
        'பட்டியல்': 'ಪಟ್ಟಿ',
        'அட்டை': 'ಕಾರ್ಡ್',
        'அனைத்தையும் நீக்கு': 'ಎಲ್ಲಾ ಅಳಿಸಿ',
        'அனைத்தும்': 'ಎಲ್ಲಾ',
        'சேமிக்கப்பட்டது': 'ಡ್ರಾಫ್ಟ್',
        'சமர்ப்பிக்கப்பட்டது': 'ಸಲ್ಲಿಸಲಾಗಿದೆ',
        'முடிந்தது': 'ಪೂರ್ಣಗೊಂಡಿದೆ',
        'நிலுவையில்': 'ಬಾಕಿ ಇದೆ',
        'மையக் கணக்கு': 'ದೈನಂದಿನ ಲೆಕ್ಕ',
        'இன்று': 'ಇಂದು',
        'இந்த மாதம்': 'ಈ ತಿಂಗಳು',
        'மொத்தம்': 'ಒಟ್ಟು',
        'சேவை கட்டணங்கள்': 'ಸೇವಾ ದರಗಳು',
        'விண்ணப்பங்கள்': 'ಕೆಲಸಗಳು',
        'வாங்கிய கட்டணம்': 'ಸಂಗ್ರಹ',
        'அரசு / செலவு': 'ವೆಚ್ಚ',
        'நிகர வருமானம்': 'ನಿವ್ವಳ ಲಾಭ',
        'வாடிக்கையாளர் பெயர்': 'ಗ್ರಾಹಕರ ಹೆಸರು',
        'மொபைல் எண் (விருப்பம்)': 'ಮೊಬೈಲ್ ಸಂಖ್ಯೆ (ಐಚ್ಛಿಕ)',
        'சேவை': 'ಸೇವೆ',
        'வாங்கிய கட்டணம் (₹)': 'ಪಡೆದ ಮೊತ್ತ (₹)',
        'செலவு (₹)': 'ವೆಚ್ಚ (₹)',
        'சேமி': 'ಉಳಿಸಿ',
        'மூடு': 'ಮುಚ್ಚಿ',
        'மாற்று': 'ಬದಲಿಸಿ',
        'நீக்கு': 'ತೆಗೆದುಹಾಕಿ',
        '1. PDF சுருக்கி & பிரிப்பான்': '1. PDF ಕಂಪ್ರೆಸ್ & ಸ್ಪ್ಲಿಟ್',
        '2. PDF ⇄ படங்கள்': '2. PDF ⇄ ಚಿತ್ರಗಳು',
        '3. போட்டோ கிராப்': '3. ಪಾಸ್‌ಪೋರ್ಟ್ ಫೋಟೋ',
        '4. டிஜிட்டல் கையொப்பம்': '4. ಡಿಜಿಟಲ್ ಸಹಿ',
        '5. முன்+பின் / PVC': '5. ಫ್ರಂಟ್+ಬ್ಯಾಕ್ / PVC',
        '5. PVC / முன்+பின்': '5. ಫ್ರಂಟ್+ಬ್ಯಾಕ್ / PVC',
        '5. முன்+பின் மெர்ஜ்': '5. PVC / ಫ್ರಂಟ್+ಬ್ಯಾಕ್',
        'PVC கார்டு கட் (PDF)': 'PVC ಕಾರ್ಡ್ ಕಟ್ (PDF)',
        'முன் + பின் படங்கள்': 'ಮುಂಭಾಗ + ಹಿಂಭಾಗ ಫೋಟೋ',
        'கட் சரிசெய்': 'ಕಟ್ ಸರಿಪಡಿಸಿ',
        '6. PDF இணை / Unlock': '6. PDF ಮರ್ಜ್ / ಅನ್‌ಲಾಕ್',
        '7. சைன் வேலிடேட்டர்': '7. ಸೈನ್ ವ್ಯಾಲಿಡೇಟರ್',
        'PDF கோப்பை அப்லோட் செய்க': 'PDF ಫೈಲ್ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
        'புகைப்படம் அப்லோட் செய்க': 'ಫೋಟೋ ಅಪ್‌ಲೋಡ್ ಮಾಡಿ',
        'பின்னணி': 'ಹಿನ್ನೆಲೆ',
        'வரைக': 'ಬರೆಯಿರಿ',
        'டைப்': 'ಟೈಪ್',
        'போட்டோ': 'ಫೋಟೋ',
        'முன்னோட்டம்': 'ಪೂರ್ವವೀಕ್ಷಣೆ',
        'ஆவணத்தில் கையொப்பம் இடு': 'ದಾಖಲೆಯಲ್ಲಿ ಸಹಿ ಹಾಕಿ',
        'Auto PVC கட்': 'Auto PVC ಕಟ್',
        '1. முன் பக்கம்': '1. ಮುಂಭಾಗ',
        '2. பின் பக்கம்': '2. ಹಿಂಭಾಗ',
        '🪪 PVC / A4 கார்டு பிரிண்ட்': 'PVC / A4 ಕಾರ್ಡ್ ಪ್ರಿಂಟ್',
        'JPG பதிவிறக்கு': 'JPG ಡೌನ್‌ಲೋಡ್',
        'PDF பதிவிறக்கு': 'PDF ಡೌನ್‌ಲೋಡ್',
        '🖼️ JPG பதிவிறக்கு': 'JPG ಡೌನ್‌ಲೋಡ್',
        '📥 PDF பதிவிறக்கு': 'PDF ಡೌನ್‌ಲೋಡ್',
        'கடை QR Drop': 'ಶಾಪ್ QR Drop',
        'ரசீது பிரிண்ட்': 'ರಸೀದಿ ಪ್ರಿಂಟ್'
    };

    const DICTIONARIES = { en: EN, hi: HI, ml: ML, te: TE, kn: KN };

    // Dynamic substring replacements for strings containing numbers/filenames
    const DYNAMIC_PREFIXES = [
        ['விண்ணப்பங்கள் (இன்று)', { en: 'Jobs (Today)', hi: 'कार्य (आज)', ml: 'ജോലികൾ (ഇന്ന്)', te: 'పనులు (ఈరోజు)', kn: 'ಕೆಲಸಗಳು (ಇಂದು)' }],
        ['விண்ணப்பங்கள் (இந்த மாதம்)', { en: 'Jobs (This Month)', hi: 'कार्य (इस महीने)', ml: 'ജോലികൾ (ഈ മാസം)', te: 'పనులు (ఈ నెల)', kn: 'ಕೆಲಸಗಳು (ಈ ತಿಂಗಳು)' }],
        ['விண்ணப்பங்கள் (மொத்தம்)', { en: 'Jobs (Total)', hi: 'कार्य (कुल)', ml: 'ജോലികൾ (ആകെ)', te: 'పనులు (మొత్తం)', kn: 'ಕೆಲಸಗಳು (ಒಟ್ಟು)' }],
        ['அனைத்தும் (', { en: 'All (', hi: 'सभी (', ml: 'എല്ലാം (', te: 'అన్నీ (', kn: 'ಎಲ್ಲಾ (' }],
        ['சேமிக்கப்பட்டது (', { en: 'Drafts (', hi: 'ड्राफ्ट (', ml: 'ഡ്രാഫ്റ്റ് (', te: 'డ్రాఫ్ట్ (', kn: 'ಡ್ರಾಫ್ಟ್ (' }],
        ['சமர்ப்பிக்கப்பட்டது (', { en: 'Submitted (', hi: 'सबमिट (', ml: 'സമർപ്പിച്ചു (', te: 'సమర్పించారు (', kn: 'ಸಲ್ಲಿಸಲಾಗಿದೆ (' }],
        ['முடிந்தது (', { en: 'Completed (', hi: 'पूर्ण (', ml: 'പൂർത്തിയായി (', te: 'పూర్తయింది (', kn: 'ಪೂರ್ಣಗೊಂಡಿದೆ (' }],
        ['படங்கள்', { en: 'Images', hi: 'इमेज', ml: 'ചിത്രങ്ങൾ', te: 'ఫోటోలు', kn: 'ಚಿತ್ರಗಳು' }],
        ['நபர்', { en: 'Member', hi: 'सदस्य', ml: 'അംഗം', te: 'సభ్యుడు', kn: 'ಸದಸ್ಯ' }],
        ['பக்கங்கள்', { en: 'Pages', hi: 'पेज', ml: 'പേജുകൾ', te: 'పేజీలు', kn: 'ಪುಟಗಳು' }],
        ['கார்டுகள்', { en: 'Cards', hi: 'कार्ड', ml: 'കാർഡുകൾ', te: 'కార్డులు', kn: 'ಕಾರ್ಡ್‌ಗಳು' }],
        ['பிரிண்ட்', { en: 'Print', hi: 'प्रिंट', ml: 'പ്രിന്റ്', te: 'ప్రింట్', kn: 'ಪ್ರಿಂಟ್' }],
        ['பதிவிறக்கு', { en: 'Download', hi: 'डाउनलोड', ml: 'ഡൗൺലോഡ്', te: 'డౌన్‌లోడ్', kn: 'ಡೌನ್‌ಲೋಡ್' }],
        ['அப்லோட்', { en: 'Upload', hi: 'अपलोड', ml: 'അപ്‌ലോഡ്', te: 'అప్‌లోడ్', kn: 'ಅಪ್‌ಲೋಡ್' }]
    ];

    const origTextMap = new WeakMap();
    const origAttrMap = new WeakMap();
    let currentLang = 'ta';
    let isApplying = false;
    let scheduledRaf = null;

    function getSavedLang() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw && SUPPORTED_LANGS[raw]) return raw;
        } catch (_) {}
        return 'ta';
    }

    function translateText(rawTamil, lang) {
        if (!rawTamil || lang === 'ta') return rawTamil;
        const trimmed = rawTamil.replace(/\s+/g, ' ').trim();
        if (!trimmed || !/[\u0B80-\u0BFF]/.test(trimmed)) return rawTamil;

        const leadSpace = /^\s/.test(rawTamil) ? ' ' : '';
        const trailSpace = /\s$/.test(rawTamil) ? ' ' : '';

        const langDict = DICTIONARIES[lang] || {};
        if (langDict[trimmed]) return leadSpace + langDict[trimmed] + trailSpace;
        if (EN[trimmed]) return leadSpace + EN[trimmed] + trailSpace;

        // Try stripped emoji / punctuation exact lookup
        const noLeadSymbol = trimmed.replace(/^[^\u0B80-\u0BFFa-zA-Z0-9+]+/, '').trim();
        if (noLeadSymbol && noLeadSymbol !== trimmed) {
            const prefix = trimmed.slice(0, trimmed.indexOf(noLeadSymbol));
            if (langDict[noLeadSymbol]) return leadSpace + prefix + langDict[noLeadSymbol] + trailSpace;
            if (EN[noLeadSymbol]) return leadSpace + prefix + EN[noLeadSymbol] + trailSpace;
        }

        // Dynamic phrase replacement
        let out = trimmed;
        for (const [src, map] of DYNAMIC_PREFIXES) {
            if (out.includes(src)) {
                const rep = map[lang] || map.en;
                if (rep) out = out.split(src).join(rep);
            }
        }
        return out !== trimmed ? (leadSpace + out + trailSpace) : rawTamil;
    }

    function shouldSkipElement(el) {
        if (!el || el.nodeType !== 1) return false;
        const tag = el.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'NOSCRIPT' || tag === 'CODE' || tag === 'TEXTAREA') return true;
        if (el.getAttribute && el.getAttribute('data-no-i18n') === '1') return true;
        return false;
    }

    function translateSubtree(rootEl, lang) {
        if (!rootEl) return;
        const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                const parent = node.parentElement;
                if (!parent) return NodeFilter.FILTER_REJECT;
                let cur = parent;
                while (cur && cur !== document.body) {
                    if (shouldSkipElement(cur)) return NodeFilter.FILTER_REJECT;
                    cur = cur.parentElement;
                }
                return NodeFilter.FILTER_ACCEPT;
            }
        });

        let node;
        while ((node = walker.nextNode())) {
            const curVal = node.nodeValue || '';
            if (!origTextMap.has(node)) {
                if (!/[\u0B80-\u0BFF]/.test(curVal)) continue;
                origTextMap.set(node, curVal);
            }
            const orig = origTextMap.get(node);
            const target = lang === 'ta' ? orig : translateText(orig, lang);
            if (node.nodeValue !== target) {
                node.nodeValue = target;
            }
        }

        const els = rootEl.querySelectorAll ? rootEl.querySelectorAll('[placeholder],[title],[data-tooltip]') : [];
        els.forEach(el => {
            if (shouldSkipElement(el)) return;
            let saved = origAttrMap.get(el);
            if (!saved) {
                saved = {};
                ['placeholder', 'title', 'data-tooltip'].forEach(attr => {
                    const v = el.getAttribute(attr);
                    if (v && /[\u0B80-\u0BFF]/.test(v)) saved[attr] = v;
                });
                if (Object.keys(saved).length > 0) origAttrMap.set(el, saved);
            }
            if (!saved) return;
            Object.keys(saved).forEach(attr => {
                const target = lang === 'ta' ? saved[attr] : translateText(saved[attr], lang);
                if (el.getAttribute(attr) !== target) el.setAttribute(attr, target);
            });
        });
    }

    function updateHeaderLangUi(lang) {
        const meta = SUPPORTED_LANGS[lang] || SUPPORTED_LANGS.ta;
        const lbl = document.getElementById('headerLangCurrentLabel');
        if (lbl) lbl.textContent = meta.short;
        document.querySelectorAll('.header-lang-opt').forEach(btn => {
            const isActive = btn.getAttribute('data-lang') === lang;
            btn.style.background = isActive ? '#f4f4f5' : 'transparent';
            btn.style.color = isActive ? '#111827' : '#3f3f46';
            btn.style.fontWeight = isActive ? '800' : '600';
            const chk = btn.querySelector('.lang-check-mark');
            if (chk) chk.style.opacity = isActive ? '1' : '0';
        });
    }

    function applyLanguage(lang) {
        const safeLang = SUPPORTED_LANGS[lang] ? lang : 'ta';
        currentLang = safeLang;
        try { localStorage.setItem(STORAGE_KEY, safeLang); } catch (_) {}
        document.documentElement.setAttribute('data-eseva-lang', safeLang);
        updateHeaderLangUi(safeLang);

        isApplying = true;
        try {
            translateSubtree(document.body, safeLang);
        } finally {
            isApplying = false;
        }
    }

    function scheduleRetranslate() {
        if (currentLang === 'ta' || isApplying) return;
        if (scheduledRaf) return;
        scheduledRaf = requestAnimationFrame(() => {
            scheduledRaf = null;
            if (currentLang === 'ta' || isApplying) return;
            isApplying = true;
            try {
                translateSubtree(document.body, currentLang);
            } finally {
                isApplying = false;
            }
        });
    }

    function init() {
        currentLang = getSavedLang();
        updateHeaderLangUi(currentLang);
        if (currentLang !== 'ta') {
            applyLanguage(currentLang);
        }

        if (typeof MutationObserver !== 'undefined' && document.body) {
            const obs = new MutationObserver(() => {
                if (!isApplying && currentLang !== 'ta') scheduleRetranslate();
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }

        document.addEventListener('click', (ev) => {
            const wrap = document.getElementById('headerLangMenuWrap');
            const dd = document.getElementById('headerLangDropdown');
            if (wrap && dd && !wrap.contains(ev.target)) {
                dd.style.display = 'none';
            }
        });
    }

    window.toggleHeaderLangMenu = function (ev) {
        if (ev) ev.stopPropagation();
        if (typeof window.closeHeaderProfileMenu === 'function') window.closeHeaderProfileMenu();
        const dd = document.getElementById('headerLangDropdown');
        if (!dd) return;
        dd.style.display = (dd.style.display === 'flex') ? 'none' : 'flex';
    };

    window.setEsevaUiLanguage = function (langCode) {
        const dd = document.getElementById('headerLangDropdown');
        if (dd) dd.style.display = 'none';
        applyLanguage(langCode);
        if (typeof window.renderOperatorAccountsBar === 'function' && window.allOperatorDrafts) {
            window.renderOperatorAccountsBar(window.allOperatorDrafts);
        }
    };

    window.getEsevaUiLanguage = function () {
        return currentLang;
    };

    window.esevaUiTranslate = function (text) {
        return translateText(text, currentLang);
    };

    window.ESEVA_SUPPORTED_LANGUAGES = SUPPORTED_LANGS;

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();
