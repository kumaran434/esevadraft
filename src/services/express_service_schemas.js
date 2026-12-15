// =========================================================================
// src/services/express_service_schemas.js
//
// PER-SERVICE ISOLATED EXPRESS SMART CHECKLIST SCHEMAS (ALL 14 SERVICES)
// -------------------------------------------------------------------------
// Zero Cross-Service Bleed Guarantee:
//   Each government service defines its OWN isolated document checklist,
//   its OWN non-document extra fields, and its OWN UI panels.
//   Adding future service #15..#100+ requires ONLY adding one schema entry here!
// =========================================================================

const RESIDENCE_TYPES = ['RENT_AGREEMENT', 'RENTAL_AGREEMENT', 'EB_BILL', 'GAS_BOOK', 'PROPERTY_TAX', 'WATER_TAX', 'BANK_PASSBOOK', 'VOTER_ID', 'PASSPORT'];
const AADHAAR_TYPES = ['AADHAAR_FULL', 'AADHAAR_FRONT', 'AADHAAR_BACK'];
const SMART_CARD_TYPES = ['SMART_CARD', 'SMART_CARD_FRONT', 'SMART_CARD_BACK'];

const EXPRESS_SERVICE_SCHEMAS = [
    // =====================================================================
    // TNPDS — 6 RATION CARD SERVICES
    // =====================================================================
    {
        id: 'TNPDS_NEW_CARD',
        subService: 'NEW_CARD',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-id-card',
        titleTam: 'புதிய ரேஷன் கார்டு',
        shortDescTam: 'புதிய மின்னணு குடும்ப அட்டை விண்ணப்பம்',
        showFamilyTable: true,
        showApplicantCard: false,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'குடும்பத் தலைவர் புகைப்படம்', hintTam: 'பாஸ்போர்ட் சைஸ் போட்டோ', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'aadhaarMembers', labelTam: 'குடும்ப ஆதார் அட்டைகள்', hintTam: 'தலைவர் + உறுப்பினர்கள் (அல்லது குழந்தை பிறப்புச் சான்று)', acceptDocTypes: [...AADHAAR_TYPES, 'BIRTH_CERTIFICATE'], required: true, multiple: true },
            { key: 'residenceProof', labelTam: 'குடியிருப்புச் சான்று', hintTam: 'வாடகை ஒப்பந்தம் / EB / கேஸ் புக் / வீட்டு வரி', acceptDocTypes: RESIDENCE_TYPES, required: true }
        ],
        extraFields: []
    },
    {
        id: 'TNPDS_ADD_MEMBER',
        subService: 'ADD_MEMBER',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-user-plus',
        titleTam: 'உறுப்பினர் சேர்க்கை',
        shortDescTam: 'குடும்ப அட்டையில் புதிய உறுப்பினர் சேர்க்க',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: false,
        checklist: [
            { key: 'memberProof', labelTam: 'புதிய உறுப்பினர் ஆதார் / பிறப்புச் சான்று', hintTam: 'பெரியவர்: ஆதார் • குழந்தை: பிறப்புச் சான்று', acceptDocTypes: [...AADHAAR_TYPES, 'BIRTH_CERTIFICATE'], required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு (விருப்பம்)', hintTam: 'கார்டு எண் எடுக்க உதவும்', acceptDocTypes: SMART_CARD_TYPES, required: false }
        ],
        extraFields: [
            { key: 'memberRelationTam', labelTam: 'குடும்பத் தலைவருடனான உறவுமுறை', type: 'select', required: true, options: ['மனைவி', 'கணவர்', 'மகன்', 'மகள்', 'தாய்', 'தந்தை', 'மருமகள்', 'மருமகன்', 'பேரன்', 'பேத்தி', 'சகோதரர்', 'சகோதரி', 'மற்றவை'] },
            { key: 'smartCardNumber', labelTam: 'ஸ்மார்ட் கார்டு எண் (இருந்தால்)', type: 'text', placeholder: 'எ.கா: 332145897210', required: false }
        ]
    },
    {
        id: 'TNPDS_REMOVE_MEMBER',
        subService: 'REMOVE_MEMBER',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-user-minus',
        titleTam: 'உறுப்பினர் நீக்கல்',
        shortDescTam: 'குடும்ப அட்டையிலிருந்து பெயர் நீக்கம்',
        showFamilyTable: false,
        showApplicantCard: false,
        showAddressGrid: false,
        checklist: [
            { key: 'removeProof', labelTam: 'நீக்கல் சான்று (இறப்பு / திருமண / ஆதார்)', hintTam: 'இறப்புச் சான்றிதழ் / திருமணப் பத்திரிகை / ஆதார்', acceptDocTypes: ['DEATH_CERTIFICATE', ...AADHAAR_TYPES, 'DOCUMENT', 'UNKNOWN'], required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு (விருப்பம்)', hintTam: 'உறுப்பினர் பட்டியல் சரிபார்க்க', acceptDocTypes: SMART_CARD_TYPES, required: false }
        ],
        extraFields: [
            { key: 'memberNameTam', labelTam: 'நீக்க வேண்டிய உறுப்பினர் பெயர் (தமிழ்)', type: 'text', placeholder: 'எ.கா: கிருபாகரன்', required: true },
            { key: 'removeReason', labelTam: 'நீக்கத்திற்கான காரணம்', type: 'select', required: true, options: ['இறப்பு (Death)', 'திருமணம் (Marriage)', 'வேறு இடத்திற்கு மாறுதல் (Migration)', 'மற்றவை'] }
        ]
    },
    {
        id: 'TNPDS_CHANGE_ADDRESS',
        subService: 'CHANGE_ADDRESS',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-house-chimney-user',
        titleTam: 'முகவரி மாற்றம்',
        shortDescTam: 'குடும்ப அட்டையில் புதிய முகவரி மாற்ற',
        showFamilyTable: false,
        showApplicantCard: false,
        showAddressGrid: true,
        checklist: [
            { key: 'residenceProof', labelTam: 'புதிய முகவரிச் சான்று', hintTam: 'ஆதார் / வாடகை ஒப்பந்தம் / மின்சார ரசீது / கேஸ் / வீட்டு வரி', acceptDocTypes: [...AADHAAR_TYPES, ...RESIDENCE_TYPES], required: true }
        ],
        extraFields: [
            { key: 'smartCardNumber', labelTam: 'ஸ்மார்ட் கார்டு எண் (விருப்பம்)', type: 'text', placeholder: 'எ.கா: 332145897210', required: false }
        ]
    },
    {
        id: 'TNPDS_CHANGE_HEAD',
        subService: 'CHANGE_HEAD',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-crown',
        titleTam: 'குடும்பத் தலைவர் மாற்றம்',
        shortDescTam: 'புதிய குடும்பத் தலைவர் பெயர் & புகைப்பட மாற்றம்',
        showFamilyTable: false,
        showApplicantCard: false,
        showAddressGrid: false,
        checklist: [
            { key: 'headPhoto', labelTam: 'புதிய தலைவர் பாஸ்போர்ட் போட்டோ', hintTam: 'புதிய குடும்பத் தலைவர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'changeHeadProof', labelTam: 'ஆதார ஆவணம் (இறப்பு / சம்மதக் கடிதம் / ஆதார்)', hintTam: 'பழைய தலைவர் இறப்புச் சான்று அல்லது ஆவணம்', acceptDocTypes: ['DEATH_CERTIFICATE', ...AADHAAR_TYPES, ...SMART_CARD_TYPES, 'DOCUMENT'], required: true }
        ],
        extraFields: [
            { key: 'newHeadNameTam', labelTam: 'புதிய குடும்பத் தலைவர் பெயர் (தமிழ்)', type: 'text', placeholder: 'எ.கா: பூ சுமன்', required: true },
            { key: 'changeHeadReason', labelTam: 'மாற்றத்திற்கான காரணம்', type: 'select', required: true, options: ['குடும்பத் தலைவர் இறப்பு (Death)', 'வயது மூப்பு / உடல்நலக் குறைவு', 'சொந்த விருப்பம் / பிற காரணம்'] }
        ]
    },
    {
        id: 'TNPDS_UPDATE_MOBILE',
        subService: 'UPDATE_MOBILE',
        serviceTam: 'ரேஷன் கார்டு',
        portal: 'TNPDS',
        icon: 'fa-mobile-screen-button',
        titleTam: 'மொபைல் எண் மாற்றம்',
        shortDescTam: 'ரேஷன் கார்டில் கைபேசி எண் புதுப்பிப்பு',
        showFamilyTable: false,
        showApplicantCard: false,
        showAddressGrid: false,
        checklist: [
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு (விருப்பம்)', hintTam: 'கார்டு எண் தானாகப் படிக்க', acceptDocTypes: [...SMART_CARD_TYPES, ...AADHAAR_TYPES], required: false }
        ],
        extraFields: [
            { key: 'smartCardNumber', labelTam: 'ஸ்மார்ட் கார்டு எண்', type: 'text', placeholder: 'எ.கா: 332145897210', required: true },
            { key: 'newMobileNumber', labelTam: 'புதிய 10-இலக்க மொபைல் எண்', type: 'text', placeholder: 'எ.கா: 9876543210', required: true }
        ]
    },

    // =====================================================================
    // TNeGA — 8 REVENUE DEPARTMENT SERVICES
    // =====================================================================
    {
        id: 'TNEGA_CAN_REGISTER',
        subService: 'CAN_REGISTER',
        serviceTam: 'புதிய CAN பதிவு',
        portal: 'TNEGA',
        icon: 'fa-address-card',
        titleTam: 'புதிய CAN பதிவு',
        shortDescTam: 'TNeGA பொது அடையாள எண் (CAN) பதிவு',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'applicantAadhaar', labelTam: 'விண்ணப்பதாரர் ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true }
        ],
        extraFields: [
            { key: 'motherNameTam', labelTam: 'தாயின் பெயர் (தமிழ்)', type: 'text', placeholder: 'எ.கா: தேவகி', required: true },
            { key: 'community', labelTam: 'வகுப்பு (Community)', type: 'select', required: true, options: ['MBC', 'BC', 'BC (Muslim)', 'SC', 'ST', 'OC / General', 'DNC'] },
            { key: 'religion', labelTam: 'மதம் (Religion)', type: 'select', required: true, options: ['Hindu', 'Muslim', 'Christian', 'Others'] },
            { key: 'profession', labelTam: 'தொழில் (Occupation)', type: 'text', placeholder: 'எ.கா: கூலி / விவசாயம் / மாணவர்', required: true }
        ]
    },
    {
        id: 'TNEGA_INCOME',
        subService: 'INCOME',
        serviceTam: 'வருமானச் சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-indian-rupee-sign',
        titleTam: 'வருமானச் சான்றிதழ்',
        shortDescTam: 'REV-103 வருமானச் சான்றிதழ்',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'பாஸ்போர்ட் போட்டோ', hintTam: 'விண்ணப்பதாரர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'incomeProof', labelTam: 'வருமான / சம்பளச் சான்று (விருப்பம்)', hintTam: 'இல்லாவிட்டால் சுய உறுதிமொழி தானாக இணைக்கப்படும்', acceptDocTypes: ['INCOME_CERTIFICATE', 'INCOME_TAX_RETURN', 'DOCUMENT'], required: false }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண் (இல்லாவிட்டால் காலியாக விடவும்)', required: false },
            { key: 'annualIncome', labelTam: 'ஆண்டு வருமானம் (₹)', type: 'text', placeholder: 'எ.கா: 72000', required: true },
            { key: 'profession', labelTam: 'தொழில் (Occupation)', type: 'text', placeholder: 'எ.கா: கூலி / விவசாயம்', required: true }
        ]
    },
    {
        id: 'TNEGA_COMMUNITY',
        subService: 'COMMUNITY',
        serviceTam: 'சாதிச் சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-certificate',
        titleTam: 'சாதிச் சான்றிதழ்',
        shortDescTam: 'REV-101 சாதிச் சான்றிதழ்',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'பாஸ்போர்ட் போட்டோ', hintTam: 'விண்ணப்பதாரர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'communityProof', labelTam: 'குடும்ப சாதிச் சான்று / பள்ளி TC', hintTam: 'தந்தை/தாய் சாதி சான்று அல்லது TC', acceptDocTypes: ['COMMUNITY_CERTIFICATE', 'TRANSFER_CERTIFICATE', 'SCHOOL_TC'], required: true }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false },
            { key: 'community', labelTam: 'வகுப்பு (Community)', type: 'select', required: true, options: ['MBC', 'BC', 'BC (Muslim)', 'SC', 'ST', 'DNC'] },
            { key: 'caste', labelTam: 'சாதிப் பெயர் (Caste)', type: 'text', placeholder: 'எ.கா: Vanniyar / Mudaliar', required: true },
            { key: 'motherNameTam', labelTam: 'தாயின் பெயர் (தமிழ்)', type: 'text', placeholder: 'எ.கா: தேவகி', required: true }
        ]
    },
    {
        id: 'TNEGA_RESIDENCE',
        subService: 'RESIDENCE',
        serviceTam: 'இருப்பிடச் சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-location-dot',
        titleTam: 'இருப்பிட / பூர்வீகச் சான்றிதழ்',
        shortDescTam: 'REV-102 இருப்பிடச் சான்றிதழ்',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'பாஸ்போர்ட் போட்டோ', hintTam: 'விண்ணப்பதாரர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'residenceProof', labelTam: 'இருப்பிட ஆதாரம் (EB / வரி / TC)', hintTam: 'மின்சார ரசீது / வாடகை / பள்ளி TC', acceptDocTypes: [...RESIDENCE_TYPES, 'TRANSFER_CERTIFICATE', 'SCHOOL_TC'], required: false }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false },
            { key: 'residenceYears', labelTam: 'வசிக்கும் ஆண்டுகள்', type: 'text', placeholder: 'எ.கா: 15', required: true }
        ]
    },
    {
        id: 'TNEGA_FIRST_GRADUATE',
        subService: 'FIRST_GRADUATE',
        serviceTam: 'முதல் பட்டதாரி சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-graduation-cap',
        titleTam: 'முதல் பட்டதாரி சான்றிதழ்',
        shortDescTam: 'REV-104 முதல் தலைமுறை பட்டதாரி',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'மாணவர் புகைப்படம்', hintTam: 'பாஸ்போர்ட் போட்டோ', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'மாணவர் ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'educationProofs', labelTam: 'மாணவர் & பெற்றோர் பள்ளி TC', hintTam: '12th TC + தந்தை/தாய் TC', acceptDocTypes: ['TRANSFER_CERTIFICATE', 'SCHOOL_TC', 'DOCUMENT'], required: true, multiple: true }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false },
            { key: 'currentCourse', labelTam: 'படிக்கும் படிப்பு (Course)', type: 'text', placeholder: 'எ.கா: B.E / B.Sc / MBBS', required: true }
        ]
    },
    {
        id: 'TNEGA_OBC',
        subService: 'OBC',
        serviceTam: 'OBC சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-award',
        titleTam: 'OBC சான்றிதழ்',
        shortDescTam: 'REV-115 மத்திய அரசு OBC சான்றிதழ்',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'பாஸ்போர்ட் போட்டோ', hintTam: 'விண்ணப்பதாரர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'communityProof', labelTam: 'மாநில சாதிச் சான்றிதழ்', hintTam: 'ஏற்கனவே பெற்ற BC/MBC சான்று', acceptDocTypes: ['COMMUNITY_CERTIFICATE', 'TRANSFER_CERTIFICATE', 'SCHOOL_TC'], required: true },
            { key: 'incomeProof', labelTam: 'வருமானச் சான்று / ITR', hintTam: 'வருமான சான்றிதழ் அல்லது சம்பளச் சான்று', acceptDocTypes: ['INCOME_CERTIFICATE', 'INCOME_TAX_RETURN'], required: false }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false },
            { key: 'annualIncome', labelTam: 'ஆண்டு வருமானம் (₹)', type: 'text', placeholder: 'எ.கா: 120000', required: true },
            { key: 'caste', labelTam: 'சாதிப் பெயர் (Caste)', type: 'text', placeholder: 'எ.கா: Vanniyar', required: true }
        ]
    },
    {
        id: 'TNEGA_LEGAL_HEIR',
        subService: 'LEGAL_HEIR',
        serviceTam: 'வாரிசு சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-people-roof',
        titleTam: 'வாரிசு சான்றிதழ்',
        shortDescTam: 'REV-114 வாரிசுதாரர் சான்றிதழ்',
        showFamilyTable: true,
        showApplicantCard: false,
        showAddressGrid: true,
        checklist: [
            { key: 'deathCertificate', labelTam: 'இறப்புச் சான்றிதழ்', hintTam: 'இறந்தவரின் Death Certificate', acceptDocTypes: ['DEATH_CERTIFICATE'], required: true },
            { key: 'aadhaarMembers', labelTam: 'வாரிசுகளின் ஆதார் அட்டைகள்', hintTam: 'விண்ணப்பதாரர் + பிற வாரிசுகள்', acceptDocTypes: [...AADHAAR_TYPES, 'BIRTH_CERTIFICATE'], required: true, multiple: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'குடும்ப அட்டை', acceptDocTypes: SMART_CARD_TYPES, required: true }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false }
        ]
    },
    {
        id: 'TNEGA_WIDOW',
        subService: 'WIDOW',
        serviceTam: 'விதவைச் சான்றிதழ்',
        portal: 'TNEGA',
        icon: 'fa-file-shield',
        titleTam: 'விதவைச் சான்றிதழ்',
        shortDescTam: 'REV-108 விதவை / ஆதரவற்றோர் சான்றிதழ்',
        showFamilyTable: false,
        showApplicantCard: true,
        showAddressGrid: true,
        checklist: [
            { key: 'headPhoto', labelTam: 'பாஸ்போர்ட் போட்டோ', hintTam: 'விண்ணப்பதாரர் புகைப்படம்', acceptDocTypes: ['PASSPORT_PHOTO'], required: true },
            { key: 'applicantAadhaar', labelTam: 'ஆதார் அட்டை', hintTam: 'முன் + பின் பக்கம்', acceptDocTypes: AADHAAR_TYPES, required: true },
            { key: 'smartCard', labelTam: 'ஸ்மார்ட் ரேஷன் கார்டு', hintTam: 'குடும்ப அட்டை', acceptDocTypes: SMART_CARD_TYPES, required: true },
            { key: 'deathCertificate', labelTam: 'கணவர் இறப்புச் சான்றிதழ்', hintTam: 'Death Certificate', acceptDocTypes: ['DEATH_CERTIFICATE'], required: true }
        ],
        extraFields: [
            { key: 'canNumber', labelTam: 'CAN எண் (இருந்தால்)', type: 'text', placeholder: '13-இலக்க CAN எண்', required: false },
            { key: 'marriageDate', labelTam: 'திருமணத் தேதி (DD/MM/YYYY)', type: 'text', placeholder: 'எ.கா: 12/05/2010', required: true }
        ]
    }
];

function getExpressServiceSchema(serviceIdOrSub = 'TNPDS_NEW_CARD') {
    const key = String(serviceIdOrSub || '').trim().toUpperCase();
    return EXPRESS_SERVICE_SCHEMAS.find(s => s.id === key || s.subService === key) || EXPRESS_SERVICE_SCHEMAS[0];
}

function listExpressServiceSchemas() {
    return EXPRESS_SERVICE_SCHEMAS;
}

module.exports = {
    EXPRESS_SERVICE_SCHEMAS,
    getExpressServiceSchema,
    listExpressServiceSchemas
};
