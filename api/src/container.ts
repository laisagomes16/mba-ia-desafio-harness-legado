import { env } from './config/env'
import { suggestReply } from './integrations/ai-client'
import { attachmentRepository } from './repositories/attachment-repository'
import { healthRepository } from './repositories/health-repository'
import { replyRepository } from './repositories/reply-repository'
import { ticketRepository } from './repositories/ticket-repository'
import { userRepository } from './repositories/user-repository'
import type { Services } from './services'
import { AttachmentService } from './services/attachment-service'
import { AuthService } from './services/auth-service'
import { HealthService } from './services/health-service'
import { StatsService } from './services/stats-service'
import { SuggestionService } from './services/suggestion-service'
import { TicketService } from './services/ticket-service'

/** Único lugar que liga serviço a repositório. As rotas recebem os serviços prontos. */
export function createServices(): Services {
  const tickets = new TicketService(ticketRepository, replyRepository)
  return {
    tickets,
    attachments: new AttachmentService(attachmentRepository, tickets, env.UPLOAD_DIR),
    auth: new AuthService(userRepository),
    health: new HealthService(healthRepository),
    stats: new StatsService(ticketRepository),
    suggestions: new SuggestionService(tickets, userRepository, suggestReply),
  }
}
