import { z } from 'zod'

export function extractJsonObject(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  if (fenced?.[1]) return fenced[1].trim()

  const firstBrace = text.indexOf('{')
  const lastBrace = text.lastIndexOf('}')

  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return text.slice(firstBrace, lastBrace + 1).trim()
  }

  return text.trim()
}

export function parseAndValidateGeminiJson<T>(
  text: string,
  schema: z.ZodType<T>
) {
  const jsonText = extractJsonObject(text)
  const parsed = JSON.parse(jsonText)
  return schema.parse(parsed)
}

export function getGeminiText(result: unknown) {
  const response = (result as { response?: { text?: () => string } }).response
  if (response?.text) return response.text()

  const content = (result as { content?: Array<{ text?: string }> }).content
  if (Array.isArray(content)) {
    return content.map((part) => part.text || '').join('')
  }

  return ''
}
