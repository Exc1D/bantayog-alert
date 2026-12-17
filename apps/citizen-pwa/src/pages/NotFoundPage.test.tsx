import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { NotFoundPage } from './NotFoundPage'
import { setLanguage } from '../hooks/useLanguage.js'

function renderNotFound() {
  return render(
    <MemoryRouter>
      <NotFoundPage />
    </MemoryRouter>,
  )
}

describe('NotFoundPage', () => {
  afterEach(() => {
    setLanguage('en')
  })

  it('says the page is missing and offers a way home', () => {
    renderNotFound()
    expect(screen.getByRole('main')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Go to Home' })).toBeInTheDocument()
  })

  it('says it in Filipino', () => {
    setLanguage('fil')
    renderNotFound()
    expect(screen.getByRole('main')).toHaveAttribute('lang', 'fil')
    expect(screen.getByRole('heading', { name: 'Hindi makita ang page' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Bumalik sa Home' })).toBeInTheDocument()
  })
})
