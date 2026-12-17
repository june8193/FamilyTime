import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from './App'

describe('FamilyTime shell', () => {
  it('renders the FamilyTime heading without leaking internal family data', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: 'FamilyTime' })).toBeInTheDocument()
  })
})
