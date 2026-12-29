import type { AttachmentService } from './attachment-service'
import type { AuthService } from './auth-service'
import type { HealthService } from './health-service'
import type { StatsService } from './stats-service'
import type { SuggestionService } from './suggestion-service'
import type { TicketService } from './ticket-service'

export interface Services {
  attachments: AttachmentService
  auth: AuthService
  health: HealthService
  stats: StatsService
  suggestions: SuggestionService
  tickets: TicketService
}
