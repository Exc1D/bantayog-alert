import { useState } from 'react'
import {
  multiFactor,
  sendEmailVerification,
  TotpMultiFactorGenerator,
  type TotpSecret,
  type User,
} from 'firebase/auth'
import { ShieldAlert } from 'lucide-react'
import { useAuth } from '@bantayog/shared-ui'
import { createQrCodeMatrix } from '@bantayog/shared-ui/qr-code'
import { useAction, useNotices } from '../ui/Notices'
import { Button, Dialog, DialogButtons, Field } from '../ui/ui'

const QUIET_EDGE = 4

function QrCode({ value }: { value: string }) {
  const matrix = createQrCodeMatrix(value)
  const size = matrix.length + QUIET_EDGE * 2
  const path = matrix
    .flatMap((row, y) =>
      row.map((dark, x) =>
        dark ? `M${String(x + QUIET_EDGE)} ${String(y + QUIET_EDGE)}h1v1h-1z` : '',
      ),
    )
    .join('')
  return (
    <svg
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      role="img"
      aria-label="Code to scan with the authenticator app"
      shapeRendering="crispEdges"
      className="mx-auto w-56 rounded-lg bg-white"
    >
      <path d={path} fill="#000" />
    </svg>
  )
}

const WORDS: Record<string, string> = {
  'auth/invalid-verification-code': 'The code is wrong or too old. Type the newest one.',
  'auth/code-expired': 'The code is wrong or too old. Type the newest one.',
  'auth/requires-recent-login': 'Sign out, sign in again, and then set it up.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes.',
  'auth/network-request-failed': 'No connection. Try again when it is back.',
  'auth/operation-not-allowed':
    'Sign-in codes are not switched on for this system yet. Tell whoever takes care of it.',
}

const codeOf = (err: unknown) => String((err as { code?: unknown } | null)?.code)

function SetUp({ user, onClose }: { user: User; onClose: () => void }) {
  const { signOut } = useAuth()
  const notices = useNotices()
  const [secret, setSecret] = useState<TotpSecret>()
  const [code, setCode] = useState('')
  const [isOn, setIsOn] = useState(false)
  const [busy, run] = useAction()
  const attempt = (action: () => Promise<void>) =>
    run(async () => {
      try {
        await action()
      } catch (err) {
        if (codeOf(err) === 'auth/unverified-email') {
          await sendEmailVerification(user)
          notices.waiting(
            'We sent you an email. Open the link in it, then sign out, sign in and try again.',
          )
          return
        }
        notices.failed(WORDS[codeOf(err)] ?? err)
      }
    })
  const start = async () => {
    const session = await multiFactor(user).getSession()
    setSecret(await TotpMultiFactorGenerator.generateSecret(session))
  }
  const finish = async () => {
    if (!secret) return
    await multiFactor(user).enroll(
      TotpMultiFactorGenerator.assertionForEnrollment(secret, code),
      'Authenticator app',
    )
    setIsOn(true)
  }
  if (isOn) {
    return (
      <Dialog title="Your account is protected" onClose={onClose}>
        {/* Only a sign-in with the numbers counts. This one was without. */}
        <p className="text-soft">
          Sign in once more, now with the 6 numbers. After that you can warn the public. If you lose
          this phone, ask another admin to press “They lost their phone”.
        </p>
        <DialogButtons>
          <Button look="act" onClick={() => void signOut()}>
            Sign in again
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
  if (!secret) {
    return (
      <Dialog title="Set up your sign-in code" onClose={onClose}>
        <p className="text-soft">
          You can warn a whole town, so a password alone is not enough. Install an authenticator app
          on your phone first, such as Google Authenticator. It is free and works without signal.
        </p>
        <DialogButtons>
          <Button onClick={onClose}>Later</Button>
          <Button look="act" busy={busy} onClick={() => void attempt(start)}>
            I have it. Show the code
          </Button>
        </DialogButtons>
      </Dialog>
    )
  }
  return (
    <Dialog title="Scan this with the authenticator app" onClose={onClose}>
      <div className="space-y-4">
        <QrCode value={secret.generateQrCodeUrl(user.email ?? 'Admin', 'Bantayog Alert')} />
        <p className="text-[14px] text-soft">
          Cannot scan? Type this key into the app:{' '}
          <span className="select-all break-all font-mono text-ink">{secret.secretKey}</span>
        </p>
        <Field
          label="The 6 numbers the app shows now"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          value={code}
          onChange={(e) => {
            setCode(e.target.value.replace(/\D/g, ''))
          }}
        />
      </div>
      <DialogButtons missing={code.length === 6 ? undefined : 'Type the 6 numbers.'}>
        <Button onClick={onClose}>Later</Button>
        <Button
          look="act"
          busy={busy}
          disabled={code.length !== 6}
          onClick={() => void attempt(finish)}
        >
          Finish
        </Button>
      </DialogButtons>
    </Dialog>
  )
}

/**
 * Asks for a second step until there is one. It never blocks the app: in an
 * emergency an admin who has not done this yet must still be able to send help.
 * The test server on this computer does not know sign-in codes.
 */
export function SecondStepBar() {
  const { user } = useAuth()
  const [isOpen, setIsOpen] = useState(false)
  if (!user || import.meta.env.VITE_USE_EMULATOR === 'true') return null
  if (multiFactor(user).enrolledFactors.length > 0) return null
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b border-line bg-raised px-4 py-1.5">
      <ShieldAlert size={18} className="shrink-0 text-warn" aria-hidden="true" />
      <p className="text-[14px]">
        You need a sign-in code on your phone before you can warn the public.
      </p>
      <Button
        onClick={() => {
          setIsOpen(true)
        }}
      >
        Set it up
      </Button>
      {isOpen && (
        <SetUp
          user={user}
          onClose={() => {
            setIsOpen(false)
          }}
        />
      )}
    </div>
  )
}
