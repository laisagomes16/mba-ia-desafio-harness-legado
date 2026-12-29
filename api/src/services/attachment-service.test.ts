import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { HttpError } from '../domain/errors'
import { Attachment, CurrentUser, Ticket } from '../domain/ticket'
import { AttachmentRepository } from '../repositories/attachment-repository'
import { AttachmentService } from './attachment-service'

const now = new Date(2024, 0, 1)
const ticket: Ticket = {
  id: 't1',
  title: 'Problema no app',
  description: 'O aplicativo fecha sozinho',
  status: 'open',
  category: null,
  priority: null,
  triageStatus: 'pending',
  customerId: 'c1',
  assigneeId: null,
  createdAt: now,
  updatedAt: now,
}

const fakeTickets = {
  async getById(user: CurrentUser, id: string) {
    if (id !== ticket.id || (user.role === 'customer' && user.id !== ticket.customerId)) {
      throw new HttpError(404, 'not_found', 'Chamado não encontrado')
    }
    return ticket
  },
}

class FakeAttachmentRepository implements AttachmentRepository {
  items: Attachment[] = []

  async create(data: Omit<Attachment, 'id' | 'createdAt'>) {
    const attachment = { id: `att${this.items.length + 1}`, createdAt: now, ...data }
    this.items.push(attachment)
    return attachment
  }

  async findById(id: string) {
    return this.items.find((a) => a.id === id) || null
  }
}

const customer: CurrentUser = { id: 'c1', role: 'customer' }
const otherCustomer: CurrentUser = { id: 'c2', role: 'customer' }

function file(overrides: { size?: number; mimetype?: string } = {}) {
  return { size: 2, mimetype: 'text/plain', originalname: 'a.txt', buffer: Buffer.from('oi'), ...overrides }
}

describe('AttachmentService', () => {
  const uploadDir = mkdtempSync(path.join(tmpdir(), 'balcao-anexos-'))
  const service = new AttachmentService(new FakeAttachmentRepository(), fakeTickets, uploadDir)

  afterAll(() => rmSync(uploadDir, { recursive: true }))

  it('exige arquivo', async () => {
    await expect(service.upload(customer, 't1', undefined)).rejects.toMatchObject({ status: 422 })
  })

  it('recusa arquivo maior que 5 MB', async () => {
    await expect(service.upload(customer, 't1', file({ size: 5 * 1024 * 1024 + 1 }))).rejects.toMatchObject({
      status: 413,
      code: 'file_too_large',
    })
  })

  it('recusa tipo não suportado', async () => {
    await expect(service.upload(customer, 't1', file({ mimetype: 'image/gif' }))).rejects.toMatchObject({
      status: 415,
      code: 'unsupported_type',
    })
  })

  it('não deixa outro cliente enviar', async () => {
    await expect(service.upload(otherCustomer, 't1', undefined)).rejects.toMatchObject({ status: 404 })
  })

  it('grava o arquivo na pasta de anexos da cópia', async () => {
    const created = await service.upload(customer, 't1', file())
    const { attachment, dir } = await service.getForDownload(customer, created.id)
    expect(dir).toBe(uploadDir)
    expect(readFileSync(path.join(dir, attachment.storedName), 'utf8')).toBe('oi')
    await expect(service.getForDownload(otherCustomer, created.id)).rejects.toMatchObject({ status: 404 })
  })
})
