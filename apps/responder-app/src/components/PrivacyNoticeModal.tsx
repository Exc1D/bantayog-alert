import { useState, useEffect } from 'react'
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore'
import { db } from '../app/firebase'
import { Button } from './ui'
import styles from './PrivacyNoticeModal.module.css'

export const NOTICE_VERSION = '1.1'
const CONSENT_STORAGE_PREFIX = 'bantayog.responder.privacy-consent'

interface Props {
  uid: string
}

interface ConsentStatus {
  uid: string
  accepted: boolean | null
}

function getConsentStorageKey(uid: string) {
  return `${CONSENT_STORAGE_PREFIX}:${uid}`
}

function readLocalConsent(uid: string) {
  try {
    return globalThis.localStorage.getItem(getConsentStorageKey(uid))
  } catch {
    return null
  }
}

function writeLocalConsent(uid: string) {
  try {
    globalThis.localStorage.setItem(getConsentStorageKey(uid), NOTICE_VERSION)
  } catch {
    // Firestore remains authoritative when local storage is unavailable.
  }
}

export function PrivacyNoticeModal({ uid }: Props) {
  const [consentStatus, setConsentStatus] = useState<ConsentStatus>(() => ({
    uid,
    accepted: readLocalConsent(uid) === NOTICE_VERSION ? true : null,
  }))
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    if (readLocalConsent(uid) === NOTICE_VERSION) return

    let cancelled = false
    void getDoc(doc(db, 'user_consents', uid))
      .then((snap) => {
        if (cancelled) return
        const version = snap.data()?.consentVersion as string | undefined
        const accepted = version === NOTICE_VERSION
        if (accepted) writeLocalConsent(uid)
        setConsentStatus({ uid, accepted })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        console.error('[PrivacyNotice] Failed to read consent doc:', err)
        setConsentStatus({ uid, accepted: false })
      })

    return () => {
      cancelled = true
    }
  }, [uid])

  async function handleDismiss() {
    setIsSubmitting(true)
    writeLocalConsent(uid)
    setConsentStatus({ uid, accepted: true })

    try {
      await setDoc(doc(db, 'user_consents', uid), {
        consentVersion: NOTICE_VERSION,
        consentGivenAt: serverTimestamp(),
        method: 'in_app_modal',
      })
    } catch (err: unknown) {
      console.error('[PrivacyNotice] Failed to persist consent:', err)
    } finally {
      setIsSubmitting(false)
    }
  }

  const acceptedLocally = readLocalConsent(uid) === NOTICE_VERSION
  const currentStatus = consentStatus.uid === uid ? consentStatus.accepted : null
  const shouldShow = !acceptedLocally && currentStatus === false

  if (!shouldShow) return null

  return (
    <div
      className={styles.shade}
      role="dialog"
      aria-modal="true"
      aria-labelledby="privacy-notice-title"
    >
      <div className={styles.paper}>
        <h2 id="privacy-notice-title">Abiso sa Pagprotekta ng Datos / Data Privacy Notice</h2>
        <p>
          Bilang responder ng <strong>Bantayog Alert</strong>, ang iyong lokasyon at mga aksyon ay
          naitala para sa koordinasyon ng pagtugon sa sakuna sa Camarines Norte. Maaaring itago ang
          mga talang ito nang hanggang 90 araw.
        </p>
        <p>
          As a <strong>Bantayog Alert</strong> responder, your location and actions are logged to
          coordinate disaster response and may be retained for up to 90 days. Your data is protected
          under Republic Act 10173.
        </p>
        <Button look="go" onClick={() => void handleDismiss()} disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Sang-ayon / I Agree'}
        </Button>
      </div>
    </div>
  )
}
