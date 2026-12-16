// Citizen-facing wording in English and Filipino.
//
// DRAFT: the Filipino text has not yet been reviewed by a native speaker for
// the Camarines Norte audience. Keep both columns in step: the type below
// refuses an English key without a Filipino one, and translations.test.ts
// refuses an empty entry or a dropped {placeholder}.

export type Language = 'en' | 'fil'

const EN = {
  'common.back': 'Go back',
  'common.cancel': 'Cancel',

  'language.heading': 'Language · Wika',

  'settings.title': 'Settings',
  'settings.notifications': 'Notifications',
  'settings.push': 'Push notifications',
  'settings.pushFailed': 'Failed to enable notifications. Please check browser permissions.',
  'settings.pushBlocked': 'Notifications blocked in browser. Enable in site settings.',
  'settings.alertSounds': 'Alert sounds',
  'settings.location': 'Location',
  'settings.autoLocation': 'Auto-detect location',
  'settings.offline': 'Offline Mode',
  'settings.offlineCache': 'Offline-first cache',
  'settings.storage': 'Storage',
  'settings.storageLoading': 'Loading…',
  'settings.storageUnavailable': 'Storage info unavailable',
  'settings.storageUsage': 'Using {used} MB of {total} MB',
  'settings.account': 'Account',
  'settings.export': 'Download my data',
  'settings.exportHint': 'Receive a JSON export of your profile, reports, and media.',
  'settings.exportStarted': 'Your data is downloading.',
  'settings.exportRateLimited': 'You requested an export recently. Try again in a minute.',
  'settings.exportFailed': 'Export failed. Please try again.',
  'settings.install': 'Add to Home Screen',
  'settings.privacyPolicy': 'Privacy Policy',
  'settings.signOut': 'Sign out',
  'settings.deleteSession': 'Delete session data',
  'settings.deleteSessionConfirm':
    'This will delete your anonymous session data and sign you out. Continue?',
  'settings.deleteSessionDone': 'Session data deleted.',
  'settings.deleteSessionRegistered': 'Cannot delete registered accounts here.',
  'settings.deleteSessionFailed': 'Failed to delete session data. Please try again.',
  'settings.dangerZone': 'Danger Zone',

  'account.delete': 'Delete my account',
  'account.deleteTitle': 'Delete your account?',
  'account.deleteIntro': 'This will permanently:',
  'account.deleteRemovesContact': 'Remove your name, contact info, and account',
  'account.deleteAnonymizes': 'Anonymize your reports (they remain as public record)',
  'account.deleteSignsOut': 'Sign you out immediately',
  'account.deleteFinal':
    'This cannot be undone. Your request will be reviewed before deletion is complete.',
  'account.deleteContinue': 'Yes, delete my account →',
  'account.deleteSure': 'Are you sure?',
  // The confirmation word stays DELETE in every language: the check compares
  // against it, and one fixed word is easier to explain on a hotline call.
  'account.deleteTypeLabel': 'Type DELETE to confirm',
  'account.deleteTypePlaceholder': 'Type DELETE',
  'account.deleteConfirm': 'Confirm deletion',
  'account.deleting': 'Deleting…',
  'account.deleteFailed':
    'Something went wrong. Your account has not been deleted. Please try again.',
  'account.goodbyeTitle': 'Request submitted',
  'account.goodbyeBody':
    'Your deletion request has been submitted. You have been signed out. You will not receive further notifications.',

  'withdraw.title': 'Withdraw this report?',
  'withdraw.body':
    'This keeps an audit record but removes the report from active review. Responders will no longer act on it.',
  'withdraw.keep': 'Keep Report',
  'withdraw.confirm': 'Withdraw Report',
  'withdraw.close': 'Close',

  'lookup.title': 'Track your Report',
  'lookup.heading': 'Find your report',
  'lookup.intro': 'Enter your secret code to check your report status.',
  'lookup.codeLabel': 'Secret Code',
  'lookup.codePlaceholder': 'Your secret code',
  'lookup.submit': 'Find My Report',
  'lookup.searching': 'Searching…',
  'lookup.found': 'Report found — tracking enabled',
  'lookup.empty': 'Please enter your secret code.',
  'lookup.notFound':
    "We couldn't find a report with that secret code. It may have expired (reports are tracked for 90 days).",
  'lookup.offline': "You're offline — your code is saved, try again when connected.",
  'lookup.refresh': 'Please refresh and try again.',
  'lookup.rateLimited': 'Too many attempts. Please wait a minute and try again.',
  'lookup.failed': 'Something went wrong. Please try again or call the hotline.',

  'common.optional': '(optional)',
  'common.optionalSkip': '(optional, skip if unsure)',

  'hazard.flood': 'Flood',
  'hazard.fire': 'Fire',
  'hazard.landslide': 'Landslide',
  'hazard.accident': 'Accident',
  'hazard.structural': 'Collapse',
  'hazard.typhoon': 'Typhoon',

  'fast.entryTitle': 'Someone trapped or hurt right now?',
  'fast.entryHint': 'One quick screen. Calling 911 is on it too.',
  'fast.title': 'Fast report',
  'fast.callAria': 'Call for help',
  'fast.callLead': 'Life in danger right now? Call 911 too.',
  'fast.callBody': 'This report goes to MDRRMO staff. It is not a guaranteed rescue.',
  'fast.call911': 'Call 911',
  'fast.who': 'Trapped, hurt, or both?',
  'fast.trapped': 'Someone is trapped',
  'fast.injured': 'Someone is hurt',
  'fast.locationHint': 'Below, set the location where they are, not where you are.',
  'fast.cause': 'What caused it?',
  'fast.where': 'Where are they?',
  'fast.phone': 'Your mobile number',
  'fast.phoneHint': '(rescuers will call you)',
  'fast.notes': 'Anything rescuers should know?',
  'fast.notesPlaceholder': 'Example: water is rising, an old man cannot walk',
  'fast.consent':
    'This is a real emergency. I consent to sharing this report and my number with MDRRMO and responders.',
  'fast.send': 'Send to MDRRMO',
  'fast.sending': 'Sending...',
  'fast.findingLocation': 'Finding your location...',
  'fast.pickInstead': 'Pick the municipality instead',
  'fast.usingCurrent': 'Using your current location',
  'fast.change': 'Change',
  'fast.landmark': 'Nearest landmark',
  'fast.landmarkPlaceholder': 'e.g. beside the chapel',
  'fast.useCurrentInstead': 'Use my current location instead',
  'fast.useCurrent': 'Use my current location',
  'fast.pickMunicipality': 'Pick the municipality',
  'fast.errorWho': 'Tap who needs help: trapped, hurt, or both.',
  'fast.errorLocation': 'Share your location, or pick the municipality where they are.',
  'fast.errorPhone': 'Enter a PH mobile number rescuers can call, e.g. 0917 123 4567.',

  'rescue.who': 'Who needs help?',
  'rescue.count': 'How many people need help?',
  'rescue.fewer': 'Fewer people',
  'rescue.more': 'More people',
  'rescue.notSure': 'Not sure',
  'rescue.vulnerable': 'Anyone who cannot easily get out?',
  'rescue.vulnerable.older_adult': 'Older adult',
  'rescue.vulnerable.child': 'Child or infant',
  'rescue.vulnerable.pwd': 'Person with disability',
  'rescue.vulnerable.pregnant': 'Pregnant',
  'rescue.position': 'Where are they now?',
  'rescue.position.roof': 'On the roof',
  'rescue.position.upper_floor': 'Upper floor',
  'rescue.position.ground_floor': 'Ground floor',
  'rescue.withThem': 'Are you with them?',
  'rescue.yesWithThem': 'Yes, I am with them',
  'rescue.notWithThem': 'No, reporting for someone else',
  'rescue.locationHint': 'On the next step, set the location where they are, not where you are.',

  'area.municipality': 'Municipality',
  'area.selectMunicipality': 'Select municipality...',
  'area.barangay': 'Barangay',
  'area.selectBarangay': 'Select barangay (optional)...',
} as const

export type MessageKey = keyof typeof EN

const FIL: Record<MessageKey, string> = {
  'common.back': 'Bumalik',
  'common.cancel': 'Kanselahin',

  'language.heading': 'Language · Wika',

  'settings.title': 'Mga Setting',
  'settings.notifications': 'Mga Abiso',
  'settings.push': 'Mga push notification',
  'settings.pushFailed': 'Hindi ma-on ang mga abiso. Pakitingnan ang pahintulot sa browser.',
  'settings.pushBlocked': 'Naka-block ang mga abiso sa browser. I-on ito sa site settings.',
  'settings.alertSounds': 'Tunog ng alerto',
  'settings.location': 'Lokasyon',
  'settings.autoLocation': 'Kusang alamin ang lokasyon',
  'settings.offline': 'Offline Mode',
  'settings.offlineCache': 'Unahin ang naka-save sa phone',
  'settings.storage': 'Imbakan',
  'settings.storageLoading': 'Naglo-load…',
  'settings.storageUnavailable': 'Walang impormasyon tungkol sa imbakan',
  'settings.storageUsage': 'Gamit ang {used} MB sa {total} MB',
  'settings.account': 'Account',
  'settings.export': 'I-download ang aking data',
  'settings.exportHint': 'Makatanggap ng JSON export ng iyong profile, mga ulat, at media.',
  'settings.exportStarted': 'Dina-download na ang iyong data.',
  'settings.exportRateLimited':
    'Kahihiling mo lang ng export. Subukang muli pagkalipas ng isang minuto.',
  'settings.exportFailed': 'Hindi natuloy ang export. Pakisubukang muli.',
  'settings.install': 'Idagdag sa Home Screen',
  'settings.privacyPolicy': 'Patakaran sa Privacy',
  'settings.signOut': 'Mag-sign out',
  'settings.deleteSession': 'Burahin ang data ng session',
  'settings.deleteSessionConfirm':
    'Buburahin nito ang data ng iyong anonymous na session at isa-sign out ka. Ituloy?',
  'settings.deleteSessionDone': 'Nabura na ang data ng session.',
  'settings.deleteSessionRegistered': 'Hindi maaaring burahin dito ang rehistradong account.',
  'settings.deleteSessionFailed': 'Hindi nabura ang data ng session. Pakisubukang muli.',
  'settings.dangerZone': 'Mag-ingat',

  'account.delete': 'Burahin ang aking account',
  'account.deleteTitle': 'Burahin ang iyong account?',
  'account.deleteIntro': 'Permanente nitong:',
  'account.deleteRemovesContact': 'Aalisin ang iyong pangalan, contact info, at account',
  'account.deleteAnonymizes':
    'Aalisin ang pangalan mo sa iyong mga ulat (mananatili ang mga ito bilang pampublikong rekord)',
  'account.deleteSignsOut': 'Agad kang isa-sign out',
  'account.deleteFinal':
    'Hindi na ito maibabalik. Susuriin muna ang iyong kahilingan bago tuluyang burahin.',
  'account.deleteContinue': 'Oo, burahin ang aking account →',
  'account.deleteSure': 'Sigurado ka ba?',
  'account.deleteTypeLabel': 'I-type ang DELETE para kumpirmahin',
  'account.deleteTypePlaceholder': 'I-type ang DELETE',
  'account.deleteConfirm': 'Kumpirmahin ang pagbura',
  'account.deleting': 'Binubura…',
  'account.deleteFailed': 'Nagkaproblema. Hindi nabura ang iyong account. Pakisubukang muli.',
  'account.goodbyeTitle': 'Naipadala ang kahilingan',
  'account.goodbyeBody':
    'Naipadala na ang iyong kahilingang burahin ang account. Na-sign out ka na. Hindi ka na makatatanggap ng mga abiso.',

  'withdraw.title': 'I-withdraw ang ulat na ito?',
  'withdraw.body':
    'May maiiwang audit record pero aalisin ang ulat sa active review. Hindi na ito aaksyunan ng mga responder.',
  'withdraw.keep': 'Panatilihin ang Ulat',
  'withdraw.confirm': 'I-withdraw ang Ulat',
  'withdraw.close': 'Isara',

  'lookup.title': 'Subaybayan ang Ulat',
  'lookup.heading': 'Hanapin ang iyong ulat',
  'lookup.intro': 'Ilagay ang iyong secret code para makita ang estado ng iyong ulat.',
  'lookup.codeLabel': 'Secret Code',
  'lookup.codePlaceholder': 'Ang iyong secret code',
  'lookup.submit': 'Hanapin ang Aking Ulat',
  'lookup.searching': 'Hinahanap…',
  'lookup.found': 'Nahanap ang ulat — masusubaybayan mo na ito',
  'lookup.empty': 'Pakilagay ang iyong secret code.',
  'lookup.notFound':
    'Walang nahanap na ulat sa secret code na iyan. Baka lumipas na ito (90 araw lang sinusubaybayan ang mga ulat).',
  'lookup.offline': 'Offline ka — naka-save ang iyong code, subukang muli kapag may koneksyon na.',
  'lookup.refresh': 'Paki-refresh at subukang muli.',
  'lookup.rateLimited': 'Masyadong maraming subok. Maghintay ng isang minuto at subukang muli.',
  'lookup.failed': 'Nagkaproblema. Pakisubukang muli o tumawag sa hotline.',

  'common.optional': '(opsyonal)',
  'common.optionalSkip': '(opsyonal, laktawan kung di sigurado)',

  'hazard.flood': 'Baha',
  'hazard.fire': 'Sunog',
  'hazard.landslide': 'Pagguho ng lupa',
  'hazard.accident': 'Aksidente',
  'hazard.structural': 'Gumuhong gusali',
  'hazard.typhoon': 'Bagyo',

  'fast.entryTitle': 'May na-trap o nasaktan ngayon?',
  'fast.entryHint': 'Isang mabilis na screen lang. Nandoon din ang pagtawag sa 911.',
  'fast.title': 'Mabilis na ulat',
  'fast.callAria': 'Tumawag ng tulong',
  'fast.callLead': 'May buhay na nanganganib ngayon? Tumawag din sa 911.',
  'fast.callBody':
    'Mapupunta ang ulat na ito sa MDRRMO. Hindi ito garantiya na may darating na rescue.',
  'fast.call911': 'Tumawag sa 911',
  'fast.who': 'Na-trap, nasaktan, o pareho?',
  'fast.trapped': 'May na-trap',
  'fast.injured': 'May nasaktan',
  'fast.locationHint': 'Sa ibaba, ilagay kung nasaan sila, hindi kung nasaan ka.',
  'fast.cause': 'Ano ang sanhi?',
  'fast.where': 'Nasaan sila?',
  'fast.phone': 'Ang iyong mobile number',
  'fast.phoneHint': '(tatawagan ka ng rescuer)',
  'fast.notes': 'May dapat bang malaman ang mga rescuer?',
  'fast.notesPlaceholder': 'Halimbawa: tumataas ang tubig, may matandang hindi makalakad',
  'fast.consent':
    'Totoong emergency ito. Pumapayag akong ibahagi ang ulat na ito at ang aking numero sa MDRRMO at sa mga responder.',
  'fast.send': 'Ipadala sa MDRRMO',
  'fast.sending': 'Ipinapadala...',
  'fast.findingLocation': 'Hinahanap ang iyong lokasyon...',
  'fast.pickInstead': 'Pumili na lang ng munisipyo',
  'fast.usingCurrent': 'Ginagamit ang kasalukuyan mong lokasyon',
  'fast.change': 'Palitan',
  'fast.landmark': 'Pinakamalapit na palatandaan',
  'fast.landmarkPlaceholder': 'hal. katabi ng kapilya',
  'fast.useCurrentInstead': 'Gamitin na lang ang kasalukuyan kong lokasyon',
  'fast.useCurrent': 'Gamitin ang kasalukuyan kong lokasyon',
  'fast.pickMunicipality': 'Pumili ng munisipyo',
  'fast.errorWho': 'Pindutin kung sino ang nangangailangan ng tulong: na-trap, nasaktan, o pareho.',
  'fast.errorLocation': 'Ibahagi ang iyong lokasyon, o piliin ang munisipyo kung nasaan sila.',
  'fast.errorPhone': 'Maglagay ng PH mobile number na matatawagan ng rescuer, hal. 0917 123 4567.',

  'rescue.who': 'Sino ang nangangailangan ng tulong?',
  'rescue.count': 'Ilan ang nangangailangan ng tulong?',
  'rescue.fewer': 'Bawasan ang bilang',
  'rescue.more': 'Dagdagan ang bilang',
  'rescue.notSure': 'Di sigurado',
  'rescue.vulnerable': 'May hindi agad makalabas?',
  'rescue.vulnerable.older_adult': 'Matanda',
  'rescue.vulnerable.child': 'Bata o sanggol',
  'rescue.vulnerable.pwd': 'May kapansanan (PWD)',
  'rescue.vulnerable.pregnant': 'Buntis',
  'rescue.position': 'Nasaan sila ngayon?',
  'rescue.position.roof': 'Nasa bubong',
  'rescue.position.upper_floor': 'Nasa itaas na palapag',
  'rescue.position.ground_floor': 'Nasa ibabang palapag',
  'rescue.withThem': 'Kasama mo ba sila?',
  'rescue.yesWithThem': 'Oo, kasama ko sila',
  'rescue.notWithThem': 'Hindi, nag-uulat ako para sa iba',
  'rescue.locationHint': 'Sa susunod na hakbang, ilagay kung nasaan sila, hindi kung nasaan ka.',

  'area.municipality': 'Munisipyo',
  'area.selectMunicipality': 'Pumili ng munisipyo...',
  'area.barangay': 'Barangay',
  'area.selectBarangay': 'Pumili ng barangay (opsyonal)...',
}

export const MESSAGES: Record<Language, Record<MessageKey, string>> = { en: EN, fil: FIL }

export function translate(
  language: Language,
  key: MessageKey,
  vars?: Readonly<Record<string, string | number>>,
): string {
  const template = MESSAGES[language][key]
  if (!vars) return template
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name]
    return value === undefined ? match : String(value)
  })
}
