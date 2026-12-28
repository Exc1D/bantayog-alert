import { Languages } from 'lucide-react'
import { setLanguage, useLanguage } from '../lib/language'
import { Button } from './ui'

/** Each language names itself, so it can be found by someone who cannot read this one. */
export function LanguageButton() {
  const other = useLanguage() === 'fil' ? 'en' : 'fil'
  return (
    <Button
      icon={Languages}
      lang={other}
      onClick={() => {
        setLanguage(other)
      }}
    >
      {other === 'fil' ? 'Sa Filipino' : 'In English'}
    </Button>
  )
}
