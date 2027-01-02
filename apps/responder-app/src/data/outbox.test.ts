import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createOutbox, type Send, type Update } from './outbox'

const refusal = (code: string, message = 'no') => Object.assign(new Error(message), { code })
const step = (to: 'acknowledged' | 'en_route' | 'on_scene'): Update => ({ kind: 'step', to })

let now = 1_000
const at = () => now
const box = (send: Send) => createOutbox({ send, now: at })

beforeEach(() => {
  localStorage.clear()
  now = 1_000
})

describe('updates that wait on the phone', () => {
  it('sends one at a time, in the order they were tapped', async () => {
    const sent: string[] = []
    const outbox = box(({ update }) => {
      sent.push('to' in update ? update.to : update.kind)
      return Promise.resolve()
    })
    outbox.add('u', 'job', [{ kind: 'accept' }])
    outbox.add('u', 'job', [step('acknowledged'), step('en_route')])
    await outbox.send('u')

    expect(sent).toEqual(['accept', 'acknowledged', 'en_route'])
    expect(outbox.waiting('u')).toEqual([])
  })

  it('keeps everything while there is no line, also after the app was closed', async () => {
    const offline = box(() => Promise.reject(refusal('functions/unavailable')))
    offline.add('u', 'job', [{ kind: 'accept' }])
    offline.add('u', 'job', [step('acknowledged')])
    await offline.send('u')

    const send = vi.fn<Send>(() => Promise.resolve())
    const reopened = box(send)
    expect(reopened.waiting('u').map(({ update }) => update.kind)).toEqual(['accept', 'step'])
    await reopened.send('u')
    expect(send).toHaveBeenCalledTimes(2)
    expect(reopened.waiting('u')).toEqual([])
  })

  it('uses the same key again, so the server never does a thing twice', async () => {
    const keys: string[] = []
    let line = false
    const outbox = box(({ id }) => {
      keys.push(id)
      return line ? Promise.resolve() : Promise.reject(new Error('network'))
    })
    outbox.add('u', 'job', [{ kind: 'accept' }])
    await outbox.send('u')
    line = true
    await outbox.send('u')
    expect(keys[0]).toBe(keys[1])
  })

  it('does not send a later step when an earlier one is stuck', async () => {
    const send = vi.fn<Send>(() => Promise.reject(new Error('network')))
    const outbox = box(send)
    outbox.add('u', 'job', [step('en_route'), step('on_scene')])
    await outbox.send('u')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('never makes an SOS wait for anything else', async () => {
    const sent: string[] = []
    const outbox = box(({ update }) => {
      sent.push(update.kind)
      return update.kind === 'sos' ? Promise.resolve() : Promise.reject(new Error('network'))
    })
    outbox.add('u', 'job', [step('en_route')])
    outbox.add('u', 'job', [{ kind: 'sos' }])
    await outbox.send('u')
    expect(sent[0]).toBe('sos')
    expect(outbox.waiting('u').map(({ update }) => update.kind)).toEqual(['step'])
  })

  it('counts an SOS the office already has as sent', async () => {
    const outbox = box(() =>
      Promise.reject(
        refusal('functions/failed-precondition', 'SOS already triggered for this dispatch'),
      ),
    )
    outbox.add('u', 'job', [{ kind: 'sos' }])
    await outbox.send('u')
    expect(outbox.waiting('u')).toEqual([])
    expect(outbox.refused('u')).toEqual([])
  })

  it('says what the office did not take, and drops the steps that follow from it', async () => {
    const outbox = box(({ update }) =>
      update.kind === 'say'
        ? Promise.resolve()
        : Promise.reject(refusal('functions/failed-precondition')),
    )
    outbox.add('u', 'job', [step('en_route'), step('on_scene')])
    outbox.add('u', 'job', [{ kind: 'say', text: 'The road is blocked' }])
    await outbox.send('u')
    expect(outbox.waiting('u')).toEqual([])
    expect(outbox.refused('u')).toMatchObject([{ dispatchId: 'job', update: step('en_route') }])
    outbox.forget('u', 'job')
    expect(outbox.refused('u')).toEqual([])
  })

  it('keeps two jobs apart: one that is stuck does not hold the other', async () => {
    const sent: string[] = []
    const outbox = box(({ dispatchId }) => {
      sent.push(dispatchId)
      return dispatchId === 'a' ? Promise.reject(new Error('network')) : Promise.resolve()
    })
    outbox.add('u', 'a', [step('en_route')])
    outbox.add('u', 'b', [step('en_route')])
    await outbox.send('u')
    expect(sent.sort()).toEqual(['a', 'b'])
    expect(outbox.waiting('u').map(({ dispatchId }) => dispatchId)).toEqual(['a'])
  })

  it('waits a moment with a step, so that a slip can be taken back', async () => {
    const send = vi.fn<Send>(() => Promise.resolve())
    const outbox = box(send)
    const added = outbox.add('u', 'job', [step('on_scene')], { undoFor: 5_000 })
    await outbox.send('u')
    expect(send).not.toHaveBeenCalled()

    outbox.undo(added)
    now += 6_000
    await outbox.send('u')
    expect(send).not.toHaveBeenCalled()
  })

  it('sends a held step at once when the phone is put away', async () => {
    const send = vi.fn<Send>(() => Promise.resolve())
    const outbox = box(send)
    outbox.add('u', 'job', [step('on_scene')], { undoFor: 5_000 })
    outbox.release()
    await outbox.send('u')
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('never sends what another person tapped on the same phone', async () => {
    const send = vi.fn<Send>(() => Promise.resolve())
    const outbox = box(send)
    outbox.add('first', 'job', [{ kind: 'accept' }])
    await outbox.send('second')
    expect(send).not.toHaveBeenCalled()
    expect(outbox.waiting('second')).toEqual([])
  })

  it('sends once when two parts of the app ask at the same time', async () => {
    const send = vi.fn<Send>(() => Promise.resolve())
    const outbox = box(send)
    outbox.add('u', 'job', [{ kind: 'accept' }])
    await Promise.all([outbox.send('u'), outbox.send('u')])
    expect(send).toHaveBeenCalledTimes(1)
  })

  it('also sends what was tapped while it was sending', async () => {
    let finishFirst: () => void = () => undefined
    const sent: string[] = []
    const outbox = box(({ update }) => {
      sent.push(update.kind)
      return sent.length > 1
        ? Promise.resolve()
        : new Promise<void>((resolve) => {
            finishFirst = resolve
          })
    })
    outbox.add('u', 'job', [{ kind: 'accept' }])
    const sending = outbox.send('u')
    outbox.add('u', 'job', [step('acknowledged')])
    finishFirst()
    await sending
    expect(sent).toEqual(['accept', 'step'])
  })

  it('never makes an SOS wait behind something that hangs on a dead line', async () => {
    const sent: string[] = []
    const outbox = box(({ update }) => {
      sent.push(update.kind)
      return update.kind === 'sos' ? Promise.resolve() : new Promise(() => undefined)
    })
    outbox.add('u', 'job', [{ kind: 'accept' }])
    void outbox.send('u')
    outbox.add('u', 'job', [{ kind: 'sos' }])
    await outbox.send('u')
    expect(sent).toEqual(['accept', 'sos'])
    expect(outbox.waiting('u').map(({ update }) => update.kind)).toEqual(['accept'])
  })

  it('does not lose a tap when the app is open twice', () => {
    const send: Send = () => Promise.resolve()
    const first = box(send)
    const second = box(send)
    first.add('u', 'job', [{ kind: 'accept' }])
    second.add('u', 'job', [{ kind: 'say', text: 'The road is blocked' }])
    expect(box(send).waiting('u')).toHaveLength(2)
  })

  it('still works when the phone cannot store anything', async () => {
    const full = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full')
    })
    const send = vi.fn<Send>(() => Promise.resolve())
    const outbox = box(send)
    outbox.add('u', 'job', [{ kind: 'accept' }])
    await outbox.send('u')
    expect(send).toHaveBeenCalledTimes(1)
    full.mockRestore()
  })

  const sentBy = (order: string[]): Send =>
    vi.fn<Send>(({ update }) => {
      order.push(update.kind)
      return Promise.resolve()
    })

  it('lets an SOS overtake everything, also a yes the office does not have yet', async () => {
    const sent: string[] = []
    const stuck = box(({ update }) => {
      sent.push(update.kind)
      return update.kind === 'sos' ? Promise.resolve() : Promise.reject(new Error('network'))
    })
    stuck.add('u', 'job', [{ kind: 'accept' }])
    stuck.add('u', 'job', [{ kind: 'sos' }])
    await stuck.send('u')
    expect(sent).toContain('sos')
    expect(stuck.waiting('u').map(({ update }) => update.kind)).toEqual(['accept'])
  })

  it('asks for more help only after the office knows that they said yes', async () => {
    const order: string[] = []
    const outbox = box(sentBy(order))
    outbox.add('u', 'job', [{ kind: 'backup', reason: 'Ambulance' }])
    outbox.add('u', 'job', [{ kind: 'accept' }])
    await outbox.send('u')
    expect(order).toEqual(['accept', 'backup'])
  })

  it('says "done" only after the call for more help has arrived', async () => {
    const order: string[] = []
    const outbox = box(sentBy(order))
    outbox.add('u', 'job', [{ kind: 'step', to: 'on_scene' }])
    outbox.add('u', 'job', [{ kind: 'finish', summary: 'Handed over to another team' }])
    outbox.add('u', 'job', [{ kind: 'backup', reason: 'Ambulance' }])
    outbox.add('u', 'job-2', [{ kind: 'stop', reason: 'Too dangerous' }])
    await outbox.send('u')
    expect(order).toEqual(['step', 'backup', 'stop', 'finish'])
  })

  it('keeps "done" back while the call for more help cannot get through', async () => {
    const outbox = box(({ update }) =>
      update.kind === 'backup' ? Promise.reject(new Error('network')) : Promise.resolve(),
    )
    outbox.add('u', 'job', [{ kind: 'backup', reason: 'Ambulance' }])
    outbox.add('u', 'job', [{ kind: 'finish', summary: 'The danger is over' }])
    await outbox.send('u')
    expect(outbox.waiting('u')).toHaveLength(2)
  })

  it('never puts a refused SOS away because something else was read', async () => {
    const outbox = box(() => Promise.reject(refusal('functions/failed-precondition')))
    outbox.add('u', 'job', [{ kind: 'sos' }])
    outbox.add('u', 'job', [{ kind: 'say', text: 'Hello' }])
    await outbox.send('u')
    outbox.forget('u', 'job')
    expect(outbox.refused('u').map(({ update }) => update.kind)).toEqual(['sos'])
  })

  it('says "on the way to the new place" and "there" in the order they were tapped', async () => {
    const arrived: string[] = []
    const slow: Send = async ({ update }) => {
      if (update.kind !== 'say') return
      // The first one takes longer.
      for (let i = arrived.length === 0 ? 20 : 0; i > 0; i -= 1) await Promise.resolve()
      arrived.push(update.text)
    }
    const outbox = box(slow)
    outbox.add('u', 'job', [{ kind: 'say', text: 'We go to the new place' }])
    outbox.add('u', 'job', [{ kind: 'say', text: 'We are at the new place' }])
    await outbox.send('u')
    expect(arrived).toEqual(['We go to the new place', 'We are at the new place'])
  })

  it('sends "I need help" at once, also while another answer can still be undone', async () => {
    const order: string[] = []
    const outbox = box(({ update }) => {
      if (update.kind === 'here') order.push(update.text)
      return Promise.resolve()
    })
    outbox.add('u', 'none', [{ kind: 'here', callId: 'c', text: 'I am safe' }], { undoFor: 5_000 })
    outbox.add('u', 'none', [{ kind: 'here', callId: 'c', text: 'I need help' }])
    await outbox.send('u')
    expect(order).toEqual(['I need help'])
  })

  it('sends "off duty" and "ready again" in the order they were tapped', async () => {
    const order: string[] = []
    const outbox = box(({ update }) => {
      if (update.kind === 'duty') order.push(update.duty)
      return Promise.resolve()
    })
    outbox.add('u', 'none', [{ kind: 'duty', duty: 'off_duty', reason: 'My shift is over' }])
    outbox.add('u', 'none', [{ kind: 'duty', duty: 'available' }])
    await outbox.send('u')
    expect(order).toEqual(['off_duty', 'available'])
  })
})

describe('what the server has already', () => {
  it('waits for nothing any more, and stays until the job on this phone shows it', async () => {
    const send = vi.fn<Send>(() => Promise.resolve(77))
    const outbox = box(send)
    const [id = ''] = outbox.add('u', 'job', [step('en_route')], { callAt: 5 })
    await outbox.send('u')
    await outbox.send('u')
    expect(send).toHaveBeenCalledTimes(1)
    expect(outbox.waiting('u')).toEqual([])
    // Also after the app was closed.
    expect(box(send).all()).toMatchObject([{ arrivedAt: 77, callAt: 5 }])
    outbox.settle([id])
    expect(outbox.all()).toEqual([])
  })

  it('stays when a later step is refused', async () => {
    const outbox = box(({ update }) =>
      'to' in update && update.to === 'on_scene'
        ? Promise.reject(refusal('functions/failed-precondition'))
        : Promise.resolve(77),
    )
    outbox.add('u', 'job', [step('en_route'), step('on_scene')])
    await outbox.send('u')
    expect(outbox.all()).toMatchObject([{ arrivedAt: 77 }, { isRefused: true }])
  })
})
