import { Ticket, TicketCategory, TicketPriority } from '../domain/ticket'
import { TicketRepository } from '../repositories/ticket-repository'

const BATCH_SIZE = 10

type Classify = (ticket: Pick<Ticket, 'title' | 'description'>) => Promise<{ category: TicketCategory; priority: TicketPriority }>

export class TriageService {
  constructor(
    private tickets: Pick<TicketRepository, 'listPendingTriage' | 'update'>,
    private classify: Classify,
  ) {}

  async runOnce() {
    for (const ticket of await this.tickets.listPendingTriage(BATCH_SIZE)) {
      try {
        const { category, priority } = await this.classify(ticket)
        await this.tickets.update(ticket.id, { category, priority, triageStatus: 'done' })
        console.log(`chamado ${ticket.id} triado: ${category}/${priority}`)
      } catch (err) {
        console.log(`falha na triagem do chamado ${ticket.id}: ${err instanceof Error ? err.message : err}`)
        await this.tickets.update(ticket.id, { triageStatus: 'failed' })
      }
    }
  }
}
