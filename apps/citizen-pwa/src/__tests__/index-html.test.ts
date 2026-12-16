import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'

// index.html is what a phone on a slow connection shows before any JavaScript
// arrives. These checks keep that first paint useful and unblocked.
const root = /<div id="root">([\s\S]*?)<\/div>\s*<script/.exec(html)?.[1] ?? ''

describe('index.html first paint', () => {
  it('offers a working 911 call before the app loads', () => {
    expect(root).toMatch(/<a[^>]+href="tel:911"/)
  })

  it('says it is loading in English and Filipino', () => {
    expect(root).toContain('Loading')
    expect(root).toContain('Naglo-load')
  })

  it('loads no stylesheet from another origin', () => {
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet"[^>]+href="https?:/)
    expect(html).not.toMatch(/<link[^>]+href="https?:[^"]+"[^>]+rel="stylesheet"/)
  })
})
