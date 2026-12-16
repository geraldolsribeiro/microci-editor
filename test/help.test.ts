import { describe, expect, it } from 'vitest'

import { getPluginHelp } from '@/help/plugin-docs.js'

describe('plugin help import', () => {
  it('serves documentation for known plugins', () => {
    const bash = getPluginHelp('bash')
    expect(bash).toContain('Bash plugin')
    expect(getPluginHelp('docker_build')).toContain('docker_build')
    // Hyphenated plugin names are imported under sanitized identifiers but
    // must remain reachable by their real names.
    expect(getPluginHelp('clang-format')).toContain('clang-format')
    expect(getPluginHelp('vhdl-format')).toContain('vhdl')
  })

  it('returns null for plugins without an upstream page', () => {
    expect(getPluginHelp('definitely-not-a-plugin')).toBeNull()
    // Prototype keys must not resolve to Object.prototype members.
    expect(getPluginHelp('constructor')).toBeNull()
    expect(getPluginHelp('__proto__')).toBeNull()
  })

  it('contains no upstream-internal references', () => {
    const bash = getPluginHelp('bash') ?? ''
    expect(bash).not.toContain('<img')
    expect(bash).not.toContain('headerlink')
    expect(bash).not.toMatch(/href="(?!https?:|mailto:|#)/)
  })
})