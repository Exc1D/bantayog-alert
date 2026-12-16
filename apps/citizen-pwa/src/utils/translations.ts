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
