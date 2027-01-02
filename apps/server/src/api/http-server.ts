import { createServer, type IncomingMessage, type Server } from 'node:http'
import type { Duplex } from 'node:stream'

import { getRequestListener } from '@hono/node-server'
import { Hono } from 'hono'
import { WebSocketServer } from 'ws'

import { parseStreamClientMessage } from '@dachart/shared/api-types.js'
import { verifyAccessToken } from '../auth/token.js'
import { problemFromUnknown } from '../http/errors.js'
import { FixedWindowRateLimiter } from '../http/rate-limit.js'
import { notFoundProblem, problemResponse } from './http-problem.js'
import { type ApiDependencies } from './api-dependencies.interface.js'
import { controllers } from './controllers/index.js'
import { mountRoutes } from './routing/mount-routes.js'

const MAX_RESET_REQUESTS_PER_IP_PER_HOUR = 10
// Votes are one per feature per browser, so an honest IP needs a
// handful per hour; the limit only has to stop scripted stuffing,
// including the many honest voters who can share one NAT address.
const MAX_ROADMAP_VOTES_PER_IP_PER_HOUR = 120

function createApp(deps: ApiDependencies): Hono {
  const app = new Hono()
  const resetIpLimiter = new FixedWindowRateLimiter(MAX_RESET_REQUESTS_PER_IP_PER_HOUR, 3600)
  const roadmapVoteIpLimiter = new FixedWindowRateLimiter(MAX_ROADMAP_VOTES_PER_IP_PER_HOUR, 3600)

  app.onError((error, c) => problemResponse(c, problemFromUnknown(error, c.req.path)))
  app.notFound((c) => problemResponse(c, notFoundProblem(c).toProblem(c.req.path)))

  mountRoutes(
    app,
    {
      deps,
      limiters: { passwordResetPerIp: resetIpLimiter, roadmapVotesPerIp: roadmapVoteIpLimiter },
    },
    controllers,
  )

  return app
}

async function handleStreamUpgrade(
  deps: ApiDependencies,
  streamServer: WebSocketServer,
  req: IncomingMessage,
  socket: Duplex,
  head: Buffer,
): Promise<void> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  if (url.pathname !== '/api/v1/stream') {
    socket.destroy()
    return
  }
  // The stream relays public market data, so a guest upgrades
  // without a token; a token that is present must still verify --
  // an invalid one is a broken client, not a guest.
  const token = url.searchParams.get('token')
  try {
    if (token !== null && token !== '') {
      const verified = await verifyAccessToken(deps.jwtSecret, token)
      if (!verified.ok) {
        socket.destroy()
        return
      }
    }
    streamServer.handleUpgrade(req, socket, head, (ws) => {
      ws.on('message', (data) => {
        try {
          // ws delivers a frame as a Buffer, an ArrayBuffer or a
          // chunk array depending on its size; concat normalises
          // all three to one buffer before the text decode.
          const frame = Array.isArray(data)
            ? Buffer.concat(data)
            : Buffer.isBuffer(data)
              ? data
              : Buffer.from(new Uint8Array(data))
          const message = parseStreamClientMessage(JSON.parse(frame.toString('utf8')) as unknown)
          if (!message) {
            return
          }
          if (message.type === 'subscribe') {
            deps.liveStream.subscribe(ws, message.symbolId, message.timeframe, message.source)
          } else if (message.type === 'unsubscribe') {
            deps.liveStream.unsubscribe(ws, message.symbolId, message.timeframe, message.source)
          }
        } catch {
          // A malformed frame is ignored; the socket stays usable.
        }
      })
    })
  } catch {
    socket.destroy()
  }
}

export function createApiServer(deps: ApiDependencies): Server {
  const app = createApp(deps)
  // eslint-disable-next-line @typescript-eslint/no-misused-promises -- the @hono/node-server listener is async by design and is the documented createServer argument; its promise is the library's own request pipeline
  const server = createServer(getRequestListener(app.fetch))

  const streamServer = new WebSocketServer({ noServer: true })
  server.on('upgrade', (req, socket, head) => {
    void handleStreamUpgrade(deps, streamServer, req, socket, head)
  })

  return server
}
