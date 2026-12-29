import { TicketCategory, TicketPriority, TicketStatus } from '../domain/ticket'
import { TicketRepository } from '../repositories/ticket-repository'

export class StatsService {
  constructor(private tickets: Pick<TicketRepository, 'countByStatus' | 'countByCategory' | 'countByPriority'>) {}

  async summary() {
    const [statusRows, categoryRows, priorityRows] = await Promise.all([
      this.tickets.countByStatus(),
      this.tickets.countByCategory(),
      this.tickets.countByPriority(),
    ])

    const byStatus: Record<TicketStatus, number> = { open: 0, in_progress: 0, resolved: 0 }
    statusRows.forEach((row) => {
      byStatus[row.value] = row.count
    })

    const byCategory: Record<TicketCategory | 'untriaged', number> = {
      billing: 0,
      technical: 0,
      account: 0,
      other: 0,
      untriaged: 0,
    }
    categoryRows.forEach((row) => {
      byCategory[row.value || 'untriaged'] = row.count
    })

    const byPriority: Record<TicketPriority | 'untriaged', number> = { low: 0, medium: 0, high: 0, urgent: 0, untriaged: 0 }
    priorityRows.forEach((row) => {
      byPriority[row.value || 'untriaged'] = row.count
    })

    return { byStatus, byCategory, byPriority }
  }
}
