import { CAMARINES_NORTE_MUNICIPALITIES } from '@bantayog/shared-validators'
import { t } from './language'

export const townName = (id: string) =>
  CAMARINES_NORTE_MUNICIPALITIES.find((town) => town.id === id)?.label ?? id

/** "Leave your homes near the river" is an order only for the towns it was given to. */
export const townsText = (ids: string[]) =>
  ids.length === 0
    ? t('For the whole province')
    : t('For {towns}', { towns: ids.map(townName).join(', ') })
