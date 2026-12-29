import { env } from './config/env'
import { createServices } from './container'
import { createApp } from './http/app'

createApp(createServices()).listen(env.PORT, () => {
  console.log(`API rodando em http://localhost:${env.PORT}`)
})
