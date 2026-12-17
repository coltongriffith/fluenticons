// Test guard: any attempt to open a non-loopback connection (or call fetch) fails the test run.
import net from 'node:net'

export const attempts = []
const realConnect = net.Socket.prototype.connect
net.Socket.prototype.connect = function (...args) {
  const o = args[0]
  const host = typeof o === 'object' && o !== null ? o.host ?? 'localhost' : args[1] ?? 'localhost'
  const isPath = typeof o === 'object' && o !== null && o.path
  if (!isPath && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    attempts.push(host)
    throw new Error(`NETWORK GUARD: blocked connection to ${host}`)
  }
  return realConnect.apply(this, args)
}
globalThis.fetch = () => {
  attempts.push('fetch')
  throw new Error('NETWORK GUARD: fetch is not allowed')
}
