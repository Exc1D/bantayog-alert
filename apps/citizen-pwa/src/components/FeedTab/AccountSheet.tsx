import { Link } from 'react-router-dom'
import { useLanguage } from '../../hooks/useLanguage.js'
import type { SituationCondition, SituationUpdate } from '../../services/situation-updates.js'
import { Sheet } from '../Sheet.js'
import { saveDraft } from './composer-draft.js'
import { CONDITIONS } from './conditions.js'

/** An account to post with, or a report to staff, which never needs one. */
export function AccountChoices({
  condition,
  onSignUp,
}: {
  condition: SituationCondition
  /** Leaving for an account: the last moment to keep what was tapped. */
  onSignUp?: () => void
}) {
  const { t } = useLanguage()
  const { hazardType } = CONDITIONS[condition]
  return (
    <>
      <p className="m-0 mt-1 text-[0.9375rem] leading-snug text-surface-900">
        {t('feed.account.body')}
      </p>
      <Link
        to="/register"
        onClick={onSignUp}
        className="btn btn--primary btn--full mt-3 no-underline"
      >
        {t('register.title')}
      </Link>
      {/* Rain or a dry street is news for neighbors, not work for staff. */}
      {hazardType === 'other' ? null : (
        <Link
          to={`/report?type=${hazardType}`}
          className="btn btn--secondary btn--full mt-3 no-underline"
        >
          {t('feed.account.report')}
        </Link>
      )}
      <Link
        to="/login"
        onClick={onSignUp}
        className="mt-1 flex min-h-11 items-center justify-center text-[0.9375rem] font-bold text-brand-600 no-underline"
      >
        {t('profile.signIn')}
      </Link>
    </>
  )
}

/** What somebody without an account wanted to do, and with which post. */
export interface Wanted {
  to: 'agree' | 'flag'
  post: SituationUpdate
}

/** The choice comes to the post, and a "Same here" is kept. */
export function AccountSheet({ to, post, onClose }: Wanted & { onClose: () => void }) {
  const { t } = useLanguage()
  const { municipalityId: townId, condition } = post
  return (
    <Sheet title={t(`feed.account.${to}`)} closeLabel={t('common.close')} onClose={onClose}>
      <AccountChoices
        condition={condition}
        onSignUp={() => {
          if (to === 'agree') saveDraft({ townId, condition, barangayLabel: '', body: '' })
        }}
      />
    </Sheet>
  )
}
