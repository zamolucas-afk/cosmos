import { describe, it, expect, vi, beforeEach } from 'vitest'

const mockCreate = vi.fn()
vi.mock('@anthropic-ai/sdk', () => ({
  default: class { messages = { create: mockCreate } },
}))

const { generateWeeklyDigest } = await import('../digest-ai')

const notes = [
  {
    title: 'Standup',
    summary: 'Discussed the release.',
    actionItems: [{ text: 'Cut the release' }, 'Email the team'],
    keyDecisions: ['Ship on Friday'],
    tags: ['work'],
  },
]

describe('generateWeeklyDigest', () => {
  beforeEach(() => vi.clearAllMocks())

  it('parses the JSON response and returns the digest', async () => {
    mockCreate.mockResolvedValue({
      content: [{
        type: 'text',
        text: JSON.stringify({
          summary: 'A busy release week.',
          topActionItems: ['Cut the release'],
          themes: ['Release'],
        }),
      }],
    })

    await expect(generateWeeklyDigest(notes)).resolves.toEqual({
      summary: 'A busy release week.',
      topActionItems: ['Cut the release'],
      themes: ['Release'],
    })
  })

  it('normalizes action items and decisions into the prompt', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify({ summary: 'Fine.', topActionItems: [], themes: [] }) }],
    })

    await generateWeeklyDigest(notes)

    const prompt = mockCreate.mock.calls[0][0].messages[0].content as string
    expect(prompt).toContain('Action items: Cut the release; Email the team')
    expect(prompt).toContain('Key decisions: Ship on Friday')
    expect(prompt).toContain('Tags: work')
  })

  it('uses Sonnet 5.5 with low effort', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify({ summary: 'Fine.', topActionItems: [], themes: [] }) }],
    })

    await generateWeeklyDigest(notes)

    expect(mockCreate.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        model: 'claude-sonnet-5-5',
        output_config: { effort: 'low' },
      })
    )
  })

  it('strips markdown code fences', async () => {
    mockCreate.mockResolvedValue({
      content: [{
        type: 'text',
        text: '```json\n{"summary":"Fenced","topActionItems":["One"],"themes":["Two"]}\n```',
      }],
    })

    await expect(generateWeeklyDigest(notes)).resolves.toEqual({
      summary: 'Fenced',
      topActionItems: ['One'],
      themes: ['Two'],
    })
  })

  it('falls back when the API call fails', async () => {
    mockCreate.mockRejectedValue(new Error('network down'))

    await expect(generateWeeklyDigest(notes)).resolves.toEqual({
      summary: 'You recorded 1 voice notes this week.',
      topActionItems: [],
      themes: [],
    })
  })

  it('falls back when the response is not valid JSON', async () => {
    mockCreate.mockResolvedValue({ content: [{ type: 'text', text: 'not json' }] })

    await expect(generateWeeklyDigest(notes)).resolves.toEqual({
      summary: 'You recorded 1 voice notes this week.',
      topActionItems: [],
      themes: [],
    })
  })

  it('defaults a missing summary and non-array fields', async () => {
    mockCreate.mockResolvedValue({
      content: [{ type: 'text', text: JSON.stringify({ summary: '', topActionItems: 'nope', themes: null }) }],
    })

    await expect(generateWeeklyDigest(notes)).resolves.toEqual({
      summary: 'Your week in review.',
      topActionItems: [],
      themes: [],
    })
  })
})
