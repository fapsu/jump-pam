import { createPamHttpServer } from './api'

const port = Number(process.env.PAM_API_PORT ?? 4174)
const host = process.env.PAM_API_HOST ?? '127.0.0.1'

const server = createPamHttpServer()

server.listen(port, host, () => {
  console.log(`PAM API listening at http://${host}:${port}`)
})
